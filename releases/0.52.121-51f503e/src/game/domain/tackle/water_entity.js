import { EnvironmentalCompensationModifier } from "../items/quality/environmental_compensation_modifier.js";
import { Vector2 } from "../../../engine/math/vector2.js";

export class WaterEntity {
  _position;
  _velocity;
  _config;
  _maxDepth;
  _currentHookDepth;
  _targetHookDepth;

  _velocityDamping; // Physical movement friction.
  _lureResistance; // Resistance of the bait itself.

  _isBiting = false;
  _isGuaranteed = false;
  _isHooked = false;

  _currentColor;
  _baseColor;
  // The tackle's intended lean and height share: lying after the cast, standing up, bite steps (eased). The drawn
  // float pose adds the forces to these (FloatPoseAnimator, spec 127); they also tell the wind that a bite is active.
  _currentAngle = 0;
  _currentScaleY = 1.0;
  _visualState = { color: "" };

  _sequenceQueue = [];
  _animTimer = 0;
  _animDuration = 0;
  _currentSequenceCount = 0;
  _targetSequenceCount = 0;
  _startAnimState = null;
  _targetAnimState = null;
  _currentBiteMoveVelocity;
  _forceScratch;
  _biteMoveTimer = 0;
  _stepId = 0;
  _isOverDepth = false;

  // The wind's lean on the float's antenna in degrees (spec 178 dynamic return swing / legacy gust fallback); the drawn pose smooths it.
  _targetWindAngle = 0;
  _windTimer = 0;
  _windFluctuationTimer = 0;
  _swingTimerMs = 0;
  _swingDurationMs = 0;
  _swingReturnShare = 0.25;
  _swingAmp = 1;
  _swingStartFactor = 1;
  _swingFloorFactor = 0.75;
  _swingCurrentFactor = 1;
  // The water's own velocity under the tackle this frame (the location current), in update-plane pixels per second.
  _waterVelocity;
  _weightedTackleConfig = null;
  _sinkingStartAngle = 90;
  _isPlayerPullingThisFrame = false;

  _activeBiteSequence = null;
  _rng;
  _debugEvents;
  _environmentalCompensationModifier;
  _devFlags;
  _runtimeConfig;

  constructor(
    x,
    y,
    config,
    maxDepth,
    rng = null,
    debugEvents = null,
    environmentalCompensationModifier = null,
    devFlags = null,
    runtimeConfig = null,
  ) {
    this._position = new Vector2(x, y);
    this._velocity = new Vector2(0, 0);
    // TK-362.1: one reused step record of _resolveWaterStep.
    this._waterStep = { x: 0, y: 0, blockedX: false, blockedY: false };
    this._currentBiteMoveVelocity = new Vector2(0, 0);
    this._forceScratch = new Vector2(0, 0);
    this._waterVelocity = new Vector2(0, 0);
    this._config = config;
    this._rng = rng || { next: () => Math.random() };
    this._debugEvents = debugEvents || null;
    this._devFlags = devFlags || null;
    this._runtimeConfig = runtimeConfig || null;
    this._environmentalCompensationModifier =
      environmentalCompensationModifier ||
      new EnvironmentalCompensationModifier();
    this._maxDepth = maxDepth || config.maxDepth || 8.0;
    this._currentHookDepth = 0.1;
    this._targetHookDepth = 0.1;

    // Keep physical deceleration separate from bait resistance.
    this._velocityDamping = config.friction || 0.85;
    this._lureResistance = config.waterFriction || 0;

    this._baseColor = config.type === "day" ? "#ffffff" : "#00ff80";
    this._currentColor = this._baseColor;
  }

  syncEquipmentStats(stats) {
    if (!stats || typeof stats !== "object") return;
    this._config = { ...this._config, ...stats };
    if (stats.friction !== undefined) {
      this._velocityDamping = stats.friction || 0.85;
    }
    if (stats.waterFriction !== undefined) {
      this._lureResistance = stats.waterFriction || 0;
    }
  }

  _random() {
    return this._rng.next();
  }

  _chance(probability) {
    return this._rollChance(probability).success;
  }

  _rollChance(probability) {
    const normalized = Math.max(0, Math.min(1, Number(probability) || 0));
    const roll = this._random();
    return {
      probability: normalized,
      roll,
      success: roll < normalized,
    };
  }

