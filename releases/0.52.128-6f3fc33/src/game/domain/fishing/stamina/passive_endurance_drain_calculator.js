import { clampUnitFinite, nonNegativeOr } from "../../../../engine/math/number_normalization.js";

export class PassiveEnduranceDrainCalculator {
  #emptyObject = Object.freeze({});
  #result = {
    enabled: true,
    fishWonRadialForceKg: 0,
    dragBlockedForceKg: 0,
    weakestTackleLimitKg: 0,
    lineTaut: false,
    rawLineTautRatio: 0,
    lineTautRatio: 0,
    fishBehaviorName: "unknown",
    behaviorMultiplier: 0.5,
    fishEffortRatio: 0,
    resistanceRatio: 0,
    rawPassiveEnduranceDrainRatio: 0,
    passiveEnduranceDrainRatio: 0,
    curvedPassiveEnduranceDrainRatio: 0,
    passiveEnduranceDrainPerSecond: 0,
    passiveEnduranceDrain: 0,
    curvePower: 1,
    dtSec: 0,
  };

  calculate({
    fishWonRadialForceKg = 0,
    dragBlockedForceKg = 0,
    lineTaut = false,
    lineTautRatio = null,
    fishBehaviorName = "unknown",
    weakestTackleLimitKg = 0,
    dtSec = 0,
    config = null,
  } = {}) {
    const cfg = config || this.#emptyObject;
    const enabled = cfg.enabled !== false;
    const fishEffortKg = nonNegativeOr(fishWonRadialForceKg);
    const blockedForceKg = nonNegativeOr(dragBlockedForceKg);
    const weakestLimit = nonNegativeOr(weakestTackleLimitKg);
    const dt = nonNegativeOr(dtSec);
    const drainPerSecondBase = enabled ? nonNegativeOr(cfg.drainPerSecond, 15) : 0;
    const curvePower = Math.max(0.001, nonNegativeOr(cfg.curvePower, 1));
    let rawTautRatio = lineTaut ? 1 : 0;
    if (lineTautRatio !== null && lineTautRatio !== undefined) {
      const explicit = Number(lineTautRatio);
      if (Number.isFinite(explicit)) rawTautRatio = clampUnitFinite(explicit);
    }
    const behaviorName =
      typeof fishBehaviorName === "string" && fishBehaviorName.length > 0 && fishBehaviorName === fishBehaviorName.toLowerCase() && fishBehaviorName.trim() === fishBehaviorName
        ? fishBehaviorName
        : String(fishBehaviorName || "unknown").trim().toLowerCase() || "unknown";
    const multipliers = cfg.behaviorMultipliers || this.#emptyObject;
    const specific = Number(multipliers[behaviorName]);
    const behaviorMultiplier = Number.isFinite(specific) && specific >= 0
      ? specific
      : nonNegativeOr(cfg.defaultBehaviorMultiplier, 0.5);
    const fishEffortRatio = weakestLimit > 0
      ? clampUnitFinite(fishEffortKg / weakestLimit)
      : 0;
    const resistanceRatio = fishEffortKg > 0.000001
      ? clampUnitFinite(blockedForceKg / Math.max(fishEffortKg, 0.000001))
      : 0;
    const rawPassiveEnduranceDrainRatio = enabled
      ? fishEffortRatio * resistanceRatio * rawTautRatio * behaviorMultiplier
      : 0;
    const passiveEnduranceDrainRatio = clampUnitFinite(rawPassiveEnduranceDrainRatio);
    const curvedPassiveEnduranceDrainRatio = Math.pow(passiveEnduranceDrainRatio, curvePower);
    const passiveEnduranceDrainPerSecond = drainPerSecondBase * curvedPassiveEnduranceDrainRatio;
    const passiveEnduranceDrain = passiveEnduranceDrainPerSecond * dt;

    const out = this.#result;
    out.enabled = enabled;
    out.fishWonRadialForceKg = fishEffortKg;
    out.dragBlockedForceKg = blockedForceKg;
    out.weakestTackleLimitKg = weakestLimit;
    out.lineTaut = rawTautRatio > 0;
    out.rawLineTautRatio = rawTautRatio;
    out.lineTautRatio = rawTautRatio;
    out.fishBehaviorName = behaviorName;
    out.behaviorMultiplier = behaviorMultiplier;
    out.fishEffortRatio = fishEffortRatio;
    out.resistanceRatio = resistanceRatio;
    out.rawPassiveEnduranceDrainRatio = rawPassiveEnduranceDrainRatio;
    out.passiveEnduranceDrainRatio = passiveEnduranceDrainRatio;
    out.curvedPassiveEnduranceDrainRatio = curvedPassiveEnduranceDrainRatio;
    out.passiveEnduranceDrainPerSecond = passiveEnduranceDrainPerSecond;
    out.passiveEnduranceDrain = passiveEnduranceDrain;
    out.curvePower = curvePower;
    out.dtSec = dt;
    return out;
  }
}
