import {Composition} from 'remotion';
import {SmokeTest} from './compositions/SmokeTest';
import {ProductionVideo, prepareVideoMetadata, type ProductionVideoProps} from './video/ProductionVideo';
import {PREVIEW_PROJECT} from './video/preview-project';

export const Root = () => (
  <>
    <Composition
      id="SmokeTest"
      component={SmokeTest}
      durationInFrames={60}
      fps={30}
      width={1280}
      height={720}
      defaultProps={{title: 'FrilRemotion'}}
    />
    <Composition
      id="ProductionVideo"
      component={ProductionVideo}
      durationInFrames={PREVIEW_PROJECT.durationInFrames}
      fps={PREVIEW_PROJECT.output.fps}
      width={PREVIEW_PROJECT.output.width}
      height={PREVIEW_PROJECT.output.height}
      defaultProps={{project: PREVIEW_PROJECT}}
      calculateMetadata={({props}) => prepareVideoMetadata(props.project)}
    />
  </>
);