  _formatPercent(value) {
    return `${(Math.max(0, Math.min(1, Number(value) || 0)) * 100).toFixed(2)}%`;
  }

  _emitDebugEvent(type, detail) {
    if (!this._debugEvents || typeof this._debugEvents.emit !== "function") return;
    this._debugEvents.emit(type, detail);
  }

  _applyRetrieveForce(dt, pullDirection, power, multiplier, waterFriction = 0) {
    if (!pullDirection) return;
    const dtSec = this._getClampedDtSec(dt);
    const targetSpeedPxPerSec =
      Math.max(0, power - waterFriction) * multiplier;
    const damping = this._getVelocityDamping(dtSec);
    const force = targetSpeedPxPerSec * (1 - damping);

    this.applyForce(
      this._forceScratch.set(
        pullDirection.x * force,
        pullDirection.y * force,
      ),
    );
  }

  _applyRetrieveSpeed(dt, pullDirection, targetSpeedPxPerSec, waterFrictionMultiplier = 0) {
    if (!pullDirection) return;
    const dtSec = this._getClampedDtSec(dt);
    const targetSpeed =
      Math.max(0, Number(targetSpeedPxPerSec) || 0) *
      Math.max(0, 1 - (Number(waterFrictionMultiplier) || 0));
    const damping = this._getVelocityDamping(dtSec);
    const force = targetSpeed * (1 - damping);

    this.applyForce(
      this._forceScratch.set(
        pullDirection.x * force,
        pullDirection.y * force,
      ),
    );
  }

  _applyPassiveRetrieve(dt, pullDirection, retrieveParams = null) {
    const passiveRetrieve = this._passiveRetrieveConfig();
    if (Number.isFinite(Number(retrieveParams?.targetSpeedPxPerSec))) {
      this._applyRetrieveSpeed(
        dt,
        pullDirection,
        retrieveParams.targetSpeedPxPerSec,
        retrieveParams.waterFrictionMultiplier,
      );
    } else {
      this._applyRetrieveForce(
        dt,
        pullDirection,
        retrieveParams?.power ??
          passiveRetrieve.passiveRetrievePowerRatio ??
          passiveRetrieve.power ??
          1.0,
        retrieveParams?.multiplier ?? passiveRetrieve.multiplier ?? 35,
        retrieveParams?.waterFriction ??
          passiveRetrieve.waterFriction ??
          0.35,
      );
    }

    const dtSec = this._getClampedDtSec(dt);
    this._currentHookDepth = Math.max(
      0,
      this._currentHookDepth -
        (passiveRetrieve.depthRiseSpeed ?? 0.15) * dtSec,
    );
  }

  getPosition() {
    return this._position;
  }

  getVelocity() {
    return this._velocity;
  }

  getCurrentHookDepth() {
    return this._currentHookDepth;
  }

  getEffectiveHookDepth(bottomDepth) {
    return Math.min(this._currentHookDepth, Math.max(0, bottomDepth || 0));
  }

  getEffectiveLineLength(bottomDepth) {
    return this.getEffectiveHookDepth(bottomDepth);
  }

  isBottomLocked() {
    return false;
  }

  applyForce(force) {
    this._velocity.add(force);
  }

  setPosition(x, y) {
    this._position.set(x, y);
  }

  setHookDepth(depth) {
    this._currentHookDepth = depth;
  }

