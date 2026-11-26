import {Composition} from 'remotion';
import {SmokeTest} from './compositions/SmokeTest';

export const Root = () => (
  <Composition
    id="SmokeTest"
    component={SmokeTest}
    durationInFrames={60}
    fps={30}
    width={1280}
    height={720}
    defaultProps={{title: 'FrilRemotion'}}
  />
);
