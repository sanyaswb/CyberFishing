import { clampUnitFinite, nonNegativeOr } from "../../../../engine/math/number_normalization.js";

export class PlayerTensionBuildRateResolver {
  #config;
  #emptyObject = Object.freeze({});
  #applyTo = { rodHoldCharge: true, rodControlBuild: true };
  #result = {
    source: "player_tension_build_rate",
    enabled: false,
    mode: "none",
    buildRateMultiplier: 1,
    holdActive: false,
    controlActive: false,
    holdForceKg: 0,
    controlForceKg: 0,
    holdInputRatio: 0,
    controlInputRatio: 0,
    rodControlBuildPerSecond: 4,
    holdForceThresholdKg: 0.01,
    controlForceThresholdKg: 0.01,
    holdInputThreshold: 0.05,
    controlInputThreshold: 0.05,
    applyTo: null,
  };

  constructor(config = {}) {
    this.#config = config || {};
    this.#result.applyTo = this.#applyTo;
  }

  resolve({
    holdActive = false,
    controlActive = false,
    holdForceKg = 0,
    controlForceKg = 0,
    holdInputRatio = 0,
    controlInputRatio = 0,
    config = null,
  } = {}) {
    const cfg = config || this.#config || this.#emptyObject;
    const thresholds = cfg.inputThresholds || this.#emptyObject;
    const multipliers = cfg.multipliers || this.#emptyObject;
    const enabled = cfg.enabled === true;
    const holdForceThresholdKg = nonNegativeOr(thresholds.holdForceKg, 0.01);
    const controlForceThresholdKg = nonNegativeOr(thresholds.controlForceKg, 0.01);
    const holdInputThreshold = clampUnitFinite(thresholds.holdInputRatio ?? 0.05);
    const controlInputThreshold = clampUnitFinite(thresholds.controlInputRatio ?? 0.05);
    const resolvedHoldForce = nonNegativeOr(holdForceKg);
    const resolvedControlForce = nonNegativeOr(controlForceKg);
    const resolvedHoldRatio = clampUnitFinite(holdInputRatio);
    const resolvedControlRatio = clampUnitFinite(controlInputRatio);
    const resolvedHoldActive =
      holdActive === true &&
      resolvedHoldForce >= holdForceThresholdKg &&
      resolvedHoldRatio >= holdInputThreshold;
    const resolvedControlActive =
      controlActive === true &&
      resolvedControlForce >= controlForceThresholdKg &&
      resolvedControlRatio >= controlInputThreshold;
    const mode = resolvedHoldActive && resolvedControlActive
      ? "hold_and_control"
      : resolvedHoldActive
        ? "hold_only"
        : resolvedControlActive
          ? "control_only"
          : "none";
    let buildRateMultiplier = 1;
    if (enabled) {
      if (mode === "hold_and_control") buildRateMultiplier = nonNegativeOr(multipliers.holdAndControl, 1.5);
      else if (mode === "hold_only") buildRateMultiplier = nonNegativeOr(multipliers.holdOnly, 1.0);
      else if (mode === "control_only") buildRateMultiplier = nonNegativeOr(multipliers.controlOnly, 1.0);
      else buildRateMultiplier = nonNegativeOr(multipliers.none, 1.0);
    }

    const applyTo = this.#applyTo;
    applyTo.rodHoldCharge = cfg.applyTo?.rodHoldCharge !== false;
    applyTo.rodControlBuild = cfg.applyTo?.rodControlBuild !== false;

    const out = this.#result;
    out.enabled = enabled;
    out.mode = mode;
    out.buildRateMultiplier = buildRateMultiplier;
    out.holdActive = resolvedHoldActive;
    out.controlActive = resolvedControlActive;
    out.holdForceKg = resolvedHoldForce;
    out.controlForceKg = resolvedControlForce;
    out.holdInputRatio = resolvedHoldRatio;
    out.controlInputRatio = resolvedControlRatio;
    out.rodControlBuildPerSecond = nonNegativeOr(cfg.rodControlBuildPerSecond, 4);
    out.holdForceThresholdKg = holdForceThresholdKg;
    out.controlForceThresholdKg = controlForceThresholdKg;
    out.holdInputThreshold = holdInputThreshold;
    out.controlInputThreshold = controlInputThreshold;
    return out;
  }
}
