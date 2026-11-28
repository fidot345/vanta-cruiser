import type { WebGLRenderer } from 'three';

export type FrameCallback = (deltaMs: number, timeMs: number) => void;

/** Render loop on top of renderer.setAnimationLoop. */
export class Loop {
  private readonly renderer: WebGLRenderer;
  private readonly onFrame: FrameCallback;
  private previous: number | null = null;
  private running = false;

  constructor(renderer: WebGLRenderer, onFrame: FrameCallback) {
    this.renderer = renderer;
    this.onFrame = onFrame;
  }

  get isRunning(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.previous = null;
    this.renderer.setAnimationLoop((time: number) => {
      const delta = this.previous === null ? 0 : time - this.previous;
      this.previous = time;
      this.onFrame(delta, time);
    });
  }

  stop(): void {
    if (!this.running) {
      return;
    }
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }
}
