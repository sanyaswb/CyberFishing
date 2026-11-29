import { clampUnit, nonNegativeFinite } from "../../../engine/math/number_normalization.js";

export class ReelAutoRecoveryCalculator {
  calculate({
    hasReel,
    playerHoldActive,
    strokeWonMeters,
    slackMeters = 0,
    totalTensionKg,
    reelMaxLoadKg,
    retrieveSpeedMetersPerSec,
    releasedLineMeters,
    fishDistanceMeters,
    dtSec,
  } = {}) {
    // TK-410: the reel winds the rod stroke's won metres, then the slack beyond them (the stroke credit is wound
    // first, so the stroke state can take the whole recovered amount and stops at zero).
    const strokeWon = nonNegativeFinite(strokeWonMeters) + nonNegativeFinite(slackMeters);
    const retrieveSpeed = nonNegativeFinite(retrieveSpeedMetersPerSec);
    const reelMaxLoad = nonNegativeFinite(reelMaxLoadKg);
    const tension = nonNegativeFinite(totalTensionKg);
    const releasedLine = nonNegativeFinite(releasedLineMeters);
    const fishDistance = nonNegativeFinite(fishDistanceMeters);
    const maxRecoverByLineMeters = Math.max(0, releasedLine - fishDistance);
    const reelLoadRatio = reelMaxLoad > 0
      ? clampUnit(tension / reelMaxLoad)
      : 1;
    const reelEfficiency = reelMaxLoad > 0 && tension < reelMaxLoad - 0.000001
      ? 1
      : 0;
    const recoverSpeedMetersPerSec = retrieveSpeed;
    const desiredRecoverMeters =
      recoverSpeedMetersPerSec * nonNegativeFinite(dtSec);

    const blockedReason = this.#blockedReason({
      hasReel,
      playerHoldActive,
      strokeWon,
      retrieveSpeed,
      reelMaxLoad,
      tension,
      maxRecoverByLineMeters,
      desiredRecoverMeters,
    });
    const recoveredMeters = blockedReason === "none"
      ? Math.min(desiredRecoverMeters, strokeWon, maxRecoverByLineMeters)
      : 0;

    return Object.freeze({
      active: recoveredMeters > 0.000001,
      blockedReason: recoveredMeters > 0.000001 ? "none" : blockedReason,
      retrieveSpeedMetersPerSec: retrieveSpeed,
      reelMaxLoadKg: reelMaxLoad,
      tensionKg: tension,
      reelLoadRatio,
      reelEfficiency,
      recoverSpeedMetersPerSec,
      desiredRecoverMeters,
      maxRecoverByLineMeters,
      recoveredMeters,
    });
  }

  #blockedReason({
    hasReel,
    playerHoldActive,
    strokeWon,
    retrieveSpeed,
    reelMaxLoad,
    tension,
    maxRecoverByLineMeters,
    desiredRecoverMeters,
  }) {
    if (!hasReel) return "no_reel";
    if (playerHoldActive) return "hold_active";
    if (strokeWon <= 0.000001) return "no_stroke_credit";
    if (retrieveSpeed <= 0.000001) return "zero_retrieve_speed";
    if (reelMaxLoad <= 0.000001) return "zero_reel_load";
    if (tension >= reelMaxLoad - 0.000001) {
      return "tension_at_or_above_reel_load";
    }
    if (maxRecoverByLineMeters <= 0.000001) return "stroke_line_desync";
    if (desiredRecoverMeters <= 0.000001) return "zero_recover_speed";
    return "none";
  }
}
