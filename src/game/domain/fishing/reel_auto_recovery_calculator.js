import { clampUnit, nonNegativeFinite } from "../../../engine/math/number_normalization.js";

export class ReelAutoRecoveryCalculator {
  #result = {
    active: false,
    blockedReason: "none",
    retrieveSpeedMetersPerSec: 0,
    reelMaxLoadKg: 0,
    tensionKg: 0,
    reelLoadRatio: 1,
    reelEfficiency: 0,
    recoverSpeedMetersPerSec: 0,
    desiredRecoverMeters: 0,
    maxRecoverByLineMeters: 0,
    recoveredMeters: 0,
  };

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
    const reelLoadRatio = reelMaxLoad > 0 ? clampUnit(tension / reelMaxLoad) : 1;
    const reelEfficiency = reelMaxLoad > 0 && tension < reelMaxLoad - 0.000001 ? 1 : 0;
    const recoverSpeedMetersPerSec = retrieveSpeed;
    const desiredRecoverMeters = recoverSpeedMetersPerSec * nonNegativeFinite(dtSec);

    let blockedReason = "none";
    if (!hasReel) blockedReason = "no_reel";
    else if (playerHoldActive) blockedReason = "hold_active";
    else if (strokeWon <= 0.000001) blockedReason = "no_stroke_credit";
    else if (retrieveSpeed <= 0.000001) blockedReason = "zero_retrieve_speed";
    else if (reelMaxLoad <= 0.000001) blockedReason = "zero_reel_load";
    else if (tension >= reelMaxLoad - 0.000001) blockedReason = "tension_at_or_above_reel_load";
    else if (maxRecoverByLineMeters <= 0.000001) blockedReason = "stroke_line_desync";
    else if (desiredRecoverMeters <= 0.000001) blockedReason = "zero_recover_speed";

    const recoveredMeters = blockedReason === "none"
      ? Math.min(desiredRecoverMeters, strokeWon, maxRecoverByLineMeters)
      : 0;
    const active = recoveredMeters > 0.000001;

    const out = this.#result;
    out.active = active;
    out.blockedReason = active ? "none" : blockedReason;
    out.retrieveSpeedMetersPerSec = retrieveSpeed;
    out.reelMaxLoadKg = reelMaxLoad;
    out.tensionKg = tension;
    out.reelLoadRatio = reelLoadRatio;
    out.reelEfficiency = reelEfficiency;
    out.recoverSpeedMetersPerSec = recoverSpeedMetersPerSec;
    out.desiredRecoverMeters = desiredRecoverMeters;
    out.maxRecoverByLineMeters = maxRecoverByLineMeters;
    out.recoveredMeters = recoveredMeters;
    return out;
  }
}