  applyHookedFightMovement({
    boundsRect,
    dt,
    environment,
    checkWater,
    input = {},
    pullDirection = null,
    targetVelocity = null,
  } = {}) {
    this._isPlayerPullingThisFrame = !!(input.isPulling && pullDirection);

    const dtSec = this._getClampedDtSec(dt);
    const targetVelocityX = Number(targetVelocity?.x) || 0;
    const targetVelocityY = Number(targetVelocity?.y) || 0;
    const drift = this._calculateEnvironmentDrift(dtSec, environment);

    // Hooked fight movement is authoritative: the simplified fight model already
    // applies water resistance, drag escape multiplier and state speed modifiers.
    // Do not run the generic WaterEntity damping on this movement frame.
    this._velocity.set(targetVelocityX, targetVelocityY);

    this._resetPassiveWindMotion();

    const prevX = this._position.x;
    const prevY = this._position.y;
    const fightStep = this._resolveWaterStep(checkWater,
      this._position.x + targetVelocityX * dtSec + drift.x, this._position.y + targetVelocityY * dtSec + drift.y);
    if (fightStep.blockedX) this._velocity.x = 0;
    if (fightStep.blockedY) this._velocity.y = 0;
    const nextX = fightStep.x;
    const nextY = fightStep.y;

    const bounds = boundsRect || {
      left: -Infinity,
      right: Infinity,
      top: -Infinity,
      bottom: Infinity,
    };

    this._position.set(
      Math.max(bounds.left, Math.min(bounds.right, nextX)),
      Math.max(bounds.top, Math.min(bounds.bottom, nextY)),
    );

    const movedX = this._position.x - prevX;
    const movedY = this._position.y - prevY;
    this._afterPhysicsUpdate(checkWater);

    if (this._isBiting && typeof this.updateBite === "function") {
      this.updateBite(dt, checkWater);
    }

    const frame = this._fightMovementFrame || (this._fightMovementFrame = {
      movedX: 0,
      movedY: 0,
      actualSpeedPxPerSec: 0,
      targetSpeedPxPerSec: 0,
      driftX: 0,
      driftY: 0,
      dampingApplied: false,
    });
    frame.movedX = movedX;
    frame.movedY = movedY;
    frame.actualSpeedPxPerSec = dtSec > 0 ? Math.hypot(movedX, movedY) / dtSec : 0;
    frame.targetSpeedPxPerSec = Math.hypot(targetVelocityX, targetVelocityY);
    frame.driftX = drift.x;
    frame.driftY = drift.y;
    frame.dampingApplied = false;
    return frame;
  }

  update(
    boundsRect,
    dt,
    environment,
    checkWater,
    input = {},
    reelPower = 0,
    pullDirection = null,
  ) {
    this._isPlayerPullingThisFrame = !!(input.isPulling && pullDirection);

    const isSpinningLure = ["spinner", "wobbler", "jig"].includes(
      this._config.type,
    );

    let bottomDepth = this._maxDepth;
    if (checkWater) {
      if (typeof checkWater.getDepth === "function") {
        bottomDepth = checkWater.getDepth(this._position.x, this._position.y);
      } else {
        const cell = checkWater(this._position.x, this._position.y);
        if (cell) bottomDepth = cell.depth;
      }
    }

    this._recordPoseInputs(input, pullDirection);

    if (!this._isHooked) {
      if (!this._isBiting || isSpinningLure) {
        this._processMechanics(
          dt,
          input,
          reelPower,
          pullDirection,
          bottomDepth,
        );
      }
    }

    this._applyPhysics(boundsRect, checkWater, dt, environment);

    if (this._isBiting) {
      this.updateBite(dt, checkWater);
    }

    this._afterPhysicsUpdate(checkWater);
  }

  _processMechanics(dt, input, reelPower, pullDirection) {}

  // Every frame of update(), whatever the state: the inputs a drawn pose reads (FloatEntity records the line pull).
  _recordPoseInputs(input, pullDirection) {}

  _afterPhysicsUpdate(checkWater) {}

  // The composition passes the live runtime config object; its adapter is read on every call, so
  // DEV adapter overrides stay live.
  _fightPhysicsConfig() {
    return this._runtimeConfig?.fightPhysicsConfig || null;
  }

  _passiveRetrieveConfig() {
    return this._fightPhysicsConfig()?.getPassiveRetrieveConfig?.() || {};
  }

  _floatPoseConfig() {
    return this._fightPhysicsConfig()?.getFloatPoseConfig?.() || {};
  }

  _lureRetrieveConfig() {
    return this._fightPhysicsConfig()?.getLureRetrieveConfig?.() || {};
  }

  _getClampedDtSec(dt) {
    const maxDtMs = this._fightPhysicsConfig()?.getMaxDtMs?.() ?? 50;
    return Math.min(Math.max(0, Number(dt) || 0), maxDtMs) / 1000;
  }

  _getVelocityDamping(dtSec) {
    const dampingPerSecond =
      this._config.velocityDampingPerSecond ??
      -Math.log(Math.max(0.001, Math.min(0.999, this._velocityDamping))) * 60;
    return Math.exp(-Math.max(0, dampingPerSecond) * dtSec);
  }

