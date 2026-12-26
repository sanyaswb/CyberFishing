import { clampFinite } from "../../../engine/math/number_normalization.js";

export class LineConstraintStateResolver {
  // Spec 192: producer-owned result record, rewritten in place each step (callers needing two pass `out`).
  #emptyObject = Object.freeze({});
  #result = {
    releasedMeters: 0,
    distanceMeters: 0,
    remainingMeters: 0,
    lineHasReserve: false,
    lineExtensionRatio: 1,
    tautLine: false,
    dragCanPayout: false,
    dragPayoutBlocked: false,
    hardLineLimit: false,
    lineLengthLocked: true,
    radialConstraintActive: false,
    lockedLengthMeters: 0,
    epsilonMeters: 0.001,
    reason: "none",
    payoutOccurred: false,
    payoutBlockedReason: "none",
  };

  // Normalizes facts prepared by line and drag orchestration.
  // It deliberately does not calculate force, drag thresholds or payout.
  resolve({
    lineState,
    payoutContext,
    config = null,
  } = {}, out = null) {
    const cfg = config || this.#emptyObject;
    const epsilonMeters = Math.max(
      0.000001,
      this.#number(cfg.epsilonMeters, 0.001),
    );
    const tautThresholdRatio = clampFinite(
      this.#number(cfg.tautThresholdRatio, 0.995),
      0,
      1,
    );
    const releasedMeters = Math.max(
      0,
      this.#number(lineState?.releasedMeters),
    );
    const distanceMeters = Math.max(
      0,
      this.#number(lineState?.distanceMeters),
    );
    const remainingMeters = Math.max(
      0,
      this.#number(lineState?.remainingMeters),
    );
    const lineHasReserve =
      typeof lineState?.canReleaseLine === "boolean"
        ? lineState.canReleaseLine
        : remainingMeters > epsilonMeters;
    const lineExtensionRatio =
      releasedMeters > epsilonMeters
        ? clampFinite(distanceMeters / releasedMeters, 0, 1.5)
        : 1;
    const tautLine = lineExtensionRatio >= tautThresholdRatio;

    const dragCanPayout =
      lineHasReserve && payoutContext?.dragCanPayout === true;
    const hardLineLimit = !lineHasReserve && tautLine;
    const dragPayoutBlocked =
      lineHasReserve &&
      !dragCanPayout &&
      payoutContext?.dragPayoutBlocked !== false;
    const lineLengthLocked = !dragCanPayout;
    const radialConstraintActive = tautLine && lineLengthLocked;
    const reason = hardLineLimit
      ? "spool_empty"
      : dragPayoutBlocked
        ? payoutContext?.reason || "drag_holding"
        : "none";

    const target = out || this.#result;
    target.releasedMeters = releasedMeters;
    target.distanceMeters = distanceMeters;
    target.remainingMeters = remainingMeters;
    target.lineHasReserve = lineHasReserve;
    target.lineExtensionRatio = lineExtensionRatio;
    target.tautLine = tautLine;
    target.dragCanPayout = dragCanPayout;
    target.dragPayoutBlocked = dragPayoutBlocked;
    target.hardLineLimit = hardLineLimit;
    target.lineLengthLocked = lineLengthLocked;
    target.radialConstraintActive = radialConstraintActive;
    target.lockedLengthMeters = releasedMeters;
    target.epsilonMeters = epsilonMeters;
    target.reason = reason;
    target.payoutOccurred = payoutContext?.payoutOccurred === true;
    target.payoutBlockedReason = payoutContext?.payoutBlockedReason || "none";
    return target;
  }

  #number(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
}
