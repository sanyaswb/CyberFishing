import { Vector2 } from "../../../engine/math/vector2.js";
import { clampUnit } from "../../../engine/math/number_normalization.js";

export class PlayerForceSystem {
  #playerVector = new Vector2(0, 0);
  #playerPullDir = new Vector2(0, 0);
  #lineDir = new Vector2(0, 0);
  #physicsConfig;
  // Spec 192: producer-owned result record, rewritten in place each step.
  #emptyObject = Object.freeze({});
  #forceContext = {
    maxTackleLoadKg: 0,
    dragLimitKg: 0,
    effectiveDragLimitKg: 0,
    anglePenalty: 1,
    angleStressRatio: 0,
    angleDeg: 0,
    isPulling: false,
  };
  #result = {
    maxTackleLoadKg: 0,
    dragLimitKg: 0,
    effectiveDragLimitKg: 0,
    anglePenalty: 1,
    angleStressRatio: 0,
    angleDeg: 0,
    isPulling: false,
    forceKg: 0,
    forceContext: null,
    vector: null,
    pullDir: null,
  };

  constructor({ physicsConfig } = {}) {
    for (const method of ["getInputSteeringBlend", "getRodHoldConfig", "getRodAnglePenaltyConfig"]) {
      if (typeof physicsConfig?.[method] !== "function") {
        throw new TypeError(`PlayerForceSystem requires FightPhysicsConfigAdapter.${method}`);
      }
    }
    this.#physicsConfig = physicsConfig;
    this.#result.forceContext = this.#forceContext;
    this.#result.vector = this.#playerVector;
    this.#result.pullDir = this.#playerPullDir;
  }

  calculate({
    fishPosition,
    rodTipPosition,
    input,
    rod,
    reel,
    physics,
    totalFishForceKg,
    playerMaxLoadKg,
    dragRatio,
    physicsConfig = null,
  }) {
    const config = physicsConfig || this.#physicsConfig;
    const basePullDir = this.#playerPullDir
      .set(rodTipPosition.x - fishPosition.x, rodTipPosition.y - fishPosition.y)
      .normalize();

    const inputDir = input?.pullDirection;
    const steerX = Number(inputDir?.x) || 0;
    if (Math.abs(steerX) > 0.001) {
      const inputSteeringBlend = config.getInputSteeringBlend() ?? 0.35;
      basePullDir.x += steerX * inputSteeringBlend;
      basePullDir.normalize();
    }

    const lineDir = this.#lineDir
      .set(fishPosition.x - rodTipPosition.x, fishPosition.y - rodTipPosition.y)
      .normalize();
    // idealDir is (0, -1), so dot = -lineDir.y.
    const dot = Math.max(-1, Math.min(1, -lineDir.y));
    const angleDeg = (Math.acos(dot) * 180) / Math.PI;
    const angleCfg =
      config.getRodHoldConfig()?.anglePenalty ||
      config.getRodAnglePenaltyConfig() ||
      this.#emptyObject;
    const noPenalty = angleCfg.noPenaltyAngleDeg ?? 15;
    const maxPenaltyAngle = angleCfg.maxPenaltyAngleDeg ?? 75;
    const angleStressRatio = clampUnit(
      (angleDeg - noPenalty) / Math.max(1, maxPenaltyAngle - noPenalty),
    );
    const maxPenaltyMult = angleCfg.maxPenaltyMultiplier ?? 0.9;
    const anglePenalty = angleCfg.enabled === false
      ? 1
      : 1.0 + (maxPenaltyMult - 1.0) * angleStressRatio;

    const hasReel = !!reel?.hasReel?.();
    const reelHasDrag = hasReel && reel?.hasDrag?.() !== false;
    const isRecoverOnly = hasReel && !!input?.retrieve && !input?.pointerDown;
    const isPlayerPulling = !!input?.isPulling && !isRecoverOnly;
    const maxPlayerForceKg = this.#calculateMaxPlayerForceKg(
      rod,
      reel,
      hasReel,
      playerMaxLoadKg,
      anglePenalty,
    );

    const clampedDrag = clampUnit(dragRatio);
    const rawDragLimitKg = reelHasDrag
      ? this.#calculateDragLimitKg(reel, clampedDrag)
      : maxPlayerForceKg;
    const effectiveDragLimitKg = reelHasDrag ? rawDragLimitKg : maxPlayerForceKg;
    const dragLimitKg = Number.isFinite(rawDragLimitKg) ? rawDragLimitKg : effectiveDragLimitKg;

    this.#playerVector.set(0, 0);

    const ctx = this.#forceContext;
    ctx.maxTackleLoadKg = maxPlayerForceKg;
    ctx.dragLimitKg = dragLimitKg;
    ctx.effectiveDragLimitKg = effectiveDragLimitKg;
    ctx.anglePenalty = anglePenalty;
    ctx.angleStressRatio = angleStressRatio;
    ctx.angleDeg = angleDeg;
    ctx.isPulling = isPlayerPulling;

    const res = this.#result;
    res.maxTackleLoadKg = maxPlayerForceKg;
    res.dragLimitKg = dragLimitKg;
    res.effectiveDragLimitKg = effectiveDragLimitKg;
    res.anglePenalty = anglePenalty;
    res.angleStressRatio = angleStressRatio;
    res.angleDeg = angleDeg;
    res.isPulling = isPlayerPulling;
    res.forceKg = maxPlayerForceKg;
    return res;
  }

  #calculateMaxPlayerForceKg(rod, reel, hasReel, playerMaxLoadKg, anglePenalty) {
    const direct = Number(playerMaxLoadKg);
    if (Number.isFinite(direct) && direct > 0) {
      return direct * anglePenalty;
    }
    const fallbackRodKg =
      Number(rod?.getEffectiveMaxLoadKg?.()) ||
      Number(rod?.getMaxLoadKg?.()) ||
      0;
    const fallbackReelKg = hasReel
      ? Number(reel?.getEffectiveMaxLoadKg?.()) || Number(reel?.getMaxLoadKg?.()) || 0
      : 0;
    let weakest = Infinity;
    if (Number.isFinite(fallbackRodKg) && fallbackRodKg > 0) weakest = fallbackRodKg;
    if (hasReel && Number.isFinite(fallbackReelKg) && fallbackReelKg > 0 && fallbackReelKg < weakest) {
      weakest = fallbackReelKg;
    }
    const baseForceKg = Math.max(0, Number.isFinite(weakest) ? weakest : fallbackRodKg);
    return baseForceKg * anglePenalty;
  }

  #calculateDragLimitKg(reel, dragRatio) {
    const range = reel?.getDragRangeKg?.() || this.#emptyObject;
    const maxFromRange = Number(range.max);
    const fallbackMax =
      Number(reel?.getEffectiveMaxLoadKg?.()) ||
      Number(reel?.getMaxLoadKg?.()) ||
      0;
    const maxKg = Math.max(0, Number.isFinite(maxFromRange) ? maxFromRange : fallbackMax);
    return maxKg * clampUnit(dragRatio);
  }
}
