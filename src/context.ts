// Patch 4: per-file review context.
//
// Upstream sends each file's patch alone, without even its filename, so the
// model cannot check how a change fits the code around it or the rest of the
// pull request. With REVIEW_CONTEXT_CHARS > 0, every call also gets:
//   1. the name of the file under review and the PR's changed-file list;
//   2. that file at the PR head: whole when small, else numbered excerpts
//      around the changed lines;
//   3. the other files' diffs, source files first, until the budget runs out.
// The budget is in characters; 0 (the default) keeps upstream behaviour.

export type PrFile = {
  filename: string;
  status: string;
  additions?: number;
  deletions?: number;
  patch?: string;
};

export const WHOLE_FILE_MAX = 60_000;
export const EXCERPT_RADIUS = 40;

export function contextBudget(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.REVIEW_CONTEXT_CHARS ?? 0);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Changed line ranges on the new side, from a unified diff's hunk headers. */
export function hunkRanges(patch: string | undefined): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  for (const match of (patch ?? '').matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
    const start = Number(match[1]);
    const count = match[2] === undefined ? 1 : Number(match[2]);
    ranges.push([start, start + Math.max(count, 1) - 1]);
  }
  return ranges;
}

/** Numbered excerpts of `text` around `ranges`, `radius` lines each side, merged when they touch. */
export function excerpts(text: string, ranges: Array<[number, number]>, radius = EXCERPT_RADIUS): string {
  const lines = text.split('\n');
  const windows = ranges
    .map(([a, b]): [number, number] => [Math.max(1, a - radius), Math.min(lines.length, b + radius)])
    .sort((x, y) => x[0] - y[0]);
  const merged: Array<[number, number]> = [];
  for (const window of windows) {
    const last = merged[merged.length - 1];
    if (last && window[0] <= last[1] + 1) last[1] = Math.max(last[1], window[1]);
    else merged.push([...window]);
  }
  return merged
    .map(([a, b]) => lines.slice(a - 1, b).map((line, i) => `${a + i}: ${line}`).join('\n'))
    .join('\n…\n');
}

const clip = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, Math.max(0, max - 14))}\n… [truncated]`;

const priority = (path: string): number => (path.startsWith('src/') ? 0 : path.startsWith('scripts/') ? 1 : 2);

/**
 * The context block for one file's review call. `headText` is the file at the
 * PR head (undefined for binary, removed or unreadable files); `prFiles` is the
 * whole pull request, so a follow-up round reviewing only new commits still
 * sees the rest.
 */
export function buildFileContext(
  file: { filename: string; patch: string; headText?: string },
  prFiles: PrFile[],
  budget: number,
): string {
  if (budget <= 0) return '';
  const header = [
    '=== CONTEXT (reference only) ===',
    `The patch below is from \`${file.filename}\`. Use this context only to check claims:`,
    'how changed code is called, what a constant holds, what the rest of the file',
    'does. Comment only on hunks of this patch; other files get their own call.',
    '',
    'Files changed in this pull request:',
    ...prFiles.map((f) => `- ${f.filename} (${f.status}, +${f.additions ?? 0}/-${f.deletions ?? 0})`),
    '',
  ].join('\n');
  let remaining = budget - header.length;
  if (remaining <= 0) return clip(header, budget);

  const parts = [header];

  if (file.headText !== undefined) {
    const own =
      file.headText.length <= WHOLE_FILE_MAX
        ? `--- ${file.filename} at the PR head (whole file) ---\n${file.headText}`
        : `--- ${file.filename} at the PR head (numbered excerpts around the changes) ---\n${excerpts(
            file.headText,
            hunkRanges(file.patch),
          )}`;
    const block = clip(own, Math.floor(remaining * 0.6));
    parts.push(block);
    remaining -= block.length + 1;
  }

  const others = prFiles
    .filter((f) => f.filename !== file.filename && f.patch)
    .sort((a, b) => priority(a.filename) - priority(b.filename));
  if (others.length > 0 && remaining > 200) {
    const title = '--- Other files in this pull request (diffs) ---';
    const left: string[] = [];
    const diffs: string[] = [];
    let room = remaining - title.length - 1;
    for (const other of others) {
      const block = `### ${other.filename}\n${other.patch}`;
      if (block.length + 2 <= room) {
        diffs.push(block);
        room -= block.length + 2;
      } else {
        left.push(other.filename);
      }
    }
    if (left.length > 0) diffs.push(`(diffs not included, over budget: ${left.join(', ')})`);
    parts.push([title, ...diffs].join('\n\n'));
  }

  return clip(parts.join('\n'), budget);
}
