export abstract class Job {}

export interface JobConstructor<T extends Job = Job, D = never> {
  readonly type: string;
  // True for a job type that is safe to run again from the start after a
  // restart cut it short. Any other type has its retained outbox rows dropped
  // instead of handed over again.
  readonly replayAfterRestart?: boolean;
  // True for a job type that is safe to run again from the start after its
  // handler threw. Where the outbox keeps rows until their jobs settle, such a
  // job is handed over again later instead of lost; see OutboxTracker. Any
  // other type, and every type elsewhere, is not run again after it throws.
  readonly retryAfterFailure?: boolean;
  readonly name?: string;
  new (data: D): T;
}

// A handler returns 'interrupted' when it stopped early on purpose, for
// example because the process is shutting down, so the job runs again later
export type JobHandler<T extends Job = Job> = (
  job: T,
) => Promise<void | 'interrupted'> | void | 'interrupted';
