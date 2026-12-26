import { clampNumber } from "../../../engine/math/number_normalization.js";

export class TackleStressAccumulator {
  #stressValue = 0;
  #rollTimerMs = 0;
  #lastRollValue = null;
  #lastRollPassed = false;
  #lastGuaranteedFailure = false;
  #lastFailureSource = null;
  #lastStressGainPerSecond = 0;
  #lastFailureChance = 0;
  #lastOverloadKg = 0;
  // Spec 192: producer-owned result record, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #resultRecord = {
    failureTriggered: false,
    guaranteed: false,
    stressValue: 0,
    stressCapacity: 1,
    stressRatio: 0,
    overloadKg: 0,
    stressWasOverloaded: false,
    stressGainPerSecond: 0,
    stressRecoveryPerSecond: 0.35,
    failureRollTimerMs: 0,
    failureRollIntervalMs: 500,
    failureChance: 0,
    failureRollChance: 0,
    lastRollValue: null,
    lastRollPassed: false,
    guaranteedFailure: false,
    failureSource: null,
  };

  update({
    effectiveTensionKg = 0,
    mainTackleLimitKg = 1,
    dtSec = 0,
    config = null,
    rng = null,
  } = {}) {
    const cfg = config || this.#emptyObject;
    const stressConfig = cfg.stress || this.#emptyObject;
    const rollConfig = cfg.failureRoll || this.#emptyObject;
    const capacity = this.#positive(stressConfig.capacity, 1);
    const baseGainPerSecond = this.#nonNegative(
      stressConfig.baseGainPerSecond,
      0.45,
    );
    const recoveryPerSecond = this.#nonNegative(
      stressConfig.recoveryPerSecond,
      0.35,
    );
    const minStressToRoll = this.#nonNegative(
      stressConfig.minStressToRoll,
      0.01,
    );
    const intervalMs = this.#positive(rollConfig.intervalMs, 500);
    const chanceScale = this.#nonNegative(rollConfig.chanceScale, 1);
    const limit = this.#positive(mainTackleLimitKg, 1);
    const dt = this.#nonNegative(dtSec, 0);
    const effectiveTension = this.#nonNegative(effectiveTensionKg, 0);
    const overloadKg = Math.max(0, effectiveTension - limit);
    const stressGainPerSecond = baseGainPerSecond * (overloadKg / limit);

    this.#lastGuaranteedFailure = false;
    this.#lastFailureSource = null;
    this.#lastStressGainPerSecond = stressGainPerSecond;
    this.#lastOverloadKg = overloadKg;

    if (overloadKg > 0) {
      this.#stressValue += stressGainPerSecond * dt;
    } else {
      this.#stressValue -= recoveryPerSecond * dt;
    }
    this.#stressValue = clampNumber(this.#stressValue, 0, capacity);

    const stressRatio = clampNumber(this.#stressValue / capacity, 0, 1);
    const failureChance = clampNumber(stressRatio * chanceScale, 0, 1);
    this.#lastFailureChance = failureChance;

    // TK-413: the tackle fails only while it is overloaded; a stress that is fading after the load fell below the
    // limit rolls no failure (nothing pulls the line then).
    if (overloadKg <= 0) {
      this.#rollTimerMs = 0;
      this.#lastRollPassed = false;
      return this.#writeResult(capacity, stressRatio, recoveryPerSecond, intervalMs, false, false);
    }

    if (stressRatio >= 1) {
      this.#lastGuaranteedFailure = true;
      this.#lastFailureSource = "guaranteed";
      this.#lastRollPassed = true;
      return this.#writeResult(capacity, stressRatio, recoveryPerSecond, intervalMs, true, true);
    }

    if (stressRatio <= minStressToRoll) {
      this.#rollTimerMs = 0;
      this.#lastRollPassed = false;
      return this.#writeResult(capacity, stressRatio, recoveryPerSecond, intervalMs, false, false);
    }

    this.#rollTimerMs += dt * 1000;
    if (this.#rollTimerMs >= intervalMs) {
      this.#rollTimerMs = 0;
      const rollValue = this.#roll(rng);
      this.#lastRollValue = rollValue;
      this.#lastRollPassed = rollValue < failureChance;
      this.#lastFailureSource = this.#lastRollPassed ? "roll" : null;
      return this.#writeResult(
        capacity,
        stressRatio,
        recoveryPerSecond,
        intervalMs,
        this.#lastRollPassed,
        false,
      );
    }

    this.#lastRollPassed = false;
    return this.#writeResult(capacity, stressRatio, recoveryPerSecond, intervalMs, false, false);
  }

  reset() {
    this.#stressValue = 0;
    this.#rollTimerMs = 0;
    this.#lastRollValue = null;
    this.#lastRollPassed = false;
    this.#lastGuaranteedFailure = false;
    this.#lastFailureSource = null;
    this.#lastStressGainPerSecond = 0;
    this.#lastFailureChance = 0;
    this.#lastOverloadKg = 0;
  }

  getStressRatio(capacity = 1) {
    return clampNumber(this.#stressValue / this.#positive(capacity, 1), 0, 1);
  }

  calculateFailureChance({ stressRatio = null, chanceScale = 1 } = {}) {
    const ratio = stressRatio === null ? this.getStressRatio() : Number(stressRatio);
    return clampNumber((Number(ratio) || 0) * this.#nonNegative(chanceScale, 1), 0, 1);
  }

  getDiagnostics({
    capacity = 1,
    recoveryPerSecond = 0.35,
    intervalMs = 500,
  } = {}) {
    return {
      stressValue: this.#stressValue,
      stressCapacity: capacity,
      stressRatio: this.getStressRatio(capacity),
      overloadKg: this.#lastOverloadKg,
      stressWasOverloaded: this.#lastOverloadKg > 0,
      stressGainPerSecond: this.#lastStressGainPerSecond,
      stressRecoveryPerSecond: recoveryPerSecond,
      failureRollTimerMs: this.#rollTimerMs,
      failureRollIntervalMs: intervalMs,
      failureChance: this.#lastFailureChance,
      failureRollChance: this.#lastFailureChance,
      lastRollValue: this.#lastRollValue,
      lastRollPassed: this.#lastRollPassed,
      guaranteedFailure: this.#lastGuaranteedFailure,
      failureSource: this.#lastFailureSource,
    };
  }

  #writeResult(capacity, stressRatio, recoveryPerSecond, intervalMs, failureTriggered, guaranteed) {
    const out = this.#resultRecord;
    out.failureTriggered = failureTriggered;
    out.guaranteed = guaranteed;
    out.stressValue = this.#stressValue;
    out.stressCapacity = capacity;
    out.stressRatio = stressRatio;
    out.overloadKg = this.#lastOverloadKg;
    out.stressWasOverloaded = this.#lastOverloadKg > 0;
    out.stressGainPerSecond = this.#lastStressGainPerSecond;
    out.stressRecoveryPerSecond = recoveryPerSecond;
    out.failureRollTimerMs = this.#rollTimerMs;
    out.failureRollIntervalMs = intervalMs;
    out.failureChance = this.#lastFailureChance;
    out.failureRollChance = this.#lastFailureChance;
    out.lastRollValue = this.#lastRollValue;
    out.lastRollPassed = this.#lastRollPassed;
    out.guaranteedFailure = this.#lastGuaranteedFailure;
    out.failureSource = this.#lastFailureSource;
    return out;
  }

  #roll(rng) {
    const value = typeof rng === "function"
      ? rng()
      : typeof rng?.next === "function"
        ? rng.next()
        : Math.random();
    return clampNumber(Number(value) || 0, 0, 1);
  }

  #positive(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }

  #nonNegative(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  }
}
