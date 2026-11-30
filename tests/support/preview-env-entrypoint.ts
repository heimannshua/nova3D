import {execFile} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);
const repo = resolve(import.meta.dirname, '../..');
const SECRET_MARKER = 'fixture-secret-must-never-be-echoed';

export type PreviewEntrypointCase = {
  name: string;
  env: Record<string, string>;
  status: number;
  receipt: string;
};

export async function runPreviewEntrypoint(testCase: PreviewEntrypointCase) {
  const directory = mkdtempSync(join(tmpdir(), 'nova3d-preview-prebuild-'));
  const tripwire = join(directory, 'fetch-called');
  const preloadSource = `import {writeFileSync} from 'node:fs';\n` +
    `globalThis.fetch = () => { writeFileSync(${JSON.stringify(tripwire)}, 'called'); throw new Error('fetch tripwire fired'); };\n`;
  const preload = `--import=data:text/javascript,${encodeURIComponent(preloadSource)}`;

  try {
    let status = 0;
    let stdout = '';
    let stderr = '';
    try {
      const result = await execFileAsync('npm', ['run', 'prebuild', '--silent'], {
        cwd: repo,
        env: {PATH: process.env.PATH ?? '', NODE_ENV: 'test', NODE_OPTIONS: preload, ...testCase.env},
        encoding: 'utf8',
        timeout: 20_000,
      });
      stdout = result.stdout;
      stderr = result.stderr;
    } catch (error) {
      const child = error as Error & {code?: number | string; stdout?: string; stderr?: string};
      status = typeof child.code === 'number' ? child.code : 1;
      stdout = child.stdout ?? '';
      stderr = child.stderr ?? '';
    }
    return {
      status,
      stdout,
      stderr,
      fetchCalled: (() => {
        try {
          readFileSync(tripwire);
          return true;
        } catch {
          return false;
        }
      })(),
      secretEchoed: `${stdout}\n${stderr}`.includes(SECRET_MARKER),
    };
  } finally {
    rmSync(directory, {recursive: true, force: true});
  }
}
