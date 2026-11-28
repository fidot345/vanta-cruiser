/** Weighted progress over a fixed set of boot tasks. */
export class ProgressTracker<TaskId extends string> {
  private readonly weights: Readonly<Record<TaskId, number>>;
  private readonly total: number;
  private readonly done = new Set<TaskId>();

  constructor(weights: Readonly<Record<TaskId, number>>) {
    this.weights = weights;
    this.total = Object.values<number>(weights).reduce((sum, weight) => sum + weight, 0);
    if (this.total <= 0) {
      throw new Error('ProgressTracker needs at least one task with a positive weight');
    }
  }

  /** Marks a task complete and returns overall progress in 0..1. */
  complete(task: TaskId): number {
    this.done.add(task);
    return this.fraction;
  }

  get fraction(): number {
    let sum = 0;
    for (const task of this.done) {
      sum += this.weights[task];
    }
    return Math.min(sum / this.total, 1);
  }
}

/** Frame-rate independent exponential approach of `current` towards `target`. */
export function approach(current: number, target: number, rate: number, dtSeconds: number): number {
  const factor = 1 - Math.exp(-rate * Math.max(dtSeconds, 0));
  const next = current + (target - current) * factor;
  return Math.abs(target - next) < 0.0005 ? target : next;
}
