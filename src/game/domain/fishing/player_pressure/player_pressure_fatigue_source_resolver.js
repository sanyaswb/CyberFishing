import { nonNegativeOr } from "../../../../engine/math/number_normalization.js";

export class PlayerPressureFatigueSourceResolver {
  #config;
  #emptyObject = Object.freeze({});
  #result = {
    source: "player_pressure_fatigue_source",
    sourceMode: "reel_hold_session",
    active: false,
    reason: "disabled",
    reelHoldActive: false,
    reelHoldSessionActive: false,
    rodHoldActive: false,
    controlActive: false,
    effectivePressureKg: 0,
  };

  constructor(config = {}) {
    this.#config = config || {};
  }

  resolve({
    reelHoldActive = false,
    reelHoldSessionActive = false,
    rodHoldActive = false,
    controlActive = false,
    effectivePressureKg = 0,
    config = null,
  } = {}) {
    const cfg = config || this.#config || this.#emptyObject;
    const source = cfg.source || this.#emptyObject;
    const enabled = cfg.enabled === true;
    const sourceMode = source.mode || "reel_hold_session";
    let active = false;
    let reason = "disabled";

    if (enabled) {
      if (sourceMode === "reel_hold") {
        active = reelHoldActive === true;
        reason = active ? "reel_hold_active" : "reel_hold_inactive";
      } else if (sourceMode === "reel_hold_session") {
        active = reelHoldSessionActive === true;
        reason = active ? "reel_hold_session_active" : "reel_hold_session_inactive";
      } else {
        reason = "unsupported_source_mode";
      }
    }

    const out = this.#result;
    out.sourceMode = sourceMode;
    out.active = active;
    out.reason = reason;
    out.reelHoldActive = reelHoldActive === true;
    out.reelHoldSessionActive = reelHoldSessionActive === true;
    out.rodHoldActive = rodHoldActive === true;
    out.controlActive = controlActive === true;
    out.effectivePressureKg = nonNegativeOr(effectivePressureKg);
    return out;
  }
}
