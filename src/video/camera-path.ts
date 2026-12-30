export type Point3 = readonly [number, number, number];
export type CameraPose = {position: Point3; target: Point3; fov: number};
export type CameraKey = CameraPose & {
  frame: number;
  /** Interpolation from this key to the next one. */
  easing?: 'smooth' | 'linear' | 'hold';
};

function checkPose({position, target, fov}: CameraPose) {
  if (position.length !== 3 || target.length !== 3 ||
      ![...position, ...target, fov].every(Number.isFinite) ||
      fov <= 0 || fov >= 180 || position.every((x, i) => x === target[i])) {
    throw new RangeError('Expected distinct finite 3D eye and target points and FOV in (0, 180)');
  }
}

/** Evaluate a look-at camera at any frame, including subframes, without playback state. */
export function cameraAtFrame(keys: readonly CameraKey[], frame: number): CameraPose {
  if (!keys.length || !Number.isFinite(frame)) throw new RangeError('A path and finite frame are required');
  for (const [i, key] of keys.entries()) {
    if (!Number.isSafeInteger(key.frame) || (i > 0 && keys[i - 1].frame >= key.frame)) {
      throw new RangeError('Key frames must be strictly increasing integers');
    }
    checkPose(key);
  }
  const next = keys.findIndex(k => k.frame > frame);
  const a = keys[next < 0 ? keys.length - 1 : Math.max(0, next - 1)];
  const b = next > 0 ? keys[next] : a;
  const u = a === b ? 0 : (frame - a.frame) / (b.frame - a.frame);
  const t = a.easing === 'hold' ? 0 : a.easing === 'linear' ? u : u * u * (3 - 2 * u);
  const mix = (x: number, y: number) => x * (1 - t) + y * t;
  const point = (p: Point3, q: Point3): Point3 => [mix(p[0], q[0]), mix(p[1], q[1]), mix(p[2], q[2])];
  const pose = {position: point(a.position, b.position), target: point(a.target, b.target), fov: mix(a.fov, b.fov)};
  checkPose(pose);
  return pose;
}
