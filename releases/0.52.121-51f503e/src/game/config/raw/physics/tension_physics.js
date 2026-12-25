export const TENSION_PHYSICS_CONFIG = {
  // TK-419: how fast the shown tension (HUD bar, rod clips) follows the real one: 90 % in ~2.3 / value seconds
  // (10 → ~0.23 s). The stress and the breaks read the real tension, not this.
  kgSmoothPerSecond: 10,

  tackleStress: {
    enabled: true,

    stress: {
      capacity: 1.0,
      baseGainPerSecond: 0.45,
      recoveryPerSecond: 0.35,
      minStressToRoll: 0.01,
    },

    failureRoll: {
      intervalMs: 500,
      chanceScale: 1.0,
    },

    failureSelection: {
      tieBreakPriority: ["leader", "line", "hook", "rod", "reel"],
    },
  },
};
