import { PerspectiveCamera, Vector3 } from 'three';
import { CAMERA_CONFIG } from '../config/camera.ts';

export interface StudioCamera {
  camera: PerspectiveCamera;
  target: Vector3;
}

export function createCamera(aspect: number): StudioCamera {
  const { fov, near, far, position, target } = CAMERA_CONFIG;
  const camera = new PerspectiveCamera(fov, aspect, near, far);
  camera.position.set(position.x, position.y, position.z);
  const lookAt = new Vector3(target.x, target.y, target.z);
  camera.lookAt(lookAt);
  return { camera, target: lookAt };
}

export function updateCameraAspect(camera: PerspectiveCamera, width: number, height: number): void {
  camera.aspect = width / Math.max(height, 1);
  camera.updateProjectionMatrix();
}
