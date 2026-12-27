export class QueueFullError extends Error {
  status = 503;
  constructor(message = "Upload queue is full right now. Please try again in a minute.") {
    super(message);
  }
}

export interface FairQueueLimits {
  /** Max concurrent jobs across all users. */
  running: number;
  /** Max concurrent jobs for any single user. */
  perUser?: number;
  /** Max waiting jobs across all users. */
  waiting?: number;
  /** Max waiting jobs for any single user. */
  waitingPerUser?: number;
}

interface QueueEntry {
  start: () => Promise<unknown>;
}

/**
 * Round-robin queue taking turns between accounts so one user's batch of uploads
 * never stalls another user's single upload.
 */
export class FairQueue<Key = number> {
  private queues = new Map<Key, QueueEntry[]>();
  private activeByKey = new Map<Key, number>();
  private lastServed = new Map<Key, number>();
  private serveSeq = 0;
  private runningNow = 0;
  private waitingNow = 0;

  constructor(private limits: FairQueueLimits) {}

  run<T>(key: Key, job: () => Promise<T>): Promise<T> {
    const waitingForKey = this.queues.get(key)?.length ?? 0;
    const perUserCap = this.limits.perUser ?? Infinity;
    const canStartNow =
      this.runningNow < this.limits.running &&
      (this.activeByKey.get(key) ?? 0) < perUserCap;

    if (
      !canStartNow &&
      (this.waitingNow >= (this.limits.waiting ?? Infinity) ||
        waitingForKey >= (this.limits.waitingPerUser ?? Infinity))
    ) {
      return Promise.reject(new QueueFullError());
    }

    return new Promise<T>((resolve, reject) => {
      const entry: QueueEntry = {
        start: async () => {
          try {
            resolve(await job());
          } catch (err) {
            reject(err);
          }
        },
      };
      const existing = this.queues.get(key);
      if (existing) existing.push(entry);
      else this.queues.set(key, [entry]);
      this.waitingNow++;
      this.pump();
    });
  }

  stats(): { running: number; waiting: number; maxRunning: number } {
    return {
      running: this.runningNow,
      waiting: this.waitingNow,
      maxRunning: this.limits.running,
    };
  }

  private pump(): void {
    const perUserCap = this.limits.perUser ?? Infinity;
    while (this.runningNow < this.limits.running && this.waitingNow > 0) {
      let chosen: Key | null = null;
      let leastActive = perUserCap;
      let oldestServe = Infinity;

      for (const key of this.queues.keys()) {
        const active = this.activeByKey.get(key) ?? 0;
        if (active >= perUserCap) continue;
        const servedAt = this.lastServed.get(key) ?? 0;
        if (
          active < leastActive ||
          (active === leastActive && servedAt < oldestServe)
        ) {
          chosen = key;
          leastActive = active;
          oldestServe = servedAt;
        }
      }
      if (chosen === null) return;

      const list = this.queues.get(chosen)!;
      const entry = list.shift()!;
      if (list.length === 0) {
        this.queues.delete(chosen);
      }
      this.lastServed.set(chosen, ++this.serveSeq);

      this.waitingNow--;
      this.runningNow++;
      this.activeByKey.set(chosen, leastActive + 1);

      void entry.start().finally(() => {
        this.runningNow--;
        const nextActive = (this.activeByKey.get(chosen!) ?? 1) - 1;
        if (nextActive > 0) this.activeByKey.set(chosen!, nextActive);
        else this.activeByKey.delete(chosen!);
        this.pump();
      });
    }
  }
}
