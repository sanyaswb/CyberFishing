import { clampUnit } from "../../../../engine/math/number_normalization.js";

export class EnduranceMovementDebuffCalculator {
  static DEFAULT_RADIAL_RANGE = Object.freeze([0.35, 1]);
  #emptyObject = Object.freeze({});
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

    const enduranceProgress = this.#calculateProgress({
      currentExhaustion,
      maxEndurance,
    });
    const curvePower = this.#positive(cfg.curvePower, 1);
    const debuffPower = Math.pow(enduranceProgress, curvePower);
    const resolvedBaseRadialRange = this.#normalizeRange(
      baseRadialRange,
      EnduranceMovementDebuffCalculator.DEFAULT_RADIAL_RANGE,
    );
    const radialRangeOverride = this.#calculateRadialRangeOverride({
      baseRadialRange: resolvedBaseRadialRange,
      debuffPower,
      config: cfg.direction || this.#emptyObject,
    });
    const exhaustedRadialRange =
      cfg.direction?.enabled === true
        ? this.#normalizeRange(
            cfg.direction.exhaustedRadialRange,
            resolvedBaseRadialRange,
          )
        : null;
    const behaviorWeightMultipliers = this.#calculateBehaviorWeightMultipliers({
      debuffPower,
      config: cfg.behaviorWeights || this.#emptyObject,
    });

    return Object.freeze({
      enabled,
      active,
      enduranceProgress,
      debuffPower,
      baseRadialRange: Object.freeze([...resolvedBaseRadialRange]),
      directionEnabled: cfg.direction?.enabled === true,
      exhaustedRadialRange: exhaustedRadialRange
        ? Object.freeze([...exhaustedRadialRange])
        : null,
      radialRangeOverride,
      behaviorWeightMultipliers,
    });
  }

  #calculateProgress({ currentExhaustion, maxEndurance }) {
    const max = Number(maxEndurance);
    if (!Number.isFinite(max) || max <= 0) return 0;
    return clampUnit(1 - (Number(currentExhaustion) || 0) / max);
  }

  #calculateRadialRangeOverride({ baseRadialRange, debuffPower, config }) {
    if (config?.enabled !== true) return null;
    const exhaustedRadialRange = this.#normalizeRange(
      config.exhaustedRadialRange,
      baseRadialRange,
    );
    return Object.freeze([
      this.#lerp(baseRadialRange[0], exhaustedRadialRange[0], debuffPower),
      this.#lerp(baseRadialRange[1], exhaustedRadialRange[1], debuffPower),
    ]);
  }

  #calculateBehaviorWeightMultipliers({ debuffPower, config }) {
    if (config?.enabled !== true) return Object.freeze({});
    const source = config.multipliersAtZeroEndurance || {};
    const multipliers = {};
    for (const [behaviorName, multiplier] of Object.entries(source)) {
      const target = this.#positive(multiplier, 1);
      multipliers[behaviorName] = this.#lerp(1, target, debuffPower);
    }
    return Object.freeze(multipliers);
  }

  #normalizeRange(value, fallback) {
    const range = Array.isArray(value) && value.length >= 2 ? value : fallback;
    const first = Number(range?.[0]);
    const second = Number(range?.[1]);
    if (!Number.isFinite(first) || !Number.isFinite(second)) {
      return [...fallback];
    }
    return first <= second ? [first, second] : [second, first];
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
