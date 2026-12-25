import { clampUnit } from "../../../../engine/math/number_normalization.js";

export class EnduranceMovementDebuffCalculator {
  static DEFAULT_RADIAL_RANGE = Object.freeze([0.35, 1]);
  #emptyObject = Object.freeze({});
  #baseRangeScratch = [0.35, 1];
  #exhaustedRangeScratch = [0.35, 1];
  #overrideRangeScratch = [0.35, 1];
  #behaviorWeightsScratch = {};
  #inactiveResult = {
    enabled: false,
    active: false,
    enduranceProgress: 0,
    debuffPower: 0,
    baseRadialRange: null,
    directionEnabled: false,
    exhaustedRadialRange: null,
    radialRangeOverride: null,
    behaviorWeightMultipliers: Object.freeze({}),
  };
  #activeResult = {
    enabled: true,
    active: true,
    enduranceProgress: 0,
    debuffPower: 0,
    baseRadialRange: null,
    directionEnabled: false,
    exhaustedRadialRange: null,
    radialRangeOverride: null,
    behaviorWeightMultipliers: null,
  };

  calculate({
    phase = "stamina",
    currentExhaustion = 0,
    maxEndurance = 0,
    baseRadialRange = null,
    config = null,
  } = {}) {
    const cfg = config || this.#emptyObject;
    const enabled = cfg.enabled === true;
    const isExhaustion = phase === "exhaustion" ||
      (typeof phase === "string" && phase !== "stamina" && phase.toLowerCase() === "exhaustion");
    const active = enabled && isExhaustion;
    if (!active) {
      this.#inactiveResult.enabled = enabled;
      return this.#inactiveResult;
    }

    const enduranceProgress = this.#calculateProgress(currentExhaustion, maxEndurance);
    const curvePower = this.#positive(cfg.curvePower, 1);
    const debuffPower = Math.pow(enduranceProgress, curvePower);
    const resolvedBase = this.#normalizeRangeInto(
      baseRadialRange,
      EnduranceMovementDebuffCalculator.DEFAULT_RADIAL_RANGE,
      this.#baseRangeScratch,
    );
    const directionCfg = cfg.direction || this.#emptyObject;
    const directionEnabled = directionCfg.enabled === true;
    let exhaustedRadialRange = null;
    let radialRangeOverride = null;
    if (directionEnabled) {
      exhaustedRadialRange = this.#normalizeRangeInto(
        directionCfg.exhaustedRadialRange,
        resolvedBase,
        this.#exhaustedRangeScratch,
      );
      const override = this.#overrideRangeScratch;
      override[0] = this.#lerp(resolvedBase[0], exhaustedRadialRange[0], debuffPower);
      override[1] = this.#lerp(resolvedBase[1], exhaustedRadialRange[1], debuffPower);
      radialRangeOverride = override;
    }
    const behaviorWeightMultipliers = this.#writeBehaviorWeightMultipliers(
      debuffPower,
      cfg.behaviorWeights || this.#emptyObject,
    );

    const out = this.#activeResult;
    out.enabled = enabled;
    out.active = active;
    out.enduranceProgress = enduranceProgress;
    out.debuffPower = debuffPower;
    out.baseRadialRange = resolvedBase;
    out.directionEnabled = directionEnabled;
    out.exhaustedRadialRange = exhaustedRadialRange;
    out.radialRangeOverride = radialRangeOverride;
    out.behaviorWeightMultipliers = behaviorWeightMultipliers;
    return out;
  }

  #calculateProgress(currentExhaustion, maxEndurance) {
    const max = Number(maxEndurance);
    if (!Number.isFinite(max) || max <= 0) return 0;
    return clampUnit(1 - (Number(currentExhaustion) || 0) / max);
  }

  #writeBehaviorWeightMultipliers(debuffPower, config) {
    if (config?.enabled !== true) return this.#emptyObject;
    const source = config.multipliersAtZeroEndurance || this.#emptyObject;
    const multipliers = this.#behaviorWeightsScratch;
    for (const key in multipliers) {
      if (!(key in source)) delete multipliers[key];
    }
    for (const key in source) {
      if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
      const target = this.#positive(source[key], 1);
      multipliers[key] = this.#lerp(1, target, debuffPower);
    }
    return multipliers;
  }

  #normalizeRangeInto(value, fallback, out) {
    const range = Array.isArray(value) && value.length >= 2 ? value : fallback;
    const first = Number(range?.[0]);
    const second = Number(range?.[1]);
    if (!Number.isFinite(first) || !Number.isFinite(second)) {
      out[0] = fallback[0];
      out[1] = fallback[1];
      return out;
    }
    if (first <= second) {
      out[0] = first;
      out[1] = second;
    } else {
      out[0] = second;
      out[1] = first;
    }
    return out;
  }

  #positive(value, fallback) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) return number;
    return Number(fallback) || 1;
  }

  #lerp(a, b, t) {
    return a + (b - a) * clampUnit(t);
  }
}
