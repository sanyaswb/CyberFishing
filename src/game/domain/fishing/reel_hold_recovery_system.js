import { ReelHoldLoadPolicy } from "./reel_hold_load_policy.js";
import { nonNegativeFiniteOr } from "../../../engine/math/number_normalization.js";

export class ReelHoldRecoverySystem {
  #timerMs = 0;
  #loadPolicy = new ReelHoldLoadPolicy();
  #emptyObject = Object.freeze({});
  #loadIn = {
    dtMs: 0,
    config: null,
    hasReel: false,
    playerHoldActive: false,
    rawTensionKg: 0,
    dragLimitKg: 0,
    dragLocked: false,
    shouldSlipDrag: false,
    reelMaxLoadKg: 0,
    retrieveSpeedMetersPerSecond: 0,
  };
  #state = this.#createState("not_checked");

  update({
    dtMs,
    config = null,
    hasReel,
    playerHoldActive,
    rodPullActive,
    strokeRatio,
    rawTensionKg,
    dragLimitKg,
    dragLocked,
    shouldSlipDrag,
    reelMaxLoadKg,
    retrieveSpeedMetersPerSecond,
    lineRecoverableMeters,
  } = {}) {
    const cfg = config || this.#emptyObject;
    const delayMs = this.#resolveDelayMs(cfg);
    const requiredStrokeRatio = this.#ratio(cfg.strokeRatio, 1);
    const strokeRatioTolerance = nonNegativeFiniteOr(cfg.strokeRatioTolerance, 0.001);
    const inputStrokeRatio = this.#ratio(strokeRatio, 0);
    const recoverableLine = nonNegativeFiniteOr(lineRecoverableMeters);
    const lIn = this.#loadIn;
    lIn.dtMs = dtMs;
    lIn.config = cfg;
    lIn.hasReel = hasReel;
    lIn.playerHoldActive = playerHoldActive;
    lIn.rawTensionKg = rawTensionKg;
    lIn.dragLimitKg = dragLimitKg;
    lIn.dragLocked = dragLocked;
    lIn.shouldSlipDrag = shouldSlipDrag;
    lIn.reelMaxLoadKg = reelMaxLoadKg;
    lIn.retrieveSpeedMetersPerSecond = retrieveSpeedMetersPerSecond;
    const loadFrame = this.#loadPolicy.evaluate(lIn);

    const strokeFull = cfg.requireRodStrokeFull === false
      ? true
      : inputStrokeRatio >= requiredStrokeRatio - strokeRatioTolerance;
    const hasRecoverableLine = recoverableLine > 0.001;
    const eligible = loadFrame.eligible && !!rodPullActive && strokeFull;

    const blockedReason = !loadFrame?.eligible
      ? loadFrame?.blockedReason || "not_checked"
      : !rodPullActive
        ? "rod_pull_inactive"
        : !strokeFull
          ? "stroke_not_full"
          : "ready";

    this.#timerMs = eligible
      ? Math.min(delayMs, this.#timerMs + nonNegativeFiniteOr(dtMs))
      : 0;

    const engaged = eligible && this.#timerMs >= delayMs;
    const recoveringLine = engaged && hasRecoverableLine;
    const s = this.#state;
    s.eligible = eligible;
    s.active = engaged;
    s.engaged = engaged;
    s.canPull = engaged;
    s.recoveringLine = recoveringLine;
    s.hasRecoverableLine = hasRecoverableLine;
    s.timerMs = this.#timerMs;
    s.delayMs = delayMs;
    s.reelLoadReserveRatio = loadFrame.reelLoadReserveRatio;
    s.reelMaxLoadKg = loadFrame.reelMaxLoadKg;
    s.enabled = loadFrame.enabled;
    s.hasReel = loadFrame.hasReel;
    s.playerHoldActive = loadFrame.playerHoldActive;
    s.rawTensionKg = loadFrame.rawTensionKg;
    s.dragLimitKg = loadFrame.dragLimitKg;
    s.dragLocked = loadFrame.dragLocked;
    s.shouldSlipDrag = loadFrame.shouldSlipDrag;
    s.tensionBelowDragLimit = loadFrame.tensionBelowDragLimit;
    s.tensionBelowMaxLoad = loadFrame.tensionBelowMaxLoad;
    s.retrieveSpeedMetersPerSecond = loadFrame.retrieveSpeedMetersPerSecond;
    s.requiredStrokeRatio = requiredStrokeRatio;
    s.inputStrokeRatio = inputStrokeRatio;
    s.strokeRatioTolerance = strokeRatioTolerance;
    s.strokeRatioDeltaToFull = Math.max(0, requiredStrokeRatio - inputStrokeRatio);
    s.recoverSpeedMetersPerSecond = loadFrame.recoverSpeedMetersPerSecond;
    s.maxMoveMeters = loadFrame.maxMoveMeters;
    s.blockedReason = blockedReason;
    s.lineRecoveryBlockedReason = !engaged
      ? blockedReason || "not_engaged"
      : !hasRecoverableLine
        ? "no_recoverable_line"
        : "none";
    s.strokeFull = strokeFull;
    s.dragCanHold = loadFrame.dragCanHold;
    s.lineRecoverableMeters = recoverableLine;
    return s;
  }

  getState() {
    return this.#state;
  }

  reset() {
    this.#timerMs = 0;
    this.#state = this.#createState("reset");
  }

  #resolveDelayMs(config) {
    const delay = Number(config.delayMs);
    return Number.isFinite(delay) ? Math.max(0, delay) : 0;
  }

  #createState(blockedReason) {
    return {
      eligible: false,
      active: false,
      engaged: false,
      canPull: false,
      recoveringLine: false,
      hasRecoverableLine: false,
      timerMs: 0,
      delayMs: 0,
      reelLoadReserveRatio: 0,
      reelMaxLoadKg: 0,
      enabled: false,
      hasReel: false,
      playerHoldActive: false,
      rawTensionKg: 0,
      dragLimitKg: 0,
      dragLocked: false,
      shouldSlipDrag: false,
      tensionBelowDragLimit: false,
      tensionBelowMaxLoad: false,
      retrieveSpeedMetersPerSecond: 0,
      requiredStrokeRatio: 1,
      inputStrokeRatio: 0,
      strokeRatioTolerance: 0.001,
      strokeRatioDeltaToFull: 1,
      recoverSpeedMetersPerSecond: 0,
      maxMoveMeters: 0,
      blockedReason,
      lineRecoveryBlockedReason: "not_checked",
      strokeFull: false,
      dragCanHold: false,
      lineRecoverableMeters: 0,
    };
  }

  #ratio(value, fallback = 0) {
    return Math.max(0, Math.min(1, nonNegativeFiniteOr(value, fallback)));
  }
}
