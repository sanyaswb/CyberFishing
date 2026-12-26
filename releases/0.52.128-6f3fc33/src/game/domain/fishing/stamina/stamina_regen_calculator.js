import { clampUnitFinite, nonNegativeOr } from "../../../../engine/math/number_normalization.js";

export class StaminaRegenCalculator {
  #emptyObject = Object.freeze({});
  #result = {
    shouldRegen: false,
    regenPerSecond: 0,
    staminaRegen: 0,
    lineAngleDeg: 0,
    angleRegenMultiplier: 1,
    fatigueRegenMultiplier: 1,
    playerFatigueProgress: 0,
  };

  calculate({
    recoveryAllowed = false,
    playerFatigueProgress = 0,
    lineAngleDeg = 0,
    baseRegenPerSecond = 20,
    dtSec = 0,
    config = null,
  } = {}) {
    const cfg = config || this.#emptyObject;
    const enabled = cfg.enabled !== false;
    const shouldRegen = enabled && recoveryAllowed === true;

    const angle = nonNegativeOr(lineAngleDeg);
    const angleCfg = cfg.angleMultiplier || this.#emptyObject;
    let angleRegenMultiplier = 1;
    if (angleCfg.enabled !== false) {
      const centerAngle = nonNegativeOr(angleCfg.centerAngleDeg, 15);
      const sideAngle = Math.max(
        centerAngle,
        nonNegativeOr(angleCfg.sideAngleDeg ?? angleCfg.badAngleDeg, 75),
      );
      const edgeAngle = Math.max(
        sideAngle,
        nonNegativeOr(angleCfg.edgeAngleDeg ?? angleCfg.extremeAngleDeg, 90),
      );
      const centerMultiplier = nonNegativeOr(
        angleCfg.centerMultiplier ?? angleCfg.minCenterMultiplier,
        1,
      );
      const sideMultiplier = nonNegativeOr(
        angleCfg.sideMultiplier ?? angleCfg.badAngleMultiplier,
        1.5,
      );
      const edgeMultiplier = nonNegativeOr(
        angleCfg.edgeMultiplier ?? angleCfg.extremeAngleMultiplier,
        2,
      );
      if (angle <= centerAngle) {
        angleRegenMultiplier = centerMultiplier;
      } else if (angle <= sideAngle) {
        const t = clampUnitFinite((angle - centerAngle) / Math.max(0.000001, sideAngle - centerAngle));
        angleRegenMultiplier = centerMultiplier + (sideMultiplier - centerMultiplier) * t;
      } else {
        const t = clampUnitFinite((Math.min(angle, edgeAngle) - sideAngle) / Math.max(0.000001, edgeAngle - sideAngle));
        angleRegenMultiplier = sideMultiplier + (edgeMultiplier - sideMultiplier) * t;
      }
    }

    const progress = clampUnitFinite(playerFatigueProgress);
    const fatigueCfg = cfg.fatigueMultiplier || this.#emptyObject;
    const fatigueRegenMultiplier = fatigueCfg.enabled === false
      ? 1
      : 1 + progress * nonNegativeOr(fatigueCfg.maxBonusMultiplier, 1);

    const regenPerSecond = shouldRegen
      ? nonNegativeOr(baseRegenPerSecond, 20) * angleRegenMultiplier * fatigueRegenMultiplier
      : 0;
    const staminaRegen = regenPerSecond * nonNegativeOr(dtSec);

    const out = this.#result;
    out.shouldRegen = shouldRegen;
    out.regenPerSecond = regenPerSecond;
    out.staminaRegen = staminaRegen;
    out.lineAngleDeg = angle;
    out.angleRegenMultiplier = angleRegenMultiplier;
    out.fatigueRegenMultiplier = fatigueRegenMultiplier;
    out.playerFatigueProgress = progress;
    return out;
  }
}