  _calculateEnvironmentDrift(dtSec, environment) {
    if (!environment?.current) return { x: 0, y: 0 };

    const activeCfg = this._weightedTackleConfig || this._config;
    const compRange = activeCfg.currentCompensation || [0.1, 0.99];
    const comp = this._environmentalCompensationModifier.getCoefficient(
      activeCfg.quality,
      compRange,
    );
    const driftSpeed = environment.current.speedPxPerSec * (1 - comp);

    return {
      x: environment.current.direction.x * driftSpeed * dtSec,
      y: environment.current.direction.y * driftSpeed * dtSec,
    };
  }

  _resetPassiveWindMotion() {
    this._targetWindAngle = 0;
    this._windTimer = 0;
    this._windFluctuationTimer = 0;
    this._swingTimerMs = 0;
    this._swingDurationMs = 0;
    this._swingCurrentFactor = 1;
  }

  _applyPhysics(boundsRect, checkWater, dt, environment) {
    const dtSec = this._getClampedDtSec(dt);
    const drift = this._calculateEnvironmentDrift(dtSec, environment);
    const driftDx = drift.x;
    const driftDy = drift.y;
    const current = environment?.current;
    this._waterVelocity.set(
      current ? current.direction.x * current.speedPxPerSec : 0,
      current ? current.direction.y * current.speedPxPerSec : 0,
    );

    if (!this._isHooked && environment) {
      const isActivelyPulling =
        this._isBiting &&
        (Math.abs(this._currentAngle) > 0.5 ||
          Math.abs(this._currentScaleY - 1.0) > 0.02);

      if (environment.wind && !isActivelyPulling) {
        const dir = environment.wind.direction;
        const windCompRange = this._config.windCompensation || [0.1, 0.99];
        const windComp = this._environmentalCompensationModifier.getCoefficient(
          this._config.quality,
          windCompRange,
        );

        if (environment.wind.float && Number.isFinite(Number(environment.wind.strength))) {
          const strength = Math.max(0, Math.min(1, Number(environment.wind.strength)));
          const floatWind = environment.wind.float;
          const rawMaxAngle = Number(floatWind.maxAngleDeg);
          const maxAngleDeg = Number.isFinite(rawMaxAngle) ? Math.max(0, rawMaxAngle) : 38;
          if (strength <= 0 || dir === 0 || maxAngleDeg <= 0) {
            this._targetWindAngle = 0;
            this._swingTimerMs = 0;
            this._swingDurationMs = 0;
            this._swingCurrentFactor = 1;
          } else {
            this._swingTimerMs -= dt;
            if (this._swingDurationMs <= 0 || this._swingTimerMs <= 0) {
              const cycleSec = Array.isArray(floatWind.cycleDurationSec)
                ? floatWind.cycleDurationSec
                : [0.45, 1.35];
              const returnRange = Array.isArray(floatWind.returnPctRange)
                ? floatWind.returnPctRange
                : [0.15, 0.45];
              const jitterRange = Array.isArray(floatWind.amplitudeJitter)
                ? floatWind.amplitudeJitter
                : [0.8, 1.15];
              this._swingStartFactor = this._swingDurationMs <= 0 ? 1 : this._swingCurrentFactor;
              this._swingDurationMs = Math.max(160, this._getRandom(cycleSec) * 1000);
              this._swingTimerMs = this._swingDurationMs;
              this._swingReturnShare = Math.max(0, Math.min(0.95, this._getRandom(returnRange)));
              this._swingAmp = Math.max(0.1, this._getRandom(jitterRange));
              this._swingFloorFactor = this._swingAmp * (1 - this._swingReturnShare);
            }
            const progress = Math.max(0, Math.min(1, 1 - this._swingTimerMs / this._swingDurationMs));
            let swingFactor;
            if (progress <= 0.5) {
              const ease = 0.5 - 0.5 * Math.cos(progress * 2 * Math.PI);
              swingFactor = this._swingStartFactor + (this._swingAmp - this._swingStartFactor) * ease;
            } else {
              const ease = 0.5 - 0.5 * Math.cos((progress - 0.5) * 2 * Math.PI);
              swingFactor = this._swingAmp + (this._swingFloorFactor - this._swingAmp) * ease;
            }
            this._swingCurrentFactor = swingFactor;
            const gustBoost = Math.max(0, Number(environment.wind.gustStrength) || 0) * 0.5;
            const effectiveShare = Math.max(0, Math.min(1, (strength + gustBoost) * swingFactor));
            this._targetWindAngle = dir * maxAngleDeg * effectiveShare * (1 - windComp);
          }
        } else {
          this._windFluctuationTimer -= dt;

          if (this._windTimer > 0) {
            this._windTimer -= dt;
            if (this._windFluctuationTimer <= 0) {
              const gustAngle =
                this._getRandom(environment.wind.gustAngleRange) * dir;
              this._targetWindAngle = gustAngle * (1 - windComp);
              this._windFluctuationTimer = this._getRandom(
                environment.wind.gustFluctuationMs,
              );
            }
          } else {
            if (this._windFluctuationTimer <= 0) {
              const breezeAngle =
                this._getRandom(environment.wind.breezeAngleRange) * dir;
              this._targetWindAngle = breezeAngle * (1 - windComp);
              this._windFluctuationTimer =
                this._getRandom(environment.wind.gustFluctuationMs) * 3;
            }
            if (this._chance(environment.wind.gustChancePerSec * dtSec)) {
              this._windTimer = this._getRandom(environment.wind.gustDurationMs);
              this._windFluctuationTimer = 0;
            }
          }
        }
      } else {
        this._targetWindAngle = 0;
        this._windTimer = 0;
        this._windFluctuationTimer = 0;
        this._swingTimerMs = 0;
        this._swingDurationMs = 0;
      }
    } else {
      this._targetWindAngle = 0;
      this._windTimer = 0;
      this._windFluctuationTimer = 0;
      this._swingTimerMs = 0;
      this._swingDurationMs = 0;
    }

    const isSpinningLure = ["spinner", "wobbler", "jig"].includes(
      this._config.type,
    );

    if (this._isBiting && !isSpinningLure) {
      this._velocity.multiplyScalar(this._getVelocityDamping(dtSec));
      return;
    }

    const step = this._resolveWaterStep(checkWater,
      this._position.x + this._velocity.x * dtSec + driftDx, this._position.y + this._velocity.y * dtSec + driftDy);
    if (step.blockedX) this._velocity.x = 0;
    if (step.blockedY) this._velocity.y = 0;
    const nextX = step.x;
    const nextY = step.y;

    this._position.set(
      Math.max(boundsRect.left, Math.min(boundsRect.right, nextX)),
      Math.max(boundsRect.top, Math.min(boundsRect.bottom, nextY)),
    );

    this._velocity.multiplyScalar(this._getVelocityDamping(dtSec));
  }

