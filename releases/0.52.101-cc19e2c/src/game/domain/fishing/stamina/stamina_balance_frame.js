import { ActiveEnduranceDrainCalculator } from "./active_endurance_drain_calculator.js";
import { PassiveEnduranceDrainCalculator } from "./passive_endurance_drain_calculator.js";
import { StaminaPhaseMachine } from "./stamina_phase_machine.js";
import { clampUnitFinite, nonNegativeOr } from "../../../../engine/math/number_normalization.js";

// Spec 192: create() writes one record owned by this frame and returns it every step (no new object per step). The
// record is valid until the next create(); a reader that keeps values longer copies them.
export class StaminaBalanceFrame {
  #phaseMachine;
  #activeEnduranceDrainCalculator;
  #passiveEnduranceDrainCalculator;
  #elapsedMs = 0;
  #frame = {};
  #angleMultiplier = { lineAngleDeg: 0, angleRegenMultiplier: 1 };

  constructor({
    phaseMachine = new StaminaPhaseMachine(),
    activeEnduranceDrainCalculator = new ActiveEnduranceDrainCalculator(),
    passiveEnduranceDrainCalculator = new PassiveEnduranceDrainCalculator(),
  } = {}) {
    this.#phaseMachine = phaseMachine;
    this.#activeEnduranceDrainCalculator = activeEnduranceDrainCalculator;
    this.#passiveEnduranceDrainCalculator = passiveEnduranceDrainCalculator;
  }

