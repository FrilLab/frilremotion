import React from 'react';
import {AbsoluteFill, Img, Sequence, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {layerPosition, layerTransform, type TimedLayer} from '../pipeline/layers';
import {GsapMotion} from './components';
import {KOREAN_TEXT_STYLE} from './tokens';

const Layer: React.FC<{layer: TimedLayer}> = ({layer}) => {
  const {width, height} = useVideoConfig();
  const transform = layerTransform(layer.keyframes ?? [], useCurrentFrame());
  return (
    <div style={{
      position: 'absolute', ...layerPosition(layer, width, height), width: layer.width, height: layer.height,
      zIndex: layer.zIndex ?? 0, opacity: transform.opacity,
      transform: `translate(${transform.x}px, ${transform.y}px) rotate(${transform.rotation}deg) scale(${transform.scale})`,
    }}>
      <GsapMotion preset="none" motion={layer.motion} sceneDurationInFrames={layer.durationFrames} style={{width: '100%', height: '100%'}}>
        <div style={{
          width: '100%', height: '100%', overflow: 'hidden', borderRadius: layer.radius,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          backgroundColor: layer.kind === 'rect' ? layer.color : undefined,
        }}>
          {layer.kind === 'image' && <Img src={staticFile(layer.src)} alt={layer.alt} style={{width: '100%', height: '100%', objectFit: layer.fit ?? 'cover'}} />}
          {layer.kind === 'text' && <div style={{...KOREAN_TEXT_STYLE, width: '100%', textAlign: 'center', color: layer.color, fontSize: layer.fontSize, fontWeight: 750, lineHeight: 1.15}}>{layer.text}</div>}
        </div>
      </GsapMotion>
    </div>
  );
};

/** Keep z-order local to the scene, including during overlapping transitions. */
export const LayerStack: React.FC<{layers: TimedLayer[]}> = ({layers}) => (
  <AbsoluteFill style={{isolation: 'isolate'}}>
    {layers.map(layer => (
      <Sequence layout="none" key={layer.id} name={layer.id} from={layer.startFrame} durationInFrames={layer.durationFrames}>
        <Layer layer={layer} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
