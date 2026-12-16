import { clampUnitFinite, nonNegativeOr } from "../../../../engine/math/number_normalization.js";

export class ActiveEnduranceDrainCalculator {
  #emptyObject = Object.freeze({});
  #result = {
    enabled: true,
    activePressureRatio: 0,
    activeEnduranceDrainRatio: 0,
    curvedActiveEnduranceDrainRatio: 0,
    activeEnduranceDrainPerSecond: 0,
    activeEnduranceDrain: 0,
    curvePower: 1,
    dtSec: 0,
  };

  calculate({
    activePressureRatio = 0,
    dtSec = 0,
    config = null,
  } = {}) {
    const cfg = config || this.#emptyObject;
    const enabled = cfg.enabled !== false;
    const ratio = clampUnitFinite(activePressureRatio);
    const curvePower = Math.max(0.001, nonNegativeOr(cfg.curvePower, 1));
    const curvedRatio = Math.pow(ratio, curvePower);
    const drainPerSecondBase = enabled ? nonNegativeOr(cfg.drainPerSecond, 80) : 0;
    const dt = nonNegativeOr(dtSec);
    const activeEnduranceDrainPerSecond = drainPerSecondBase * curvedRatio;
    const activeEnduranceDrain = activeEnduranceDrainPerSecond * dt;

    const out = this.#result;
    out.enabled = enabled;
    out.activePressureRatio = ratio;
    out.activeEnduranceDrainRatio = ratio;
    out.curvedActiveEnduranceDrainRatio = curvedRatio;
    out.activeEnduranceDrainPerSecond = activeEnduranceDrainPerSecond;
    out.activeEnduranceDrain = activeEnduranceDrain;
    out.curvePower = curvePower;
    out.dtSec = dt;
    return out;
  }
}
