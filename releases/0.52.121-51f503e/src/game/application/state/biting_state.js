import { GameState } from "./game_state.js";
import { GroundPlaneScope } from "../world/ground_plane_scope.js";
import { Vector2 } from "../../../engine/math/vector2.js";

export class BitingState extends GameState {
  /** @param {BitingStateDeps} deps */
  constructor(deps) {
    super(deps);
  }

  #feederAudioPlayer;
  #feederAssetId = "";
  #lastStepId = -1;
  #ringQueue = [];
  #ringHead = 0;
  #stepTimeElapsed = 0;
  #normalRingAccumulator = 0;
  #guaranteedRingAccumulator = 0;
  #pullDirection = new Vector2(0, 0);
  #groundPlane = new GroundPlaneScope();
  #effectiveInput = { isPulling: false, pullDirection: null };

  enter(data) {
    if (super.enter) super.enter();

    this.fish = data.fish;

    this.#lastStepId = -1;
    this.#ringQueue.length = 0;
    this.#ringHead = 0;
    this.#stepTimeElapsed = 0;
    this.#normalRingAccumulator = 0;
    this.#guaranteedRingAccumulator = 0;

    const eq = this.deps.inventory.getEquipped();
    if (
      this.deps.rules.equipment.isFeeder(eq) &&
      this.deps.config.ui?.audio?.feederBiteAsset
    ) {
      const assetId = this.deps.config.ui.audio.feederBiteAsset;
      if (!this.#feederAudioPlayer || this.#feederAssetId !== assetId) {
        this.#feederAudioPlayer?.dispose();
        this.#feederAudioPlayer = this.deps.services.audio.createPlayer(assetId);
        this.#feederAssetId = assetId;
      }
      this.#feederAudioPlayer.warm().catch(() => {});
    } else {
      this.#feederAudioPlayer?.dispose();
      this.#feederAudioPlayer = null;
      this.#feederAssetId = "";
    }
  }

  exit() {
    this.#ringQueue.length = 0;
    this.#ringHead = 0;
    this.#stepTimeElapsed = 0;
  }

