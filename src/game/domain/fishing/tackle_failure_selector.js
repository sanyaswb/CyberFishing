import { positiveFinite } from "../../../engine/math/number_normalization.js";

export class TackleFailureSelector {
  static DEFAULT_TIE_BREAK_PRIORITY = Object.freeze([
    "leader",
    "line",
    "hook",
    "rod",
    "reel",
  ]);
  static RESULT_BY_COMPONENT = Object.freeze({
    leader: "leader_lost",
    line: "line_break",
    hook: "hook_bent",
    rod: "rod_broken",
    reel: "reel_broken",
  });

  // Spec 192: fixed-shape candidate records and reused result/priority cache (zero per-step allocations).
  #candidatePool = [
    { component: "leader", maxLoadKg: 0 },
    { component: "line", maxLoadKg: 0 },
    { component: "hook", maxLoadKg: 0 },
    { component: "rod", maxLoadKg: 0 },
    { component: "reel", maxLoadKg: 0 },
  ];
  #candidates = [];
  #lastPriorityInput = null;
  #cachedPriority = TackleFailureSelector.DEFAULT_TIE_BREAK_PRIORITY;
  #priorityRank = { leader: 0, line: 1, hook: 2, rod: 3, reel: 4 };
  #result = {
    component: "line",
    reason: "line",
    result: "line_break",
    maxLoadKg: 0,
    candidates: null,
    tieBreakPriority: TackleFailureSelector.DEFAULT_TIE_BREAK_PRIORITY,
  };

  constructor() {
    this.#result.candidates = this.#candidates;
  }

  select({
    leaderMaxLoadKg = Infinity,
    lineMaxLoadKg = 0,
    hookMaxLoadKg = Infinity,
    rodMaxLoadKg = 0,
    reelMaxLoadKg = Infinity,
    tieBreakPriority = TackleFailureSelector.DEFAULT_TIE_BREAK_PRIORITY,
  } = {}) {
    this.#syncPriority(tieBreakPriority);
    const rank = this.#priorityRank;
    const pool = this.#candidatePool;
    pool[0].maxLoadKg = positiveFinite(leaderMaxLoadKg);
    pool[1].maxLoadKg = positiveFinite(lineMaxLoadKg);
    pool[2].maxLoadKg = positiveFinite(hookMaxLoadKg);
    pool[3].maxLoadKg = positiveFinite(rodMaxLoadKg);
    pool[4].maxLoadKg = positiveFinite(reelMaxLoadKg);

    const active = this.#candidates;
    active.length = 0;
    for (let i = 0; i < 5; i += 1) {
      const cand = pool[i];
      if (!(cand.maxLoadKg > 0)) continue;
      const candRank = rank[cand.component] ?? 999;
      let pos = active.length;
      while (pos > 0) {
        const prev = active[pos - 1];
        const prevRank = rank[prev.component] ?? 999;
        if (
          prev.maxLoadKg < cand.maxLoadKg ||
          (prev.maxLoadKg === cand.maxLoadKg && prevRank <= candRank)
        ) {
          break;
        }
        active[pos] = prev;
        pos -= 1;
      }
      active[pos] = cand;
    }

    const selected = active.length > 0 ? active[0] : null;
    const component = selected ? selected.component : "line";
    const out = this.#result;
    out.component = component;
    out.reason = component;
    out.result = TackleFailureSelector.RESULT_BY_COMPONENT[component] || "line_break";
    out.maxLoadKg = selected ? selected.maxLoadKg : 0;
    out.tieBreakPriority = this.#cachedPriority;
    return out;
  }

  #syncPriority(priorityList) {
    if (priorityList === this.#lastPriorityInput) return;
    this.#lastPriorityInput = priorityList;
    const defaults = TackleFailureSelector.DEFAULT_TIE_BREAK_PRIORITY;
    if (priorityList === defaults) {
      this.#cachedPriority = defaults;
      const rank = this.#priorityRank;
      for (let i = 0; i < defaults.length; i += 1) rank[defaults[i]] = i;
      return;
    }
    const ordered = [];
    if (Array.isArray(priorityList)) {
      for (let i = 0; i < priorityList.length; i += 1) {
        const c = priorityList[i];
        if (defaults.includes(c) && !ordered.includes(c)) ordered.push(c);
      }
    }
    for (let i = 0; i < defaults.length; i += 1) {
      const c = defaults[i];
      if (!ordered.includes(c)) ordered.push(c);
    }
    this.#cachedPriority = ordered;
    const rank = this.#priorityRank;
    for (let i = 0; i < ordered.length; i += 1) rank[ordered[i]] = i;
  }
}
