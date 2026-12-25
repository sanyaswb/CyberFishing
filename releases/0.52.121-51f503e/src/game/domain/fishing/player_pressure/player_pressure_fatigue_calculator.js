import { clampUnitFinite, nonNegativeOr } from "../../../../engine/math/number_normalization.js";

export class PlayerPressureFatigueCalculator {
  // Spec 192: producer-owned result record, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #frame = {
    enabled: false,
    efficiency: 1,
    stateName: "idle",
    sourceMode: "reel_hold_session",
    sourceActive: false,
    sourceReason: "reel_hold_session_inactive",
    pressureHoldMs: 0,
    holdElapsedMs: 0,
    recoveryIdleMs: 0,
    recoveryState: "full",
    pressureActive: false,
    pressureKg: 0,
    pressureThresholdKg: 0.01,
    fatigueRatio: 0,
    fatigueProgress: 0,
    graceElapsedMs: 0,
    graceDurationMs: 3000,
    graceRemainingMs: 3000,
    fatigueElapsedMs: 0,
    fatigueDurationMs: 6000,
    fatigueRemainingMs: 6000,
    recoveryDelayElapsedMs: 0,
    recoveryDelayMs: 400,
    recoveryDelayRemainingMs: 400,
    recoveryProgress: 0,
    recoveryRemainingMs: 0,
    controlBreakEnabled: false,
    isControlExhausted: false,
    controlBreakFatigueProgressThreshold: 0.9,
    controlBreakFatigueRatioThreshold: 0.9,
    controlBreakMinContinuousPressureMs: 8000,
    minEfficiency: 0.45,
    curvePower: 1.2,
    delayAfterPressureMs: 400,
    recoveryPerSecond: 0.8,
  };

  calculate({
    state = null,
    dtSec = 0,
    pressureKg = 0,
    sourceResult = null,
    sourceActive = null,
    sourceMode = null,
    sourceReason = null,
    config = null,
  } = {}) {
    const cfg = config || this.#emptyObject;
    const enabled = cfg.enabled === true;
    const dt = nonNegativeOr(dtSec);
    const dtMs = dt * 1000;
    const minEfficiency = clampUnitFinite(cfg.minEfficiency ?? 0.45);
    const pressureThresholdKg = nonNegativeOr(cfg.pressureThresholdKg, 0.01);
    const recovery = cfg.recovery || this.#emptyObject;
    const delayAfterPressureMs = nonNegativeOr(recovery.delayAfterPressureMs, 400);
    const recoveryPerSecond = nonNegativeOr(recovery.recoveryPerSecond, 0.8);
    const pressure = nonNegativeOr(pressureKg);
    const resolvedSourceActive =
      typeof sourceActive === "boolean"
        ? sourceActive
        : sourceResult?.active;
    const pressureActive = enabled && resolvedSourceActive === true;

    const configuredMode = cfg.source?.mode || "reel_hold_session";
    const resolvedSourceMode = sourceMode || sourceResult?.sourceMode || configuredMode;
    const resolvedSourceReason =
      sourceReason ||
      sourceResult?.reason ||
      (pressureActive ? "source_active" : "missing_source");

    const controlBreak = cfg.controlBreak || this.#emptyObject;
    const cbEnabled = controlBreak.enabled === true;
    const cbThreshold = clampUnitFinite(
      controlBreak.fatigueProgressThreshold ??
        controlBreak.fatigueRatioThreshold ??
        0.9,
    );
    const cbMinContinuousPressureMs = nonNegativeOr(
      controlBreak.minContinuousPressureMs,
      8000,
    );
    const graceDurationMs = nonNegativeOr(cfg.graceDurationMs, 3000);
    const fatigueDurationMs = Math.max(1, nonNegativeOr(cfg.fatigueDurationMs, 6000));
    const curvePower = Math.max(0.000001, nonNegativeOr(cfg.curvePower, 1.2));

    const out = this.#frame;
    out.sourceMode = resolvedSourceMode;
    out.sourceReason = resolvedSourceReason;
    out.pressureThresholdKg = pressureThresholdKg;
    out.minEfficiency = minEfficiency;
    out.curvePower = curvePower;
    out.delayAfterPressureMs = delayAfterPressureMs;
    out.recoveryDelayMs = delayAfterPressureMs;
    out.recoveryPerSecond = recoveryPerSecond;
    out.controlBreakEnabled = cbEnabled;
    out.controlBreakFatigueProgressThreshold = cbThreshold;
    out.controlBreakFatigueRatioThreshold = cbThreshold;
    out.controlBreakMinContinuousPressureMs = cbMinContinuousPressureMs;

    if (!enabled) {
      out.enabled = false;
      out.efficiency = 1;
      out.stateName = "idle";
      out.sourceActive = false;
      out.pressureHoldMs = 0;
      out.holdElapsedMs = 0;
      out.recoveryIdleMs = 0;
      out.recoveryState = "full";
      out.pressureActive = false;
      out.pressureKg = 0;
      out.fatigueRatio = 0;
      out.fatigueProgress = 0;
      out.graceElapsedMs = 0;
      out.graceDurationMs = 3000;
      out.graceRemainingMs = 3000;
      out.fatigueElapsedMs = 0;
      out.fatigueDurationMs = 6000;
      out.fatigueRemainingMs = 6000;
      out.recoveryDelayElapsedMs = 0;
      out.recoveryDelayRemainingMs = delayAfterPressureMs;
      out.recoveryProgress = 0;
      out.recoveryRemainingMs = 0;
      out.isControlExhausted = false;
      out.curvePower = 1.2;
      return out;
    }

    if (pressureActive) {
      const previousHoldMs = nonNegativeOr(state?.pressureHoldMs);
      const pressureHoldMs = previousHoldMs + Math.max(0, dtMs);
      const graceElapsedMs = Math.min(pressureHoldMs, graceDurationMs);
      const graceRemainingMs = Math.max(0, graceDurationMs - graceElapsedMs);
      const fatigueElapsedMs = Math.max(0, pressureHoldMs - graceDurationMs);
      const fatigueRemainingMs = Math.max(0, fatigueDurationMs - fatigueElapsedMs);
      const fatigueProgress = clampUnitFinite(
        (pressureHoldMs - graceDurationMs) / fatigueDurationMs,
      );
      const curvedProgress = Math.pow(fatigueProgress, curvePower);
      const efficiency = clampUnitFinite(1 + (minEfficiency - 1) * clampUnitFinite(curvedProgress));
      const isControlExhausted =
        cbEnabled &&
        pressureHoldMs >= cbMinContinuousPressureMs &&
        fatigueProgress >= cbThreshold;

      out.enabled = true;
      out.efficiency = efficiency;
      out.stateName = pressureHoldMs < graceDurationMs ? "grace" : "fatiguing";
      out.sourceActive = true;
      out.pressureHoldMs = pressureHoldMs;
      out.holdElapsedMs = pressureHoldMs;
      out.recoveryIdleMs = 0;
      out.recoveryState = pressureHoldMs < graceDurationMs ? "grace" : "pressuring";
      out.pressureActive = true;
      out.pressureKg = pressure;
      out.fatigueRatio = clampUnitFinite(1 - efficiency);
      out.fatigueProgress = fatigueProgress;
      out.graceElapsedMs = graceElapsedMs;
      out.graceDurationMs = graceDurationMs;
      out.graceRemainingMs = graceRemainingMs;
      out.fatigueElapsedMs = fatigueElapsedMs;
      out.fatigueDurationMs = fatigueDurationMs;
      out.fatigueRemainingMs = fatigueRemainingMs;
      out.recoveryDelayElapsedMs = 0;
      out.recoveryDelayRemainingMs = 0;
      out.recoveryProgress = 0;
      out.recoveryRemainingMs = 0;
      out.isControlExhausted = isControlExhausted;
      return out;
    }

    const previousEfficiency = clampUnitFinite(state?.efficiency ?? 1);
    const previousIdleMs = nonNegativeOr(state?.recoveryIdleMs);
    const recoveryIdleMs = previousIdleMs + Math.max(0, dtMs);
    const waiting = previousEfficiency < 1 && recoveryIdleMs < delayAfterPressureMs;
    const recoveredEfficiency = waiting
      ? previousEfficiency
      : Math.min(1, previousEfficiency + recoveryPerSecond * dt);
    const fatigueProgress = this.#fatigueProgressFromEfficiency(
      recoveredEfficiency,
      minEfficiency,
      curvePower,
    );
    const recoveryDelayElapsedMs = Math.min(recoveryIdleMs, delayAfterPressureMs);
    const recoveryDelayRemainingMs = Math.max(0, delayAfterPressureMs - recoveryDelayElapsedMs);
    const recoveryRemainingMs =
      recoveredEfficiency >= 0.999999 || recoveryPerSecond <= 0
        ? 0
        : Math.ceil(((1 - recoveredEfficiency) / recoveryPerSecond) * 1000);
    const recoveryProgress = clampUnitFinite(1 - fatigueProgress);
    const pressureHoldMs = recoveredEfficiency >= 0.999999
      ? 0
      : graceDurationMs + fatigueProgress * fatigueDurationMs;
    const recoveryState = recoveredEfficiency >= 0.999999
      ? "full"
      : waiting
        ? "waiting"
        : "active";
    const graceElapsedMs = Math.min(pressureHoldMs, graceDurationMs);
    const fatigueElapsedMs = Math.max(0, pressureHoldMs - graceDurationMs);

    out.enabled = true;
    out.efficiency = clampUnitFinite(recoveredEfficiency);
    out.stateName = recoveredEfficiency >= 0.999999 ? "idle" : "recovering";
    out.sourceActive = false;
    out.pressureHoldMs = pressureHoldMs;
    out.holdElapsedMs = pressureHoldMs;
    out.recoveryIdleMs = recoveryIdleMs;
    out.recoveryState = recoveryState;
    out.pressureActive = false;
    out.pressureKg = pressure;
    out.fatigueRatio = clampUnitFinite(1 - recoveredEfficiency);
    out.fatigueProgress = fatigueProgress;
    out.graceElapsedMs = graceElapsedMs;
    out.graceDurationMs = graceDurationMs;
    out.graceRemainingMs = Math.max(0, graceDurationMs - graceElapsedMs);
    out.fatigueElapsedMs = fatigueElapsedMs;
    out.fatigueDurationMs = fatigueDurationMs;
    out.fatigueRemainingMs = Math.max(0, fatigueDurationMs - fatigueElapsedMs);
    out.recoveryDelayElapsedMs = recoveryDelayElapsedMs;
    out.recoveryDelayRemainingMs = recoveryDelayRemainingMs;
    out.recoveryProgress = recoveryProgress;
    out.recoveryRemainingMs = recoveryRemainingMs;
    out.isControlExhausted = false;
    return out;
  }

  #fatigueProgressFromEfficiency(efficiency, minEfficiency, curvePower) {
    if (efficiency >= 0.999999 || minEfficiency >= 0.999999) return 0;
    const fatigueRatio = clampUnitFinite((1 - efficiency) / (1 - minEfficiency));
    return Math.pow(fatigueRatio, 1 / Math.max(0.000001, curvePower));
  }
}
