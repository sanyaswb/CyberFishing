import { FightInputActionComposer } from "../input/fight_input_action_composer.js";
import { FightFishMotionStage } from "./fight_fish_motion_stage.js";
import { FightLandingTensionStage } from "./fight_landing_tension_stage.js";
import { FightLineConstraint } from "./fight_line_constraint.js";
import { FightLineRecoveryStage } from "./fight_line_recovery_stage.js";
import { FightPhysicsPipeline } from "./fight_physics_pipeline.js";
import { FightPlayerPressureStage } from "./fight_player_pressure_stage.js";
import { FightPoleSector } from "./fight_pole_sector.js";
import { FightRodMovementStage } from "./fight_rod_movement_stage.js";
import { FightStaminaFrameBuilder } from "./fight_stamina_frame_builder.js";
import { DragLockPolicy } from "../../domain/fishing/drag_lock_policy.js";
import { FishRetrieveSystem } from "../../domain/fishing/fish_retrieve_system.js";
import { RecoverableLineCalculator } from "../../domain/fishing/recoverable_line_calculator.js";
import { PlayerPullMotionSmoother } from "../../domain/fishing/player_pull_motion_smoother.js";
import { ReelRecoveryFishSlowdownPolicy } from "../../domain/fishing/reel_recovery_fish_slowdown_policy.js";
import { hasLineReserve } from "../../domain/fishing/line_state_queries.js";
import { hasFinitePoint } from "../../../engine/math/number_normalization.js";

