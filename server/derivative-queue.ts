export const DERIVATIVE_CONCURRENCY_ENV = 'OPENCHATCUT_DERIVATIVE_CONCURRENCY';

export const DEFAULT_DERIVATIVE_CONCURRENCY = 2;
export const MIN_DERIVATIVE_CONCURRENCY = 1;
export const MAX_DERIVATIVE_CONCURRENCY = 4;

export type DerivativeWork<T> = (signal: AbortSignal) => Promise<T>;

export interface DerivativeLease<T> {
  promise: Promise<T>;
  release: () => void;
}

type JobState = 'queued' | 'running' | 'done';

interface Job<T> {
  key: string;
  state: JobState;
  consumers: number;
  controller: AbortController;
  work: DerivativeWork<T>;
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

export type DerivativeConcurrencyEnvState = 'unset' | 'valid' | 'invalid' | 'clamped';

export interface DerivativeConcurrencyEnvResolution {
  readonly envName: string;
  readonly state: DerivativeConcurrencyEnvState;
  /** Concurrency the queue will actually use, after fallback/clamp. */
  readonly effective: number;
  readonly defaultValue: number;
  readonly minValue: number;
  readonly maxValue: number;
  /** parseInt result when the raw value parsed to a finite number. */
  readonly requested?: number;
}

/**
 * Resolve the derivative-job concurrency from the environment — the single
 * source of truth for both the queue and the server preflight
 * (server/server-preflight.ts), following the resolveHttpTimeoutsEnv
 * pattern (server/http-timeouts.ts). Runtime behaviour is unchanged from
 * the original inline parse: parseInt semantics ("2.9" -> 2, "3abc" -> 3),
 * unset/empty/non-numeric falls back to the default, and numeric values
 * clamp into 1..4 (so "0"/"-5" run at 1 and "99" runs at 4) — the state
 * just makes that fallback/clamp visible instead of silent.
 */
export function resolveDerivativeConcurrencyEnv(
  env: NodeJS.ProcessEnv = process.env,
): DerivativeConcurrencyEnvResolution {
  const base = {
    envName: DERIVATIVE_CONCURRENCY_ENV,
    defaultValue: DEFAULT_DERIVATIVE_CONCURRENCY,
    minValue: MIN_DERIVATIVE_CONCURRENCY,
    maxValue: MAX_DERIVATIVE_CONCURRENCY,
  };
  const raw = env[DERIVATIVE_CONCURRENCY_ENV];
  if (!raw?.trim()) return { ...base, state: 'unset', effective: DEFAULT_DERIVATIVE_CONCURRENCY };
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) {
    return { ...base, state: 'invalid', effective: DEFAULT_DERIVATIVE_CONCURRENCY };
  }
  const effective = Math.max(
    MIN_DERIVATIVE_CONCURRENCY, Math.min(MAX_DERIVATIVE_CONCURRENCY, parsed),
  );
  return {
    ...base,
    state: effective === parsed ? 'valid' : 'clamped',
    effective,
    requested: parsed,
  };
}

function configuredConcurrency(value = process.env[DERIVATIVE_CONCURRENCY_ENV]): number {
  return resolveDerivativeConcurrencyEnv({ [DERIVATIVE_CONCURRENCY_ENV]: value }).effective;
}

function cancellationError(): Error {
  const error = new Error('derivative request cancelled');
  error.name = 'AbortError';
  return error;
}

export class DerivativeQueue {
  readonly concurrency: number;
  private readonly jobs = new Map<string, Job<unknown>>();
  private readonly pending: Job<unknown>[] = [];
  private active = 0;

  constructor(concurrency = configuredConcurrency()) {
    const normalized = Number.isFinite(concurrency) ? Math.floor(concurrency) : DEFAULT_DERIVATIVE_CONCURRENCY;
    this.concurrency = Math.max(1, Math.min(MAX_DERIVATIVE_CONCURRENCY, normalized));
  }

  acquire<T>(key: string, work: DerivativeWork<T>): DerivativeLease<T> {
    const running = this.jobs.get(key) as Job<T> | undefined;
    // A job whose last consumer left is aborted but stays registered until its
    // process exits; a new request must start fresh instead of inheriting the
    // cancellation (which the route would report as a 500).
    if (running && !running.controller.signal.aborted) {
      running.consumers += 1;
      return this.lease(running);
    }
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
    const job: Job<T> = {
      key, state: 'queued', consumers: 1, controller: new AbortController(),
      work, promise, resolve, reject,
    };
    this.jobs.set(key, job as Job<unknown>);
    this.pending.push(job as Job<unknown>);
    this.pump();
    return this.lease(job);
  }

  private lease<T>(job: Job<T>): DerivativeLease<T> {
    let released = false;
    return {
      promise: job.promise,
      release: () => {
        if (released) return;
        released = true;
        this.release(job as Job<unknown>);
      },
    };
  }

  private release(job: Job<unknown>): void {
    job.consumers = Math.max(0, job.consumers - 1);
    if (job.consumers || job.state === 'done') return;
    if (job.state === 'running') {
      job.controller.abort();
      return;
    }
    const index = this.pending.indexOf(job);
    if (index >= 0) this.pending.splice(index, 1);
    job.state = 'done';
    if (this.jobs.get(job.key) === job) this.jobs.delete(job.key);
    job.reject(cancellationError());
  }

  private pump(): void {
    while (this.active < this.concurrency) {
      const job = this.pending.shift();
      if (!job) return;
      if (job.state !== 'queued') continue;
      this.start(job);
    }
  }

  private start(job: Job<unknown>): void {
    job.state = 'running';
    this.active += 1;
    void Promise.resolve()
      .then(() => job.work(job.controller.signal))
      .then(job.resolve, job.reject)
      .finally(() => {
        job.state = 'done';
        if (this.jobs.get(job.key) === job) this.jobs.delete(job.key);
        this.active -= 1;
        this.pump();
      });
  }
}

export const derivativeQueue = new DerivativeQueue();
