import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, expect, it} from 'vitest';
import fixture from '../fixtures/story-1.1-preview-entrypoints.json';
import {runPreviewEntrypoint, type PreviewEntrypointCase} from '../support/preview-env-entrypoint';

const cases = fixture.cases as PreviewEntrypointCase[];

describe('the real package prebuild environment hook', () => {
  it.each(cases)('$name', async (testCase) => {
    const result = await runPreviewEntrypoint(testCase);

    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(testCase.status);
    expect(`${result.stdout}\n${result.stderr}`).toContain(testCase.receipt);
    expect(result.fetchCalled).toBe(false);
    expect(result.secretEchoed).toBe(false);
  });

  it('keeps the package hook bound to the expected entrypoint', () => {
    const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../package.json'), 'utf8')) as {scripts?: Record<string, string>};
    expect(pkg.scripts?.prebuild).toBe('node scripts/check-env.mjs --deployment');
  });
});
