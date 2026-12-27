import type React from 'react';
import type {PreparedProject, PreparedScene} from '../../pipeline/project';
import type {ResponsiveTokens} from '../tokens';

export type SceneRendererContext = {
  scene: PreparedScene;
  sceneIndex: number;
  project: PreparedProject;
  tokens: ResponsiveTokens;
  accent: string;
  secondaryAccent: string;
  foreground: string;
};

export type SceneRenderer = (ctx: SceneRendererContext) => React.ReactNode;

const registry = new Map<string, SceneRenderer>();

/** Register a custom scene renderer without modifying the core composer. */
export const registerSceneLayout = (layout: string, renderer: SceneRenderer): void => {
  if (!layout.trim()) throw new Error('Scene layout name must be non-empty');
  registry.set(layout, renderer);
};

export const getSceneRenderer = (layout: string): SceneRenderer | undefined => registry.get(layout);

export const listSceneLayouts = (): string[] => [...registry.keys()].sort();
