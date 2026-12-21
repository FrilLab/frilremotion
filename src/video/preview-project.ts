import type {PreparedProject} from '../pipeline/project';

export const PREVIEW_PROJECT: PreparedProject = {
  schemaVersion: 1,
  projectId: 'preview',
  title: 'A clear idea, one scene at a time',
  language: 'en',
  output: {width: 1080, height: 1920, fps: 30},
  durationInFrames: 90,
  theme: {background: '#0a1020', foreground: '#f5f7ff', accent: '#62e6c5'},
  scenes: [{
    id: 'preview',
    layout: 'headline',
    text: 'A clear idea\nin a short video',
    durationSeconds: 3,
    startFrame: 0,
    durationInFrames: 90,
    animation: 'fade-up',
  }],
  captions: [],
};
