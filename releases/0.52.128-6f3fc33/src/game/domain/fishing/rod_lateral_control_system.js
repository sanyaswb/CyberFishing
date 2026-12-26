import { RodControlAngleResolver } from "./rod_control_angle_resolver.js";
import { RodControlTensionModeResolver } from "./rod_control_tension_mode_resolver.js";
import { clampUnitFinite } from "../../../engine/math/number_normalization.js";

export class RodLateralControlSystem {
  #result = this.#createResult();
  #tensionModeResolver;
  #angleResolver;
  #centerStartDirectionX = 0;
  #controlStartedCentered = false;
  #wasControlActive = false;
  #controlBuildRatio = 0;
  // Spec 192: producer-owned step records and scratch inputs, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #targetFrame = {
    enabled: false,
    directionX: 0,
    directionFactor: 0,
    angleRatio: 0,
    lineAngleDeg: 0,
    maxEffectiveAngleDeg: 0,
    targetRodX: null,
    targetRodY: null,
    targetMode: "input_direction",
    fishOffsetX: 0,
    aligned: false,
    centered: false,
    centerStartActive: false,
    controlStartedCentered: false,
    maxBeforeAlignmentMeters: 0,
  };
  #intentFrame = {
    active: false,
    inputDirectionX: 0,
    inputRatio: 0,
    hasFish: false,
    targetFrame: null,
    canRequestForce: false,
    blockedReason: "no_input",
  };
  #intentInput = {
    inputState: null,
    fishPosition: null,
    rodTipPosition: null,
    baseRodTipPosition: null,
    actualRodTipPosition: null,
    config: null,
  };
  #angleResolverIn = {
    absOffsetX: 0,
    targetRodY: 0,
    fishY: 0,
    aligned: false,
    centerStartActive: false,
    config: null,
  };
  #controlAxisScratch = { x: 0, y: 0 };
  #tensionModeIn = { fishVelocity: null, controlAxis: null, config: null };
  #legacyTensionModeFrame = {
    mode: "side",
    alignment: 0,
    projectionSpeedPxPerSec: 0,
    fishSpeedPxPerSec: 0,
    controlAxisX: 0,
    controlAxisY: 0,
  };
  #forceFrame = {
    currentTensionKg: 0,
    tensionCeilingMultiplier: 1,
    tensionCeilingKg: 0,
    playerForceBudgetEnabled: false,
    playerForceControlBudgetKg: 0,
    playerForceControlShare: 0,
    loadReserveKg: 0,
    loadReserveRatio: 0,
    forceLimitKg: 0,
    effectiveForceLimitKg: 0,
    dragLimited: false,
    dragReserveKg: 0,
    canSlipDrag: false,
    rawForceKg: 0,
    forceKg: 0,
    playerPressureEfficiency: 1,
    playerPressureFatigueEnabled: false,
  };
  #moveFrame = {
    desiredMoveMeters: 0,
    desiredMovePx: 0,
    maxPullSpeedMetersPerSecond: 0,
  };

  constructor({
    tensionModeResolver = null,
    angleResolver = null,
  } = {}) {
    this.#tensionModeResolver =
      tensionModeResolver || new RodControlTensionModeResolver();
    this.#angleResolver =
      angleResolver || new RodControlAngleResolver();
    this.#intentFrame.targetFrame = this.#targetFrame;
    this.#tensionModeIn.controlAxis = this.#controlAxisScratch;
  }

  update({
    dtSec,
    inputState,
    fishPosition,
    rodTipPosition,
    baseRodTipPosition,
    actualRodTipPosition,
    rodLimitKg,
    maxTackleLoadKg,
    currentTensionKg,
    fishTensionKg,
    fishVelocity,
    fishVelocityX,
    playerForceBudget,
    dragLimitKg,
    dragLocked = true,
    lineHasReserve = false,
    hardLineLimit = false,
    lineConstraintState = null,
    intentFrame = null,
    playerPressureGain = null,
    playerTensionBuildRate = null,
    playerPressureFatigue = null,
    config,
  } = {}) {
    const cfg = config || this.#emptyObject;
    if (cfg.enabled === false) {
      this.#resetControlSession();
      this.#resetResult("disabled");
      return this.#result;
    }

    let intent = intentFrame;
    if (!intent) {
      const iIn = this.#intentInput;
      iIn.inputState = inputState;
      iIn.fishPosition = fishPosition;
      iIn.rodTipPosition = rodTipPosition;
      iIn.baseRodTipPosition = baseRodTipPosition;
      iIn.actualRodTipPosition = actualRodTipPosition;
      iIn.config = cfg;
      intent = this.resolveIntent(iIn);
    }
    const active = intent.active;
    const inputDirectionX = intent.inputDirectionX;
    const inputRatio = intent.inputRatio;
    const hasFish = intent.hasFish;
    const targetFrame = intent.targetFrame;
    const baseRequestedForceRatio = clampUnitFinite(
      inputRatio * targetFrame.angleRatio * targetFrame.directionFactor,
    );
    const tensionBuildRateMultiplier = this.#tensionBuildRateMultiplier(
      playerTensionBuildRate,
      playerPressureGain,
      "rodControl",
    );
    const baseBuildPerSecond = this.#resolveControlBuildPerSecond(cfg, playerTensionBuildRate);
    const effectiveBuildPerSecond =
      baseBuildPerSecond * tensionBuildRateMultiplier;
    const controlBuildRatio = this.#updateControlBuildRatio(
      active,
      baseRequestedForceRatio,
      effectiveBuildPerSecond,
      dtSec,
    );
    const legacyPressureGainMultiplier = this.#pressureGainMultiplier(
      playerPressureGain,
      "rodControl",
    );
    const requestedForceRatio = playerTensionBuildRate?.enabled === true
      ? Math.min(baseRequestedForceRatio, controlBuildRatio)
      : clampUnitFinite(baseRequestedForceRatio * legacyPressureGainMultiplier);
    const tensionModeFrame = this.#resolveTensionModeFrame(
      fishVelocity,
      fishVelocityX,
      targetFrame.directionX,
      cfg,
    );
    const tensionMultiplier = this.#resolveTensionMultiplier(
      tensionModeFrame.mode,
      cfg,
    );
    const forceFrame = this.#resolveForceFrame(
      requestedForceRatio,
      rodLimitKg,
      maxTackleLoadKg,
      currentTensionKg,
      fishTensionKg,
      playerForceBudget,
      tensionMultiplier,
      dragLimitKg,
      dragLocked,
      lineHasReserve,
      hardLineLimit,
      lineConstraintState,
      playerPressureFatigue,
      cfg,
    );
    const deliveredForceRatio = clampUnitFinite(
      requestedForceRatio *
        forceFrame.loadReserveRatio *
        forceFrame.playerPressureEfficiency,
    );
    const forceKg = forceFrame.forceKg;
    const moveFrame = this.#resolveMoveFrame(
      dtSec,
      forceKg,
      targetFrame.maxBeforeAlignmentMeters,
      cfg,
    );
    const canApply =
      active &&
      hasFish &&
      targetFrame.directionX !== 0 &&
      inputRatio > 0 &&
      targetFrame.directionFactor > 0 &&
      targetFrame.angleRatio > 0 &&
      (!targetFrame.aligned || targetFrame.centerStartActive) &&
      forceFrame.effectiveForceLimitKg > 0 &&
      forceKg > 0 &&
      moveFrame.desiredMoveMeters > 0;

    const r = this.#result;
    r.active = active;
    r.canApply = canApply;
    r.directionX = targetFrame.directionX;
    r.inputDirectionX = inputDirectionX;
    r.inputRatio = inputRatio;
    r.requestedForceRatio = requestedForceRatio;
    r.baseRequestedForceRatio = baseRequestedForceRatio;
    r.loadReserveKg = forceFrame.loadReserveKg;
    r.loadReserveRatio = forceFrame.loadReserveRatio;
    r.tensionCeilingMultiplier = forceFrame.tensionCeilingMultiplier;
    r.tensionCeilingKg = forceFrame.tensionCeilingKg;
    r.playerForceBudgetEnabled = forceFrame.playerForceBudgetEnabled;
    r.playerForceControlBudgetKg = forceFrame.playerForceControlBudgetKg;
    r.playerForceControlShare = forceFrame.playerForceControlShare;
    r.forceLimitKg = forceFrame.forceLimitKg;
    r.effectiveForceLimitKg = forceFrame.effectiveForceLimitKg;
    r.currentTensionKg = forceFrame.currentTensionKg;
    r.dragLimited = forceFrame.dragLimited;
    r.dragReserveKg = forceFrame.dragReserveKg;
    r.canSlipDrag = forceFrame.canSlipDrag;
    r.lineLengthLocked = !!lineConstraintState?.lineLengthLocked;
    r.radialConstraintActive = !!lineConstraintState?.radialConstraintActive;
    r.movementMode = "none";
    r.deliveredForceRatio = canApply ? deliveredForceRatio : 0;
    r.rawForceKg = forceFrame.rawForceKg;
    r.forceKg = canApply ? forceKg : 0;
    r.playerTensionKg = canApply ? forceKg * tensionMultiplier : 0;
    r.playerPressureEfficiency = forceFrame.playerPressureEfficiency;
    r.playerPressureFatigueEnabled = forceFrame.playerPressureFatigueEnabled;
    r.playerPressureGainMultiplier = legacyPressureGainMultiplier;
    r.playerPressureGainMode = playerPressureGain?.mode || "none";
    r.tensionBuildRateMultiplier = tensionBuildRateMultiplier;
    r.tensionBuildMode = playerTensionBuildRate?.mode || "none";
    r.controlBuildRatio = controlBuildRatio;
    r.controlBaseBuildPerSecond = baseBuildPerSecond;
    r.controlEffectiveBuildPerSecond = effectiveBuildPerSecond;
    r.tensionMultiplier = tensionMultiplier;
    r.tensionMode = tensionModeFrame.mode;
    r.fishControlAxisAlignment = tensionModeFrame.alignment;
    r.fishControlAxisVelocityPxPerSecond = tensionModeFrame.projectionSpeedPxPerSec;
    r.fishAutonomousSpeedPxPerSecond = tensionModeFrame.fishSpeedPxPerSec;
    r.controlAxisX = tensionModeFrame.controlAxisX;
    r.controlAxisY = tensionModeFrame.controlAxisY;
    r.desiredMoveMeters = canApply ? moveFrame.desiredMoveMeters : 0;
    r.desiredMovePx = canApply ? moveFrame.desiredMovePx : 0;
    r.appliedMoveMeters = 0;
    r.appliedMovePx = 0;
    r.actualMovementRatio = 0;
    r.maxPullSpeedMetersPerSecond = moveFrame.maxPullSpeedMetersPerSecond;
    r.visualControlRatio = canApply ? deliveredForceRatio : 0;
    r.targetRodX = active ? targetFrame.targetRodX : null;
    r.targetRodY = active ? targetFrame.targetRodY : null;
    r.targetMode = targetFrame.targetMode;
    r.fishOffsetX = targetFrame.fishOffsetX;
    r.lineAngleDeg = targetFrame.lineAngleDeg;
    r.maxEffectiveAngleDeg = targetFrame.maxEffectiveAngleDeg;
    r.angleRatio = targetFrame.angleRatio;
    r.directionFactor = targetFrame.directionFactor;
    r.aligned = targetFrame.aligned;
    r.centered = targetFrame.centered;
    r.centerStartActive = targetFrame.centerStartActive;
    r.controlStartedCentered = targetFrame.controlStartedCentered;
    r.maxBeforeAlignmentMeters = targetFrame.maxBeforeAlignmentMeters;
    r.blockedReason = intent.canRequestForce
      ? this.#forceBlockedReason(
          forceFrame.loadReserveKg,
          forceFrame.effectiveForceLimitKg,
          forceFrame.dragLimited,
          forceKg,
        )
      : intent.blockedReason;
    return r;
  }

  resolveIntent({
    inputState,
    fishPosition,
    rodTipPosition,
    baseRodTipPosition,
    actualRodTipPosition,
    config,
  } = {}) {
    const cfg = config || this.#emptyObject;
    const active = cfg.enabled !== false && !!inputState?.rodControlActive;
    if (!active) this.#resetControlSession();
    const controlSessionStarted = active && !this.#wasControlActive;
    const inputDirectionX = active
      ? Math.sign(this.#number(inputState?.rodControlDirectionX))
      : 0;
    const inputRatio = active
      ? clampUnitFinite(inputState?.rodControlInputRatio)
      : 0;
    const hasFish = this.#hasPoint(fishPosition);
    const targetFrame = this.#resolveTargetFrame(
      inputDirectionX,
      fishPosition,
      rodTipPosition,
      baseRodTipPosition,
      actualRodTipPosition,
      controlSessionStarted,
      cfg,
    );
    if (active) this.#wasControlActive = true;
    const blockedReason = this.#intentBlockedReason(
      active,
      hasFish,
      inputDirectionX,
      inputRatio,
      targetFrame,
    );
    const out = this.#intentFrame;
    out.active = active;
    out.inputDirectionX = inputDirectionX;
    out.inputRatio = inputRatio;
    out.hasFish = hasFish;
    out.targetFrame = targetFrame;
    out.canRequestForce = blockedReason === "none";
    out.blockedReason = blockedReason;
    return out;
  }

  recordAppliedMovement({ movedMeters = 0, movedPx = 0 } = {}) {
    const desiredMoveMeters = Math.max(
      0,
      this.#number(this.#result.desiredMoveMeters),
    );
    const appliedMoveMeters = Math.max(0, this.#number(movedMeters));
    this.#result.appliedMoveMeters = appliedMoveMeters;
    this.#result.appliedMovePx = Math.max(0, this.#number(movedPx));
    this.#result.actualMovementRatio = desiredMoveMeters > 0
      ? clampUnitFinite(appliedMoveMeters / desiredMoveMeters)
      : 0;
    return this.#result;
  }

  getState() {
    return this.#result;
  }

  reset() {
    this.#result = this.#createResult();
    this.#resetControlSession();
    this.#controlBuildRatio = 0;
  }

  #resetControlSession() {
    this.#centerStartDirectionX = 0;
    this.#controlStartedCentered = false;
    this.#wasControlActive = false;
  }

  #resolveTargetFrame(
    inputDirectionX,
    fishPosition,
    rodTipPosition,
    baseRodTipPosition,
    actualRodTipPosition,
    controlSessionStarted,
    config,
  ) {
    const alignment = config.alignment || this.#emptyObject;
    const enabled = alignment.enabled !== false;
    const pixelsPerMeter = Math.max(
      1,
      this.#number(config.pixelsPerMeter, 50),
    );
    const out = this.#targetFrame;

    if (!enabled) {
      const sign = Math.sign(inputDirectionX) || 0;
      out.enabled = false;
      out.directionX = sign;
      out.directionFactor = sign === 0 ? 0 : 1;
      out.angleRatio = sign === 0 ? 0 : 1;
      out.lineAngleDeg = 0;
      out.maxEffectiveAngleDeg = 0;
      out.targetRodX = null;
      out.targetRodY = null;
      out.targetMode = "input_direction";
      out.fishOffsetX = 0;
      out.aligned = false;
      out.centered = false;
      out.centerStartActive = false;
      out.controlStartedCentered = false;
      out.maxBeforeAlignmentMeters = Number.POSITIVE_INFINITY;
      return out;
    }

    const targetPoint = baseRodTipPosition || rodTipPosition ||
      actualRodTipPosition;
    const targetMode = targetPoint?.mode || "base_rod";
    if (!this.#hasPoint(fishPosition) || !this.#hasPoint(targetPoint)) {
      out.enabled = true;
      out.directionX = 0;
      out.directionFactor = 0;
      out.angleRatio = 0;
      out.lineAngleDeg = 0;
      out.maxEffectiveAngleDeg = 0;
      out.targetRodX = this.#number(targetPoint?.x, 0);
      out.targetRodY = this.#number(targetPoint?.y, 0);
      out.targetMode = targetMode;
      out.fishOffsetX = 0;
      out.aligned = false;
      out.centered = false;
      out.centerStartActive = false;
      out.controlStartedCentered = false;
      out.maxBeforeAlignmentMeters = 0;
      return out;
    }

    const targetRodX = this.#number(targetPoint.x);
    const targetRodY = this.#number(targetPoint.y);
    const fishX = this.#number(fishPosition.x);
    const fishY = this.#number(fishPosition.y);
    const fishOffsetX = fishX - targetRodX;
    const absOffsetX = Math.abs(fishOffsetX);
    const alignedThresholdPx = Math.max(
      0,
      this.#number(alignment.alignedThresholdPx, 8),
    );
    const centerStartThresholdPx = Math.max(
      0,
      this.#number(alignment.centerStartThresholdPx, 0.5),
    );
    const aligned = absOffsetX <= alignedThresholdPx;
    const centered = absOffsetX <= centerStartThresholdPx;
    const inputDir = Math.sign(inputDirectionX) || 0;

    if (controlSessionStarted) {
      this.#controlStartedCentered = centered;
      this.#centerStartDirectionX = 0;
    }

    if (
      this.#controlStartedCentered &&
      centered &&
      inputDir !== 0 &&
      this.#centerStartDirectionX === 0
    ) {
      this.#centerStartDirectionX = inputDir;
    }
    const centerStartActive =
      this.#controlStartedCentered && this.#centerStartDirectionX !== 0;
    const towardRodDirectionX = centerStartActive
      ? this.#centerStartDirectionX
      : aligned
        ? 0
        : -Math.sign(fishOffsetX);
    const aIn = this.#angleResolverIn;
    aIn.absOffsetX = absOffsetX;
    aIn.targetRodY = targetRodY;
    aIn.fishY = fishY;
    aIn.aligned = aligned;
    aIn.centerStartActive = centerStartActive;
    aIn.config = alignment;
    const angleFrame = this.#angleResolver.resolve(aIn);
    let directionFactor = 0;
    if (inputDir !== 0 && inputDir === towardRodDirectionX) {
      directionFactor = 1;
    }

    out.enabled = true;
    out.directionX = towardRodDirectionX;
    out.directionFactor = directionFactor;
    out.angleRatio = angleFrame.angleRatio;
    out.lineAngleDeg = angleFrame.lineAngleDeg;
    out.maxEffectiveAngleDeg = angleFrame.maxEffectiveAngleDeg;
    out.targetRodX = centerStartActive ? null : targetRodX;
    out.targetRodY = centerStartActive ? null : targetRodY;
    out.targetMode = centerStartActive ? "center_start" : targetMode;
    out.fishOffsetX = fishOffsetX;
    out.aligned = aligned;
    out.centered = centered;
    out.centerStartActive = centerStartActive;
    out.controlStartedCentered = this.#controlStartedCentered;
    out.maxBeforeAlignmentMeters = Math.max(
      0,
      centerStartActive
        ? Number.POSITIVE_INFINITY
        : (absOffsetX - alignedThresholdPx) / pixelsPerMeter,
    );
    return out;
  }

  #resolveForceFrame(
    requestedForceRatio,
    rodLimitKg,
    maxTackleLoadKg,
    currentTensionKg,
    fishTensionKg,
    playerForceBudget,
    tensionMultiplier,
    dragLimitKg,
    dragLocked,
    lineHasReserve,
    hardLineLimit,
    lineConstraintState,
    playerPressureFatigue,
    config,
  ) {
    const tackleLimitKg = Math.max(
      0,
      this.#number(rodLimitKg, this.#number(maxTackleLoadKg, 0)),
    );
    const budget = playerForceBudget || this.#emptyObject;
    const hasExternalBudget = Number.isFinite(
      Number(budget.controlBudgetKg),
    );
    const tensionCeilingMultiplier = hasExternalBudget
      ? Math.max(0, this.#number(budget.combinedCeilingMultiplier, 1))
      : Math.max(0, this.#number(config.tensionCeilingMultiplier, 1));
    const tensionCeilingKg = hasExternalBudget
      ? Math.max(0, this.#number(budget.combinedTensionCeilingKg, 0))
      : tackleLimitKg * tensionCeilingMultiplier;
    const resolvedCurrentTensionKg = Math.max(
      0,
      this.#number(currentTensionKg, this.#number(fishTensionKg)),
    );
    const remainingTensionReserveKg = Math.max(
      0,
      tensionCeilingKg - resolvedCurrentTensionKg,
    );
    const externalControlBudgetKg = Math.max(
      0,
      this.#number(budget.controlBudgetKg, 0),
    );
    const loadReserveKg = hasExternalBudget
      ? externalControlBudgetKg
      : remainingTensionReserveKg;
    const forceLimitKg = loadReserveKg;
    const canSlipDrag = lineConstraintState
      ? lineConstraintState.dragCanPayout === true
      : !dragLocked && !!lineHasReserve && !hardLineLimit;
    const resolvedDragLimitKg = Math.max(
      0,
      this.#number(dragLimitKg),
    );
    const dragReserveKg = canSlipDrag ? resolvedDragLimitKg : loadReserveKg;
    const effectiveTensionReserveKg = loadReserveKg;
    const tensionScale = Math.max(
      1,
      this.#number(tensionMultiplier, 1),
    );
    const effectiveForceLimitKg = effectiveTensionReserveKg / tensionScale;
    const loadReserveRatio = loadReserveKg > 0
      ? clampUnitFinite(effectiveTensionReserveKg / loadReserveKg)
      : 0;
    const playerPressureEfficiency = this.#pressureEfficiency(
      playerPressureFatigue,
      "rodControl",
    );
    const rawForceKg =
      effectiveForceLimitKg * clampUnitFinite(requestedForceRatio);
    const out = this.#forceFrame;
    out.currentTensionKg = resolvedCurrentTensionKg;
    out.tensionCeilingMultiplier = tensionCeilingMultiplier;
    out.tensionCeilingKg = tensionCeilingKg;
    out.playerForceBudgetEnabled = hasExternalBudget;
    out.playerForceControlBudgetKg = hasExternalBudget ? externalControlBudgetKg : 0;
    out.playerForceControlShare = hasExternalBudget ? clampUnitFinite(budget.controlShare) : 0;
    out.loadReserveKg = loadReserveKg;
    out.loadReserveRatio = loadReserveRatio;
    out.forceLimitKg = forceLimitKg;
    out.effectiveForceLimitKg = effectiveForceLimitKg;
    out.dragLimited = false;
    out.dragReserveKg = dragReserveKg;
    out.canSlipDrag = canSlipDrag;
    out.rawForceKg = rawForceKg;
    out.forceKg = rawForceKg * playerPressureEfficiency;
    out.playerPressureEfficiency = playerPressureEfficiency;
    out.playerPressureFatigueEnabled = playerPressureFatigue?.enabled === true;
    return out;
  }

  #resolveMoveFrame(dtSec, forceKg, maxBeforeAlignmentMeters, config) {
    const forceCfg = config.force || this.#emptyObject;
    const waterCfg = config.water || this.#emptyObject;
    const pixelsPerMeter = Math.max(
      1,
      this.#number(config.pixelsPerMeter, 50),
    );
    const resistance = Math.max(
      0.000001,
      this.#number(waterCfg.motionResistance, 1000),
    );
    const maxPullSpeedMetersPerSecond =
      Math.sqrt(Math.max(0, this.#number(forceKg)) / resistance) *
      Math.max(0, this.#number(waterCfg.speedMultiplier, 64)) *
      Math.max(
        0,
        this.#number(forceCfg.sidePullSpeedMultiplier, 1),
      );
    const rawDesiredMoveMeters =
      maxPullSpeedMetersPerSecond *
      Math.max(0, this.#number(dtSec));
    const alignmentLimit = Number.isFinite(Number(maxBeforeAlignmentMeters))
      ? Math.max(0, Number(maxBeforeAlignmentMeters) || 0)
      : rawDesiredMoveMeters;
    const desiredMoveMeters = Math.min(rawDesiredMoveMeters, alignmentLimit);
    const out = this.#moveFrame;
    out.desiredMoveMeters = desiredMoveMeters;
    out.desiredMovePx = desiredMoveMeters * pixelsPerMeter;
    out.maxPullSpeedMetersPerSecond = maxPullSpeedMetersPerSecond;
    return out;
  }

  #resolveTensionMultiplier(mode, config) {
    const tension = config.tension || this.#emptyObject;
    if (mode === "same_direction") {
      return Math.max(
        0,
        this.#number(tension.sameDirectionMultiplier, 0),
      );
    }
    if (mode === "opposite_direction") {
      return Math.max(
        0,
        this.#number(tension.oppositeDirectionMultiplier, 2.5),
      );
    }
    return Math.max(0, this.#number(tension.sideMultiplier, 1));
  }

  #resolveTensionModeFrame(
    fishVelocity,
    fishVelocityX,
    controlDirectionX,
    config,
  ) {
    if (
      fishVelocity &&
      Number.isFinite(Number(fishVelocity.x)) &&
      Number.isFinite(Number(fishVelocity.y))
    ) {
      this.#controlAxisScratch.x = controlDirectionX;
      this.#controlAxisScratch.y = 0;
      const tmIn = this.#tensionModeIn;
      tmIn.fishVelocity = fishVelocity;
      tmIn.config = config.tension?.mode;
      return this.#tensionModeResolver.resolve(tmIn);
    }
    const fishDirection = Math.sign(this.#number(fishVelocityX));
    const controlDirection = Math.sign(this.#number(controlDirectionX));
    const mode = fishDirection === 0 || controlDirection === 0
      ? "side"
      : fishDirection === controlDirection
        ? "same_direction"
        : "opposite_direction";
    const speed = Math.abs(this.#number(fishVelocityX));
    const out = this.#legacyTensionModeFrame;
    out.mode = mode;
    out.alignment = mode === "same_direction" ? 1 : mode === "opposite_direction" ? -1 : 0;
    out.projectionSpeedPxPerSec = this.#number(fishVelocityX) * controlDirection;
    out.fishSpeedPxPerSec = speed;
    out.controlAxisX = controlDirection;
    out.controlAxisY = 0;
    return out;
  }

  #intentBlockedReason(
    active,
    hasFish,
    inputDirectionX,
    inputRatio,
    targetFrame,
  ) {
    if (!active) return "no_input";
    if (!hasFish) return "no_fish";
    if (inputDirectionX === 0 || inputRatio <= 0) return "dead_zone";
    if (targetFrame.aligned && !targetFrame.centerStartActive) return "aligned";
    if (targetFrame.directionFactor <= 0) return "wrong_direction";
    if (targetFrame.angleRatio <= 0) return "angle_too_small";
    return "none";
  }

  #forceBlockedReason(
    loadReserveKg,
    effectiveForceLimitKg,
    dragLimited,
    forceKg,
  ) {
    if (loadReserveKg <= 0) return "no_load_reserve";
    if (dragLimited && effectiveForceLimitKg <= 0) return "drag_limit_reached";
    if (forceKg <= 0) return "no_force";
    return "none";
  }

  #hasPoint(point) {
    return (
      point &&
      Number.isFinite(Number(point.x)) &&
      Number.isFinite(Number(point.y))
    );
  }

  #resetResult(blockedReason = "no_input") {
    const r = this.#result;
    r.active = false;
    r.canApply = false;
    r.directionX = 0;
    r.inputDirectionX = 0;
    r.inputRatio = 0;
    r.requestedForceRatio = 0;
    r.loadReserveKg = 0;
    r.loadReserveRatio = 0;
    r.tensionCeilingMultiplier = 1;
    r.tensionCeilingKg = 0;
    r.playerForceBudgetEnabled = false;
    r.playerForceControlBudgetKg = 0;
    r.playerForceControlShare = 0;
    r.forceLimitKg = 0;
    r.effectiveForceLimitKg = 0;
    r.currentTensionKg = 0;
    r.dragLimited = false;
    r.dragReserveKg = 0;
    r.canSlipDrag = false;
    r.lineLengthLocked = false;
    r.radialConstraintActive = false;
    r.movementMode = "none";
    r.deliveredForceRatio = 0;
    r.baseRequestedForceRatio = 0;
    r.rawForceKg = 0;
    r.forceKg = 0;
    r.playerTensionKg = 0;
    r.playerPressureEfficiency = 1;
    r.playerPressureFatigueEnabled = false;
    r.playerPressureGainMultiplier = 1;
    r.playerPressureGainMode = "none";
    r.tensionBuildRateMultiplier = 1;
    r.tensionBuildMode = "none";
    r.controlBuildRatio = 0;
    r.controlBaseBuildPerSecond = 0;
    r.controlEffectiveBuildPerSecond = 0;
    r.tensionMultiplier = 0;
    r.tensionMode = "side";
    r.fishControlAxisAlignment = 0;
    r.fishControlAxisVelocityPxPerSecond = 0;
    r.fishAutonomousSpeedPxPerSecond = 0;
    r.controlAxisX = 0;
    r.controlAxisY = 0;
    r.desiredMoveMeters = 0;
    r.desiredMovePx = 0;
    r.appliedMoveMeters = 0;
    r.appliedMovePx = 0;
    r.actualMovementRatio = 0;
    r.maxPullSpeedMetersPerSecond = 0;
    r.visualControlRatio = 0;
    r.targetRodX = null;
    r.targetRodY = null;
    r.targetMode = "input_direction";
    r.fishOffsetX = 0;
    r.lineAngleDeg = 0;
    r.maxEffectiveAngleDeg = 0;
    r.angleRatio = 0;
    r.directionFactor = 0;
    r.aligned = false;
    r.centered = false;
    r.centerStartActive = false;
    r.controlStartedCentered = false;
    r.maxBeforeAlignmentMeters = 0;
    r.blockedReason = blockedReason;
    return r;
  }

  #createResult() {
    return {
      active: false,
      canApply: false,
      directionX: 0,
      inputDirectionX: 0,
      inputRatio: 0,
      requestedForceRatio: 0,
      loadReserveKg: 0,
      loadReserveRatio: 0,
      tensionCeilingMultiplier: 1,
      tensionCeilingKg: 0,
      playerForceBudgetEnabled: false,
      playerForceControlBudgetKg: 0,
      playerForceControlShare: 0,
      forceLimitKg: 0,
      effectiveForceLimitKg: 0,
      currentTensionKg: 0,
      dragLimited: false,
      dragReserveKg: 0,
      canSlipDrag: false,
      lineLengthLocked: false,
      radialConstraintActive: false,
      movementMode: "none",
      deliveredForceRatio: 0,
      baseRequestedForceRatio: 0,
      rawForceKg: 0,
      forceKg: 0,
      playerTensionKg: 0,
      playerPressureEfficiency: 1,
      playerPressureFatigueEnabled: false,
      playerPressureGainMultiplier: 1,
      playerPressureGainMode: "none",
      tensionBuildRateMultiplier: 1,
      tensionBuildMode: "none",
      controlBuildRatio: 0,
      controlBaseBuildPerSecond: 0,
      controlEffectiveBuildPerSecond: 0,
      tensionMultiplier: 0,
      tensionMode: "side",
      fishControlAxisAlignment: 0,
      fishControlAxisVelocityPxPerSecond: 0,
      fishAutonomousSpeedPxPerSecond: 0,
      controlAxisX: 0,
      controlAxisY: 0,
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
      centered: false,
      centerStartActive: false,
      controlStartedCentered: false,
      maxBeforeAlignmentMeters: 0,
      blockedReason: "no_input",
    };
  }

  #number(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  #pressureEfficiency(frame, channel) {
    if (frame?.enabled !== true) return 1;
    const channels = frame.channels || this.#emptyObject;
    if (channels[channel] === false) return 1;
    return clampUnitFinite(frame.efficiency ?? 1);
  }

  #pressureGainMultiplier(frame, channel) {
    if (frame?.enabled !== true) return 1;
    if (channel === "rodControl" && frame.controlActive !== true) return 1;
    return Math.max(0, this.#number(frame.multiplier, 1));
  }

  #tensionBuildRateMultiplier(frame, fallbackFrame, channel) {
    if (frame?.enabled === true) {
      const applyTo = frame.applyTo || this.#emptyObject;
      if (channel === "rodControl" && applyTo.rodControlBuild === false) {
        return 1;
      }
      if (channel === "rodHold" && applyTo.rodHoldCharge === false) {
        return 1;
      }
      return Math.max(0, this.#number(frame.buildRateMultiplier, 1));
    }
    return this.#pressureGainMultiplier(fallbackFrame, channel);
  }

  #resolveControlBuildPerSecond(config, frame) {
    const configured =
      frame?.rodControlBuildPerSecond ??
      frame?.controlBuildPerSecond ??
      config?.force?.controlBuildPerSecond ??
      config?.force?.buildPerSecond;
    const number = Number(configured);
    if (Number.isFinite(number) && number > 0) return number;
    const rampSeconds = Number(config?.input?.keyboardRampUpSeconds);
    if (Number.isFinite(rampSeconds) && rampSeconds > 0) {
      return 1 / rampSeconds;
    }
    return 4;
  }

  #updateControlBuildRatio(
    active,
    requestedForceRatio,
    buildPerSecond,
    dtSec,
  ) {
    const target = clampUnitFinite(requestedForceRatio);
    if (active !== true || target <= 0) {
      this.#controlBuildRatio = 0;
      return 0;
    }
    const step = Math.max(0, this.#number(buildPerSecond)) *
      Math.max(0, this.#number(dtSec));
    if (this.#controlBuildRatio > target) {
      this.#controlBuildRatio = target;
      return this.#controlBuildRatio;
    }
    this.#controlBuildRatio = Math.min(
      target,
      this.#controlBuildRatio + step,
    );
    return this.#controlBuildRatio;
  }
}
