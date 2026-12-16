export class FightPhysicsPipelineFrame {
  #steps;
  #nextIndex = 0;
  #completed;
  #now;
  #recordTimings = false;
  #stepStartedAt = 0;

  constructor(steps, now = null) {
    this.#steps = Array.isArray(steps) ? steps.slice() : [];
    this.#now = now;
    this.#completed = this.#steps.map((step) => ({ step, durationMs: 0 }));
  }

  reset(recordTimings = false) {
    this.#nextIndex = 0;
    this.#recordTimings = !!recordTimings;
    this.#stepStartedAt = 0;
    return this;
  }

  beginStep(stepName) {
    if (this.#steps[this.#nextIndex] !== stepName) {
      this.#assertKnownStep(stepName);
      this.#assertOrder(stepName);
    }
    if (this.#recordTimings) {
      this.#stepStartedAt = this.#now ? this.#now() : Date.now();
    }
  }

  endStep() {
    const idx = this.#nextIndex;
    if (this.#recordTimings) {
      const finishedAt = this.#now ? this.#now() : Date.now();
      this.#completed[idx].durationMs = Math.max(0, finishedAt - this.#stepStartedAt);
    }
    this.#nextIndex = idx + 1;
  }

  run(stepName, operation) {
    this.beginStep(stepName);
    const result = typeof operation === "function" ? operation() : undefined;
    this.endStep();
    return result;
  }

  toDebugData() {
    const out = new Array(this.#nextIndex);
    for (let i = 0; i < this.#nextIndex; i += 1) {
      const entry = this.#completed[i];
      out[i] = { step: entry.step, durationMs: entry.durationMs };
    }
    return out;
  }

  #assertKnownStep(stepName) {
    if (!this.#steps.includes(stepName)) {
      throw new Error(`Unknown fight physics pipeline step: ${stepName}`);
    }
  }

  #assertOrder(stepName) {
    const expected = this.#steps[this.#nextIndex];
    if (expected !== stepName) {
      throw new Error(
        `Fight physics pipeline order mismatch: expected ${expected}, got ${stepName}`,
      );
    }
  }
}
