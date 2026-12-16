import { nonNegativeFiniteOr } from "../../../engine/math/number_normalization.js";

/**
 * Calculates the simplified fish fight force model.
 *
 * Responsibility boundary:
 * - input: normalized fish, rod, hold and water values;
 * - output: passive/active/opposition force, hold/tension, net force and speed;
 * - no mutation of entity state and no dependency on Canvas/DOM.
 *
 * Spec 192: it runs several times per fight step and allocates nothing — the caller passes its own input record and
 * the record to write the result into (`out`, the caller's, valid as long as the caller keeps it unchanged).
 */
export class SimpleFightForceCalculator {
  calculate({
    fishWeightKg,
    fishBasePower = 1,
    fishBaseSpeed = 1,
    fishStateForceMultiplier = 1,
    fishStateSpeedMultiplier = 1,
    directionMultiplier = 1,
    tautBodyResistancePerKg = 0.2,
    rodLimitKg,
    rodHoldTensionCeilingMultiplier = 1,
    rodHoldKg,
    rodAngleMultiplier = 1,
    holdTensionRatio = 1,
    movableHoldTensionCapRatio = 1,
    fishCanMoveTowardPlayer = true,
    waterMotionResistance = 1000,
    waterSpeedMultiplier = 64,
    slack = false,
  }, out) {
    const fishPassiveKg =
      nonNegativeFiniteOr(fishWeightKg) *
      nonNegativeFiniteOr(tautBodyResistancePerKg) *
      nonNegativeFiniteOr(fishBasePower, 1);
    const fishActiveKg =
      fishPassiveKg *
      nonNegativeFiniteOr(fishStateForceMultiplier, 1) *
      nonNegativeFiniteOr(directionMultiplier, 1);
    const fishOppositionKg = fishPassiveKg + fishActiveKg;
    const fishTensionKg = slack ? 0 : fishOppositionKg;
    const rodHoldTensionCeilingKg =
      nonNegativeFiniteOr(rodLimitKg) * nonNegativeFiniteOr(rodHoldTensionCeilingMultiplier, 1);
    const rodHoldMaxKg = Math.max(0, rodHoldTensionCeilingKg - fishTensionKg);
    const effectiveRodHoldKg =
      Math.min(nonNegativeFiniteOr(rodHoldKg), rodHoldMaxKg) * this.#ratio(rodAngleMultiplier, 1);
    const netForceKg = effectiveRodHoldKg - fishOppositionKg;
    const rawPlayerHoldTensionKg = effectiveRodHoldKg * this.#ratio(holdTensionRatio, 1);
    // Cap is based on current fish opposition, not passive water weight.
    // This keeps small movable fish safe, but lets active fish transfer more tension.
    const movableHoldTensionCapKg = fishOppositionKg * nonNegativeFiniteOr(movableHoldTensionCapRatio, 1);
    const fishMovesTowardPlayer = fishCanMoveTowardPlayer && netForceKg > 0;
    const playerHoldTensionKg = fishMovesTowardPlayer
      ? Math.min(rawPlayerHoldTensionKg, movableHoldTensionCapKg)
      : rawPlayerHoldTensionKg;

    out.fishPassiveKg = fishPassiveKg;
    out.fishActiveKg = fishActiveKg;
    out.fishOppositionKg = fishOppositionKg;
    out.fishTensionKg = fishTensionKg;
    out.rodHoldTensionCeilingMultiplier = nonNegativeFiniteOr(rodHoldTensionCeilingMultiplier, 1);
    out.rodHoldTensionCeilingKg = rodHoldTensionCeilingKg;
    out.rodHoldMaxKg = rodHoldMaxKg;
    out.effectiveRodHoldKg = effectiveRodHoldKg;
    out.rawPlayerHoldTensionKg = rawPlayerHoldTensionKg;
    out.movableHoldTensionCapKg = movableHoldTensionCapKg;
    out.movableHoldTensionCapApplied = fishMovesTowardPlayer && playerHoldTensionKg < rawPlayerHoldTensionKg;
    out.playerHoldTensionKg = playerHoldTensionKg;
    out.totalTensionKg = fishTensionKg + playerHoldTensionKg;
    out.netForceKg = netForceKg;
    this.#writeSpeed(out, netForceKg, waterMotionResistance, waterSpeedMultiplier, fishBaseSpeed,
      fishStateSpeedMultiplier);
    return out;
  }

  #writeSpeed(out, netForceKg, waterMotionResistance, waterSpeedMultiplier, fishBaseSpeed, fishStateSpeedMultiplier) {
    const netForce = Number(netForceKg) || 0;
    const resistance = Math.max(0.000001, nonNegativeFiniteOr(waterMotionResistance, 1000));
    const speedMultiplier = nonNegativeFiniteOr(waterSpeedMultiplier, 64);
    const towardPlayerSpeedMps =
      Math.sqrt(Math.max(netForce, 0) / resistance) * speedMultiplier;
    const awaySpeedMps =
      Math.sqrt(Math.max(-netForce, 0) / resistance) *
      speedMultiplier *
      nonNegativeFiniteOr(fishBaseSpeed, 1) *
      nonNegativeFiniteOr(fishStateSpeedMultiplier, 1);

    if (towardPlayerSpeedMps > 0) {
      out.speedMps = towardPlayerSpeedMps;
      out.towardPlayerSpeedMps = towardPlayerSpeedMps;
      out.awaySpeedMps = 0;
      out.direction = "toward_player";
    } else if (awaySpeedMps > 0) {
      out.speedMps = awaySpeedMps;
      out.towardPlayerSpeedMps = 0;
      out.awaySpeedMps = awaySpeedMps;
      out.direction = "away";
    } else {
      out.speedMps = 0;
      out.towardPlayerSpeedMps = 0;
      out.awaySpeedMps = 0;
      out.direction = "none";
    }
  }

  #ratio(value, fallback = 1) {
    return Math.max(0, Math.min(1, nonNegativeFiniteOr(value, fallback)));
  }
}