  // The colour of the tackle (bite colours included), in a reused record. The float's lean and submersion come from
  // FloatEntity.getPoseSignals() through FloatPoseAnimator (spec 127).
  getVisualState() {
    this._visualState.color = this._currentColor;
    return this._visualState;
  }

  isGuaranteedBite() {
    return this._isGuaranteed;
  }

  isHooked() {
    return this._isHooked;
  }

  isBiting() {
    return this._isBiting;
  }

  getBiteStepInfo() {
    if (!this._isBiting) return null;
    let hasMoreActions = false;
    for (let i = 0; i < this._sequenceQueue.length; i++) {
      const step = this._sequenceQueue[i];
      if (step.angle !== 0 || step.scaleY !== 1.0 || step.startMove) {
        hasMoreActions = true;
        break;
      }
    }
    const isLastIter = this._currentSequenceCount >= this._targetSequenceCount;
    const isLastAction = isLastIter && !hasMoreActions;
    const isAction =
      this._targetAnimState?.angle !== 0 ||
      this._targetAnimState?.scaleY !== 1.0 ||
      this._biteMoveTimer > 0;
    return {
      id: this._stepId,
      isGuaranteed: this._isGuaranteed,
      duration: this._animDuration,
      isAction: isAction,
      isLastAction: isLastAction,
    };
  }

  hook() {
    this._isHooked = true;
    this._isBiting = false;
    this._velocity.set(0, 0);
    this._currentBiteMoveVelocity.set(0, 0);
    this._biteMoveTimer = 0;
  }

