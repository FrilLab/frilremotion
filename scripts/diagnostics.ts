import {AssetResolutionError} from '../src/pipeline/assets';
import {ProjectValidationError} from '../src/pipeline/project';
import {TimelineError} from '../src/pipeline/timeline';

export class CliUsageError extends Error {}

export function failure(error: unknown, command: string) {
  const message = error instanceof Error ? error.message : String(error);
  const cancelled = /cancelled|interrupted/i.test(message) && !(error instanceof ProjectValidationError);
  const input = error instanceof CliUsageError || error instanceof ProjectValidationError || error instanceof TimelineError ||
    error instanceof AssetResolutionError || error instanceof SyntaxError;
  const exitCode = input ? 2 : cancelled ? 130 : 1;
  const errno = (error as NodeJS.ErrnoException)?.code;
  const code = error instanceof TimelineError || error instanceof AssetResolutionError ? error.code
    : error instanceof CliUsageError ? 'USAGE'
    : error instanceof SyntaxError || message.includes('JSON parse error') ? 'INVALID_JSON'
    : error instanceof ProjectValidationError ? message.includes('revision conflict') ? 'REVISION_CONFLICT' : 'SCHEMA_INVALID'
    : cancelled ? 'CANCELLED' : errno === 'ENOSPC' ? 'DISK_FULL'
    : errno === 'ENOENT' ? 'FILE_NOT_FOUND' : errno === 'EEXIST' ? 'FILE_EXISTS'
    : /TTS|speech|supertonic|synthesi/i.test(message) ? 'SPEECH_FAILED'
    : /caption/i.test(message) ? 'CAPTION_INVALID'
    : ['render','preview','gif','thumbnail','still','storyboard'].includes(command) ? 'RENDER_FAILED' : 'PREPARATION_FAILED';
  const issues = error instanceof ProjectValidationError ? error.issues : [message];
  const errors = issues.map(detail => {
    const path = detail.match(/^(?:[\w.[\]-]+|\/\S+)(?= )/)?.[0];
    const [,sceneId,layerId] = detail.match(/\bscene ([\w.-]+)(?: layer ([\w.-]+))?/i) ?? [];
    const suggestion = code === 'REVISION_CONFLICT' ? 'Run project inspect and rebase the operations.'
      : code === 'DISK_FULL' ? 'Check free space with doctor and select a different temporary or output directory.'
      : code === 'SPEECH_FAILED' ? 'Check providers list and pass prepared narration.audio or --tts-provider.'
      : error instanceof AssetResolutionError ? 'Check local paths relative to the project and the asset manifest.'
      : error instanceof TimelineError ? 'Check references and local frame windows with project inspect.'
      : input ? 'Correct the indicated field using schema or capabilities, then retry.' : 'Check doctor and rerun validate before rendering.';
    return {code,message:detail,path:error instanceof ProjectValidationError ? path : undefined,sceneId,layerId,
      ...(error instanceof TimelineError ? error.context : {}),severity:'error',recoverable:exitCode === 2 || code === 'DISK_FULL',suggestion};
  });
  return {success:false,exitCode,errors};
}
