// Patch 5: recover the complete review items from a response that was cut
// off (usually at max_tokens) and so is not valid JSON.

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
export function salvageReviews(content: string): ReviewItem[] {
  const key = content.search(/"reviews"\s*:\s*\[/);
  if (key < 0) return [];
  let i = content.indexOf('[', key) + 1;
  const items: ReviewItem[] = [];
  while (i < content.length) {
    const start = content.indexOf('{', i);
    if (start < 0) break;
    let depth = 0;
    let inString = false;
    let end = -1;
    for (let j = start; j < content.length; j++) {
      const c = content[j];
      if (inString) {
        if (c === '\\') j++;
        else if (c === '"') inString = false;
        continue;
      }
      if (c === '"') inString = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        end = j;
        break;
      }
    }
    if (end < 0) break; // the cut-off item
    try {
      const item = JSON.parse(content.slice(start, end + 1));
      if (item && typeof item === 'object' && typeof item.lgtm === 'boolean') items.push(item);
    } catch {
      // a malformed item: skip it, keep the others
    }
    i = end + 1;
  }
  return items;
}

/** Shown instead of raw model output when nothing could be recovered. */
export const UNPARSED_NOTE =
  'The review output for this file could not be parsed (the response was cut off or was not JSON), ' +
  'so this file was not reviewed. Add the `re-review` label to run it again.';
