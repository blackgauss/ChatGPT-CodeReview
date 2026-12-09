import { Chat } from "../src/chat";

jest.mock("openai", () => {
  const mockCreate = jest.fn();
  return {
    OpenAI: jest.fn().mockImplementation(() => ({
      chat: { completions: { create: mockCreate } },
    })),
    mockCreate,
  };
});

const { OpenAI, mockCreate } = require("openai");

describe("Chat", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    mockCreate.mockReset();
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: '{"lgtm": true, "review_comment": ""}' } }],
    });
    (OpenAI as jest.Mock).mockClear();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  test("passes model from MODEL env var", async () => {
    process.env.MODEL = "gpt-5.4";

    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gpt-5.4" })
    );
  });

  test("defaults to gpt-4o-mini when MODEL is not set", async () => {
    delete process.env.MODEL;

    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gpt-4o-mini" })
    );
  });

  test("passes reasoning_effort when REASONING_EFFORT is set", async () => {
    process.env.MODEL = "o3-mini";
    process.env.REASONING_EFFORT = "low";

    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ reasoning_effort: "low" })
    );
  });

  test("passes reasoning_effort for the o1 reasoning model", async () => {
    process.env.MODEL = "o1";
    process.env.REASONING_EFFORT = "medium";

    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ reasoning_effort: "medium" })
    );
  });

  test("passes reasoning_effort for the o1-mini reasoning model", async () => {
    process.env.MODEL = "o1-mini";
    process.env.REASONING_EFFORT = "medium";

    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ reasoning_effort: "medium" })
    );
  });

  test("passes reasoning_effort for provider-prefixed reasoning models", async () => {
    process.env.USE_GITHUB_MODELS = "true";
    process.env.MODEL = "openai/o3-mini";
    process.env.REASONING_EFFORT = "medium";

    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "openai/o3-mini",
        reasoning_effort: "medium",
      })
    );
  });

  test("detects provider-prefixed reasoning models case-insensitively", async () => {
    process.env.USE_GITHUB_MODELS = "true";
    process.env.MODEL = "OpenAI/O3-MINI";
    process.env.REASONING_EFFORT = "high";

    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "OpenAI/O3-MINI",
        reasoning_effort: "high",
      })
    );
  });

  test.each(["none", "minimal", "xhigh"])(
    "passes SDK-supported reasoning_effort value %s",
    async (reasoningEffort) => {
      process.env.MODEL = "gpt-5.5";
      process.env.REASONING_EFFORT = reasoningEffort;

      const chat = new Chat("test-key");
      await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({ reasoning_effort: reasoningEffort })
      );
    }
  );

  test("does not pass reasoning_effort when REASONING_EFFORT is not set", async () => {
    process.env.MODEL = "gpt-4o";
    delete process.env.REASONING_EFFORT;

    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

    const callArgs = mockCreate.mock.calls[0][0];
    expect(callArgs.reasoning_effort).toBeUndefined();
  });

  test("does not pass reasoning_effort when model is not a reasoning model", async () => {
    process.env.MODEL = "gpt-4o";
    process.env.REASONING_EFFORT = "high";

    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

    const callArgs = mockCreate.mock.calls[0][0];
    expect(callArgs.reasoning_effort).toBeUndefined();
  });

  test("does not treat every o-prefixed model as a reasoning model", async () => {
    process.env.MODEL = "orca-2";
    process.env.REASONING_EFFORT = "high";
    process.env.temperature = "0.5";
    process.env.top_p = "0.9";

    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

    const callArgs = mockCreate.mock.calls[0][0];
    expect(callArgs.reasoning_effort).toBeUndefined();
    expect(callArgs.temperature).toBe(0.5);
    expect(callArgs.top_p).toBe(0.9);
    expect(callArgs.response_format).toEqual({ type: "json_object" });
  });

  test.each(["o1-preview"])(
    "does not pass reasoning_effort for %s",
    async (model) => {
      process.env.MODEL = model;
      process.env.REASONING_EFFORT = "high";
      process.env.temperature = "0.5";
      process.env.top_p = "0.9";

      const chat = new Chat("test-key");
      await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

      const callArgs = mockCreate.mock.calls[0][0];
      expect(callArgs.reasoning_effort).toBeUndefined();
      expect(callArgs.temperature).toBe(0.5);
      expect(callArgs.top_p).toBe(0.9);
      expect(callArgs.response_format).toEqual({ type: "json_object" });
    }
  );

  test("omits temperature and top_p for reasoning models", async () => {
    process.env.MODEL = "gpt-5.4";
    process.env.temperature = "0.5";
    process.env.top_p = "0.9";

    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

    const callArgs = mockCreate.mock.calls[0][0];
    expect(callArgs.temperature).toBeUndefined();
    expect(callArgs.top_p).toBeUndefined();
    expect(callArgs.response_format).toEqual({ type: "json_object" });
  });

  test("includes temperature, top_p, and response_format for non-reasoning models", async () => {
    process.env.MODEL = "gpt-4o";
    process.env.temperature = "0.5";
    process.env.top_p = "0.9";

    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1,3 +1,4 @@\n+new line\n old line");

    const callArgs = mockCreate.mock.calls[0][0];
    expect(callArgs.temperature).toBe(0.5);
    expect(callArgs.top_p).toBe(0.9);
    expect(callArgs.response_format).toEqual({ type: "json_object" });
  });

  test("returns empty review for empty patch", async () => {
    const chat = new Chat("test-key");
    const result = await chat.codeReview("");
    expect(result).toEqual({ lgtm: true, review_comment: "" });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  test("uses GitHub Models endpoint when USE_GITHUB_MODELS is true", async () => {
    process.env.USE_GITHUB_MODELS = "true";
    process.env.MODEL = "openai/gpt-4o";

    new Chat("test-key");

    expect(OpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        baseURL: "https://models.github.ai/inference",
      })
    );
  });

  test("uses custom endpoint when OPENAI_API_ENDPOINT is set", async () => {
    process.env.OPENAI_API_ENDPOINT = "https://custom.api.com/v1";

    new Chat("test-key");

    expect(OpenAI).toHaveBeenCalledWith(
      expect.objectContaining({
        baseURL: "https://custom.api.com/v1",
      })
    );
  });
  test("patch 4: context goes after the shared instructions, before the patch", async () => {
    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1 +1 @@\n+x", "=== CONTEXT (reference only) ===\nfrom `src/a.ts`");
    const content: string = mockCreate.mock.calls[0][0].messages[0].content;
    const ctx = content.indexOf("=== CONTEXT");
    expect(ctx).toBeGreaterThan(content.indexOf("strict JSON format"));
    expect(content.indexOf("=== PATCH UNDER REVIEW ===")).toBeGreaterThan(ctx);
    expect(content.trimEnd().endsWith("+x")).toBe(true);
  });

  test("patch 4: without context the prompt is unchanged", async () => {
    const chat = new Chat("test-key");
    await chat.codeReview("@@ -1 +1 @@\n+x");
    const content: string = mockCreate.mock.calls[0][0].messages[0].content;
    expect(content).not.toContain("=== CONTEXT");
    expect(content).not.toContain("PATCH UNDER REVIEW");
  });
});

