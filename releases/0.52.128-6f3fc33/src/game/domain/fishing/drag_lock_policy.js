import { clampUnit } from "../../../engine/math/number_normalization.js";

const CLOSED_DRAG_RATIO = 0.999;

/**
 * Whether the drag cannot slip (spec 190 D1, TK-415): no drag (a pole, a reel without one), or a fully closed drag
 * at least as strong as the weakest tackle part. A closed drag weaker than the tackle still slips at its limit, so it
 * protects the tackle — the line can break only when the drag cannot save it.
 */
export class DragLockPolicy {
  static isLocked({ dragSupported, dragRatio, dragLimitKg, weakestTackleLimitKg }) {
    if (!dragSupported) return true;
    if (clampUnit(Number(dragRatio) || 0) < CLOSED_DRAG_RATIO) return false;
    const weakestKg = Number(weakestTackleLimitKg);
    if (!(weakestKg > 0)) return true;
    return (Number(dragLimitKg) || 0) >= weakestKg;
  }
}
