import { setTimeout } from 'node:timers/promises';

type Job = { run: () => Promise<Response>; resolve: (value: Response) => void; reject: (error: unknown) => void; background: boolean; active: () => boolean };

export class AniListLimiter {
  private jobs: Job[] = [];
  private running = false;
  private next = 0;

  constructor(private intervalMs = 2500, private now = Date.now, private sleep: (ms: number) => Promise<unknown> = setTimeout) {}

  run(run: () => Promise<Response>, background = false, active = () => true): Promise<Response> {
    const result = new Promise<Response>((resolve, reject) => this.jobs.push({ run, resolve, reject, background, active }));
    if (!this.running) void this.drain();
    return result;
  }

  private async drain(): Promise<void> {
    this.running = true;
    try {
      while (this.jobs.length) {
        while (this.next > this.now()) await this.sleep(this.next - this.now());
        if (!this.jobs.length) break;
        const foreground = this.jobs.findIndex(job => !job.background);
        const [job] = this.jobs.splice(foreground < 0 ? 0 : foreground, 1);
        if (!job.active()) { job.reject(new DOMException('Request aborted', 'AbortError')); continue; }
        const started = this.now();
        this.next = started + this.intervalMs;
        let request: Promise<Response>;
        try { request = job.run(); }
        catch (error) { job.reject(error); continue; }
        void request.then(response => {
          const limit = Number(response.headers.get('X-RateLimit-Limit'));
          // Keep headroom and follow lower upstream limits without exceeding 24/minute.
          const spacing = limit > 0 ? Math.max(this.intervalMs, 60000 / (limit * .8)) : this.intervalMs;
          this.next = Math.max(this.next, started + spacing);
          if (response.status === 429) {
            const retry = response.headers.get('Retry-After');
            const until = retry && /^\d+(\.\d+)?$/.test(retry) ? this.now() + Number(retry) * 1000 : retry ? Date.parse(retry) : this.now() + 60000;
            this.next = Math.max(this.next, Number.isFinite(until) ? until : this.now() + 60000);
            for (const queued of this.jobs.splice(0)) queued.resolve(response.clone());
          }
          if (response.headers.get('X-RateLimit-Remaining') === '0') {
            const reset = Number(response.headers.get('X-RateLimit-Reset')) * 1000;
            if (Number.isFinite(reset)) this.next = Math.max(this.next, reset);
          }
          job.resolve(response);
        }, job.reject);
      }
    } finally { this.running = false; }
  }
}
