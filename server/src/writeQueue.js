// Application-layer FIFO write queue with backpressure (docs/SCALE-AND-TESTING.md §2).
// All DB-mutating operations from concurrent audience/host requests pass through
// this single-worker queue so writes execute strictly in arrival order without
// lock contention, returning a clear backpressure error if queue depth exceeds limit.

export class WriteQueue {
  constructor(maxDepth = 250) {
    this.maxDepth = maxDepth;
    this.queue = [];
    this.running = false;
    this.processedCount = 0;
    this.rejectedCount = 0;
  }

  enqueue(fn) {
    if (this.queue.length >= this.maxDepth) {
      this.rejectedCount++;
      const err = new Error("系统繁忙，请稍后重试");
      err.code = "QUEUE_BUSY";
      return Promise.reject(err);
    }
    return new Promise((resolve, reject) => {
      this.queue.push({ fn, resolve, reject });
      this._drain();
    });
  }

  async _drain() {
    if (this.running) return;
    this.running = true;
    while (this.queue.length > 0) {
      const item = this.queue.shift();
      try {
        const res = await item.fn();
        this.processedCount++;
        item.resolve(res);
      } catch (err) {
        item.reject(err);
      }
    }
    this.running = false;
  }

  stats() {
    return {
      pending: this.queue.length,
      maxDepth: this.maxDepth,
      processedCount: this.processedCount,
      rejectedCount: this.rejectedCount,
    };
  }
}

export const writeQueue = new WriteQueue(Number(process.env.WRITE_QUEUE_MAX || 250));
