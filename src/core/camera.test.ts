import { describe, expect, it } from 'vitest';
import { CAMERA_CONFIG, type CameraViewId } from '../config/camera.ts';
import { parseCameraView } from './camera.ts';

describe('?view=, a still from a named camera', () => {
  it('reads every view of the camera config', () => {
    for (const id of Object.keys(CAMERA_CONFIG.views) as CameraViewId[]) {
      expect(parseCameraView(`?view=${id}`)).toBe(id);
    }
  });

  it('is absent without a view or with an unknown one', () => {
    for (const search of ['', '?view=', '?view=sideways', '?quality=low', '?view=THREEQUARTER']) {
      expect(parseCameraView(search)).toBeNull();
    }
  });
});