  // DEV bite-sequence override through the injected DevFlagsProvider (none without DEV).
  _applyGodModeBiteSequence(seqCfg) {
    const mode = this._devFlags?.godModeValue?.("biteSequenceMode");
    if (mode !== "guaranteed" && mode !== "normal") return seqCfg;

    seqCfg.chanceGuaranteed = mode === "guaranteed" ? 1.0 : 0.0;
    seqCfg.chanceNormal = mode === "guaranteed" ? 0.0 : 1.0;
    return seqCfg;
  }

  startBite(isPulling = false, fishBiteSequence = null) {
    this._isBiting = true;
    this._isHooked = false;


    const seqCfg = this._applyGodModeBiteSequence({ ...fishBiteSequence });

    const isSpinningLure = ["spinner", "wobbler", "jig"].includes(
      this._config.type,
    );

    if (isSpinningLure && !isPulling) {
      seqCfg.chanceGuaranteed =
        this._lureRetrieveConfig().idleSpinningBiteChance ?? 0.005;
    }

    this._applyGodModeBiteSequence(seqCfg);

    // Retain this bite sequence configuration for subsequent updates.
    this._activeBiteSequence = seqCfg;

    this._currentSequenceCount = 1;
    this._targetSequenceCount = Math.floor(
      this._getRandom(seqCfg.maxSequences),
    );

    this._emitDebugEvent("debug-bite-sequence", {
      mode: "BITING",
      event: "START",
      isPulling,
      isSpinningLure,
      sequence: {
        chanceGuaranteed: seqCfg.chanceGuaranteed,
        chanceGuaranteedPercent: this._formatPercent(seqCfg.chanceGuaranteed),
        chanceNormal: seqCfg.chanceNormal,
        chanceNormalPercent: this._formatPercent(seqCfg.chanceNormal),
        maxSequences: seqCfg.maxSequences,
        targetSequenceCount: this._targetSequenceCount,
        guaranteedIters: seqCfg.guaranteedIters,
        normalIters: seqCfg.normalIters,
        intervalMs: seqCfg.intervalMs,
        sequenceIntervalMs: seqCfg.sequenceIntervalMs,
      },
    });


    this._rollBiteSequence();
  }

  stopBite() {
    this._isBiting = false;
    this._sequenceQueue = [];
    this._currentAngle = this._isOverDepth ? this._sinkingStartAngle : 0;
    this._currentScaleY = 1.0;
    this._currentColor = this._baseColor;
    this._biteMoveTimer = 0;
  }

  // TK-362.1: one step of the tackle that keeps it on the water. Each axis is tested as before, so the tackle slides along
  // a shore. A diagonal step that passes both axis tests can still land beyond a corner of the shore — every stair of a
  // castable zone's mask has one — and from there both axis tests fail, so the tackle stayed on land for good: such a
  // step keeps only its X move. A tackle already off the water (another path put it there) moves freely, so retrieving
  // brings it back. Writes and returns the reused record { x, y, blockedX, blockedY }.
  _resolveWaterStep(checkWater, nextX, nextY) {
    const step = this._waterStep;
    const x = this._position.x;
    const y = this._position.y;
    step.x = nextX;
    step.y = nextY;
    step.blockedX = false;
    step.blockedY = false;
    if (!checkWater || !checkWater(x, y)) return step;
    if (!checkWater(nextX, y)) {
      step.blockedX = true;
      step.x = x;
    }
    if (!checkWater(x, nextY)) {
      step.blockedY = true;
      step.y = y;
    }
    if (!step.blockedX && !step.blockedY && !checkWater(nextX, nextY)) {
      step.blockedY = true;
      step.y = y;
    }
    return step;
  }