// Patch 5: truncated responses are retried, salvaged, never posted raw.
describe("Chat truncated responses (patch 5)", () => {
  const P = "@@ -1,3 +1,4 @@\n+new line\n old line";
  const truncated =
    '{\n "reviews": [\n  {"hunk_header": "@@ -1,3 +1,4 @@", "lgtm": true, "review_comment": "", "severity": "nit"},\n' +
    '  {"hunk_header": "@@ -9,2 +9,3 @@", "lgtm": false, "review_comment": "a brace } and a \\"quote\\" inside", "severity": "nit"},\n' +
    '  {"hunk_header": "@@ -20,1 +20,2 @@", "lgtm": false, "review_comment": "Failing input: x is cut';
  const reply = (content: string, finish = "stop") => ({ choices: [{ message: { content }, finish_reason: finish }] });

  beforeEach(() => mockCreate.mockReset());

  test("retries once with double max_tokens and uses a parsing retry", async () => {
    process.env.max_tokens = "4096";
    mockCreate
      .mockResolvedValueOnce(reply(truncated, "length"))
      .mockResolvedValueOnce(reply('{"reviews": [{"lgtm": false, "review_comment": "ok", "severity": "blocker"}]}'));
    const res = await new Chat("k").codeReview(P);
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(mockCreate.mock.calls[1][0].max_tokens).toBe(8192);
    expect(res).toEqual([{ lgtm: false, review_comment: "ok", severity: "blocker" }]);
  });

  test("salvages complete items when the retry is truncated too", async () => {
    delete process.env.max_tokens;
    mockCreate.mockResolvedValue(reply(truncated, "length"));
    const res = await new Chat("k").codeReview(P);
    expect(mockCreate.mock.calls[1][0].max_tokens).toBe(8192);
    expect(Array.isArray(res)).toBe(true);
    expect((res as any[]).length).toBe(2);
    expect((res as any[])[1].review_comment).toBe('a brace } and a "quote" inside');
  });

  test("never posts raw output when nothing can be recovered", async () => {
    mockCreate.mockResolvedValue(reply("not json at all {"));
    const res: any = await new Chat("k").codeReview(P);
    expect(res.review_comment).toMatch(/could not be parsed/);
    expect(res.review_comment).not.toContain("not json");
    expect(res.severity).toBe("nit");
  });

  test("salvages the first response when the retry call throws", async () => {
    mockCreate.mockResolvedValueOnce(reply(truncated, "length")).mockRejectedValueOnce(new Error("timeout"));
    const res = await new Chat("k").codeReview(P);
    expect((res as any[]).length).toBe(2);
  });

  test("a parsing first response makes one call", async () => {
    mockCreate.mockResolvedValue(reply('{"reviews": []}'));
    await new Chat("k").codeReview(P);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
});
