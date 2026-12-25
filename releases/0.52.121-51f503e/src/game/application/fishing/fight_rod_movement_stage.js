import { RodControlMovementProjector } from "../../domain/fishing/rod_control_movement_projector.js";
import { RodStrokeDistanceTracker } from "../../domain/fishing/rod_stroke_distance_tracker.js";
import { hasLineReserve, isLineTaut } from "../../domain/fishing/line_state_queries.js";

// Fight pipeline stages resolve_rod_pull_and_retrieve, resolve_rod_control_x and update_rod_stroke_distance: the
// player's rod pull and lateral rod control for one step, smoothed by the shared pull motion smoother and applied
// as movement within water, bounds and the pole fight sector.
export class FightRodMovementStage {
  #rodStrokeDistanceTracker = new RodStrokeDistanceTracker();
  #rodControlMovementProjector = new RodControlMovementProjector();
  #waterProbePoint = { x: 0, y: 0 };
  #config;
  #physicsConfig;
  #playerPullMotionSmoother;
  #recoverableLineCalculator;
  #lineConstraint;
  #poleSector;
  // Spec 192: producer-owned stage records and scratch inputs, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #lineStateBeforePull = {};
  #lineStateAfterPull = {};
  #prePullStrokeDistanceFrame = {};
  #postPullStrokeDistanceFrame = {};
  #strokeCalcIn = { previousDistanceMeters: 0, currentDistanceMeters: 0, reasonPrefix: "line_distance" };
  #recoverableIn = { releasedMeters: 0, fishDistanceMeters: 0 };
  #rodPullSysIn = {};
  #fishRetrieveIn = {};
  #smootherUpdateIn = { axis: "y", desiredMove: 0, deltaTime: 0, config: null };
  #smootherReconcileIn = { axis: "y", appliedMove: 0, deltaTime: 0, blocked: false };
  #limitRadiusLineIn = { lineState: null };
  #limitRadiusConstraintIn = { lineConstraintState: null };
  #appliedMovementIn = { appliedMoveMeters: 0, movementBlocked: false, hardTensionBlocked: false };
  #recordDistanceIn = {
    gainedMeters: 0,
    lostMeters: 0,
    previousDistanceMeters: 0,
    currentDistanceMeters: 0,
    deltaMeters: 0,
    reason: "none",
  };
  #lineConstraintIn = { lineState: null, dragContext: null, fishRetrieveResult: null, payoutResult: null, config: null };
  #rodControlSysIn = {};
  #recordControlMoveIn = { movedMeters: 0, movedPx: 0 };
  #projectorIn = {
    position: null,
    rodTipPosition: null,
    directionX: 0,
    deltaMeters: 0,
    pixelsPerMeter: 50,
    lineConstraintState: null,
    projectLockedMovementToArc: true,
  };
  #sectorMoveIn = { fromPosition: null, proposedPosition: null, origin: null, limitRadiusPx: 0 };
  #rawNextPoint = { x: 0, y: 0 };
  #clampedNextPoint = { x: 0, y: 0 };
  #movementStartPoint = { x: 0, y: 0 };
  #rodPullMovement = this.#createMovementResult();
  #reelHoldMovement = this.#createMovementResult();
  #rodControlMovement = this.#createMovementResult();
  #rodPullFrame = {
    lineStateBeforePull: null,
    lineStateAfterPull: null,
    initialRecoverableLineMeters: 0,
    rodPullResult: null,
    fishRetrieveResult: null,
    prePullStrokeDistanceFrame: null,
    rodPullMoveMeters: 0,
    reelHoldMoveMeters: 0,
    rodPullMovementBlockReason: "none",
    reelHoldMovementBlockReason: "none",
    hardTensionBlocked: false,
    holdReelRecoverMoveMeters: 0,
    previousReelHoldEngaged: false,
    previousReelHoldActive: false,
    hardLineLimitBeforeRelease: false,
  };
  #rodControlFrame = {
    rodControlResult: null,
    rodControlMoveMeters: 0,
    rodControlMovePx: 0,
    rodControlMovementBlockReason: "none",
    lineConstraintState: null,
    lineStateAfterControl: null,
  };

  constructor({ config, physicsConfig, playerPullMotionSmoother, recoverableLineCalculator, lineConstraint, poleSector }) {
    this.#config = config;
    this.#physicsConfig = physicsConfig;
    this.#playerPullMotionSmoother = playerPullMotionSmoother;
    this.#recoverableLineCalculator = recoverableLineCalculator;
    this.#lineConstraint = lineConstraint;
    this.#poleSector = poleSector;
  }

  updateRodPull({
    dtSec,
    pullInput,
    floatEntity,
    rodTipPosition,
    rod,
    lineSystem,
    rodPullSystem,
    fishRetrieveSystem,
    forceData,
    lineStateBeforeFishMotion,
    fishCondition,
    dragContext,
    physics,
    bounds,
    checkWater,
    holdReelRecover,
    isRecoverMode,
    reel,
    rodLimitKg,
    playerForceBudget,
    playerPressureGain,
    playerTensionBuildRate,
    playerPressureFatigue,
  }) {
    const lineStateBeforePull = lineSystem.updateDistance(
      floatEntity.getPosition(),
      rodTipPosition,
      this.#lineStateBeforePull,
    );
    const prePullStrokeDistanceFrame = this.#calculateRodStrokeDistanceFrame(
      lineStateBeforeFishMotion?.distanceMeters ?? lineStateBeforePull.distanceMeters,
      lineStateBeforePull.distanceMeters,
      "pre_player",
      this.#prePullStrokeDistanceFrame,
    );
    const recIn = this.#recoverableIn;
    recIn.releasedMeters = lineStateBeforePull.releasedMeters;
    recIn.fishDistanceMeters = lineStateBeforePull.distanceMeters;
    const initialRecoverableLineMeters =
      this.#recoverableLineCalculator.calculateRecoverableLineMeters(recIn);
    const rpIn = this.#rodPullSysIn;
    rpIn.dtSec = dtSec;
    rpIn.inputState = pullInput;
    rpIn.rod = rod;
    rpIn.distanceLostBeforePullMeters = prePullStrokeDistanceFrame.lostMeters;
    rpIn.fishForceKg = forceData.totalFishForceKg;
    rpIn.fishTensionKg = forceData.fishTensionKg;
    rpIn.rodLimitKg = rodLimitKg;
    rpIn.playerForceBudget = playerForceBudget;
    rpIn.playerPressureGain = playerPressureGain;
    rpIn.playerTensionBuildRate = playerTensionBuildRate;
    rpIn.dragLimitKg = dragContext.effectiveDragLimitKg;
    rpIn.maxTackleLoadKg = dragContext.maxTackleLoadKg;
    rpIn.dragLocked = dragContext.dragLocked;
    rpIn.hardLineLimit = lineStateBeforePull.isFullyExtended;
    rpIn.lineHasReserve = hasLineReserve(lineStateBeforePull);
    rpIn.lineLengthMeters = lineStateBeforePull.totalLengthMeters;
    rpIn.hasReel = lineStateBeforePull.hasReel;
    rpIn.fishDistanceMeters = lineStateBeforePull.distanceMeters;
    rpIn.playerPressureFatigue = playerPressureFatigue;
    const rodPullResult = rodPullSystem.update(rpIn);
    const remainingStrokeMeters = Math.max(
      0,
      (Number(rodPullResult.maxDistanceMeters) || 0) -
        (Number(rodPullResult.rodStrokeWonMeters) || 0),
    );
    const rodStrokeMovementBlocked = this.#isRodStrokeMovementBlocked(
      rodPullResult,
      remainingStrokeMeters,
    );
    const holdReelRecoverActive = !!holdReelRecover?.active;
    const frIn = this.#fishRetrieveIn;
    frIn.dtSec = dtSec;
    frIn.rodPullResult = rodPullResult;
    frIn.forceData = forceData;
    frIn.fishCondition = fishCondition;
    frIn.lineDistanceMeters = lineStateBeforePull.distanceMeters;
    frIn.landingDistanceMeters = forceData.landingDistanceMeters;
    frIn.movementBlocked = rodStrokeMovementBlocked && !holdReelRecoverActive;
    frIn.dragRatio = dragContext.clampedDrag;
    frIn.dragLimitKg = dragContext.effectiveDragLimitKg;
    frIn.dragLocked = dragContext.dragLocked;
    frIn.dragSupported = dragContext.dragSupported;
    frIn.lineHasReserve = hasLineReserve(lineStateBeforePull);
    frIn.lineTaut = isLineTaut(lineStateBeforePull);
    const fishRetrieveFrame = fishRetrieveSystem.calculate(frIn);
    const rodStrokeMoveCapacityMeters =
      rodPullResult.active && !rodStrokeMovementBlocked
        ? this.#calculateAllowedPullMoveMeters(
            fishRetrieveFrame.desiredMoveMeters,
            remainingStrokeMeters,
            floatEntity.getPosition(),
            rodTipPosition,
          )
        : 0;
    const holdReelRecoverMoveMeters = this.#calculateHoldReelRecoverMoveMeters(
      dtSec,
      fishRetrieveFrame,
      holdReelRecover,
      holdReelRecoverActive,
    );
    const requestedRodMoveMeters = Math.min(
      fishRetrieveFrame.desiredMoveMeters,
      rodStrokeMoveCapacityMeters,
    );
    const smoothedRodMoveMeters = this.#smoothPlayerPullAxis(
      "y",
      requestedRodMoveMeters,
      dtSec,
    );
    const pixelsPerMeter = this.#physicsConfig.getPixelsPerMeter() || 50;
    this.#limitRadiusLineIn.lineState = lineStateBeforePull;
    const sectorLimitRadiusPx =
      this.#poleSector.resolvePoleFightSectorLimitRadiusPx(this.#limitRadiusLineIn);
    const rodPullMovement = this.#applyRodPullMovement(
      floatEntity,
      rodTipPosition,
      smoothedRodMoveMeters,
      pixelsPerMeter,
      bounds,
      checkWater,
      sectorLimitRadiusPx,
      this.#rodPullMovement,
    );
    const rodPullMoveMeters = rodPullMovement.meters;
    const srIn = this.#smootherReconcileIn;
    srIn.axis = "y";
    srIn.appliedMove = rodPullMoveMeters;
    srIn.deltaTime = dtSec;
    srIn.blocked =
      rodPullMovement.hardBlocked ||
      rodPullMovement.directionalBlocked ||
      rodPullMoveMeters + 0.000001 < smoothedRodMoveMeters;
    this.#playerPullMotionSmoother.reconcileAxis(srIn);
    const reelHoldDesiredMoveMeters = Math.min(
      Math.max(0, fishRetrieveFrame.desiredMoveMeters - rodPullMoveMeters),
      holdReelRecoverMoveMeters,
    );
    const reelHoldMovement = this.#applyRodPullMovement(
      floatEntity,
      rodTipPosition,
      reelHoldDesiredMoveMeters,
      pixelsPerMeter,
      bounds,
      checkWater,
      sectorLimitRadiusPx,
      this.#reelHoldMovement,
    );
    const reelHoldMoveMeters = reelHoldMovement.meters;
    const totalAppliedMoveMeters = rodPullMoveMeters + reelHoldMoveMeters;
    const movementBlocked =
      fishRetrieveFrame.desiredMoveMeters > totalAppliedMoveMeters + 0.001 ||
      (
        rodStrokeMovementBlocked &&
        !holdReelRecoverActive
      );
    const hardTensionBlocked =
      !!lineStateBeforePull.isFullyExtended ||
      rodPullMovement.hardBlocked ||
      reelHoldMovement.hardBlocked;
    const amIn = this.#appliedMovementIn;
    amIn.appliedMoveMeters = totalAppliedMoveMeters;
    amIn.movementBlocked = movementBlocked;
    amIn.hardTensionBlocked = hardTensionBlocked;
    const fishRetrieveResult = fishRetrieveFrame.withAppliedMovement(amIn);
    const lineStateAfterPull = lineSystem.updateDistance(
      floatEntity.getPosition(),
      rodTipPosition,
      this.#lineStateAfterPull,
    );

    const frame = this.#rodPullFrame;
    frame.lineStateBeforePull = lineStateBeforePull;
    frame.lineStateAfterPull = lineStateAfterPull;
    frame.initialRecoverableLineMeters = initialRecoverableLineMeters;
    frame.rodPullResult = rodPullResult;
    frame.fishRetrieveResult = fishRetrieveResult;
    frame.prePullStrokeDistanceFrame = prePullStrokeDistanceFrame;
    frame.rodPullMoveMeters = rodPullMoveMeters;
    frame.reelHoldMoveMeters = reelHoldMoveMeters;
    frame.rodPullMovementBlockReason = rodPullMovement.blockedReason;
    frame.reelHoldMovementBlockReason = reelHoldMovement.blockedReason;
    frame.hardTensionBlocked = hardTensionBlocked;
    frame.holdReelRecoverMoveMeters = holdReelRecoverActive ? reelHoldMoveMeters : 0;
    frame.previousReelHoldEngaged = !!holdReelRecover?.engaged;
    frame.previousReelHoldActive = holdReelRecoverActive;
    frame.hardLineLimitBeforeRelease = !!lineStateAfterPull.isFullyExtended;
    return frame;
  }

  recordRodStrokeDistance({
    rodPullSystem,
    previousLineState,
    currentLineState,
  } = {}) {
    const frame = this.#calculateRodStrokeDistanceFrame(
      previousLineState?.distanceMeters,
      currentLineState?.distanceMeters,
      "player_frame",
      this.#postPullStrokeDistanceFrame,
    );
    const rdIn = this.#recordDistanceIn;
    rdIn.gainedMeters = frame.gainedMeters;
    rdIn.lostMeters = frame.lostMeters;
    rdIn.previousDistanceMeters = frame.previousDistanceMeters;
    rdIn.currentDistanceMeters = frame.currentDistanceMeters;
    rdIn.deltaMeters = frame.deltaMeters;
    rdIn.reason = frame.reason;
    rodPullSystem.recordDistanceMovement(rdIn);
    return frame;
  }

  #calculateRodStrokeDistanceFrame(
    previousDistanceMeters,
    currentDistanceMeters,
    reasonPrefix = "line_distance",
    out = null,
  ) {
    const calcIn = this.#strokeCalcIn;
    calcIn.previousDistanceMeters = previousDistanceMeters;
    calcIn.currentDistanceMeters = currentDistanceMeters;
    calcIn.reasonPrefix = reasonPrefix;
    return this.#rodStrokeDistanceTracker.calculate(calcIn, out);
  }

  #calculateHoldReelRecoverMoveMeters(
    dtSec,
    fishRetrieveResult,
    holdReelRecover,
    holdReelRecoverActive,
  ) {
    if (!holdReelRecoverActive) return 0;
    const targetFishSpeed = Math.max(
      0,
      Number(fishRetrieveResult?.targetFishPullSpeedMetersPerSecond) || 0,
    );
    const recoverSpeed = Math.max(
      0,
      Number(holdReelRecover?.recoverSpeedMetersPerSecond) || 0,
    );
    const speed = targetFishSpeed > 0.001
      ? Math.min(targetFishSpeed, recoverSpeed)
      : recoverSpeed;
    return Math.max(0, speed * Math.max(0, Number(dtSec) || 0));
  }

  #isRodStrokeMovementBlocked(rodPullResult, remainingStrokeMeters = null) {
    if (!rodPullResult?.active) return false;
    const reason = rodPullResult.blockedReason;
    if (
      reason === "stroke_capacity_unavailable" ||
      reason === "pump_credit_too_high"
    ) {
      return true;
    }
    if (reason === "max_distance_reached") {
      if (remainingStrokeMeters !== null) {
        return Math.max(0, Number(remainingStrokeMeters) || 0) <= 0.001;
      }
      return true;
    }
    if (remainingStrokeMeters === null) return false;
    return Math.max(0, Number(remainingStrokeMeters) || 0) <= 0.001;
  }

  updateRodControl({
    dtSec,
    input,
    floatEntity,
    rodTipPosition,
    rodControlTargetAnchor,
    actualRodTipPosition,
    lineSystem,
    rodControlSystem,
    forceData,
    dragContext,
    stressSystem,
    bounds,
    checkWater,
    maxTackleLoadKg,
    rodLimitKg,
    lineState,
    fishRetrieveResult,
    playerForceBudget,
    rodControlIntent,
    playerPressureGain,
    playerTensionBuildRate,
    playerPressureFatigue,
  }) {
    if (!rodControlSystem?.update) {
      return {
        rodControlResult: this.#emptyRodControlResult("missing_system"),
        rodControlMoveMeters: 0,
        rodControlMovePx: 0,
        rodControlMovementBlockReason: "missing_system",
        lineStateAfterControl: lineSystem.updateDistance(
          floatEntity.getPosition(),
          rodTipPosition,
        ),
      };
    }

    const config = this.#physicsConfig.getRodControlConfig() || this.#emptyObject;
    const fishPosition = floatEntity.getPosition();
    const currentLineState = lineState || lineSystem.updateDistance(
      fishPosition,
      rodTipPosition,
    );
    const lcIn = this.#lineConstraintIn;
    lcIn.lineState = currentLineState;
    lcIn.dragContext = dragContext;
    lcIn.fishRetrieveResult = fishRetrieveResult;
    lcIn.payoutResult = currentLineState?.lastReleaseResult;
    lcIn.config = config;
    const lineConstraintState = this.#lineConstraint.resolveLineConstraintState(lcIn);
    const lineHasReserve = lineConstraintState.lineHasReserve;
    const hardLineLimit = lineConstraintState.hardLineLimit;
    const currentFrameTensionKg = Number(
      fishRetrieveResult?.totalTensionKg,
    );
    const currentTensionKg = Math.max(
      0,
      Number.isFinite(currentFrameTensionKg)
        ? currentFrameTensionKg
        : Number(stressSystem.getTensionKg()) ||
          Number(forceData?.fishTensionKg) ||
          0,
    );
    const rcIn = this.#rodControlSysIn;
    rcIn.dtSec = dtSec;
    rcIn.inputState = input;
    rcIn.fishPosition = fishPosition;
    rcIn.rodTipPosition = rodTipPosition;
    rcIn.baseRodTipPosition = rodControlTargetAnchor || rodTipPosition;
    rcIn.actualRodTipPosition = actualRodTipPosition;
    rcIn.rodLimitKg = rodLimitKg;
    rcIn.maxTackleLoadKg = maxTackleLoadKg;
    rcIn.currentTensionKg = currentTensionKg;
    rcIn.fishTensionKg = forceData?.fishTensionKg;
    rcIn.fishVelocity = forceData?.targetVelocity;
    rcIn.playerForceBudget = playerForceBudget;
    rcIn.dragLimitKg = dragContext?.effectiveDragLimitKg;
    rcIn.dragLocked = dragContext?.dragLocked !== false;
    rcIn.lineHasReserve = lineHasReserve;
    rcIn.hardLineLimit = hardLineLimit;
    rcIn.lineConstraintState = lineConstraintState;
    rcIn.intentFrame = rodControlIntent;
    rcIn.playerPressureGain = playerPressureGain;
    rcIn.playerTensionBuildRate = playerTensionBuildRate;
    rcIn.playerPressureFatigue = playerPressureFatigue;
    rcIn.config = config;
    const rodControlResult = rodControlSystem.update(rcIn);
    const desiredSignedMoveMeters =
      (Number(rodControlResult.directionX) || 0) *
      Math.max(0, Number(rodControlResult.desiredMoveMeters) || 0);
    let rawSmoothedSignedMoveMeters = 0;
    if (rodControlResult.canApply) {
      rawSmoothedSignedMoveMeters = this.#smoothPlayerPullAxis(
        "x",
        desiredSignedMoveMeters,
        dtSec,
      );
    } else {
      this.#playerPullMotionSmoother.resetAxis("x");
    }
    const pixelsPerMeter = this.#physicsConfig.getPixelsPerMeter() || 50;
    const smoothedSignedMoveMeters = this.#limitRodControlMoveTowardTarget(
      rawSmoothedSignedMoveMeters,
      fishPosition,
      rodControlResult,
      pixelsPerMeter,
    );
    if (
      Math.abs(rawSmoothedSignedMoveMeters) > 0.000001 &&
      Math.abs(smoothedSignedMoveMeters) <= 0.000001
    ) {
      this.#playerPullMotionSmoother.resetAxis("x");
    }
    const allowedMoveMeters = Math.abs(smoothedSignedMoveMeters);
    this.#limitRadiusConstraintIn.lineConstraintState = lineConstraintState;
    const sectorLimitRadiusPx =
      this.#poleSector.resolvePoleFightSectorLimitRadiusPx(this.#limitRadiusConstraintIn);
    const movement = this.#applyRodControlMovement(
      floatEntity,
      rodTipPosition,
      Math.sign(smoothedSignedMoveMeters),
      allowedMoveMeters,
      pixelsPerMeter,
      bounds,
      checkWater,
      lineConstraintState,
      sectorLimitRadiusPx,
      config.lineConstraint?.projectLockedMovementToArc !== false,
      this.#rodControlMovement,
    );
    const controlMovementBlocked =
      movement.hardBlocked ||
      movement.directionalBlocked ||
      movement.meters + 0.000001 < allowedMoveMeters;
    const srIn = this.#smootherReconcileIn;
    srIn.axis = "x";
    srIn.appliedMove = movement.signedMeters;
    srIn.deltaTime = dtSec;
    srIn.blocked = controlMovementBlocked;
    this.#playerPullMotionSmoother.reconcileAxis(srIn);
    const recMoveIn = this.#recordControlMoveIn;
    recMoveIn.movedMeters = movement.meters;
    recMoveIn.movedPx = movement.px;
    rodControlSystem.recordAppliedMovement(recMoveIn);
    const updatedResult = rodControlSystem.getState() || rodControlResult;
    updatedResult.phase = updatedResult.canApply
      ? "applying_force"
      : updatedResult.active
        ? "blocked"
        : "inactive";
    updatedResult.allowedMoveMeters = allowedMoveMeters;
    updatedResult.movementMode = movement.mode;
    updatedResult.lineLengthLocked = lineConstraintState.lineLengthLocked;
    updatedResult.radialConstraintActive = lineConstraintState.radialConstraintActive;
    const lineStateAfterControl = lineSystem.updateDistance(
      floatEntity.getPosition(),
      rodTipPosition,
    );
    const frame = this.#rodControlFrame;
    frame.rodControlResult = updatedResult;
    frame.rodControlMoveMeters = movement.meters;
    frame.rodControlMovePx = movement.px;
    frame.rodControlMovementBlockReason = movement.blockedReason;
    frame.lineConstraintState = lineConstraintState;
    frame.lineStateAfterControl = lineStateAfterControl;
    return frame;
  }

  #emptyRodControlResult(blockedReason = "no_input") {
    return {
      active: false,
      canApply: false,
      directionX: 0,
      inputDirectionX: 0,
      inputRatio: 0,
      requestedForceRatio: 0,
      rawForceKg: 0,
      forceKg: 0,
      loadReserveKg: 0,
      loadReserveRatio: 0,
      tensionCeilingMultiplier: 1,
      tensionCeilingKg: 0,
      forceLimitKg: 0,
      effectiveForceLimitKg: 0,
      currentTensionKg: 0,
      dragLimited: false,
      dragReserveKg: 0,
      canSlipDrag: false,
      deliveredForceRatio: 0,
      playerPressureEfficiency: 1,
      playerPressureFatigueEnabled: false,
      playerTensionKg: 0,
      tensionMultiplier: 0,
      desiredMoveMeters: 0,
      desiredMovePx: 0,
      appliedMoveMeters: 0,
      appliedMovePx: 0,
      actualMovementRatio: 0,
      maxPullSpeedMetersPerSecond: 0,
      visualControlRatio: 0,
      targetRodX: null,
      targetRodY: null,
      targetMode: "input_direction",
      fishOffsetX: 0,
      lineAngleDeg: 0,
      maxEffectiveAngleDeg: 0,
      angleRatio: 0,
      directionFactor: 0,
      aligned: false,
      blockedReason,
      phase: "inactive",
      allowedMoveMeters: 0,
    };
  }

  #calculateAllowedPullMoveMeters(
    requestedMoveMeters,
    remainingStrokeMeters,
    fishPosition,
    rodTipPosition,
  ) {
    const requested = Math.max(0, Number(requestedMoveMeters) || 0);
    const remainingStroke = Math.max(0, Number(remainingStrokeMeters) || 0);
    if (requested <= 0 || remainingStroke <= 0) return 0;

    const dx = (Number(rodTipPosition?.x) || 0) - (Number(fishPosition?.x) || 0);
    const dy = (Number(rodTipPosition?.y) || 0) - (Number(fishPosition?.y) || 0);
    const distance = Math.hypot(dx, dy);
    if (distance <= 0.001) return 0;

    const yRatio = Math.abs(dy) / distance;
    if (yRatio <= 0.000001) return requested;
    return Math.min(requested, remainingStroke / yRatio);
  }

  #smoothPlayerPullAxis(axis, desiredMoveMeters, dtSec) {
    const config =
      this.#physicsConfig.getPlayerPullMotionConfig() ||
      this.#getRuntimePhysicsConfig()?.fight?.playerPullMotion ||
      this.#emptyObject;
    const suIn = this.#smootherUpdateIn;
    suIn.axis = axis;
    suIn.desiredMove = Number(desiredMoveMeters) || 0;
    suIn.deltaTime = dtSec;
    suIn.config = config;
    return this.#playerPullMotionSmoother.updateAxis(suIn).move;
  }

  #limitRodControlMoveTowardTarget(
    signedMoveMeters,
    fishPosition,
    rodControlResult,
    pixelsPerMeter,
  ) {
    const move = Number(signedMoveMeters) || 0;
    if (move === 0) return 0;
    if (rodControlResult?.active !== true) return move;
    const rawTargetX = rodControlResult?.targetRodX;
    if (rawTargetX === null || rawTargetX === undefined) return move;
    const targetX = Number(rawTargetX);
    if (!Number.isFinite(targetX)) return move;
    const fishX = Number(fishPosition?.x);
    if (!Number.isFinite(fishX)) return move;

    const direction = Math.sign(move);
    const distancePx = Math.abs(targetX - fishX);
    const thresholdPx = 0.001;
    if (distancePx <= thresholdPx) return 0;

    const towardTarget = Math.sign(targetX - fishX);
    if (towardTarget !== 0 && direction !== towardTarget) return 0;

    const scale = Math.max(1, Number(pixelsPerMeter) || 50);
    const maxMoveMeters = distancePx / scale;
    return direction * Math.min(Math.abs(move), maxMoveMeters);
  }

  #applyRodPullMovement(
    floatEntity,
    rodTipPosition,
    deltaMeters,
    pixelsPerMeter,
    bounds,
    checkWater,
    limitRadiusPx,
    out,
  ) {
    const meters = Math.max(0, Number(deltaMeters) || 0);
    if (meters <= 0) return this.#writeMovementResult(out, 0, 0, 0, 0, 0, "none", false, false, "none");

    const position = floatEntity.getPosition();
    const dx = rodTipPosition.x - position.x;
    const dy = rodTipPosition.y - position.y;
    const distancePx = Math.hypot(dx, dy);
    if (distancePx <= 0.001) {
      return this.#writeMovementResult(out, 0, 0, 0, 0, 0, "target_reached", false, false, "none");
    }

    const scale = Math.max(1, Number(pixelsPerMeter) || 50);
    const movePx = Math.min(distancePx, meters * scale);
    const rawNext = this.#rawNextPoint;
    rawNext.x = position.x + (dx / distancePx) * movePx;
    rawNext.y = position.y + (dy / distancePx) * movePx;
    const next = this.#clampToBounds(rawNext, bounds, this.#clampedNextPoint);
    let hardBlocked =
      Math.abs(next.x - rawNext.x) > 0.001 ||
      Math.abs(next.y - rawNext.y) > 0.001;
    let blockedReason = hardBlocked ? "bounds_blocked" : "none";

    if (typeof checkWater === "function" && !checkWater(next.x, next.y)) {
      const waterEdgePoint = this.#findLastWaterPoint(position, next, checkWater);
      hardBlocked = true;
      blockedReason = "water_blocked";
      if (!waterEdgePoint) {
        return this.#writeMovementResult(out, 0, 0, 0, 0, 0, blockedReason, hardBlocked, false, "none");
      }
      next.x = waterEdgePoint.x;
      next.y = waterEdgePoint.y;
    }

    const smIn = this.#sectorMoveIn;
    smIn.fromPosition = position;
    smIn.proposedPosition = next;
    smIn.origin = rodTipPosition;
    smIn.limitRadiusPx = limitRadiusPx;
    const sectorFrame = this.#poleSector.applyPoleFightSectorMovement(smIn);
    const directionalBlocked = sectorFrame.clamped === true;
    if (directionalBlocked && blockedReason === "none") {
      blockedReason = "pole_fight_sector";
    }

    const appliedPx = Math.hypot(next.x - position.x, next.y - position.y);
    position.x = next.x;
    position.y = next.y;
    return this.#writeMovementResult(
      out,
      appliedPx / scale,
      0,
      0,
      0,
      0,
      blockedReason,
      hardBlocked,
      directionalBlocked,
      "none",
    );
  }

  #applyRodControlMovement(
    floatEntity,
    rodTipPosition,
    directionX,
    deltaMeters,
    pixelsPerMeter,
    bounds,
    checkWater,
    lineConstraintState,
    limitRadiusPx,
    projectLockedMovementToArc,
    out,
  ) {
    const direction = Math.sign(Number(directionX) || 0);
    const meters = Math.max(0, Number(deltaMeters) || 0);
    if (direction === 0 || meters <= 0) {
      return this.#writeMovementResult(out, 0, 0, 0, 0, 0, "none", false, false, "none");
    }

    const position = floatEntity.getPosition();
    const scale = Math.max(1, Number(pixelsPerMeter) || 50);
    const requestedMovePx = meters * scale;
    const pIn = this.#projectorIn;
    pIn.position = position;
    pIn.rodTipPosition = rodTipPosition;
    pIn.directionX = direction;
    pIn.deltaMeters = meters;
    pIn.pixelsPerMeter = scale;
    pIn.lineConstraintState = lineConstraintState;
    pIn.projectLockedMovementToArc = projectLockedMovementToArc;
    const rawNext = this.#rodControlMovementProjector.resolveNextPoint(pIn);
    const movementStart = this.#movementStartPoint;
    movementStart.x = Number(rawNext.normalizedStartX) || position.x;
    movementStart.y = Number(rawNext.normalizedStartY) || position.y;
    const next = this.#clampToBounds(rawNext, bounds, this.#clampedNextPoint);
    let hardBlocked =
      Math.abs(next.x - rawNext.x) > 0.001 ||
      Math.abs(next.y - rawNext.y) > 0.001;
    let blockedReason = hardBlocked ? "bounds_blocked" : "none";
    let postProjectionClamped = hardBlocked;

    if (typeof checkWater === "function" && !checkWater(next.x, next.y)) {
      const waterEdgePoint = this.#findLastWaterPoint(movementStart, next, checkWater);
      hardBlocked = true;
      postProjectionClamped = true;
      blockedReason = "water_blocked";
      if (!waterEdgePoint) {
        position.x = movementStart.x;
        position.y = movementStart.y;
        return this.#writeMovementResult(
          out,
          0,
          0,
          0,
          0,
          rawNext.constraintCorrectionPx,
          blockedReason,
          hardBlocked,
          false,
          "none",
        );
      }
      next.x = waterEdgePoint.x;
      next.y = waterEdgePoint.y;
    }

    const smIn = this.#sectorMoveIn;
    smIn.fromPosition = movementStart;
    smIn.proposedPosition = next;
    smIn.origin = rodTipPosition;
    smIn.limitRadiusPx = limitRadiusPx;
    const sectorFrame = this.#poleSector.applyPoleFightSectorMovement(smIn);
    const directionalBlocked = sectorFrame.clamped === true;
    if (directionalBlocked) {
      postProjectionClamped = true;
      if (blockedReason === "none") blockedReason = "pole_fight_sector";
    }

    const endpointMovePx = Math.hypot(
      next.x - movementStart.x,
      next.y - movementStart.y,
    );
    const projectedPathPx = Math.min(
      requestedMovePx,
      Math.max(0, Number(rawNext.appliedPathPx) || 0),
    );
    const appliedControlPx = postProjectionClamped
      ? Math.min(projectedPathPx, endpointMovePx)
      : projectedPathPx;
    const movementInvariantViolated =
      appliedControlPx > requestedMovePx + 0.001;

    position.x = next.x;
    position.y = next.y;
    const finalMeters = movementInvariantViolated ? meters : appliedControlPx / scale;
    const finalPx = movementInvariantViolated ? requestedMovePx : appliedControlPx;
    return this.#writeMovementResult(
      out,
      finalMeters,
      finalPx,
      direction * finalMeters,
      requestedMovePx,
      rawNext.constraintCorrectionPx,
      movementInvariantViolated ? "movement_invariant_violation" : blockedReason,
      hardBlocked || movementInvariantViolated,
      directionalBlocked,
      rawNext.mode,
    );
  }

  #createMovementResult() {
    return {
      meters: 0,
      px: 0,
      signedMeters: 0,
      requestedPx: 0,
      constraintCorrectionPx: 0,
      blockedReason: "none",
      hardBlocked: false,
      directionalBlocked: false,
      mode: "none",
    };
  }

  #writeMovementResult(
    out,
    meters,
    px,
    signedMeters,
    requestedPx,
    constraintCorrectionPx,
    blockedReason,
    hardBlocked,
    directionalBlocked,
    mode,
  ) {
    out.meters = Math.max(0, Number(meters) || 0);
    out.px = Math.max(0, Number(px) || 0);
    out.signedMeters = Number(signedMeters) || 0;
    out.requestedPx = Math.max(0, Number(requestedPx) || 0);
    out.constraintCorrectionPx = Math.max(0, Number(constraintCorrectionPx) || 0);
    out.blockedReason = blockedReason || "none";
    out.hardBlocked = !!hardBlocked;
    out.directionalBlocked = !!directionalBlocked;
    out.mode = mode || "none";
    return out;
  }

  #findLastWaterPoint(from, to, checkWater) {
    if (!checkWater(from.x, from.y)) return null;

    let low = 0;
    let high = 1;
    let found = false;
    const dx = to.x - from.x;
    const dy = to.y - from.y;

    for (let i = 0; i < 8; i++) {
      const t = (low + high) * 0.5;
      const x = from.x + dx * t;
      const y = from.y + dy * t;

      if (checkWater(x, y)) {
        low = t;
        found = true;
      } else {
        high = t;
      }
    }

    if (!found || low <= 0.0001) return null;

    this.#waterProbePoint.x = from.x + dx * low;
    this.#waterProbePoint.y = from.y + dy * low;
    return this.#waterProbePoint;
  }

  #clampToBounds(point, bounds, out) {
    if (!bounds) {
      out.x = point.x;
      out.y = point.y;
      return out;
    }
    const minX = Number.isFinite(Number(bounds.left)) ? Number(bounds.left) : -Infinity;
    const maxX = Number.isFinite(Number(bounds.right)) ? Number(bounds.right) : Infinity;
    const minY = Number.isFinite(Number(bounds.top)) ? Number(bounds.top) : -Infinity;
    const maxY = Number.isFinite(Number(bounds.bottom)) ? Number(bounds.bottom) : Infinity;
    out.x = Math.max(minX, Math.min(maxX, point.x));
    out.y = Math.max(minY, Math.min(maxY, point.y));
    return out;
  }

  #getRuntimePhysicsConfig() {
    return this.#config.physics || {};
  }
}
