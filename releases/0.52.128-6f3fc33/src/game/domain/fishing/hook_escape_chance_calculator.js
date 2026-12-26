import { clampUnit, nonNegativeFiniteOr } from "../../../engine/math/number_normalization.js";
import { ItemQualityGradePolicy } from "../items/quality/item_quality_grade_policy.js";

// Sums of frame steps and ratios: 0.05 s × 100 is 4.99999…, 1.1 − 1 is 0.0999…
const EPSILON = 0.000001;

/**
 * The chance that the fish comes off the hook at one roll (spec 191 D2–D4). Stateless: HookEscapeProcess owns the
 * idle time and the roll timer.
 * - Idle (no pull or a slack line) for idleDelaySec in a row: idleChance.
 * - Tension above the weakest tackle part: overloadBaseChance + overloadStepChance for every full overloadStepRatio
 *   over the limit.
 * - Both: 1 − (1 − idle)(1 − overload); then × weight / hook limit for a fish heavier than the hook, and × the hook
 *   quality multiplier (quality 1 → 1, quality 10 → bestQualityMultiplier, linear).
 */
export class HookEscapeChanceCalculator {
  #qualityPolicy = new ItemQualityGradePolicy();

  calculate({ idleSec, tensionKg, weakestLimitKg, fishWeightKg, hookLimitKg, hookQuality, config }) {
    const idleChance = nonNegativeFiniteOr(idleSec) + EPSILON >= nonNegativeFiniteOr(config.idleDelaySec, 5)
      ? clampUnit(config.idleChance)
      : 0;
    const overloadChance = this.#overloadChance({ tensionKg, weakestLimitKg, config });
    const baseChance = 1 - (1 - idleChance) * (1 - overloadChance);
    if (baseChance <= 0) return 0;
    return clampUnit(baseChance *
      HookEscapeChanceCalculator.#weightMultiplier(fishWeightKg, hookLimitKg) *
      this.#qualityMultiplier(hookQuality, config));
  }

  #overloadChance({ tensionKg, weakestLimitKg, config }) {
    const limitKg = nonNegativeFiniteOr(weakestLimitKg);
    if (!(limitKg > 0) || !Number.isFinite(limitKg)) return 0;
    const overRatio = nonNegativeFiniteOr(tensionKg) / limitKg - 1;
    if (overRatio <= EPSILON) return 0;
    const stepRatio = nonNegativeFiniteOr(config.overloadStepRatio, 0.1);
    const steps = stepRatio > 0 ? Math.floor(overRatio / stepRatio + EPSILON) : 0;
    return clampUnit(nonNegativeFiniteOr(config.overloadBaseChance) + nonNegativeFiniteOr(config.overloadStepChance) * steps);
  }

  static #weightMultiplier(fishWeightKg, hookLimitKg) {
    const limitKg = Number(hookLimitKg);
    if (!(limitKg > 0) || !Number.isFinite(limitKg)) return 1;
    return Math.max(1, nonNegativeFiniteOr(fishWeightKg) / limitKg);
  }

  #qualityMultiplier(hookQuality, config) {
    const best = clampUnit(nonNegativeFiniteOr(config.bestQualityMultiplier, 0.3));
    return 1 + (best - 1) * this.#qualityPolicy.normalizeToUnit(hookQuality);
  }
}
