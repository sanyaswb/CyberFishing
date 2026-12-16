export class ReelHoldLoadPolicy {
  #emptyObject = Object.freeze({});
  #result = {
    eligible: false,
    active: false,
    enabled: false,
    hasReel: false,
    playerHoldActive: false,
    rawTensionKg: 0,
    dragLimitKg: 0,
    dragLocked: false,
    shouldSlipDrag: false,
    tensionBelowDragLimit: false,
    tensionBelowMaxLoad: false,
    dragCanHold: false,
    reelLoadReserveRatio: 0,
    reelMaxLoadKg: 0,
    retrieveSpeedMetersPerSecond: 0,
    recoverSpeedMetersPerSecond: 0,
    maxMoveMeters: 0,
    blockedReason: "disabled",
  };

  evaluate({
    dtMs,
    config = null,
    hasReel = false,
    playerHoldActive = false,
    rawTensionKg = 0,
    dragLimitKg = 0,
    dragLocked = false,
    shouldSlipDrag = false,
    reelMaxLoadKg = 0,
    retrieveSpeedMetersPerSecond = 0,
  } = {}) {
    const cfg = config || this.#emptyObject;
    const enabled = cfg.enabled !== false;
    const loadKg = this.#positive(rawTensionKg);
    const resolvedDragLimit = this.#positive(dragLimitKg);
    const maxLoadKg = this.#positive(reelMaxLoadKg);
    const retrieveSpeed = this.#positive(retrieveSpeedMetersPerSecond);
    const loadReserveRatio = maxLoadKg > 0
      ? this.#ratio((maxLoadKg - loadKg) / maxLoadKg)
      : 0;
    const tensionBelowDragLimit =
      !!dragLocked || loadKg < resolvedDragLimit - 0.001;
    const tensionBelowMaxLoad = loadReserveRatio > 0.01;
    const dragCanHold =
      shouldSlipDrag !== true &&
      tensionBelowDragLimit &&
      tensionBelowMaxLoad;
    const recoverSpeedMetersPerSecond = retrieveSpeed * loadReserveRatio;
    const eligible =
      enabled &&
      !!hasReel &&
      !!playerHoldActive &&
      dragCanHold &&
      recoverSpeedMetersPerSecond > 0.001;

    let blockedReason = "ready";
    if (!enabled) blockedReason = "disabled";
    else if (!hasReel) blockedReason = "no_reel";
    else if (!playerHoldActive) blockedReason = "not_holding";
    else if (shouldSlipDrag) blockedReason = "drag_slipping";
    else if (!tensionBelowDragLimit) blockedReason = "at_drag_limit";
    else if (!tensionBelowMaxLoad) blockedReason = "near_max_load";
    else if (recoverSpeedMetersPerSecond <= 0.001) blockedReason = "zero_recover_speed";

    const out = this.#result;
    out.eligible = eligible;
    out.active = eligible;
    out.enabled = enabled;
    out.hasReel = !!hasReel;
    out.playerHoldActive = !!playerHoldActive;
    out.rawTensionKg = loadKg;
    out.dragLimitKg = resolvedDragLimit;
    out.dragLocked = !!dragLocked;
    out.shouldSlipDrag = shouldSlipDrag === true;
    out.tensionBelowDragLimit = tensionBelowDragLimit;
    out.tensionBelowMaxLoad = tensionBelowMaxLoad;
    out.dragCanHold = dragCanHold;
    out.reelLoadReserveRatio = loadReserveRatio;
    out.reelMaxLoadKg = maxLoadKg;
    out.retrieveSpeedMetersPerSecond = retrieveSpeed;
    out.recoverSpeedMetersPerSecond = recoverSpeedMetersPerSecond;
    out.maxMoveMeters = recoverSpeedMetersPerSecond * (this.#positive(dtMs) / 1000);
    out.blockedReason = blockedReason;
    return out;
  }

  #positive(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number)
      ? Math.max(0, number)
      : Math.max(0, Number(fallback) || 0);
  }

  #ratio(value) {
    return Math.max(0, Math.min(1, this.#positive(value)));
  }
}
