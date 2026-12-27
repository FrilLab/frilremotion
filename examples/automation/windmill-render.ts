import {execFile as execFileCallback} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {promisify} from 'node:util';
import {articleToVideoProject, type ArticleAutomationInput, type AutomationRenderResponse} from '../../src/integrations/windmill';

const execFile = promisify(execFileCallback);

/**
 * Windmill-compatible non-interactive automation entrypoint.
 *
 * Flow:
 *   Article JSON -> Validated VideoProject JSON -> CLI validate -> CLI render -> JSON response
 *
 * Does NOT upload to YouTube or R2; external workflow orchestrators own publishing/storage.
 */
export async function main(
  input: ArticleAutomationInput,
  options: {workDir?: string; outputFile?: string; dryRun?: boolean; overwrite?: boolean} = {},
): Promise<AutomationRenderResponse> {
  const workDir = resolve(options.workDir ?? join(process.cwd(), 'out/automation', input.projectId));
  const projectPath = join(workDir, 'project.json');
  const outputPath = resolve(options.outputFile ?? join(workDir, `${input.projectId}.mp4`));
  const thumbnailPath = outputPath.replace(/\.mp4$/i, '.png');
  const vttPath = outputPath.replace(/\.mp4$/i, '.vtt');

  await mkdir(dirname(projectPath), {recursive: true});
  const project = articleToVideoProject(input);
  await writeFile(projectPath, `${JSON.stringify(project, null, 2)}\n`, 'utf8');

  const tsxBin = resolve(process.cwd(), 'node_modules/.bin/tsx');
  const cliScript = resolve(process.cwd(), 'scripts/video.ts');
  const cliArgs = options.dryRun
    ? [cliScript, 'validate', projectPath]
    : [
        cliScript,
        'render',
        projectPath,
        '--output', outputPath,
        '--thumbnail', thumbnailPath,
        '--vtt', vttPath,
        '--concurrency', '1',
        '--log-format', 'json',
        ...(options.overwrite ? ['--overwrite'] : []),
      ];

  try {
    const {stdout} = await execFile(tsxBin, cliArgs, {maxBuffer: 16 * 1024 * 1024});
    const parsed = JSON.parse(stdout) as {durationSeconds?: number; warnings?: string[]; srt?: string};
    return {
      ok: true,
      exitCode: 0,
      projectId: project.projectId,
      ...(options.dryRun ? {} : {outputPath, thumbnailPath, vttPath, ...(parsed.srt ? {srtPath: parsed.srt} : {})}),
      ...(parsed.durationSeconds !== undefined ? {durationSeconds: parsed.durationSeconds} : {}),
      warnings: parsed.warnings ?? [],
    };
  } catch (error) {
    const err = error as Error & {code?: number; stderr?: string};
    return {
      ok: false,
      exitCode: typeof err.code === 'number' ? err.code : 1,
      projectId: project.projectId,
      warnings: [],
      error: err.stderr?.trim() || err.message,
    };
  }
}

// CLI execution support: tsx examples/automation/windmill-render.ts <article.json> [--dry-run]
const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isEntrypoint) {
  const inputFile = process.argv[2];
  const dryRun = process.argv.includes('--dry-run');
  if (!inputFile) {
    process.stderr.write('Usage: tsx examples/automation/windmill-render.ts <article.json> [--dry-run]\n');
    process.exitCode = 2;
  } else {
    readFile(resolve(inputFile), 'utf8')
      .then((raw) => main(JSON.parse(raw) as ArticleAutomationInput, {dryRun, overwrite: true}))
      .then((result) => {
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        process.exitCode = result.exitCode;
      })
      .catch((err: unknown) => {
        process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
        process.exitCode = 1;
      });
  }
}