  updateBite(dt, checkWater) {
    if (!this._isBiting) return;

    if (this._isOverDepth) {
      this._currentAngle = this._sinkingStartAngle;
      this._currentScaleY = 1.0;
      this._biteMoveTimer = 0;
      this._animTimer -= dt;
      if (this._animTimer <= 0) this._handleSequenceEnd();
      return;
    }

    if (this._biteMoveTimer > 0) {
      this._biteMoveTimer -= dt;
      const step = this._resolveWaterStep(checkWater,
        this._position.x + this._currentBiteMoveVelocity.x * (dt / 1000),
        this._position.y + this._currentBiteMoveVelocity.y * (dt / 1000));
      if (step.blockedX) this._currentBiteMoveVelocity.x *= -1;
      if (step.blockedY) this._currentBiteMoveVelocity.y *= -1;
      this._position.set(step.x, step.y);
    }

    this._animTimer -= dt;
    if (this._animTimer <= 0) {
      this._handleSequenceEnd();
    } else if (this._startAnimState && this._targetAnimState) {
      const progress = 1.0 - this._animTimer / this._animDuration;
      const ease = this._easeInOutQuad(Math.max(0, Math.min(1, progress)));
      this._currentAngle = this._lerp(
        this._startAnimState.angle,
        this._targetAnimState.angle,
        ease,
      );
      this._currentScaleY = this._lerp(
        this._startAnimState.scaleY,
        this._targetAnimState.scaleY,
        ease,
      );
    }
  }

  _handleSequenceEnd() {
    if (this._sequenceQueue.length > 0) {
      this._nextAnimStep();
    } else {
      if (this._currentSequenceCount >= this._targetSequenceCount) {
        this.stopBite();
      } else {
        this._currentSequenceCount++;

        this._rollBiteSequence();
      }
    }
  }

  _rollBiteSequence() {

    const seqCfg = this._activeBiteSequence;

    const rollResult = this._rollChance(seqCfg.chanceGuaranteed);
    const isRed = rollResult.success;
    const color = isRed ? "#ff0000" : "#ffff00";
    const range = isRed ? seqCfg.guaranteedIters : seqCfg.normalIters;
    const iters = Math.floor(this._getRandom(range));
    const sequenceType = isRed ? "guaranteed" : "normal";
    const debugIterations = [];
    let sequenceIntervalMs = 0;

    if (this._currentSequenceCount > 1) {
      sequenceIntervalMs = this._getRandom(seqCfg.sequenceIntervalMs);
      this._sequenceQueue.push({
        duration: sequenceIntervalMs,
        angle: 0,
        scaleY: 1.0,
        startMove: false,
        color: this._baseColor,
        isGuaranteed: false,
      });
    }

    for (let i = 0; i < iters; i++) {
      const steps = this._generateRandomAnim(isRed, seqCfg);
      for (let j = 0; j < steps.length; j++) {
        const s = steps[j];
        s.color = color;
        s.isGuaranteed = isRed;
        this._sequenceQueue.push(s);
      }
      const intervalMs = this._getRandom(seqCfg.intervalMs);
      this._sequenceQueue.push({
        duration: intervalMs,
        angle: 0,
        scaleY: 1.0,
        startMove: false,
        color: color,
        isGuaranteed: isRed,
      });
      debugIterations.push({
        index: i + 1,
        result: "success",
        stepCount: steps.length,
        fallbackMs: intervalMs,
      });
    }

    this._emitDebugEvent("debug-bite-sequence", {
      mode: "BITING",
      event: "SEQUENCE_ROLL",
      sequenceIndex: this._currentSequenceCount,
      sequenceCount: this._targetSequenceCount,
      chanceGuaranteed: seqCfg.chanceGuaranteed,
      chanceGuaranteedPercent: this._formatPercent(seqCfg.chanceGuaranteed),
      chanceNormal: seqCfg.chanceNormal,
      chanceNormalPercent: this._formatPercent(seqCfg.chanceNormal),
      roll: rollResult.roll,
      rollPercent: this._formatPercent(rollResult.roll),
      selectedType: sequenceType,
      generatedIterations: iters,
      sequenceIntervalMs,
      iterations: debugIterations,
    });

    this._nextAnimStep();
  }

