import { CastDistanceCalculator } from "../casting/cast_distance_calculator.js";
import { LineSpoolState } from "./line_spool_state.js";
import { clampUnit, finiteOr } from "../../../engine/math/number_normalization.js";

export class LineSystem {
  #config;
  #pixelsPerMeter;
  #hasReel;
  #baseReachMeters;
  #reelLineMeters;
  #totalLengthMeters;
  #releasedMeters;
  #remainingMeters;
  #maxRemainingMeters;
  #spoolState;
  #distanceMeters;
  #lineMaxLoadKg;
  #lineDurability;
  #durabilityLossPerPercent;
  #isFullyExtended = false;
  #lineExtensionRatio = 0;
  #initialized = false;
  #lastReleasedMeters = 0;
  #lastRecoveredMeters = 0;
  #lastReleaseResult = {
    releasedMeters: 0,
    demandedMeters: 0,
    satisfiedMeters: 0,
    unsatisfiedMeters: 0,
    didSlip: false,
    hasReserveAfterRelease: false,
    hardLimitReached: false,
    lineLengthLocked: false,
    blockedByDrag: false,
    blockedByHardLimit: false,
    releaseBlockedReason: "none",
  };
  #lastConstraintResult = {
    constrained: false,
    correctionPx: 0,
    hardLimit: false,
  };
  // Spec 192: producer-owned line state record; callers that keep an earlier snapshot pass their own `out`.
  #state = {
    hasReel: false,
    baseReachMeters: 0,
    reelLineMeters: 0,
    totalLineMeters: 0,
    totalLengthMeters: 0,
    releasedMeters: 0,
    remainingMeters: 0,
    canReleaseLine: false,
    spoolEmpty: true,
    maxRemainingMeters: 0,
    distanceMeters: 0,
    freeReleasedLineMeters: 0,
    recoverableLineMeters: 0,
    actualSlackMeters: 0,
    isFullyExtended: false,
    lineExtensionRatio: 0,
    effectiveLineMaxLoadKg: 0,
    lastReleasedMeters: 0,
    lastRecoveredMeters: 0,
    virtualLineMeters: 0,
    lastVirtualRecoveredMeters: 0,
    lastReleaseResult: null,
    lastConstraintResult: null,
  };
  #distanceCalculator;
  // TK-364: God mode infiniteCasting line ({ reserveMeters, poleRetrieveSpeedMetersPerSec, poleMinEfficiency }) or null.
  // A reel gets a spool of at least reserveMeters, so a fish hooked beyond the tackle's normal line is not pulled to it.
  // A pole keeps its line (#poleNormalMeters) and gets a virtual line beyond it: the fish takes it while the player does
  // not pull, the player's pull winds it back (virtual reel) down to the pole's own line, then the pole is as usual.
  #godModeLine = null;
  // TK-364.1: the tackle's own line (before the God mode reserve); a break never loses more than this.
  #ownLineMeters = 0;
  #poleNormalMeters = 0;
  #poleVirtualMeters = 0;
  #virtualReelHolding = false;
  #initialSlackMeters = 0;
  #lastVirtualRecoveredMeters = 0;

  // godModeLine: CONFIG.debug.godMode.infiniteCastingLine while God mode infiniteCasting is on, else null.
  constructor({
    rod,
    reel,
    config,
    lineStats = null,
    castDistanceCalculator = null,
    godModeLine = null,
  }) {
    this.#config = config || {};
    this.#distanceCalculator =
      castDistanceCalculator || new CastDistanceCalculator(this.#config);
    this.#pixelsPerMeter = this.#distanceCalculator.pixelsPerMeter;
    this.#hasReel = !!reel?.hasReel?.();

    const effectiveLineStats = lineStats || null;
    const resolvedLineStats = effectiveLineStats?.effectiveStats || {};
    const lineConfig = this.#config.line || {};
    const reachModel = this.#distanceCalculator.getLineReachModel({
      rod,
      reel,
      hasReel: this.#hasReel,
      lineStats: effectiveLineStats,
    });

    this.#baseReachMeters = this.#hasReel ? 0 : reachModel.baseReachMeters;
    this.#reelLineMeters = reachModel.lineLengthMeters;
    this.#totalLengthMeters = reachModel.maxReachMeters;
    this.#godModeLine = godModeLine;
    this.#ownLineMeters = this.#totalLengthMeters;
    if (godModeLine && this.#hasReel) {
      this.#totalLengthMeters = Math.max(this.#totalLengthMeters, this.#godReserveMeters());
    }
    this.#poleNormalMeters = this.#totalLengthMeters;
    this.#maxRemainingMeters = this.#hasReel ? this.#totalLengthMeters : 0;

    this.#spoolState = new LineSpoolState({
      totalLineMeters: this.#totalLengthMeters,
      releasedLineMeters: this.#hasReel ? 0 : this.#totalLengthMeters,
    });
    this.#releasedMeters = this.#spoolState.releasedLineMeters;
    this.#remainingMeters = this.#spoolState.remainingLineMeters;
    this.#distanceMeters = 0;

    this.#lineMaxLoadKg = finiteOr(
      resolvedLineStats.maxLoadKg,
      finiteOr(lineConfig.defaultMaxLoadKg, 8),
    );
    this.#lineDurability = finiteOr(
      resolvedLineStats.durability,
      100,
    );
    this.#durabilityLossPerPercent = finiteOr(
      resolvedLineStats.durabilityMaxLoadLossPerPercent,
      lineConfig.durabilityMaxLoadLossPerPercent ?? 0.001,
    );
  }

  // TK-418: free line beyond the fish when the fight starts (the bite's slack); a reel's first update releases the
  // fish's distance plus this, within the spool.
  setInitialSlackMeters(meters) {
    this.#initialSlackMeters = Math.max(0, Number(meters) || 0);
  }

  updateDistance(fishPosition, rodTipPosition, out = null) {
    const distancePx = Math.hypot(
      fishPosition.x - rodTipPosition.x,
      fishPosition.y - rodTipPosition.y,
    );
    this.#distanceMeters = distancePx / this.#pixelsPerMeter;

    if (!this.#initialized) {
      if (this.#hasReel) {
        this.#spoolState.setReleasedLineMeters(Math.min(
          this.#totalLengthMeters,
          this.#distanceMeters + this.#initialSlackMeters,
        ));
      } else if (this.#godModeLine && this.#distanceMeters > this.#poleNormalMeters) {
        // TK-364: the pole's virtual line starts where the fish is (no jump to the pole's line).
        this.#poleVirtualMeters = Math.min(this.#godReserveMeters(), this.#distanceMeters);
      }
      this.#initialized = true;
    }

    this.#refreshState();
    return this.getState(out);
  }

  releaseForDistance(control = 0) {
    this.#lastReleasedMeters = 0;
    if (this.#releasesVirtualPoleLine()) return this.#releaseVirtualPoleLine();
    const availableToRelease = this.#spoolState.remainingLineMeters;
    if (!this.#hasReel || availableToRelease <= 0) {
      this.#refreshState();
      const demandedMeters = Math.max(
        0,
        this.#distanceMeters - this.#releasedMeters,
      );
      const hasDemand = demandedMeters > 0.000001;
      const noReserve = this.#remainingMeters <= 0.001;
      return this.#writeReleaseResult(
        0,
        demandedMeters,
        0,
        demandedMeters,
        false,
        !noReserve,
        hasDemand && noReserve,
        hasDemand,
        false,
        hasDemand && noReserve,
        hasDemand ? "spool_empty" : "none",
      );
    }

    const excess = this.#distanceMeters - this.#releasedMeters;
    if (excess <= 0) {
      this.#refreshState();
      return this.#writeReleaseResult(
        0, 0, 0, 0, false, this.#remainingMeters > 0.001, false, false, false, false, "none",
      );
    }

    let releaseRatio = 0;
    if (typeof control === "object" && control !== null) {
      const dragRatio = clampUnit(control.dragRatio);
      const shouldSlip = !!control.shouldSlip;
      const slipReleaseRatio = clampUnit(
        control.slipReleaseRatio ?? (shouldSlip ? 1 : 0),
      );
      const creepRatio = clampUnit(control.creepReleaseRatio ?? 0);

      releaseRatio = shouldSlip ? slipReleaseRatio : creepRatio;
      if (dragRatio <= 0.0001) releaseRatio = 1;
    } else {
      const clampedDrag = clampUnit(control);
      releaseRatio = 1 - clampedDrag;
    }

    const released = this.#spoolState.release(
      Math.min(availableToRelease, excess * clampUnit(releaseRatio)),
    );
    this.#lastReleasedMeters = released;
    this.#refreshState();

    const unsatisfied = Math.max(0, excess - released);
    const blockedByHardLimit =
      unsatisfied > 0.000001 && this.#remainingMeters <= 0.001;
    const blockedByDrag =
      unsatisfied > 0.000001 && this.#remainingMeters > 0.001;
    return this.#writeReleaseResult(
      released,
      excess,
      released,
      unsatisfied,
      released > 0.000001,
      this.#remainingMeters > 0.001,
      blockedByHardLimit,
      unsatisfied > 0.000001,
      blockedByDrag,
      blockedByHardLimit,
      blockedByHardLimit ? "spool_empty" : blockedByDrag ? "drag_holding" : "none",
    );
  }

  recoverLineCredit({
    hasReel,
    inputRecover,
    reel,
    tensionKg,
    dtSec,
    loadLimitKg = null,
    maxRecoverMeters = null,
  }) {
    this.#lastRecoveredMeters = 0;
    if (!hasReel || !inputRecover || !reel) return 0;

    const speed = Math.max(
      0,
      Number(reel.getRetrieveSpeedMetersPerSec?.()) || 0,
    );
    if (speed <= 0) return 0;

    const reelLimit = Math.max(
      0.001,
      Number(reel.getEffectiveMaxLoadKg?.()) ||
        Number(reel.getMaxLoadKg?.()) ||
        1,
    );
    const lineLimit = Math.max(0.001, Number(this.getEffectiveLineMaxLoadKg()) || reelLimit);
    const configuredLoadLimit = Number(loadLimitKg);
    const limit = Number.isFinite(configuredLoadLimit) && configuredLoadLimit > 0
      ? Math.max(0.001, configuredLoadLimit)
      : Math.min(reelLimit, lineLimit);
    const efficiency = clampUnit(1 - (Number(tensionKg) || 0) / limit);
    const rawAmount = speed * efficiency * Math.max(0, Number(dtSec) || 0);
    const configuredMaxRecover = Number(maxRecoverMeters);
    const hasMaxRecover =
      maxRecoverMeters !== null &&
      maxRecoverMeters !== undefined &&
      Number.isFinite(configuredMaxRecover) &&
      configuredMaxRecover >= 0;
    const amount =
      hasMaxRecover
        ? Math.min(rawAmount, configuredMaxRecover)
        : rawAmount;

    const recovered = this.#spoolState.recover(amount, this.#distanceMeters);
    this.#lastRecoveredMeters = recovered;
    this.#refreshState();
    return recovered;
  }

  recoverReleasedLine({ meters, minReleasedMeters = null } = {}) {
    this.#lastRecoveredMeters = 0;
    if (!this.#hasReel) {
      this.#refreshState();
      return 0;
    }

    const minimum = minReleasedMeters === null || minReleasedMeters === undefined
      ? this.#distanceMeters
      : Math.max(0, Number(minReleasedMeters) || 0);
    const recovered = this.#spoolState.recover(
      Math.max(0, Number(meters) || 0),
      minimum,
    );
    this.#lastRecoveredMeters = recovered;
    this.#refreshState();
    return recovered;
  }

  // TK-364: whether the player pulls this frame (the pole's virtual reel winds then and the fish takes no line).
  setVirtualReelHolding(holding) {
    this.#virtualReelHolding = !!holding;
  }

  // TK-364: while the player pulls, a pole's virtual line is wound back at poleRetrieveSpeedMetersPerSec — slower under
  // tension (not below poleMinEfficiency), never shorter than the pole's own line. Returns the metres wound.
  recoverVirtualLine({ dtSec, tensionKg }) {
    this.#lastVirtualRecoveredMeters = 0;
    if (this.#hasReel || !this.#virtualReelHolding || this.#poleVirtualMeters <= this.#poleNormalMeters) return 0;
    const speed = Math.max(0, Number(this.#godModeLine.poleRetrieveSpeedMetersPerSec) || 0);
    const limit = Math.max(0.001, Number(this.getEffectiveLineMaxLoadKg()) || 1);
    const minEfficiency = clampUnit(this.#godModeLine.poleMinEfficiency);
    const efficiency = Math.max(minEfficiency, clampUnit(1 - (Number(tensionKg) || 0) / limit));
    const amount = speed * efficiency * Math.max(0, Number(dtSec) || 0);
    const next = Math.max(this.#poleNormalMeters, this.#poleVirtualMeters - amount);
    this.#lastVirtualRecoveredMeters = this.#poleVirtualMeters - next;
    this.#poleVirtualMeters = next <= this.#poleNormalMeters + 0.000001 ? 0 : next;
    this.#refreshState();
    return this.#lastVirtualRecoveredMeters;
  }

  #godReserveMeters() {
    return Math.max(this.#totalLengthMeters, Number(this.#godModeLine?.reserveMeters) || 0);
  }

  #releasesVirtualPoleLine() {
    return !this.#hasReel && this.#godModeLine !== null && !this.#virtualReelHolding &&
      this.#distanceMeters > this.#releasedMeters;
  }

  // TK-364: a pole fish beyond the released line takes virtual line freely while the player does not pull.
  #releaseVirtualPoleLine() {
    const excess = this.#distanceMeters - this.#releasedMeters;
    const before = this.#releasedMeters;
    this.#poleVirtualMeters = Math.min(this.#godReserveMeters(), this.#distanceMeters);
    this.#refreshState();
    const released = Math.max(0, this.#releasedMeters - before);
    this.#lastReleasedMeters = released;
    const unsatisfied = Math.max(0, excess - released);
    const hasUnsatisfied = unsatisfied > 0.000001;
    return this.#writeReleaseResult(
      released,
      excess,
      released,
      unsatisfied,
      released > 0.000001,
      this.#releasedMeters < this.#godReserveMeters() - 0.001,
      hasUnsatisfied,
      hasUnsatisfied,
      false,
      hasUnsatisfied,
      hasUnsatisfied ? "spool_empty" : "none",
    );
  }

  constrainPosition(position, velocity, rodTipPosition) {
    const maxDistancePx = this.#releasedMeters * this.#pixelsPerMeter;
    if (maxDistancePx <= 0) return this.#writeConstraintResult(false, 0, false);

    const dx = position.x - rodTipPosition.x;
    const dy = position.y - rodTipPosition.y;
    const distancePx = Math.hypot(dx, dy);
    const tolerancePx = this.#constraintTolerancePx();
    if (distancePx <= maxDistancePx + tolerancePx || distancePx <= 0) {
      return this.#writeConstraintResult(false, 0, false);
    }

    const nx = dx / distancePx;
    const ny = dy / distancePx;
    position.x = rodTipPosition.x + nx * maxDistancePx;
    position.y = rodTipPosition.y + ny * maxDistancePx;

    const outwardVelocity = velocity.x * nx + velocity.y * ny;
    if (outwardVelocity > 0) {
      velocity.x -= nx * outwardVelocity;
      velocity.y -= ny * outwardVelocity;
    }

    this.updateDistance(position, rodTipPosition);
    return this.#writeConstraintResult(
      true,
      distancePx - maxDistancePx,
      this.#remainingMeters <= 0.001,
    );
  }

  getEffectiveLineMaxLoadKg() {
    const durabilityLoss =
      (100 - Math.max(0, Math.min(100, this.#lineDurability))) *
      this.#durabilityLossPerPercent;
    return this.#lineMaxLoadKg * Math.max(0.1, 1 - durabilityLoss);
  }

  calculateBreakLossMeters({ rng = null } = {}) {
    // TK-364.1: God mode's reserve or a pole's virtual line is not on the tackle; only its own line can be lost.
    const released = Math.min(this.#ownLineMeters, Math.max(0, Number(this.#releasedMeters) || 0));
    if (released <= 0) return 0;

    const preserved = this.#randomRange(rng, 0, released);
    return Math.max(0, released - preserved);
  }

  #randomRange(rng, min, max) {
    if (rng && typeof rng.range === "function") {
      const value = Number(rng.range(min, max));
      if (Number.isFinite(value)) return Math.max(min, Math.min(max, value));
    }

    const roll = rng && typeof rng.next === "function" ? rng.next() : Math.random();
    return min + Math.max(0, Math.min(1, Number(roll) || 0)) * (max - min);
  }

  getState(out = null) {
    const freeReleasedLineMeters = Math.max(
      0,
      this.#releasedMeters - this.#distanceMeters,
    );
    const target = out || this.#state;
    target.hasReel = this.#hasReel;
    target.baseReachMeters = this.#baseReachMeters;
    target.reelLineMeters = this.#reelLineMeters;
    target.totalLineMeters = this.#totalLengthMeters;
    target.totalLengthMeters = this.#totalLengthMeters;
    target.releasedMeters = this.#releasedMeters;
    target.remainingMeters = this.#remainingMeters;
    target.canReleaseLine = this.#remainingMeters > 0.001;
    target.spoolEmpty = this.#remainingMeters <= 0.001;
    target.maxRemainingMeters = this.#maxRemainingMeters;
    target.distanceMeters = this.#distanceMeters;
    target.freeReleasedLineMeters = freeReleasedLineMeters;
    target.recoverableLineMeters = freeReleasedLineMeters;
    target.actualSlackMeters = 0;
    target.isFullyExtended = this.#isFullyExtended;
    target.lineExtensionRatio = this.#lineExtensionRatio;
    target.effectiveLineMaxLoadKg = this.getEffectiveLineMaxLoadKg();
    target.lastReleasedMeters = this.#lastReleasedMeters;
    target.lastRecoveredMeters = this.#lastRecoveredMeters;
    target.virtualLineMeters = Math.max(0, this.#poleVirtualMeters - this.#poleNormalMeters);
    target.lastVirtualRecoveredMeters = this.#lastVirtualRecoveredMeters;
    target.lastReleaseResult = this.#lastReleaseResult;
    target.lastConstraintResult = this.#lastConstraintResult;
    return target;
  }

  #refreshState() {
    if (!this.#hasReel) {
      this.#spoolState.setReleasedLineMeters(this.#totalLengthMeters);
    }
    this.#releasedMeters = Math.max(this.#spoolState.releasedLineMeters, this.#poleVirtualMeters);

    this.#remainingMeters = this.#spoolState.remainingLineMeters;
    this.#lineExtensionRatio =
      this.#releasedMeters > 0
        ? clampUnit(this.#distanceMeters / this.#releasedMeters)
        : 1;

    const isAtReleasedLimit =
      this.#distanceMeters >= this.#releasedMeters * 0.995;
    this.#isFullyExtended = this.#remainingMeters <= 0.001 && isAtReleasedLimit;
  }

  #constraintTolerancePx() {
    const explicit = Number(this.#config.line?.constraintTolerancePx);
    if (Number.isFinite(explicit) && explicit >= 0) return explicit;
    return 0.5;
  }

  #writeReleaseResult(
    releasedMeters,
    demandedMeters,
    satisfiedMeters,
    unsatisfiedMeters,
    didSlip,
    hasReserveAfterRelease,
    hardLimitReached,
    lineLengthLocked,
    blockedByDrag,
    blockedByHardLimit,
    releaseBlockedReason,
  ) {
    const target = this.#lastReleaseResult;
    target.releasedMeters = releasedMeters;
    target.demandedMeters = demandedMeters;
    target.satisfiedMeters = satisfiedMeters;
    target.unsatisfiedMeters = unsatisfiedMeters;
    target.didSlip = didSlip;
    target.hasReserveAfterRelease = hasReserveAfterRelease;
    target.hardLimitReached = hardLimitReached;
    target.lineLengthLocked = lineLengthLocked;
    target.blockedByDrag = blockedByDrag;
    target.blockedByHardLimit = blockedByHardLimit;
    target.releaseBlockedReason = releaseBlockedReason;
    return target;
  }

  #writeConstraintResult(constrained, correctionPx, hardLimit) {
    const target = this.#lastConstraintResult;
    target.constrained = constrained;
    target.correctionPx = correctionPx;
    target.hardLimit = hardLimit;
    return target;
  }
}
