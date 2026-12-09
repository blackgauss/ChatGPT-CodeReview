/// <reference types="node" />
export type PrFile = {
    filename: string;
    status: string;
    additions?: number;
    deletions?: number;
    patch?: string;
};
export declare const WHOLE_FILE_MAX = 60000;
export declare const EXCERPT_RADIUS = 40;
export declare function contextBudget(env?: NodeJS.ProcessEnv): number;
/** Changed line ranges on the new side, from a unified diff's hunk headers. */
export declare function hunkRanges(patch: string | undefined): Array<[number, number]>;
/** Numbered excerpts of `text` around `ranges`, `radius` lines each side, merged when they touch. */
export declare function excerpts(text: string, ranges: Array<[number, number]>, radius?: number): string;
/**
 * The context block for one file's review call. `headText` is the file at the
 * PR head (undefined for binary, removed or unreadable files); `prFiles` is the
 * whole pull request, so a follow-up round reviewing only new commits still
 * sees the rest.
 */
export declare function buildFileContext(file: {
    filename: string;
    patch: string;
    headText?: string;
}, prFiles: PrFile[], budget: number): string;
