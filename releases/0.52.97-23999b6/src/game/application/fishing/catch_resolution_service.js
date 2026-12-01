import { LandingPolicyResolver } from "../../domain/fishing/landing_policy_resolver.js";

export class CatchResolutionService {
  #landingPolicyResolver;
  #logger;
  #isLogEnabled;

  // logger + isLogEnabled: the DEV catch-resolution console report (DEBUG_MODULES.catchResolution), composed by bootstrap.
  constructor({ landingPolicyResolver = null, logger = null, isLogEnabled = null } = {}) {
    this.#landingPolicyResolver = landingPolicyResolver || new LandingPolicyResolver();
    this.#logger = logger;
    this.#isLogEnabled = isLogEnabled;
  }

  reset() {}

  // Spec 190: in the catch zone the landing mode lands the fish (its full weight held for the landing time); a fish
  // heavier than the weakest part never gets there — the drag slips or the part breaks (D6, D7).
  resolveAutoCatch({
    fishData,
    lineDistanceMeters,
    shoreLandingDistanceMeters,
    maxTackleLoadKg,
    config,
    rod = null,
    reel = null,
    landingFrame = null,
  }) {
    const landingPolicy = this.#landingPolicyResolver.resolve({ rod, reel });
    const landingDistanceMeters = landingPolicy.getLandingDistanceMeters({
      rod,
      reel,
      config,
      lineDistanceMeters,
      fishData,
      maxTackleLoadKg,
    });
    const rawShoreDistanceMeters = Number(
      landingFrame?.shoreLandingDistanceMeters ??
        shoreLandingDistanceMeters ??
        lineDistanceMeters,
    );
    const shoreDistanceMeters = Number.isFinite(rawShoreDistanceMeters)
      ? Math.max(0, rawShoreDistanceMeters)
      : Infinity;
    if (shoreDistanceMeters > landingDistanceMeters) return {};

    const readiness = landingFrame?.readiness;
    const success = readiness?.ready === true;
    const transition = success
      ? { name: "victory", data: { fish: fishData } }
      : null;
    if (transition) {
      this.#logAutoCatchVictory({ fishData, maxTackleLoadKg, landingFrame });
    }
    return {
      inLandingZone: true,
      landingReady: success,
      landingReadyReason: readiness?.reason || "landing_frame_missing",
      success,
      shoreLandingDistanceMeters: shoreDistanceMeters,
      landingDistanceMeters,
      landingPolicy: landingPolicy.constructor?.name || "LandingPolicy",
      transition,
    };
  }

  resolveNetAttempt(net, fishWeight, rng, fishData) {
    const chance = net.calculateCatchChance(fishWeight);
    const roll = rng.range(0, 100);
    const success = chance > 0 && roll < chance;
    return {
      chance,
      roll,
      success,
      transition: {
        name: success ? "victory" : "failed",
        data: { reason: success ? null : "net_escape", fish: fishData },
      },
    };
  }

  #logAutoCatchVictory({ fishData, maxTackleLoadKg, landingFrame }) {
    if (!this.#logger || this.#isLogEnabled?.() !== true) return;
    const mode = landingFrame?.mode || {};
    this.#logger.groupCollapsed("[CatchResolution] victory: landed");
    this.#logger.table({
      fishId: fishData?.id || fishData?.name || "unknown",
      fishWeightKg: Math.max(0, Number(fishData?.weight) || 0),
      maxTackleLoadKg: Number(maxTackleLoadKg) || 0,
      shoreLandingDistanceMeters: Number(landingFrame?.shoreLandingDistanceMeters) || 0,
      landingDistanceMeters: Number(landingFrame?.landingDistanceMeters) || 0,
      landingStartKg: Number(mode.startKg) || 0,
      landingFullKg: Number(mode.fullKg) || 0,
      landingDurationSec: Number(mode.durationSec) || 0,
      landingElapsedSec: Number(mode.elapsedSec) || 0,
      totalTensionKg: Number(landingFrame?.tension?.totalTensionKg) || 0,
    });
    this.#logger.groupEnd();
  }
}
