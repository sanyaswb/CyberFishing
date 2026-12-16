import { hasLineReserve } from "../../domain/fishing/line_state_queries.js";
import { LandingModeCalculator } from "../../domain/fishing/landing_mode_calculator.js";
import { LooseLineCalculator } from "../../domain/fishing/loose_line_calculator.js";
import { RodSideTensionCompensation } from "../../domain/fishing/rod_side_tension_compensation.js";

const LANDING_OVERLOAD_EPSILON_KG = 0.000001;

// Fight pipeline stages update_final_tension and resolve_landing_frame: the step's final tension and the landing
// mode of spec 190. Owns the landing session of one fight: the zone ease to the fish's base (D2), the landing load
// from base + hold to the full weight (D3), its end by release, drag slip or overload (D5–D7).
export class FightLandingTensionStage {
  #landingCalculator = new LandingModeCalculator();
  #looseLineCalculator = new LooseLineCalculator();
  #config;
  #physicsConfig;
  #sideCompensation = new RodSideTensionCompensation();
  #sideReliefKg = 0;
  // One landing session, reused every step (no per-step allocation).
  #landing = {
    inZone: false,
    zoneActive: false,
    zoneKg: 0,
    zoneFromKg: 0,
    active: false,
    waitRelease: false,
    startKg: 0,
    fullKg: 0,
    baseKg: 0,
    elapsedSec: 0,
    durationSec: 0,
    loadKg: 0,
    progressRatio: 0,
    landed: false,
    endReason: "none",
  };
  #readiness = { ready: false, reason: "not_in_zone" };
  #tensionFrame = {
    visibleTensionKg: 0,
    totalTensionKg: 0,
    rawTensionKg: 0,
    rawTotalTensionKg: 0,
    dragSlipping: false,
  };
  #landingFrame = {
    inLandingZone: false,
    landingDistanceMeters: 0,
    lineDistanceMeters: Infinity,
    shoreLandingDistanceMeters: Infinity,
    mode: this.#landing,
    tension: this.#tensionFrame,
    readiness: this.#readiness,
  };
  // Spec 192: scratch inputs reused every step.
  #emptyObject = Object.freeze({});
  #calcTensionIn = {
    tensionSystem: null,
    stressSystem: null,
    forceData: null,
    rodPullResult: null,
    fishRetrieveResult: null,
    rodControlResult: null,
    landing: null,
    dragContext: null,
    lineState: null,
    hardLineLimit: false,
    dtSec: 0,
    rodMotion: null,
  };
  #stressFrameIn = {
    visibleTensionKg: 0,
    totalTensionKg: 0,
    rawTotalTensionKg: 0,
    rawTensionKg: 0,
    fishTensionKg: 0,
    tensionStressSource: "raw",
    dtSec: 0,
    tensionConfig: null,
  };
  #slackIn = {
    hasReel: false,
    playerHolding: false,
    releasedMeters: 0,
    fishDistanceMeters: 0,
    strokeCreditMeters: 0,
    minSlackMeters: 0,
  };
  #sideCompIn = {
    previousReliefKg: 0,
    tensionKg: 0,
    rodLimitKg: 0,
    dtSec: 0,
    rodMotion: null,
    rodControlConfig: null,
  };
  #tensionCalcIn = {
    totalTensionKg: 0,
    fishForceKg: 0,
    rodPullForceKg: 0,
    fishTensionKg: 0,
    playerHoldTensionKg: 0,
    rodLimitKg: 0,
    lineLimitKg: 0,
    hookLimitKg: 0,
    dragLimitKg: 0,
    hardLineLimit: false,
    lineHasReserve: false,
    dragLocked: false,
    dragAlreadyResolved: false,
    shouldSlipDrag: false,
  };
  #durationIn = { fishWeightKg: 0, maxTackleLoadKg: 0, config: null };
  #loadIn = { startKg: 0, fullKg: 0, elapsedSec: 0, durationSec: 0, config: null };
  #blendIn = { currentKg: 0, fromKg: 0, baseKg: 0, dtSec: 0, config: null };

  constructor({ config, physicsConfig }) {
    this.#config = config;
    this.#physicsConfig = physicsConfig;
  }

  // The landing mode of the previous step: while it lasts the fish is frozen (D6, the orchestrator and FightService
  // read it before this step's stages).
  isLandingActive() {
    return this.#landing.active;
  }

  // A new fight starts outside landing (FightPhysicsOrchestrator.resetPlayerPullMotion at the fight start and exit).
  reset() {
    this.#endLanding("none");
    const landing = this.#landing;
    landing.inZone = false;
    landing.waitRelease = false;
    landing.landed = false;
    this.#sideReliefKg = 0;
  }

  updateTension({
    tensionSystem,
    stressSystem,
    forceData,
    rodPullResult,
    fishRetrieveResult,
    rodControlResult,
    dragContext,
    lineState,
    hardLineLimit,
    dtSec,
    pullInput,
    rodMotion,
  }) {
    const landing = this.#updateLandingMode(
      dtSec,
      !!pullInput?.pullHeld,
      forceData,
      fishRetrieveResult,
      stressSystem.getEffectiveMaxTackleLoadKg(),
    );
    const ctIn = this.#calcTensionIn;
    ctIn.tensionSystem = tensionSystem;
    ctIn.stressSystem = stressSystem;
    ctIn.forceData = forceData;
    ctIn.rodPullResult = rodPullResult;
    ctIn.fishRetrieveResult = fishRetrieveResult;
    ctIn.rodControlResult = rodControlResult;
    ctIn.landing = landing;
    ctIn.dragContext = dragContext;
    ctIn.lineState = lineState;
    ctIn.hardLineLimit = hardLineLimit;
    ctIn.dtSec = dtSec;
    ctIn.rodMotion = rodMotion;
    const tensionResult = this.calculateTension(ctIn);
    this.#sideReliefKg = tensionResult.rodSideReliefKg;
    tensionResult.landing = landing;

    const lineHasReserve = hasLineReserve(lineState);
    const canSlipDrag =
      !dragContext.dragLocked &&
      lineHasReserve &&
      !hardLineLimit;
    const tensionStressSource =
      canSlipDrag && tensionResult.shouldSlipDrag
        ? "visible"
        : "raw";
    const sfIn = this.#stressFrameIn;
    sfIn.visibleTensionKg = tensionResult.tensionKg;
    sfIn.totalTensionKg = tensionResult.totalTensionKg;
    sfIn.rawTotalTensionKg = tensionResult.rawTotalTensionKg;
    sfIn.rawTensionKg = tensionResult.rawTensionKg;
    sfIn.fishTensionKg = tensionResult.fishTensionKg;
    sfIn.tensionStressSource = tensionStressSource;
    sfIn.dtSec = dtSec;
    sfIn.tensionConfig =
      this.#physicsConfig.getTensionConfig() ||
      this.#config.tension ||
      this.#emptyObject;
    stressSystem.updateTensionFrame(sfIn);
    this.#resolveLandingOutcome({ landing, tensionResult, stressSystem });
    return tensionResult;
  }

  calculateTension({
    tensionSystem,
    stressSystem,
    forceData,
    rodPullResult,
    fishRetrieveResult,
    rodControlResult,
    landing = null,
    dragContext,
    lineState,
    hardLineLimit,
    dtSec,
    rodMotion,
  }) {
    const lineHasReserve = hasLineReserve(lineState);
    const baseFishTensionKg =
      fishRetrieveResult.fishTensionKg ?? forceData.fishTensionKg;
    const basePlayerHoldTensionKg = fishRetrieveResult.playerHoldTensionKg ?? 0;
    const lateralTensionKg = Math.max(
      0,
      Number(rodControlResult?.playerTensionKg) || 0,
    );
    const baseTotalTensionKg =
      fishRetrieveResult.totalTensionKg ?? fishRetrieveResult.lineTensionKg;
    const landingActive = !!landing?.active;
    const zoneActive = !landingActive && !!landing?.zoneActive;
    // TK-410: a slack line carries only slackTensionKg — neither the fish nor the player pulls through it.
    const tensionConfig = this.#physicsConfig.getFightTensionConfig();
    let slackMeters = 0;
    if (!landingActive) {
      const sIn = this.#slackIn;
      sIn.hasReel = lineState?.hasReel === true;
      sIn.playerHolding = !!rodPullResult?.active;
      sIn.releasedMeters = lineState?.releasedMeters;
      sIn.fishDistanceMeters = lineState?.distanceMeters;
      sIn.strokeCreditMeters = rodPullResult?.rodStrokeWonMeters;
      sIn.minSlackMeters = tensionConfig.slackMinMeters;
      slackMeters = this.#looseLineCalculator.calculateActualSlackMeters(sIn);
    }
    const slackLine = slackMeters > 0;
    const slackTensionKg = Math.max(0, Number(tensionConfig.slackTensionKg) || 0);
    const waterTotalKg = Math.max(0, Number(baseTotalTensionKg) || 0) + lateralTensionKg;
    // Spec 190 D2: in the zone without a pull the fish loads the line with at most its eased base.
    const zoneFishKg = zoneActive
      ? Math.min(Math.max(0, Number(baseFishTensionKg) || 0), landing.zoneKg)
      : 0;
    let uncompensatedFishKg = baseFishTensionKg;
    let uncompensatedHoldKg = basePlayerHoldTensionKg + lateralTensionKg;
    let uncompensatedTotalKg = waterTotalKg;
    if (slackLine) {
      uncompensatedFishKg = slackTensionKg;
      uncompensatedHoldKg = 0;
      uncompensatedTotalKg = slackTensionKg;
    } else if (landingActive) {
      // Spec 190 D3: lifted out of the water, the line carries the landing load alone.
      uncompensatedFishKg = landing.loadKg;
      uncompensatedHoldKg = 0;
      uncompensatedTotalKg = landing.loadKg;
    } else if (zoneActive) {
      uncompensatedFishKg = zoneFishKg;
      uncompensatedTotalKg = Math.max(0, waterTotalKg - (Number(baseFishTensionKg) || 0)) + zoneFishKg;
    }
    const rodLimitKg = stressSystem.getEffectiveRodMaxLoadKg();
    const scIn = this.#sideCompIn;
    scIn.previousReliefKg = this.#sideReliefKg;
    scIn.tensionKg = uncompensatedTotalKg;
    scIn.rodLimitKg = rodLimitKg;
    scIn.dtSec = dtSec;
    scIn.rodMotion = rodMotion;
    scIn.rodControlConfig = this.#physicsConfig.getRodControlConfig?.();
    const rodSideReliefKg = this.#sideCompensation.calculate(scIn);
    const scale = uncompensatedTotalKg > 0 ? Math.max(0, 1 - rodSideReliefKg / uncompensatedTotalKg) : 1;
    const totalTensionKg = uncompensatedTotalKg * scale;
    const fishTensionKg = uncompensatedFishKg * scale;
    const playerHoldTensionKg = uncompensatedHoldKg * scale;
    const tcIn = this.#tensionCalcIn;
    tcIn.totalTensionKg = totalTensionKg;
    tcIn.fishForceKg = fishTensionKg;
    tcIn.rodPullForceKg = playerHoldTensionKg;
    tcIn.fishTensionKg = fishTensionKg;
    tcIn.playerHoldTensionKg = playerHoldTensionKg;
    tcIn.rodLimitKg = rodLimitKg;
    tcIn.lineLimitKg = stressSystem.getEffectiveLineSystemMaxLoadKg();
    tcIn.hookLimitKg = stressSystem.getEffectiveHookMaxLoadKg();
    tcIn.dragLimitKg = dragContext.effectiveDragLimitKg;
    tcIn.hardLineLimit = !!hardLineLimit;
    tcIn.lineHasReserve = lineHasReserve;
    tcIn.dragLocked = dragContext.dragLocked;
    tcIn.dragAlreadyResolved =
      !landingActive && Number.isFinite(Number(fishRetrieveResult?.dragBlockedForceKg));
    tcIn.shouldSlipDrag = !slackLine && !landingActive && !!fishRetrieveResult?.shouldSlipDrag;
    const result = tensionSystem.calculate(tcIn);
    result.slackMeters = slackMeters;
    result.slackLine = slackLine;
    result.rodSideReliefKg = rodSideReliefKg;
    result.rodSideReliefActive = rodSideReliefKg > 0;
    result.uncompensatedTensionKg = uncompensatedTotalKg;
    return result;
  }

  #updateLandingMode(dtSec, pullHeld, forceData, fishRetrieveResult, maxTackleLoadKg) {
    const landing = this.#landing;
    const config = this.#physicsConfig.getLandingModeConfig();
    const landingDistanceMeters = Number(forceData?.landingDistanceMeters) || 0;
    const rawShoreDistanceMeters = Number(forceData?.shoreLandingDistanceMeters);
    const shoreLandingDistanceMeters = Number.isFinite(rawShoreDistanceMeters)
      ? Math.max(0, rawShoreDistanceMeters)
      : Infinity;
    const inZone =
      landingDistanceMeters > 0 &&
      shoreLandingDistanceMeters <= landingDistanceMeters + 0.001;
    const fishWeightKg = Math.max(0, Number(forceData?.fishWeightKg) || 0);
    const baseKg = Math.min(fishWeightKg, Math.max(0, Number(forceData?.fishPassiveKg) || 0));
    const fishTensionKg = Math.max(
      0,
      Number(fishRetrieveResult?.fishTensionKg ?? forceData?.fishTensionKg) || 0,
    );
    landing.inZone = inZone;
    landing.baseKg = baseKg;
    landing.landed = false;
    if (!pullHeld) landing.waitRelease = false;
    if (landing.active && (!pullHeld || !inZone)) {
      this.#endLanding(!inZone ? "left_zone" : "released");
    }
    if (!inZone) {
      landing.zoneActive = false;
      landing.waitRelease = false;
      return landing;
    }
    if (!landing.active && pullHeld && !landing.waitRelease) {
      // D3: landing starts at the base + the player's hold of this moment.
      const holdKg = Math.max(0, Number(fishRetrieveResult?.playerHoldTensionKg) || 0);
      landing.active = true;
      landing.zoneActive = false;
      landing.fullKg = fishWeightKg;
      landing.startKg = Math.min(fishWeightKg, baseKg + holdKg);
      landing.elapsedSec = 0;
      const durIn = this.#durationIn;
      durIn.fishWeightKg = fishWeightKg;
      durIn.maxTackleLoadKg = maxTackleLoadKg;
      durIn.config = config;
      landing.durationSec = this.#landingCalculator.resolveDurationSec(durIn);
      landing.endReason = "none";
    } else if (landing.active) {
      landing.elapsedSec += Math.max(0, Number(dtSec) || 0);
    }
    if (landing.active) {
      const ldIn = this.#loadIn;
      ldIn.startKg = landing.startKg;
      ldIn.fullKg = landing.fullKg;
      ldIn.elapsedSec = landing.elapsedSec;
      ldIn.durationSec = landing.durationSec;
      ldIn.config = config;
      landing.loadKg = this.#landingCalculator.calculateLoadKg(ldIn);
      landing.progressRatio = landing.fullKg > 0 ? Math.min(1, landing.loadKg / landing.fullKg) : 1;
      return landing;
    }
    if (pullHeld) {
      // After a drag slip the fish fights as always until the player lets go (D6, D8).
      landing.zoneActive = false;
      return landing;
    }
    if (!landing.zoneActive) {
      landing.zoneActive = true;
      landing.zoneFromKg = Math.max(baseKg, fishTensionKg);
      landing.zoneKg = landing.zoneFromKg;
    }
    const blIn = this.#blendIn;
    blIn.currentKg = landing.zoneKg;
    blIn.fromKg = landing.zoneFromKg;
    blIn.baseKg = baseKg;
    blIn.dtSec = dtSec;
    blIn.config = config;
    landing.zoneKg = this.#landingCalculator.blendToBaseKg(blIn);
    return landing;
  }

  // D6/D7: a slipping drag ends landing (the fish fights again until the player lets go); a load past the weakest
  // part breaks it at once; the full weight held for the whole landing time lands the fish.
  #resolveLandingOutcome({ landing, tensionResult, stressSystem }) {
    if (!landing.active) return;
    if (tensionResult.shouldSlipDrag) {
      this.#endLanding("drag_slip");
      landing.waitRelease = true;
      return;
    }
    const weakestLimitKg = Math.max(0, Number(stressSystem.getEffectiveMaxTackleLoadKg()) || 0);
    if (landing.loadKg > weakestLimitKg + LANDING_OVERLOAD_EPSILON_KG) {
      stressSystem.breakFromOverload("landing_overload");
      this.#endLanding("overload");
      landing.waitRelease = true;
      return;
    }
    if (landing.elapsedSec >= landing.durationSec) landing.landed = true;
  }

  #endLanding(reason) {
    const landing = this.#landing;
    landing.active = false;
    landing.zoneActive = false;
    landing.elapsedSec = 0;
    landing.loadKg = 0;
    landing.progressRatio = 0;
    landing.endReason = reason;
  }

  buildLandingFrame({ forceData, lineState, tensionResult } = {}) {
    const frame = this.#landingFrame;
    const rawLineDistanceMeters = Number(lineState?.distanceMeters);
    frame.lineDistanceMeters = Number.isFinite(rawLineDistanceMeters)
      ? Math.max(0, rawLineDistanceMeters)
      : Infinity;
    const rawShoreDistanceMeters = Number(forceData?.shoreLandingDistanceMeters);
    frame.shoreLandingDistanceMeters = Number.isFinite(rawShoreDistanceMeters)
      ? Math.max(0, rawShoreDistanceMeters)
      : Infinity;
    frame.landingDistanceMeters = Math.max(
      0,
      Number(forceData?.landingDistanceMeters) || 0,
    );
    frame.inLandingZone = this.#landing.inZone;
    const tension = this.#tensionFrame;
    tension.visibleTensionKg = Math.max(0, Number(tensionResult?.tensionKg) || 0);
    tension.totalTensionKg = Math.max(0, Number(tensionResult?.totalTensionKg) || 0);
    tension.rawTensionKg = Math.max(0, Number(tensionResult?.rawTensionKg) || 0);
    tension.rawTotalTensionKg = Math.max(0, Number(tensionResult?.rawTotalTensionKg) || 0);
    tension.dragSlipping = !!tensionResult?.shouldSlipDrag;
    const readiness = this.#readiness;
    readiness.ready = this.#landing.landed;
    // A drag slip or an overload is reported until the player lets go (the landing cannot restart before that).
    readiness.reason = this.#landing.landed
      ? "landed"
      : this.#landing.active
        ? "landing"
        : !this.#landing.inZone
          ? "not_in_zone"
          : this.#landing.waitRelease ? this.#landing.endReason : "not_lifting";
    return frame;
  }
}
