import { PerspectiveCamera, Vector3 } from 'three';
import {
  CAMERA_CONFIG,
  CAMERA_VIEW_IDS,
  type CameraView,
  type CameraViewId,
} from '../config/camera.ts';

export interface StudioCamera {
  camera: PerspectiveCamera;
  /** Look-at point; also the depth-of-field focus target. */
  target: Vector3;
}

export function isCameraViewId(value: string | null): value is CameraViewId {
  return value !== null && (CAMERA_VIEW_IDS as readonly string[]).includes(value);
}

/** Reads a `?view=threeQuarter|reference|profile|front|top|exploded` override (QA, previews). */
export function parseCameraView(search: string): CameraViewId | null {
  const value = new URLSearchParams(search).get('view');
  return isCameraViewId(value) ? value : null;
}

export function createCamera(
  aspect: number,
  view: CameraViewId = CAMERA_CONFIG.defaultView,
): StudioCamera {
  const { fov, near, far } = CAMERA_CONFIG;
  const camera = new PerspectiveCamera(fov, aspect, near, far);
  const target = new Vector3();
  applyCameraView(camera, target, view);
  return { camera, target };
}

/** Moves the camera to a named view; `target` is updated in place so DOF follows it. */
export function applyCameraView(
  camera: PerspectiveCamera,
  target: Vector3,
  view: CameraViewId,
): void {
  const settings: CameraView = CAMERA_CONFIG.views[view];
  const { position, target: lookAt, up } = settings;
  camera.position.set(position.x, position.y, position.z);
  camera.up.set(up.x, up.y, up.z);
  target.set(lookAt.x, lookAt.y, lookAt.z);
  camera.lookAt(target);
  camera.fov = settings.fov ?? CAMERA_CONFIG.fov;
  camera.updateProjectionMatrix();
}

export function updateCameraAspect(camera: PerspectiveCamera, width: number, height: number): void {
  camera.aspect = width / Math.max(height, 1);
  camera.updateProjectionMatrix();
}
