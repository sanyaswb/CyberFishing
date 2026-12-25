import { ReelAutoRecoveryCalculator } from "../../domain/fishing/reel_auto_recovery_calculator.js";

export class ReelService {
  #config;
  #autoRecoveryCalculator = new ReelAutoRecoveryCalculator();
  // Spec 192: producer-owned result and scratch inputs, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #recoverCreditIn = {
    hasReel: true,
    inputRecover: true,
    reel: null,
    tensionKg: 0,
    dtSec: 0,
    loadLimitKg: null,
    maxRecoverMeters: null,
  };
  #autoCalcIn = {
    hasReel: false,
    playerHoldActive: false,
    strokeWonMeters: 0,
    slackMeters: 0,
    totalTensionKg: 0,
    reelMaxLoadKg: 0,
    retrieveSpeedMetersPerSec: 0,
    releasedLineMeters: 0,
    fishDistanceMeters: 0,
    dtSec: 0,
  };
  #recoverReleasedIn = { meters: 0, minReleasedMeters: 0 };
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

  constructor(config = {}) {
    this.#config = config || {};
  }

  recoverLineCredit({
    dtSec,
    lineSystem,
    reel,
    tensionKg,
    inputRecover = true,
    loadLimitKg = null,
    maxRecoverMeters = null,
  }) {
    if (this.#config.autoRecoverLineCredit === false) return 0;
    if (!lineSystem || !reel?.hasReel?.()) return 0;
    const rcIn = this.#recoverCreditIn;
    rcIn.inputRecover = inputRecover;
    rcIn.reel = reel;
    rcIn.tensionKg = tensionKg;
    rcIn.dtSec = dtSec;
    rcIn.loadLimitKg = loadLimitKg;
    rcIn.maxRecoverMeters = maxRecoverMeters;
    return lineSystem.recoverLineCredit(rcIn);
  }

  recoverRodStrokeCredit({
    dtSec,
    lineSystem,
    reel,
    tensionKg,
    blockedReason,
    playerHoldActive,
    strokeWonMeters,
    slackMeters = 0,
    fishDistanceMeters,
  } = {}) {
    const lineState = lineSystem?.getState?.() || this.#emptyObject;
    const reelMaxLoadKg =
      reel?.getEffectiveMaxLoadKg?.() ??
      reel?.getMaxLoadKg?.() ??
      0;
    const retrieveSpeedMetersPerSec =
      reel?.getRetrieveSpeedMetersPerSec?.() ?? 0;

    if (blockedReason) {
      const out = this.#result;
      out.active = false;
      out.blockedReason = blockedReason;
      out.retrieveSpeedMetersPerSec = retrieveSpeedMetersPerSec;
      out.reelMaxLoadKg = reelMaxLoadKg;
      out.tensionKg = Math.max(0, Number(tensionKg) || 0);
      out.reelLoadRatio = 1;
      out.reelEfficiency = 0;
      out.recoverSpeedMetersPerSec = 0;
      out.desiredRecoverMeters = 0;
      out.maxRecoverByLineMeters = Math.max(
        0,
        (Number(lineState.releasedMeters) || 0) -
          (Number(fishDistanceMeters ?? lineState.distanceMeters) || 0),
      );
      out.recoveredMeters = 0;
      return out;
    }

    const resolvedFishDist = fishDistanceMeters ?? lineState.distanceMeters;
    const acIn = this.#autoCalcIn;
    acIn.hasReel = !!reel?.hasReel?.();
    acIn.playerHoldActive = playerHoldActive;
    acIn.strokeWonMeters = strokeWonMeters;
    acIn.slackMeters = slackMeters;
    acIn.totalTensionKg = tensionKg;
    acIn.reelMaxLoadKg = reelMaxLoadKg;
    acIn.retrieveSpeedMetersPerSec = retrieveSpeedMetersPerSec;
    acIn.releasedLineMeters = lineState.releasedMeters;
    acIn.fishDistanceMeters = resolvedFishDist;
    acIn.dtSec = dtSec;
    const result = this.#autoRecoveryCalculator.calculate(acIn);

    let recoveredMeters = 0;
    if (result.recoveredMeters > 0 && lineSystem) {
      const rrIn = this.#recoverReleasedIn;
      rrIn.meters = result.recoveredMeters;
      rrIn.minReleasedMeters = resolvedFishDist;
      recoveredMeters = lineSystem.recoverReleasedLine(rrIn);
    }

    const out = this.#result;
    Object.assign(out, result);
    out.recoveredMeters = recoveredMeters;
    out.active = recoveredMeters > 0.000001;
    out.blockedReason = recoveredMeters > 0.000001 ? "none" : result.blockedReason;
    return out;
  }
}
