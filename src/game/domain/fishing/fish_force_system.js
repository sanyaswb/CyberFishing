import { DragForceCalculator } from "./drag_force_calculator.js";
import { DragLockPolicy } from "./drag_lock_policy.js";
import { EnduranceMovementDebuffCalculator } from "./endurance/endurance_movement_debuff_calculator.js";
import { FishFightDirectionResolver } from "./fish_fight_direction_resolver.js";
import { FishPhysicsProfile } from "../fish/fish_physics_profile.js";
import { HoldOppositionResolver } from "./hold_opposition_resolver.js";
import { PlayerForceSystem } from "./player_force_system.js";
import { SimpleFightForceCalculator } from "./simple_fight_force_calculator.js";
import { Vector2 } from "../../../engine/math/vector2.js";
import { clampUnit } from "../../../engine/math/number_normalization.js";

export class FishForceSystem {
  #fish;
  #config;
  #scratchB = new Vector2(0, 0);
  #directionResolver = new FishFightDirectionResolver();
  #targetVelocity = new Vector2(0, 0);
  #tautTargetVelocity = new Vector2(0, 0);
  #playerForceSystem;
  #forceCalculator = new SimpleFightForceCalculator();
  #holdOppositionResolver = new HoldOppositionResolver();
  #dragForceCalculator = new DragForceCalculator();
  #enduranceMovementDebuffCalculator = new EnduranceMovementDebuffCalculator();
  #physicsConfig;
  #diagnostics = {};
  // Spec 192: the result, its diagnostics and the endurance debug fields are records of this system, written in
  // place every calculate() and valid until the next one (no new object per fight step).
  #result = {};
  #enduranceMovementDebug = {};
  #forceInput = {};
  #fishForceFrame = {};
  #fishForceBeforeExhaustionFrame = {};
  // The fish's runtime physics normalized once per physics object (the fish replaces the object when it changes).
  #fishPhysicsSource = null;
  #fishPhysics = null;
  #emptyObject = Object.freeze({});
  #debuffIn = { fishCondition: null, maxEndurance: 0, fishPhysics: null };
  #movementIntentScratch = { radial: 1, lateral: 0 };
  #dirResolveIn = { fishPosition: null, rodTipPosition: null, radialIntent: 0, lateralIntent: 0 };
  #oppIn = { moveDir: null, awayDir: null };
  #dirInfoIn = { opposition: 0, directionConfig: null };
  #holdOppIn = { activeRodHoldKg: 0, fishDirectionState: "away", directionConfig: null };
  #playerForceIn = {
    fishPosition: null,
    rodTipPosition: null,
    input: null,
    rod: null,
    reel: null,
    physics: null,
    totalFishForceKg: 0,
    playerMaxLoadKg: 0,
    dragRatio: 0,
  };
  #dragLockIn = { dragSupported: false, dragRatio: 0, dragLimitKg: 0, weakestTackleLimitKg: 0 };
  #speedIn = {
    forceKg: 0,
    waterMotionResistance: 1000,
    waterSpeedMultiplier: 64,
    fishBaseSpeed: 1,
    fishStateSpeedMultiplier: 1,
    pixelsPerMeter: 50,
  };
  #modelVelocityScratch = { x: 0, y: 0 };
  #dragIn = {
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

  constructor({ fish, config }) {
    for (const method of ["getPhysicsConfig", "getLastDashDiagnostics", "getInitialPower", "getPower", "getPowerBeforeMastery", "getPowerDebuff", "evaluateLastDashTrigger", "handleFightEvent"]) {
      if (typeof fish?.[method] !== "function") {
        throw new TypeError(`FishForceSystem requires Fish.${method}`);
      }
    }
    this.#fish = fish;
    this.#config = config || {};
    this.#physicsConfig = this.#resolvePhysicsConfigAdapter(this.#config);
    for (const method of ["getPixelsPerMeter", "getDirectionForceConfig", "getWaterConfig", "getCurrentInfluenceMultiplier", "getInputSteeringBlend", "getRodHoldConfig", "getRodAnglePenaltyConfig"]) {
      if (typeof this.#physicsConfig?.[method] !== "function") {
        throw new TypeError(`FishForceSystem requires FightPhysicsConfigAdapter.${method}`);
      }
    }
    this.#playerForceSystem = new PlayerForceSystem({
      physicsConfig: this.#physicsConfig,
    });
  }

  calculate({
    dtMs,
    fishPosition,
    fishVelocity,
    rodTipPosition,
    fishCondition,
    dragRatio,
    input,
    rod,
    reel,
    playerMaxLoadKg,
    activeRodHoldKg = 0,
    lineHasReserve = true,
    lineTaut = true,
    env,
    fishSpeedMultiplier = 1,
  }) {
    const physics = this.#getRuntimePhysicsConfig();
    const pixelsPerMeter = Math.max(
      1,
      Number(this.#physicsConfig.getPixelsPerMeter()) || 50,
    );
    const rawFishPhysics = this.#fish.getPhysicsConfig() || this.#emptyObject;
    if (rawFishPhysics !== this.#fishPhysicsSource) {
      this.#fishPhysicsSource = rawFishPhysics;
      this.#fishPhysics = FishPhysicsProfile.toRuntimeConfig(rawFishPhysics);
    }
    const fishPhysics = this.#fishPhysics;

    const maxStamina = this.#firstFiniteNumber(
      fishCondition?.maxStamina,
      fishCondition?.maxPoints,
      0,
    );
    const maxEndurance = this.#firstFiniteNumber(
      fishCondition?.maxEndurance,
      fishCondition?.maxPoints,
      0,
    );
    const staminaRatio = maxStamina
      ? clampUnit(fishCondition.currentStamina / maxStamina)
      : 1;
    const exhaustionProgress = maxEndurance
      ? clampUnit(1 - fishCondition.currentExhaustion / maxEndurance)
      : 0;
    const debuffIn = this.#debuffIn;
    debuffIn.fishCondition = fishCondition;
    debuffIn.maxEndurance = maxEndurance;
    debuffIn.fishPhysics = fishPhysics;
    const enduranceMovementDebuff = this.#calculateEnduranceMovementDebuff(debuffIn);
    const behavior = this.#fish.getBehavior(dtMs, enduranceMovementDebuff);
    const enduranceMovementDebug =
      this.#enduranceMovementDebugFields(enduranceMovementDebuff, behavior);
    const lastDashDebug = this.#fish.getLastDashDiagnostics() || this.#emptyObject;

    const behaviorPullValue = this.#numberOrDefault(
      behavior.forceMultiplier ?? behavior.pullMult,
      1,
    );
    let movementIntent = behavior.movementIntent;
    if (!movementIntent) {
      movementIntent = this.#movementIntentScratch;
      movementIntent.radial = behaviorPullValue;
      movementIntent.lateral = Number(behavior.moveX) || 0;
    }
    const drIn = this.#dirResolveIn;
    drIn.fishPosition = fishPosition;
    drIn.rodTipPosition = rodTipPosition;
    drIn.radialIntent = movementIntent.radial;
    drIn.lateralIntent = movementIntent.lateral;
    const moveDir = this.#directionResolver.resolve(drIn);

    const awayDir = this.#scratchB
      .set(fishPosition.x - rodTipPosition.x, fishPosition.y - rodTipPosition.y);
    if (awayDir.length() <= 0.001) {
      awayDir.set(0, -1);
    } else {
      awayDir.normalize();
    }

    const currentVelocity = this.#getCurrentVelocityPxPerSec(env, physics);
    const relativeVelocityX =
      (Number(fishVelocity?.x) || 0) - (Number(currentVelocity?.x) || 0);
    const relativeVelocityY =
      (Number(fishVelocity?.y) || 0) - (Number(currentVelocity?.y) || 0);
    const relativeSpeedMps =
      Math.hypot(relativeVelocityX, relativeVelocityY) / pixelsPerMeter;
    const oppIn = this.#oppIn;
    oppIn.moveDir = moveDir;
    oppIn.awayDir = awayDir;
    const opposition = this.#calculateOpposition(oppIn);
    const dirConfig = this.#physicsConfig.getDirectionForceConfig();
    const diIn = this.#dirInfoIn;
    diIn.opposition = opposition;
    diIn.directionConfig = dirConfig;
    const directionInfo = this.#calculateDirectionInfo(diIn);
    const hoIn = this.#holdOppIn;
    hoIn.activeRodHoldKg = activeRodHoldKg;
    hoIn.fishDirectionState = directionInfo.name;
    hoIn.directionConfig = dirConfig;
    const holdOpposition = this.#holdOppositionResolver.resolve(hoIn);
    const directionMultiplier = directionInfo.multiplier;
    const configuredFishBasePower = this.#firstFiniteNumber(
      fishPhysics.forceProfile?.basePower,
      fishPhysics.basePower,
      1,
    );
    const fishInitialPower = this.#firstFiniteNumber(
      this.#fish.getInitialPower(),
      configuredFishBasePower,
    );
    const fishCurrentPower = this.#firstFiniteNumber(
      this.#fish.getPower(),
      fishInitialPower,
    );
    const fishPowerBeforeMastery = this.#firstFiniteNumber(
      this.#fish.getPowerBeforeMastery(),
      fishCurrentPower,
    );
    const fishPowerDebuff = this.#firstFiniteNumber(
      this.#fish.getPowerDebuff(),
      Math.max(0, fishInitialPower - fishPowerBeforeMastery),
      0,
    );
    const fishPowerRatio = fishInitialPower > 0
      ? Math.max(0, fishCurrentPower / fishInitialPower)
      : 1;
    const fishBasePower = configuredFishBasePower * fishPowerRatio;
    const rawFishBaseSpeed = this.#firstFiniteNumber(
      fishPhysics.movementProfile?.baseSpeed,
      fishPhysics.baseSpeed,
      1,
    );
    const fishBaseSpeedMultiplier = this.#positiveOrDefault(
      fishSpeedMultiplier,
      1,
    );
    const fishBaseSpeed = rawFishBaseSpeed * fishBaseSpeedMultiplier;
    const waterConfig = this.#physicsConfig.getWaterConfig() || this.#emptyObject;
    const behaviorPowerRatio = Math.max(
      0,
      Number(
        behavior.runtimeForceMultiplier ??
          behavior.forceMultiplier ??
          behaviorPullValue,
      ) || 0,
    );
    const behaviorTargetPowerRatio = Math.max(
      0,
      Number(
        behavior.targetForceMultiplier ??
          behavior.forceMultiplier ??
          behaviorPullValue,
      ) || 0,
    );
    const behaviorSpeedRatio = Math.max(
      0,
      Number(behavior.speedMultiplier ?? Math.abs(behavior.moveX || 0)) || 0,
    );
    // Spec 192: one input record for both force frames (they differ only in the base power), two result records.
    const forceInput = this.#forceInput;
    forceInput.fishWeightKg = this.#fish.getWeight();
    forceInput.fishBasePower = fishBasePower;
    forceInput.fishBaseSpeed = fishBaseSpeed;
    forceInput.fishStateForceMultiplier = behaviorPowerRatio;
    forceInput.fishStateSpeedMultiplier = behaviorSpeedRatio;
    forceInput.directionMultiplier = directionMultiplier;
    forceInput.tautBodyResistancePerKg = waterConfig.tautBodyResistancePerKg;
    forceInput.rodLimitKg = 0;
    forceInput.rodHoldKg = 0;
    forceInput.waterMotionResistance = waterConfig.motionResistance;
    forceInput.waterSpeedMultiplier = waterConfig.speedMultiplier;
    const fishForceFrame = this.#forceCalculator.calculate(forceInput, this.#fishForceFrame);
    forceInput.fishBasePower = configuredFishBasePower;
    const fishForceBeforeExhaustionFrame =
      this.#forceCalculator.calculate(forceInput, this.#fishForceBeforeExhaustionFrame);
    const currentStateMaxActiveForceKg =
      fishForceFrame.fishPassiveKg *
      behaviorTargetPowerRatio *
      directionMultiplier;
    const fishCurrentStateMaxForceKg =
      fishForceFrame.fishPassiveKg + currentStateMaxActiveForceKg;
    const stateMaxForceWithoutPowerDebuffKg =
      fishForceBeforeExhaustionFrame.fishPassiveKg +
      fishForceBeforeExhaustionFrame.fishPassiveKg *
        behaviorTargetPowerRatio *
        directionMultiplier;
    const fishBaseForcePowerLossKg = Math.max(
      0,
      fishForceBeforeExhaustionFrame.fishPassiveKg -
        fishForceFrame.fishPassiveKg,
    );
    const fishStateMaxForcePowerLossKg = Math.max(
      0,
      stateMaxForceWithoutPowerDebuffKg - fishCurrentStateMaxForceKg,
    );
    const staticForceKg = fishForceFrame.fishPassiveKg;
    const totalFishForceKg = fishForceFrame.fishOppositionKg;

    const pfIn = this.#playerForceIn;
    pfIn.fishPosition = fishPosition;
    pfIn.rodTipPosition = rodTipPosition;
    pfIn.input = input;
    pfIn.rod = rod;
    pfIn.reel = reel;
    pfIn.physics = physics;
    pfIn.totalFishForceKg = totalFishForceKg;
    pfIn.playerMaxLoadKg = playerMaxLoadKg;
    pfIn.dragRatio = dragRatio;
    const playerData = this.calculatePlayerForce(pfIn);
    const hasReel = !!reel?.hasReel?.();
    const dragSupported = hasReel && reel?.hasDrag?.() !== false;
    // TK-411 / TK-415: locked like the rest of the fight (FightPhysicsOrchestrator drag context) — no drag, or fully
    // closed and not weaker than the weakest tackle part (playerMaxLoadKg).
    const dlIn = this.#dragLockIn;
    dlIn.dragSupported = dragSupported;
    dlIn.dragRatio = dragRatio;
    dlIn.dragLimitKg = playerData.effectiveDragLimitKg;
    dlIn.weakestTackleLimitKg = playerMaxLoadKg;
    const dragLocked = DragLockPolicy.isLocked(dlIn);

    const outwardRatio = Math.max(
      0,
      moveDir.x * awayDir.x + moveDir.y * awayDir.y,
    );
    const fishWonForceKg = Math.max(
      0,
      totalFishForceKg - holdOpposition.forceKg,
    );

    const staminaActivityMultiplier = this.#lerp(
      fishPhysics.staminaProfile?.minStaminaActivityMultiplier ?? 0.75,
      1,
      staminaRatio,
    );
    const exhaustionSpeedMultiplier = this.#lerp(
      1,
      fishPhysics.staminaProfile?.exhaustedSpeedRatio ?? 0.25,
      exhaustionProgress,
    );

    const spIn = this.#speedIn;
    spIn.forceKg = fishWonForceKg;
    spIn.waterMotionResistance = waterConfig.motionResistance;
    spIn.waterSpeedMultiplier = waterConfig.speedMultiplier;
    spIn.fishBaseSpeed = fishBaseSpeed;
    spIn.fishStateSpeedMultiplier = behaviorSpeedRatio;
    spIn.pixelsPerMeter = pixelsPerMeter;
    const speedPxPerSec = this.#dragForceCalculator.speedFromForceKg(spIn);
    const modelVelocityX = moveDir.x * speedPxPerSec;
    const modelVelocityY = moveDir.y * speedPxPerSec;
    const mv = this.#modelVelocityScratch;
    mv.x = modelVelocityX;
    mv.y = modelVelocityY;
    const dgIn = this.#dragIn;
    dgIn.fishOppositionKg = totalFishForceKg;
    dgIn.effectiveRodHoldKg = holdOpposition.forceKg;
    dgIn.awayDir = awayDir;
    dgIn.dragRatio = clampUnit(dragRatio);
    dgIn.dragLimitKg = playerData.effectiveDragLimitKg;
    dgIn.lineHasReserve = lineHasReserve;
    dgIn.lineTaut = lineTaut;
    dgIn.dragLocked = dragLocked;
    dgIn.dragSupported = dragSupported;
    dgIn.targetVelocity = mv;
    dgIn.waterMotionResistance = waterConfig.motionResistance;
    dgIn.waterSpeedMultiplier = waterConfig.speedMultiplier;
    dgIn.fishBaseSpeed = fishBaseSpeed;
    dgIn.fishStateSpeedMultiplier = behaviorSpeedRatio;
    dgIn.pixelsPerMeter = pixelsPerMeter;
    const dragFrame = this.#dragForceCalculator.calculate(dgIn);

    this.#targetVelocity.set(
      dragFrame.finalXSpeedPxPerSec,
      dragFrame.finalYSpeedPxPerSec,
    );
    this.#tautTargetVelocity.set(
      dragFrame.tautFinalXSpeedPxPerSec,
      dragFrame.tautFinalYSpeedPxPerSec,
    );
    const fishOwnTowardSpeedMps =
      directionInfo.name === "toward_player"
        ? Math.hypot(this.#targetVelocity.x, this.#targetVelocity.y) /
          pixelsPerMeter
        : 0;
    const staminaPressureRatio =
      playerData.isPulling && dragFrame.fishWonRadialForceKg > 0
        ? clampUnit(
            dragFrame.dragBlockedForceKg /
              dragFrame.fishWonRadialForceKg,
          )
        : 0;

    const diagnostics = this.#diagnostics;
    diagnostics.fishState = behavior.name;
    diagnostics.fishWeightKg = this.#fish.getWeight();
    diagnostics.fishBasePower = fishBasePower;
    diagnostics.fishConfiguredBasePower = configuredFishBasePower;
    diagnostics.fishInitialPower = fishInitialPower;
    diagnostics.fishCurrentPower = fishCurrentPower;
    diagnostics.fishPowerBeforeMastery = fishPowerBeforeMastery;
    diagnostics.fishPowerRatio = fishPowerRatio;
    diagnostics.fishPowerDebuff = fishPowerDebuff;
    diagnostics.fishPowerMinBaseRatio = this.#config?.stamina?.mechanics?.powerDebuff?.minBasePowerRatio ??
      this.#config?.stamina?.mechanics?.minBasePowerRatio ??
      0.2;
    diagnostics.fishPowerDebuffCurvePower = this.#config?.stamina?.mechanics?.powerDebuff?.curvePower ?? 1.0;
    diagnostics.fishBasePowerExhaustionLoss = Math.max(
      0,
      configuredFishBasePower - fishBasePower,
    );
    diagnostics.fishBaseSpeed = fishBaseSpeed;
    diagnostics.rawFishBaseSpeed = rawFishBaseSpeed;
    diagnostics.fishBaseSpeedMultiplier = fishBaseSpeedMultiplier;
    diagnostics.pullMult = behaviorPowerRatio;
    diagnostics.moveMult = behaviorSpeedRatio;
    diagnostics.fishRuntimeForceMultiplier = behaviorPowerRatio;
    diagnostics.fishStateTargetForceMultiplier = behaviorTargetPowerRatio;
    diagnostics.staticFishForceKg = staticForceKg;
    diagnostics.fishPassiveKg = fishForceFrame.fishPassiveKg;
    diagnostics.fishBaseForceCurrentKg = fishForceFrame.fishPassiveKg;
    diagnostics.fishBaseForceWithoutPowerDebuffKg = fishForceBeforeExhaustionFrame.fishPassiveKg;
    diagnostics.fishBaseForcePowerLossKg = fishBaseForcePowerLossKg;
    diagnostics.currentStateMaxActiveForceKg = currentStateMaxActiveForceKg;
    diagnostics.fishCurrentStateMaxActiveForceKg = currentStateMaxActiveForceKg;
    diagnostics.fishCurrentStateMaxForceKg = fishCurrentStateMaxForceKg;
    diagnostics.fishStateMaxForceWithoutPowerDebuffKg = stateMaxForceWithoutPowerDebuffKg;
    diagnostics.fishStateMaxForcePowerLossKg = fishStateMaxForcePowerLossKg;
    diagnostics.fishActiveKg = fishForceFrame.fishActiveKg;
    diagnostics.fishOppositionKg = fishForceFrame.fishOppositionKg;
    diagnostics.fishPassiveWithoutExhaustionKg = fishForceBeforeExhaustionFrame.fishPassiveKg;
    diagnostics.fishActiveWithoutExhaustionKg = fishForceBeforeExhaustionFrame.fishActiveKg;
    diagnostics.fishOppositionWithoutExhaustionKg = fishForceBeforeExhaustionFrame.fishOppositionKg;
    diagnostics.fishPassiveExhaustionLossKg = Math.max(
      0,
      fishForceBeforeExhaustionFrame.fishPassiveKg -
      fishForceFrame.fishPassiveKg,
    );
    diagnostics.fishActiveExhaustionLossKg = Math.max(
      0,
      fishForceBeforeExhaustionFrame.fishActiveKg -
      fishForceFrame.fishActiveKg,
    );
    diagnostics.fishOppositionExhaustionLossKg = Math.max(
      0,
      fishForceBeforeExhaustionFrame.fishOppositionKg -
      fishForceFrame.fishOppositionKg,
    );
    diagnostics.fishTensionKg = fishForceFrame.fishTensionKg;
    diagnostics.totalFishForceKg = totalFishForceKg;
    diagnostics.fishSpeedPxPerSec = Math.hypot(this.#targetVelocity.x, this.#targetVelocity.y);
    diagnostics.fishSpeedMps = Math.hypot(this.#targetVelocity.x, this.#targetVelocity.y) / pixelsPerMeter;
    diagnostics.fishWonForceKg = dragFrame.fishWonForceKg;
    diagnostics.fishWonRadialForceKg = dragFrame.fishWonRadialForceKg;
    diagnostics.fishWonYForceKg = dragFrame.fishWonYForceKg;
    diagnostics.yAwayRatio = dragFrame.yAwayRatio;
    diagnostics.fishMoveIntentRadial = Number(movementIntent.radial) || 0;
    diagnostics.fishMoveIntentLateral = Number(movementIntent.lateral) || 0;
    diagnostics.fishMoveDirX = moveDir.x;
    diagnostics.fishMoveDirY = moveDir.y;
    diagnostics.fishRadialSpeedPxPerSec = dragFrame.radialSpeedPxPerSec;
    diagnostics.finalRadialSpeedPxPerSec = dragFrame.finalRadialSpeedPxPerSec;
    diagnostics.fishTangentSpeedPxPerSec = dragFrame.tangentSpeedPxPerSec;
    diagnostics.radialEscapeForceKg = dragFrame.radialEscapeForceKg;
    diagnostics.activeRodHoldKgForEscape = Math.max(0, Number(activeRodHoldKg) || 0);
    diagnostics.escapeOpposingHoldKg = holdOpposition.forceKg;
    diagnostics.holdOppositionRatio = holdOpposition.ratio;
    diagnostics.modelFishEscapeSpeedPxPerSec = speedPxPerSec;
    diagnostics.modelFishEscapeVelocityX = modelVelocityX;
    diagnostics.modelFishEscapeVelocityY = modelVelocityY;
    diagnostics.targetXSpeedPxPerSec = dragFrame.targetXSpeedPxPerSec;
    diagnostics.targetYSpeedPxPerSec = dragFrame.targetYSpeedPxPerSec;
    diagnostics.finalXSpeedPxPerSec = dragFrame.finalXSpeedPxPerSec;
    diagnostics.finalYSpeedPxPerSec = dragFrame.finalYSpeedPxPerSec;
    diagnostics.dragBlockedForceKg = dragFrame.dragBlockedForceKg;
    diagnostics.excessYForceKg = dragFrame.excessYForceKg;
    diagnostics.yEscapeForceKg = dragFrame.yEscapeForceKg;
    diagnostics.dragSlowedYSpeedPxPerSec = dragFrame.dragSlowedYSpeedPxPerSec;
    diagnostics.excessYSpeedPxPerSec = dragFrame.excessYSpeedPxPerSec;
    diagnostics.dragCanBeExceeded = dragFrame.dragCanBeExceeded;
    diagnostics.dragEngaged = dragFrame.dragEngaged;
    diagnostics.shouldSlipDrag = dragFrame.shouldSlipDrag;
    diagnostics.staminaPressureRatio = staminaPressureRatio;
    diagnostics.staminaRatio = staminaRatio;
    diagnostics.staminaActivityMultiplier = staminaActivityMultiplier;
    diagnostics.exhaustionProgress = exhaustionProgress;
    diagnostics.exhaustionSpeedMultiplier = exhaustionSpeedMultiplier;
    Object.assign(diagnostics, enduranceMovementDebug);
    diagnostics.opposition = opposition;
    diagnostics.directionResistanceMultiplier = directionMultiplier;
    diagnostics.fishDirectionState = directionInfo.name;
    diagnostics.fishOwnTowardSpeedMps = fishOwnTowardSpeedMps;
    diagnostics.awayFromPlayerRatio = outwardRatio;
    diagnostics.dragRatio = clampUnit(dragRatio);
    diagnostics.dragLimitKg = playerData.dragLimitKg;
    diagnostics.effectiveDragLimitKg = playerData.effectiveDragLimitKg;
    diagnostics.dragLocked = dragLocked;
    diagnostics.lineTaut = dragFrame.lineTaut;
    diagnostics.hasReel = hasReel;
    diagnostics.anglePenalty = playerData.anglePenalty;
    diagnostics.angleStressRatio = playerData.angleStressRatio;
    diagnostics.angleDeg = playerData.angleDeg;
    diagnostics.currentVelocityX = currentVelocity.x;
    diagnostics.currentVelocityY = currentVelocity.y;
    diagnostics.relativeSpeedMps = relativeSpeedMps;
    diagnostics.lastDash = lastDashDebug;
    diagnostics.lastDashActive = behavior.name === (lastDashDebug.stateName || "lastDash");
    diagnostics.lastDashInZone = !!lastDashDebug.inZone;
    diagnostics.lastDashBlockedByCatchZone = !!lastDashDebug.blockedByCatchZone;

    const result = this.#result;
    result.behavior = behavior;
    result.targetVelocity = this.#targetVelocity;
    result.tautTargetVelocity = this.#tautTargetVelocity;
    result.fishWeightKg = this.#fish.getWeight();
    result.fishPhysicsConfig = fishPhysics;
    result.staticFishForceKg = staticForceKg;
    result.fishPassiveKg = fishForceFrame.fishPassiveKg;
    result.fishActiveKg = fishForceFrame.fishActiveKg;
    result.fishOppositionKg = fishForceFrame.fishOppositionKg;
    result.fishPassiveWithoutExhaustionKg = fishForceBeforeExhaustionFrame.fishPassiveKg;
    result.fishActiveWithoutExhaustionKg = fishForceBeforeExhaustionFrame.fishActiveKg;
    result.fishOppositionWithoutExhaustionKg = fishForceBeforeExhaustionFrame.fishOppositionKg;
    result.fishPassiveExhaustionLossKg = Math.max(
      0,
      fishForceBeforeExhaustionFrame.fishPassiveKg -
      fishForceFrame.fishPassiveKg,
    );
    result.fishActiveExhaustionLossKg = Math.max(
      0,
      fishForceBeforeExhaustionFrame.fishActiveKg -
      fishForceFrame.fishActiveKg,
    );
    result.fishOppositionExhaustionLossKg = Math.max(
      0,
      fishForceBeforeExhaustionFrame.fishOppositionKg -
      fishForceFrame.fishOppositionKg,
    );
    result.fishTensionKg = fishForceFrame.fishTensionKg;
    result.fishBasePower = fishBasePower;
    result.fishConfiguredBasePower = configuredFishBasePower;
    result.fishInitialPower = fishInitialPower;
    result.fishCurrentPower = fishCurrentPower;
    result.fishPowerBeforeMastery = fishPowerBeforeMastery;
    result.fishPowerRatio = fishPowerRatio;
    result.fishPowerDebuff = fishPowerDebuff;
    result.fishPowerMinBaseRatio = this.#config?.stamina?.mechanics?.powerDebuff?.minBasePowerRatio ??
      this.#config?.stamina?.mechanics?.minBasePowerRatio ??
      0.2;
    result.fishPowerDebuffCurvePower = this.#config?.stamina?.mechanics?.powerDebuff?.curvePower ?? 1.0;
    result.fishBasePowerExhaustionLoss = Math.max(
      0,
      configuredFishBasePower - fishBasePower,
    );
    result.fishBaseSpeed = fishBaseSpeed;
    result.rawFishBaseSpeed = rawFishBaseSpeed;
    result.fishBaseSpeedMultiplier = fishBaseSpeedMultiplier;
    result.fishRuntimeForceMultiplier = behaviorPowerRatio;
    result.fishStateTargetForceMultiplier = behaviorTargetPowerRatio;
    result.currentStateMaxActiveForceKg = currentStateMaxActiveForceKg;
    result.fishCurrentStateMaxActiveForceKg = currentStateMaxActiveForceKg;
    result.fishCurrentStateMaxForceKg = fishCurrentStateMaxForceKg;
    result.fishStateMaxForceWithoutPowerDebuffKg = stateMaxForceWithoutPowerDebuffKg;
    result.fishStateMaxForcePowerLossKg = fishStateMaxForcePowerLossKg;
    result.fishBaseForceCurrentKg = fishForceFrame.fishPassiveKg;
    result.fishBaseForceWithoutPowerDebuffKg = fishForceBeforeExhaustionFrame.fishPassiveKg;
    result.fishBaseForcePowerLossKg = fishBaseForcePowerLossKg;
    result.fishStateForceMultiplier = behaviorPowerRatio;
    result.fishStateSpeedMultiplier = behaviorSpeedRatio;
    result.directionResistanceMultiplier = directionMultiplier;
    result.fishDirectionState = directionInfo.name;
    result.fishOwnTowardSpeedMps = fishOwnTowardSpeedMps;
    result.waterMotionResistance = waterConfig.motionResistance;
    result.waterSpeedMultiplier = waterConfig.speedMultiplier;
    result.totalFishForceKg = totalFishForceKg;
    result.opposition = opposition;
    result.yAwayRatio = outwardRatio;
    result.radialAwayRatio = outwardRatio;
    result.awayDirX = awayDir.x;
    result.awayDirY = awayDir.y;
    result.fishWonForceKg = dragFrame.fishWonForceKg;
    result.fishWonRadialForceKg = dragFrame.fishWonRadialForceKg;
    result.fishWonYForceKg = dragFrame.fishWonYForceKg;
    result.radialEscapeForceKg = dragFrame.radialEscapeForceKg;
    result.finalRadialSpeedPxPerSec = dragFrame.finalRadialSpeedPxPerSec;
    result.radialSpeedPxPerSec = dragFrame.radialSpeedPxPerSec;
    result.outwardRadialSpeedPxPerSec = dragFrame.outwardRadialSpeedPxPerSec;
    result.tangentSpeedPxPerSec = dragFrame.tangentSpeedPxPerSec;
    result.fishMoveIntentRadial = Number(movementIntent.radial) || 0;
    result.fishMoveIntentLateral = Number(movementIntent.lateral) || 0;
    result.fishMoveDirX = moveDir.x;
    result.fishMoveDirY = moveDir.y;
    result.enduranceMovementDebuff = enduranceMovementDebuff;
    Object.assign(result, enduranceMovementDebug);
    result.dragBlockedForceKg = dragFrame.dragBlockedForceKg;
    result.excessYForceKg = dragFrame.excessYForceKg;
    result.yEscapeForceKg = dragFrame.yEscapeForceKg;
    result.finalXSpeedPxPerSec = dragFrame.finalXSpeedPxPerSec;
    result.finalYSpeedPxPerSec = dragFrame.finalYSpeedPxPerSec;
    result.shouldSlipDrag = dragFrame.shouldSlipDrag;
    result.staminaPressureRatio = staminaPressureRatio;
    result.modelFishEscapeSpeedPxPerSec = speedPxPerSec;
    result.modelFishEscapeVelocityX = modelVelocityX;
    result.modelFishEscapeVelocityY = modelVelocityY;
    result.awayFromPlayerRatio = outwardRatio;
    result.player = playerData;
    result.diagnostics = this.#diagnostics;
    return result;
  }

  calculatePlayerForce({
    fishPosition,
    rodTipPosition,
    input,
    rod,
    reel,
    physics,
    totalFishForceKg,
    playerMaxLoadKg,
    dragRatio,
  }) {
    return this.#playerForceSystem.calculate({
      fishPosition,
      rodTipPosition,
      input,
      rod,
      reel,
      physics,
      physicsConfig: this.#physicsConfig,
      totalFishForceKg,
      playerMaxLoadKg,
      dragRatio,
    });
  }

  getDiagnostics() {
    return this.#diagnostics;
  }

  evaluateLastDashTrigger(context = {}) {
    return this.#fish.evaluateLastDashTrigger(context) || {};
  }

  handleFightEvent(event = {}) {
    this.#fish.handleFightEvent(event);
  }

  #calculateEnduranceMovementDebuff({
    fishCondition,
    maxEndurance,
    fishPhysics,
  }) {
    if (!this.#enduranceMovementDebuffCalculator) {
      return Object.freeze({
        enabled: false,
        active: false,
        enduranceProgress: 0,
        debuffPower: 0,
        baseRadialRange: null,
        directionEnabled: false,
        exhaustedRadialRange: null,
        radialRangeOverride: null,
        behaviorWeightMultipliers: Object.freeze({}),
      });
    }

    return this.#enduranceMovementDebuffCalculator.calculate({
      phase: fishCondition?.phase || "stamina",
      currentExhaustion: fishCondition?.currentExhaustion ?? maxEndurance,
      maxEndurance,
      baseRadialRange:
        fishPhysics?.movementProfile?.radialRange ??
        fishPhysics?.radialRange,
      config:
        this.#config?.stamina?.mechanics?.enduranceMovementDebuff || {},
    });
  }

  #enduranceMovementDebugFields(frame = {}, behavior = null) {
    const movementDebug = behavior?.movementDebuffDebug || {};
    const base = movementDebug.baseRadialRange || frame?.baseRadialRange;
    const effective =
      movementDebug.effectiveRadialRange || frame?.radialRangeOverride;
    const multipliers = frame?.behaviorWeightMultipliers || {};
    const target = frame?.exhaustedRadialRange;
    const debug = this.#enduranceMovementDebug;
    debug.enduranceMovementDebuffEnabled = frame?.enabled === true;
    debug.enduranceMovementDebuffActive = frame?.active === true;
    debug.enduranceMovementDebuffProgress = frame?.enduranceProgress ?? 0;
    debug.enduranceMovementDebuffPower = frame?.debuffPower ?? 0;
    debug.enduranceLastSelectedBehavior = movementDebug.selectedBehavior || behavior?.name || "unknown";
    debug.enduranceLastSampledRadialIntent = movementDebug.sampledRadialIntent ?? null;
    debug.enduranceLastSampledLateralIntent = movementDebug.sampledLateralIntent ?? null;
    debug.enduranceTargetRadialMin = Array.isArray(target) ? target[0] : null;
    debug.enduranceTargetRadialMax = Array.isArray(target) ? target[1] : null;
    debug.enduranceBaseRadialMin = Array.isArray(base) ? base[0] : null;
    debug.enduranceBaseRadialMax = Array.isArray(base) ? base[1] : null;
    debug.enduranceEffectiveRadialMin = Array.isArray(effective)
      ? effective[0]
      : null;
    debug.enduranceEffectiveRadialMax = Array.isArray(effective)
      ? effective[1]
      : null;
    debug.enduranceDashWeightMultiplier = multipliers.dash ?? 1;
    debug.enduranceLastDashWeightMultiplier = multipliers.lastDash ?? 1;
    debug.enduranceSwimWeightMultiplier = multipliers.swim ?? 1;
    debug.enduranceIdleWeightMultiplier = multipliers.idle ?? 1;
    debug.enduranceRestWeightMultiplier = multipliers.rest ?? 1;
    return debug;
  }

  #getCurrentVelocityPxPerSec(env, physics) {
    const current = env?.current || env?.waterCurrent || null;
    if (!current) return { x: 0, y: 0 };

    const speed =
      Number(current.speedPxPerSec) ||
      Number(current.speed) ||
      Number(current.magnitude) ||
      0;
    const dir = current.direction || current.dir || current.vector || { x: 0, y: 0 };
    const dx = Number(dir.x) || 0;
    const dy = Number(dir.y) || 0;
    const len = Math.hypot(dx, dy) || 1;
    const influence =
      this.#physicsConfig.getCurrentInfluenceMultiplier() ??
      1.0;
    return {
      x: (dx / len) * speed * influence,
      y: (dy / len) * speed * influence,
    };
  }

  #calculateOpposition({ moveDir, awayDir }) {
    return Math.max(
      -1,
      Math.min(
        1,
        (Number(moveDir?.x) || 0) * (Number(awayDir?.x) || 0) +
          (Number(moveDir?.y) || 0) * (Number(awayDir?.y) || 0),
      ),
    );
  }

  #calculateDirectionInfo({ opposition, directionConfig }) {
    const config = directionConfig || {};
    const towardPlayerMultiplier = this.#firstFiniteNumber(
      config.towardPlayerMultiplier,
      0,
    );
    const sideMultiplier = this.#firstFiniteNumber(config.sideMultiplier, 1);
    const awayMultiplier = this.#firstFiniteNumber(config.awayMultiplier, 2.5);
    const value = Number(opposition) || 0;

    if (value <= -0.25) {
      return { name: "toward_player", multiplier: towardPlayerMultiplier };
    }
    if (value >= 0.25) {
      return { name: "away", multiplier: awayMultiplier };
    }
    return { name: "side", multiplier: sideMultiplier };
  }

  #lerp(a, b, t) {
    return a + (b - a) * clampUnit(t);
  }

  #numberOrDefault(value, fallback) {
    return Number.isFinite(Number(value)) ? Number(value) : fallback;
  }

  #firstFiniteNumber(...values) {
    for (const value of values) {
      if (Number.isFinite(Number(value))) return Math.max(0, Number(value));
    }
    return 0;
  }

  #positiveOrDefault(value, fallback) {
    const number = Number(value);
    if (Number.isFinite(number)) return Math.max(0, number);
    return Math.max(0, Number(fallback) || 0);
  }

  // Composition passes a config carrying its FightPhysicsConfigAdapter (CONFIG or ConfigProvider).
  #resolvePhysicsConfigAdapter(config) {
    if (config?.fightPhysicsConfig) return config.fightPhysicsConfig;
    return null;
  }

  #getRuntimePhysicsConfig() {
    return this.#config.physics || {};
  }
}
