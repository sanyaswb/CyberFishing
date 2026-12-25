import { clampUnit, nonNegative } from "../../../engine/math/number_normalization.js";

/**
 * Runtime result for the simplified rodHold/reelHold fight model.
 *
 * Name kept for compatibility with the existing pipeline, but the data is no
 * longer the old pressure-transfer / water-drag retrieve model.
 */
export class FishRetrieveResult {
  constructor(data = null) {
    this.assign(data);
  }

  // Spec 192: FishRetrieveSystem owns one FishRetrieveResult and rewrites it in place each step.
  assign(data = null) {
    const src = data || {};
    this.holdRatio = clampUnit(src.holdRatio);

    this.playerPullPressureKg = nonNegative(src.playerPullPressureKg);
    this.fishPassiveKg = nonNegative(src.fishPassiveKg);
    this.fishActiveKg = nonNegative(src.fishActiveKg);
    this.fishOppositionKg = nonNegative(src.fishOppositionKg);
    this.fishTensionKg = nonNegative(src.fishTensionKg);

    this.rodHoldTensionCeilingMultiplier = nonNegative(
      src.rodHoldTensionCeilingMultiplier ?? 1,
    );
    this.rodHoldTensionCeilingKg = nonNegative(src.rodHoldTensionCeilingKg);
    this.rodHoldMaxKg = nonNegative(src.rodHoldMaxKg);
    this.effectiveRodHoldKg = nonNegative(src.effectiveRodHoldKg);
    this.rawPlayerHoldTensionKg = nonNegative(
      src.rawPlayerHoldTensionKg ?? src.playerHoldTensionKg,
    );
    this.movableHoldTensionCapKg = nonNegative(src.movableHoldTensionCapKg);
    this.movableHoldTensionCapRatio = nonNegative(
      src.movableHoldTensionCapRatio ?? 1,
    );
    this.movableHoldTensionCapApplied = !!src.movableHoldTensionCapApplied;
    this.fishCanMoveTowardPlayer = src.fishCanMoveTowardPlayer !== false;
    this.playerHoldTensionKg = nonNegative(src.playerHoldTensionKg);
    this.totalTensionKg = nonNegative(src.totalTensionKg);

    this.netForceKg = Number.isFinite(Number(src.netForceKg))
      ? Number(src.netForceKg)
      : 0;
    this.fishWonForceKg = nonNegative(src.fishWonForceKg);
    this.fishWonRadialForceKg = nonNegative(
      src.fishWonRadialForceKg ?? src.fishWonYForceKg,
    );
    this.fishWonYForceKg = nonNegative(src.fishWonYForceKg);
    this.radialAwayRatio = clampUnit(
      src.radialAwayRatio ?? src.yAwayRatio ?? 1,
    );
    this.yAwayRatio = this.radialAwayRatio;
    this.dragBlockedForceKg = nonNegative(
      src.dragBlockedForceKg ?? src.fishTensionKg,
    );
    this.excessYForceKg = nonNegative(src.excessYForceKg);
    this.yEscapeForceKg = nonNegative(src.yEscapeForceKg ?? src.excessYForceKg);
    this.radialEscapeForceKg = nonNegative(
      src.radialEscapeForceKg ?? src.yEscapeForceKg ?? src.excessYForceKg,
    );
    this.radialSpeedPxPerSec = Number(src.radialSpeedPxPerSec) || 0;
    this.finalRadialSpeedPxPerSec = Number(src.finalRadialSpeedPxPerSec) || 0;
    this.outwardRadialSpeedPxPerSec = nonNegative(src.outwardRadialSpeedPxPerSec);
    this.tangentSpeedPxPerSec = nonNegative(src.tangentSpeedPxPerSec);
    this.shouldSlipDrag = !!src.shouldSlipDrag;
    this.speedMps = nonNegative(src.speedMps);
    this.towardPlayerSpeedMps = nonNegative(src.towardPlayerSpeedMps);
    this.awaySpeedMps = nonNegative(src.awaySpeedMps);

    this.desiredMoveMeters = nonNegative(src.desiredMoveMeters);
    this.appliedMoveMeters = nonNegative(src.appliedMoveMeters);
    this.movementControlRatio = clampUnit(src.movementControlRatio);
    this.movementBlocked = !!src.movementBlocked;
    this.tensionBlocked = !!src.tensionBlocked;
    this.balanceState = src.balanceState || "idle";
    this.actualSlackMeters = nonNegative(src.actualSlackMeters);
    this.lineTaut = src.lineTaut !== false;

    // Narrow compatibility aliases used by the existing pipeline/debug names.
    this.lineTensionKg = this.totalTensionKg;
    this.usefulPullForceKg = this.effectiveRodHoldKg;
    this.retrieveSpeedMetersPerSecond = this.speedMps;
    this.actualFishPullSpeedMetersPerSecond = this.towardPlayerSpeedMps;
    this.targetFishPullSpeedMetersPerSecond = this.towardPlayerSpeedMps;
    return this;
  }

  withAppliedMovement({
    appliedMoveMeters,
    movementBlocked,
    tensionBlocked = false,
    hardTensionBlocked = tensionBlocked,
    disableMovableHoldCap = hardTensionBlocked,
  } = {}) {
    const capDisabled = !!disableMovableHoldCap;
    this.appliedMoveMeters = nonNegative(appliedMoveMeters);
    this.movementBlocked = !!movementBlocked;
    this.tensionBlocked = capDisabled;
    if (capDisabled && this.movableHoldTensionCapApplied) {
      const playerHoldTensionKg = this.rawPlayerHoldTensionKg;
      const totalTensionKg = this.fishTensionKg + playerHoldTensionKg;
      this.fishCanMoveTowardPlayer = false;
      this.movableHoldTensionCapApplied = false;
      this.playerHoldTensionKg = playerHoldTensionKg;
      this.totalTensionKg = totalTensionKg;
      this.lineTensionKg = totalTensionKg;
    }
    return this;
  }
}
