import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir, readFile, readdir, rename, rm, stat, writeFile} from 'node:fs/promises';
import {hostname, release} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {makeCancelSignal, openBrowser, renderStill, selectComposition} from '@remotion/renderer';
import {secondsToFrames, type PreparedProject} from '../src/pipeline/project';
import {browserFiles, root} from './catalog';
import {CliUsageError} from './diagnostics';
import {revision} from './edit';

const run = promisify(execFile);
export type StoryOptions = {scene?: string; frames?: number[]; columns: number; width: number; cache?: string};

export function frameList(project: PreparedProject, {scene, frames}: Pick<StoryOptions,'scene'|'frames'>) {
  const scenes = project.scenes.filter(s => scene === undefined || scene === s.id);
  if (!scenes.length) throw new CliUsageError(`Unknown scene ${scene}`);
  const selected = new Set<number>();
  if (frames) {
    for (const f of frames) {
      if (!Number.isInteger(f) || !scenes.some(s => f >= s.startFrame && f < s.startFrame + s.durationInFrames)) {
        throw new CliUsageError(`Frame ${f} is outside the selected timeline`);
      }
      selected.add(f);
    }
  } else {
    for (const s of scenes) {
      const add = (offset: number) => selected.add(s.startFrame + Math.min(s.durationInFrames - 1, offset));
      add(0);
      if (s.transitionOverlapFrames) add(Math.floor(s.transitionOverlapFrames / 2));
      const fps = project.output.fps;
      const motionEnd = (motion: typeof s.motion) => Math.round((motion?.delaySeconds ?? 0) * fps)
        + (motion?.durationSeconds ? secondsToFrames(motion.durationSeconds, fps) : 24);
      const end = Math.max(s.transitionOverlapFrames ?? 0, s.layout === 'canvas' ? 0 : motionEnd(s.motion),
        ...(s.layers ?? []).map(l => l.startFrame + Math.min(l.durationFrames - 1, l.motion ? motionEnd(l.motion) : 0)));
      add(Math.floor((end || s.durationInFrames) / 2));
      add(end || Math.floor(s.durationInFrames / 2));
      add(s.durationInFrames - 1);
    }
  }
  if (!selected.size || selected.size > 100) throw new CliUsageError('Select 1–100 frames with --scene or --frames');
  return [...selected].sort((a,b) => a-b);
}

// ProductionVideo reads the active scenes, their indexes, total count and global project props.
// Preserve all timing metadata and both sides of overlaps when excluding inactive content.
export function frameKey(project: PreparedProject, frame: number, width: number, environment: string) {
  const scenes = project.scenes.map(s => frame >= s.startFrame && frame < s.startFrame + s.durationInFrames
    ? s : {id:s.id,startFrame:s.startFrame,durationInFrames:s.durationInFrames});
  return revision(JSON.stringify({environment,frame,width,project:{...project,scenes}}));
}

async function fingerprint() {
  const paths = (await readdir(join(root,'src'),{recursive:true})).filter(p => /\.tsx?$/.test(p)).sort();
  const code = await Promise.all([...paths.map(p => join('src',p)),'package-lock.json','scripts/storyboard.ts','tsconfig.json']
    .map(async p => [p,revision(await readFile(join(root,p),'utf8'))]));
  const browsers = await browserFiles();
  if (!browsers.length) return;
  const fonts = await run('fc-list',['--format','%{file}\n'],{maxBuffer:8*1024*1024}).catch(() => null);
  if (!fonts?.stdout.trim()) return;
  const files = [...new Set([...browsers,...fonts.stdout.trim().split('\n')])].sort();
  const metadata = await Promise.all(files.map(async path => {
    const info = await stat(path);
    return [path,info.size,info.mtimeMs,info.ctimeMs];
  }));
  return revision(JSON.stringify([code,metadata,hostname(),release(),process.arch,process.version,Intl.DateTimeFormat().resolvedOptions()]));
}

async function saveFrame(path: string, bytes: Buffer) {
  const temp = path + '.' + randomUUID();
  try {
    // One atomic record with a checksum, so an interrupted or corrupt entry is a miss.
    await writeFile(temp, Buffer.concat([Buffer.from(revision(bytes)),bytes]),{flag:'wx'});
    await rename(temp,path);
  } finally {await rm(temp,{force:true});}
}

export async function storyboard(project: PreparedProject, options: StoryOptions, workspace: string, output: string,
  bundleOnce: () => Promise<string>, cancel: ReturnType<typeof makeCancelSignal>, signal: AbortSignal) {
  const frames = frameList(project,options);
  const {width} = options;
  const columns = Math.min(frames.length, options.columns);
  const rows = Math.ceil(frames.length / columns);
  const height = Math.round(width * project.output.height / project.output.width);
  if (width * height * rows * columns > 64_000_000 || Math.max(width*columns,height*rows) > 16384) {
    throw new CliUsageError('Sheet too large. Reduce --width or select fewer frames');
  }
  const env = options.cache ? await fingerprint() : undefined;
  const dir = join(workspace,'frames');
  await mkdir(dir);
  if (env && options.cache) await mkdir(options.cache,{recursive:true});
  const hits: number[] = [];
  const misses: number[] = [];
  let browser: Awaited<ReturnType<typeof openBrowser>> | undefined;
  let composition: Awaited<ReturnType<typeof selectComposition>> | undefined;
  let serveUrl = '';
  const inputProps = {project};
  try {
    for (const [index,frame] of frames.entries()) {
      signal.throwIfAborted();
      const path = join(dir,`${index}.png`);
      const cachePath = env && options.cache && join(options.cache,frameKey(project,frame,width,env) + '.frame');
      if (cachePath) {
        const record = await readFile(cachePath).catch(() => null);
        if (record && record.length > 64 && record.toString('ascii',0,64) === revision(record.subarray(64))) {
          await writeFile(path,record.subarray(64));
          hits.push(frame);
          continue;
        }
      }
      misses.push(frame);
      if (!composition) {
        serveUrl = await bundleOnce();
        browser = await openBrowser('chrome', {forceDeviceScaleFactor: width / project.output.width});
        composition = await selectComposition({serveUrl,id:'ProductionVideo',inputProps,puppeteerInstance:browser,cancelSignal:cancel.cancelSignal});
      }
      await renderStill({composition,serveUrl,inputProps,puppeteerInstance:browser,output:path,imageFormat:'png',
        frame,scale:width/project.output.width,cancelSignal:cancel.cancelSignal});
      if (cachePath) await saveFrame(cachePath,await readFile(path));
    }
    await run('ffmpeg',['-v','error','-i',join(dir,'%d.png'),'-vf',`tile=${columns}x${rows}:padding=4:color=0x303848`,
      '-frames:v','1','-update','1','-y',output],{signal});
  } finally {await browser?.close({silent:true});}
  return {frames,columns,rows,tileWidth:width,hits,misses,cacheEnabled:!!env};
}
