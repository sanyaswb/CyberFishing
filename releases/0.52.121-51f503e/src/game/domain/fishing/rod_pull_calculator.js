import { RodStrokeCapacityResolver } from "./rod_stroke_capacity_resolver.js";

export class RodPullCalculator {
  #config;
  #strokeCapacityResolver;
  // Spec 192: producer-owned result records, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #maxDistanceIn = { rodLengthMeters: 0, lineLengthMeters: 0, hasReel: true };
  #forceLimitResult = {
    availableExtraForceKg: 0,
    controlledPullLimitKg: 0,
    rodHoldMaxKg: 0,
    tensionCeilingMultiplier: 1,
    tensionCeilingKg: 0,
    dragSlipping: false,
    blockedReason: "none",
  };
  #forceLimitIn = {
    maxTackleLoadKg: 0,
    rodLimitKg: 0,
    fishTensionKg: 0,
    rodHoldMaxKg: undefined,
    tensionCeilingMultiplier: undefined,
    tensionCeilingKg: undefined,
    dragLimitKg: 0,
    dragLocked: false,
    hardLineLimit: false,
    lineHasReserve: true,
  };
  #result = {
    active: false,
    ratio: 0,
    rawForceKg: 0,
    forceKg: 0,
    distanceMeters: 0,
    maxDistanceMeters: 0,
    availableDistanceMeters: 0,
    availableExtraForceKg: 0,
    rodLimitKg: 0,
    fishTensionKg: 0,
    rodHoldMaxKg: 0,
    tensionCeilingMultiplier: 1,
    tensionCeilingKg: 0,
    effectiveForceKg: 0,
    holdTensionRatio: 1,
    playerHoldTensionKg: 0,
    totalTensionKg: 0,
    deltaMeters: 0,
    canMoveFish: false,
    blockedReason: "none",
    dragSlipping: false,
    releasedThisFrame: false,
    releaseRecovering: false,
    releaseRecoveryRatio: 0,
    chargeSpeedMultiplier: 0,
    playerPressureGainMultiplier: 1,
    playerPressureGainMode: "none",
    tensionBuildRateMultiplier: 1,
    tensionBuildMode: "none",
    chargePerSecond: 0,
    baseChargePerSecond: 0,
    playerPressureEfficiency: 1,
    playerPressureFatigueEnabled: false,
    lineHasReserve: true,
    canReleaseLine: true,
    spoolEmpty: false,
  };

  constructor(config = {}, strokeCapacityResolver = null) {
    this.#config = config || {};
    this.#strokeCapacityResolver =
      strokeCapacityResolver ||
      new RodStrokeCapacityResolver(this.#config.rodStroke || this.#config);
  }

  calculateStrokeCapacity({
    rodLengthMeters,
    lineLengthMeters,
    hasReel = true,
    fishDistanceMeters,
  } = {}) {
    const mdIn = this.#maxDistanceIn;
    mdIn.rodLengthMeters = rodLengthMeters;
    mdIn.lineLengthMeters = lineLengthMeters;
    mdIn.hasReel = hasReel;
    const maxDistanceMeters = this.#strokeCapacityResolver.resolve(mdIn);
    const available = maxDistanceMeters;
    const distanceToFish = Math.max(0, Number(fishDistanceMeters) || 0);
    const finalLandingDistance = Math.max(
      0,
      Number(this.#config.finalLandingDistanceMeters) || 0,
    );
    if (
      available <= 0 &&
      distanceToFish > 0 &&
      distanceToFish <= Math.max(finalLandingDistance, maxDistanceMeters)
    ) {
      return Math.min(maxDistanceMeters, distanceToFish);
    }
    return available;
  }

  calculateMaxDistance({
    rodLengthMeters,
    lineLengthMeters,
    hasReel = true,
  } = {}) {
    const mdIn = this.#maxDistanceIn;
    mdIn.rodLengthMeters = rodLengthMeters;
    mdIn.lineLengthMeters = lineLengthMeters;
    mdIn.hasReel = hasReel;
    return this.#strokeCapacityResolver.resolve(mdIn);
  }

  // New-model contract: RodPullCalculator owns only player demand + rod stroke.
  // Drag slip and final line tension are resolved later by FishRetrieveSystem + TensionService.
  calculateForceLimit({
    maxTackleLoadKg,
    rodLimitKg,
    playerForceBudget,
    fishTensionKg,
    rodHoldMaxKg,
    tensionCeilingMultiplier: externalTensionCeilingMultiplier,
    tensionCeilingKg: externalTensionCeilingKg,
    dragLimitKg,
    dragLocked,
    hardLineLimit,
    lineHasReserve,
  } = {}) {
    const tensionCeilingMultiplier = Math.max(
      0,
      Number.isFinite(Number(externalTensionCeilingMultiplier))
        ? Number(externalTensionCeilingMultiplier)
        : this.#tensionCeilingMultiplier(),
    );
    const resolvedRodLimitKg = Math.max(0, Number(rodLimitKg) || 0);
    const externalCeilingKg = Number(externalTensionCeilingKg);
    const tensionCeilingKg = Number.isFinite(externalCeilingKg)
      ? Math.max(0, externalCeilingKg)
      : resolvedRodLimitKg * tensionCeilingMultiplier;
    const dragLimit = Math.max(0, Number(dragLimitKg) || 0);
    const canSlipLine =
      dragLocked === false && lineHasReserve !== false && !hardLineLimit;
    const out = this.#forceLimitResult;
    out.tensionCeilingMultiplier = tensionCeilingMultiplier;

    const directHoldMax = Number(rodHoldMaxKg);
    if (Number.isFinite(directHoldMax)) {
      const holdMax = Math.max(0, directHoldMax);
      const controlledHoldMax = canSlipLine
        ? Math.min(holdMax, dragLimit)
        : holdMax;
      out.availableExtraForceKg = controlledHoldMax;
      out.controlledPullLimitKg = controlledHoldMax;
      out.rodHoldMaxKg = holdMax;
      out.tensionCeilingKg = tensionCeilingKg;
      out.dragSlipping = canSlipLine && dragLimit < holdMax;
      out.blockedReason =
        canSlipLine && dragLimit <= 0.000001
          ? "drag_open_no_force_transfer"
          : "none";
      return out;
    }

    const rodLimit = Number(rodLimitKg);
    if (Number.isFinite(rodLimit)) {
      const fishTension = Math.max(0, Number(fishTensionKg) || 0);
      const holdMax = Math.max(0, tensionCeilingKg - fishTension);
      const controlledHoldMax = canSlipLine
        ? Math.min(holdMax, dragLimit)
        : holdMax;
      out.availableExtraForceKg = controlledHoldMax;
      out.controlledPullLimitKg = controlledHoldMax;
      out.rodHoldMaxKg = holdMax;
      out.tensionCeilingKg = tensionCeilingKg;
      out.dragSlipping = canSlipLine && dragLimit < holdMax;
      out.blockedReason = "none";
      return out;
    }

    const maxLoad = Math.max(0, Number(maxTackleLoadKg) || 0);
    const controlledLoad = this.#controlledPullLimitKg(maxLoad);
    const effectiveLoad = canSlipLine
      ? Math.min(controlledLoad, dragLimit)
      : controlledLoad;
    out.availableExtraForceKg = effectiveLoad;
    out.controlledPullLimitKg = effectiveLoad;
    out.rodHoldMaxKg = effectiveLoad;
    out.tensionCeilingKg = maxLoad * tensionCeilingMultiplier;
    out.dragSlipping = canSlipLine && dragLimit < controlledLoad;
    out.blockedReason = "none";
    return out;
  }

  calculateNextState({
    dtSec,
    input,
    previousState,
    rodLengthMeters,
    lineLengthMeters,
    hasReel = true,
    maxTackleLoadKg,
    rodLimitKg,
    playerForceBudget,
    fishTensionKg,
    holdTensionRatio = 1,
    dragLimitKg,
    dragLocked,
    hardLineLimit,
    lineHasReserve = true,
    fishDistanceMeters,
    playerPressureGain,
    playerTensionBuildRate,
    playerPressureFatigue,
  }, out = null) {
    const mdIn = this.#maxDistanceIn;
    mdIn.rodLengthMeters = rodLengthMeters;
    mdIn.lineLengthMeters = lineLengthMeters;
    mdIn.hasReel = hasReel;
    const maxDistanceMeters = this.#strokeCapacityResolver.resolve(mdIn);
    const distanceToFish = Math.max(0, Number(fishDistanceMeters) || 0);
    const finalLandingDistance = Math.max(
      0,
      Number(this.#config.finalLandingDistanceMeters) || 0,
    );
    const availableDistanceMeters =
      maxDistanceMeters <= 0 &&
      distanceToFish > 0 &&
      distanceToFish <= Math.max(finalLandingDistance, maxDistanceMeters)
        ? Math.min(maxDistanceMeters, distanceToFish)
        : maxDistanceMeters;

    const releasedThisFrame = !!input?.pullReleasedThisFrame;
    const held = !!input?.pullHeld;
    const minDistance = Math.max(
      0,
      Number(this.#config.minStrokeMeters ?? this.#config.minPullDistanceMeters) || 0.001,
    );
    const target = out || this.#result;
    const lineCanRelease = lineHasReserve !== false;

    if (releasedThisFrame || !held || this.#config.enabled === false) {
      return this.#writeInactiveResult(
        target,
        releasedThisFrame,
        maxDistanceMeters,
        availableDistanceMeters,
        held ? "disabled" : "none",
        lineCanRelease,
      );
    }

    const flIn = this.#forceLimitIn;
    flIn.maxTackleLoadKg = maxTackleLoadKg;
    flIn.rodLimitKg = rodLimitKg;
    flIn.fishTensionKg = fishTensionKg;
    flIn.rodHoldMaxKg = playerForceBudget?.holdBudgetKg;
    flIn.tensionCeilingMultiplier = playerForceBudget?.combinedCeilingMultiplier;
    flIn.tensionCeilingKg = playerForceBudget?.combinedTensionCeilingKg;
    flIn.dragLimitKg = dragLimitKg;
    flIn.dragLocked = dragLocked;
    flIn.hardLineLimit = hardLineLimit;
    flIn.lineHasReserve = lineHasReserve;
    const forceLimit = this.calculateForceLimit(flIn);

    const pressureEfficiency = this.#pressureEfficiency(playerPressureFatigue, "rodHold");
    const prevDistance = Math.max(0, Number(previousState?.distanceMeters) || 0);
    const prevRatio = Math.max(0, Math.min(1, Number(previousState?.ratio) || 0));
    const previousHoldActive =
      !!previousState?.active && (prevRatio > 0.001 || prevDistance > 0.001);

    if (availableDistanceMeters < minDistance) {
      const preservedRatio = previousHoldActive ? prevRatio : 0;
      const preservedRawForceKg = forceLimit.controlledPullLimitKg * preservedRatio;
      const preservedForceKg = preservedRawForceKg * pressureEfficiency;
      target.active = true;
      target.ratio = Math.max(0, Math.min(1, preservedRatio));
      target.rawForceKg = Math.max(0, preservedRawForceKg);
      target.forceKg = Math.max(0, preservedForceKg);
      target.distanceMeters = previousHoldActive ? prevDistance : 0;
      target.maxDistanceMeters = Math.max(0, maxDistanceMeters);
      target.availableDistanceMeters = Math.max(0, availableDistanceMeters);
      target.availableExtraForceKg = Math.max(0, forceLimit.availableExtraForceKg);
      target.rodLimitKg = Math.max(0, Number(rodLimitKg) || 0);
      target.fishTensionKg = Math.max(0, Number(fishTensionKg) || 0);
      target.rodHoldMaxKg = Math.max(0, forceLimit.rodHoldMaxKg);
      target.tensionCeilingMultiplier = forceLimit.tensionCeilingMultiplier;
      target.tensionCeilingKg = Math.max(0, forceLimit.tensionCeilingKg);
      target.effectiveForceKg = target.forceKg;
      target.holdTensionRatio = this.#ratioOrDefault(holdTensionRatio, 1);
      target.playerHoldTensionKg = 0;
      target.totalTensionKg = target.forceKg;
      target.deltaMeters = 0;
      target.canMoveFish = false;
      target.blockedReason = "stroke_capacity_unavailable";
      target.dragSlipping = !!forceLimit.dragSlipping;
      target.releasedThisFrame = false;
      target.releaseRecovering = false;
      target.releaseRecoveryRatio = 0;
      target.chargeSpeedMultiplier = 0;
      target.playerPressureGainMultiplier = 1;
      target.playerPressureGainMode = "none";
      target.tensionBuildRateMultiplier = 1;
      target.tensionBuildMode = "none";
      target.chargePerSecond = 0;
      target.baseChargePerSecond = 0;
      target.playerPressureEfficiency = pressureEfficiency;
      target.playerPressureFatigueEnabled = playerPressureFatigue?.enabled === true;
      target.lineHasReserve = lineCanRelease;
      target.canReleaseLine = lineCanRelease;
      target.spoolEmpty = !lineCanRelease;
      return target;
    }

    const dt = Math.max(0, Number(dtSec) || 0);
    const tensionBuildRateMultiplier = this.#tensionBuildRateMultiplier(
      playerTensionBuildRate,
      playerPressureGain,
      "rodHold",
    );
    const baseChargePerSecond = this.#resolveHoldChargePerSecond();
    const chargePerSecond = baseChargePerSecond * tensionBuildRateMultiplier;
    const nextRatio = Math.min(1, prevRatio + chargePerSecond * dt);
    const distanceMeters = Math.min(availableDistanceMeters, nextRatio * availableDistanceMeters);
    const deltaMeters = Math.max(0, distanceMeters - prevDistance);
    const controlledLoad = forceLimit.controlledPullLimitKg;
    const rawForceKg = controlledLoad * nextRatio;
    const forceKg = rawForceKg * pressureEfficiency;
    let blockedReason = "none";

    if (hardLineLimit) {
      blockedReason = "hard_line_limit";
    }
    if (nextRatio >= 1 || distanceMeters >= availableDistanceMeters - minDistance) {
      blockedReason = "max_distance_reached";
    }

    const ratio = availableDistanceMeters > 0
      ? Math.min(1, distanceMeters / availableDistanceMeters)
      : 0;
    target.active = true;
    target.ratio = Math.max(0, Math.min(1, ratio));
    target.rawForceKg = Math.max(0, rawForceKg);
    target.forceKg = Math.max(0, forceKg);
    target.distanceMeters = Math.max(0, distanceMeters);
    target.maxDistanceMeters = Math.max(0, maxDistanceMeters);
    target.availableDistanceMeters = Math.max(0, availableDistanceMeters);
    target.availableExtraForceKg = Math.max(0, forceLimit.availableExtraForceKg);
    target.rodLimitKg = Math.max(0, Number(rodLimitKg) || 0);
    target.fishTensionKg = Math.max(0, Number(fishTensionKg) || 0);
    target.rodHoldMaxKg = Math.max(0, forceLimit.rodHoldMaxKg);
    target.tensionCeilingMultiplier = forceLimit.tensionCeilingMultiplier;
    target.tensionCeilingKg = Math.max(0, forceLimit.tensionCeilingKg);
    target.effectiveForceKg = target.forceKg;
    target.holdTensionRatio = this.#ratioOrDefault(holdTensionRatio, 1);
    target.playerHoldTensionKg = 0;
    target.totalTensionKg = target.forceKg;
    target.deltaMeters = deltaMeters;
    target.canMoveFish = deltaMeters >= minDistance && forceKg > (Number(this.#config.minEffectivePullKg) || 0.01);
    target.blockedReason = blockedReason;
    target.dragSlipping = !!forceLimit.dragSlipping;
    target.releasedThisFrame = false;
    target.releaseRecovering = false;
    target.releaseRecoveryRatio = 0;
    target.chargeSpeedMultiplier = Math.max(0, tensionBuildRateMultiplier);
    target.playerPressureGainMultiplier = Math.max(0, Number(playerPressureGain?.multiplier) || 1);
    target.playerPressureGainMode = playerPressureGain?.mode || "none";
    target.tensionBuildRateMultiplier = Math.max(0, Number(tensionBuildRateMultiplier) || 1);
    target.tensionBuildMode = playerTensionBuildRate?.mode || "none";
    target.chargePerSecond = Math.max(0, chargePerSecond);
    target.baseChargePerSecond = Math.max(0, baseChargePerSecond);
    target.playerPressureEfficiency = pressureEfficiency;
    target.playerPressureFatigueEnabled = playerPressureFatigue?.enabled === true;
    target.lineHasReserve = lineCanRelease;
    target.canReleaseLine = lineCanRelease;
    target.spoolEmpty = !lineCanRelease;
    return target;
  }

  #writeInactiveResult(
    target,
    releasedThisFrame,
    maxDistanceMeters,
    availableDistanceMeters,
    blockedReason,
    lineCanRelease,
  ) {
    target.active = false;
    target.ratio = 0;
    target.rawForceKg = 0;
    target.forceKg = 0;
    target.distanceMeters = 0;
    target.maxDistanceMeters = Math.max(0, Number(maxDistanceMeters) || 0);
    target.availableDistanceMeters = Math.max(0, Number(availableDistanceMeters) || 0);
    target.availableExtraForceKg = 0;
    target.rodLimitKg = 0;
    target.fishTensionKg = 0;
    target.rodHoldMaxKg = 0;
    target.tensionCeilingMultiplier = this.#tensionCeilingMultiplier();
    target.tensionCeilingKg = 0;
    target.effectiveForceKg = 0;
    target.holdTensionRatio = 1;
    target.playerHoldTensionKg = 0;
    target.totalTensionKg = 0;
    target.deltaMeters = 0;
    target.canMoveFish = false;
    target.blockedReason = blockedReason;
    target.dragSlipping = false;
    target.releasedThisFrame = releasedThisFrame;
    target.releaseRecovering = false;
    target.releaseRecoveryRatio = 0;
    target.chargeSpeedMultiplier = 0;
    target.playerPressureGainMultiplier = 1;
    target.playerPressureGainMode = "none";
    target.tensionBuildRateMultiplier = 1;
    target.tensionBuildMode = "none";
    target.chargePerSecond = 0;
    target.baseChargePerSecond = 0;
    target.playerPressureEfficiency = 1;
    target.playerPressureFatigueEnabled = false;
    target.lineHasReserve = lineCanRelease;
    target.canReleaseLine = lineCanRelease;
    target.spoolEmpty = !lineCanRelease;
    return target;
  }

  #controlledPullLimitKg(maxTackleLoadKg) {
    const maxLoad = Math.max(0, Number(maxTackleLoadKg) || 0);
    const ratio = Number(this.#config.controlledPullLimitRatio);
    const safeRatio = Number.isFinite(ratio) && ratio > 0
      ? Math.min(1, ratio)
      : 0.85;
    return maxLoad * safeRatio;
  }

  #tensionCeilingMultiplier() {
    const multiplier = Number(this.#config.tensionCeilingMultiplier);
    return Number.isFinite(multiplier) && multiplier >= 0
      ? multiplier
      : 1;
  }

  #resolveHoldChargePerSecond() {
    const chargeTimeSeconds = Number(
      this.#config.chargeTimeSeconds ?? this.#config.rodHold?.chargeTimeSeconds,
    );
    const seconds = Number.isFinite(chargeTimeSeconds) && chargeTimeSeconds > 0
      ? chargeTimeSeconds
      : 0.35;
    return 1 / seconds;
  }

  #ratioOrDefault(value, fallback) {
    const number = Number(value);
    if (Number.isFinite(number)) return Math.max(0, Math.min(1, number));
    return Math.max(0, Math.min(1, Number(fallback) || 0));
  }

  #pressureEfficiency(frame, channel) {
    if (frame?.enabled !== true) return 1;
    const channels = frame.channels || this.#emptyObject;
    if (channels[channel] === false) return 1;
    return this.#ratioOrDefault(frame.efficiency, 1);
  }

  #pressureGainMultiplier(frame, channel) {
    if (frame?.enabled !== true) return 1;
    if (channel === "rodHold" && frame.holdActive !== true) return 1;
    return Math.max(0, Number(frame.multiplier) || 1);
  }

  #tensionBuildRateMultiplier(frame, fallbackFrame, channel) {
    if (frame?.enabled === true) {
      const applyTo = frame.applyTo || this.#emptyObject;
      if (channel === "rodHold" && applyTo.rodHoldCharge === false) return 1;
      if (channel === "rodControl" && applyTo.rodControlBuild === false) return 1;
      return Math.max(0, Number(frame.buildRateMultiplier) || 1);
    }
    return this.#pressureGainMultiplier(fallbackFrame, channel);
  }
}