  _generateRandomAnim(isRed, seqCfg) {
    const animsCfg = seqCfg.animations || {};
    const mods = seqCfg.guaranteedModifiers || {};

    const availableTypes = Object.keys(animsCfg);
    const chosen =
      availableTypes.length > 0
        ? availableTypes[Math.floor(this._random() * availableTypes.length)]
        : "slide";

    const cfg = animsCfg[chosen] || {};

    let targetAngle = 0;
    let targetScaleY = 1.0;
    let holdDuration = 0;
    let duration = this._getRandom(seqCfg.animDurationMs || [100, 200]);

    if (chosen === "bob") {
      let range = cfg.heightPercent ? [...cfg.heightPercent] : [10, 20];
      if (isRed && mods.bobAmpAdd) {
        range[0] -= mods.bobAmpAdd;
        range[1] += mods.bobAmpAdd;
      }
      targetScaleY = Math.max(0, 1.0 + this._getRandom(range) / 100);
    } else if (chosen === "sink") {
      let range =
        isRed && mods.sinkHeightPercent
          ? mods.sinkHeightPercent
          : cfg.heightPercent || [10, 20];
      targetScaleY = Math.max(0, 1.0 + this._getRandom(range) / 100);
      if (isRed && mods.holdDurationMs)
        holdDuration = this._getRandom(mods.holdDurationMs);
    } else if (chosen === "rise") {
      let range =
        isRed && mods.riseHeightPercent
          ? mods.riseHeightPercent
          : cfg.heightPercent || [10, 20];
      targetScaleY = Math.max(0, 1.0 + this._getRandom(range) / 100);
      if (isRed && mods.holdDurationMs)
        holdDuration = this._getRandom(mods.holdDurationMs);
    } else if (chosen === "tilt") {
      if (isRed && mods.tiltAngle) {
        targetAngle = this._getRandom(mods.tiltAngle);
        holdDuration = this._getRandom(mods.holdDurationMs || [0, 0]);
      } else {
        targetAngle = this._getRandom(cfg.angle || [10, 20]);
      }
    }

    let moveVelX = 0;
    let moveVelY = 0;
    let moveTime = 0;
    let startMove = false;

    if (chosen === "slide" || this._chance(seqCfg.movementChance || 0)) {
      startMove = true;
      moveTime = this._getRandom(seqCfg.movementDurationMs || [100, 200]);
      let speed = this._getRandom(seqCfg.movementSpeedPx || [10, 20]);

      if (isRed && mods.movementSpeedMult) {
        speed *= this._getRandom(mods.movementSpeedMult);
        moveTime *= this._getRandom(mods.movementDurationMult || [1, 1]);
      }

      const dirAngle = this._random() * Math.PI * 2;
      moveVelX = Math.cos(dirAngle) * speed;
      moveVelY = Math.sin(dirAngle) * speed;

      if (chosen === "slide") {
        duration = Math.max(100, moveTime - holdDuration);
      }
    }

    if (targetAngle !== 0) {
      if (startMove && moveVelX !== 0) {
        targetAngle = Math.abs(targetAngle) * (moveVelX > 0 ? -1 : 1);
      } else {
        if (this._chance(0.5)) targetAngle = -targetAngle;
      }
    }

    const steps = [];
    steps.push({
      duration,
      angle: targetAngle,
      scaleY: targetScaleY,
      startMove,
      moveVelX,
      moveVelY,
      moveTime,
    });

    if (holdDuration > 0) {
      steps.push({
        duration: holdDuration,
        angle: targetAngle,
        scaleY: targetScaleY,
        startMove: false,
      });
    }

    return steps;
  }

  _nextAnimStep() {
    const anim = this._sequenceQueue.shift();
    const wasGuaranteed = this._isGuaranteed;
    this._animDuration = anim.duration;
    this._animTimer = anim.duration;
    this._currentColor = anim.color || this._baseColor;
    this._isGuaranteed = anim.isGuaranteed || false;
    if (wasGuaranteed && !this._isGuaranteed) {
      this._biteMoveTimer = 0;
      this._currentBiteMoveVelocity.set(0, 0);
    }
    this._startAnimState = {
      angle: this._currentAngle,
      scaleY: this._currentScaleY,
    };
    this._targetAnimState = { angle: anim.angle, scaleY: anim.scaleY };
    if (anim.startMove) {
      this._currentBiteMoveVelocity.set(anim.moveVelX, anim.moveVelY);
      this._biteMoveTimer = anim.moveTime;
    }
    this._stepId++;
  }

  _easeInOutQuad(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
  _lerp(start, end, amt) {
    return (1 - amt) * start + amt * end;
  }
  _getRandom(arr) {
    return arr[0] + this._random() * (arr[1] - arr[0]);
  }
}
