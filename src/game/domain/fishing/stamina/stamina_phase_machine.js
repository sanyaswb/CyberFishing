import { StaminaDrainCalculator } from "./stamina_drain_calculator.js";
import { StaminaPressureResolver } from "./stamina_pressure_resolver.js";
import { StaminaRegenCalculator } from "./stamina_regen_calculator.js";
import { StaminaTransitionResolver } from "./stamina_transition_resolver.js";
import { clampUnitFinite, nonNegativeOr } from "../../../../engine/math/number_normalization.js";

export class StaminaPhaseMachine {
  #pressureResolver;
  #drainCalculator;
  #regenCalculator;
  #transitionResolver;
  #staminaRecoveryFromExhaustionActive = false;
  #staminaNoInputElapsedMs = 0;
  // Spec 192: producer-owned frame and scratch inputs, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #pressureIn = {
    rodHoldKg: 0,
    reelHoldKg: 0,
    controlKg: 0,
    controlExhausted: false,
    fishLateralContext: null,
    controlDirectionX: 0,
    config: null,
  };
  #drainIn = {
    playerStaminaPressureKg: 0,
    fishStaminaResistanceKg: 0,
    pressureThresholdKg: 0.01,
    baseDrainPerSecond: 0,
    dtSec: 0,
    config: null,
  };
  #regenIn = {
    recoveryAllowed: false,
    playerFatigueProgress: 0,
    lineAngleDeg: 0,
    baseRegenPerSecond: 0,
    dtSec: 0,
    config: null,
  };
  #transitionIn = {
    phase: "stamina",
    currentStamina: 0,
    maxStamina: 1,
    playerFatigueProgress: 0,
    controlExhausted: false,
    staminaNoInputRecoveryReady: false,
    recoveryTrigger: "none",
    staminaRecoveryFromExhaustionActive: false,
    config: null,
  };
  #frame = {
    source: "simplified_stamina_model",
    staminaModelMode: "simplified",
    phase: "stamina",
    nextPhase: "stamina",
    staminaMode: "idle",
    staminaBefore: 0,
    staminaAfter: 0,
    staminaDelta: 0,
    currentStamina: 0,
    maxStamina: 1,
    playerStaminaPressureKg: 0,
    fishStaminaResistanceKg: 0,
    pressureThresholdKg: 0.01,
    pressureActive: false,
    drainPerSecond: 0,
    staminaDrain: 0,
    regenPerSecond: 0,
    staminaRegen: 0,
    playerAdvantageRatio: 0,
    clampedAdvantageRatio: 0,
    drainMultiplier: 0,
    lateralEdgeRatio: 0,
    fishSide: "center",
    expectedControlDirectionToCenter: 0,
    holdDrainMultiplier: 1,
    controlDrainMultiplier: 0,
    controlCenteringFactor: 0,
    controlDirectionState: "neutral",
    rodHoldStaminaPressureKg: 0,
    reelHoldStaminaPressureKg: 0,
    controlStaminaPressureKg: 0,
    angleRegenMultiplier: 1,
    fatigueRegenMultiplier: 1,
    playerFatigueProgress: 0,
    playerFatigueFull: false,
    rawStaminaInputActive: false,
    staminaNoInputElapsedMs: 0,
    staminaNoInputTimeoutMs: 5000,
    staminaNoInputRecoveryReady: false,
    staminaRecoveryTrigger: "none",
    transitionReason: "none",
    phaseReturnThreshold: 0,
    staminaRecoveryFromExhaustionActive: false,
  };

  constructor({
    pressureResolver = new StaminaPressureResolver(),
    drainCalculator = new StaminaDrainCalculator(),
    regenCalculator = new StaminaRegenCalculator(),
    transitionResolver = new StaminaTransitionResolver(),
  } = {}) {
    this.#pressureResolver = pressureResolver;
    this.#drainCalculator = drainCalculator;
    this.#regenCalculator = regenCalculator;
    this.#transitionResolver = transitionResolver;
  }

  reset() {
    this.#staminaRecoveryFromExhaustionActive = false;
    this.#staminaNoInputElapsedMs = 0;
  }

  createFrame({
    phase = "stamina",
    currentStamina = 0,
    maxStamina = 1,
    rodHoldKg = 0,
    reelHoldKg = 0,
    controlKg = 0,
    controlExhausted = false,
    fishLateralContext = null,
    controlDirectionX = 0,
    rawStaminaInputActive = false,
    fishStaminaResistanceKg = 0,
    playerFatigueProgress = 0,
    lineAngleDeg = 0,
    dtSec = 0,
    config = null,
  } = {}) {
    const resolvedPhase = phase === "exhaustion"
      ? "exhaustion"
      : phase === "stamina" || !phase
        ? "stamina"
        : String(phase).trim().toLowerCase() === "exhaustion"
          ? "exhaustion"
          : "stamina";
    const mechanics = config || this.#emptyObject;
    const pressureConfig = mechanics.pressure || this.#emptyObject;
    const drainConfig = mechanics.drain || this.#emptyObject;
    const regenConfig = mechanics.regen || this.#emptyObject;

    const pIn = this.#pressureIn;
    pIn.rodHoldKg = rodHoldKg;
    pIn.reelHoldKg = reelHoldKg;
    pIn.controlKg = controlKg;
    pIn.controlExhausted = controlExhausted;
    pIn.fishLateralContext = fishLateralContext || this.#emptyObject;
    pIn.controlDirectionX = controlDirectionX;
    pIn.config = pressureConfig;
    const pressureFrame = this.#pressureResolver.resolve(pIn);

    const pressureThresholdKg = nonNegativeOr(pressureConfig.thresholdKg, 0.01);
    const playerFatigue = clampUnitFinite(playerFatigueProgress);
    const playerFatigueFull = playerFatigue >= 1;

    const inactivityCfg = regenConfig.afterExhaustion?.inactivityRecovery || this.#emptyObject;
    const inactivityEnabled = inactivityCfg.enabled === true;
    const noInputTimeoutMs = nonNegativeOr(inactivityCfg.noInputTimeoutMs, 5000);
    if (resolvedPhase !== "exhaustion" || rawStaminaInputActive === true) {
      this.#staminaNoInputElapsedMs = 0;
    } else {
      this.#staminaNoInputElapsedMs += nonNegativeOr(dtSec) * 1000;
    }
    const noInputRecoveryReady =
      inactivityEnabled && this.#staminaNoInputElapsedMs >= noInputTimeoutMs;

    const recoveryTrigger = playerFatigueFull
      ? "fatigue_full"
      : controlExhausted === true
        ? "control_exhausted"
        : noInputRecoveryReady
          ? "no_input_timeout"
          : this.#staminaRecoveryFromExhaustionActive
            ? "already_recovering"
            : "none";
    const recoveryFromExhaustionAllowed = recoveryTrigger !== "none";
    const pressureActive = pressureFrame.playerStaminaPressureKg > pressureThresholdKg;
    const beforeExhaustion = regenConfig.beforeExhaustion || this.#emptyObject;
    const afterExhaustion = regenConfig.afterExhaustion || this.#emptyObject;
    const canDrain =
      resolvedPhase === "stamina" &&
      pressureActive &&
      !playerFatigueFull;
    const recoveryAllowed =
      canDrain
        ? false
        : resolvedPhase === "stamina"
          ? (
              (beforeExhaustion.immediateOnNoPressure !== false && !pressureActive) ||
              (beforeExhaustion.allowWhenPlayerFatigueFull !== false && playerFatigueFull)
            )
          : (
              (afterExhaustion.allowOnlyWhenPlayerFatigueFull !== false && recoveryFromExhaustionAllowed) ||
              this.#staminaRecoveryFromExhaustionActive
            );

    const dIn = this.#drainIn;
    dIn.playerStaminaPressureKg = pressureFrame.playerStaminaPressureKg;
    dIn.fishStaminaResistanceKg = fishStaminaResistanceKg;
    dIn.pressureThresholdKg = pressureThresholdKg;
    dIn.baseDrainPerSecond = drainConfig.baseDrainPerSecond;
    dIn.dtSec = dtSec;
    dIn.config = drainConfig;
    const drainFrame = this.#drainCalculator.calculate(dIn);

    const rIn = this.#regenIn;
    rIn.recoveryAllowed = recoveryAllowed;
    rIn.playerFatigueProgress = playerFatigue;
    rIn.lineAngleDeg = lineAngleDeg;
    rIn.baseRegenPerSecond = regenConfig.baseRegenPerSecond;
    rIn.dtSec = dtSec;
    rIn.config = regenConfig;
    const regenFrame = this.#regenCalculator.calculate(rIn);

    const staminaBefore = nonNegativeOr(currentStamina);
    const max = Math.max(0.001, nonNegativeOr(maxStamina, 1));
    const staminaMode = canDrain && drainFrame.shouldDrain
      ? "drain"
      : regenFrame.shouldRegen
        ? "regen"
        : "idle";
    const staminaDelta =
      staminaMode === "drain"
        ? -drainFrame.staminaDrain
        : staminaMode === "regen"
          ? regenFrame.staminaRegen
          : 0;
    const staminaAfter = Math.max(0, Math.min(max, staminaBefore + staminaDelta));

    const tIn = this.#transitionIn;
    tIn.phase = resolvedPhase;
    tIn.currentStamina = staminaAfter;
    tIn.maxStamina = max;
    tIn.playerFatigueProgress = playerFatigue;
    tIn.controlExhausted = controlExhausted;
    tIn.staminaNoInputRecoveryReady = noInputRecoveryReady;
    tIn.recoveryTrigger = recoveryTrigger;
    tIn.staminaRecoveryFromExhaustionActive =
      this.#staminaRecoveryFromExhaustionActive || staminaMode === "regen";
    tIn.config = mechanics;
    const transitionFrame = this.#transitionResolver.resolve(tIn);
    this.#staminaRecoveryFromExhaustionActive =
      transitionFrame.staminaRecoveryFromExhaustionActive === true;

    const out = this.#frame;
    out.phase = resolvedPhase;
    out.nextPhase = transitionFrame.nextPhase;
    out.staminaMode = staminaMode;
    out.staminaBefore = staminaBefore;
    out.staminaAfter = staminaAfter;
    out.staminaDelta = staminaDelta;
    out.currentStamina = staminaBefore;
    out.maxStamina = max;
    out.playerStaminaPressureKg = pressureFrame.playerStaminaPressureKg;
    out.fishStaminaResistanceKg = nonNegativeOr(fishStaminaResistanceKg);
    out.pressureThresholdKg = pressureThresholdKg;
    out.pressureActive = pressureActive;
    out.drainPerSecond = staminaMode === "drain" ? drainFrame.drainPerSecond : 0;
    out.staminaDrain = staminaMode === "drain" ? drainFrame.staminaDrain : 0;
    out.regenPerSecond = staminaMode === "regen" ? regenFrame.regenPerSecond : 0;
    out.staminaRegen = staminaMode === "regen" ? regenFrame.staminaRegen : 0;
    out.playerAdvantageRatio = drainFrame.playerAdvantageRatio;
    out.clampedAdvantageRatio = drainFrame.clampedAdvantageRatio;
    out.drainMultiplier = drainFrame.drainMultiplier;
    out.lateralEdgeRatio = pressureFrame.lateralEdgeRatio;
    out.fishSide = pressureFrame.fishSide;
    out.expectedControlDirectionToCenter = pressureFrame.expectedControlDirectionToCenter;
    out.holdDrainMultiplier = pressureFrame.holdDrainMultiplier;
    out.controlDrainMultiplier = pressureFrame.controlDrainMultiplier;
    out.controlCenteringFactor = pressureFrame.controlCenteringFactor;
    out.controlDirectionState = pressureFrame.controlDirectionState;
    out.rodHoldStaminaPressureKg = pressureFrame.rodHoldStaminaPressureKg;
    out.reelHoldStaminaPressureKg = pressureFrame.reelHoldStaminaPressureKg;
    out.controlStaminaPressureKg = pressureFrame.controlStaminaPressureKg;
    out.angleRegenMultiplier = regenFrame.angleRegenMultiplier;
    out.fatigueRegenMultiplier = regenFrame.fatigueRegenMultiplier;
    out.playerFatigueProgress = playerFatigue;
    out.playerFatigueFull = playerFatigueFull;
    out.rawStaminaInputActive = rawStaminaInputActive === true;
    out.staminaNoInputElapsedMs = this.#staminaNoInputElapsedMs;
    out.staminaNoInputTimeoutMs = noInputTimeoutMs;
    out.staminaNoInputRecoveryReady = noInputRecoveryReady;
    out.staminaRecoveryTrigger = recoveryTrigger;
    out.transitionReason = transitionFrame.transitionReason;
    out.phaseReturnThreshold = transitionFrame.phaseReturnThreshold;
    out.staminaRecoveryFromExhaustionActive = this.#staminaRecoveryFromExhaustionActive;
    return out;
  }
}