  // TK-418: the fight starts with the line's slack of the bite (the free line beyond the float).
  #startFight() {
    this.deps.commands.setState("playing", { fish: this.fish, biteSlackMeters: this.deps.castRodControl.getSlackMeters() });
  }

  handleInput(input) {
    const eq = this.deps.inventory.getEquipped();
    const isSpinning = this.deps.rules.equipment.isSpinning(eq);

    if (input.isDoubleClick) {
      this.deps.float.stopBite();
      this.deps.commands.setState("scouting");
      return;
    }

    const isPassiveStrikeInput = this.deps.castRodControl.isPulling(input) || input.clickPos;
    if (isPassiveStrikeInput && !isSpinning) {
      if (!this.deps.canPlayerCast()) return;

      const isGuaranteed = this.deps.float.isGuaranteedBite();
      if (!isGuaranteed) {
        input.clickPos = null;
        this.deps.float.stopBite();
        this.deps.commands.setState("waiting");
        return;
      }

      const success = this.deps.rng.chance(0.99);

      if (success) {
        input.clickPos = null;
        this.deps.float.hook();
        this.#startFight();
      } else {
        input.clickPos = null;
        this.deps.float.stopBite();
        this.deps.commands.setState("waiting");
      }
    }
  }

  update(dt, bounds, envData) {
    const input = envData.input || this.deps.input.getState();
    const eq = this.deps.inventory.getEquipped();
    const hasReel = this.deps.rules.equipment?.requiresReel?.(eq) ?? true;
    const canCastAnywhere =
      this.deps.services?.devFlags?.isEnabled?.("infiniteCasting") === true;
    const maxLineLengthPx = canCastAnywhere
      ? null
      : (this.deps.rules.equipment?.getMaxCastDistance?.(
          eq, Infinity, this.getSelectedHookDepthMeters?.() ?? null,
        ) ?? null);
    const castRodMovement = this.deps.castRodControl.update({ dtMs: dt, input, bounds,
      hasTerminalLoad: eq?.hasTerminalLoad !== false,
      floatEntity: this.deps.float, waterMetric: this.deps.world.getWaterMetric(),
      checkWater: this.deps.world.checkWater, retrieving: this.deps.castRodControl.isPulling(input),
      hasReel, maxLineLengthPx,
    });
    const response = this.deps.castRodControl.resolveBiteResponse(this.deps.float.isGuaranteedBite());
    if (castRodMovement.rodMoved && this.deps.float.isBiting() && response !== "none") {
      if (response === "hook") {
        this.deps.float.hook();
        this.#startFight();
      } else {
        this.deps.float.stopBite();
        this.deps.commands.setState("waiting");
      }
      return;
    }
    this.deps.float.updateBite(dt, (vx, vy) =>
      this.deps.world.checkWater(vx, vy),
    );

    const effectiveInput = this.#effectiveInput;
    effectiveInput.isPulling = this.deps.castRodControl.isPulling(input);
    effectiveInput.castRodDeltaX = this.deps.config.physics?.castRodControl?.floatTilt?.enabled === true &&
      castRodMovement.rodMoved ? castRodMovement.deltaPx : 0;
    effectiveInput.pullDirection = input.pullDirection;
    const pos = this.deps.float.getPosition();
    this.deps.projector.focusOnVirtualPos(pos.y, dt, 0.05);
    // Spec 153 (D1): along X the camera follows the tackle near the screen edge, keeping the rod in view.
    this.deps.projector.followVirtualX(pos.x, this.deps.world.getRodVirtualPos(bounds).x, dt,
      this.deps.config.locations?.cameraFollowMarginX, this.deps.config.locations?.cameraFollowPriority);

    const isSpinning = this.deps.rules.equipment.isSpinning(eq);

    const reelPower = eq?.reel?.effectiveStats?.basePower || 0;

    // The tackle drifts, retrieves and sinks on the water metric's ground plane (see GroundPlaneScope).
    const groundPlane = this.#groundPlane;
    const plane = groundPlane.enter({
      metric: this.deps.world.getWaterMetric(),
      entity: this.deps.float,
      bounds,
      checkWater: (vx, vy) => this.deps.world.checkWater(vx, vy),
    });
    try {
      let pullDirection = null;
      if (effectiveInput.isPulling) {
        const rodPos = groundPlane.point(0, this.deps.world.getRodVirtualPos(bounds));
        pullDirection = this.#pullDirection
          .set(rodPos.x - pos.x, rodPos.y - pos.y)
          .normalize();
      }

      this.deps.getLiveBaitMotion?.()?.update(dt, this.deps.float);
      this.deps.float.update(
        plane.bounds,
        dt,
        envData.env,
        plane.checkWater,
        effectiveInput,
        reelPower,
        pullDirection,
      );
      this.constrainTackleToLine(groundPlane, bounds, eq, plane.checkWater);
    } finally {
      groundPlane.exit();
    }

    const stepInfo = this.deps.float.getBiteStepInfo?.();
    if (isSpinning && stepInfo && stepInfo.isGuaranteed && effectiveInput.isPulling) {
      this.deps.float.hook();
      this.#startFight();
      return;
    }

    if (!this.deps.float.isBiting()) {
      this.deps.commands.setState("waiting");
      return;
    }

    // TK-263 (G-131): a spinning lure reeled to the shore while a fish only bites stays in the water; only the player's
    // double click (handleInput) takes the tackle out.

    if (stepInfo) {
      if (stepInfo.id !== this.#lastStepId) {
        this.#lastStepId = stepInfo.id;

        if (stepInfo.isAction) {
          if (
            this.deps.fishing.tryConsumeBaitDuringBite(
              eq,
              stepInfo,
              this.deps.rng,
              {
                baitLossChance:
                  this.deps.config.fightPhysicsConfig
                    ?.getBaitLossChanceConfig?.() || {},
              },
            )
          ) {
            this.deps.float.stopBite();
            this.deps.commands.setState("waiting");
            return;
          }

          if (this.#feederAudioPlayer) {
            this.#scheduleRings(stepInfo);
          }
        }
      }

      if (this.#feederAudioPlayer) {
        this.#processRingQueue(dt);
      }
    }
  }

  #scheduleRings(stepInfo) {
    this.#ringQueue.length = 0;
    this.#ringHead = 0;
    this.#stepTimeElapsed = 0;

    const cfg = this.deps.config.feederConfig || {
      volumeNormal: 0.4,
      volumeGuaranteed: 1.0,
      normalRings: [1, 1],
      guaranteedRings: [2, 3],
    };

    if (!stepInfo.isGuaranteed) {
      const ringCount = this.#resolveRingCount(
        cfg.normalRings,
        [1, 1],
        "normal",
      );
      this.#queueRings(ringCount, stepInfo.duration, cfg.volumeNormal);
      return;
    }

    const ringCount = this.#resolveRingCount(
      cfg.guaranteedRings,
      [2, 3],
      "guaranteed",
    );
    this.#queueRings(ringCount, stepInfo.duration, cfg.volumeGuaranteed);
  }

  #queueRings(ringCount, duration, volume) {
    if (ringCount <= 0) return;

    const interval = duration / ringCount;
    for (let i = 0; i < ringCount; i++) {
      this.#ringQueue.push({
        startAt: i * interval,
        volume,
      });
    }
  }

  #resolveRingCount(value, fallback, mode) {
    const range = this.#normalizeRingRange(value, fallback);
    const min = range[0];
    const max = range[1];

    if (min >= 1 && max >= 1 && Number.isInteger(min) && Number.isInteger(max))
      return this.deps.rng.int(min, max);

    const rate = min === max ? min : this.deps.rng.range(min, max);
    if (rate <= 0) return 0;

    const whole = Math.floor(rate);
    const fraction = rate - whole;
    let count = whole;

    if (fraction > 0) {
      if (mode === "guaranteed") {
        this.#guaranteedRingAccumulator += fraction;
        const extra = Math.floor(this.#guaranteedRingAccumulator);
        this.#guaranteedRingAccumulator -= extra;
        count += extra;
      } else {
        this.#normalRingAccumulator += fraction;
        const extra = Math.floor(this.#normalRingAccumulator);
        this.#normalRingAccumulator -= extra;
        count += extra;
      }
    }

    return count;
  }

  #normalizeRingRange(value, fallback) {
    const source = Array.isArray(value) ? value : [value, value];
    const fallbackSource = Array.isArray(fallback)
      ? fallback
      : [fallback, fallback];
    let min = Number(source[0]);
    let max = Number(source[1] ?? source[0]);

    if (!Number.isFinite(min)) min = Number(fallbackSource[0]) || 0;
    if (!Number.isFinite(max)) {
      max = Number(fallbackSource[1] ?? fallbackSource[0]) || min;
    }
    if (max < min) {
      const tmp = min;
      min = max;
      max = tmp;
    }

    return [Math.max(0, min), Math.max(0, max)];
  }

  #processRingQueue(dt) {
    if (this.#ringHead >= this.#ringQueue.length) return;

    this.#stepTimeElapsed += dt;

    while (
      this.#ringHead < this.#ringQueue.length &&
      this.#stepTimeElapsed >= this.#ringQueue[this.#ringHead].startAt
    ) {
      const currentRing = this.#ringQueue[this.#ringHead++];
      this.#playSound(currentRing.volume);
    }

    if (this.#ringHead >= this.#ringQueue.length) {
      this.#ringQueue.length = 0;
      this.#ringHead = 0;
    }
  }

  #playSound(volume) {
    this.#feederAudioPlayer?.play(volume);
  }

  dispose() {
    this.#feederAudioPlayer?.dispose();
    this.#feederAudioPlayer = null;
  }

  getRenderState(target, bounds) {
    target.stateName = "biting";
    target.fishing.visible = true;
    target.fishing.state = "biting";
    target.fishing.bottom = bounds.bottom;
    target.fishing.startTime = this.deps.getCastStartTime();
  }
}
