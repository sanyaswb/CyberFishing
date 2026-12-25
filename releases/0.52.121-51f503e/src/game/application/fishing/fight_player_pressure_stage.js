import { PlayerForceBudgetAllocator } from "../../domain/fishing/player_force_budget_allocator.js";
import { PlayerPressureFatigueCalculator } from "../../domain/fishing/player_pressure/player_pressure_fatigue_calculator.js";
import { PlayerPressureFatigueSourceResolver } from "../../domain/fishing/player_pressure/player_pressure_fatigue_source_resolver.js";
import { PlayerPressureFatigueState } from "../../domain/fishing/player_pressure/player_pressure_fatigue_state.js";
import { PlayerPressureGainResolver } from "../../domain/fishing/player_pressure/player_pressure_gain_resolver.js";
import { PlayerReelFatigueSession } from "../../domain/fishing/player_pressure/player_reel_fatigue_session.js";
import { PlayerTensionBuildRateResolver } from "../../domain/fishing/player_pressure/player_tension_build_rate_resolver.js";
import { clampUnitFinite, nonNegativeOr } from "../../../engine/math/number_normalization.js";

// Fight pipeline stages resolve_player_force_budget .. update_player_pressure_fatigue: the player's force budget,
// pressure gain, tension build rate and the pressure/reel fatigue that the orchestrator applies each step.
// Owns the fatigue state of one fight session; reset() starts it again.
export class FightPlayerPressureStage {
  #playerForceBudgetAllocator = new PlayerForceBudgetAllocator();
  #playerPressureGainResolver = new PlayerPressureGainResolver();
  #playerTensionBuildRateResolver = new PlayerTensionBuildRateResolver();
  #playerPressureFatigueCalculator = new PlayerPressureFatigueCalculator();
  #playerPressureFatigueSourceResolver = new PlayerPressureFatigueSourceResolver();
  #playerPressureFatigueState = new PlayerPressureFatigueState();
  #playerReelFatigueSession = new PlayerReelFatigueSession();
  #config;
  #physicsConfig;
  // Spec 192: producer-owned stage records and scratch inputs, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #holdAction = { active: false, ratio: 0, source: "none" };
  #controlAction = { active: false, directionX: 0, inputRatio: 0, source: "none" };
  #budgetIn = {
    rodLimitKg: 0,
    fishTensionKg: 0,
    holdAction: null,
    controlAction: null,
    controlEligibility: null,
    config: null,
  };
  #gainIn = {
    holdActive: false,
    controlActive: false,
    holdForceKg: 0,
    controlForceKg: 0,
    controlInputRatio: 0,
    config: null,
  };
  #buildRateIn = {
    holdActive: false,
    controlActive: false,
    holdForceKg: 0,
    controlForceKg: 0,
    holdInputRatio: 0,
    controlInputRatio: 0,
    config: null,
  };
  #fatigueSourceIn = {
    reelHoldActive: false,
    reelHoldSessionActive: false,
    rodHoldActive: false,
    controlActive: false,
    effectivePressureKg: 0,
    config: null,
  };
  #reelSessionIn = {
    playerHoldActive: false,
    reelHoldEngagedThisFrame: false,
    fightActive: true,
  };
  #fatigueCalcIn = {
    state: null,
    dtSec: 0,
    pressureKg: 0,
    sourceResult: null,
    sourceActive: false,
    sourceMode: null,
    sourceReason: null,
    config: null,
  };
  #appChannels = { rodHold: true, rodControl: true };
  #updateChannels = { rodHold: true, rodControl: true };
  #fatigueAppFrame = {};
  #fatigueFrame = {};

  constructor({ config, physicsConfig }) {
    this.#config = config;
    this.#physicsConfig = physicsConfig;
    this.#fatigueCalcIn.state = this.#playerPressureFatigueState;
  }

  resolvePlayerForceBudget({
    fightInput,
    forceData,
    rodLimitKg,
    physics,
    rodControlIntent,
  }) {
    const config =
      this.#physicsConfig.getPlayerForceBudgetConfig() ||
      physics?.fight?.playerForceBudget ||
      this.#config?.physics?.fight?.playerForceBudget ||
      this.#emptyObject;
    const actions = fightInput?.fightActions || this.#emptyObject;
    let holdAction = actions.hold;
    if (holdAction?.active !== true) {
      holdAction = this.#holdAction;
      holdAction.active = !!fightInput?.isPulling;
      holdAction.ratio = fightInput?.isPulling ? 1 : 0;
      holdAction.source = fightInput?.isPulling ? "legacy" : "none";
    }
    let controlAction = actions.lateralControl;
    if (controlAction?.active !== true) {
      controlAction = this.#controlAction;
      controlAction.active = !!fightInput?.rodControlActive;
      controlAction.directionX = fightInput?.rodControlDirectionX || 0;
      controlAction.inputRatio = Math.max(
        0,
        Math.min(1, Number(fightInput?.rodControlInputRatio) || 0),
      );
      controlAction.source = fightInput?.rodControlActive ? "legacy" : "none";
    }

    const bIn = this.#budgetIn;
    bIn.rodLimitKg = rodLimitKg;
    bIn.fishTensionKg = forceData?.fishTensionKg;
    bIn.holdAction = holdAction;
    bIn.controlAction = controlAction;
    bIn.controlEligibility = rodControlIntent;
    bIn.config = config;
    return this.#playerForceBudgetAllocator.resolve(bIn);
  }

  resolvePlayerPressureGain({ playerForceBudget, physics } = {}) {
    const config = this.#resolvePlayerPressureGainConfig(physics);
    const gIn = this.#gainIn;
    gIn.holdActive = playerForceBudget?.holdActive === true;
    gIn.controlActive = playerForceBudget?.controlActive === true;
    gIn.holdForceKg = playerForceBudget?.holdBudgetKg;
    gIn.controlForceKg = playerForceBudget?.controlBudgetKg;
    gIn.controlInputRatio = playerForceBudget?.controlInputRatio;
    gIn.config = config;
    return this.#playerPressureGainResolver.resolve(gIn);
  }

  #resolvePlayerPressureGainConfig(physics) {
    return (
      this.#physicsConfig.getPlayerPressureGainConfig() ||
      physics?.fight?.playerPressureGain ||
      this.#config?.physics?.fight?.playerPressureGain ||
      this.#emptyObject
    );
  }

  resolvePlayerTensionBuildRate({ playerForceBudget, physics } = {}) {
    const config = this.#resolvePlayerTensionBuildRateConfig(physics);
    const brIn = this.#buildRateIn;
    brIn.holdActive = playerForceBudget?.holdActive === true;
    brIn.controlActive = playerForceBudget?.controlActive === true;
    brIn.holdForceKg = playerForceBudget?.holdBudgetKg;
    brIn.controlForceKg = playerForceBudget?.controlBudgetKg;
    brIn.holdInputRatio = playerForceBudget?.holdActive === true ? 1 : 0;
    brIn.controlInputRatio = playerForceBudget?.controlInputRatio;
    brIn.config = config;
    return this.#playerTensionBuildRateResolver.resolve(brIn);
  }

  #resolvePlayerTensionBuildRateConfig(physics) {
    return (
      this.#physicsConfig.getPlayerTensionBuildRateConfig() ||
      physics?.fight?.playerTensionBuildRate ||
      this.#config?.physics?.fight?.playerTensionBuildRate ||
      this.#emptyObject
    );
  }

  resolvePlayerPressureFatigueSource({
    physics,
    recoverFrame,
    playerReelFatigueSession,
    rodPullResult,
    rodControlResult,
  } = {}) {
    const config = this.#resolvePlayerPressureFatigueConfig(physics);
    const effectivePressureKg =
      nonNegativeOr(rodPullResult?.forceKg) +
      nonNegativeOr(rodControlResult?.forceKg);
    const fsIn = this.#fatigueSourceIn;
    fsIn.reelHoldActive = recoverFrame?.holdReelRecover?.active === true;
    fsIn.reelHoldSessionActive = playerReelFatigueSession?.active === true;
    fsIn.rodHoldActive = rodPullResult?.active === true;
    fsIn.controlActive = rodControlResult?.canApply === true;
    fsIn.effectivePressureKg = effectivePressureKg;
    fsIn.config = config;
    return this.#playerPressureFatigueSourceResolver.resolve(fsIn);
  }

  updatePlayerReelFatigueSession({ recoverFrame } = {}) {
    const holdReelRecover = recoverFrame?.holdReelRecover || this.#emptyObject;
    const rsIn = this.#reelSessionIn;
    rsIn.playerHoldActive = holdReelRecover.playerHoldActive === true;
    rsIn.reelHoldEngagedThisFrame = holdReelRecover.engaged === true;
    rsIn.fightActive = true;
    return this.#playerReelFatigueSession.update(rsIn);
  }

  buildPlayerPressureFatigueApplicationFrame({ physics } = {}) {
    const config = this.#resolvePlayerPressureFatigueConfig(physics);
    const enabled = config.enabled === true;
    const state = this.#playerPressureFatigueState.toFrame() || this.#emptyObject;
    const efficiency = enabled ? clampUnitFinite(state.efficiency ?? 1) : 1;
    const threshold = enabled
      ? clampUnitFinite(
          state.controlBreakFatigueProgressThreshold ??
            state.controlBreakFatigueRatioThreshold ??
            0.9,
        )
      : 0;
    const channels = this.#writeChannels(config, this.#appChannels);
    const f = this.#fatigueAppFrame;
    f.source = "player_pressure_fatigue_application";
    f.enabled = enabled;
    f.efficiency = efficiency;
    f.appliedEfficiency = efficiency;
    f.pressureHoldMs = enabled ? nonNegativeOr(state.pressureHoldMs) : 0;
    f.holdElapsedMs = enabled ? nonNegativeOr(state.holdElapsedMs) : 0;
    f.recoveryIdleMs = enabled ? nonNegativeOr(state.recoveryIdleMs) : 0;
    f.recoveryState = enabled ? state.recoveryState || "full" : "disabled";
    f.stateName = enabled ? state.stateName || "idle" : "idle";
    f.sourceMode = enabled
      ? state.sourceMode || "reel_hold_session"
      : "reel_hold_session";
    f.sourceActive = enabled && state.sourceActive === true;
    f.sourceReason = enabled
      ? state.sourceReason || "reel_hold_session_inactive"
      : "disabled";
    f.pressureActive = enabled && state.pressureActive === true;
    f.pressureKg = enabled ? nonNegativeOr(state.pressureKg) : 0;
    f.fatigueRatio = enabled ? clampUnitFinite(1 - efficiency) : 0;
    f.fatigueProgress = enabled ? clampUnitFinite(state.fatigueProgress) : 0;
    f.graceElapsedMs = enabled ? nonNegativeOr(state.graceElapsedMs) : 0;
    f.graceDurationMs = enabled ? nonNegativeOr(state.graceDurationMs) : 0;
    f.graceRemainingMs = enabled ? nonNegativeOr(state.graceRemainingMs) : 0;
    f.fatigueElapsedMs = enabled ? nonNegativeOr(state.fatigueElapsedMs) : 0;
    f.fatigueDurationMs = enabled ? nonNegativeOr(state.fatigueDurationMs) : 0;
    f.fatigueRemainingMs = enabled ? nonNegativeOr(state.fatigueRemainingMs) : 0;
    f.recoveryDelayElapsedMs = enabled ? nonNegativeOr(state.recoveryDelayElapsedMs) : 0;
    f.recoveryDelayMs = enabled ? nonNegativeOr(state.recoveryDelayMs) : 0;
    f.recoveryDelayRemainingMs = enabled ? nonNegativeOr(state.recoveryDelayRemainingMs) : 0;
    f.recoveryProgress = enabled ? clampUnitFinite(state.recoveryProgress) : 0;
    f.recoveryRemainingMs = enabled ? nonNegativeOr(state.recoveryRemainingMs) : 0;
    f.controlBreakEnabled = enabled && state.controlBreakEnabled === true;
    f.isControlExhausted = enabled && state.isControlExhausted === true;
    f.controlBreakFatigueProgressThreshold = threshold;
    f.controlBreakFatigueRatioThreshold = threshold;
    f.controlBreakMinContinuousPressureMs = enabled
      ? nonNegativeOr(state.controlBreakMinContinuousPressureMs)
      : 0;
    f.channels = channels;
    return f;
  }

  updatePlayerPressureFatigueFrame({
    dtSec,
    physics,
    appliedFrame,
    sourceFrame,
    rodPullResult,
    rodControlResult,
  } = {}) {
    const config = this.#resolvePlayerPressureFatigueConfig(physics);
    const enabled = config.enabled === true;
    const channels = this.#writeChannels(config, this.#updateChannels);
    const rawRodHoldKg = nonNegativeOr(
      rodPullResult?.rawForceKg ?? rodPullResult?.forceKg,
    );
    const rawControlKg = nonNegativeOr(
      rodControlResult?.rawForceKg ?? rodControlResult?.forceKg,
    );
    const fatiguedRodHoldKg = nonNegativeOr(rodPullResult?.forceKg);
    const fatiguedControlKg = nonNegativeOr(rodControlResult?.forceKg);
    const pressureKg =
      (channels.rodHold ? fatiguedRodHoldKg : 0) +
      (channels.rodControl ? fatiguedControlKg : 0);

    const out = this.#fatigueFrame;
    if (!enabled) {
      this.#playerPressureFatigueState.reset();
      const threshold = clampUnitFinite(
        config.controlBreak?.fatigueProgressThreshold ??
          config.controlBreak?.fatigueRatioThreshold ??
          0.9,
      );
      out.source = "player_pressure_fatigue";
      out.enabled = false;
      out.efficiency = 1;
      out.appliedEfficiency = 1;
      out.nextEfficiency = 1;
      out.pressureHoldMs = 0;
      out.holdElapsedMs = 0;
      out.recoveryIdleMs = 0;
      out.recoveryState = "disabled";
      out.stateName = "idle";
      out.sourceMode = config.source?.mode || "reel_hold_session";
      out.sourceActive = false;
      out.sourceReason = "disabled";
      out.pressureActive = false;
      out.pressureKg = 0;
      out.fatigueRatio = 0;
      out.fatigueProgress = 0;
      out.graceElapsedMs = 0;
      out.graceDurationMs = nonNegativeOr(config.graceDurationMs);
      out.graceRemainingMs = 0;
      out.fatigueElapsedMs = 0;
      out.fatigueDurationMs = nonNegativeOr(config.fatigueDurationMs);
      out.fatigueRemainingMs = 0;
      out.recoveryDelayElapsedMs = 0;
      out.recoveryDelayMs = nonNegativeOr(config.recovery?.delayAfterPressureMs);
      out.recoveryDelayRemainingMs = 0;
      out.recoveryProgress = 0;
      out.recoveryRemainingMs = 0;
      out.controlBreakEnabled = config.controlBreak?.enabled === true;
      out.isControlExhausted = false;
      out.controlBreakFatigueProgressThreshold = threshold;
      out.controlBreakFatigueRatioThreshold = threshold;
      out.controlBreakMinContinuousPressureMs = nonNegativeOr(
        config.controlBreak?.minContinuousPressureMs,
      );
      out.channels = channels;
      out.rawRodHoldKg = rawRodHoldKg;
      out.rawControlKg = rawControlKg;
      out.fatiguedRodHoldKg = fatiguedRodHoldKg;
      out.fatiguedControlKg = fatiguedControlKg;
      return out;
    }

    const fcIn = this.#fatigueCalcIn;
    fcIn.dtSec = dtSec;
    fcIn.pressureKg = pressureKg;
    fcIn.sourceResult = sourceFrame;
    fcIn.sourceActive = sourceFrame?.active === true;
    fcIn.sourceMode = sourceFrame?.sourceMode;
    fcIn.sourceReason = sourceFrame?.reason;
    fcIn.config = config;
    const nextFrame = this.#playerPressureFatigueCalculator.calculate(fcIn);
    this.#playerPressureFatigueState.applyFrame(nextFrame);

    Object.assign(out, nextFrame);
    out.source = "player_pressure_fatigue";
    out.appliedEfficiency = clampUnitFinite(
      appliedFrame?.appliedEfficiency ?? appliedFrame?.efficiency ?? 1,
    );
    out.nextEfficiency = nextFrame.efficiency;
    out.channels = channels;
    out.rawRodHoldKg = rawRodHoldKg;
    out.rawControlKg = rawControlKg;
    out.fatiguedRodHoldKg = fatiguedRodHoldKg;
    out.fatiguedControlKg = fatiguedControlKg;
    return out;
  }

  #resolvePlayerPressureFatigueConfig(physics) {
    return (
      this.#physicsConfig.getPlayerPressureFatigueConfig() ||
      physics?.fight?.playerPressureFatigue ||
      this.#config?.physics?.fight?.playerPressureFatigue ||
      this.#emptyObject
    );
  }

  #writeChannels(config, out) {
    const channels = config?.channels || this.#emptyObject;
    out.rodHold = channels.rodHold !== false;
    out.rodControl = channels.rodControl !== false;
    return out;
  }

  reset() {
    this.#playerPressureFatigueState.reset();
    this.#playerReelFatigueSession.reset();
  }
}
