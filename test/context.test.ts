import { buildFileContext, contextBudget, excerpts, hunkRanges, WHOLE_FILE_MAX } from '../src/context';

const file = (filename: string, patch = '@@ -1 +1 @@\n-a\n+b', status = 'modified') => ({
  filename,
  status,
  additions: 1,
  deletions: 1,
  patch,
});

describe('per-file review context (patch 4)', () => {
  test('off unless REVIEW_CONTEXT_CHARS is a positive number', () => {
    expect(contextBudget({})).toBe(0);
    expect(contextBudget({ REVIEW_CONTEXT_CHARS: '0' })).toBe(0);
    expect(contextBudget({ REVIEW_CONTEXT_CHARS: 'abc' })).toBe(0);
    expect(contextBudget({ REVIEW_CONTEXT_CHARS: '80000' })).toBe(80000);
    expect(buildFileContext({ filename: 'a.ts', patch: '' }, [], 0)).toBe('');
  });

  test('hunk ranges come from the new side; count defaults to 1', () => {
    expect(hunkRanges('@@ -10,5 +12,7 @@ f\n x\n@@ -40 +44 @@\n+y')).toEqual([
      [12, 18],
      [44, 44],
    ]);
  });

  test('excerpts are numbered and merge overlapping windows', () => {
    const text = Array.from({ length: 300 }, (_, i) => `line${i + 1}`).join('\n');
    const merged = excerpts(text, [[100, 100], [130, 131]], 15);
    expect(merged.startsWith('85: line85')).toBe(true);
    expect(merged).toContain('146: line146');
    expect(merged).not.toContain('…');
    expect(excerpts(text, [[5, 5], [200, 200]], 3)).toContain('\n…\n');
  });

  test('names the file, lists the PR, includes the whole small file and the other diffs', () => {
    const pr = [file('src/a.ts'), file('src/b.ts', '@@ -1 +1 @@\n+other'), file('docs/x.md')];
    const out = buildFileContext({ filename: 'src/a.ts', patch: '@@ -1 +1 @@\n+b', headText: 'const a = 1;' }, pr, 80_000);
    expect(out).toContain('The patch below is from `src/a.ts`');
    expect(out).toContain('- src/b.ts (modified, +1/-1)');
    expect(out).toContain('--- src/a.ts at the PR head (whole file) ---\nconst a = 1;');
    expect(out).toContain('### src/b.ts\n@@ -1 +1 @@\n+other');
    expect(out).not.toContain('### src/a.ts\n');
    expect(out.indexOf('### src/b.ts')).toBeLessThan(out.indexOf('### docs/x.md'));
  });

  test('a big file is shown as excerpts around its changes', () => {
    const big = Array.from({ length: 3000 }, (_, i) => `l${i + 1} ${'x'.repeat(20)}`).join('\n');
    expect(big.length).toBeGreaterThan(WHOLE_FILE_MAX);
    const out = buildFileContext({ filename: 'src/big.ts', patch: '@@ -1500 +1500 @@\n+c', headText: big }, [file('src/big.ts')], 80_000);
    expect(out).toContain('(numbered excerpts around the changes)');
    expect(out).toContain('1500: l1500');
    expect(out).not.toContain('2900: l2900');
  });

  test('never exceeds the budget, and names diffs left out', () => {
    const pr = Array.from({ length: 30 }, (_, i) => file(`src/f${i}.ts`, `@@ -1 +1 @@\n+${'z'.repeat(3000)}`));
    const out = buildFileContext({ filename: 'src/f0.ts', patch: pr[0].patch, headText: 'w'.repeat(20_000) }, pr, 20_000);
    expect(out.length).toBeLessThanOrEqual(20_000);
    expect(out).toContain('diffs not included, over budget');
  });

  test('no head text (removed or binary) still gives the name and the PR', () => {
    const out = buildFileContext({ filename: 'img.png', patch: '' }, [file('img.png', undefined as any, 'added')], 5_000);
    expect(out).toContain('`img.png`');
    expect(out).not.toContain('at the PR head');
  });
});
