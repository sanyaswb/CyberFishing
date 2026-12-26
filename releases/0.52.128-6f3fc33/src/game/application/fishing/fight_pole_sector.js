import { PoleFightSectorAngleConstraint } from "../../domain/fishing/pole_fight_sector_angle_constraint.js";
import { PoleFightSectorConstraint } from "../../domain/fishing/pole_fight_sector_constraint.js";

// Fight pipeline stage inspect_pole_fight_sector and the sector limits on fish and rod movement: the pole fight
// sector and angle constraints of one fight session; reset() starts them again.
export class FightPoleSector {
  #poleFightSectorConstraint = new PoleFightSectorConstraint();
  #poleFightSectorAngleConstraint = new PoleFightSectorAngleConstraint();
  #config;
  #physicsConfig;
  #emptyObject = Object.freeze({});
  #inspectOptions = { position: null, origin: null, limitRadiusPx: 0, pixelsPerMeter: 50, config: null };
  #resolveOptions = {
    fromPosition: null,
    proposedPosition: null,
    velocity: null,
    origin: null,
    limitRadiusPx: 0,
    pixelsPerMeter: 50,
    config: null,
    enforceRadius: true,
  };
  #angleResolveOptions = {
    fromPosition: null,
    proposedPosition: null,
    velocity: null,
    origin: null,
    limitRadiusPx: 0,
    pixelsPerMeter: 50,
    config: null,
  };
  #limitRadiusIn = { lineState: null };
  #inspectFrame = {};

  constructor({ config, physicsConfig }) {
    this.#config = config;
    this.#physicsConfig = physicsConfig;
  }

  inspectPoleFightSector({
    floatEntity,
    rodTipPosition,
    lineSystem,
  }) {
    const fishPosition = floatEntity.getPosition();
    const lineState = lineSystem.updateDistance(fishPosition, rodTipPosition);
    const opts = this.#inspectOptions;
    opts.position = fishPosition;
    opts.origin = rodTipPosition;
    this.#limitRadiusIn.lineState = lineState;
    opts.limitRadiusPx = this.resolvePoleFightSectorLimitRadiusPx(this.#limitRadiusIn);
    opts.pixelsPerMeter = this.#physicsConfig.getPixelsPerMeter() || 50;
    opts.config =
      this.#physicsConfig.getPoleFightSectorConfig() ||
      this.#getRuntimePhysicsConfig()?.fight?.poleFightSector ||
      this.#emptyObject;
    const frame = this.#poleFightSectorConstraint.inspect(opts);
    const out = this.#inspectFrame;
    Object.assign(out, frame);
    out.lineState = lineState;
    return out;
  }

  applyPoleFightSectorMovement({
    fromPosition,
    proposedPosition,
    velocity,
    origin,
    limitRadiusPx = 0,
    adjustVelocity = false,
    enforceRadius = true,
  }) {
    const opts = this.#resolveOptions;
    opts.fromPosition = fromPosition;
    opts.proposedPosition = proposedPosition;
    opts.velocity = adjustVelocity ? velocity : null;
    opts.origin = origin;
    opts.limitRadiusPx = limitRadiusPx;
    opts.pixelsPerMeter = this.#physicsConfig.getPixelsPerMeter() || 50;
    opts.config =
      this.#physicsConfig.getPoleFightSectorConfig() ||
      this.#getRuntimePhysicsConfig()?.fight?.poleFightSector ||
      this.#emptyObject;
    opts.enforceRadius = enforceRadius;
    const frame = this.#poleFightSectorConstraint.resolveMovement(opts);
    if (!frame.active) return frame;

    proposedPosition.x = frame.positionX;
    proposedPosition.y = frame.positionY;
    if (adjustVelocity && frame.velocityAdjusted && velocity) {
      velocity.x = frame.velocityX;
      velocity.y = frame.velocityY;
    }
    return frame;
  }

  applyPoleFightSectorAngleMovement({
    fromPosition,
    proposedPosition,
    velocity,
    origin,
    limitRadiusPx = 0,
    adjustVelocity = false,
  }) {
    const opts = this.#angleResolveOptions;
    opts.fromPosition = fromPosition;
    opts.proposedPosition = proposedPosition;
    opts.velocity = adjustVelocity ? velocity : null;
    opts.origin = origin;
    opts.limitRadiusPx = limitRadiusPx;
    opts.pixelsPerMeter = this.#physicsConfig.getPixelsPerMeter() || 50;
    opts.config =
      this.#physicsConfig.getPoleFightSectorConfig() ||
      this.#getRuntimePhysicsConfig()?.fight?.poleFightSector ||
      this.#emptyObject;
    const frame = this.#poleFightSectorAngleConstraint.resolveMovement(opts);
    if (!frame.active) return frame;

    proposedPosition.x = frame.positionX;
    proposedPosition.y = frame.positionY;
    if (adjustVelocity && frame.velocityAdjusted && velocity) {
      velocity.x = frame.velocityX;
      velocity.y = frame.velocityY;
    }
    return frame;
  }

  resolvePoleFightSectorLimitRadiusPx({
    lineState = null,
    lineConstraintState = null,
  } = {}) {
    const releasedMeters = Math.max(
      0,
      Number(
        lineConstraintState?.lockedLengthMeters ??
        lineConstraintState?.releasedMeters ??
        lineState?.releasedMeters,
      ) || 0,
    );
    const pixelsPerMeter = Math.max(
      1,
      Number(this.#physicsConfig.getPixelsPerMeter()) || 50,
    );
    return releasedMeters * pixelsPerMeter;
  }

  #getRuntimePhysicsConfig() {
    return this.#config.physics || {};
  }

  reset() {
    this.#poleFightSectorConstraint.reset();
    this.#poleFightSectorAngleConstraint.reset();
  }
}
