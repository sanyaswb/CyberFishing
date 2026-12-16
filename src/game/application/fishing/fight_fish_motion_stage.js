import { DragLockPolicy } from "../../domain/fishing/drag_lock_policy.js";
import { FISH_FIGHT_EVENT } from "../../domain/fish/fish_fight_event.js";
import { LandingPolicyResolver } from "../../domain/fishing/landing_policy_resolver.js";
import { LineConstrainedFishMotionResolver } from "../../domain/fishing/line_constrained_fish_motion_resolver.js";
import { LineRadialMovementSplitter } from "../../domain/fishing/line_radial_movement_splitter.js";
import { RodStrokeTracker } from "../../domain/fishing/rod_stroke_tracker.js";
import { Vector2 } from "../../../engine/math/vector2.js";
import { hasLineReserve, isLineTaut } from "../../domain/fishing/line_state_queries.js";

// Fight pipeline stage update_fish_motion: the fish's line-constrained motion for one step, with the catch zone
// and shore landing, reel-recovery slowdown and the pole fight sector angle limit. Owns the motion scratch
// objects (reused every step) and the catch-zone flag of one fight session.
export class FightFishMotionStage {
  #velocityScratch = new Vector2(0, 0);
  #radialTargetVelocity = new Vector2(0, 0);
  #rodStrokeTracker = new RodStrokeTracker();
  #landingPolicyResolver = new LandingPolicyResolver();
  #lineConstrainedFishMotionResolver =
    new LineConstrainedFishMotionResolver();
  #lineConstrainedFishMotionPreviewResolver =
    new LineConstrainedFishMotionResolver();
  #lineRadialMovementSplitter = new LineRadialMovementSplitter();
  #modelFishVelocityScratch = { x: 0, y: 0 };
  #previewLineConstraintStateScratch = {};
  #fishWasInCatchZone = false;
  #config;
  #physicsConfig;
  #recoveryFishSlowdownPolicy;
  #lineConstraint;
  #poleSector;
  // Spec 192: producer-owned stage records and scratch inputs, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #lineStateBeforeFishMotion = {};
  #preMotionLineConstraintState = {};
  #postMotionLineConstraintState = {};
  #landingPolicyIn = { rod: null, reel: null };
  #landingDistanceIn = { rod: null, reel: null, config: null, lineDistanceMeters: 0 };
  #catchZoneEvent = {
    type: FISH_FIGHT_EVENT.CATCH_ZONE_ENTERED,
    lineDistanceMeters: 0,
    shoreLandingDistanceMeters: 0,
    landingDistanceMeters: 0,
  };
  #lastDashIn = {
    dtMs: 0,
    lineDistanceMeters: 0,
    shoreLandingDistanceMeters: 0,
    horizontalDistanceMeters: 0,
    landingDistanceMeters: 0,
  };
  #fishForceIn = {};
  #dragLockIn = { dragSupported: false, dragRatio: 0, dragLimitKg: 0, weakestTackleLimitKg: 0 };
  #dragContext = { clampedDrag: 0, dragLocked: false, dragOpen: false, hasReel: false, dragSupported: false };
  #lineConstraintIn = { lineState: null, dragContext: null, fishRetrieveResult: null };
  #activeProjIn = { position: null, rodTipPosition: null, rawVelocity: null, lineConstraintState: null, dtSec: 0 };
  #previewProjIn = { position: null, rodTipPosition: null, rawVelocity: null, lineConstraintState: null, dtSec: 0 };
  #radialMoveIn = {
    position: null,
    rodTipPosition: null,
    freeVelocity: null,
    constrainedVelocity: null,
    releasedMeters: 0,
    pixelsPerMeter: 50,
    dtSec: 0,
  };
  #applyMoveIn = {
    boundsRect: null,
    dt: 0,
    environment: null,
    checkWater: null,
    input: null,
    pullDirection: null,
    targetVelocity: null,
  };
  #fallbackMovementFrame = {
    actualSpeedPxPerSec: 0,
    targetSpeedPxPerSec: 0,
    dampingApplied: true,
    fallbackDampedUpdate: true,
  };
  #fromPosScratch = { x: 0, y: 0 };
  #limitRadiusIn = { lineState: null };
  #sectorAngleIn = {
    fromPosition: null,
    proposedPosition: null,
    velocity: null,
    origin: null,
    limitRadiusPx: 0,
    adjustVelocity: true,
  };
  #rodStrokeSignIn = { fishY: 0, rodTipY: 0 };
  #rodStrokeCalcIn = { previousFishY: 0, currentFishY: 0, pixelsPerMeter: 50, towardPlayerYSign: 1 };
  #yMovementFrame = {};
  #motionResult = {
    forceData: null,
    velocity: null,
    movementFrame: null,
    lineStateBeforeFishMotion: null,
    lineConstraintStateBeforeFishMotion: null,
  };

  constructor({ config, physicsConfig, recoveryFishSlowdownPolicy, lineConstraint, poleSector }) {
    this.#config = config;
    this.#physicsConfig = physicsConfig;
    this.#recoveryFishSlowdownPolicy = recoveryFishSlowdownPolicy;
    this.#lineConstraint = lineConstraint;
    this.#poleSector = poleSector;
    this.#sectorAngleIn.fromPosition = this.#fromPosScratch;
  }

  reset() {
    this.#fishWasInCatchZone = false;
  }

  updateFishMotion({
    dtMs,
    dtSec,
    floatEntity,
    bounds,
    input,
    env,
    checkWater,
    rodTipPosition,
    rod,
    reel,
    fishForceSystem,
    lineSystem,
    dragSystem,
    rodPullSystem,
    fishCondition,
    playerMaxLoadKg,
    lineRecoveryFishSlowdown,
  }) {
    const fishPosition = floatEntity.getPosition();
    const previousFishX = Number(fishPosition.x) || 0;
    const previousFishY = Number(fishPosition.y) || 0;
    const fishVelocity = floatEntity.getVelocity() || this.#velocityScratch.set(0, 0);
    const lineState = lineSystem.updateDistance(
      fishPosition,
      rodTipPosition,
      this.#lineStateBeforeFishMotion,
    );
    const previousRodPullState = rodPullSystem.getState() || this.#emptyObject;
    const activeRodHoldKg = input?.isPulling
      ? Number(
          previousRodPullState.effectiveForceKg ??
            previousRodPullState.forceKg,
        ) || 0
      : 0;
    const lpIn = this.#landingPolicyIn;
    lpIn.rod = rod;
    lpIn.reel = reel;
    const landingPolicy = this.#landingPolicyResolver.resolve(lpIn);
    const ldIn = this.#landingDistanceIn;
    ldIn.rod = rod;
    ldIn.reel = reel;
    ldIn.config = this.#config;
    ldIn.lineDistanceMeters = lineState.distanceMeters;
    const landingDistanceMeters = landingPolicy.getLandingDistanceMeters(ldIn);
    const shoreLandingDistanceMeters = this.#calculateShoreLandingDistanceMeters(
      fishPosition,
      bounds,
    );
    const inCatchZone =
      landingDistanceMeters > 0 &&
      shoreLandingDistanceMeters <= landingDistanceMeters + 0.001;
    if (inCatchZone && !this.#fishWasInCatchZone) {
      const ev = this.#catchZoneEvent;
      ev.lineDistanceMeters = lineState.distanceMeters;
      ev.shoreLandingDistanceMeters = shoreLandingDistanceMeters;
      ev.landingDistanceMeters = landingDistanceMeters;
      fishForceSystem.handleFightEvent(ev);
    }
    this.#fishWasInCatchZone = inCatchZone;
    const dashIn = this.#lastDashIn;
    dashIn.dtMs = dtMs;
    dashIn.lineDistanceMeters = lineState.distanceMeters;
    dashIn.shoreLandingDistanceMeters = shoreLandingDistanceMeters;
    dashIn.horizontalDistanceMeters = shoreLandingDistanceMeters;
    dashIn.landingDistanceMeters = landingDistanceMeters;
    fishForceSystem.evaluateLastDashTrigger(dashIn);

    const fishSpeedMultiplier =
      this.#recoveryFishSlowdownPolicy.getMotionMultiplier(lineRecoveryFishSlowdown) ?? 1;
    const ffIn = this.#fishForceIn;
    ffIn.dtMs = dtMs;
    ffIn.fishPosition = fishPosition;
    ffIn.fishVelocity = fishVelocity;
    ffIn.rodTipPosition = rodTipPosition;
    ffIn.fishCondition = fishCondition;
    ffIn.dragRatio = dragSystem.value;
    ffIn.input = input;
    ffIn.rod = rod;
    ffIn.reel = reel;
    ffIn.playerMaxLoadKg = playerMaxLoadKg;
    ffIn.activeRodHoldKg = activeRodHoldKg;
    ffIn.lineHasReserve = hasLineReserve(lineState);
    ffIn.lineTaut = isLineTaut(lineState);
    ffIn.env = env;
    ffIn.fishSpeedMultiplier = fishSpeedMultiplier;
    const forceData = fishForceSystem.calculate(ffIn);
    forceData.landingDistanceMeters = landingDistanceMeters;
    forceData.shoreLandingDistanceMeters = shoreLandingDistanceMeters;
    forceData.lineRecoveryFishSlowdownActive =
      !!lineRecoveryFishSlowdown?.active;
    forceData.lineRecoveryFishSlowdownMultiplier = fishSpeedMultiplier;
    forceData.lineRecoveryFishSlowdownSource =
      lineRecoveryFishSlowdown?.source || "none";
    const fishMotionDragContext = this.#resolveFishMotionDragContext(
      reel,
      dragSystem,
      forceData.player?.effectiveDragLimitKg,
      playerMaxLoadKg,
    );
    const lcIn = this.#lineConstraintIn;
    lcIn.lineState = lineState;
    lcIn.dragContext = fishMotionDragContext;
    lcIn.fishRetrieveResult = forceData;
    const fishMotionLineConstraintState = this.#lineConstraint.resolveLineConstraintState(
      lcIn,
      this.#preMotionLineConstraintState,
    );
    const modelFishVelocity = this.#modelFishVelocityScratch;
    modelFishVelocity.x = forceData.modelFishEscapeVelocityX;
    modelFishVelocity.y = forceData.modelFishEscapeVelocityY;
    const previewLineConstraintState =
      this.#previewLineConstraintStateScratch;
    Object.assign(previewLineConstraintState, fishMotionLineConstraintState);
    previewLineConstraintState.radialConstraintActive =
      !!fishMotionLineConstraintState.lineLengthLocked;
    const apIn = this.#activeProjIn;
    apIn.position = fishPosition;
    apIn.rodTipPosition = rodTipPosition;
    apIn.rawVelocity = modelFishVelocity;
    apIn.lineConstraintState = fishMotionLineConstraintState;
    apIn.dtSec = dtSec;
    const activeProjectionFrame = this.#lineConstrainedFishMotionResolver.resolve(apIn);
    let constrainedProjectionFrame;
    if (fishMotionLineConstraintState.radialConstraintActive) {
      constrainedProjectionFrame = activeProjectionFrame;
    } else {
      const ppIn = this.#previewProjIn;
      ppIn.position = fishPosition;
      ppIn.rodTipPosition = rodTipPosition;
      ppIn.rawVelocity = modelFishVelocity;
      ppIn.lineConstraintState = previewLineConstraintState;
      ppIn.dtSec = dtSec;
      constrainedProjectionFrame = this.#lineConstrainedFishMotionPreviewResolver.resolve(ppIn);
    }
    const pixelsPerMeter = this.#physicsConfig.getPixelsPerMeter() || 50;
    const rmIn = this.#radialMoveIn;
    rmIn.position = fishPosition;
    rmIn.rodTipPosition = rodTipPosition;
    rmIn.freeVelocity = modelFishVelocity;
    rmIn.constrainedVelocity = constrainedProjectionFrame;
    rmIn.releasedMeters = lineState.releasedMeters;
    rmIn.pixelsPerMeter = pixelsPerMeter;
    rmIn.dtSec = dtSec;
    const radialMovementFrame = this.#lineRadialMovementSplitter.resolveVelocity(rmIn);
    const projectionFrame =
      radialMovementFrame.crossedReleasedRadius ||
      fishMotionLineConstraintState.radialConstraintActive
        ? constrainedProjectionFrame
        : activeProjectionFrame;
    const frameTargetVelocity = this.#radialTargetVelocity.set(
      radialMovementFrame.velocityX,
      radialMovementFrame.velocityY,
    );

    let movementFrame = null;
    if (typeof floatEntity.applyHookedFightMovement === "function") {
      const amIn = this.#applyMoveIn;
      amIn.boundsRect = bounds;
      amIn.dt = dtMs;
      amIn.environment = env;
      amIn.checkWater = checkWater;
      amIn.input = input;
      amIn.pullDirection = forceData.player.pullDir;
      amIn.targetVelocity = frameTargetVelocity;
      movementFrame = floatEntity.applyHookedFightMovement(amIn);
    } else {
      const fallbackVelocity = floatEntity.getVelocity() || fishVelocity;
      fallbackVelocity.x = frameTargetVelocity.x;
      fallbackVelocity.y = frameTargetVelocity.y;
      floatEntity.update(
        bounds,
        dtMs,
        env,
        checkWater,
        input,
        0,
        forceData.player.pullDir,
      );
      movementFrame = this.#fallbackMovementFrame;
      movementFrame.actualSpeedPxPerSec = Math.hypot(fallbackVelocity.x, fallbackVelocity.y);
      movementFrame.targetSpeedPxPerSec = Math.hypot(
        frameTargetVelocity.x,
        frameTargetVelocity.y,
      );
    }

    const constrainedFishPosition = floatEntity.getPosition();
    this.#fromPosScratch.x = previousFishX;
    this.#fromPosScratch.y = previousFishY;
    this.#limitRadiusIn.lineState = lineState;
    const saIn = this.#sectorAngleIn;
    saIn.proposedPosition = constrainedFishPosition;
    saIn.velocity = floatEntity.getVelocity() || fishVelocity;
    saIn.origin = rodTipPosition;
    saIn.limitRadiusPx = this.#poleSector.resolvePoleFightSectorLimitRadiusPx(this.#limitRadiusIn);
    const sectorMovementFrame = this.#poleSector.applyPoleFightSectorAngleMovement(saIn);
    let prePlayerLineConstraint = null;
    const lineStateAfterFishMovement = lineSystem.updateDistance(
      constrainedFishPosition,
      rodTipPosition,
    );
    lcIn.lineState = lineStateAfterFishMovement;
    lcIn.dragContext = fishMotionDragContext;
    lcIn.fishRetrieveResult = forceData;
    const postFishMotionLineConstraintState = this.#lineConstraint.resolveLineConstraintState(
      lcIn,
      this.#postMotionLineConstraintState,
    );
    if (postFishMotionLineConstraintState.radialConstraintActive) {
      prePlayerLineConstraint = lineSystem.constrainPosition(
        constrainedFishPosition,
        floatEntity.getVelocity() || fishVelocity,
        rodTipPosition,
      );
    }
    const constrainedMovedX = constrainedFishPosition.x - previousFishX;
    const constrainedMovedY = constrainedFishPosition.y - previousFishY;
    movementFrame.movedX = constrainedMovedX;
    movementFrame.movedY = constrainedMovedY;
    movementFrame.actualSpeedPxPerSec = dtSec > 0
      ? Math.hypot(constrainedMovedX, constrainedMovedY) / dtSec
      : 0;
    movementFrame.poleFightSectorClamped =
      sectorMovementFrame.clamped === true;
    movementFrame.poleFightSectorActive =
      sectorMovementFrame.active === true;
    movementFrame.poleFightSectorSide =
      sectorMovementFrame.side || "none";
    movementFrame.poleFightSectorAngleDeg =
      sectorMovementFrame.proposedAngleDeg ??
      sectorMovementFrame.angleDeg ??
      0;
    movementFrame.poleFightSectorBoundaryType =
      sectorMovementFrame.boundaryType || "none";
    movementFrame.poleFightSectorAllowedMoveRatio =
      sectorMovementFrame.allowedMoveRatio ?? 1;
    movementFrame.poleFightSectorEnforceRadius =
      sectorMovementFrame.enforceRadius !== false;
    movementFrame.prePlayerLineConstraintApplied =
      prePlayerLineConstraint?.constrained === true ||
      prePlayerLineConstraint?.hardLimit === true;
    movementFrame.fishMoveRawVelocityX = modelFishVelocity.x;
    movementFrame.fishMoveRawVelocityY = modelFishVelocity.y;
    movementFrame.fishMoveAllowedVelocityX = frameTargetVelocity.x;
    movementFrame.fishMoveAllowedVelocityY = frameTargetVelocity.y;
    movementFrame.fishMoveRadialX = projectionFrame.radialX ?? 0;
    movementFrame.fishMoveRadialY = projectionFrame.radialY ?? 0;
    movementFrame.fishMoveRadialSpeedPxPerSec =
      projectionFrame.radialSpeedPxPerSec ?? 0;
    movementFrame.fishMoveBlockedRadialSpeedPxPerSec =
      projectionFrame.blockedRadialSpeedPxPerSec ?? 0;
    movementFrame.fishMoveAllowedTangentSpeedPxPerSec =
      projectionFrame.allowedTangentSpeedPxPerSec ?? 0;
    movementFrame.fishMoveConstraintActive =
      !!fishMotionLineConstraintState.radialConstraintActive ||
      !!radialMovementFrame.crossedReleasedRadius;
    movementFrame.fishMoveConstraintReason =
      fishMotionLineConstraintState.reason || "none";
    movementFrame.fishMoveProjectionReason =
      radialMovementFrame.crossedReleasedRadius &&
      projectionFrame.projectionReason === "free"
        ? "released_radius_crossed"
        : projectionFrame.projectionReason || projectionFrame.reason || "free";
    movementFrame.fishActualBlockedReason =
      this.#resolveFishActualBlockedReason(
        frameTargetVelocity.x,
        frameTargetVelocity.y,
        movementFrame.actualSpeedPxPerSec,
        sectorMovementFrame,
        prePlayerLineConstraint,
      );
    movementFrame.lineConstraintReason =
      fishMotionLineConstraintState.reason || "none";
    movementFrame.radialConstraintActive =
      !!fishMotionLineConstraintState.radialConstraintActive;
    movementFrame.lineLengthLocked =
      !!fishMotionLineConstraintState.lineLengthLocked;
    movementFrame.dragCanPayout =
      !!fishMotionLineConstraintState.dragCanPayout;
    movementFrame.dragPayoutBlocked =
      !!fishMotionLineConstraintState.dragPayoutBlocked;

    movementFrame.freeReleasedLineMeters =
      Number(lineState.freeReleasedLineMeters) ||
      Math.max(
        0,
        (Number(lineState.releasedMeters) || 0) -
        (Number(lineState.distanceMeters) || 0),
      );
    movementFrame.freeRadialTimeSec =
      radialMovementFrame.freeTimeSec;
    movementFrame.constrainedRadialTimeSec =
      radialMovementFrame.constrainedTimeSec;
    movementFrame.crossedReleasedRadius =
      radialMovementFrame.crossedReleasedRadius;
    forceData.fightMovementFrame = movementFrame;
    const currentFishY = Number(floatEntity.getPosition()?.y) || previousFishY;
    const signIn = this.#rodStrokeSignIn;
    signIn.fishY = previousFishY;
    signIn.rodTipY = rodTipPosition?.y;
    const towardPlayerYSign = this.#rodStrokeTracker.resolveTowardPlayerYSign(signIn);
    const calcIn = this.#rodStrokeCalcIn;
    calcIn.previousFishY = previousFishY;
    calcIn.currentFishY = currentFishY;
    calcIn.pixelsPerMeter = pixelsPerMeter;
    calcIn.towardPlayerYSign = towardPlayerYSign;
    const yFrame = this.#yMovementFrame;
    Object.assign(yFrame, this.#rodStrokeTracker.calculate(calcIn));
    yFrame.previousFishY = previousFishY;
    yFrame.currentFishY = currentFishY;
    yFrame.towardPlayerYSign = towardPlayerYSign;
    forceData.fightYMovementFrame = yFrame;

    const velocity = floatEntity.getVelocity() || fishVelocity;
    const result = this.#motionResult;
    result.forceData = forceData;
    result.velocity = velocity;
    result.movementFrame = movementFrame;
    result.lineStateBeforeFishMotion = lineState;
    result.lineConstraintStateBeforeFishMotion = fishMotionLineConstraintState;
    return result;
  }

  #calculateShoreLandingDistanceMeters(fishPosition, bounds) {
    const pixelsPerMeter =
      this.#physicsConfig.getPixelsPerMeter() ||
      50;
    const shoreY = Number(bounds?.bottom) || 0;
    const fishY = Number(fishPosition?.y) || 0;
    const distancePx = Math.max(0, shoreY - fishY);
    return distancePx / Math.max(1, pixelsPerMeter);
  }

  #resolveFishMotionDragContext(reel, dragSystem, dragLimitKg, weakestTackleLimitKg) {
    const hasReel = !!reel.hasReel();
    const dragSupported = hasReel && reel.hasDrag() !== false;
    const clampedDrag = Math.max(
      0,
      Math.min(1, Number(dragSystem?.value) || 0),
    );
    const lockIn = this.#dragLockIn;
    lockIn.dragSupported = dragSupported;
    lockIn.dragRatio = clampedDrag;
    lockIn.dragLimitKg = dragLimitKg;
    lockIn.weakestTackleLimitKg = weakestTackleLimitKg;
    const dragLocked = DragLockPolicy.isLocked(lockIn);
    const ctx = this.#dragContext;
    ctx.clampedDrag = clampedDrag;
    ctx.dragLocked = dragLocked;
    ctx.dragOpen =
      dragSupported &&
      !dragLocked &&
      clampedDrag <= 0.000001;
    ctx.hasReel = hasReel;
    ctx.dragSupported = dragSupported;
    return ctx;
  }

  #resolveFishActualBlockedReason(
    allowedVelocityX,
    allowedVelocityY,
    actualSpeedPxPerSec,
    sectorMovementFrame,
    lineConstraintResult,
  ) {
    const allowedSpeed = Math.hypot(
      Number(allowedVelocityX) || 0,
      Number(allowedVelocityY) || 0,
    );
    if (allowedSpeed <= 0.001 || Number(actualSpeedPxPerSec) > 0.001) {
      return "none";
    }
    if (sectorMovementFrame?.clamped === true) {
      const boundaryType = sectorMovementFrame.boundaryType || "unknown";
      const radiusDuplicate =
        boundaryType.includes("radius") &&
        sectorMovementFrame.enforceRadius !== false;
      return radiusDuplicate
        ? "sector_radius_duplicate"
        : `sector_${boundaryType}`;
    }
    if (
      lineConstraintResult?.constrained === true ||
      lineConstraintResult?.hardLimit === true
    ) {
      return "line_radius";
    }
    return "unknown_post_constraint";
  }
}