  create({
    phase = "stamina",
    playerIsPulling = false,
    fishTensionKg = 0,
    appliedRodHoldKg = 0,
    appliedReelHoldKg = 0,
    appliedControlKg = 0,
    playerPressureControlExhausted = false,
    playerFatigueProgress = 0,
    weakestTackleLimitKg = 0,
    weakestTackleLimitComponent = null,
    weakestTackleLimitCandidates = null,
    currentStamina = null,
    maxStamina = null,
    lineAngleDeg = 0,
    fishLateralContext = {},
    controlDirectionX = 0,
    rawStaminaInputActive = false,
    fishStaminaResistanceKg = 0,
    isLineFullyExtended = false,
    fishWonRadialForceKg = 0,
    dragBlockedForceKg = 0,
    lineTaut = false,
    lineTautRatio = null,
    fishBehaviorName = "unknown",
    shouldSlipDrag = false,
    hardLineLimit = false,
    currentExhaustion = null,
    maxEndurance = null,
    dtSec = 0,
    nowMs = null,
    config = {},
  } = {}) {
    const dt = nonNegativeOr(dtSec);
    const resolvedNowMs = this.#resolveNowMs({ nowMs, dtSec: dt });
    const mechanics = config || {};
    const resolvedPhase = this.#normalizePhase(phase);
    const physicalAppliedRodHoldKg = nonNegativeOr(appliedRodHoldKg);
    const physicalAppliedReelHoldKg = nonNegativeOr(appliedReelHoldKg);
    const physicalAppliedControlKg = nonNegativeOr(appliedControlKg);
    const controlExhausted = playerPressureControlExhausted === true;
    const frameMaxStamina = nonNegativeOr(maxStamina, 1);
    const frameCurrentStamina =
      currentStamina === null || currentStamina === undefined
        ? frameMaxStamina
        : nonNegativeOr(currentStamina, frameMaxStamina);
    const staminaModel = this.#phaseMachine.createFrame({
      phase: resolvedPhase,
      currentStamina: frameCurrentStamina,
      maxStamina: frameMaxStamina,
      rodHoldKg: physicalAppliedRodHoldKg,
      reelHoldKg: physicalAppliedReelHoldKg,
      controlKg: physicalAppliedControlKg,
      controlExhausted,
      fishLateralContext,
      controlDirectionX,
      rawStaminaInputActive,
      fishStaminaResistanceKg,
      playerFatigueProgress,
      lineAngleDeg,
      dtSec: dt,
      config: mechanics,
    });
    const activeEnduranceRatio =
      staminaModel.pressureActive && !controlExhausted
        ? staminaModel.drainMultiplier
        : 0;
    const activeEndurance = this.#activeEnduranceDrainCalculator.calculate({
      activePressureRatio: activeEnduranceRatio,
      dtSec: dt,
      config: mechanics.enduranceDrain?.active || {},
    });
    const passiveEndurance =
      this.#passiveEnduranceDrainCalculator.calculate({
        fishWonRadialForceKg,
        dragBlockedForceKg,
        lineTaut,
        lineTautRatio,
        fishBehaviorName,
        weakestTackleLimitKg,
        dtSec: dt,
        config: mechanics.enduranceDrain?.passive || {},
      });
    const totalEnduranceDrain =
      activeEndurance.activeEnduranceDrain +
      passiveEndurance.passiveEnduranceDrain;
    const totalEnduranceDrainPerSecond =
      activeEndurance.activeEnduranceDrainPerSecond +
      passiveEndurance.passiveEnduranceDrainPerSecond;
    const enduranceTotalDrainRatio = clampUnitFinite(
      activeEndurance.activeEnduranceDrainRatio +
        passiveEndurance.passiveEnduranceDrainRatio,
    );
    const frameMaxEndurance = nonNegativeOr(maxEndurance);
    const frameCurrentExhaustion =
      currentExhaustion === null || currentExhaustion === undefined
        ? frameMaxEndurance
        : nonNegativeOr(currentExhaustion, frameMaxEndurance);
    const frameEnduranceProgress = frameMaxEndurance > 0
      ? clampUnitFinite(1 - frameCurrentExhaustion / frameMaxEndurance)
      : 0;
    const netStaminaChange = staminaModel.staminaDelta;
    const netStaminaPerSecond = dt > 0 ? netStaminaChange / dt : 0;
    const rawAppliedPlayerPressureKg =
      physicalAppliedRodHoldKg +
      physicalAppliedReelHoldKg +
      physicalAppliedControlKg;

    const frame = this.#frame;
    frame.source = "stamina_balance_frame";
    frame.staminaModelSource = "simplified_stamina_model";
    frame.staminaModelMode = "simplified";
    frame.phase = resolvedPhase;
    frame.staminaPhase = resolvedPhase;
    frame.framePhase = resolvedPhase;
    frame.nextPhase = staminaModel.nextPhase;
    frame.staminaMode = staminaModel.staminaMode;
    frame.staminaTransitionReason = staminaModel.transitionReason;
    frame.staminaRecoveryFromExhaustionActive = staminaModel.staminaRecoveryFromExhaustionActive;
    frame.rawStaminaInputActive = staminaModel.rawStaminaInputActive;
    frame.staminaNoInputElapsedMs = staminaModel.staminaNoInputElapsedMs;
    frame.staminaNoInputTimeoutMs = staminaModel.staminaNoInputTimeoutMs;
    frame.staminaNoInputRecoveryReady = staminaModel.staminaNoInputRecoveryReady;
    frame.staminaRecoveryTrigger = staminaModel.staminaRecoveryTrigger;
    frame.staminaPhaseReturnThreshold = staminaModel.phaseReturnThreshold;
    frame.staminaBefore = staminaModel.staminaBefore;
    frame.staminaAfter = staminaModel.staminaAfter;
    frame.staminaDelta = staminaModel.staminaDelta;
    frame.frameCurrentExhaustion = frameCurrentExhaustion;
    frame.frameMaxEndurance = frameMaxEndurance;
    frame.frameEnduranceProgress = frameEnduranceProgress;
    frame.playerIsPulling = !!playerIsPulling;
    frame.playerPowerIsPulling = !!playerIsPulling;
    frame.fishTensionKg = nonNegativeOr(fishTensionKg);
    frame.appliedRodHoldKg = physicalAppliedRodHoldKg;
    frame.appliedReelHoldKg = physicalAppliedReelHoldKg;
    frame.appliedControlKg = physicalAppliedControlKg;
    frame.controlRodHoldKg = controlExhausted ? 0 : physicalAppliedRodHoldKg;
    frame.controlAppliedRodHoldKg = controlExhausted ? 0 : physicalAppliedRodHoldKg;
    frame.controlAppliedReelHoldKg = controlExhausted ? 0 : physicalAppliedReelHoldKg;
    frame.controlAppliedControlKg = controlExhausted ? 0 : physicalAppliedControlKg;
    frame.physicalAppliedRodHoldKg = physicalAppliedRodHoldKg;
    frame.physicalAppliedReelHoldKg = physicalAppliedReelHoldKg;
    frame.physicalAppliedControlKg = physicalAppliedControlKg;
    frame.physicalAppliedPlayerPressureKg = rawAppliedPlayerPressureKg;
    frame.playerPressureControlExhausted = controlExhausted;
    frame.budgetedRodHoldKg = physicalAppliedRodHoldKg;
    frame.budgetedReelHoldKg = physicalAppliedReelHoldKg;
    frame.budgetedControlKg = physicalAppliedControlKg;
    frame.weakestTackleLimitKg = nonNegativeOr(weakestTackleLimitKg);
    frame.lineAngleDeg = staminaModel.lineAngleDeg ?? nonNegativeOr(lineAngleDeg);
    frame.isLineFullyExtended = !!isLineFullyExtended;
    frame.fishWonRadialForceKg = passiveEndurance.fishWonRadialForceKg;
    frame.dragBlockedForceKg = passiveEndurance.dragBlockedForceKg;
    frame.lineTaut = passiveEndurance.lineTaut;
    frame.lineTautRatio = passiveEndurance.lineTautRatio;
    frame.rawLineTautRatio = passiveEndurance.rawLineTautRatio;
    frame.fishBehaviorName = passiveEndurance.fishBehaviorName;
    frame.shouldSlipDrag = !!shouldSlipDrag;
    frame.hardLineLimit = !!hardLineLimit;
    frame.dtSec = dt;
    frame.nowMs = resolvedNowMs;
    frame.playerStaminaPressureKg = staminaModel.playerStaminaPressureKg;
    frame.fishStaminaResistanceKg = staminaModel.fishStaminaResistanceKg;
    frame.playerAdvantageRatio = staminaModel.playerAdvantageRatio;
    frame.clampedAdvantageRatio = staminaModel.clampedAdvantageRatio;
    frame.staminaDrainMultiplier = staminaModel.drainMultiplier;
    frame.lateralEdgeRatio = staminaModel.lateralEdgeRatio;
    frame.holdStaminaDrainMultiplier = staminaModel.holdDrainMultiplier;
    frame.controlStaminaDrainMultiplier = staminaModel.controlDrainMultiplier;
    frame.controlCenteringFactor = staminaModel.controlCenteringFactor;
    frame.controlDirectionState = staminaModel.controlDirectionState;
    frame.rodHoldStaminaPressureKg = staminaModel.rodHoldStaminaPressureKg;
    frame.reelHoldStaminaPressureKg = staminaModel.reelHoldStaminaPressureKg;
    frame.controlStaminaPressureKg = staminaModel.controlStaminaPressureKg;
    frame.fatigueRegenMultiplier = staminaModel.fatigueRegenMultiplier;
    frame.playerFatigueProgress = staminaModel.playerFatigueProgress;
    frame.playerFatigueFull = staminaModel.playerFatigueFull;
    frame.lateralStaminaWeight = staminaModel.controlDrainMultiplier;
    frame.rawAppliedPlayerPressureKg = rawAppliedPlayerPressureKg;
    frame.availablePlayerPressureKg = Math.max(
      0,
      nonNegativeOr(weakestTackleLimitKg) - nonNegativeOr(fishTensionKg),
    );
    frame.usedPlayerPressureKg = staminaModel.playerStaminaPressureKg;
    frame.activeDrainRatio = staminaModel.playerAdvantageRatio;
    frame.curvedActiveDrainRatio = staminaModel.clampedAdvantageRatio;
    frame.activeDrainPerSecond = staminaModel.drainPerSecond;
    frame.activeStaminaDrain = staminaModel.staminaDrain;
    frame.passiveStaminaRegen = staminaModel.staminaRegen;
    frame.passiveStaminaRegenPerSecond = staminaModel.regenPerSecond;
    frame.staminaPassiveRegenPerSecond = staminaModel.regenPerSecond;
    frame.angleRegenMultiplier = staminaModel.angleRegenMultiplier;
    frame.staminaAngleRegenMultiplier = staminaModel.angleRegenMultiplier;
    frame.regenDelayActive = false;
    frame.staminaRegenDelayActive = false;
    frame.staminaPressureThresholdKg = staminaModel.pressureThresholdKg;
    frame.staminaPressureActive = staminaModel.pressureActive;
    frame.netStaminaChange = netStaminaChange;
    frame.netStaminaPerSecond = netStaminaPerSecond;
    frame.rawNetStaminaChange = netStaminaChange;
    frame.activeEnduranceDrainRatio = activeEndurance.activeEnduranceDrainRatio;
    frame.enduranceActiveDrainRatio = activeEndurance.activeEnduranceDrainRatio;
    frame.activeEnduranceDrainPerSecond = activeEndurance.activeEnduranceDrainPerSecond;
    frame.activeEnduranceDrain = activeEndurance.activeEnduranceDrain;
    frame.passiveEnduranceDrainRatio = passiveEndurance.passiveEnduranceDrainRatio;
    frame.endurancePassiveDrainRatio = passiveEndurance.passiveEnduranceDrainRatio;
    frame.passiveEnduranceDrainPerSecond = passiveEndurance.passiveEnduranceDrainPerSecond;
    frame.passiveEnduranceDrain = passiveEndurance.passiveEnduranceDrain;
    frame.totalEnduranceDrain = totalEnduranceDrain;
    frame.totalEnduranceDrainPerSecond = totalEnduranceDrainPerSecond;
    frame.enduranceTotalDrain = totalEnduranceDrain;
    frame.enduranceTotalDrainPerSecond = totalEnduranceDrainPerSecond;
    frame.enduranceTotalDrainRatio = enduranceTotalDrainRatio;
    frame.enduranceFishEffortRatio = passiveEndurance.fishEffortRatio;
    frame.enduranceResistanceRatio = passiveEndurance.resistanceRatio;
    frame.enduranceLineTautRatio = passiveEndurance.lineTautRatio;
    frame.enduranceBehaviorName = passiveEndurance.fishBehaviorName;
    frame.enduranceBehaviorMultiplier = passiveEndurance.behaviorMultiplier;
    frame.passiveDrainEnabled = false;
    frame.passiveDrainRatio = 0;
    frame.passiveDrainPerSecond = 0;
    frame.passiveStaminaDrain = 0;
    frame.totalStaminaDrain = staminaModel.staminaDrain;
    frame.totalStaminaDrainPerSecond = staminaModel.drainPerSecond;
    frame.angleRecoveryRatio = 0;
    frame.angleRegenPerSecond = staminaModel.regenPerSecond;
    frame.angleStaminaRegen = staminaModel.staminaRegen;
    frame.allowStaminaRegenWhilePulling = false;
    frame.regenBlockedByPull = false;
    frame.budgetOverflowWarning = false;
    frame.budgetOverflow = false;
    frame.budgetScale = 1;
    frame.activeDrain = staminaModel;
    frame.passiveRegen = staminaModel;
    frame.activeEndurance = activeEndurance;
    frame.passiveEndurance = passiveEndurance;
    frame.angleMultiplier = this.#writeAngleMultiplier(
      staminaModel.lineAngleDeg ?? nonNegativeOr(lineAngleDeg),
      staminaModel.angleRegenMultiplier,
    );
    frame.angleStressRatio = 0;
    frame.staminaPressureRatio = staminaModel.playerAdvantageRatio;
    // The weakest tackle part of this step (FightStaminaFrameBuilder used to add these by a spread copy).
    frame.weakestTackleLimitComponent = weakestTackleLimitComponent;
    frame.weakestTackleLimitCandidates = weakestTackleLimitCandidates;
    return frame;
  }

  #writeAngleMultiplier(lineAngleDeg, angleRegenMultiplier) {
    const target = this.#angleMultiplier;
    target.lineAngleDeg = lineAngleDeg;
    target.angleRegenMultiplier = angleRegenMultiplier;
    return target;
  }

  #resolveNowMs({ nowMs, dtSec }) {
    const explicit = Number(nowMs);
    if (Number.isFinite(explicit) && explicit >= 0) {
      this.#elapsedMs = explicit;
      return explicit;
    }
    this.#elapsedMs += nonNegativeOr(dtSec) * 1000;
    return this.#elapsedMs;
  }

  #normalizePhase(value) {
    const text = String(value || "stamina").trim().toLowerCase();
    return text === "exhaustion" ? "exhaustion" : "stamina";
  }
}
