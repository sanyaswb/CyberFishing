import { clampUnitFinite } from "../../../engine/math/number_normalization.js";

export class FightInputActionComposer {
  static #DEFAULT_PULL_KEYS = Object.freeze(["Space"]);
  static #DEFAULT_LEFT_KEYS = Object.freeze(["KeyA", "ArrowLeft"]);
  static #DEFAULT_RIGHT_KEYS = Object.freeze(["KeyD", "ArrowRight"]);

  // Spec 192: producer-owned action state, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #hold = { active: false, ratio: 0, source: "none" };
  #lateralControl = { active: false, directionX: 0, inputRatio: 0, source: "none" };
  #raw = {
    pointerDown: false,
    spaceDown: false,
    leftDown: false,
    rightDown: false,
    legacyPulling: false,
    legacyRodControlActive: false,
  };
  #state = {
    hold: null,
    lateralControl: null,
    raw: null,
  };
  #pointerCtrl = { active: false, directionX: 0, inputRatio: 0, source: "pointer", priority: 0 };
  #keyboardCtrl = { active: false, directionX: 0, inputRatio: 0, source: "keyboard", priority: 0 };
  #legacyCtrl = { active: false, directionX: 0, inputRatio: 0, source: "legacy", priority: 0 };

  constructor() {
    this.#state.hold = this.#hold;
    this.#state.lateralControl = this.#lateralControl;
    this.#state.raw = this.#raw;
  }

  compose(input = null, config = null) {
    if (input?.fightActions?.hold && input?.fightActions?.lateralControl) {
      return input.fightActions;
    }

    const cfg = config || this.#emptyObject;
    const keysConfig = cfg.keys || this.#emptyObject;
    const pointerDown = input?.pointerDown === true;
    const legacyPulling = input?.isPulling === true || input?.pullHeld === true;
    const spaceDown = this.#isAnyKeyHeld(
      input,
      keysConfig.pull || FightInputActionComposer.#DEFAULT_PULL_KEYS,
    );
    const pointerControl = this.#resolvePointerControl(
      input,
      cfg.rodControlInput || this.#emptyObject,
    );
    const pointerHoldActive = input?.pointerHoldActive === true;
    const holdActive = pointerHoldActive || legacyPulling || spaceDown;
    const holdSource = spaceDown
      ? "keyboard"
      : pointerHoldActive
        ? "pointer"
        : legacyPulling
          ? "legacy"
          : "none";

    const keyboardControl = this.#resolveKeyboardControl(input, keysConfig);
    const legacyControl = this.#resolveLegacyControl(input);

    // Priority order: keyboard (3) > legacy (2) > pointer (1).
    let best = null;
    if (keyboardControl.active) best = keyboardControl;
    else if (legacyControl.active) best = legacyControl;
    else if (pointerControl.active) best = pointerControl;

    const hold = this.#hold;
    hold.active = holdActive;
    hold.ratio = holdActive ? 1 : 0;
    hold.source = holdSource;

    const lat = this.#lateralControl;
    if (best) {
      lat.active = true;
      lat.directionX = best.directionX;
      lat.inputRatio = best.inputRatio;
      lat.source = best.source;
    } else {
      lat.active = false;
      lat.directionX = 0;
      lat.inputRatio = 0;
      lat.source = "none";
    }

    const raw = this.#raw;
    raw.pointerDown = pointerDown;
    raw.spaceDown = spaceDown;
    raw.leftDown = keyboardControl.directionX < 0;
    raw.rightDown = keyboardControl.directionX > 0;
    raw.legacyPulling = legacyPulling;
    raw.legacyRodControlActive = input?.rodControlActive === true;

    return this.#state;
  }

  #resolveLegacyControl(input) {
    const out = this.#legacyCtrl;
    if (input?.rodControlActive !== true) {
      out.active = false;
      out.directionX = 0;
      out.inputRatio = 0;
      out.priority = 0;
      return out;
    }
    const directionX = Math.sign(Number(input.rodControlDirectionX) || 0);
    const inputRatio = clampUnitFinite(input.rodControlInputRatio);
    if (directionX === 0 || inputRatio <= 0) {
      out.active = false;
      out.directionX = 0;
      out.inputRatio = 0;
      out.priority = 0;
      return out;
    }
    out.active = true;
    out.directionX = directionX;
    out.inputRatio = inputRatio;
    out.priority = 2;
    return out;
  }

  #resolveKeyboardControl(input, keysConfig) {
    const out = this.#keyboardCtrl;
    let directionX = 0;
    if (this.#isAnyKeyHeld(input, keysConfig.left || FightInputActionComposer.#DEFAULT_LEFT_KEYS)) directionX -= 1;
    if (this.#isAnyKeyHeld(input, keysConfig.right || FightInputActionComposer.#DEFAULT_RIGHT_KEYS)) directionX += 1;
    directionX = Math.sign(directionX);
    if (directionX === 0) {
      out.active = false;
      out.directionX = 0;
      out.inputRatio = 0;
      out.priority = 0;
      return out;
    }
    const fallbackRatio = clampUnitFinite(
      Number(input?.keyboardRodControlRatio ?? input?.rodControlInputRatio ?? 1),
    ) || 1;
    out.active = true;
    out.directionX = directionX;
    out.inputRatio = fallbackRatio;
    out.priority = 3;
    return out;
  }

  #resolvePointerControl(input, config) {
    const out = this.#pointerCtrl;
    if (input?.pointerDown !== true) {
      out.active = false;
      out.directionX = 0;
      out.inputRatio = 0;
      out.priority = 0;
      return out;
    }
    const deltaX = Number(input?.pointerDelta?.x) || 0;
    const deltaY = Number(input?.pointerDelta?.y) || 0;
    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);
    const minLock = Math.max(1, Number(config.minLockDistancePx) || 10);
    const dominance = Math.max(1, Number(config.horizontalDominanceRatio) || 1.25);

    if (absX < minLock || absX < absY * dominance) {
      out.active = false;
      out.directionX = 0;
      out.inputRatio = 0;
      out.priority = 0;
      return out;
    }
    const directionX = Math.sign(deltaX);
    const fullPowerDistance = Math.max(1, Number(config.fallbackFullPowerPx) || 90);
    const deadZone = Math.max(0, Number(config.directionDeadZonePx) || 12);
    const inputRatio = absX < deadZone
      ? 0
      : clampUnitFinite(absX / fullPowerDistance);

    if (directionX === 0 || inputRatio <= 0) {
      out.active = false;
      out.directionX = 0;
      out.inputRatio = 0;
      out.priority = 0;
      return out;
    }
    out.active = true;
    out.directionX = directionX;
    out.inputRatio = inputRatio;
    out.priority = 1;
    return out;
  }

  #isAnyKeyHeld(input, keyList) {
    if (!Array.isArray(keyList)) return false;
    const keys = input?.keys || this.#emptyObject;
    for (let i = 0; i < keyList.length; i++) {
      const key = keyList[i];
      if (keys[key] === true || input?.[key] === true) return true;
    }
    return false;
  }
}
