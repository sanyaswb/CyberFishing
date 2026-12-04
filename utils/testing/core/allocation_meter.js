"use strict";

const inspector = require("node:inspector");

// TK-421: the bytes a hot loop allocates per step, by V8's sampling heap profiler in this process. It counts every
// sampled allocation, also the short-lived ones a young-generation collection frees, and names the allocating
// function with its file and line — so a check can fail on «a new object every frame» and say where it is made.
// The profiler samples about one allocation per samplingInterval bytes: per-step results are statistical, exact to a
// few bytes over thousands of steps. The inspector session answers synchronously in-process.
class AllocationMeter {
  #session = new inspector.Session();

  constructor() {
    this.#session.connect();
    this.#post("HeapProfiler.enable");
  }

  // step(i) runs one step of the loop; warmupSteps let the JIT settle first (lazy fields, inline caches).
  measure({ step, steps = 2000, warmupSteps = 300, samplingInterval = 64 }) {
    for (let i = 0; i < warmupSteps; i += 1) step(i);
    this.#post("HeapProfiler.startSampling", {
      samplingInterval,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
    for (let i = 0; i < steps; i += 1) step(warmupSteps + i);
    const { profile } = this.#post("HeapProfiler.stopSampling");
    const sites = new Map();
    AllocationMeter.#collect(profile.head, sites);
    // The meter's own stop call allocates a little in node:inspector; it is not the loop's.
    let total = 0;
    let sourceTotal = 0;
    const list = [];
    for (const [site, bytes] of sites) {
      if (site.includes("node:inspector")) continue;
      total += bytes;
      // The game's own code (src/): a check's fakes and fixtures may allocate, the budget is the game's.
      if (site.includes(" src/")) sourceTotal += bytes;
      list.push({ site, bytes, bytesPerStep: bytes / steps });
    }
    list.sort((a, b) => b.bytes - a.bytes);
    return { bytesPerStep: total / steps, sourceBytesPerStep: sourceTotal / steps, sites: list };
  }

  disconnect() {
    this.#post("HeapProfiler.disable");
    this.#session.disconnect();
  }

  #post(method, params = {}) {
    let answer = null;
    let failure = null;
    this.#session.post(method, params, (error, result) => {
      failure = error;
      answer = result;
    });
    if (failure) throw failure;
    if (answer === null) throw new Error("AllocationMeter: the inspector did not answer " + method + " synchronously");
    return answer;
  }

  static #collect(node, sites) {
    if (node.selfSize > 0) {
      const frame = node.callFrame;
      const file = String(frame.url || "(native)").replace(/^.*[\\/](src|utils)[\\/]/u, "$1/").replace(/\\/gu, "/");
      const site = (frame.functionName || "(anonymous)") + " " + file + ":" + (frame.lineNumber + 1);
      sites.set(site, (sites.get(site) || 0) + node.selfSize);
    }
    for (const child of node.children) AllocationMeter.#collect(child, sites);
  }
}

module.exports = { AllocationMeter };
