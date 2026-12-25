import { clampNumber, finiteOr } from "../../../engine/math/number_normalization.js";

export class PoleFightSectorGeometry {
  #frame = this.#createFrame();
  #violationScratch = { score: 0, angleExcessDeg: 0, radiusExcessPx: 0 };

  resolve({
    origin,
    config = null,
    limitRadiusPx = 0,
    pixelsPerMeter = 50,
    position = null,
  } = {}) {
    const originXRaw = Number(origin?.x);
    const originYRaw = Number(origin?.y);
    const centerValid = Number.isFinite(originXRaw) && Number.isFinite(originYRaw);
    const centerX = centerValid ? originXRaw : 0;
    const centerY = centerValid ? originYRaw : 0;

    const fishXRaw = Number(position?.x);
    const fishYRaw = Number(position?.y);
    const fishValid = Number.isFinite(fishXRaw) && Number.isFinite(fishYRaw);
    const fishX = fishValid ? fishXRaw : 0;
    const fishY = fishValid ? fishYRaw : 0;

    const enabled = config ? config.enabled !== false : true;
    const maxAngleFromCenterDeg = clampNumber(
      Math.abs(Number(config?.maxAngleFromCenterDeg) || 60),
      0,
      89.9,
    );
    const radiusPx = Math.max(0, Number(limitRadiusPx) || 0);
    const shoreOpeningWidthMeters = Math.max(
      0,
      finiteOr(config?.shoreOpeningWidthMeters, 1),
    );
    const scale = Math.max(1, Number(pixelsPerMeter) || 50);
    const maxAngleRad = maxAngleFromCenterDeg * Math.PI / 180;
    const sinAngle = Math.sin(maxAngleRad);
    const cosAngle = Math.cos(maxAngleRad);
    const apexOffsetPx = maxAngleRad > 0.000001
      ? shoreOpeningWidthMeters * scale * 0.5 / Math.tan(maxAngleRad)
      : 0;
    const apexX = centerX;
    const apexY = centerY + apexOffsetPx;

    // Intersections of the left/right sector boundary rays (from apex) with the circle (center, radiusPx).
    const offsetX = apexX - centerX;
    const offsetY = apexY - centerY;
    const cTerm = offsetX * offsetX + offsetY * offsetY - radiusPx * radiusPx;
    const dirY = -cosAngle;

    const leftDirX = -sinAngle;
    const leftProj = offsetX * leftDirX + offsetY * dirY;
    const leftDisc = leftProj * leftProj - cTerm;
    let leftIx;
    let leftIy;
    if (leftDisc < 0) {
      leftIx = centerX - radiusPx;
      leftIy = centerY;
    } else {
      const dist = -leftProj + Math.sqrt(leftDisc);
      leftIx = apexX + leftDirX * dist;
      leftIy = apexY + dirY * dist;
    }

    const rightDirX = sinAngle;
    const rightProj = offsetX * rightDirX + offsetY * dirY;
    const rightDisc = rightProj * rightProj - cTerm;
    let rightIx;
    let rightIy;
    if (rightDisc < 0) {
      rightIx = centerX + radiusPx;
      rightIy = centerY;
    } else {
      const dist = -rightProj + Math.sqrt(rightDisc);
      rightIx = apexX + rightDirX * dist;
      rightIy = apexY + dirY * dist;
    }

    const hasGeometry =
      centerValid &&
      radiusPx > 0.000001 &&
      maxAngleFromCenterDeg > 0;
    const fishRadiusPx = fishValid && centerValid
      ? Math.hypot(fishX - centerX, fishY - centerY)
      : 0;
    const fishAngleDeg = fishValid && centerValid
      ? Math.atan2(fishX - apexX, -(fishY - apexY)) * 180 / Math.PI
      : 0;

    const frame = this.#frame;
    frame.enabled = enabled;
    frame.active = enabled && hasGeometry;
    frame.hasGeometry = hasGeometry;
    frame.originX = centerX;
    frame.originY = centerY;
    frame.radialOriginX = centerX;
    frame.radialOriginY = centerY;
    frame.sectorApexX = apexX;
    frame.sectorApexY = apexY;
    frame.apexOffsetPx = apexOffsetPx;
    frame.shoreOpeningWidthMeters = shoreOpeningWidthMeters;
    frame.forwardX = 0;
    frame.forwardY = -1;
    frame.maxAngleFromCenterDeg = maxAngleFromCenterDeg;
    frame.maxAngleRad = maxAngleRad;
    frame.limitRadiusPx = radiusPx;
    frame.leftBoundaryDirectionX = leftDirX;
    frame.leftBoundaryDirectionY = dirY;
    frame.rightBoundaryDirectionX = rightDirX;
    frame.rightBoundaryDirectionY = dirY;
    frame.leftBoundaryRadiusIntersectionX = leftIx;
    frame.leftBoundaryRadiusIntersectionY = leftIy;
    frame.rightBoundaryRadiusIntersectionX = rightIx;
    frame.rightBoundaryRadiusIntersectionY = rightIy;
    frame.fishRadiusPx = fishRadiusPx;
    frame.fishAngleDeg = fishAngleDeg;
    frame.fishInsideAngle =
      hasGeometry && Math.abs(fishAngleDeg) <= maxAngleFromCenterDeg + 0.000001;
    frame.fishInsideRadius =
      hasGeometry && fishRadiusPx <= radiusPx + 0.000001;
    return frame;
  }

