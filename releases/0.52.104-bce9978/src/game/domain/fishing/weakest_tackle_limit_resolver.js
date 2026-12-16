import { positiveFinite } from "../../../engine/math/number_normalization.js";

// The weakest tackle part: rod, line, leader, hook and (with a reel) reel by their effective limits; parts without a
// finite positive limit do not count; none left — the fallback 1 kg. Spec 192: it runs several times per fight step,
// so it allocates nothing — one candidate record per part, one list of the active ones (sorted ascending, stable, as
// Array#sort was) and one result, all written in place and valid until the next resolve().
export class WeakestTackleLimitResolver {
  #rod = { component: "rod", maxLoadKg: 0 };
  #line = { component: "line", maxLoadKg: 0 };
  #leader = { component: "leader", maxLoadKg: 0 };
  #hook = { component: "hook", maxLoadKg: 0 };
  #reel = { component: "reel", maxLoadKg: 0 };
  #active = [];
  #result = { weakestTackleLimitKg: 1, component: "fallback", candidates: this.#active };

  resolve(rod, reel, lineSystem, leader, hook) {
    const active = this.#active;
    active.length = 0;
    this.#add(this.#rod, this.#itemLimit(rod));
    this.#add(this.#line, this.#lineLimit(lineSystem));
    this.#add(this.#leader, this.#itemLimit(leader, Infinity));
    this.#add(this.#hook, this.#itemLimit(hook, Infinity));
    if (reel?.hasReel?.() === true) this.#add(this.#reel, this.#itemLimit(reel, Infinity));

    const result = this.#result;
    const weakest = active.length > 0 ? active[0] : null;
    result.weakestTackleLimitKg = weakest ? weakest.maxLoadKg : 1;
    result.component = weakest ? weakest.component : "fallback";
    return result;
  }

  // Inserts the part in ascending order of its limit after the parts with an equal limit (a stable sort).
  #add(candidate, maxLoadKg) {
    candidate.maxLoadKg = positiveFinite(maxLoadKg);
    if (!(candidate.maxLoadKg > 0)) return;
    const active = this.#active;
    let index = active.length;
    active.push(candidate);
    while (index > 0 && active[index - 1].maxLoadKg > candidate.maxLoadKg) {
      active[index] = active[index - 1];
      index -= 1;
    }
    active[index] = candidate;
  }

  #lineLimit(lineSystem) {
    return (
      lineSystem?.getEffectiveLineMaxLoadKg?.() ||
      lineSystem?.effectiveLineMaxLoadKg ||
      0
    );
  }

  #itemLimit(item, fallback = 0) {
    if (!item) return fallback;
    return (
      item.getEffectiveMaxLoadKg?.() ||
      item.getMaxLoadKg?.() ||
      WeakestTackleLimitResolver.effectiveItemMaxLoadKg(item, fallback)
    );
  }

  static effectiveItemMaxLoadKg(item, fallback = 0) {
    if (!item) return fallback;
    const maxLoadKg = Number(
      item.effectiveStats?.maxLoadKg ?? fallback,
    );
    const durability = Number(
      item.effectiveStats?.durability ?? 100,
    );
    const lossPerPercent = Number(
        item.effectiveStats?.durabilityMaxLoadLossPerPercent ??
        0.001,
    );
    if (!Number.isFinite(maxLoadKg) || maxLoadKg <= 0) return fallback;
    const safeDurability = Number.isFinite(durability) ? durability : 100;
    const lostPercent = Math.max(0, 100 - Math.max(0, safeDurability));
    return maxLoadKg * Math.max(0.1, 1 - lostPercent * lossPerPercent);
  }
}
