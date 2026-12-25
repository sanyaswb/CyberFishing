import { clampUnitFinite, nonNegativeOr } from "../../../engine/math/number_normalization.js";

/**
 * Resolves per-frame player force budgets for Rod Hold and Rod Control.
 *
 * Responsibility boundary:
 * - input: already resolved fish tension, tackle limit and composed fight actions;
 * - output: immutable force/tension budget frame for player channels;
 * - no entity mutation, no DOM/canvas/input-device details, no drag/payout logic.
 */
export class PlayerForceBudgetAllocator {
  #emptyObject = Object.freeze({});
  #result = {
    enabled: false,
    reason: "no_player_force",
    rodLimitKg: 0,
    fishTensionKg: 0,
    holdActive: false,
    controlActive: false,
    controlRequested: false,
    controlEligible: false,
    controlBlockedReason: "none",
    controlInputRatio: 0,
    allocationMode: "independent",
    holdCeilingMultiplier: 1,
    controlCeilingMultiplier: 1,
    maxCombinedCeilingMultiplier: 1,
    rawCombinedCeilingMultiplier: 1,
    combinedCeilingMultiplier: 1,
    combinedTensionCeilingKg: 0,
    totalPlayerBudgetKg: 0,
    holdShare: 0,
    controlShare: 0,
    holdBudgetKg: 0,
    controlBudgetKg: 0,
  };

  resolve({
    rodLimitKg,
    fishTensionKg,
    holdAction,
    controlAction,
    controlEligibility = null,
    config = null,
  } = {}) {
    const cfg = config || this.#emptyObject;
    const enabled = cfg.enabled !== false;
    const rodLimit = nonNegativeOr(rodLimitKg);
    const fishTension = nonNegativeOr(fishTensionKg);
    const holdActive = !!holdAction?.active;
    const controlConfig = cfg.control || this.#emptyObject;
    const rawControlInputRatio = controlAction?.active
      ? clampUnitFinite(controlAction?.inputRatio)
      : 0;
    const minControlInputRatio = clampUnitFinite(controlConfig.minInputRatio ?? 0.001);
    const controlRequested =
      !!controlAction?.active && rawControlInputRatio >= minControlInputRatio;
    const controlEligible =
      controlRequested && controlEligibility?.canRequestForce !== false;
    const controlActive = controlRequested && controlEligible;
    const controlInputRatio = controlActive ? rawControlInputRatio : 0;
    const controlBlockedReason =
      controlRequested && !controlEligible
        ? controlEligibility?.blockedReason || "unavailable"
        : "none";
    const allocationMode = cfg.allocationMode === "split" ? "split" : "independent";

    const out = this.#result;
    out.rodLimitKg = rodLimit;
    out.fishTensionKg = fishTension;
    out.holdActive = holdActive;
    out.controlActive = controlActive;
    out.controlRequested = controlRequested;
    out.controlEligible = controlEligible;
    out.controlBlockedReason = controlBlockedReason;
    out.controlInputRatio = controlInputRatio;
    out.allocationMode = allocationMode;

    if (!enabled) {
      out.enabled = false;
      out.reason = "disabled";
      out.holdCeilingMultiplier = 1;
      out.controlCeilingMultiplier = 1;
      out.maxCombinedCeilingMultiplier = 1;
      out.rawCombinedCeilingMultiplier = 1;
      out.combinedCeilingMultiplier = 1;
      out.combinedTensionCeilingKg = rodLimit;
      out.totalPlayerBudgetKg = Math.max(0, rodLimit - fishTension);
      out.holdShare = holdActive ? 1 : 0;
      out.controlShare = !holdActive && controlActive ? 1 : 0;
      out.holdBudgetKg = 0;
      out.controlBudgetKg = 0;
      return out;
    }

    const ceiling = cfg.tensionCeiling || this.#emptyObject;
    const holdMultiplier = nonNegativeOr(
      ceiling.holdMultiplier,
      nonNegativeOr(cfg.holdMultiplier, 1),
    );
    const controlMultiplier = nonNegativeOr(
      ceiling.controlMultiplier,
      nonNegativeOr(cfg.controlMultiplier, 1),
    );
    const maxCombinedMultiplier = Math.max(
      1,
      nonNegativeOr(
        ceiling.maxCombinedMultiplier,
        nonNegativeOr(cfg.maxCombinedMultiplier, 1.0),
      ),
    );

    const holdExtra = holdActive ? Math.max(0, holdMultiplier - 1) : 0;
    const controlExtra = controlActive
      ? Math.max(0, controlMultiplier - 1) * controlInputRatio
      : 0;
    const rawCombinedMultiplier = 1 + holdExtra + controlExtra;
    const combinedMultiplier = Math.min(
      Math.max(1, rawCombinedMultiplier),
      maxCombinedMultiplier,
    );
    const combinedTensionCeilingKg = rodLimit * combinedMultiplier;
    const totalPlayerBudgetKg = Math.max(0, combinedTensionCeilingKg - fishTension);

    let holdShare;
    let controlShare;
    if (!holdActive && !controlActive) {
      holdShare = 0;
      controlShare = 0;
    } else if (holdActive && !controlActive) {
      holdShare = 1;
      controlShare = 0;
    } else if (!holdActive && controlActive) {
      holdShare = 0;
      controlShare = 1;
    } else if (allocationMode !== "split") {
      holdShare = 1;
      controlShare = 1;
    } else {
      const maxBudgetShare = clampUnitFinite(Number(controlConfig.maxBudgetShare ?? 0.5));
      controlShare = clampUnitFinite(controlInputRatio * maxBudgetShare);
      holdShare = clampUnitFinite(1 - controlShare);
    }

    out.enabled = true;
    out.reason = holdActive && controlActive
      ? "hold_and_control"
      : holdActive
        ? "hold_only"
        : controlActive
          ? "control_only"
          : "no_player_force";
    out.holdCeilingMultiplier = holdMultiplier;
    out.controlCeilingMultiplier = controlMultiplier;
    out.maxCombinedCeilingMultiplier = maxCombinedMultiplier;
    out.rawCombinedCeilingMultiplier = rawCombinedMultiplier;
    out.combinedCeilingMultiplier = combinedMultiplier;
    out.combinedTensionCeilingKg = combinedTensionCeilingKg;
    out.totalPlayerBudgetKg = totalPlayerBudgetKg;
    out.holdShare = holdShare;
    out.controlShare = controlShare;
    out.holdBudgetKg = totalPlayerBudgetKg * holdShare;
    out.controlBudgetKg = totalPlayerBudgetKg * controlShare;
    return out;
  }
}
