import { parseDriveOutAt } from '../animation/drive-out.ts';
import { parseIntroMode, type IntroMode } from '../animation/intro.ts';
import type { CameraViewId } from '../config/camera.ts';
import { parseCameraView } from './camera.ts';
import { parseScrollAt } from './scroll.ts';

/**
 * What the page's address asks for (README, "URL parameters"). The live page has none of
 * them; the previews and the tests open stills: a named view, a moment of the drive-in, of
 * the scroll scene or of the ride-off.
 */
export interface PageMode {
  /** ?view=: a still of the assembled bike; the other stills are then ignored. */
  cameraView: CameraViewId | null;
  /** ?driveOutAt=: the scroll scene at its end, the bike on its way off, at that time. */
  driveOutAt: number | null;
  /** ?scrollAt=, or 1 for a ride-off still: the scroll scene held at that share. */
  scrollAt: number | null;
  /** The drive-in plays, is skipped (views, the scroll scene) or held (?introAt=). */
  introMode: IntroMode;
  /** One of the stills: a frame that does not change by itself, its film noise held still. */
  still: boolean;
}

export function parsePageMode(search: string): PageMode {
  const cameraView = parseCameraView(search);
  const driveOutAt = cameraView === null ? parseDriveOutAt(search) : null;
  const scrollAt = cameraView === null ? (driveOutAt === null ? parseScrollAt(search) : 1) : null;
  const introMode: IntroMode =
    scrollAt === null ? parseIntroMode(search, cameraView) : { kind: 'skip' };
  return {
    cameraView,
    driveOutAt,
    scrollAt,
    introMode,
    still: cameraView !== null || scrollAt !== null || introMode.kind === 'freeze',
  };
}
