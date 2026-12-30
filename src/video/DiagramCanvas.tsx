import {useLayoutEffect, useRef} from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';

type Paint = (
  context: CanvasRenderingContext2D,
  frame: number,
  fps: number,
) => void;

/** Render a synchronous, seekable local canvas painter in a composition or sequence. */
export function DiagramCanvas({paint, label}: {paint: Paint; label: string}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const frame = useCurrentFrame();
  const {width, height, fps} = useVideoConfig();
  useLayoutEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) throw new Error('2D canvas is unavailable');
    context.reset();
    paint(context, frame, fps);
  }, [paint, frame, fps, width, height]);
  return <canvas ref={ref} width={width} height={height} aria-label={label} />;
}
