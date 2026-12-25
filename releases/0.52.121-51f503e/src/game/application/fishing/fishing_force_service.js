import { GroundPlaneScope } from "../world/ground_plane_scope.js";

export class FishingForceService {
  #groundPlane = new GroundPlaneScope();
  #enterIn = { metric: null, entity: null, bounds: null, checkWater: null };
  #stepIn = {
    dtMs: 0,
    floatEntity: null,
    bounds: null,
    input: null,
    rodMotion: null,
    env: null,
    checkWater: null,
    rodTipPosition: null,
    actualRodTipPosition: null,
    rodControlCastAnchor: null,
    rod: null,
    reel: null,
    fishForceSystem: null,
    lineSystem: null,
    dragSystem: null,
    pullInputMapper: null,
    rodPullSystem: null,
    rodControlSystem: null,
    reelSystem: null,
    tensionSystem: null,
    stressSystem: null,
    fishCondition: null,
  };

  // The fight step runs on the ground plane of the location's water metric (see GroundPlaneScope), so the line,
  // fish motion, rod and landing distances of every stage are ground metres.
  applyForces(dt, context) {
    const groundPlane = this.#groundPlane;
    const bounds = context.bounds;
    const rodTipPosition = context.getBaseRodVirtualPos?.(bounds) || context.getRodVirtualPos(bounds);
    const actualRodTipPosition = context.getRodVirtualPos(bounds);
    const eIn = this.#enterIn;
    eIn.metric = context.waterMetric;
    eIn.entity = context.floatEntity;
    eIn.bounds = bounds;
    eIn.checkWater = context.checkWater;
    const plane = groundPlane.enter(eIn);
    try {
      const sIn = this.#stepIn;
      sIn.dtMs = dt;
      sIn.floatEntity = context.floatEntity;
      sIn.bounds = plane.bounds;
      sIn.input = context.input;
      sIn.rodMotion = context.rodMotion;
      sIn.env = context.env;
      sIn.checkWater = plane.checkWater;
      sIn.rodTipPosition = groundPlane.point(0, rodTipPosition);
      sIn.actualRodTipPosition = groundPlane.point(1, actualRodTipPosition);
      sIn.rodControlCastAnchor = groundPlane.point(2, context.rodControlCastAnchor);
      sIn.rod = context.rod;
      sIn.reel = context.reel;
      sIn.fishForceSystem = context.fishForceSystem;
      sIn.lineSystem = context.lineSystem;
      sIn.dragSystem = context.dragSystem;
      sIn.pullInputMapper = context.pullInputMapper;
      sIn.rodPullSystem = context.rodPullSystem;
      sIn.rodControlSystem = context.rodControlSystem;
      sIn.reelSystem = context.reelSystem;
      sIn.tensionSystem = context.tensionSystem;
      sIn.stressSystem = context.stressSystem;
      sIn.fishCondition = context.fishCondition;
      return context.fightPhysicsSystem.step(sIn);
    } finally {
      groundPlane.exit();
    }
  }
}
