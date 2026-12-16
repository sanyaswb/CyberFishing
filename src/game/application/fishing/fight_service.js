import { CatchResolutionService } from "./catch_resolution_service.js";
import { FightSessionFactory } from "./fight_session_factory.js";
import { FishingForceService } from "./fishing_force_service.js";

export class FightService {
  #config;
  #physicsConfig;
  #rng;
  #devFlags;
  #upDirection = { x: 0, y: 1 };
  #forces = { pX: 0, pY: 0, fX: 0, fY: 0 };
  #forceService;
  #catchResolver;
  #fishingSystem = null;
  #fish = null;
  #fishForceSystem = null;
  #lineSystem = null;
  #lineInstanceId = null;
  #isActive = false;
  #dragSystem = null;
  #pullInputMapper = null;
  #rodPullSystem = null;
  #rodControlSystem = null;
  #reelSystem = null;
  #tensionSystem = null;
  #fightPhysicsSystem = null;
  #tensionMeter = null;
  #fishCondition = null;
  #fishData = null;
  #staminaController = null;
  #rod = null;
  #reel = null;
  #hook = null;
  #fightSessionOptions = {};

  #fightSessionFactory;
  #hookEscape;
  // Spec 192: scratch inputs reused every fight step.
  #emptyObject = Object.freeze({});
  #emptyUpdateResult = Object.freeze({});
  #applyForcesContext = {};
  #staminaEvalIn = { staminaFrame: null, dt: 0 };
  #autoCatchIn = {
    fishData: null,
    lineDistanceMeters: 0,
    shoreLandingDistanceMeters: 0,
    maxTackleLoadKg: 0,
    dtMs: 0,
    rng: null,
    config: null,
    rod: null,
    reel: null,
    landingFrame: null,
  };
  #hookEscapeIn = {
    dtMs: 0,
    control: null,
    landingActive: false,
    tensionKg: 0,
    weakestLimitKg: 0,
    fishWeightKg: 0,
    hook: null,
  };

  // hookEscape: HookEscapeProcess (spec 191) on the session's hook escape random stream, composed by bootstrap.
  constructor({
    config,
    rng,
    devFlags,
    hookEscape,
    fightSessionFactory = null,
    forceService = null,
    catchResolver = null,
  }) {
    if (typeof hookEscape?.update !== "function") throw new TypeError("FightService requires hookEscape.update");
    this.#hookEscape = hookEscape;
    this.#config = config;
    this.#physicsConfig = config?.fightPhysicsConfig;
    this.#rng = rng;
    // DEV flag port: production composes InactiveDevFlags.
    if (typeof devFlags?.isEnabled !== "function") {
      throw new TypeError("FightService requires devFlags.isEnabled");
    }
    this.#devFlags = devFlags;
    this.#fightSessionFactory =
      fightSessionFactory || new FightSessionFactory({ config, rng, devFlags });
    this.#forceService = forceService || new FishingForceService(config);
    this.#catchResolver = catchResolver || new CatchResolutionService();
  }

  startFight(fishData, equipment, options = {}) {
    this.#fightSessionOptions = {
      selectedDepthMeters: options?.selectedDepthMeters ?? null,
    };
    // TK-418: the bite's slack starts this fight only (an equipment change keeps the session options without it).
    const session = this.#fightSessionFactory.create(fishData, equipment, {
      ...this.#fightSessionOptions,
      biteSlackMeters: options?.biteSlackMeters ?? 0,
    });
    this.#rod = session.rod;
    this.#reel = session.reel;
    this.#hook = session.hook;
    this.#fish = session.fish;
    this.#fishForceSystem = session.fishForceSystem;
    this.#lineSystem = session.lineSystem;
    this.#lineInstanceId = equipment?.line?.instanceId || null;
    this.#isActive = true;
    this.#dragSystem = session.dragSystem;
    this.#pullInputMapper = session.pullInputMapper;
    this.#rodPullSystem = session.rodPullSystem;
    this.#rodControlSystem = session.rodControlSystem;
    this.#reelSystem = session.reelSystem;
    this.#tensionSystem = session.tensionSystem;
    this.#fightPhysicsSystem = session.fightPhysicsSystem;
    this.#fightPhysicsSystem?.resetPlayerPullMotion?.();
    this.#tensionMeter = session.tensionMeter;
    this.#fishingSystem = this.#createDebugFishingAdapter();
    this.#fishCondition = session.fishCondition;
    this.#fishData = fishData;
    this.#staminaController = session.staminaController;
    this.#catchResolver.reset?.();
    this.#hookEscape.reset();
  }

  syncEquipment(equipment) {
    if (!this.#tensionMeter || !this.#staminaController)
      return;
    const next = this.#fightSessionFactory.createEquipment(
      equipment,
      this.#fightSessionOptions,
    );
    this.#rod = next.rod;
    this.#reel = next.reel;
    this.#hook = next.hook;
    this.#lineSystem = next.lineSystem;
    this.#lineInstanceId = equipment?.line?.instanceId || null;
    this.#dragSystem?.updateEquipment(this.#reel);
    this.#pullInputMapper?.reset?.();
    this.#rodPullSystem?.reset?.();
    this.#rodControlSystem?.reset?.();
    this.#fightPhysicsSystem?.resetPlayerPullMotion?.();
    this.#tensionMeter.updateEquipment({
      rod: this.#rod,
      reel: this.#reel,
      lineSystem: this.#lineSystem,
      hook: this.#hook,
      leader: equipment.leader,
    });
    this.#fishingSystem = this.#createDebugFishingAdapter();
  }

  // DEV balance edits of the hooked fish (DevTools, overlay window ACTIVE FISH): force, behaviour and, since TK-254.1,
  // the stamina and endurance limits (they were fixed at the hook, so stamina edits did nothing in the fight).
  syncFishRuntime(fishData) {
    if (!this.#fish || !fishData) return;
    this.#fish.updateRuntimeStats?.({
      level: fishData.level,
      weight: fishData.weight,
      physics: fishData.physics,
    });
    this.#fishData = fishData;
    this.refreshStaminaLimits();
    this.#fishingSystem = this.#createDebugFishingAdapter();
  }

  // TK-254.1: the stamina and endurance limits from the hooked fish and the live CONFIG.stamina.fish (a DEV edit of
  // either); the current values keep their share.
  refreshStaminaLimits() {
    const fishData = this.#fishData;
    if (!this.#fishCondition || !fishData) return;
    this.#fishCondition.updateLimits(fishData.level, fishData.weight, this.#config?.stamina?.fish, fishData.physics,
      { maxLevel: fishData.maxLevel, levelAverageWeightKg: fishData.levelAverageWeightKg });
  }

  /** @returns {FightUpdateResult} */
  updateFight(dt, context) {
    if (this.#tensionMeter.isBroken()) {
      return {
        transition: {
          name: "failed",
          data: {
            reason: this.#tensionMeter.getBreakReason(),
            failure: this.#tensionMeter.getBreakInfo?.(),
          },
        },
      };
    }
    this.#syncGodModeStamina();
    const { fishData } = context;
    const fc = this.#applyForcesContext;
    Object.assign(fc, context);
    fc.rod = this.#rod;
    fc.reel = this.#reel;
    fc.fishForceSystem = this.#fishForceSystem;
    fc.lineSystem = this.#lineSystem;
    fc.dragSystem = this.#dragSystem;
    fc.pullInputMapper = this.#pullInputMapper;
    fc.rodPullSystem = this.#rodPullSystem;
    fc.rodControlSystem = this.#rodControlSystem;
    fc.reelSystem = this.#reelSystem;
    fc.tensionSystem = this.#tensionSystem;
    fc.stressSystem = this.#tensionMeter;
    fc.fightPhysicsSystem = this.#fightPhysicsSystem;
    fc.fishCondition = this.#fishCondition;
    const forceData = this.#forceService.applyForces(dt, fc);
    this.#forces = forceData.forces;
    const staminaFrame = forceData.fightFrame?.stamina || this.#emptyObject;
    const landingFrame = forceData.fightFrame?.landing;
    if (this.#isFishStaminaLocked()) {
      this.#syncGodModeStamina();
    } else if (!landingFrame?.mode?.active) {
      // Spec 190 D6: while the fish is lifted out of the water its stamina and exhaustion stand still.
      const seIn = this.#staminaEvalIn;
      seIn.staminaFrame = staminaFrame;
      seIn.dt = dt;
      this.#staminaController.evaluate(seIn);
    }
    const maxTackleLoadKg = this.#tensionMeter.getEffectiveMaxTackleLoadKg();
    const acIn = this.#autoCatchIn;
    acIn.fishData = fishData;
    acIn.lineDistanceMeters = landingFrame?.lineDistanceMeters;
    acIn.shoreLandingDistanceMeters = landingFrame?.shoreLandingDistanceMeters;
    acIn.maxTackleLoadKg = maxTackleLoadKg;
    acIn.dtMs = dt;
    acIn.rng = this.#rng;
    acIn.config = this.#config;
    acIn.rod = this.#rod;
    acIn.reel = this.#reel;
    acIn.landingFrame = landingFrame;
    const resolution = this.#catchResolver.resolveAutoCatch(acIn);
    if (resolution.transition) return { transition: resolution.transition };
    const heIn = this.#hookEscapeIn;
    heIn.dtMs = dt;
    heIn.control = forceData.fightFrame.control;
    heIn.landingActive = landingFrame?.mode?.active === true;
    heIn.tensionKg = landingFrame?.tension?.totalTensionKg;
    heIn.weakestLimitKg = maxTackleLoadKg;
    heIn.fishWeightKg = fishData?.weight;
    heIn.hook = this.#hook;
    if (this.#hookEscape.update(heIn)) {
      return { transition: { name: "failed", data: { reason: "hook_escape", fish: fishData } } };
    }
    return this.#emptyUpdateResult;
  }

  #syncGodModeStamina() {
    if (!this.#isFishStaminaLocked()) return;
    this.#staminaController?.restoreFullStamina?.();
  }

  #isFishStaminaLocked() {
    return this.#devFlags.isEnabled("noFishStaminaLoss") === true;
  }

  handlePlayerInput(input, equipment) {
    // DragControlService now reads pointerStart / pointerCurrent every frame in
    // FightPhysicsOrchestrator.step(), using the same drag-to-fill model as cast power.
    // Do not consume swipeDeltaY here, otherwise it becomes a one-shot 10% step again.
    return {
      consumedSwipe: false,
    };
  }

  handleNetAttempt(net, rng, fishData) {
    return this.#catchResolver.resolveNetAttempt(
      net,
      this.#fish?.getWeight?.() || 0,
      rng,
      fishData,
    );
  }

  #createDebugFishingAdapter() {
    return {
      calculatePlayerForce: () => ({
        x: 0,
        y: this.#tensionMeter?.getEffectiveMaxTackleLoadKg?.() || 0,
      }),
      getCurrentState: () =>
        this.#tensionMeter?.getDiagnostics?.().fishState || "idle",
      getFishBasePower: () =>
        this.#tensionMeter?.getDiagnostics?.().fishBasePower || 0,
      getFishInitialPower: () =>
        this.#tensionMeter?.getDiagnostics?.().fishInitialPower || 0,
      getPullMultiplier: () =>
        this.#tensionMeter?.getDiagnostics?.().pullMult || 0,
      getMoveMultiplier: () =>
        this.#tensionMeter?.getDiagnostics?.().moveMult || 0,
      getDebuffState: () => this.#fish?.getDebuffState?.() || null,
      getMasteryMultiplier: () => this.#fish?.getMasteryMultiplier?.() || 1.0,
    };
  }

  /**
   * Pure data context — no Game/facade dependency.
   * @param {{ floatEntity: object, boundaries: object, rodPos: Vector2, screenOffset: number, equipment: object }} ctx
   */
  getDiagnostics({ floatEntity, boundaries, rodPos, screenOffset, equipment }) {
    const fs = this.#fishingSystem;
    const sc = this.#staminaController;
    const floatPos = floatEntity.getPosition();
    const bounds = boundaries;

    const maxP = this.#fishingSystem.calculatePlayerForce(
      this.#upDirection,
      floatPos.x,
      floatPos.y,
      rodPos,
      screenOffset,
      this.#getDebugPhysicsConfig(),
      bounds,
    );
    const xRange = this.#physicsConfig?.getDistanceXMultiplier?.() || [1.0, 1.0];
    const boundsHeight = Math.max(1, bounds.bottom - bounds.top);
    const distRatio = Math.max(
      0,
      Math.min(1.0, (floatPos.y - bounds.top) / boundsHeight),
    );
    const depthScaleX = xRange[0] + distRatio * (xRange[1] - xRange[0]);
    const steerP =
      (this.#tensionMeter?.getEffectiveMaxTackleLoadKg?.() || 0) *
      (
        this.#physicsConfig?.getPlayerSteeringMultiplier?.() ??
        1.5
      ) *
      depthScaleX;
    return {
      playerForceY: Math.abs(this.#forces.pY || 0),
      playerForceX: Math.abs(this.#forces.pX || 0),
      fishForceY: Math.abs(this.#forces.fY || 0),
      fishForceX: Math.abs(this.#forces.fX || 0),
      playerMaxPowerY: Math.abs(maxP.y || 0),
      playerMaxPowerX: steerP,
      fishState: fs?.getCurrentState?.() || "idle",
      fishBasePower: fs?.getFishBasePower?.() || 0,
      fishInitialPower: fs?.getFishInitialPower?.() || 0,
      tension: this.#tensionMeter?.getTension?.() || 0,
      lineBreakProgress: this.#tensionMeter?.getLineBreakProgress?.() || 0,
      ...(this.#tensionMeter?.getDiagnostics?.() || {}),
      fishConditionPhase: this.#fishCondition?.phase || "n/a",
      fishConditionMaxStamina: this.#fishCondition?.maxStamina || 0,
      fishConditionMaxEndurance: this.#fishCondition?.maxEndurance || 0,
      fishConditionMaxPoints: this.#fishCondition?.maxPoints || 0,
      currentStamina: this.#fishCondition?.currentStamina || 0,
      currentExhaustion: this.#fishCondition?.currentExhaustion || 0,
      pullMult: fs?.getPullMultiplier?.() || 0,
      moveMult: fs?.getMoveMultiplier?.() || 0,
      debuffState: fs?.getDebuffState?.() || null,
      masteryCurrentMult: fs?.getMasteryMultiplier?.() || 1.0,
      masteryTimerMs: sc?.getMasteryTimer?.() || 0,
      isMasteryActive: sc?.isMasteryActive?.() || false,
      exhaustionDurationMs: sc?.getExhaustionDurationMs?.() || 1000,
    };
  }

  getHoldUiState() {
    return null;
  }

  get tensionMeter() {
    return this.#tensionMeter;
  }

  #getDebugPhysicsConfig() {
    return this.#physicsConfig?.getLineSystemConfig?.() || {};
  }

  get fishCondition() {
    return this.#fishCondition;
  }

  getLineCapacityState() {
    if (!this.#isActive || !this.#lineInstanceId) return null;
    const state = this.#lineSystem?.getState?.();
    if (!state) return null;
    return Object.freeze({
      lineInstanceId: this.#lineInstanceId,
      hasReel: !!state.hasReel,
      totalMeters: Math.max(0, Number(state.totalLineMeters) || 0),
      releasedMeters: Math.max(0, Number(state.releasedMeters) || 0),
      remainingMeters: Math.max(0, Number(state.remainingMeters) || 0),
    });
  }

  endFight() {
    this.#fightPhysicsSystem?.resetPlayerPullMotion?.();
    this.#isActive = false;
    this.#lineInstanceId = null;
  }
}
