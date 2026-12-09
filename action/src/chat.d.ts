export declare class Chat {
    private openai;
    private isAzure;
    private isGithubModels;
    private reasoningModels;
    private reasoningPrefixes;
    constructor(apikey: string);
    private get model();
    private get normalizedModel();
    private get isReasoningModel();
    private get reasoningEffortOption();
    private generatePrompt;
    codeReview: (patch: string, context?: string) => Promise<Array<{
        lgtm: boolean;
        review_comment: string;
        severity?: string;
        hunk_header?: string;
    }> | {
        lgtm: boolean;
        review_comment: string;
        severity?: string;
        hunk_header?: string;
    }>;
}
