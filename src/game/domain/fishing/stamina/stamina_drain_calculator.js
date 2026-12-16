import { clampUnitFinite, nonNegativeOr } from "../../../../engine/math/number_normalization.js";

export class StaminaDrainCalculator {
  #emptyObject = Object.freeze({});
  #result = {
    shouldDrain: false,
    drainPerSecond: 0,
    staminaDrain: 0,
    playerAdvantageRatio: 0,
    clampedAdvantageRatio: 0.1,
    normalizedRatio: 0,
    drainMultiplier: 0,
    pressureThresholdKg: 0.01,
    playerStaminaPressureKg: 0,
    fishStaminaResistanceKg: 0,
  };

  calculate({
    playerStaminaPressureKg = 0,
    fishStaminaResistanceKg = 0,
    pressureThresholdKg = 0.01,
    baseDrainPerSecond = 100,
    dtSec = 0,
    config = null,
  } = {}) {
    const cfg = config || this.#emptyObject;
    const enabled = cfg.enabled !== false;
    const pressure = nonNegativeOr(playerStaminaPressureKg);
    const resistance = nonNegativeOr(fishStaminaResistanceKg);
    const threshold = nonNegativeOr(pressureThresholdKg, 0.01);
    const shouldDrain = enabled && pressure > threshold;
    const advantageConfig = cfg.advantageDrain || this.#emptyObject;
    const denominator = Math.max(0.000001, pressure + resistance);
    const playerAdvantageRatio = pressure / denominator;
    const minAdvantageRatio = clampUnitFinite(advantageConfig.minAdvantageRatio ?? 0.1);
    const maxAdvantageRatio = Math.max(
      minAdvantageRatio + 0.000001,
      clampUnitFinite(advantageConfig.maxAdvantageRatio ?? 0.9),
    );
    const clampedAdvantageRatio = Math.max(
      minAdvantageRatio,
      Math.min(maxAdvantageRatio, playerAdvantageRatio),
    );
    const normalizedRatio =
      (clampedAdvantageRatio - minAdvantageRatio) /
      (maxAdvantageRatio - minAdvantageRatio);
    const minDrainMultiplier = nonNegativeOr(advantageConfig.minDrainMultiplier, 0.25);
    const maxDrainMultiplier = Math.max(
      minDrainMultiplier,
      nonNegativeOr(advantageConfig.maxDrainMultiplier, 1),
    );
    const curvePower = Math.max(0.001, nonNegativeOr(advantageConfig.curvePower, 1));
    const drainMultiplier =
      shouldDrain && advantageConfig.enabled !== false
        ? minDrainMultiplier +
          Math.pow(normalizedRatio, curvePower) *
            (maxDrainMultiplier - minDrainMultiplier)
        : shouldDrain
          ? 1
          : 0;
    const drainPerSecond = shouldDrain
      ? nonNegativeOr(baseDrainPerSecond, 100) * drainMultiplier
      : 0;
    const staminaDrain = drainPerSecond * nonNegativeOr(dtSec);

    const out = this.#result;
    out.shouldDrain = shouldDrain;
    out.drainPerSecond = drainPerSecond;
    out.staminaDrain = staminaDrain;
    out.playerAdvantageRatio = playerAdvantageRatio;
    out.clampedAdvantageRatio = clampedAdvantageRatio;
    out.normalizedRatio = shouldDrain ? normalizedRatio : 0;
    out.drainMultiplier = drainMultiplier;
    out.pressureThresholdKg = threshold;
    out.playerStaminaPressureKg = pressure;
    out.fishStaminaResistanceKg = resistance;
    return out;
  }
}