export class FightPhysicsOrchestrator {
  #config;
  #physicsConfig;
  #recoverableLineCalculator = new RecoverableLineCalculator();
  #playerPullMotionSmoother = new PlayerPullMotionSmoother();
  #recoveryFishSlowdownPolicy = new ReelRecoveryFishSlowdownPolicy();
  #fightInputActionComposer = new FightInputActionComposer();
  #composedInputScratch = {};
  #pipeline;
  #playerPressure;
  #landingTension;
  #staminaFrameBuilder;
  #lineConstraint;
  #poleSector;
  #fishMotion;
  #rodMovement;
  #lineRecovery;
  #logger;
  #fishRetrieveSystem;
  #lineRecoveryFishSlowdownState = {
    active: false,
    multiplier: 1,
    source: "none",
    recoveredMeters: 0,
  };
  #debug = {};
  #fightFrame = {};
  // Spec 191: what the hook escape reads of this step — whether the player holds the rod and whether the line is slack.
  #controlFrame = { pullHeld: false, slackLine: false };
  #playerMaxPowerY = 0;
  #diagnosticsSnapshotBuilder;
  // Spec 192: producer-owned step records and stage-call scratch objects, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #composeOptions = { keys: null, rodControlInput: null };
  #fallbackPullInput = { pullHeld: false, pullStartedThisFrame: false, pullReleasedThisFrame: false };
  #targetAnchor = { x: 0, y: 0, mode: "current_base" };
  #dragContext = {
    clampedDrag: 0,
    maxTackleLoadKg: 0,
    rodLimitKg: 0,
    effectiveDragLimitKg: 0,
    dragLocked: false,
    dragOpen: false,
    hasReel: false,
    dragSupported: false,
  };
  #dragLockInput = { dragSupported: false, dragRatio: 0, dragLimitKg: 0, weakestTackleLimitKg: 0 };
  #fishMotionInput = {};
  #rodControlIntentInput = {};
  #playerForceBudgetInput = {};
  #pressureGainInput = {};
  #tensionBuildRateInput = {};
  #fatigueAppInput = {};
  #rodPullInput = {};
  #rodControlInput = {};
  #tensionPreviewInput = {};
  #strokeDistanceInput = {};
  #recoveryLoadInput = {};
  #holdReelRecoverInput = {};
  #autoRecoveryInput = {};
  #lineCreditInput = {};
  #virtualRecoverInput = { dtSec: 0, tensionKg: 0 };
  #recoverFrame = {
    holdReelRecover: null,
    autoRecovery: null,
    virtualRecoveredMeters: 0,
    recoveredMeters: 0,
    autoRecoveredMeters: 0,
    holdRecoveredMeters: 0,
  };
  #reelFatigueSessionInput = { recoverFrame: null };
  #fatigueSourceInput = {};
  #fatigueUpdateInput = {};
  #slowdownInput = {};
  #recoverStrokeInput = { recoveredMeters: 0 };
  #lineLimitInput = {};
  #poleSectorInput = {};
  #finalTensionInput = {};
  #landingFrameInput = {};
  #staminaInput = {};
  #snapshotInput = {};
  #stepForces = { pX: 0, pY: 0, fX: 0, fY: 0 };
  #stepFightFrame = { landing: null, stamina: null, control: null };
  #stepResult = {
    consumedSwipe: false,
    forces: null,
    pMax: 0,
    fMag: 0,
    forceData: null,
    fightFrame: null,
  };

  // stepClock: high-resolution clock for the pipeline's diagnostic step durations (injected by bootstrap).
  // logger: the platform diagnostics logger (stamina budget invariant warnings); without it they are skipped.
  // diagnosticsSnapshotBuilder: the DEV snapshot builder (Development composition and checks); production composes
  // none and keeps only the fight frame.
  constructor(config, { stepClock = null, logger = null, diagnosticsSnapshotBuilder = null } = {}) {
    this.#stepResult.forces = this.#stepForces;
    this.#stepResult.fightFrame = this.#stepFightFrame;
    this.#stepFightFrame.control = this.#controlFrame;
    this.#logger = logger;
    this.#diagnosticsSnapshotBuilder = diagnosticsSnapshotBuilder;
    this.#pipeline = new FightPhysicsPipeline({ now: stepClock });
    this.#config = config || {};
    this.#physicsConfig = this.#config.fightPhysicsConfig;
    this.#fishRetrieveSystem = new FishRetrieveSystem(this.#physicsConfig);
    // Pipeline stages of this fight session, built once; shared helpers are passed to the stages that use them.
    const settings = { config: this.#config, physicsConfig: this.#physicsConfig };
    this.#playerPressure = new FightPlayerPressureStage(settings);
    this.#landingTension = new FightLandingTensionStage(settings);
    this.#staminaFrameBuilder = new FightStaminaFrameBuilder({ config: this.#config, logger: this.#logger });
    this.#lineConstraint = new FightLineConstraint(settings);
    this.#poleSector = new FightPoleSector(settings);
    this.#fishMotion = new FightFishMotionStage({
      ...settings,
      recoveryFishSlowdownPolicy: this.#recoveryFishSlowdownPolicy,
      lineConstraint: this.#lineConstraint,
      poleSector: this.#poleSector,
    });
    this.#rodMovement = new FightRodMovementStage({
      ...settings,
      playerPullMotionSmoother: this.#playerPullMotionSmoother,
      recoverableLineCalculator: this.#recoverableLineCalculator,
      lineConstraint: this.#lineConstraint,
      poleSector: this.#poleSector,
    });
    this.#lineRecovery = new FightLineRecoveryStage({
      physicsConfig: this.#physicsConfig,
      recoverableLineCalculator: this.#recoverableLineCalculator,
      lineConstraint: this.#lineConstraint,
    });
  }

  step({
    dtMs,
    floatEntity,
    bounds,
    input,
    rodMotion,
    env,
    checkWater,
    rodTipPosition,
    actualRodTipPosition,
    rodControlCastAnchor,
    rod,
    reel,
    fishForceSystem,
    lineSystem,
    dragSystem,
    pullInputMapper,
    rodPullSystem,
    rodControlSystem,
    reelSystem,
    tensionSystem,
    stressSystem,
    fishCondition,
  }) {
    const trackPipeline = this.#diagnosticsSnapshotBuilder !== null;
    const pipelineFrame = this.#pipeline.startFrame(trackPipeline);

    pipelineFrame.beginStep("read_runtime_config");
    const physics = this.#getRuntimePhysicsConfig();
    pipelineFrame.endStep();

    pipelineFrame.beginStep("resolve_rod_control_target_anchor");
    const rodControlTargetAnchor = this.#resolveRodControlTargetAnchor(
      rodTipPosition,
      rodControlCastAnchor,
      physics,
    );
    pipelineFrame.endStep();

    pipelineFrame.beginStep("resolve_delta_time");
    const dtSec = this.#getDtSec(dtMs, physics);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("compose_fight_input_actions");
    const fightInput = this.#composeFightInput(input);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("read_input");
    const pullInput = this.#updateInput(fightInput, pullInputMapper, dragSystem, dtSec);
    pipelineFrame.endStep();

    const hasReel = !!reel.hasReel();
    const dragSupported = hasReel && reel.hasDrag() !== false;
    const isPullMode = !!pullInput.pullHeld;
    // TK-364: a pole's God mode virtual line is wound while the player pulls; the fish takes it otherwise.
    lineSystem.setVirtualReelHolding(isPullMode);
    const isRecoverMode = hasReel && !isPullMode;
    const maxTackleLoadKg = stressSystem.getEffectiveMaxTackleLoadKg() || 0;
    const rodLimitKg =
      stressSystem.getEffectiveRodMaxLoadKg() || maxTackleLoadKg;
    // Spec 190 D6: while the fish is lifted (landing mode of the previous step) its states, motion and the water
    // drift stand still — the fish motion stage runs with no time passing.
    const fishFrozen = this.#landingTension.isLandingActive();

    pipelineFrame.beginStep("update_fish_motion");
    const fishMotionIn = this.#fishMotionInput;
    fishMotionIn.dtMs = fishFrozen ? 0 : dtMs;
    fishMotionIn.dtSec = fishFrozen ? 0 : dtSec;
    fishMotionIn.floatEntity = floatEntity;
    fishMotionIn.bounds = bounds;
    fishMotionIn.input = fightInput;
    fishMotionIn.env = env;
    fishMotionIn.checkWater = checkWater;
    fishMotionIn.rodTipPosition = rodTipPosition;
    fishMotionIn.rod = rod;
    fishMotionIn.reel = reel;
    fishMotionIn.fishForceSystem = fishForceSystem;
    fishMotionIn.lineSystem = lineSystem;
    fishMotionIn.dragSystem = dragSystem;
    fishMotionIn.rodPullSystem = rodPullSystem;
    fishMotionIn.fishCondition = fishCondition;
    fishMotionIn.playerMaxLoadKg = maxTackleLoadKg;
    fishMotionIn.lineRecoveryFishSlowdown = this.#lineRecoveryFishSlowdownState;
    const motion = this.#fishMotion.updateFishMotion(fishMotionIn);
    pipelineFrame.endStep();

    const forceData = motion.forceData;

    pipelineFrame.beginStep("resolve_player_force_budget");
    const rodControlIntent = this.#resolveRodControlIntent(
      fightInput,
      floatEntity,
      rodTipPosition,
      rodControlTargetAnchor,
      actualRodTipPosition,
      rodControlSystem,
    );
    const budgetIn = this.#playerForceBudgetInput;
    budgetIn.fightInput = fightInput;
    budgetIn.forceData = forceData;
    budgetIn.rodLimitKg = maxTackleLoadKg;
    budgetIn.physics = physics;
    budgetIn.rodControlIntent = rodControlIntent;
    const playerForceBudget = this.#playerPressure.resolvePlayerForceBudget(budgetIn);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("resolve_player_pressure_gain");
    const gainIn = this.#pressureGainInput;
    gainIn.playerForceBudget = playerForceBudget;
    gainIn.physics = physics;
    const playerPressureGainFrame = this.#playerPressure.resolvePlayerPressureGain(gainIn);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("resolve_player_tension_build_rate");
    const buildRateIn = this.#tensionBuildRateInput;
    buildRateIn.playerForceBudget = playerForceBudget;
    buildRateIn.physics = physics;
    const playerTensionBuildRateFrame = this.#playerPressure.resolvePlayerTensionBuildRate(buildRateIn);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("resolve_player_pressure_fatigue_application");
    const fatigueAppIn = this.#fatigueAppInput;
    fatigueAppIn.physics = physics;
    const playerPressureFatigueApplication =
      this.#playerPressure.buildPlayerPressureFatigueApplicationFrame(fatigueAppIn);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("resolve_drag_context");
    const dragContext = this.#resolveDragContext(
      hasReel,
      dragSupported,
      dragSystem,
      forceData,
      maxTackleLoadKg,
      rodLimitKg,
    );
    pipelineFrame.endStep();

    pipelineFrame.beginStep("resolve_rod_pull_and_retrieve");
    const rodPullIn = this.#rodPullInput;
    rodPullIn.dtSec = dtSec;
    rodPullIn.pullInput = pullInput;
    rodPullIn.floatEntity = floatEntity;
    rodPullIn.rodTipPosition = rodTipPosition;
    rodPullIn.rod = rod;
    rodPullIn.lineSystem = lineSystem;
    rodPullIn.rodPullSystem = rodPullSystem;
    rodPullIn.fishRetrieveSystem = this.#fishRetrieveSystem;
    rodPullIn.forceData = forceData;
    rodPullIn.lineStateBeforeFishMotion = motion.lineStateBeforeFishMotion;
    rodPullIn.fishCondition = fishCondition;
    rodPullIn.dragContext = dragContext;
    rodPullIn.physics = physics;
    rodPullIn.bounds = bounds;
    rodPullIn.checkWater = checkWater;
    rodPullIn.holdReelRecover = this.#lineRecovery.holdReelRecoverState;
    rodPullIn.isRecoverMode = isRecoverMode;
    rodPullIn.reel = reel;
    rodPullIn.rodLimitKg = rodLimitKg;
    rodPullIn.playerForceBudget = playerForceBudget;
    rodPullIn.playerPressureGain = playerPressureGainFrame;
    rodPullIn.playerTensionBuildRate = playerTensionBuildRateFrame;
    rodPullIn.playerPressureFatigue = playerPressureFatigueApplication;
    const rodPullFrame = this.#rodMovement.updateRodPull(rodPullIn);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("resolve_rod_control_x");
    const rodControlIn = this.#rodControlInput;
    rodControlIn.dtSec = dtSec;
    rodControlIn.input = fightInput;
    rodControlIn.floatEntity = floatEntity;
    rodControlIn.rodTipPosition = rodTipPosition;
    rodControlIn.rodControlTargetAnchor = rodControlTargetAnchor;
    rodControlIn.actualRodTipPosition = actualRodTipPosition;
    rodControlIn.lineSystem = lineSystem;
    rodControlIn.rodControlSystem = rodControlSystem;
    rodControlIn.forceData = forceData;
    rodControlIn.dragContext = dragContext;
    rodControlIn.stressSystem = stressSystem;
    rodControlIn.bounds = bounds;
    rodControlIn.checkWater = checkWater;
    rodControlIn.maxTackleLoadKg = maxTackleLoadKg;
    rodControlIn.rodLimitKg = rodLimitKg;
    rodControlIn.lineState = rodPullFrame.lineStateAfterPull;
    rodControlIn.fishRetrieveResult = rodPullFrame.fishRetrieveResult;
    rodControlIn.playerForceBudget = playerForceBudget;
    rodControlIn.rodControlIntent = rodControlIntent;
    rodControlIn.playerPressureGain = playerPressureGainFrame;
    rodControlIn.playerTensionBuildRate = playerTensionBuildRateFrame;
    rodControlIn.playerPressureFatigue = playerPressureFatigueApplication;
    const rodControlFrame = this.#rodMovement.updateRodControl(rodControlIn);
    pipelineFrame.endStep();

    const lineStateAfterControl =
      rodControlFrame.lineStateAfterControl || rodPullFrame.lineStateAfterPull;

    pipelineFrame.beginStep("preview_tension");
    const previewIn = this.#tensionPreviewInput;
    previewIn.dtSec = dtSec;
    previewIn.rodMotion = rodMotion;
    previewIn.tensionSystem = tensionSystem;
    previewIn.stressSystem = stressSystem;
    previewIn.forceData = forceData;
    previewIn.rodPullResult = rodPullFrame.rodPullResult;
    previewIn.fishRetrieveResult = rodPullFrame.fishRetrieveResult;
    previewIn.rodControlResult = rodControlFrame.rodControlResult;
    previewIn.dragContext = dragContext;
    previewIn.lineState = lineStateAfterControl;
    previewIn.hardLineLimit = rodPullFrame.hardLineLimitBeforeRelease;
    const tensionPreview = this.#landingTension.calculateTension(previewIn);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("update_rod_stroke_distance");
    const strokeIn = this.#strokeDistanceInput;
    strokeIn.rodPullSystem = rodPullSystem;
    strokeIn.previousLineState = rodPullFrame.lineStateBeforePull;
    // TK-425: include lateral rod control's distance change so beforeFishMotion -> beforePull -> afterControl has no gap.
    strokeIn.currentLineState = lineStateAfterControl;
    const strokeDistanceFrame = this.#rodMovement.recordRodStrokeDistance(strokeIn);
    pipelineFrame.endStep();

    const postStrokeRodPullResult = rodPullSystem.getState() ||
      rodPullFrame.rodPullResult;

    pipelineFrame.beginStep("recover_line");
    const recLoadIn = this.#recoveryLoadInput;
    recLoadIn.tensionResult = tensionPreview;
    recLoadIn.dragContext = dragContext;
    const recoveryLoad = this.#lineRecovery.resolveReelRecoveryLoad(recLoadIn);

    const holdRecIn = this.#holdReelRecoverInput;
    holdRecIn.dtMs = dtMs;
    holdRecIn.isPullMode = isPullMode;
    holdRecIn.hasReel = hasReel;
    holdRecIn.reel = reel;
    holdRecIn.rodPullResult = postStrokeRodPullResult;
    holdRecIn.tensionPreview = tensionPreview;
    holdRecIn.dragContext = dragContext;
    holdRecIn.physics = physics;
    holdRecIn.lineState = lineStateAfterControl;
    const holdReelRecover = this.#lineRecovery.updateHoldReelRecovery(holdRecIn);

    const autoRecIn = this.#autoRecoveryInput;
    autoRecIn.dtSec = dtSec;
    autoRecIn.reelSystem = reelSystem;
    autoRecIn.lineSystem = lineSystem;
    autoRecIn.reel = reel;
    autoRecIn.tensionKg = recoveryLoad.tensionKg;
    autoRecIn.blockedReason = recoveryLoad.blockedReason;
    autoRecIn.playerHoldActive = isPullMode;
    autoRecIn.strokeWonMeters = postStrokeRodPullResult.rodStrokeWonMeters;
    autoRecIn.slackMeters = tensionPreview.slackMeters;
    autoRecIn.fishDistanceMeters = lineStateAfterControl.distanceMeters;
    const autoRecovery = this.#lineRecovery.recoverRodStrokeCredit(autoRecIn);

    let holdRecoveredMeters = 0;
    if (holdReelRecover.recoveringLine) {
      const creditIn = this.#lineCreditInput;
      creditIn.dtSec = dtSec;
      creditIn.reelSystem = reelSystem;
      creditIn.lineSystem = lineSystem;
      creditIn.reel = reel;
      creditIn.tensionKg = recoveryLoad.tensionKg;
      creditIn.isRecoverMode = true;
      creditIn.loadLimitKg = holdReelRecover.reelMaxLoadKg;
      creditIn.maxRecoverMeters = holdReelRecover.maxMoveMeters;
      holdRecoveredMeters = this.#lineRecovery.recoverLineCredit(creditIn);
    }
    const virtualIn = this.#virtualRecoverInput;
    virtualIn.dtSec = dtSec;
    virtualIn.tensionKg = recoveryLoad.tensionKg;
    const virtualRecoveredMeters = lineSystem.recoverVirtualLine(virtualIn);

    const recoverFrame = this.#recoverFrame;
    recoverFrame.holdReelRecover = holdReelRecover;
    recoverFrame.autoRecovery = autoRecovery;
    recoverFrame.virtualRecoveredMeters = virtualRecoveredMeters;
    recoverFrame.recoveredMeters = autoRecovery.recoveredMeters + holdRecoveredMeters;
    recoverFrame.autoRecoveredMeters = autoRecovery.recoveredMeters;
    recoverFrame.holdRecoveredMeters = holdRecoveredMeters;
    pipelineFrame.endStep();

    pipelineFrame.beginStep("update_player_reel_fatigue_session");
    this.#reelFatigueSessionInput.recoverFrame = recoverFrame;
    const playerReelFatigueSessionFrame =
      this.#playerPressure.updatePlayerReelFatigueSession(this.#reelFatigueSessionInput);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("resolve_player_pressure_fatigue_source");
    const fSourceIn = this.#fatigueSourceInput;
    fSourceIn.physics = physics;
    fSourceIn.recoverFrame = recoverFrame;
    fSourceIn.playerReelFatigueSession = playerReelFatigueSessionFrame;
    fSourceIn.rodPullResult = postStrokeRodPullResult;
    fSourceIn.rodControlResult = rodControlFrame.rodControlResult;
    const playerPressureFatigueSourceFrame =
      this.#playerPressure.resolvePlayerPressureFatigueSource(fSourceIn);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("update_player_pressure_fatigue");
    const fUpdateIn = this.#fatigueUpdateInput;
    fUpdateIn.dtSec = dtSec;
    fUpdateIn.physics = physics;
    fUpdateIn.appliedFrame = playerPressureFatigueApplication;
    fUpdateIn.sourceFrame = playerPressureFatigueSourceFrame;
    fUpdateIn.rodPullResult = postStrokeRodPullResult;
    fUpdateIn.rodControlResult = rodControlFrame.rodControlResult;
    const playerPressureFatigueFrame =
      this.#playerPressure.updatePlayerPressureFatigueFrame(fUpdateIn);
    pipelineFrame.endStep();

    const slowdownIn = this.#slowdownInput;
    slowdownIn.target = this.#lineRecoveryFishSlowdownState;
    slowdownIn.autoRecoveredMeters = recoverFrame.autoRecoveredMeters;
    slowdownIn.holdRecoveredMeters = recoverFrame.holdRecoveredMeters;
    slowdownIn.config =
      this.#physicsConfig.getReelRecoveryConfig() ||
      physics?.fight?.reelRecovery ||
      this.#emptyObject;
    this.#recoveryFishSlowdownPolicy.update(slowdownIn);

    const recoveredMeters = recoverFrame.recoveredMeters;
    // TK-425: a pole's GOD MODE virtual reel recovery also frees rod stroke credit (TK-364).
    this.#recoverStrokeInput.recoveredMeters =
      recoverFrame.autoRecoveredMeters + recoverFrame.virtualRecoveredMeters;
    rodPullSystem.recoverStroke(this.#recoverStrokeInput);

    pipelineFrame.beginStep("resolve_line_constraint");
    const lineLimitIn = this.#lineLimitInput;
    lineLimitIn.floatEntity = floatEntity;
    lineLimitIn.rodTipPosition = rodTipPosition;
    lineLimitIn.lineSystem = lineSystem;
    lineLimitIn.dragSystem = dragSystem;
    lineLimitIn.dragContext = dragContext;
    lineLimitIn.tensionResult = tensionPreview;
    lineLimitIn.physics = physics;
    lineLimitIn.velocity = motion.velocity;
    lineLimitIn.hardLineLimitBeforeRelease = rodPullFrame.hardLineLimitBeforeRelease;
    const lineLimit = this.#lineRecovery.resolveLineLimit(lineLimitIn);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("inspect_pole_fight_sector");
    const poleSectorIn = this.#poleSectorInput;
    poleSectorIn.floatEntity = floatEntity;
    poleSectorIn.rodTipPosition = rodTipPosition;
    poleSectorIn.lineSystem = lineSystem;
    const sectorFrame = this.#poleSector.inspectPoleFightSector(poleSectorIn);
    pipelineFrame.endStep();

    const finalLineState = sectorFrame.lineState || lineLimit.lineState;
    const finalLineConstraintState =
      lineLimit.lineConstraintState ||
      rodControlFrame.lineConstraintState ||
      motion.lineConstraintStateBeforeFishMotion;

    pipelineFrame.beginStep("update_final_tension");
    const finalTensionIn = this.#finalTensionInput;
    finalTensionIn.rodMotion = rodMotion;
    finalTensionIn.tensionSystem = tensionSystem;
    finalTensionIn.stressSystem = stressSystem;
    finalTensionIn.forceData = forceData;
    finalTensionIn.rodPullResult = postStrokeRodPullResult;
    finalTensionIn.fishRetrieveResult = rodPullFrame.fishRetrieveResult;
    finalTensionIn.rodControlResult = rodControlFrame.rodControlResult;
    finalTensionIn.dragContext = dragContext;
    finalTensionIn.lineState = finalLineState;
    finalTensionIn.hardLineLimit =
      !!lineLimit.hardLineLimit ||
      !!finalLineConstraintState?.hardLineLimit;
    finalTensionIn.dtSec = dtSec;
    finalTensionIn.pullInput = pullInput;
    const tensionResult = this.#landingTension.updateTension(finalTensionIn);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("resolve_landing_frame");
    const landingIn = this.#landingFrameInput;
    landingIn.forceData = forceData;
    landingIn.lineState = finalLineState;
    landingIn.tensionResult = tensionResult;
    const landingFrame = this.#landingTension.buildLandingFrame(landingIn);
    pipelineFrame.endStep();

    pipelineFrame.beginStep("resolve_stamina_frame");
    const staminaIn = this.#staminaInput;
    staminaIn.forceData = forceData;
    staminaIn.rodPullResult = postStrokeRodPullResult;
    staminaIn.rodControlResult = rodControlFrame.rodControlResult;
    staminaIn.fishRetrieveResult = rodPullFrame.fishRetrieveResult;
    staminaIn.lineState = finalLineState;
    staminaIn.stressSystem = stressSystem;
    staminaIn.fishCondition = fishCondition;
    staminaIn.floatEntity = floatEntity;
    staminaIn.rodTipPosition = rodTipPosition;
    staminaIn.physics = physics;
    staminaIn.fightInput = fightInput;
    staminaIn.dtSec = dtSec;
    staminaIn.isPullMode = isPullMode;
    staminaIn.isRecoverMode = isRecoverMode;
    staminaIn.holdReelRecover = holdReelRecover;
    staminaIn.playerPressureFatigue = playerPressureFatigueFrame;
    const staminaFrame = this.#staminaFrameBuilder.buildStaminaFrame(staminaIn);
    pipelineFrame.endStep();

    const rodPullDisplay = rodPullSystem.getState();

    const snapshotInput = this.#snapshotInput;
    snapshotInput.dtSec = dtSec;
    snapshotInput.forceData = forceData;
    snapshotInput.dragSystem = dragSystem;
    snapshotInput.lineState = finalLineState;
    snapshotInput.finalRecoverableLineMeters = lineLimit.finalRecoverableLineMeters;
    snapshotInput.initialRecoverableLineMeters = rodPullFrame.initialRecoverableLineMeters;
    snapshotInput.actualSlackMeters = tensionResult.slackMeters;
    snapshotInput.releaseResult = lineLimit.releaseResult;
    snapshotInput.recoveredMeters = recoveredMeters;
    snapshotInput.autoRecovery = recoverFrame.autoRecovery;
    snapshotInput.strokeDistanceFrame = strokeDistanceFrame;
    snapshotInput.prePullStrokeDistanceFrame = rodPullFrame.prePullStrokeDistanceFrame;
    snapshotInput.autoRecoveredMeters = recoverFrame.autoRecoveredMeters;
    snapshotInput.holdRecoveredMeters = recoverFrame.holdRecoveredMeters;
    snapshotInput.hardLineLimit = lineLimit.hardLineLimit;
    snapshotInput.constraintResult = lineLimit.constraintResult;
    snapshotInput.rodPullDisplay = rodPullDisplay;
    snapshotInput.rodPullResult = postStrokeRodPullResult;
    snapshotInput.rodPullMoveMeters = rodPullFrame.rodPullMoveMeters;
    snapshotInput.rodControlResult = rodControlFrame.rodControlResult;
    snapshotInput.rodControlMoveMeters = rodControlFrame.rodControlMoveMeters;
    snapshotInput.rodControlMovePx = rodControlFrame.rodControlMovePx;
    snapshotInput.rodControlMovementBlockReason = rodControlFrame.rodControlMovementBlockReason;
    snapshotInput.lineConstraintState = finalLineConstraintState;
    snapshotInput.holdReelRecoverMoveMeters = rodPullFrame.holdReelRecoverMoveMeters;
    snapshotInput.previousReelHoldEngaged = rodPullFrame.previousReelHoldEngaged;
    snapshotInput.previousReelHoldActive = rodPullFrame.previousReelHoldActive;
    snapshotInput.rodPullMovementBlockReason = rodPullFrame.rodPullMovementBlockReason;
    snapshotInput.reelHoldMovementBlockReason = rodPullFrame.reelHoldMovementBlockReason;
    snapshotInput.hardTensionBlocked = rodPullFrame.hardTensionBlocked;
    snapshotInput.fishRetrieveResult = rodPullFrame.fishRetrieveResult;
    snapshotInput.landingFrame = landingFrame;
    snapshotInput.staminaFrame = staminaFrame;
    snapshotInput.tensionResult = tensionResult;
    snapshotInput.stressSystem = stressSystem;
    snapshotInput.physics = physics;
    snapshotInput.isPullMode = isPullMode;
    snapshotInput.isRecoverMode = isRecoverMode;
    snapshotInput.holdReelRecover = holdReelRecover;
    snapshotInput.dragContext = dragContext;
    snapshotInput.playerForceBudget = playerForceBudget;
    snapshotInput.playerPressureGain = playerPressureGainFrame;
    snapshotInput.playerTensionBuildRate = playerTensionBuildRateFrame;
    snapshotInput.playerReelFatigueSession = playerReelFatigueSessionFrame;
    snapshotInput.playerPressureFatigue = playerPressureFatigueFrame;
    snapshotInput.poleFightSectorFrame = sectorFrame;
    snapshotInput.fishCondition = fishCondition;

    pipelineFrame.beginStep("write_debug_snapshot");
    this.#writeFightFrame(snapshotInput);
    if (this.#diagnosticsSnapshotBuilder) {
      this.#debug = this.#diagnosticsSnapshotBuilder.build(snapshotInput, {
        fightFrame: this.#fightFrame,
        physicsConfig: this.#physicsConfig,
        playerPullMotion: this.#playerPullMotionSmoother.getDiagnostics(),
        playerMaxPowerY: this.#playerMaxPowerY,
      });
    }
    pipelineFrame.endStep();

    stressSystem.setFightFrame(this.#fightFrame);
    if (this.#diagnosticsSnapshotBuilder) {
      this.#debug.fightPipeline = pipelineFrame.toDebugData();
      stressSystem.setDiagnostics(this.#debug);
    }

    const controlFrame = this.#controlFrame;
    controlFrame.pullHeld = isPullMode;
    controlFrame.slackLine = tensionResult.slackLine === true;

    const forces = this.#stepForces;
    forces.pX = rodControlFrame.rodControlResult?.forceKg || 0;
    forces.pY = rodPullFrame.rodPullResult.forceKg;
    forces.fX = forceData.targetVelocity.x;
    forces.fY = forceData.targetVelocity.y;

    const stepFightFrame = this.#stepFightFrame;
    stepFightFrame.landing = landingFrame;
    stepFightFrame.stamina = staminaFrame;

    const result = this.#stepResult;
    result.pMax = this.#playerMaxPowerY;
    result.fMag = forceData.totalFishForceKg;
    result.forceData = forceData;
    return result;
  }

  #getDtSec(dtMs, physics) {
    return Math.min(
      Math.max(0, Number(dtMs) || 0),
      this.#physicsConfig.getMaxDtMs() ?? 50,
    ) / 1000;
  }

  #composeFightInput(input) {
    const source = input || this.#emptyObject;
    const target = this.#composedInputScratch;
    Object.assign(target, source);

    let actions = source.fightActions;
    if (!actions) {
      const opts = this.#composeOptions;
      opts.keys = this.#config?.input?.keys || this.#emptyObject;
      opts.rodControlInput =
        this.#physicsConfig?.getRodControlConfig?.()?.input ||
        this.#config?.physics?.fight?.rodControl?.input ||
        this.#emptyObject;
      actions = this.#fightInputActionComposer.compose(source, opts);
    }

    if (!actions?.hold || !actions?.lateralControl) {
      target.fightActions = null;
      return target;
    }

    target.fightActions = actions;
    target.isPulling = !!actions.hold.active;
    target.holdInputRatio = Number(actions.hold.ratio) || 0;
    target.holdInputSource = actions.hold.source || "none";
    target.rodControlActive = !!actions.lateralControl.active;
    target.rodControlDirectionX = actions.lateralControl.directionX || 0;
    target.rodControlInputRatio = Math.max(
      0,
      Math.min(1, Number(actions.lateralControl.inputRatio) || 0),
    );
    target.rodControlInputSource = actions.lateralControl.source || "none";
    return target;
  }

  #updateInput(input, pullInputMapper, dragSystem, dtSec) {
    let pullInput = pullInputMapper.update(input);
    if (!pullInput) {
      pullInput = this.#fallbackPullInput;
      pullInput.pullHeld = !!input?.isPulling;
      pullInput.pullStartedThisFrame = !!input?.isPulling;
      pullInput.pullReleasedThisFrame = false;
    }
    dragSystem.update(input, dtSec);
    return pullInput;
  }

  #resolveRodControlIntent(
    fightInput,
    floatEntity,
    rodTipPosition,
    rodControlTargetAnchor,
    actualRodTipPosition,
    rodControlSystem,
  ) {
    if (!rodControlSystem?.resolveIntent) return null;
    const intentIn = this.#rodControlIntentInput;
    intentIn.inputState = fightInput;
    intentIn.fishPosition = floatEntity.getPosition();
    intentIn.rodTipPosition = rodTipPosition;
    intentIn.baseRodTipPosition = rodControlTargetAnchor || rodTipPosition;
    intentIn.actualRodTipPosition = actualRodTipPosition;
    intentIn.config = this.#physicsConfig.getRodControlConfig() || this.#emptyObject;
    return rodControlSystem.resolveIntent(intentIn);
  }

  #resolveRodControlTargetAnchor(
    currentBaseRodTipPosition,
    castBaseRodTipPosition,
    physics,
  ) {
    const config =
      this.#physicsConfig.getRodControlConfig() ||
      physics?.fight?.rodControl ||
      this.#emptyObject;
    const requestedMode =
      config.alignment?.targetAnchorMode === "cast_base"
        ? "cast_base"
        : "current_base";
    const mode =
      requestedMode === "cast_base" && hasFinitePoint(castBaseRodTipPosition)
        ? "cast_base"
        : "current_base";
    const source =
      mode === "cast_base"
        ? castBaseRodTipPosition
        : currentBaseRodTipPosition;
    if (!hasFinitePoint(source)) return null;
    const anchor = this.#targetAnchor;
    anchor.x = Number(source.x);
    anchor.y = Number(source.y);
    anchor.mode = mode;
    return anchor;
  }

  #resolveDragContext(hasReel, dragSupported, dragSystem, forceData, maxTackleLoadKg, rodLimitKg) {
    const clampedDrag = Math.max(0, Math.min(1, Number(dragSystem.value) || 0));
    const player = forceData?.player || this.#emptyObject;
    const fallbackDragLimitKg = dragSupported
      ? Number(player.dragLimitKg) || 0
      : maxTackleLoadKg;
    const effectiveDragLimitKg = Number.isFinite(Number(player.effectiveDragLimitKg))
      ? Number(player.effectiveDragLimitKg)
      : fallbackDragLimitKg;
    const lockIn = this.#dragLockInput;
    lockIn.dragSupported = dragSupported;
    lockIn.dragRatio = clampedDrag;
    lockIn.dragLimitKg = effectiveDragLimitKg;
    lockIn.weakestTackleLimitKg = maxTackleLoadKg;
    const dragLocked = DragLockPolicy.isLocked(lockIn);
    const dragOpen =
      dragSupported &&
      !dragLocked &&
      clampedDrag <= 0.000001;

    const ctx = this.#dragContext;
    ctx.clampedDrag = clampedDrag;
    ctx.maxTackleLoadKg = maxTackleLoadKg;
    ctx.rodLimitKg = rodLimitKg;
    ctx.effectiveDragLimitKg = effectiveDragLimitKg;
    ctx.dragLocked = dragLocked;
    ctx.dragOpen = dragOpen;
    ctx.hasReel = hasReel;
    ctx.dragSupported = dragSupported;
    return ctx;
  }

  resetPlayerPullMotion() {
    this.#playerPullMotionSmoother.reset();
    this.#poleSector.reset();
    this.#staminaFrameBuilder.reset();
    this.#playerPressure.reset();
    this.#landingTension.reset();
    this.#lineRecovery.reset();
    this.#fishMotion.reset();
    this.#recoveryFishSlowdownPolicy.reset(
      this.#lineRecoveryFishSlowdownState,
    );
  }

  // Production read model of the fight frame: every value that gameplay, HUD and render read, written in place
  // each step. The DEV snapshot reads these same values instead of recomputing them.
  #writeFightFrame({
    forceData,
    lineState,
    releaseResult,
    hardLineLimit,
    rodPullDisplay,
    rodPullResult,
    rodPullMovementBlockReason,
    rodControlResult,
    rodControlMovementBlockReason,
    fishRetrieveResult,
    landingFrame,
    tensionResult,
    stressSystem,
    dragContext,
    playerPressureFatigue,
    poleFightSectorFrame,
  }) {
    const frame = this.#fightFrame;
    // Fish force values the snapshot takes from its first spread source.
    frame.fishWeightKg = forceData.diagnostics?.fishWeightKg;
    frame.lastDash = forceData.diagnostics?.lastDash;
    frame.activeRodPullForceKg = rodPullResult.forceKg;
    frame.dragLimitKg = dragContext.effectiveDragLimitKg;
    frame.dragLocked = dragContext.dragLocked;
    frame.dragSupported = !!dragContext.dragSupported;
    frame.effectiveRodHoldKg = fishRetrieveResult?.effectiveRodHoldKg ?? rodPullResult.effectiveForceKg;
    frame.fishTensionKg = tensionResult.fishTensionKg;
    frame.hardLineLimit = hardLineLimit;
    frame.holdTensionRatio = rodPullResult.holdTensionRatio;
    const landingMode = landingFrame.mode;
    frame.landingInZone = !!landingFrame.inLandingZone;
    frame.landingActive = !!landingMode.active;
    frame.landingLoadKg = landingMode.loadKg;
    frame.landingStartKg = landingMode.startKg;
    frame.landingFullKg = landingMode.fullKg;
    frame.landingProgressRatio = landingMode.progressRatio;
    frame.landingElapsedSec = landingMode.elapsedSec;
    frame.landingDurationSec = landingMode.durationSec;
    frame.landingZoneKg = landingMode.zoneActive ? landingMode.zoneKg : 0;
    frame.landingEndReason = landingMode.endReason;
    frame.lineCanRelease = hasLineReserve(lineState);
    frame.lineDistanceMeters = lineState.distanceMeters;
    frame.lineReleasedThisFrameMeters = releaseResult.releasedMeters;
    frame.lineRemainingMeters = lineState.remainingMeters;
    frame.playerHoldTensionKg = tensionResult.playerHoldTensionKg;
    frame.playerPressureFatigueEfficiency = playerPressureFatigue?.appliedEfficiency ??
      playerPressureFatigue?.efficiency ??
      1;
    frame.playerPressureFatigueEnabled = playerPressureFatigue?.enabled === true;
    frame.playerPressureFatigueGraceDurationMs = playerPressureFatigue?.graceDurationMs ?? 0;
    frame.playerPressureFatigueGraceElapsedMs = playerPressureFatigue?.graceElapsedMs ?? 0;
    frame.playerPressureFatigueProgress = playerPressureFatigue?.fatigueProgress ?? 0;
    frame.playerPressureFatigueRecoveryProgress = playerPressureFatigue?.recoveryProgress ?? 0;
    frame.playerPressureFatigueSourceActive = playerPressureFatigue?.sourceActive === true;
    frame.playerPressureFatigueSourceMode = playerPressureFatigue?.sourceMode || "reel_hold_session";
    frame.playerPressureFatigueState = playerPressureFatigue?.stateName || "idle";
    frame.poleFightSectorActive = poleFightSectorFrame?.active === true;
    frame.poleFightSectorClamped =
      poleFightSectorFrame?.clamped === true ||
      forceData?.fightMovementFrame?.poleFightSectorClamped === true ||
      rodPullMovementBlockReason === "pole_fight_sector" ||
      rodControlMovementBlockReason === "pole_fight_sector";
    frame.poleFightSectorLimitRadiusPx = Math.max(0, Number(poleFightSectorFrame?.limitRadiusPx) || 0);
    frame.rawTensionKg = tensionResult.rawTensionKg;
    frame.rodSideReliefKg = tensionResult.rodSideReliefKg;
    frame.rodSideReliefActive = tensionResult.rodSideReliefActive;
    frame.uncompensatedTensionKg = tensionResult.uncompensatedTensionKg;
    frame.reelSlip = releaseResult.didSlip;
    frame.rodControlActive = !!rodControlResult?.active;
    frame.rodControlBlockedReason = rodControlResult?.blockedReason || "none";
    frame.rodControlDirectionFactor = rodControlResult?.directionFactor ?? 0;
    frame.rodControlDirectionX = rodControlResult?.directionX ?? 0;
    frame.rodControlInputDirectionX = rodControlResult?.inputDirectionX ?? 0;
    frame.rodControlInputRatio = rodControlResult?.inputRatio ?? 0;
    frame.rodControlLoadReserveRatio = rodControlResult?.loadReserveRatio ?? 0;
    frame.rodControlMovementBlockReason = rodControlMovementBlockReason ||
      rodControlResult?.blockedReason ||
      "none";
    frame.rodControlPlayerTensionKg = rodControlResult?.playerTensionKg ?? 0;
    frame.rodHoldMaxKg = rodPullResult.rodHoldMaxKg;
    frame.rodPullBlockedReason = rodPullDisplay.blockedReason;
    frame.rodPullDragSlipping = rodPullDisplay.dragSlipping;
    frame.rodStrokeCapacityMeters = rodPullDisplay.rodStrokeCapacityMeters;
    frame.rodStrokeRatio = rodPullDisplay.rodStrokeRatio;
    frame.rodStrokeUnrecoveredMeters = rodPullDisplay.rodStrokeUnrecoveredMeters;
    frame.shouldSlipDrag = !!fishRetrieveResult?.shouldSlipDrag;
    frame.totalTensionKg = tensionResult.totalTensionKg;
    this.#playerMaxPowerY = stressSystem.getEffectiveMaxTackleLoadKg() || 0;
  }

  getDiagnostics() {
    return this.#debug;
  }

  #getRuntimePhysicsConfig() {
    return this.#config.physics || {};
  }

}
