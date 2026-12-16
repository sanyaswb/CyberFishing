import { PoleFightSectorGeometry } from "./pole_fight_sector_geometry.js";

export class PoleFightSectorConstraint {
  #geometry;
  #frame = this.#createFrame();
  #geometryInput = { origin: null, config: null, limitRadiusPx: 0, pixelsPerMeter: 50, position: null };
  #proposedPoint = { x: 0, y: 0 };
  #fromPoint = { x: 0, y: 0 };
  #containsOptions = { enforceRadius: true };
  #violationFrom = { score: 0, angleExcessDeg: 0, radiusExcessPx: 0 };
  #violationProposed = { score: 0, angleExcessDeg: 0, radiusExcessPx: 0 };
  #boundaryResult = { x: 0, y: 0, ratio: 0 };
  #inspectInput = {
    fromPosition: null,
    proposedPosition: null,
    origin: null,
    config: null,
    limitRadiusPx: 0,
    pixelsPerMeter: 50,
    geometryFrame: null,
    enforceRadius: true,
  };

  constructor({ geometry = null } = {}) {
    this.#geometry = geometry || new PoleFightSectorGeometry();
  }

  resolveMovement({
    fromPosition,
    proposedPosition,
    velocity = null,
    origin,
    config = null,
    limitRadiusPx = 0,
    pixelsPerMeter = 50,
    geometryFrame = null,
    enforceRadius = true,
  } = {}) {
    const fromXRaw = Number(fromPosition?.x);
    const fromYRaw = Number(fromPosition?.y);
    const fromValid = Number.isFinite(fromXRaw) && Number.isFinite(fromYRaw);
    const fromX = fromValid ? fromXRaw : 0;
    const fromY = fromValid ? fromYRaw : 0;

    const propXRaw = Number(proposedPosition?.x);
    const propYRaw = Number(proposedPosition?.y);
    const propValid = Number.isFinite(propXRaw) && Number.isFinite(propYRaw);
    const propX = propValid ? propXRaw : 0;
    const propY = propValid ? propYRaw : 0;

    let geometry = geometryFrame;
    if (!geometry && this.#geometry?.resolve) {
      this.#proposedPoint.x = propX;
      this.#proposedPoint.y = propY;
      const gIn = this.#geometryInput;
      gIn.origin = origin;
      gIn.config = config;
      gIn.limitRadiusPx = limitRadiusPx;
      gIn.pixelsPerMeter = pixelsPerMeter;
      gIn.position = this.#proposedPoint;
      geometry = this.#geometry.resolve(gIn);
    }
    const hasGeometry = !!geometry?.hasGeometry && fromValid && propValid;

    const frame = this.#frame;
    frame.enabled = geometry?.enabled === true;
    frame.active = geometry?.active === true && hasGeometry;
    frame.clamped = false;
    frame.outside = false;
    frame.recoveryMovement = false;
    frame.side = "none";
    frame.angleDeg = Number(geometry?.fishAngleDeg) || 0;
    frame.clampedAngleDeg = frame.angleDeg;
    frame.proposedAngleDeg = frame.angleDeg;
    frame.maxAngleFromCenterDeg = Number(geometry?.maxAngleFromCenterDeg) || 60;
    frame.radiusPx = Number(geometry?.fishRadiusPx) || 0;
    frame.limitRadiusPx = Math.max(0, Number(geometry?.limitRadiusPx) || 0);
    frame.originX = Number(geometry?.originX) || 0;
    frame.originY = Number(geometry?.originY) || 0;
    frame.radialOriginX = Number(geometry?.radialOriginX ?? geometry?.originX) || 0;
    frame.radialOriginY = Number(geometry?.radialOriginY ?? geometry?.originY) || 0;
    frame.sectorApexX = Number(geometry?.sectorApexX ?? geometry?.originX) || 0;
    frame.sectorApexY = Number(geometry?.sectorApexY ?? geometry?.originY) || 0;
    frame.apexOffsetPx = Math.max(0, Number(geometry?.apexOffsetPx) || 0);
    frame.shoreOpeningWidthMeters = Math.max(0, Number(geometry?.shoreOpeningWidthMeters) || 0);
    frame.forwardX = Number(geometry?.forwardX) || 0;
    frame.forwardY = Number(geometry?.forwardY) || -1;
    frame.leftBoundaryDirectionX = Number(geometry?.leftBoundaryDirectionX) || 0;
    frame.leftBoundaryDirectionY = Number(geometry?.leftBoundaryDirectionY) || 0;
    frame.rightBoundaryDirectionX = Number(geometry?.rightBoundaryDirectionX) || 0;
    frame.rightBoundaryDirectionY = Number(geometry?.rightBoundaryDirectionY) || 0;
    frame.leftBoundaryRadiusIntersectionX = Number(geometry?.leftBoundaryRadiusIntersectionX) || 0;
    frame.leftBoundaryRadiusIntersectionY = Number(geometry?.leftBoundaryRadiusIntersectionY) || 0;
    frame.rightBoundaryRadiusIntersectionX = Number(geometry?.rightBoundaryRadiusIntersectionX) || 0;
    frame.rightBoundaryRadiusIntersectionY = Number(geometry?.rightBoundaryRadiusIntersectionY) || 0;
    frame.positionX = propX;
    frame.positionY = propY;
    frame.velocityAdjusted = false;
    frame.velocityX = Number(velocity?.x) || 0;
    frame.velocityY = Number(velocity?.y) || 0;
    frame.boundaryType = "none";
    frame.allowedMoveRatio = 1;
    frame.enforceRadius = enforceRadius !== false;

    if (!frame.active || !this.#geometry) return frame;

    const enforceRad = enforceRadius !== false;
    const fromInside = this.#geometry.containsXY
      ? this.#geometry.containsXY(fromX, fromY, geometry, enforceRad)
      : (this.#fromPoint.x = fromX, this.#fromPoint.y = fromY, this.#containsOptions.enforceRadius = enforceRad,
          this.#geometry.contains(this.#fromPoint, geometry, this.#containsOptions));
    const proposedInside = this.#geometry.containsXY
      ? this.#geometry.containsXY(propX, propY, geometry, enforceRad)
      : (this.#proposedPoint.x = propX, this.#proposedPoint.y = propY, this.#containsOptions.enforceRadius = enforceRad,
          this.#geometry.contains(this.#proposedPoint, geometry, this.#containsOptions));

    let allowedX = propX;
    let allowedY = propY;
    let recoveryMovement = false;
    let allowedMoveRatio = 1;

    if (!proposedInside) {
      if (!fromInside) {
        this.#fromPoint.x = fromX;
        this.#fromPoint.y = fromY;
        this.#proposedPoint.x = propX;
        this.#proposedPoint.y = propY;
        this.#containsOptions.enforceRadius = enforceRad;
        const fromViolation = this.#geometry.violation(
          this.#fromPoint,
          geometry,
          this.#containsOptions,
          this.#violationFrom,
        );
        const proposedViolation = this.#geometry.violation(
          this.#proposedPoint,
          geometry,
          this.#containsOptions,
          this.#violationProposed,
        );
        const doesNotWorsenAngle =
          proposedViolation.angleExcessDeg <=
          fromViolation.angleExcessDeg + 0.0000001;
        const doesNotWorsenRadius =
          proposedViolation.radiusExcessPx <=
          fromViolation.radiusExcessPx + 0.0000001;
        recoveryMovement =
          doesNotWorsenAngle &&
          doesNotWorsenRadius &&
          proposedViolation.score < fromViolation.score - 0.0000001;
        allowedX = recoveryMovement ? propX : fromX;
        allowedY = recoveryMovement ? propY : fromY;
        allowedMoveRatio = recoveryMovement ? 1 : 0;
      } else {
        this.#findBoundaryPoint(fromX, fromY, propX, propY, geometry, enforceRad);
        allowedX = this.#boundaryResult.x;
        allowedY = this.#boundaryResult.y;
        allowedMoveRatio = this.#boundaryResult.ratio;
      }
    }

    const radialOriginX = frame.radialOriginX;
    const radialOriginY = frame.radialOriginY;
    const sectorApexX = frame.sectorApexX;
    const sectorApexY = frame.sectorApexY;
    const angleDeg = Math.atan2(allowedX - sectorApexX, -(allowedY - sectorApexY)) * 180 / Math.PI;
    const proposedAngleDeg = Math.atan2(propX - sectorApexX, -(propY - sectorApexY)) * 180 / Math.PI;
    const allowedRadiusPx = Math.hypot(allowedX - radialOriginX, allowedY - radialOriginY);
    const proposedRadiusPx = Math.hypot(propX - radialOriginX, propY - radialOriginY);
    const clamped =
      Math.abs(allowedX - propX) > 0.000001 ||
      Math.abs(allowedY - propY) > 0.000001;

    let boundaryType = "none";
    if (clamped) {
      const angleOutside =
        Math.abs(proposedAngleDeg) >
        (Number(geometry.maxAngleFromCenterDeg) || 0) + 0.000001;
      const radiusOutside =
        enforceRad &&
        proposedRadiusPx >
        Math.max(0, Number(geometry.limitRadiusPx) || 0) + 0.000001;
      if (angleOutside && radiusOutside) boundaryType = "angle_and_radius";
      else if (angleOutside) boundaryType = "angle";
      else if (radiusOutside) boundaryType = "radius";
    }

    let velAdjusted = false;
    let velX = Number(velocity?.x) || 0;
    let velY = Number(velocity?.y) || 0;
    if (clamped) {
      const blockedX = propX - allowedX;
      const blockedY = propY - allowedY;
      const blockedLength = Math.hypot(blockedX, blockedY);
      if (blockedLength > 0.000001) {
        const normalX = blockedX / blockedLength;
        const normalY = blockedY / blockedLength;
        const outwardVelocity = velX * normalX + velY * normalY;
        if (outwardVelocity > 0) {
          velAdjusted = true;
          velX -= normalX * outwardVelocity;
          velY -= normalY * outwardVelocity;
        }
      }
    }

    frame.clamped = clamped;
    frame.outside = !proposedInside;
    frame.recoveryMovement = recoveryMovement;
    frame.side = proposedAngleDeg < -0.000001
      ? "left"
      : proposedAngleDeg > 0.000001
        ? "right"
        : "center";
    frame.angleDeg = angleDeg;
    frame.clampedAngleDeg = angleDeg;
    frame.proposedAngleDeg = proposedAngleDeg;
    frame.radiusPx = allowedRadiusPx;
    frame.positionX = allowedX;
    frame.positionY = allowedY;
    frame.velocityAdjusted = velAdjusted;
    frame.velocityX = velX;
    frame.velocityY = velY;
    frame.boundaryType = boundaryType;
    frame.allowedMoveRatio = allowedMoveRatio;
    return frame;
  }

  inspect({
    position,
    origin,
    config = null,
    limitRadiusPx = 0,
    pixelsPerMeter = 50,
    geometryFrame = null,
    enforceRadius = true,
  } = {}) {
    const input = this.#inspectInput;
    input.fromPosition = position;
    input.proposedPosition = position;
    input.origin = origin;
    input.config = config;
    input.limitRadiusPx = limitRadiusPx;
    input.pixelsPerMeter = pixelsPerMeter;
    input.geometryFrame = geometryFrame;
    input.enforceRadius = enforceRadius;
    return this.resolveMovement(input);
  }

  reset() {
    this.#frame = this.#createFrame();
  }

  #findBoundaryPoint(fromX, fromY, propX, propY, geometry, enforceRadius) {
    let low = 0;
    let high = 1;
    let allowedX = fromX;
    let allowedY = fromY;
    const useFast = typeof this.#geometry.containsXY === "function";
    this.#containsOptions.enforceRadius = enforceRadius;

    for (let index = 0; index < 30; index += 1) {
      const ratio = (low + high) * 0.5;
      const x = fromX + (propX - fromX) * ratio;
      const y = fromY + (propY - fromY) * ratio;
      const inside = useFast
        ? this.#geometry.containsXY(x, y, geometry, enforceRadius)
        : (this.#proposedPoint.x = x, this.#proposedPoint.y = y,
            this.#geometry.contains(this.#proposedPoint, geometry, this.#containsOptions));
      if (inside) {
        low = ratio;
        allowedX = x;
        allowedY = y;
      } else {
        high = ratio;
      }
    }

    this.#boundaryResult.x = allowedX;
    this.#boundaryResult.y = allowedY;
    this.#boundaryResult.ratio = low;
  }

  #createFrame() {
    return {
      enabled: false,
      active: false,
      clamped: false,
      outside: false,
      recoveryMovement: false,
      side: "none",
      angleDeg: 0,
      clampedAngleDeg: 0,
      proposedAngleDeg: 0,
      maxAngleFromCenterDeg: 60,
      radiusPx: 0,
      limitRadiusPx: 0,
      originX: 0,
      originY: 0,
      radialOriginX: 0,
      radialOriginY: 0,
      sectorApexX: 0,
      sectorApexY: 0,
      apexOffsetPx: 0,
      shoreOpeningWidthMeters: 0,
      forwardX: 0,
      forwardY: -1,
      leftBoundaryDirectionX: 0,
      leftBoundaryDirectionY: 0,
      rightBoundaryDirectionX: 0,
      rightBoundaryDirectionY: 0,
      leftBoundaryRadiusIntersectionX: 0,
      leftBoundaryRadiusIntersectionY: 0,
      rightBoundaryRadiusIntersectionX: 0,
      rightBoundaryRadiusIntersectionY: 0,
      positionX: 0,
      positionY: 0,
      velocityAdjusted: false,
      velocityX: 0,
      velocityY: 0,
      boundaryType: "none",
      allowedMoveRatio: 1,
      enforceRadius: true,
    };
  }
}
