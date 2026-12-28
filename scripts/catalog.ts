import {execFile} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {readdir, statfs} from 'node:fs/promises';
import {cpus, freemem, totalmem, tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {resolveCloudRenderEnv} from '../src/integrations/cloud';
import {MOTION_PRESETS, PROJECT_SCHEMA_VERSION, ProjectValidationError, SCENE_LAYOUTS, visualRequirements} from '../src/pipeline/project';
import {resolveMotionOptions} from '../src/video/motion';
import {operations} from './edit';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name: string) => JSON.parse(readFileSync(join(root,name),'utf8'));
export const schema = read('schemas/video-project.v1.schema.json');
const pkg = read('package.json');
const scene = schema.$defs.scene;
const transition = scene.properties.transition;
const run = promisify(execFile);
async function probe(binary: string, args: string[]) {
  try {
    const {stdout,stderr} = await run(binary,args,{timeout:5000, maxBuffer:8*1024*1024});
    return (stdout || stderr).trim().split('\n')[0];
  } catch {return null;}
}

export async function browserFiles() {
  const base = join(root,'node_modules/.remotion/chrome-headless-shell');
  const entries = await readdir(base,{recursive:true,withFileTypes:true}).catch(() => []);
  return entries.filter(e => e.isFile() && /^chrome-headless-shell(\.exe)?$/.test(e.name)).map(e => join(e.parentPath,e.name)).sort();
}

const model = process.env.SUPERTONIC_CACHE_DIR;
const python = process.env.FRILREMOTION_SUPERTONIC_PYTHON;
export const speechNames = ['google-cloud','macos-say','supertonic','mock'] as const;
async function providers() {
  const [whisper, ffmpeg, installed] = await Promise.all([
    probe('whisper',['--help']), probe('ffmpeg',['-version']),
    python ? probe(python,['-c','import importlib.util; print(bool(importlib.util.find_spec("supertonic")))']) : null,
  ]);
  const configured = {
    'google-cloud': !!process.env.GOOGLE_TTS_API_KEY,
    'macos-say': process.platform === 'darwin' && existsSync('/usr/bin/say') && !!ffmpeg,
    supertonic: !!model && installed === 'True' && ['onnx','voice_styles'].every(key => existsSync(join(model,key))),
    mock: true,
  };
  return [
    ...speechNames.map(id => ({id, kind:'tts', cli:true, configured: configured[id], billable:id === 'google-cloud'})),
    {id:'transcript-file', kind:'stt', cli:false, configured:true},
    {id:'local-whisper-cli', kind:'stt', cli:false, configured:!!whisper},
    {id:'openai-whisper', kind:'stt', cli:false, configured:!!process.env.OPENAI_API_KEY, billable:true},
  ];
}

async function space(path: string) {
  let ancestor = resolve(path);
  while (!existsSync(ancestor) && dirname(ancestor) !== ancestor) ancestor = dirname(ancestor);
  const fs = await statfs(ancestor).catch(() => null);
  return {path, exists: existsSync(path), freeBytes: fs && fs.bavail * fs.bsize};
}
export async function doctor(cache: string, output: string, cacheBytes: number) {
  const [ffmpeg, ffprobe, pythonVersion, browsers, font, providerStatus] = await Promise.all([
    probe('ffmpeg',['-version']),probe('ffprobe',['-version']),probe(python || 'python3',['--version']),
    browserFiles(), probe('fc-match',['sans:lang=ko']),providers(),
  ]);
  return {platform:process.platform,arch:process.arch,node:process.version,remotion:pkg.dependencies.remotion,
    cpuCount:cpus().length,freeMemory:freemem(),totalMemory:totalmem(),ffmpeg,ffprobe,pythonVersion,browsers,
    koreanFontCandidate:font,providers:providerStatus,cache:{...await space(cache),bytes:cacheBytes},
    output:await space(output),temporary:await space(resolveCloudRenderEnv().tempDir ?? tmpdir())};
}

export const catalogCommands = ['components','motions','transitions','providers','capabilities'];
export async function catalog(command: string, args: string[], field?: string) {
  const groups = {
    components: SCENE_LAYOUTS, motions: MOTION_PRESETS, transitions: transition.properties.type.enum as string[],
    providers: [...speechNames,'transcript-file','local-whisper-cli','openai-whisper'],
  };
  if (command === 'capabilities') return {version:pkg.version,schemaVersion:PROJECT_SCHEMA_VERSION,...groups,
    layerKinds:schema.$defs.layer.properties.kind.enum, operations, commands:['project init','project inspect','project edit','doctor','schema','validate','render','preview','storyboard','still','thumbnail','gif','batch',...catalogCommands],
    installable:read('registry.json').items.map(({name,description}:{name:string;description:string}) => ({name,description}))};
  const ids: readonly string[] = groups[command as keyof typeof groups];
  const [action,id] = args;
  if (action === 'list' && args.length === 1) return command === 'providers' ? providers() : ids;
  if (action !== 'describe' || args.length !== 2 || !ids.includes(id)) throw new ProjectValidationError([`Use ${command} list or ${command} describe <id>`]);
  if (command === 'providers') return (await providers()).find(p => p.id === id);
  if (command === 'motions') {
    const {fps: _, ...defaults} = resolveMotionOptions({preset:id as typeof MOTION_PRESETS[number],fps:30});
    return {id, defaults, schema:scene.properties.motion};
  }
  if (command === 'transitions') return {id,defaultSeconds:id === 'cut' ? 0 : 0.35,schema:transition,limit:'half the shorter adjacent scene'};
  const visual = visualRequirements(id);
  const required = [...scene.required, ...Object.keys(visual ? {visual} : id === 'chart' ? {chart:true} : id === 'canvas' ? {layers:true} : {})];
  const properties = {...scene.properties, layout:{const:id},layers:{...scene.properties.layers,items:schema.$defs.layer}};
  if (field && !Object.hasOwn(properties,field)) throw new ProjectValidationError([`Unknown scene field ${field}`]);
  return {id,required,visual, timing:'durationSeconds or narration',properties:field ? {[field]:properties[field]} : properties,
    references:'Resolve $ref against the schema command output'};
}
