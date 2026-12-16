import { clampFinite } from "../../../engine/math/number_normalization.js";

export class RodControlTensionModeResolver {
  #emptyObject = Object.freeze({});
  #result = {
    mode: "side",
    alignment: 0,
    projectionSpeedPxPerSec: 0,
    fishSpeedPxPerSec: 0,
    controlAxisX: 0,
    controlAxisY: 0,
  };

  resolve({
    fishVelocity,
    controlAxis,
    config,
  } = {}) {
    const cfg = config || this.#emptyObject;
    const axisX = Number(controlAxis?.x) || 0;
    const axisY = Number(controlAxis?.y) || 0;
    const axisLength = Math.hypot(axisX, axisY);
    const out = this.#result;
    if (axisLength <= 0.000001) {
      out.mode = "side";
      out.alignment = 0;
      out.projectionSpeedPxPerSec = 0;
      out.fishSpeedPxPerSec = 0;
      out.controlAxisX = 0;
      out.controlAxisY = 0;
      return out;
    }

    const normalizedAxisX = axisX / axisLength;
    const normalizedAxisY = axisY / axisLength;
    const velocityX = Number(fishVelocity?.x) || 0;
    const velocityY = Number(fishVelocity?.y) || 0;
    const fishSpeedPxPerSec = Math.hypot(velocityX, velocityY);
    const configuredMinSpeed = Number(cfg.minFishSpeedPxPerSec);
    const minFishSpeedPxPerSec = Math.max(
      0,
      Number.isFinite(configuredMinSpeed) ? configuredMinSpeed : 1,
    );
    if (fishSpeedPxPerSec < minFishSpeedPxPerSec) {
      out.mode = "side";
      out.alignment = 0;
      out.projectionSpeedPxPerSec = 0;
      out.fishSpeedPxPerSec = fishSpeedPxPerSec;
      out.controlAxisX = normalizedAxisX;
      out.controlAxisY = normalizedAxisY;
      return out;
    }

    const projectionSpeedPxPerSec =
      velocityX * normalizedAxisX +
      velocityY * normalizedAxisY;
    const alignment = clampFinite(
      projectionSpeedPxPerSec / fishSpeedPxPerSec,
      -1,
      1,
      0,
    );
    const sameDirectionThreshold = clampFinite(
      cfg.sameDirectionThreshold,
      -1,
      1,
      0.35,
    );
    const oppositeDirectionThreshold = Math.min(
      sameDirectionThreshold,
      clampFinite(
        cfg.oppositeDirectionThreshold,
        -1,
        1,
        -0.35,
      ),
    );
    out.mode = alignment >= sameDirectionThreshold
      ? "same_direction"
      : alignment <= oppositeDirectionThreshold
        ? "opposite_direction"
        : "side";
    out.alignment = alignment;
    out.projectionSpeedPxPerSec = projectionSpeedPxPerSec;
    out.fishSpeedPxPerSec = fishSpeedPxPerSec;
    out.controlAxisX = normalizedAxisX;
    out.controlAxisY = normalizedAxisY;
    return out;
  }
}
