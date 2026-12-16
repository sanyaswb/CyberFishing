import { nonNegative } from "../../../engine/math/number_normalization.js";

export class LineConstrainedFishMotionResolver {
  #frame = this.#createFrame();

  resolve({
    position,
    rodTipPosition,
    rawVelocity,
    lineConstraintState,
    dtSec,
  } = {}) {
    const constraintActive = !!lineConstraintState?.radialConstraintActive;
    const rawX = Number(rawVelocity?.x ?? rawVelocity?.velocityX) || 0;
    const rawY = Number(rawVelocity?.y ?? rawVelocity?.velocityY) || 0;
    const dx =
      (Number(position?.x) || 0) - (Number(rodTipPosition?.x) || 0);
    const dy =
      (Number(position?.y) || 0) - (Number(rodTipPosition?.y) || 0);
    const distance = Math.hypot(dx, dy);

    const dt = nonNegative(dtSec);
    const f = this.#frame;
    if (!constraintActive) {
      f.velocityX = rawX;
      f.velocityY = rawY;
      f.active = false;
      f.constraintActive = false;
      f.reason = "free";
      f.projectionReason = "free";
      f.radialX = 0;
      f.radialY = 0;
      f.radialSpeedPxPerSec = 0;
      f.blockedRadialSpeedPxPerSec = 0;
      f.allowedTangentSpeedPxPerSec = Math.hypot(rawX, rawY);
      f.rawVelocityX = rawX;
      f.rawVelocityY = rawY;
      f.dtSec = dt;
      return f;
    }

    if (distance <= 0.001) {
      f.velocityX = rawX;
      f.velocityY = rawY;
      f.active = false;
      f.constraintActive = true;
      f.reason = "zero_radius";
      f.projectionReason = "zero_radius";
      f.radialX = 0;
      f.radialY = -1;
      f.radialSpeedPxPerSec = 0;
      f.blockedRadialSpeedPxPerSec = 0;
      f.allowedTangentSpeedPxPerSec = Math.hypot(rawX, rawY);
      f.rawVelocityX = rawX;
      f.rawVelocityY = rawY;
      f.dtSec = dt;
      return f;
    }

    const radialX = dx / distance;
    const radialY = dy / distance;
    const radialSpeed = rawX * radialX + rawY * radialY;
    if (radialSpeed <= 0) {
      f.velocityX = rawX;
      f.velocityY = rawY;
      f.active = false;
      f.constraintActive = true;
      f.reason = "allowed_inward_or_tangent";
      f.projectionReason = "allowed_inward_or_tangent";
      f.radialX = radialX;
      f.radialY = radialY;
      f.radialSpeedPxPerSec = radialSpeed;
      f.blockedRadialSpeedPxPerSec = 0;
      f.allowedTangentSpeedPxPerSec = Math.hypot(rawX, rawY);
      f.rawVelocityX = rawX;
      f.rawVelocityY = rawY;
      f.dtSec = dt;
      return f;
    }

    const allowedX = rawX - radialX * radialSpeed;
    const allowedY = rawY - radialY * radialSpeed;
    f.velocityX = allowedX;
    f.velocityY = allowedY;
    f.active = true;
    f.constraintActive = true;
    f.reason = "radial_outward_projected";
    f.projectionReason = "radial_outward_projected";
    f.radialX = radialX;
    f.radialY = radialY;
    f.radialSpeedPxPerSec = radialSpeed;
    f.blockedRadialSpeedPxPerSec = radialSpeed;
    f.allowedTangentSpeedPxPerSec = Math.hypot(allowedX, allowedY);
    f.rawVelocityX = rawX;
    f.rawVelocityY = rawY;
    f.dtSec = dt;
    return f;
  }

  #createFrame() {
    return {
      velocityX: 0,
      velocityY: 0,
      active: false,
      constraintActive: false,
      reason: "free",
      projectionReason: "free",
      radialX: 0,
      radialY: 0,
      radialSpeedPxPerSec: 0,
      blockedRadialSpeedPxPerSec: 0,
      allowedTangentSpeedPxPerSec: 0,
      rawVelocityX: 0,
      rawVelocityY: 0,
      dtSec: 0,
    };
  }

  #writeFrame(values) {
    Object.assign(this.#frame, values);
    return this.#frame;
  }
}
