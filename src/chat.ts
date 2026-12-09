import { OpenAI, AzureOpenAI } from 'openai';
import { salvageReviews, UNPARSED_NOTE } from './salvage';

const reasoningEfforts = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'] as const;

type ReasoningEffort = typeof reasoningEfforts[number];

const isReasoningEffort = (effort: string): effort is ReasoningEffort =>
  (reasoningEfforts as readonly string[]).includes(effort);

export class Chat {
  private openai: OpenAI | AzureOpenAI;
  private isAzure: boolean;
  private isGithubModels: boolean;

  private reasoningModels = ['o1', 'o1-2024-12-17', 'o1-mini', 'o1-mini-2024-09-12'];
  private reasoningPrefixes = ['o3', 'o4', 'gpt-5'];

  constructor(apikey: string) {
    this.isAzure = Boolean(
        process.env.AZURE_API_VERSION && process.env.AZURE_DEPLOYMENT,
    );

    this.isGithubModels = process.env.USE_GITHUB_MODELS === 'true';

    if (this.isAzure) {
      // Azure OpenAI configuration
      this.openai = new AzureOpenAI({
        apiKey: apikey,
        endpoint: process.env.OPENAI_API_ENDPOINT || '',
        apiVersion: process.env.AZURE_API_VERSION || '',
        deployment: process.env.AZURE_DEPLOYMENT || '',
      });
    } else {
      // Standard OpenAI configuration
      this.openai = new OpenAI({
        apiKey: apikey,
        baseURL: this.isGithubModels ? 'https://models.github.ai/inference' : process.env.OPENAI_API_ENDPOINT || 'https://api.openai.com/v1',
      });
    }
  }

  private get model(): string {
    return process.env.MODEL || (this.isGithubModels ? 'openai/gpt-4o-mini' : 'gpt-4o-mini');
  }

  private get normalizedModel(): string {
    return this.model.split('/').pop() || this.model;
  }

  private get isReasoningModel(): boolean {
    const model = this.normalizedModel.toLowerCase();
    return this.reasoningModels.includes(model) || this.reasoningPrefixes.some(prefix => model.startsWith(prefix));
  }

  private get reasoningEffortOption(): { reasoning_effort?: ReasoningEffort } {
    const effort = process.env.REASONING_EFFORT;
    if (!effort || !this.isReasoningModel) return {};
    if (!isReasoningEffort(effort)) {
      console.warn(`REASONING_EFFORT="${effort}" is invalid, ignoring. Valid values: ${reasoningEfforts.join(', ')}`);
      return {};
    }
    return { reasoning_effort: effort };
  }

  // Patch 4: `context` (src/context.ts) goes after the shared instructions,
  // so every call keeps the same prefix for the gateway's prefix cache.
  private generatePrompt = (patch: string, context = '') => {
    const answerLanguage = process.env.LANGUAGE
        ? `Answer me in ${process.env.LANGUAGE},`
        : '';

    const userPrompt = process.env.PROMPT || 'Please review the following code patch. Focus on potential bugs, risks, and improvement suggestions.';
    
    const jsonFormatRequirement = '\nProvide your feedback in a strict JSON format with the following structure:\n' +
        '{\n' +
        '  "reviews": [\n' +
        '    {\n' +
        '      "hunk_header": string, // The @@ hunk header (e.g., "@@ -10,5 +10,7 @@"), optional\n' +
        '      "lgtm": boolean, // true if this hunk looks good, false if there are concerns\n' +
        '      "review_comment": string // Your detailed review comments for this hunk. Can use markdown syntax. Empty string if lgtm is true.\n' +
        '      "severity": string // "blocker" (must be fixed before merge) or "nit" (smaller or optional — fix it here or rotate it into a follow-up)\n' +
        '    }\n' +
        '  ]\n' +
        '}\n' +
        'Review each hunk (marked by @@) separately and provide feedback for hunks that need improvement.\n' +
        'Ensure your response is a valid JSON object with a reviews array.\n';

    if (context) {
      return `${userPrompt}${jsonFormatRequirement} ${answerLanguage}

${context}

=== PATCH UNDER REVIEW ===
${patch}
`;
    }

    return `${userPrompt}${jsonFormatRequirement} ${answerLanguage}:
    ${patch}
    `;
  };

  public codeReview = async (patch: string, context = ''): Promise<Array<{ lgtm: boolean, review_comment: string, severity?: string, hunk_header?: string }> | { lgtm: boolean, review_comment: string, severity?: string, hunk_header?: string }> => {
    if (!patch) {
      return {
        lgtm: true,
        review_comment: ""
      };
    }

    console.time('code-review cost');
    const prompt = this.generatePrompt(patch, context);

    const isReasoning = this.isReasoningModel;
    const baseMaxTokens = process.env.max_tokens ? +process.env.max_tokens : undefined;

    const call = (maxTokens: number | undefined) => this.openai.chat.completions.create({
      messages: [
        {
          role: 'user',
          content: prompt,
        },
      ],
      model: this.model,
      ...(isReasoning ? {} : {
        temperature: +(process.env.temperature || 0) || 1,
        top_p: +(process.env.top_p || 0) || 1,
      }),
      max_tokens: maxTokens,
      ...this.reasoningEffortOption,
      response_format: { type: "json_object" },
    });

    const parse = (content: string) => {
      try {
        const json = JSON.parse(content);
        // If response has a 'reviews' array, return it directly
        if (json.reviews && Array.isArray(json.reviews)) {
          return json.reviews;
        }
        // Otherwise, treat as a single review response
        return json;
      } catch {
        return undefined;
      }
    };

    const res = await call(baseMaxTokens);
    console.timeEnd('code-review cost');
    if (!res.choices.length) {
      return {
        lgtm: true,
        review_comment: ""
      }
    }

    const content = res.choices[0].message.content || "";
    const parsed = parse(content);
    let retryContent = "";
    if (parsed !== undefined) return parsed;

    // Patch 5: the response did not parse, usually because it hit max_tokens
    // mid-JSON. Retry once with double the budget (4096 when unset), then
    // recover the complete items, and never post raw model output.
    console.warn(`review response did not parse (finish_reason=${res.choices[0].finish_reason}); retrying with more tokens`);
    try {
      const retry = await call((baseMaxTokens ?? 4096) * 2);
      if (retry.choices.length) {
        retryContent = retry.choices[0].message.content || "";
        const retried = parse(retryContent);
        if (retried !== undefined) return retried;
        console.warn(`retry did not parse either (finish_reason=${retry.choices[0].finish_reason}); salvaging`);
      }
    } catch (e) {
      console.warn(`retry failed: ${e}; salvaging the first response`);
    }

    // Keep whichever response yields more complete items.
    const fromFirst = salvageReviews(content);
    const fromRetry = salvageReviews(retryContent);
    const salvaged = fromRetry.length >= fromFirst.length ? fromRetry : fromFirst;
    if (salvaged.length) return salvaged;

    return {
      lgtm: false,
      severity: 'nit',
      hunk_header: patch.split('\n')[0].startsWith('@@') ? patch.split('\n')[0] : undefined,
      review_comment: UNPARSED_NOTE,
    };
  };
}
