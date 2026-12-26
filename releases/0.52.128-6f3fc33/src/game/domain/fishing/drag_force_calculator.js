import { clampUnit, nonNegativeFiniteOr } from "../../../engine/math/number_normalization.js";

/**
 * Resolves reel drag only against outward radial fish movement.
 *
 * Responsibility boundary:
 * - receives an already resolved world-space velocity and line direction;
 * - preserves tangent and inward velocity;
 * - does not mutate entities or calculate line payout.
 */
export class DragForceCalculator {
  // Spec 192: producer-owned result record, rewritten in place each step.
  #result = {
    fishWonForceKg: 0,
    fishWonRadialForceKg: 0,
    radialEscapeForceKg: 0,
    radialSpeedPxPerSec: 0,
    outwardRadialSpeedPxPerSec: 0,
    finalRadialSpeedPxPerSec: 0,
    tangentSpeedPxPerSec: 0,
    outwardRatio: 0,
    radialAwayRatio: 0,
    awayDirX: 0,
    awayDirY: 0,
    dragRatio: 0,
    dragLimitKg: 0,
    dragBlockedForceKg: 0,
    targetXSpeedPxPerSec: 0,
    targetYSpeedPxPerSec: 0,
    finalXSpeedPxPerSec: 0,
    finalYSpeedPxPerSec: 0,
    tautFinalXSpeedPxPerSec: 0,
    tautFinalYSpeedPxPerSec: 0,
    lineHasReserve: true,
    lineTaut: true,
    dragEngaged: false,
    dragLocked: false,
    dragSupported: true,
    dragCanBeExceeded: false,
    shouldSlipDrag: false,
    hasAwayYMovement: false,
    fishWonYForceKg: 0,
    yAwayRatio: 0,
    excessYForceKg: 0,
    yEscapeForceKg: 0,
    dragSlowedYSpeedPxPerSec: 0,
    excessYSpeedPxPerSec: 0,
  };

  calculate({
    fishOppositionKg,
    effectiveRodHoldKg = 0,
    awayDir = null,
    dragRatio = 0,
    dragLimitKg = 0,
    lineHasReserve = true,
    lineTaut = true,
    dragLocked = false,
    dragSupported = true,
    targetVelocity = null,
    targetXSpeedPxPerSec = 0,
    targetYSpeedPxPerSec = 0,
    yAwayRatio = null,
    waterMotionResistance = 1000,
    waterSpeedMultiplier = 64,
    fishBaseSpeed = 1,
    fishStateSpeedMultiplier = 1,
    pixelsPerMeter = 50,
  } = {}, out = null) {
    const targetX = Number(
      targetVelocity?.x ?? targetXSpeedPxPerSec,
    ) || 0;
    const targetY = Number(
      targetVelocity?.y ?? targetYSpeedPxPerSec,
    ) || 0;
    const awayRawX = Number(awayDir?.x) || 0;
    const awayRawY = Number(awayDir?.y) || 0;
    const awayLen = Math.hypot(awayRawX, awayRawY);
    const hasExplicitAwayDirection = awayLen > 0.000001;
    let dirX;
    let dirY;
    if (hasExplicitAwayDirection) {
      dirX = awayRawX / awayLen;
      dirY = awayRawY / awayLen;
    } else if (clampUnit(yAwayRatio) > 0) {
      dirX = 0;
      dirY = Math.sign(targetY) || -1;
    } else {
      dirX = 0;
      dirY = -(Math.sign(targetY) || 1);
    }
    const targetSpeed = Math.hypot(targetX, targetY);
    const radialSpeed = targetX * dirX + targetY * dirY;
    const outwardRadialSpeed = Math.max(0, radialSpeed);
    const projectedOutwardRatio =
      targetSpeed > 0.000001
        ? clampUnit(outwardRadialSpeed / targetSpeed)
        : 0;
    const outwardRatio =
      !hasExplicitAwayDirection && yAwayRatio !== null
        ? clampUnit(yAwayRatio)
        : projectedOutwardRatio;
    const radialVelocityX = dirX * radialSpeed;
    const radialVelocityY = dirY * radialSpeed;
    const tangentVelocityX = targetX - radialVelocityX;
    const tangentVelocityY = targetY - radialVelocityY;
    const tangentSpeed = Math.hypot(
      tangentVelocityX,
      tangentVelocityY,
    );

    const resolvedFishOpp = nonNegativeFiniteOr(fishOppositionKg);
    const fishWonForceKg = Math.max(
      0,
      resolvedFishOpp - nonNegativeFiniteOr(effectiveRodHoldKg),
    );
    const fishWonRadialForceKg = fishWonForceKg * outwardRatio;
    // TK-411: the line runs through the drag, so on a taut line the drag carries at most its limit whatever the
    // player holds (the hold is already capped by it): the drag slips when the fish's own radial pull is above the
    // limit, and the fish then moves with its surplus over the limit.
    const fishPullRadialForceKg = resolvedFishOpp * outwardRatio;
    const resolvedDragRatio = clampUnit(dragRatio);
    const resolvedDragLimitKg = nonNegativeFiniteOr(dragLimitKg);
    const dragEngaged = !!lineTaut && outwardRadialSpeed > 0.000001;
    const canSlipTautLine =
      !!lineHasReserve &&
      !dragLocked &&
      !!dragSupported;
    const dragHasThreshold =
      resolvedDragRatio > 0.000001 &&
      resolvedDragLimitKg > 0.000001;
    const dragCanBeExceeded =
      dragEngaged && canSlipTautLine && dragHasThreshold;
    const shouldSlipDrag =
      dragCanBeExceeded &&
      fishPullRadialForceKg > resolvedDragLimitKg + 0.000001;

    const dragBlockedForceKg = !dragEngaged
      ? 0
      : canSlipTautLine
        ? dragHasThreshold
          ? Math.min(fishWonRadialForceKg, resolvedDragLimitKg)
          : 0
        : fishWonRadialForceKg;
    const tautRadialEscapeForceKg = canSlipTautLine
      ? dragHasThreshold
        ? Math.max(0, fishPullRadialForceKg - resolvedDragLimitKg)
        : fishPullRadialForceKg
      : 0;
    const radialEscapeForceKg = dragEngaged
      ? tautRadialEscapeForceKg
      : fishWonRadialForceKg;

    const resistance = Math.max(
      0.000001,
      nonNegativeFiniteOr(waterMotionResistance, 1000),
    );
    const speedFactor =
      nonNegativeFiniteOr(waterSpeedMultiplier, 64) *
      nonNegativeFiniteOr(fishBaseSpeed, 1) *
      nonNegativeFiniteOr(fishStateSpeedMultiplier, 1) *
      Math.max(1, nonNegativeFiniteOr(pixelsPerMeter, 50));
    const resolvedOutwardSpeed =
      Math.sqrt(nonNegativeFiniteOr(radialEscapeForceKg) / resistance) * speedFactor;
    const tautResolvedOutwardSpeed =
      Math.sqrt(nonNegativeFiniteOr(tautRadialEscapeForceKg) / resistance) * speedFactor;

    const tautRadialSpeed =
      radialSpeed > 0 ? tautResolvedOutwardSpeed : radialSpeed;
    const tautFinalX = tangentVelocityX + dirX * tautRadialSpeed;
    const tautFinalY = tangentVelocityY + dirY * tautRadialSpeed;
    const finalX = dragEngaged ? tautFinalX : targetX;
    const finalY = dragEngaged ? tautFinalY : targetY;
    const finalRadialSpeed = finalX * dirX + finalY * dirY;

    const res = out || this.#result;
    res.fishWonForceKg = fishWonForceKg;
    res.fishWonRadialForceKg = fishWonRadialForceKg;
    res.radialEscapeForceKg = radialEscapeForceKg;
    res.radialSpeedPxPerSec = radialSpeed;
    res.outwardRadialSpeedPxPerSec = outwardRadialSpeed;
    res.finalRadialSpeedPxPerSec = finalRadialSpeed;
    res.tangentSpeedPxPerSec = tangentSpeed;
    res.outwardRatio = outwardRatio;
    res.radialAwayRatio = outwardRatio;
    res.awayDirX = dirX;
    res.awayDirY = dirY;
    res.dragRatio = resolvedDragRatio;
    res.dragLimitKg = resolvedDragLimitKg;
    res.dragBlockedForceKg = dragBlockedForceKg;
    res.targetXSpeedPxPerSec = targetX;
    res.targetYSpeedPxPerSec = targetY;
    res.finalXSpeedPxPerSec = finalX;
    res.finalYSpeedPxPerSec = finalY;
    res.tautFinalXSpeedPxPerSec = tautFinalX;
    res.tautFinalYSpeedPxPerSec = tautFinalY;
    res.lineHasReserve = !!lineHasReserve;
    res.lineTaut = !!lineTaut;
    res.dragEngaged = dragEngaged;
    res.dragLocked = !!dragLocked;
    res.dragSupported = !!dragSupported;
    res.dragCanBeExceeded = dragCanBeExceeded;
    res.shouldSlipDrag = shouldSlipDrag;
    res.hasAwayYMovement = outwardRadialSpeed > 0.000001;
    res.fishWonYForceKg = fishWonRadialForceKg;
    res.yAwayRatio = outwardRatio;
    res.excessYForceKg = radialEscapeForceKg;
    res.yEscapeForceKg = radialEscapeForceKg;
    res.dragSlowedYSpeedPxPerSec = 0;
    res.excessYSpeedPxPerSec = resolvedOutwardSpeed;
    return res;
  }

  speedFromForceKg({
    forceKg,
    waterMotionResistance = 1000,
    waterSpeedMultiplier = 64,
    fishBaseSpeed = 1,
    fishStateSpeedMultiplier = 1,
    pixelsPerMeter = 50,
  } = {}) {
    const resistance = Math.max(
      0.000001,
      nonNegativeFiniteOr(waterMotionResistance, 1000),
    );
    return (
      Math.sqrt(nonNegativeFiniteOr(forceKg) / resistance) *
      nonNegativeFiniteOr(waterSpeedMultiplier, 64) *
      nonNegativeFiniteOr(fishBaseSpeed, 1) *
      nonNegativeFiniteOr(fishStateSpeedMultiplier, 1) *
      Math.max(1, nonNegativeFiniteOr(pixelsPerMeter, 50))
    );
  }
}
