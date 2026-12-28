import {execFile as execFileCallback} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {promisify} from 'node:util';
import type {AutomationRenderResponse} from '../../src/integrations/windmill';
import {validateProject, type VideoProject} from '../../src/pipeline/project';
import {createExplanationScene, createNewsHeadlineScene, createOutroScene} from '../../src/templates';

const execFile = promisify(execFileCallback);

/**
 * Consumer-side article input shape (kept in examples/, outside the reusable core).
 */
export type ArticleAutomationInput = {
  projectId: string;
  title: string;
  category?: string;
  language?: string;
  aspectRatio?: '9:16' | '16:9' | '1:1' | '4:5';
  fps?: number;
  headline: string;
  subheadline?: string;
  sections: Array<{
    id?: string;
    label?: string;
    heading: string;
    body: string;
    bullets?: string[];
    durationSeconds?: number;
    narrationText?: string;
    narrationAudio?: string;
  }>;
  outro?: {
    heading: string;
    message?: string;
    cta?: string;
    durationSeconds?: number;
    narrationText?: string;
    narrationAudio?: string;
  };
  sources?: Array<{title?: string; url?: string; creator?: string; license?: string}>;
  attribution?: string[];
};

const dimensionsForAspect = (aspectRatio: ArticleAutomationInput['aspectRatio']): {width: number; height: number} => {
  switch (aspectRatio) {
    case '16:9': return {width: 1920, height: 1080};
    case '1:1': return {width: 1080, height: 1080};
    case '4:5': return {width: 1080, height: 1350};
    case '9:16':
    default:
      return {width: 1080, height: 1920};
  }
};

export const articleToVideoProject = (input: ArticleAutomationInput): VideoProject => {
  const {width, height} = dimensionsForAspect(input.aspectRatio ?? '9:16');
  const fps = input.fps ?? 30;
  const scenes = [
    createNewsHeadlineScene({
      id: 'opening',
      category: input.category ?? 'BRIEFING',
      headline: input.headline,
      subheadline: input.subheadline,
      durationSeconds: 4,
    }),
    ...input.sections.map((section, idx) => createExplanationScene({
      id: section.id ?? `section-${idx + 1}`,
      label: section.label ?? `POINT ${String(idx + 1).padStart(2, '0')}`,
      heading: section.heading,
      explanation: section.body,
      bullets: section.bullets,
      durationSeconds: section.durationSeconds ?? 6,
      narrationText: section.narrationText,
      narrationAudio: section.narrationAudio,
    })),
    createOutroScene({
      id: 'outro',
      heading: input.outro?.heading ?? input.title,
      message: input.outro?.message,
      cta: input.outro?.cta,
      durationSeconds: input.outro?.durationSeconds ?? 4,
      narrationText: input.outro?.narrationText,
      narrationAudio: input.outro?.narrationAudio,
    }),
  ];

  return validateProject({
    schemaVersion: 1,
    projectId: input.projectId,
    title: input.title,
    language: input.language ?? 'ko-KR',
    output: {width, height, fps},
    scenes,
    metadata: {
      aspectRatio: input.aspectRatio ?? '9:16',
    },
    ...(input.sources ? {sources: input.sources} : {}),
    ...(input.attribution ? {attribution: input.attribution} : {}),
  });
};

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
