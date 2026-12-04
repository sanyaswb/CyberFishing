import { HookEscapeChanceCalculator } from "../../domain/fishing/hook_escape_chance_calculator.js";

const TIME_EPSILON_SEC = 0.000001;

/**
 * Spec 191: the fish coming off the hook during one fight. Every checkIntervalSec of fight time (not while landing) it
 * rolls the chance of HookEscapeChanceCalculator; the idle time (no pull or a slack line) counts here. GOD MODE
 * noHookEscape turns it off completely — no rolls (D5). The rolls use their own random stream (the session seed's
 * hookEscape stream), so they shift neither the bites nor the stress nor the fish's behaviour.
 */
export class HookEscapeProcess {
  #rng;
  #physicsConfig;
  #devFlags;
  #calculator = new HookEscapeChanceCalculator();
  #idleSec = 0;
  #timerSec = 0;
  #diagnostics = { idleSec: 0, lastChance: 0, lastRoll: null, rolls: 0 };

  // rng: SeededRng of the hook escape stream; physicsConfig: FightPhysicsConfigAdapter; devFlags: the DEV flag port.
  constructor({ rng, physicsConfig, devFlags }) {
    if (typeof rng?.next !== "function") throw new TypeError("HookEscapeProcess requires rng.next");
    if (typeof physicsConfig?.getHookEscapeConfig !== "function" ||
      typeof physicsConfig?.getHookEscapeCheckIntervalSec !== "function") {
      throw new TypeError("HookEscapeProcess requires physicsConfig.getHookEscapeConfig and getHookEscapeCheckIntervalSec");
    }
    if (typeof devFlags?.isEnabled !== "function") throw new TypeError("HookEscapeProcess requires devFlags.isEnabled");
    this.#rng = rng;
    this.#physicsConfig = physicsConfig;
    this.#devFlags = devFlags;
  }

  // A new fight: no idle time, the first roll a full interval away.
  reset() {
    this.#idleSec = 0;
    this.#timerSec = 0;
    const diagnostics = this.#diagnostics;
    diagnostics.idleSec = 0;
    diagnostics.lastChance = 0;
    diagnostics.lastRoll = null;
    diagnostics.rolls = 0;
  }

  getDiagnostics() {
    return this.#diagnostics;
  }

  // One fight step (dtMs of FightService.updateFight). control: { pullHeld, slackLine } of the fight; landingActive:
  // spec 190 landing mode. Returns true
  // when the fish came off the hook at this step.
  update({ dtMs, control, landingActive, tensionKg, weakestLimitKg, fishWeightKg, hook }) {
    if (landingActive || this.#devFlags.isEnabled("noHookEscape") === true) {
      this.#idleSec = 0;
      this.#timerSec = 0;
      this.#diagnostics.idleSec = 0;
      return false;
    }
    // Fight time, as the fight physics counts it (a step is at most maxDtMs, so a hidden tab adds no idle time).
    const stepSec = Math.min(Math.max(0, Number(dtMs) || 0), this.#physicsConfig.getMaxDtMs() ?? 50) / 1000;
    const idle = control.pullHeld !== true || control.slackLine === true;
    this.#idleSec = idle ? this.#idleSec + stepSec : 0;
    this.#diagnostics.idleSec = this.#idleSec;
    // TK-420.1: only the interval every step; the config record is built once per roll (no per-frame allocation).
    const intervalSec = Math.max(0.001, this.#physicsConfig.getHookEscapeCheckIntervalSec());
    this.#timerSec += stepSec;
    // TIME_EPSILON_SEC: 20 steps of 0.05 s add up to 0.99999…, still the 1 s roll.
    if (this.#timerSec + TIME_EPSILON_SEC < intervalSec) return false;
    // One roll per step: a long step (a hidden tab) does not roll several times at once.
    this.#timerSec = Math.max(0, Math.min(this.#timerSec - intervalSec, intervalSec));
    const config = this.#physicsConfig.getHookEscapeConfig();
    const chance = this.#calculator.calculate({
      idleSec: this.#idleSec,
      tensionKg,
      weakestLimitKg,
      fishWeightKg,
      hookLimitKg: hook.getEffectiveMaxLoadKg(),
      hookQuality: hook.getQualityGrade(),
      config,
    });
    const diagnostics = this.#diagnostics;
    diagnostics.lastChance = chance;
    if (chance <= 0) {
      diagnostics.lastRoll = null;
      return false;
    }
    const roll = this.#rng.next();
    diagnostics.lastRoll = roll;
    diagnostics.rolls += 1;
    return roll < chance;
  }
}
