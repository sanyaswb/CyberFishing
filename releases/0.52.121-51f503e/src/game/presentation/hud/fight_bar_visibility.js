// The fight HUD bars (spec 190 D9) and which of them are drawn. Only the drawing: the fight's physics, stress and the
// Spine rod's critical clips (TackleStressBarVisibility) do not read it.
export const FIGHT_BAR_IDS = Object.freeze([
  "stamina",
  "exhaustion",
  "rodControl",
  "rodStroke",
  "tension",
  "tackleStress",
  "landing",
]);

// What a player sees (owner, 2026-11-29: «в prod видно буде тільки дві шкали шкалу tension і шкалу витягування»).
export const PRODUCTION_FIGHT_BARS = Object.freeze(["tension", "landing"]);

export class FightBarVisibility {
  #visible = new Set();

  // visible: the bar ids drawn at the start. Production composes PRODUCTION_FIGHT_BARS; DEV its own set and switches.
  constructor({ visible }) {
    for (const id of visible) this.setVisible(id, true);
  }

  isVisible(id) {
    return this.#visible.has(id);
  }

  setVisible(id, visible) {
    if (!FIGHT_BAR_IDS.includes(id)) throw new TypeError(`FightBarVisibility has no bar ${id}`);
    if (visible) this.#visible.add(id);
    else this.#visible.delete(id);
  }
}
