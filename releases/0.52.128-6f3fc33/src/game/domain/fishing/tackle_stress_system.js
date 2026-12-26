import { TackleFailureSelector } from "./tackle_failure_selector.js";
import { TackleStressAccumulator } from "./tackle_stress_accumulator.js";
import { WeakestTackleLimitResolver } from "./weakest_tackle_limit_resolver.js";
import { finiteOr } from "../../../engine/math/number_normalization.js";
import { durabilityAdjustedMaxLoadKg } from "../items/condition/durability_max_load.js";

export class TackleStressSystem {
  #rod;
  #reel;
  #lineSystem;
  #hook;
  #leader;
  #config;
  #rng;
  #currentTensionKg = 0;
  #targetTensionKg = 0;
  #effectiveTensionKg = 0;
  #tensionStressSource = "raw";
  #tensionRatio = 0;
  #tensionPercent = 0;
  #pulsePhase = 0;
  #isBroken = false;
  #breakReason = null;
  #breakInfo = null;
  #lastBreakProgress = 0;
  #preventedBreakReason = null;
  #diagnostics = {};
  #fightFrame = {};
  #devFlags;
  #accumulator;
  #failureSelector;
  #weakestLimitResolver;
  #stressDiagnostics = {};
  #selectedFailureComponent = null;
  // Spec 192: producer-owned step records and scratch objects, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #defaultTieBreakPriority = Object.freeze(["leader", "line", "hook", "rod", "reel"]);
  #stressConfigScratch = {
    enabled: true,
    stress: { capacity: 1.0, baseGainPerSecond: 0.45, recoveryPerSecond: 0.35, minStressToRoll: 0.01 },
    failureRoll: { intervalMs: 500, chanceScale: 1.0 },
    failureSelection: { tieBreakPriority: null },
  };
  #accumulatorIn = { effectiveTensionKg: 0, mainTackleLimitKg: 1, dtSec: 0, config: null, rng: null };
  #failureSelectorIn = {
    leaderMaxLoadKg: Infinity,
    lineMaxLoadKg: 8,
    hookMaxLoadKg: Infinity,
    rodMaxLoadKg: 8,
    reelMaxLoadKg: Infinity,
    tieBreakPriority: null,
  };
  #frameResultRecord = {
    failed: false,
    component: null,
    result: null,
    stressRatio: 0,
    failureChance: 0,
    failureSource: null,
    guaranteedFailure: false,
  };

  constructor({ rod, reel, lineSystem, hook = null, leader = null, config, rng = null, devFlags, weakestLimitResolver = null }) {
    // DEV flag port: production composes InactiveDevFlags.
    if (typeof devFlags?.isEnabled !== "function") {
      throw new TypeError("TackleStressSystem requires devFlags.isEnabled");
    }
    this.#config = config || {};
    this.#rng = rng || { next: () => Math.random() };
    this.#devFlags = devFlags;
    this.#accumulator = new TackleStressAccumulator();
    this.#failureSelector = new TackleFailureSelector();
    this.#weakestLimitResolver =
      weakestLimitResolver || new WeakestTackleLimitResolver();
    this.updateEquipment({ rod, reel, lineSystem, hook, leader });
  }

  updateEquipment({ rod, reel, lineSystem, hook = null, leader = null }) {
    this.#rod = rod;
    this.#reel = reel;
    this.#lineSystem = lineSystem;
    this.#hook = hook;
    this.#leader = leader;
    this.resetStress();
    this.#refreshRatios();
  }

  updateTensionFrame({
    visibleTensionKg,
    tensionKg,
    totalTensionKg,
    rawTotalTensionKg,
    rawTensionKg,
    fishTensionKg,
    tensionStressSource = "raw",
    dtSec,
    tensionConfig,
  } = {}) {
    if (this.#isBroken) return this.#frameResult();
    const config = tensionConfig || this.#config || {};
    this.#targetTensionKg = finiteOr(
      visibleTensionKg,
      finiteOr(tensionKg, 0),
    );
    const smooth = config?.kgSmoothPerSecond ?? 18;
    const dt = finiteOr(dtSec, 0);
    const alpha = 1 - Math.exp(-Math.max(0, smooth) * Math.max(0, dt));
    this.#currentTensionKg +=
      (this.#targetTensionKg - this.#currentTensionKg) * alpha;
    this.#refreshRatios();

    const stressConfig = this.#resolveTackleStressConfig(config);
    this.#tensionStressSource =
      tensionStressSource === "visible" ? "visible" : "raw";
    this.#effectiveTensionKg = this.#tensionStressSource === "visible"
      ? Math.max(
          this.#targetTensionKg,
          finiteOr(totalTensionKg, this.#targetTensionKg),
        )
      : Math.max(
          finiteOr(totalTensionKg, this.#targetTensionKg),
          finiteOr(rawTotalTensionKg, 0),
          finiteOr(rawTensionKg, 0),
          finiteOr(fishTensionKg, 0),
        );
    this.#selectedFailureComponent = this.#selectFailureComponent();

    if (stressConfig.enabled !== false) {
      const accIn = this.#accumulatorIn;
      accIn.effectiveTensionKg = this.#effectiveTensionKg;
      accIn.mainTackleLimitKg = this.getEffectiveMaxTackleLoadKg();
      accIn.dtSec = dt;
      accIn.config = stressConfig;
      accIn.rng = this.#rng;
      const stressFrame = this.#accumulator.update(accIn);
      this.#stressDiagnostics = stressFrame;
      this.#lastBreakProgress = stressFrame.stressRatio || 0;
      if (stressFrame.failureTriggered) {
        this.#triggerTackleFailure({
          guaranteed: stressFrame.guaranteed,
          stressFrame,
        });
      } else {
        this.#preventedBreakReason = null;
      }
    } else {
      this.#stressDiagnostics = this.#accumulator.getDiagnostics(
        this.#stressDiagnosticsDefaults(stressConfig),
      );
      this.#lastBreakProgress = 0;
    }

    return this.#frameResult();
  }

  // Spec 190 D7: a landing load past the weakest part breaks that part at once, with no stress roll (lifting out of
  // the water is not a fight). The DEV no-break flags still prevent it.
  breakFromOverload(failureSource) {
    if (this.#isBroken) return this.#frameResult();
    this.#triggerTackleFailure({
      guaranteed: true,
      stressFrame: { failureSource, stressRatio: 1, failureChance: 1 },
    });
    return this.#frameResult();
  }

  setDiagnostics(data) {
    this.#diagnostics = data || {};
  }

  setFightFrame(frame) {
    this.#fightFrame = frame || {};
  }

  // The orchestrator's fight frame with the tension and load values that override it in getDiagnostics (same
  // expressions), refreshed on every read. Gameplay, HUD and render read this instead of the DEV diagnostics.
  getFightFrame() {
    const frame = this.#fightFrame;
    frame.tensionKg = this.#currentTensionKg;
    frame.targetTensionKg = this.#targetTensionKg;
    frame.visibleTensionKg = this.#currentTensionKg;
    frame.maxTackleLoadKg = this.getEffectiveMaxTackleLoadKg();
    frame.rodMaxLoadKg = this.getEffectiveRodMaxLoadKg();
    frame.rodStressRatio = this.#stressRatio(this.#effectiveTensionKg, frame.rodMaxLoadKg);
    frame.lineStressRatio = this.#stressRatio(this.#effectiveTensionKg, this.getEffectiveLineSystemMaxLoadKg());
    frame.hookStressRatio = this.#stressRatio(this.#effectiveTensionKg, this.getEffectiveHookMaxLoadKg());
    return frame;
  }

  getDiagnostics() {
    const stressConfig = this.#resolveTackleStressConfig(this.#config);
    const selected = this.#selectedFailureComponent || this.#selectFailureComponent();
    const weakestLimit = this.getWeakestTackleLimitFrame();
    return {
      ...this.#diagnostics,
      tensionKg: this.#currentTensionKg,
      targetTensionKg: this.#targetTensionKg,
      visibleTensionKg: this.#currentTensionKg,
      currentTensionKg: this.#currentTensionKg,
      effectiveTensionKg: this.#effectiveTensionKg,
      tensionStressSource: this.#tensionStressSource,
      weakestTackleLimitComponent: weakestLimit.component,
      weakestTackleLimitKg: weakestLimit.weakestTackleLimitKg,
      maxTackleLoadKg: this.getEffectiveMaxTackleLoadKg(),
      mainTackleLimitKg: this.getEffectiveMaxTackleLoadKg(),
      rodMaxLoadKg: this.getEffectiveRodMaxLoadKg(),
      lineMaxLoadKg: this.getEffectiveLineSystemMaxLoadKg(),
      hookMaxLoadKg: this.getEffectiveHookMaxLoadKg(),
      leaderMaxLoadKg: this.getEffectiveLeaderMaxLoadKg(),
      reelMaxLoadKg: this.getEffectiveReelMaxLoadKg(),
      rodStressRatio: this.#stressRatio(this.#effectiveTensionKg, this.getEffectiveRodMaxLoadKg()),
      lineStressRatio: this.#stressRatio(this.#effectiveTensionKg, this.getEffectiveLineSystemMaxLoadKg()),
      hookStressRatio: this.#stressRatio(this.#effectiveTensionKg, this.getEffectiveHookMaxLoadKg()),
      tensionRatio: this.#tensionRatio,
      tensionPercent: this.#tensionPercent,
      mainTensionRatio: this.#tensionRatio,
      mainTensionPercent: this.#tensionPercent,
      overloadProgress: this.#lastBreakProgress,
      breakPrevented: this.#preventedBreakReason !== null,
      preventedBreakReason: this.#preventedBreakReason,
      breakInfo: this.#breakInfo,
      ...this.#stressDiagnosticsWithDefaults(stressConfig),
      selectedFailureComponent: selected.component,
      selectedFailureResult: selected.result,
      failureTieBreakPriority: selected.tieBreakPriority,
      tieBreakPriority: selected.tieBreakPriority,
    };
  }

  getEffectiveMaxTackleLoadKg() {
    return this.getWeakestTackleLimitFrame().weakestTackleLimitKg;
  }

  // The resolver's own record, valid until the next call (spec 192).
  getWeakestTackleLimitFrame() {
    return this.#weakestLimitResolver.resolve(this.#rod, this.#reel, this.#lineSystem, this.#leader, this.#hook);
  }

  getEffectiveRodMaxLoadKg() {
    return this.#rod?.getEffectiveMaxLoadKg?.() || 8;
  }

  getEffectiveLineSystemMaxLoadKg() {
    return this.#lineSystem?.getEffectiveLineMaxLoadKg?.() || 8;
  }

  getEffectiveLeaderMaxLoadKg() {
    if (!this.#leader) return Infinity;
    return durabilityAdjustedMaxLoadKg(this.#leader, Infinity);
  }

  getEffectiveHookMaxLoadKg() {
    if (!this.#hook) return Infinity;
    return (
      this.#hook.getEffectiveMaxLoadKg?.() ||
      this.#hook.getMaxLoadKg?.() ||
      durabilityAdjustedMaxLoadKg(this.#hook, Infinity)
    );
  }

  getEffectiveReelMaxLoadKg() {
    if (!this.#reel?.hasReel?.()) return Infinity;
    return this.#reel.getEffectiveMaxLoadKg?.() || this.#reel.getMaxLoadKg?.() || Infinity;
  }

  getTension() {
    return this.#tensionPercent;
  }

  getStressRatio() {
    return Math.max(0, Math.min(1, this.#stressDiagnostics?.stressRatio || 0));
  }

  getTensionKg() {
    return this.#currentTensionKg;
  }

  getLineBreakProgress() {
    return this.#lastBreakProgress;
  }

  isBroken() {
    return this.#isBroken;
  }

  getBreakReason() {
    return this.#breakReason;
  }

  getBreakInfo() {
    return this.#breakInfo || { reason: this.#breakReason };
  }

  getBreakTargetReason() {
    return this.#breakReason || this.#selectFailureComponent().reason;
  }

  getPulseIntensity(tensionConfig) {
    this.#pulsePhase +=
      Math.max(
        1,
        (tensionConfig?.pulseSpeedMax ?? 10) -
          this.#tensionPercent / (tensionConfig?.pulseTensionDivisor ?? 10),
      ) * (tensionConfig?.pulseSpeedBaseMultiplier ?? 0.05);
    if (this.#pulsePhase > Math.PI * 2) this.#pulsePhase -= Math.PI * 2;
    return (
      1 -
      (tensionConfig?.pulseMagnitude ?? 0.5) +
      Math.sin(this.#pulsePhase) * (tensionConfig?.pulseMagnitude ?? 0.5)
    );
  }

  reset() {
    this.#currentTensionKg = 0;
    this.#targetTensionKg = 0;
    this.#effectiveTensionKg = 0;
    this.#tensionStressSource = "raw";
    this.#isBroken = false;
    this.#breakReason = null;
    this.#breakInfo = null;
    this.#preventedBreakReason = null;
    this.#selectedFailureComponent = null;
    this.resetStress();
    this.#refreshRatios();
  }

  resetStress() {
    this.#accumulator.reset();
    const stressConfig = this.#resolveTackleStressConfig(this.#config);
    this.#stressDiagnostics = this.#accumulator.getDiagnostics(
      this.#stressDiagnosticsDefaults(stressConfig),
    ) || {};
    this.#lastBreakProgress = 0;
  }

  #refreshRatios() {
    const maxLoad = Math.max(0.001, this.getEffectiveMaxTackleLoadKg());
    this.#tensionRatio = this.#currentTensionKg / maxLoad;
    this.#tensionPercent = Math.max(0, Math.min(100, this.#tensionRatio * 100));
  }

  #triggerTackleFailure({ guaranteed, stressFrame }) {
    const selected = this.#selectFailureComponent();
    if (this.#isBreakPrevented(selected.reason)) {
      this.#preventedBreakReason = selected.reason;
      this.resetStress();
      return;
    }

    this.#isBroken = true;
    this.#breakReason = selected.reason;
    this.#breakInfo = this.#createBreakInfo({
      selected,
      guaranteed,
      stressFrame,
    });
    this.resetStress();
  }

  #frameResult() {
    const out = this.#frameResultRecord;
    out.failed = this.#isBroken;
    out.component = this.#breakInfo?.failureComponent || this.#breakReason || null;
    out.result = this.#breakInfo?.result || null;
    out.stressRatio = this.getStressRatio();
    out.failureChance = this.#stressDiagnostics?.failureChance || 0;
    out.failureSource = this.#breakInfo?.failureSource ||
      this.#stressDiagnostics?.failureSource ||
      null;
    out.guaranteedFailure = !!(
      this.#breakInfo?.guaranteed ||
      this.#stressDiagnostics?.guaranteedFailure
    );
    return out;
  }

  #isBreakPrevented(reason) {
    if (reason === "rod") return this.#devFlags.isEnabled("noRodBreak") === true;
    if (reason === "line" || reason === "leader") {
      return this.#devFlags.isEnabled("noLineBreak") === true;
    }
    return false;
  }

  #selectFailureComponent() {
    const stressConfig = this.#resolveTackleStressConfig(this.#config);
    const fsIn = this.#failureSelectorIn;
    fsIn.leaderMaxLoadKg = this.getEffectiveLeaderMaxLoadKg();
    fsIn.lineMaxLoadKg = this.getEffectiveLineSystemMaxLoadKg();
    fsIn.hookMaxLoadKg = this.getEffectiveHookMaxLoadKg();
    fsIn.rodMaxLoadKg = this.getEffectiveRodMaxLoadKg();
    fsIn.reelMaxLoadKg = this.getEffectiveReelMaxLoadKg();
    fsIn.tieBreakPriority = stressConfig.failureSelection?.tieBreakPriority;
    return this.#failureSelector.select(fsIn);
  }

  #createBreakInfo({ selected, guaranteed, stressFrame }) {
    const info = {
      reason: selected.reason,
      result: selected.result,
      failureComponent: selected.component,
      component: selected.component,
      guaranteed: !!guaranteed,
      failureSource: stressFrame?.failureSource ||
        (guaranteed ? "guaranteed" : "roll"),
      tensionKg: this.#currentTensionKg,
      effectiveTensionKg: this.#effectiveTensionKg,
      mainTackleLimitKg: this.getEffectiveMaxTackleLoadKg(),
      stressRatio: stressFrame?.stressRatio || 0,
      failureChance: stressFrame?.failureChance || 0,
      lastRollValue: stressFrame?.lastRollValue ?? null,
      lastRollPassed: !!stressFrame?.lastRollPassed,
      rodMaxLoadKg: this.getEffectiveRodMaxLoadKg(),
      lineMaxLoadKg: this.getEffectiveLineSystemMaxLoadKg(),
      hookMaxLoadKg: this.getEffectiveHookMaxLoadKg(),
      leaderMaxLoadKg: this.getEffectiveLeaderMaxLoadKg(),
      reelMaxLoadKg: this.getEffectiveReelMaxLoadKg(),
      tieBreakPriority: selected.tieBreakPriority,
      lineLossMeters: 0,
    };

    if (selected.reason === "line") {
      info.lineLossMeters = this.#lineSystem?.calculateBreakLossMeters?.({
        rng: this.#rng,
      }) || 0;
    }

    return info;
  }

  #resolveTackleStressConfig(tensionConfig) {
    const raw = tensionConfig?.tackleStress || this.#emptyObject;
    const rawStress = raw.stress || this.#emptyObject;
    const rawRoll = raw.failureRoll || this.#emptyObject;
    const rawSel = raw.failureSelection || this.#emptyObject;
    const out = this.#stressConfigScratch;
    out.enabled = raw.enabled !== false;
    out.stress.capacity = rawStress.capacity ?? 1.0;
    out.stress.baseGainPerSecond = rawStress.baseGainPerSecond ?? 0.45;
    out.stress.recoveryPerSecond = rawStress.recoveryPerSecond ?? 0.35;
    out.stress.minStressToRoll = rawStress.minStressToRoll ?? 0.01;
    out.failureRoll.intervalMs = rawRoll.intervalMs ?? 500;
    out.failureRoll.chanceScale = rawRoll.chanceScale ?? 1.0;
    out.failureSelection.tieBreakPriority =
      rawSel.tieBreakPriority ?? this.#defaultTieBreakPriority;
    return out;
  }

  #stressDiagnosticsDefaults(stressConfig) {
    return {
      capacity: stressConfig?.stress?.capacity ?? 1,
      recoveryPerSecond: stressConfig?.stress?.recoveryPerSecond ?? 0.35,
      intervalMs: stressConfig?.failureRoll?.intervalMs ?? 500,
    };
  }

  #stressDiagnosticsWithDefaults(stressConfig) {
    const defaults = this.#stressDiagnosticsDefaults(stressConfig);
    return {
      ...this.#accumulator.getDiagnostics(defaults),
      ...this.#stressDiagnostics,
    };
  }

  #stressRatio(tensionKg, limitKg) {
    const limit = Number(limitKg);
    if (!Number.isFinite(limit) || limit <= 0) return 0;
    return Math.max(0, Number(tensionKg) || 0) / limit;
  }
}
