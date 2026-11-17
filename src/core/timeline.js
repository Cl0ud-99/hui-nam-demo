/** A deterministic clock advanced by gameplay, so pause never consumes story beats. */
export class Timeline {
  constructor() { this.time = 0; this.jobs = []; this.nextId = 0; }

  after(ms, run) {
    const job = { at: this.time + ms, id: ++this.nextId, run };
    this.jobs.push(job);
    return job;
  }

  update(dt) {
    const end = this.time + Math.max(0, dt) * 1000;
    for (;;) {
      this.jobs.sort((a, b) => a.at - b.at || a.id - b.id);
      if (!this.jobs.length || this.jobs[0].at > end) break;
      const job = this.jobs.shift();
      this.time = job.at;
      job.run();
    }
    this.time = end;
  }

  clear() { this.jobs.length = 0; this.time = 0; }
}
