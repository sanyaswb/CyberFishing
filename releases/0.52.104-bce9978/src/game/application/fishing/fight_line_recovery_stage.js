import { ReelHoldRecoverySystem } from "../../domain/fishing/reel_hold_recovery_system.js";

// Fight pipeline stages recover_line and resolve_line_constraint: line and rod-stroke recovery credit, the
// reel-hold recovery of one fight session (its state is read back through holdReelRecoverState) and the step's
// hard line limit.
export class FightLineRecoveryStage {
  #reelHoldRecoverySystem = new ReelHoldRecoverySystem();
  #holdReelRecoverState = {
    eligible: false,
    active: false,
    timerMs: 0,
    delayMs: 3000,
    reelLoadReserveRatio: 0,
    reelMaxLoadKg: 0,
    recoverSpeedMetersPerSecond: 0,
    maxMoveMeters: 0,
    blockedReason: "not_checked",
    source: "none",
  };
  #physicsConfig;
  #recoverableLineCalculator;
  #lineConstraint;
  // Spec 192: producer-owned stage records and scratch inputs, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #recoverLineIn = {
    dtSec: 0,
    lineSystem: null,
    reel: null,
    tensionKg: 0,
    inputRecover: false,
    loadLimitKg: null,
    maxRecoverMeters: null,
  };
  #recoverStrokeIn = {
    dtSec: 0,
    lineSystem: null,
    reel: null,
    tensionKg: 0,
    blockedReason: null,
    playerHoldActive: false,
    strokeWonMeters: 0,
    slackMeters: 0,
    fishDistanceMeters: 0,
  };
  #recoveryLoad = { tensionKg: 0, blockedReason: null };
  #holdRecoverIn = {
    dtMs: 0,
    config: null,
    hasReel: false,
    playerHoldActive: false,
    rodPullActive: false,
    strokeRatio: 0,
    rawTensionKg: 0,
    dragLimitKg: 0,
    dragLocked: false,
    shouldSlipDrag: false,
    reelMaxLoadKg: 0,
    retrieveSpeedMetersPerSecond: 0,
    lineRecoverableMeters: 0,
    physics: null,
  };
  #releaseIn = { dragRatio: 0, shouldSlip: false, slipReleaseRatio: 0, creepReleaseRatio: 0 };
  #lineConstraintIn = { lineState: null, dragContext: null, fishRetrieveResult: null, payoutResult: null };
  #recoverableIn = { releasedMeters: 0, fishDistanceMeters: 0 };
  #lineLimitResult = {
    releaseResult: null,
    constraintResult: null,
    lineState: null,
    lineConstraintState: null,
    hardLineLimit: false,
    finalRecoverableLineMeters: 0,
  };

  constructor({ physicsConfig, recoverableLineCalculator, lineConstraint }) {
    this.#physicsConfig = physicsConfig;
    this.#recoverableLineCalculator = recoverableLineCalculator;
    this.#lineConstraint = lineConstraint;
  }

  recoverLineCredit({
    dtSec,
    reelSystem,
    lineSystem,
    reel,
    tensionKg,
    isRecoverMode,
    loadLimitKg = null,
    maxRecoverMeters = null,
  }) {
    const rIn = this.#recoverLineIn;
    rIn.dtSec = dtSec;
    rIn.lineSystem = lineSystem;
    rIn.reel = reel;
    rIn.tensionKg = tensionKg;
    rIn.inputRecover = isRecoverMode;
    rIn.loadLimitKg = loadLimitKg;
    rIn.maxRecoverMeters = maxRecoverMeters;
    return reelSystem.recoverLineCredit(rIn);
  }

  recoverRodStrokeCredit({
    dtSec,
    reelSystem,
    lineSystem,
    reel,
    tensionKg,
    blockedReason,
    playerHoldActive,
    strokeWonMeters,
    slackMeters,
    fishDistanceMeters,
  }) {
    if (!reelSystem?.recoverRodStrokeCredit) {
      return {
        active: false,
        blockedReason: "missing_reel_recovery",
        reelLoadRatio: 1,
        reelEfficiency: 0,
        recoverSpeedMetersPerSec: 0,
        desiredRecoverMeters: 0,
        maxRecoverByLineMeters: 0,
        recoveredMeters: 0,
      };
    }

    const rsIn = this.#recoverStrokeIn;
    rsIn.dtSec = dtSec;
    rsIn.lineSystem = lineSystem;
    rsIn.reel = reel;
    rsIn.tensionKg = tensionKg;
    rsIn.blockedReason = blockedReason;
    rsIn.playerHoldActive = playerHoldActive;
    rsIn.strokeWonMeters = strokeWonMeters;
    rsIn.slackMeters = slackMeters;
    rsIn.fishDistanceMeters = fishDistanceMeters;
    return reelSystem.recoverRodStrokeCredit(rsIn);
  }

  resolveReelRecoveryLoad({ tensionResult, dragContext }) {
    const rawLoadKg = Math.max(0, Number(tensionResult?.rawTensionKg) || 0);
    const dragLimitKg = Math.max(0, Number(dragContext?.effectiveDragLimitKg) || 0);
    const out = this.#recoveryLoad;
    out.tensionKg = rawLoadKg;
    out.blockedReason = !dragContext?.dragLocked && rawLoadKg > dragLimitKg + 0.001
      ? "raw_load_above_drag_limit"
      : null;
    return out;
  }

  updateHoldReelRecovery({
    dtMs,
    isPullMode,
    hasReel,
    reel,
    rodPullResult,
    tensionPreview,
    dragContext,
    physics,
    lineState,
  }) {
    const reelHoldConfig =
      this.#physicsConfig.getReelHoldConfig() ||
      this.#physicsConfig.getReelConfig() ||
      this.#emptyObject;
    const lineRecoverableMeters = Math.max(
      0,
      Number(lineState?.recoverableLineMeters) ||
        (
          (Number(lineState?.releasedMeters) || 0) -
          (Number(lineState?.distanceMeters) || 0)
        ),
    );
    const rodStrokeRatio = Math.max(
      0,
      Math.min(1, Number(rodPullResult?.rodStrokeRatio) || 0),
    );
    const hrIn = this.#holdRecoverIn;
    hrIn.dtMs = dtMs;
    hrIn.config = reelHoldConfig;
    hrIn.hasReel = hasReel;
    hrIn.playerHoldActive = isPullMode;
    hrIn.rodPullActive = rodPullResult?.active;
    hrIn.strokeRatio = rodStrokeRatio;
    hrIn.rawTensionKg = tensionPreview?.rawTensionKg;
    hrIn.dragLimitKg = dragContext?.effectiveDragLimitKg;
    hrIn.dragLocked = dragContext?.dragLocked;
    hrIn.shouldSlipDrag = tensionPreview?.shouldSlipDrag;
    hrIn.reelMaxLoadKg = reel.getEffectiveMaxLoadKg() ?? reel.getMaxLoadKg() ?? 0;
    hrIn.retrieveSpeedMetersPerSecond = reel.getRetrieveSpeedMetersPerSec() ?? 0;
    hrIn.lineRecoverableMeters = lineRecoverableMeters;
    hrIn.physics = physics;
    this.#holdReelRecoverState = this.#reelHoldRecoverySystem.update(hrIn);
    this.#holdReelRecoverState.source = "reel_hold_recovery";
    return this.#holdReelRecoverState;
  }

  resolveLineLimit({
    floatEntity,
    rodTipPosition,
    lineSystem,
    dragSystem,
    dragContext,
    tensionResult,
    physics,
    velocity,
    hardLineLimitBeforeRelease,
  }) {
    const pos = floatEntity.getPosition();
    lineSystem.updateDistance(pos, rodTipPosition);
    const relIn = this.#releaseIn;
    relIn.dragRatio = dragSystem.value;
    relIn.shouldSlip = tensionResult.shouldSlipDrag;
    relIn.slipReleaseRatio = tensionResult.shouldSlipDrag ? 1 : 0;
    relIn.creepReleaseRatio =
      this.#physicsConfig?.getReelDragConfig?.()?.creepReleaseRatio ?? 0;
    const releaseResult = lineSystem.releaseForDistance(relIn);
    const constraintResult = lineSystem.constrainPosition(
      pos,
      floatEntity.getVelocity() || velocity,
      rodTipPosition,
    );
    const lineState = lineSystem.updateDistance(pos, rodTipPosition);
    const hardLineLimit =
      hardLineLimitBeforeRelease ||
      !!releaseResult.hardLimitReached ||
      !!constraintResult.hardLimit ||
      !!lineState.isFullyExtended;
    const lcIn = this.#lineConstraintIn;
    lcIn.lineState = lineState;
    lcIn.dragContext = dragContext;
    lcIn.fishRetrieveResult = tensionResult;
    lcIn.payoutResult = releaseResult;
    const lineConstraintState = this.#lineConstraint.resolveLineConstraintState(lcIn);
    const recIn = this.#recoverableIn;
    recIn.releasedMeters = lineState.releasedMeters;
    recIn.fishDistanceMeters = lineState.distanceMeters;
    const finalRecoverableLineMeters =
      this.#recoverableLineCalculator.calculateRecoverableLineMeters(recIn);
    const out = this.#lineLimitResult;
    out.releaseResult = releaseResult;
    out.constraintResult = constraintResult;
    out.lineState = lineState;
    out.lineConstraintState = lineConstraintState;
    out.hardLineLimit = hardLineLimit;
    out.finalRecoverableLineMeters = finalRecoverableLineMeters;
    return out;
  }

  get holdReelRecoverState() {
    return this.#holdReelRecoverState;
  }

  reset() {
    this.#reelHoldRecoverySystem.reset();
    this.#holdReelRecoverState = this.#reelHoldRecoverySystem.getState();
    this.#holdReelRecoverState.source = "none";
  }
}
