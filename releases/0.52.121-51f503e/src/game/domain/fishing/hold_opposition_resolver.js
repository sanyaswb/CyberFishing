import { nonNegativeFinite } from "../../../engine/math/number_normalization.js";

export class HoldOppositionResolver {
  #emptyObject = Object.freeze({});
  #result = { direction: "away", ratio: 1, forceKg: 0 };

  resolve({
    activeRodHoldKg = 0,
    fishDirectionState = "away",
    directionConfig,
  } = {}) {
    const config = directionConfig || this.#emptyObject;
    let direction;
    let ratio;
    if (fishDirectionState === "toward_player") {
      direction = "toward_player";
      ratio = this.#ratio(config.towardPlayerHoldOppositionRatio, 0);
    } else if (fishDirectionState === "side") {
      direction = "side";
      ratio = this.#ratio(config.sideHoldOppositionRatio, 0.35);
    } else {
      direction = "away";
      ratio = this.#ratio(config.awayHoldOppositionRatio, 1);
    }
    const out = this.#result;
    out.direction = direction;
    out.ratio = ratio;
    out.forceKg = nonNegativeFinite(activeRodHoldKg) * ratio;
    return out;
  }

  #ratio(value, fallback) {
    const number = Number(value);
    const resolved = Number.isFinite(number) ? number : fallback;
    return Math.max(0, Math.min(1, resolved));
  }
}
