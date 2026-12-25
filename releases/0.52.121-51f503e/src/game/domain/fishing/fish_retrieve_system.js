import { DragForceCalculator } from "./drag_force_calculator.js";
import { FishRetrieveResult } from "./fish_retrieve_result.js";
import { SimpleFightForceCalculator } from "./simple_fight_force_calculator.js";
import { nonNegativeFiniteOr } from "../../../engine/math/number_normalization.js";

export class FishRetrieveSystem {
  #configSource;
  #calculator = new SimpleFightForceCalculator();
  #dragForceCalculator = new DragForceCalculator();
  #forceInput = {};
  #forceFrame = {};
  #awayDir = { x: 0, y: 0 };
  #targetVelocity = { x: 0, y: 0 };
  #dragInput = {
    fishOppositionKg: 0,
    effectiveRodHoldKg: 0,
    awayDir: null,
    dragRatio: 0,
    dragLimitKg: 0,
    lineHasReserve: true,
    lineTaut: true,
    dragLocked: false,
    dragSupported: true,
    targetVelocity: null,
    waterMotionResistance: 1000,
    waterSpeedMultiplier: 64,
    fishBaseSpeed: 1,
    fishStateSpeedMultiplier: 1,
    pixelsPerMeter: 50,
  };
  #result = new FishRetrieveResult();
  #emptyObject = Object.freeze({});

  constructor(configSource = {}) {
    this.#configSource = configSource || {};
    this.#dragInput.awayDir = this.#awayDir;
    this.#dragInput.targetVelocity = this.#targetVelocity;
  }

  calculate({
    dtSec,
    rodPullResult,
    forceData,
    fishCondition,
    lineDistanceMeters,
    landingDistanceMeters,
    movementBlocked = false,
    actualSlackMeters = 0,
    lineTaut = true,
    dragRatio = 0,
    dragLimitKg = 0,
    dragLocked = false,
    dragSupported = true,
    lineHasReserve = true,
  } = {}) {
    const source = this.#configSource;
    const rawWater = source?.getWaterConfig?.() || source?.water || this.#emptyObject;
    const tautBodyResistancePerKg = nonNegativeFiniteOr(rawWater.tautBodyResistancePerKg, 0.2);
    const motionResistance = nonNegativeFiniteOr(rawWater.motionResistance, 1000);
    const speedMultiplier = nonNegativeFiniteOr(rawWater.speedMultiplier, 64);

    const rawTension = source?.getFightTensionConfig?.() || source?.tension || this.#emptyObject;
    const movableHoldTensionCapRatio = nonNegativeFiniteOr(rawTension.movableHoldTensionCapRatio, 1);

    const rawRodHold = source?.getRodHoldConfig?.() || source?.rodHold || this.#emptyObject;
    const rodHoldTensionCeilingMultiplier = nonNegativeFiniteOr(rawRodHold.tensionCeilingMultiplier, 1);

    const playerPullPressureKg = this.#resolvePlayerPullPressure(rodPullResult);
    const fishBaseSpeed = nonNegativeFiniteOr(forceData?.fishBaseSpeed, 1);
    const fishStateSpeedMultiplier = nonNegativeFiniteOr(forceData?.fishStateSpeedMultiplier, 1);

    // Spec 192: the force input and result are this system's records, written in place (read within this call).
    const input = this.#forceInput;
    input.fishWeightKg = this.#resolveFishWeight(forceData);
    input.fishBasePower = nonNegativeFiniteOr(forceData?.fishBasePower, 1);
    input.fishBaseSpeed = fishBaseSpeed;
    input.fishStateForceMultiplier = nonNegativeFiniteOr(forceData?.fishStateForceMultiplier, 1);
    input.fishStateSpeedMultiplier = fishStateSpeedMultiplier;
    input.directionMultiplier = nonNegativeFiniteOr(forceData?.directionResistanceMultiplier, 1);
    input.tautBodyResistancePerKg = tautBodyResistancePerKg;
    input.rodLimitKg = nonNegativeFiniteOr(rodPullResult?.rodLimitKg);
    input.rodHoldTensionCeilingMultiplier =
      nonNegativeFiniteOr(rodPullResult?.tensionCeilingMultiplier, rodHoldTensionCeilingMultiplier);
    input.rodHoldKg = playerPullPressureKg;
    input.rodAngleMultiplier = this.#ratio(forceData?.player?.anglePenalty, 1);
    input.holdTensionRatio = this.#ratio(rodPullResult?.holdTensionRatio, 1);
    input.movableHoldTensionCapRatio = movableHoldTensionCapRatio;
    input.fishCanMoveTowardPlayer = true;
    input.waterMotionResistance = motionResistance;
    input.waterSpeedMultiplier = speedMultiplier;
    const frame = this.#calculator.calculate(input, this.#forceFrame);
    const pixelsPerMeter = this.#resolvePixelsPerMeter();

    this.#awayDir.x = Number(forceData?.awayDirX) || 0;
    this.#awayDir.y = Number(forceData?.awayDirY) || 0;
    this.#targetVelocity.x = forceData?.modelFishEscapeVelocityX;
    this.#targetVelocity.y = forceData?.modelFishEscapeVelocityY;
    const dragIn = this.#dragInput;
    dragIn.fishOppositionKg = frame.fishOppositionKg;
    dragIn.effectiveRodHoldKg = frame.effectiveRodHoldKg;
    dragIn.dragRatio = dragRatio;
    dragIn.dragLimitKg = dragLimitKg;
    dragIn.lineHasReserve = lineHasReserve;
    dragIn.lineTaut = lineTaut;
    dragIn.dragLocked = dragLocked;
    dragIn.dragSupported = dragSupported;
    dragIn.waterMotionResistance = motionResistance;
    dragIn.waterSpeedMultiplier = speedMultiplier;
    dragIn.fishBaseSpeed = fishBaseSpeed;
    dragIn.fishStateSpeedMultiplier = fishStateSpeedMultiplier;
    dragIn.pixelsPerMeter = pixelsPerMeter;
    const dragFrame = this.#dragForceCalculator.calculate(dragIn);

    const dt = Math.max(0, Number(dtSec) || 0);
    const desiredMoveMeters = frame.towardPlayerSpeedMps * dt;
    const movementControlRatio =
      desiredMoveMeters > 0.001 && !movementBlocked ? 1 : 0;
    const balanceState = frame.netForceKg > 0
      ? "player_wins"
      : frame.netForceKg < 0
        ? "fish_wins"
        : "balanced";

    rodPullResult.effectiveForceKg = frame.effectiveRodHoldKg;
    rodPullResult.playerHoldTensionKg = frame.playerHoldTensionKg;
    rodPullResult.totalTensionKg = frame.totalTensionKg;
    rodPullResult.rodHoldMaxKg = frame.rodHoldMaxKg;
    rodPullResult.tensionCeilingMultiplier =
      frame.rodHoldTensionCeilingMultiplier;
    rodPullResult.tensionCeilingKg = frame.rodHoldTensionCeilingKg;
    rodPullResult.fishTensionKg = frame.fishTensionKg;

    const out = this.#result;
    out.holdRatio = this.#resolveHoldRatio(rodPullResult);
    out.playerPullPressureKg = playerPullPressureKg;
    out.fishPassiveKg = frame.fishPassiveKg;
    out.fishActiveKg = frame.fishActiveKg;
    out.fishOppositionKg = frame.fishOppositionKg;
    out.fishTensionKg = frame.fishTensionKg;
    out.rodHoldTensionCeilingMultiplier = frame.rodHoldTensionCeilingMultiplier;
    out.rodHoldTensionCeilingKg = frame.rodHoldTensionCeilingKg;
    out.rodHoldMaxKg = frame.rodHoldMaxKg;
    out.effectiveRodHoldKg = frame.effectiveRodHoldKg;
    out.rawPlayerHoldTensionKg = frame.rawPlayerHoldTensionKg;
    out.movableHoldTensionCapKg = frame.movableHoldTensionCapKg;
    out.movableHoldTensionCapRatio = movableHoldTensionCapRatio;
    out.movableHoldTensionCapApplied = !!frame.movableHoldTensionCapApplied;
    out.fishCanMoveTowardPlayer = true;
    out.playerHoldTensionKg = frame.playerHoldTensionKg;
    out.totalTensionKg = frame.totalTensionKg;
    out.netForceKg = frame.netForceKg;
    out.fishWonForceKg = dragFrame.fishWonForceKg;
    out.fishWonRadialForceKg = dragFrame.fishWonRadialForceKg;
    out.fishWonYForceKg = dragFrame.fishWonYForceKg;
    out.radialAwayRatio = dragFrame.radialAwayRatio;
    out.yAwayRatio = dragFrame.radialAwayRatio;
    out.dragBlockedForceKg = dragFrame.dragBlockedForceKg;
    out.excessYForceKg = dragFrame.excessYForceKg;
    out.yEscapeForceKg = dragFrame.yEscapeForceKg;
    out.radialEscapeForceKg = dragFrame.radialEscapeForceKg;
    out.radialSpeedPxPerSec = dragFrame.radialSpeedPxPerSec;
    out.finalRadialSpeedPxPerSec = dragFrame.finalRadialSpeedPxPerSec;
    out.outwardRadialSpeedPxPerSec = dragFrame.outwardRadialSpeedPxPerSec;
    out.tangentSpeedPxPerSec = dragFrame.tangentSpeedPxPerSec;
    out.shouldSlipDrag = !!dragFrame.shouldSlipDrag;
    out.speedMps = frame.speedMps;
    out.towardPlayerSpeedMps = frame.towardPlayerSpeedMps;
    out.awaySpeedMps = frame.awaySpeedMps;
    out.desiredMoveMeters = desiredMoveMeters;
    out.appliedMoveMeters = 0;
    out.movementControlRatio = movementControlRatio;
    out.movementBlocked = !!movementBlocked;
    out.tensionBlocked = false;
    out.balanceState = balanceState;
    out.actualSlackMeters = Math.max(0, Number(actualSlackMeters) || 0);
    out.lineTaut = lineTaut !== false;
    out.lineTensionKg = out.totalTensionKg;
    out.usefulPullForceKg = out.effectiveRodHoldKg;
    out.retrieveSpeedMetersPerSecond = out.speedMps;
    out.actualFishPullSpeedMetersPerSecond = out.towardPlayerSpeedMps;
    out.targetFishPullSpeedMetersPerSecond = out.towardPlayerSpeedMps;
    return out;
  }

  reset() {
  }

  #resolvePixelsPerMeter() {
    const source = this.#configSource;
    return Math.max(
      1,
      Number(source?.getPixelsPerMeter?.()) ||
        Number(source?.pixelsPerMeter) ||
        50,
    );
  }

  #resolveHoldRatio(rodPullResult) {
    if (!rodPullResult?.active) return 0;
    return Math.max(
      0,
      Math.min(
        1,
        Number(rodPullResult.holdRatio ?? rodPullResult.ratio) || 0,
      ),
    );
  }

  #resolveFishWeight(forceData) {
    return Math.max(
      0,
      Number(forceData?.fishWeightKg) || 0,
    );
  }

  #resolvePlayerPullPressure(rodPullResult) {
    if (!rodPullResult?.active) return 0;
    return Math.max(0, Number(rodPullResult.forceKg) || 0);
  }

  #ratio(value, fallback = 1) {
    return Math.max(0, Math.min(1, nonNegativeFiniteOr(value, fallback)));
  }
}
