/**
 * Calculates final line tension after drag slip rules.
 */
export class LineTensionCalculator {
  // Spec 192: producer-owned result record, rewritten in place each step.
  #resultRecord = {
    tensionKg: 0,
    rawTensionKg: 0,
    fishTensionKg: 0,
    playerHoldTensionKg: 0,
    totalTensionKg: 0,
    rawTotalTensionKg: 0,
    rodStressRatio: 0,
    lineStressRatio: 0,
    hookStressRatio: 0,
    shouldSlipDrag: false,
    mode: "raw",
  };

  calculate({
    totalTensionKg,
    fishTensionKg,
    playerHoldTensionKg,
    rodLimitKg,
    lineLimitKg,
    hookLimitKg,
    fishForceKg,
    rodPullForceKg,
    dragLimitKg,
    hardLineLimit,
    lineHasReserve,
    dragLocked,
    dragAlreadyResolved = false,
    shouldSlipDrag = false,
  } = {}) {
    const directTotal = Number(totalTensionKg);
    const fishForce = Math.max(0, Number(fishForceKg) || 0);
    const pullForce = Math.max(0, Number(rodPullForceKg) || 0);
    const rawTension = Number.isFinite(directTotal)
      ? Math.max(0, directTotal)
      : fishForce + pullForce;
    const resolvedFishTension = Number.isFinite(Number(fishTensionKg))
      ? fishTensionKg
      : fishForce;
    const resolvedPlayerTension = Number.isFinite(Number(playerHoldTensionKg))
      ? playerHoldTensionKg
      : pullForce;
    const dragLimit = Math.max(0, Number(dragLimitKg) || 0);
    const canSlip =
      !hardLineLimit &&
      !dragLocked &&
      !!lineHasReserve &&
      rawTension > dragLimit;

    if (canSlip) {
      return this.#writeResult(
        dragLimit,
        rawTension,
        resolvedFishTension,
        resolvedPlayerTension,
        rodLimitKg,
        lineLimitKg,
        hookLimitKg,
        true,
        dragAlreadyResolved ? "drag_resolved_limit" : "drag_limit",
      );
    }

    if (hardLineLimit || dragLocked) {
      return this.#writeResult(
        rawTension,
        rawTension,
        resolvedFishTension,
        resolvedPlayerTension,
        rodLimitKg,
        lineLimitKg,
        hookLimitKg,
        shouldSlipDrag,
        "raw",
      );
    }

    return this.#writeResult(
      rawTension,
      rawTension,
      resolvedFishTension,
      resolvedPlayerTension,
      rodLimitKg,
      lineLimitKg,
      hookLimitKg,
      shouldSlipDrag,
      dragAlreadyResolved ? "drag_resolved" : "raw",
    );
  }

  #writeResult(
    tensionKg,
    rawTensionKg,
    fishTensionKg,
    playerHoldTensionKg,
    rodLimitKg,
    lineLimitKg,
    hookLimitKg,
    shouldSlipDrag,
    mode,
  ) {
    const total = Math.max(0, Number(tensionKg) || 0);
    const raw = Math.max(0, Number(rawTensionKg) || 0);
    const out = this.#resultRecord;
    out.tensionKg = total;
    out.rawTensionKg = raw;
    out.fishTensionKg = Math.max(0, Number(fishTensionKg) || 0);
    out.playerHoldTensionKg = Math.max(0, Number(playerHoldTensionKg) || 0);
    out.totalTensionKg = total;
    out.rawTotalTensionKg = raw;
    out.rodStressRatio = this.#stressRatio(total, rodLimitKg);
    out.lineStressRatio = this.#stressRatio(total, lineLimitKg);
    out.hookStressRatio = this.#stressRatio(total, hookLimitKg);
    out.shouldSlipDrag = !!shouldSlipDrag;
    out.mode = mode;
    return out;
  }

  #stressRatio(tensionKg, limitKg) {
    const limit = Number(limitKg);
    if (!Number.isFinite(limit) || limit <= 0) return 0;
    return Math.max(0, Number(tensionKg) || 0) / limit;
  }
}