  containsXY(x, y, geometry, enforceRadius = true, epsilonPx = 0.000001) {
    if (!geometry?.active) return true;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const centerX = Number(geometry.radialOriginX ?? geometry.originX) || 0;
    const centerY = Number(geometry.radialOriginY ?? geometry.originY) || 0;
    const apexX = Number(geometry.sectorApexX ?? geometry.originX) || 0;
    const apexY = Number(geometry.sectorApexY ?? geometry.originY) || 0;
    const angleDeg = Math.atan2(x - apexX, -(y - apexY)) * 180 / Math.PI;
    if (Math.abs(angleDeg) > (Number(geometry.maxAngleFromCenterDeg) || 0) + 0.000001) {
      return false;
    }
    if (!enforceRadius) return true;
    return (
      Math.hypot(x - centerX, y - centerY) <=
      Math.max(0, Number(geometry.limitRadiusPx) || 0) + Math.max(0, Number(epsilonPx) || 0)
    );
  }

  contains(point, geometry, options = null) {
    if (!geometry?.active) return true;
    const enforceRadius = typeof options === "object" && options !== null
      ? options.enforceRadius !== false
      : true;
    const epsilonPx =
      typeof options === "number"
        ? options
        : Number(options?.epsilonPx) || 0.000001;
    return this.containsXY(
      Number(point?.x),
      Number(point?.y),
      geometry,
      enforceRadius,
      epsilonPx,
    );
  }

  angleDeg(point, origin) {
    return Math.atan2(
      Number(point?.x) - Number(origin?.x),
      -(Number(point?.y) - Number(origin?.y)),
    ) * 180 / Math.PI;
  }

  radiusPx(point, origin) {
    return Math.hypot(
      Number(point?.x) - Number(origin?.x),
      Number(point?.y) - Number(origin?.y),
    );
  }

  violation(point, geometry, options = null, out = null) {
    const target = out || this.#violationScratch;
    if (!geometry?.active) {
      target.score = 0;
      target.angleExcessDeg = 0;
      target.radiusExcessPx = 0;
      return target;
    }
    const enforceRadius = options ? options.enforceRadius !== false : true;
    const px = Number(point?.x);
    const py = Number(point?.y);
    const radialOriginX = Number(geometry.radialOriginX ?? geometry.originX) || 0;
    const radialOriginY = Number(geometry.radialOriginY ?? geometry.originY) || 0;
    const sectorApexX = Number(geometry.sectorApexX ?? geometry.originX) || 0;
    const sectorApexY = Number(geometry.sectorApexY ?? geometry.originY) || 0;
    const angleDeg = Math.atan2(px - sectorApexX, -(py - sectorApexY)) * 180 / Math.PI;
    const angleExcessDeg = Math.max(
      0,
      Math.abs(angleDeg) - (Number(geometry.maxAngleFromCenterDeg) || 0),
    );
    const radiusExcessPx = enforceRadius
      ? Math.max(
          0,
          Math.hypot(px - radialOriginX, py - radialOriginY) -
            Math.max(0.000001, Number(geometry.limitRadiusPx) || 0.000001),
        )
      : 0;
    const normalizedAngle = angleExcessDeg /
      Math.max(0.000001, Number(geometry.maxAngleFromCenterDeg) || 1);
    const normalizedRadius = radiusExcessPx /
      Math.max(0.000001, Number(geometry.limitRadiusPx) || 1);
    target.score = normalizedAngle + normalizedRadius;
    target.angleExcessDeg = angleExcessDeg;
    target.radiusExcessPx = radiusExcessPx;
    return target;
  }

  #createFrame() {
    return {
      enabled: false,
      active: false,
      hasGeometry: false,
      originX: 0,
      originY: 0,
      forwardX: 0,
      forwardY: -1,
      maxAngleFromCenterDeg: 60,
      maxAngleRad: Math.PI / 3,
      limitRadiusPx: 0,
      radialOriginX: 0,
      radialOriginY: 0,
      sectorApexX: 0,
      sectorApexY: 0,
      apexOffsetPx: 0,
      shoreOpeningWidthMeters: 1,
      leftBoundaryDirectionX: -Math.sin(Math.PI / 3),
      leftBoundaryDirectionY: -Math.cos(Math.PI / 3),
      rightBoundaryDirectionX: Math.sin(Math.PI / 3),
      rightBoundaryDirectionY: -Math.cos(Math.PI / 3),
      leftBoundaryRadiusIntersectionX: 0,
      leftBoundaryRadiusIntersectionY: 0,
      rightBoundaryRadiusIntersectionX: 0,
      rightBoundaryRadiusIntersectionY: 0,
      fishRadiusPx: 0,
      fishAngleDeg: 0,
      fishInsideAngle: false,
      fishInsideRadius: false,
    };
  }
}
