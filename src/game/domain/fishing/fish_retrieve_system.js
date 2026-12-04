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

  constructor(configSource = {}) {
    this.#configSource = configSource || {};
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
    const water = this.#resolveWaterConfig();
    const tension = this.#resolveTensionConfig();
    const rodHold = this.#resolveRodHoldConfig();
    // Spec 192: the force input and result are this system's records, written in place (read within this call).
    const input = this.#forceInput;
    input.fishWeightKg = this.#resolveFishWeight(forceData);
    input.fishBasePower = nonNegativeFiniteOr(forceData?.fishBasePower, 1);
    input.fishBaseSpeed = nonNegativeFiniteOr(forceData?.fishBaseSpeed, 1);
    input.fishStateForceMultiplier = nonNegativeFiniteOr(forceData?.fishStateForceMultiplier, 1);
    input.fishStateSpeedMultiplier = nonNegativeFiniteOr(forceData?.fishStateSpeedMultiplier, 1);
    input.directionMultiplier = nonNegativeFiniteOr(forceData?.directionResistanceMultiplier, 1);
    input.tautBodyResistancePerKg = water.tautBodyResistancePerKg;
    input.rodLimitKg = nonNegativeFiniteOr(rodPullResult?.rodLimitKg);
    input.rodHoldTensionCeilingMultiplier =
      nonNegativeFiniteOr(rodPullResult?.tensionCeilingMultiplier, rodHold.tensionCeilingMultiplier);
    input.rodHoldKg = this.#resolvePlayerPullPressure(rodPullResult);
    input.rodAngleMultiplier = this.#ratio(forceData?.player?.anglePenalty, 1);
    input.holdTensionRatio = this.#ratio(rodPullResult?.holdTensionRatio, 1);
    input.movableHoldTensionCapRatio = tension.movableHoldTensionCapRatio;
    input.fishCanMoveTowardPlayer = true;
    input.waterMotionResistance = water.motionResistance;
    input.waterSpeedMultiplier = water.speedMultiplier;
    const frame = this.#calculator.calculate(input, this.#forceFrame);
    const pixelsPerMeter = this.#resolvePixelsPerMeter();
    const dragFrame = this.#dragForceCalculator.calculate({
      fishOppositionKg: frame.fishOppositionKg,
      effectiveRodHoldKg: frame.effectiveRodHoldKg,
      awayDir: {
        x: Number(forceData?.awayDirX) || 0,
        y: Number(forceData?.awayDirY) || 0,
      },
      dragRatio,
      dragLimitKg,
      lineHasReserve,
      lineTaut,
      dragLocked,
      dragSupported,
      targetVelocity: {
        x: forceData?.modelFishEscapeVelocityX,
        y: forceData?.modelFishEscapeVelocityY,
      },
      waterMotionResistance: water.motionResistance,
      waterSpeedMultiplier: water.speedMultiplier,
      fishBaseSpeed: nonNegativeFiniteOr(forceData?.fishBaseSpeed, 1),
      fishStateSpeedMultiplier: nonNegativeFiniteOr(
        forceData?.fishStateSpeedMultiplier,
        1,
      ),
      pixelsPerMeter,
    });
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

    return new FishRetrieveResult({
      holdRatio: this.#resolveHoldRatio(rodPullResult),
      playerPullPressureKg: this.#resolvePlayerPullPressure(rodPullResult),
      fishPassiveKg: frame.fishPassiveKg,
      fishActiveKg: frame.fishActiveKg,
      fishOppositionKg: frame.fishOppositionKg,
      fishTensionKg: frame.fishTensionKg,
      rodHoldTensionCeilingMultiplier:
        frame.rodHoldTensionCeilingMultiplier,
      rodHoldTensionCeilingKg: frame.rodHoldTensionCeilingKg,
      rodHoldMaxKg: frame.rodHoldMaxKg,
      effectiveRodHoldKg: frame.effectiveRodHoldKg,
      rawPlayerHoldTensionKg: frame.rawPlayerHoldTensionKg,
      movableHoldTensionCapKg: frame.movableHoldTensionCapKg,
      movableHoldTensionCapRatio: tension.movableHoldTensionCapRatio,
      movableHoldTensionCapApplied: frame.movableHoldTensionCapApplied,
      fishCanMoveTowardPlayer: true,
      playerHoldTensionKg: frame.playerHoldTensionKg,
      totalTensionKg: frame.totalTensionKg,
      netForceKg: frame.netForceKg,
      fishWonForceKg: dragFrame.fishWonForceKg,
      fishWonRadialForceKg: dragFrame.fishWonRadialForceKg,
      fishWonYForceKg: dragFrame.fishWonYForceKg,
      radialAwayRatio: dragFrame.radialAwayRatio,
      yAwayRatio: dragFrame.yAwayRatio,
      dragBlockedForceKg: dragFrame.dragBlockedForceKg,
      radialEscapeForceKg: dragFrame.radialEscapeForceKg,
      radialSpeedPxPerSec: dragFrame.radialSpeedPxPerSec,
      finalRadialSpeedPxPerSec: dragFrame.finalRadialSpeedPxPerSec,
      outwardRadialSpeedPxPerSec:
        dragFrame.outwardRadialSpeedPxPerSec,
      tangentSpeedPxPerSec: dragFrame.tangentSpeedPxPerSec,
      excessYForceKg: dragFrame.excessYForceKg,
      yEscapeForceKg: dragFrame.yEscapeForceKg,
      shouldSlipDrag: dragFrame.shouldSlipDrag,
      speedMps: frame.speedMps,
      towardPlayerSpeedMps: frame.towardPlayerSpeedMps,
      awaySpeedMps: frame.awaySpeedMps,
      desiredMoveMeters,
      movementControlRatio,
      movementBlocked,
      balanceState,
      actualSlackMeters,
      lineTaut,
    });
  }

  reset() {
  }

  #resolveWaterConfig() {
    const source = this.#configSource;
    const water = source?.getWaterConfig?.() || source?.water || {};
    return {
      tautBodyResistancePerKg: nonNegativeFiniteOr(
        water.tautBodyResistancePerKg,
        0.2,
      ),
      motionResistance: nonNegativeFiniteOr(water.motionResistance, 1000),
      speedMultiplier: nonNegativeFiniteOr(water.speedMultiplier, 64),
    };
  }

  #resolveTensionConfig() {
    const source = this.#configSource;
    const tension = source?.getFightTensionConfig?.() || source?.tension || {};
    return {
      movableHoldTensionCapRatio: nonNegativeFiniteOr(
        tension.movableHoldTensionCapRatio,
        1,
      ),
    };
  }

  #resolveRodHoldConfig() {
    const source = this.#configSource;
    const rodHold = source?.getRodHoldConfig?.() || source?.rodHold || {};
    return {
      tensionCeilingMultiplier: nonNegativeFiniteOr(
        rodHold.tensionCeilingMultiplier,
        1,
      ),
    };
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
