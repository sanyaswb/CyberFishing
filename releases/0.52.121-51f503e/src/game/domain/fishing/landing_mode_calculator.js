import { clampNumber, nonNegativeFiniteOr } from "../../../engine/math/number_normalization.js";

/**
 * Landing mode math (spec 190): the fish lifted out of the water weighs its plain weight.
 *
 * Stateless: FightLandingTensionStage owns the landing session (start load, elapsed time).
 * - In the catch zone without a pull the line load eases from the fight load down to the fish's base (D2).
 * - A pull in the zone starts landing at base + the player's hold; the load grows to the full weight, fast first and
 *   slow at the end (D3). The time grows with the weight's share of the tackle limit, maxSec at a fish as heavy as
 *   the tackle; timeRatioPower shapes how much faster a lighter fish comes out.
 */
export class LandingModeCalculator {
  resolveDurationSec({ fishWeightKg, maxTackleLoadKg, config }) {
    const maxSec = nonNegativeFiniteOr(config.maxSec, 3);
    const minSec = Math.min(maxSec, nonNegativeFiniteOr(config.minSec, 0.3));
    const limitKg = nonNegativeFiniteOr(maxTackleLoadKg);
    const ratio = limitKg > 0 ? clampNumber(nonNegativeFiniteOr(fishWeightKg) / limitKg, 0, 1) : 1;
    const power = nonNegativeFiniteOr(config.timeRatioPower, 1);
    return Math.max(minSec, maxSec * Math.pow(ratio, power));
  }

  // The landing load after elapsedSec: an ease-out from startKg to fullKg over durationSec.
  calculateLoadKg({ startKg, fullKg, elapsedSec, durationSec, config }) {
    const full = nonNegativeFiniteOr(fullKg);
    const start = Math.min(full, nonNegativeFiniteOr(startKg));
    const duration = nonNegativeFiniteOr(durationSec);
    const t = duration > 0 ? clampNumber(nonNegativeFiniteOr(elapsedSec) / duration, 0, 1) : 1;
    const curvePower = Math.max(1, nonNegativeFiniteOr(config.curvePower, 2));
    const eased = 1 - Math.pow(1 - t, curvePower);
    return start + (full - start) * eased;
  }

  // One step of the zone ease toward the base: a linear fall from fromKg over baseBlendSec, never below the base.
  blendToBaseKg({ currentKg, fromKg, baseKg, dtSec, config }) {
    const base = nonNegativeFiniteOr(baseKg);
    const current = nonNegativeFiniteOr(currentKg);
    if (current <= base) return base;
    const blendSec = nonNegativeFiniteOr(config.baseBlendSec, 0.2);
    if (blendSec <= 0) return base;
    const ratePerSec = Math.max(0, nonNegativeFiniteOr(fromKg) - base) / blendSec;
    return Math.max(base, current - ratePerSec * nonNegativeFiniteOr(dtSec));
  }
}
