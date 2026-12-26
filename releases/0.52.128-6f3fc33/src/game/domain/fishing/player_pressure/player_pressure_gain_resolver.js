import { clampUnitFinite, nonNegativeOr } from "../../../../engine/math/number_normalization.js";

export class PlayerPressureGainResolver {
  #config;
  #emptyObject = Object.freeze({});
  #result = {
    source: "player_pressure_gain",
    enabled: false,
    mode: "none",
    multiplier: 1,
    holdActive: false,
    controlActive: false,
    holdForceKg: 0,
    controlForceKg: 0,
    controlInputRatio: 0,
    holdForceThresholdKg: 0.01,
    controlInputThreshold: 0.05,
    controlForceThresholdKg: 0.01,
  };

  constructor(config = {}) {
    this.#config = config || {};
  }

  resolve({
    holdActive = false,
    controlActive = false,
    holdForceKg = 0,
    controlForceKg = 0,
    controlInputRatio = 0,
    config = null,
  } = {}) {
    const cfg = config || this.#config || this.#emptyObject;
    const thresholds = cfg.inputThresholds || this.#emptyObject;
    const multipliers = cfg.multipliers || this.#emptyObject;
    const enabled = cfg.enabled === true;
    const holdThresholdKg = nonNegativeOr(thresholds.holdForceKg, 0.01);
    const controlInputThreshold = clampUnitFinite(thresholds.controlInputRatio ?? 0.05);
    const controlForceThresholdKg = nonNegativeOr(thresholds.controlForceKg, 0.01);
    const resolvedHoldForce = nonNegativeOr(holdForceKg);
    const resolvedControlForce = nonNegativeOr(controlForceKg);
    const resolvedControlRatio = clampUnitFinite(controlInputRatio);
    const resolvedHoldActive = holdActive === true && resolvedHoldForce >= holdThresholdKg;
    const resolvedControlActive =
      controlActive === true &&
      resolvedControlRatio >= controlInputThreshold &&
      resolvedControlForce >= controlForceThresholdKg;
    const mode = resolvedHoldActive && resolvedControlActive
      ? "hold_and_control"
      : resolvedHoldActive
        ? "hold_only"
        : resolvedControlActive
          ? "control_only"
          : "none";
    let multiplier = 1;
    if (enabled) {
      if (mode === "hold_and_control") multiplier = nonNegativeOr(multipliers.holdAndControl, 1.5);
      else if (mode === "hold_only") multiplier = nonNegativeOr(multipliers.holdOnly, 1.0);
      else if (mode === "control_only") multiplier = nonNegativeOr(multipliers.controlOnly, 1.0);
    }

    const out = this.#result;
    out.enabled = enabled;
    out.mode = mode;
    out.multiplier = multiplier;
    out.holdActive = resolvedHoldActive;
    out.controlActive = resolvedControlActive;
    out.holdForceKg = resolvedHoldForce;
    out.controlForceKg = resolvedControlForce;
    out.controlInputRatio = resolvedControlRatio;
    out.holdForceThresholdKg = holdThresholdKg;
    out.controlInputThreshold = controlInputThreshold;
    out.controlForceThresholdKg = controlForceThresholdKg;
    return out;
  }
}
