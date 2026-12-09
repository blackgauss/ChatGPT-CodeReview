export type ReviewItem = {
    lgtm: boolean;
    review_comment: string;
    severity?: string;
    hunk_header?: string;
};
/**
 * Return every complete `{...}` object inside the `"reviews": [` array of a
 * truncated JSON response. Strings are scanned with their escapes, so braces
 * inside review text do not count. The trailing, incomplete object is dropped.
 * Returns [] when no `reviews` array or no complete item is found.
 */
export declare function salvageReviews(content: string): ReviewItem[];
/** Shown instead of raw model output when nothing could be recovered. */
export declare const UNPARSED_NOTE: string;
