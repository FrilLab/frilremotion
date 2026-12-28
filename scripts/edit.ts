import {createHash, randomUUID} from 'node:crypto';
import {lstat, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import Ajv from 'ajv/dist/2020';
import {ProjectValidationError, validateProject, type ProjectScene, type VideoProject} from '../src/pipeline/project';
import type {SceneLayer} from '../src/pipeline/layers';
import type {PreparedResult} from '../src/pipeline/prepare';
import {inspectQuality} from '../src/pipeline/quality';

export const revision = (source: string | Buffer) => createHash('sha256').update(source).digest('hex');
export const operations = {
  addScene: ['scene', 'beforeId?'], removeScene: ['sceneId'], moveScene: ['sceneId', 'beforeId?'],
  duplicateScene: ['sceneId', 'newId', 'beforeId?'], updateScene: ['sceneId', 'changes'],
  addLayer: ['sceneId', 'layer'], removeLayer: ['sceneId', 'layerId'], updateLayer: ['sceneId', 'layerId', 'changes'],
  updateText: ['sceneId', 'layerId?', 'value'], updateMotion: ['sceneId', 'layerId?', 'value'],
  updateTiming: ['sceneId', 'layerId?', 'durationFrames'], updateAudio: ['changes'],
  updateCaption: ['index', 'changes'], replaceAsset: ['assetId', 'changes'],
};
type RecordValue = Record<string, unknown>;
function invalid(message: string): never {throw new ProjectValidationError([message]);}
function object(input: unknown, path: string): RecordValue {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid(`${path} needs an object`);
  return input as RecordValue;
}
function checkKeys(obj: RecordValue, keys: string[], path: string) {
  for (const key of Object.keys(obj)) {
    if (!keys.includes(key) && !keys.includes(key + '?')) invalid(`${path}.${key} is unsupported`);
  }
  for (const key of keys) if (!key.endsWith('?') && !Object.hasOwn(obj,key)) invalid(`${path}.${key} is required`);
}

/** Changes replace individual fields. null removes a field. IDs are immutable. */
function change(target: RecordValue, changes: unknown, at: string) {
  for (const [key,value] of Object.entries(object(changes, at + '.changes'))) {
    if (['id','__proto__','constructor','prototype'].includes(key)) invalid(`${at}.changes.${key} is reserved`);
    if (value === null) {
      if (!Object.hasOwn(target,key)) invalid(`${at}.changes.${key} does not exist`);
      delete target[key];
    } else target[key] = value;
  }
}

export function applyOperations(input: VideoProject, request: unknown, schema: object) {
  const patch = object(request, 'patch');
  checkKeys(patch, ['operations','revision?'], 'patch');
  if (!Array.isArray(patch.operations) || !patch.operations.length || patch.operations.length > 500) invalid('operations requires 1 to 500 entries');
  const project = structuredClone(input);
  const scenes = project.scenes;
  for (const [i, item] of patch.operations.entries()) {
    const at = `operations[${i}]`;
    const data = object(item, at);
    const op = data.op;
    if (typeof op !== 'string' || !Object.hasOwn(operations, op)) invalid(`${at}.op is unsupported`);
    checkKeys(data, ['op', ...operations[op as keyof typeof operations]], at);
    for (const field of ['sceneId','layerId','beforeId','newId','assetId']) {
      if (field in data && (typeof data[field] !== 'string' || !data[field])) invalid(`${at}.${field} requires an ID`);
    }
    const find = (id: unknown) => scenes.find(s => s.id === id) ?? invalid(`${at} unknown scene ${id}`);
    const insert = (scene: ProjectScene) => {
      if (scenes.some(s => s.id === scene.id)) invalid(`${at} duplicate scene ${scene.id}`);
      scenes.splice(data.beforeId ? scenes.indexOf(find(data.beforeId)) : scenes.length, 0, scene);
    };
    if (op === 'addScene') {
      insert(structuredClone(object(data.scene, at + '.scene')) as ProjectScene);
      continue;
    }
    if (op === 'updateAudio') {
      change(project.audio ??= {}, data.changes, at);
      continue;
    }
    if (op === 'replaceAsset') {
      const id = data.assetId as string;
      if (!project.assets || !Object.hasOwn(project.assets,id)) invalid(`${at} unknown asset ${id}`);
      change(project.assets[id], data.changes, at);
      continue;
    }
    if (op === 'updateCaption') {
      if (!Number.isInteger(data.index) || !project.captions?.[data.index as number]) invalid(`${at}.index must identify an explicit caption`);
      change(project.captions[data.index as number], data.changes, at);
      continue;
    }
    const scene = find(data.sceneId);
    if (scene.layers !== undefined && (!Array.isArray(scene.layers) || scene.layers.some(l => !l || typeof l !== 'object'))) invalid(`${at} invalid layers`);
    const layer = data.layerId === undefined ? undefined :
      scene.layers?.find(l => l.id === data.layerId) ?? invalid(`${at}.layerId unknown layer ${data.layerId} in scene ${scene.id}`);
    const target = layer ?? scene;
    switch (op) {
      case 'moveScene':
      case 'removeScene':
        scenes.splice(scenes.indexOf(scene), 1);
        if (op === 'moveScene') insert(scene);
        break;
      case 'duplicateScene': insert({...structuredClone(scene), id: data.newId as string}); break;
      case 'addLayer': {
        const added = structuredClone(object(data.layer, at + '.layer')) as SceneLayer;
        if (scene.layers?.some(l => l.id === added.id)) invalid(`${at} duplicate layer ${added.id}`);
        (scene.layers ??= []).push(added);
        break;
      }
      case 'removeLayer': scene.layers!.splice(scene.layers!.indexOf(layer!),1); break;
      case 'updateScene':
      case 'updateLayer':
        if (Object.hasOwn(object(data.changes,at),'layers')) invalid(`${at} use layer operations to edit layers`);
        change(target, data.changes, at);
        break;
      case 'updateText':
        if (layer && layer.kind !== 'text') invalid(`${at} requires a text layer`);
        change(target, {text: data.value}, at);
        break;
      case 'updateMotion': change(target, {motion: data.value}, at); break;
      case 'updateTiming': {
        const frames = data.durationFrames as number;
        if (!Number.isSafeInteger(frames) || frames < 1) invalid(`${at}.durationFrames must be a positive integer`);
        if (layer) layer.durationFrames = frames;
        else scene.durationSeconds = frames / project.output.fps;
        break;
      }
    }
  }
  validateProject(project);
  const validator = new Ajv({strict: false, ownProperties: true}).compile(schema);
  if (!validator(project)) {
    const e = validator.errors![0];
    invalid(`${e.instancePath || '/'} ${e.message} ${JSON.stringify(e.params)}`);
  }
  return project;
}

export async function editFile(path: string, patchPath: string, schema: object,
  prepare: (project: VideoProject) => Promise<PreparedResult>, apply: boolean, backup?: string) {
  const info = await lstat(path);
  if (!info.isFile()) invalid('Edit requires a regular project file');
  const original = await readFile(path, 'utf8');
  const input = validateProject(JSON.parse(original));
  const request = object(JSON.parse(await readFile(patchPath,'utf8')), 'patch');
  const before = revision(original);
  if (request.revision !== undefined && request.revision !== before) invalid('revision conflict. Inspect the current project before retrying');
  const next = applyOperations(input, request, schema);
  const prepared = await prepare(next);
  const changed = [...new Set([...input.scenes,...next.scenes].map(s => s.id))].filter(id =>
    !isDeepStrictEqual(input.scenes.find(s => s.id === id),next.scenes.find(s => s.id === id)));
  const reordered = !isDeepStrictEqual(input.scenes.map(s => s.id),next.scenes.map(s => s.id));
  const globals = (['audio','assets','captions'] as const).filter(k => !isDeepStrictEqual(input[k],next[k]));
  const timeline = reordered || changed.some(id => {
    const a = input.scenes.find(s => s.id === id);
    const b = next.scenes.find(s => s.id === id);
    return a?.durationSeconds !== b?.durationSeconds || !isDeepStrictEqual(a?.transition,b?.transition) || !isDeepStrictEqual(a?.narration,b?.narration);
  });
  const all = timeline || globals.length > 0;
  const affected = prepared.project.scenes.filter(s => all || changed.includes(s.id));
  const serialized = isDeepStrictEqual(input,next) ? original : JSON.stringify(next,null,2) + '\n';
  if (apply && original !== serialized) {
    const temp = path + '.' + randomUUID() + '.tmp';
    const lock = path + '.fril-edit.lock';
    await writeFile(lock, String(process.pid), {flag:'wx'});
    try {
      await writeFile(temp, serialized, {flag:'wx',mode: info.mode & 0o777});
      if (await readFile(path,'utf8') !== original) invalid('revision conflict. File changed during validation');
      if (backup) await writeFile(backup,original,{flag:'wx',mode:0o600});
      await rename(temp,path);
    } finally {
      await Promise.all([rm(temp,{force:true}),rm(lock,{force:true})]);
    }
  }
  return {applied: apply && serialized !== original, before, revision: revision(serialized), changed, reordered, globals,
    affected: affected.map(s => ({id:s.id,from:s.startFrame,toExclusive:s.startFrame+s.durationInFrames})),
    warnings: prepared.warnings, quality: inspectQuality(prepared.project), speechCache: prepared.speechCache};
}
