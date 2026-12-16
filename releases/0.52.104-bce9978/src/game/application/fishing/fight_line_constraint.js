import { LineConstraintStateResolver } from "../../domain/fishing/line_constraint_state_resolver.js";
import { hasLineReserve } from "../../domain/fishing/line_state_queries.js";

// The fight's line constraint state for a step: released, remaining and payout context resolved against the
// live line-constraint settings. Shared by the fish motion, rod movement and line recovery stages.
export class FightLineConstraint {
  #lineConstraintStateResolver = new LineConstraintStateResolver();
  #config;
  #physicsConfig;
  #emptyObject = Object.freeze({});
  #payoutContext = {
    lineHasReserve: false,
    dragCanPayout: false,
    dragPayoutBlocked: false,
    dragOpen: false,
    dragSlipResolved: false,
    payoutOccurred: false,
    payoutBlockedReason: "none",
    reason: "none",
  };
  #resolveIn = { lineState: null, payoutContext: null, config: null };

  constructor({ config, physicsConfig }) {
    this.#config = config;
    this.#physicsConfig = physicsConfig;
    this.#resolveIn.payoutContext = this.#payoutContext;
  }

  resolveLineConstraintState({
    lineState,
    dragContext,
    fishRetrieveResult,
    payoutResult = null,
    config = null,
  } = {}, out = null) {
    this.#writeLinePayoutContext(lineState, dragContext, fishRetrieveResult, payoutResult);
    const rIn = this.#resolveIn;
    rIn.lineState = lineState;
    rIn.config = this.#getLineConstraintConfig(config);
    return this.#lineConstraintStateResolver.resolve(rIn, out);
  }

  #getLineConstraintConfig(config = null) {
    if (config?.lineConstraint) return config.lineConstraint;
    if (
      config &&
      (
        Object.prototype.hasOwnProperty.call(config, "tautThresholdRatio") ||
        Object.prototype.hasOwnProperty.call(config, "epsilonMeters") ||
        Object.prototype.hasOwnProperty.call(config, "projectLockedMovementToArc")
      )
    ) {
      return config;
    }
    return (
      this.#physicsConfig?.getRodControlConfig?.()?.lineConstraint ||
      this.#getRuntimePhysicsConfig()?.fight?.rodControl?.lineConstraint ||
      this.#emptyObject
    );
  }

  #writeLinePayoutContext(lineState, dragContext, fishRetrieveResult, payoutResult) {
    const lineHasReserve = hasLineReserve(lineState);
    const dragSupported = !!dragContext?.dragSupported;
    const dragLocked = dragContext?.dragLocked !== false;
    const dragOpen = dragContext?.dragOpen === true;
    const dragSlipResolved = fishRetrieveResult?.shouldSlipDrag === true;
    const dragCanPayout =
      lineHasReserve &&
      dragSupported &&
      !dragLocked &&
      (dragOpen || dragSlipResolved);
    const dragPayoutBlocked = lineHasReserve && !dragCanPayout;

    const ctx = this.#payoutContext;
    ctx.lineHasReserve = lineHasReserve;
    ctx.dragCanPayout = dragCanPayout;
    ctx.dragPayoutBlocked = dragPayoutBlocked;
    ctx.dragOpen = dragOpen;
    ctx.dragSlipResolved = dragSlipResolved;
    ctx.payoutOccurred = payoutResult?.didSlip === true;
    ctx.payoutBlockedReason = payoutResult?.releaseBlockedReason || "none";
    ctx.reason = !lineHasReserve
      ? "spool_empty"
      : dragCanPayout
        ? "none"
        : "drag_holding";
    return ctx;
  }

  #getRuntimePhysicsConfig() {
    return this.#config.physics || this.#emptyObject;
  }
}
