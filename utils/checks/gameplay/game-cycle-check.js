const { composeTestConfig } = require("../../testing/runtime/config_test_composition");
const path = require("node:path");
const { OutputBaseline } = require("../../testing/core/output_baseline");
const { AllocationMeter } = require("../../testing/core/allocation_meter");
const vm = require("node:vm");
const {
  NativeEsmTestLoader,
} = require("../../testing/runtime/native_esm_test_loader");

const ROOT = path.resolve(__dirname, "../../..");
const CONFIG_FILES = [
  "src/game/application/input/fight_input_action_composer.js",
  "src/game/domain/items/quality/item_quality_grade_policy.js",
  "src/game/domain/items/quality/hook_quality_modifier.js",
  "src/game/domain/items/hook/hook_power_policy.js",
  "src/game/domain/items/quality/net_quality_modifier.js",
  "src/game/domain/items/quality/environmental_compensation_modifier.js",
  "src/engine/math/vector2.js",
  "src/platform/browser/input/input_controller.js",
  "src/game/config/raw/fish/peaceful_fish.js",
  "src/game/config/raw/fish/predator_fish.js",
  "src/game/config/raw/fish/rare_fish.js",
  "src/game/config/raw/fish/event_fish.js",
  "src/game/config/databases/fish/fish_categories.js",
  "src/game/config/databases/fish_database.js",
  "src/game/presentation/rarity/rarity_visual_config.js",
  "src/game/presentation/visual/degradation_color_config.js",
  "src/game/config/items/item_progression_config.js",
  "src/game/config/raw/items/item_stat_overrides.js",
  "src/game/config/raw/items/item_database.js",
  "src/game/config/raw/physics/environment_physics.js",
  "src/game/config/raw/physics/retrieve_physics.js",
  "src/game/config/raw/physics/fight_physics.js",
  "src/game/config/raw/physics/tackle_physics.js",
  "src/game/config/raw/physics/tension_physics.js",
  "src/game/config/physics/fight_physics_config_adapter.js",
  "src/game/config/physics/physics_config.js",
  "src/game/config/runtime/config_override_store.js",
  "src/game/config/runtime/resolved_config_provider.js",
  "src/platform/browser/config/deep_clone_config.js",
  "src/game/config/runtime/immutable_config.js",
  "src/game/config/runtime/game_config.js",
  "src/bootstrap/production/config_context.js",
];
const GAMEPLAY_FILES = [
  "src/engine/math/normalize_distance.js",
  "src/engine/random/seeded_rng.js",
  "src/game/domain/fishing/float_tackle_line_budget_policy.js",
  "src/game/domain/casting/distance_unit_converter.js",
  "src/game/domain/casting/cast_distance_calculator.js",
  "src/game/domain/fishing/line_spool_state.js",
  "src/game/domain/fishing/landing_policy.js",
  "src/game/domain/fishing/reel_landing_policy.js",
  "src/game/domain/fishing/pole_landing_policy.js",
  "src/game/domain/fishing/resolve_fight_physics_config.js",
  "src/game/domain/fishing/landing_policy_resolver.js",
  "src/game/domain/fishing/simple_fight_force_calculator.js",
  "src/game/domain/fishing/hold_opposition_resolver.js",
  "src/game/domain/fishing/fish_direction_intent_sampler.js",
  "src/game/domain/fishing/fish_fight_direction_resolver.js",
  "src/game/domain/fishing/drag_force_calculator.js",
  "src/game/domain/fishing/drag_lock_policy.js",
  "src/game/domain/fishing/landing_mode_calculator.js",
  "src/game/domain/fishing/line_tension_calculator.js",
  "src/game/domain/fishing/line_constraint_state_resolver.js",
  "src/game/domain/fishing/line_constrained_fish_motion_resolver.js",
  "src/game/domain/fishing/line_radial_movement_splitter.js",
  "src/game/domain/fishing/rod_control_movement_projector.js",
  "src/game/domain/fishing/pole_fight_sector_geometry.js",
  "src/game/domain/fishing/pole_fight_sector_constraint.js",
  "src/game/domain/fishing/pole_fight_sector_angle_constraint.js",
  "src/game/domain/fishing/tackle_failure_selector.js",
  "src/game/domain/fishing/tackle_stress_accumulator.js",
  "src/game/domain/fishing/rod_pull_state.js",
  "src/game/domain/fishing/rod_stroke_state.js",
  "src/game/domain/fishing/reel_hold_load_policy.js",
  "src/game/domain/fishing/rod_stroke_tracker.js",
  "src/game/domain/fishing/rod_stroke_distance_tracker.js",
  "src/game/domain/fishing/player_force_budget_allocator.js",
  "src/game/domain/fishing/player_pressure/player_pressure_gain_resolver.js",
  "src/game/domain/fishing/player_pressure/player_tension_build_rate_resolver.js",
  "src/game/domain/fishing/player_pressure/player_reel_fatigue_session.js",
  "src/game/domain/fishing/player_pressure/player_pressure_fatigue_source_resolver.js",
  "src/game/domain/fishing/player_pressure/player_pressure_fatigue_state.js",
  "src/game/domain/fishing/player_pressure/player_pressure_fatigue_calculator.js",
  "src/game/domain/fishing/stamina/active_endurance_drain_calculator.js",
  "src/game/domain/fishing/stamina/passive_endurance_drain_calculator.js",
  "src/game/domain/fishing/stamina/stamina_lateral_position_resolver.js",
  "src/game/domain/fishing/stamina/stamina_pressure_resolver.js",
  "src/game/domain/fishing/stamina/stamina_drain_calculator.js",
  "src/game/domain/fishing/stamina/stamina_regen_calculator.js",
  "src/game/domain/fishing/stamina/stamina_transition_resolver.js",
  "src/game/domain/fishing/stamina/stamina_phase_machine.js",
  "src/game/domain/fishing/stamina/stamina_balance_frame.js",
  "src/game/domain/fishing/endurance/endurance_movement_debuff_calculator.js",
  "src/game/domain/fishing/reel_auto_recovery_calculator.js",
  "src/game/domain/fishing/reel_hold_recovery_system.js",
  "src/game/domain/fishing/reel_recovery_fish_slowdown_policy.js",
  "src/game/domain/fishing/rod_stroke_capacity_resolver.js",
  "src/game/domain/fishing/rod_pull_calculator.js",
  "src/game/domain/fishing/fish_retrieve_result.js",
  "src/game/domain/fishing/recoverable_line_calculator.js",
  "src/game/domain/fishing/loose_line_calculator.js",
  "src/game/domain/fishing/reel_retrieve_speed_calculator.js",
  "src/game/domain/tackle/equipment.js",
  "src/game/domain/tackle/rod.js",
  "src/game/domain/tackle/reel.js",
  "src/game/domain/tackle/hook.js",
  "src/game/domain/tackle/net.js",
  "src/game/domain/tackle/water_entity.js",
  "src/game/domain/tackle/spinner_entity.js",
  "src/game/domain/tackle/wobbler_entity.js",
  "src/game/domain/tackle/jig_entity.js",
  "src/game/domain/tackle/feeder_entity.js",
  "src/game/domain/tackle/float_entity.js",
  "src/game/domain/tackle/bait_factory.js",
  "src/game/domain/fish/fish_fight_event.js",
  "src/game/domain/fish/fish_physics_profile.js",
  "src/game/domain/fish/fish.js",
  "src/game/domain/fish/fish_behavior.js",
  "src/game/domain/fish/fish_condition.js",
  "src/game/domain/fish/fish_endurance_points_calculator.js",
  "src/game/domain/fish/fish_stamina_points_calculator.js",
  "src/game/domain/rules/equipment_rules.js",
  "src/game/domain/rules/bait_rules.js",
  "src/game/domain/rules/cast_rules.js",
  "src/game/domain/rules/bite_rules.js",
  "src/game/domain/rules/chum_rules.js",
  "src/game/domain/rules/boat_rules.js",
  "src/game/domain/rules/player_cast_rules.js",
  "src/dev/runtime/dev_flags_provider.js",
  "src/platform/browser/runtime/browser_audio_adapter.js",
  "src/platform/browser/runtime/browser_buffered_audio_player.js",
  "src/dev/runtime/browser_debug_adapter.js",
  "src/platform/browser/runtime/browser_event_target_adapter.js",
  "src/platform/browser/runtime/canvas_metrics_provider.js",
  "src/game/config/runtime/config_provider.js",
  "src/game/application/input/pull_input_mapper.js",
  "src/game/application/fishing/drag_control_service.js",
  "src/game/domain/fishing/line_system.js",
  "src/game/domain/fishing/player_force_system.js",
  "src/game/domain/fishing/fish_force_system.js",
  "src/game/domain/fishing/fish_retrieve_system.js",
  "src/game/domain/fishing/player_pull_motion_smoother.js",
  "src/game/application/fishing/reel_service.js",
  "src/game/domain/fishing/rod_pull_system.js",
  "src/game/domain/fishing/rod_control_tension_mode_resolver.js",
  "src/game/domain/fishing/rod_control_angle_resolver.js",
  "src/game/domain/fishing/rod_lateral_control_system.js",
  "src/game/application/fishing/tension_service.js",
  "src/game/domain/fishing/weakest_tackle_limit_resolver.js",
  "src/game/domain/fishing/tackle_stress_system.js",
  "src/game/application/fishing/fight_physics_pipeline.js",
  "src/game/application/fishing/fight_physics_pipeline_frame.js",
  "src/game/application/fishing/fight_physics_orchestrator.js",
  "src/dev/fishing/fight_diagnostics_snapshot_builder.js",
  "src/game/domain/fishing/stamina_system.js",
  "src/game/application/fishing/fishing_controller.js",
  "src/game/application/world/ground_plane_scope.js",
  "src/game/application/fishing/cast_service.js",
  "src/game/application/fishing/fight_session_factory.js",
  "src/game/application/fishing/fishing_force_service.js",
  "src/game/application/fishing/catch_resolution_service.js",
  "src/game/application/fishing/fight_service.js",
  "src/game/domain/inventory/inventory_item_location.js",
  "src/game/domain/inventory/flat_inventory_item_repository.js",
  "src/game/domain/locations/grid_cell.js",
  "src/game/domain/locations/dynamic_zone.js",
  "src/game/domain/locations/location_map.js",
  "src/game/application/viewport/viewport_projector.js",
  "src/game/domain/locations/world_perspective.js",
  "src/game/application/world/current_location.js",
  "src/game/domain/weather/weather_model.js",
  "src/game/domain/weather/emission_model.js",
  "src/game/application/world/environment_system.js",
  "src/game/domain/locations/illustrated_depth_profile.js",
  "src/game/domain/locations/water_metric.js",
  "src/game/domain/locations/location_water_metric_resolver.js",
  "src/game/domain/locations/location_water_metric_source.js",
  "src/game/application/world/game_world.js",
  "src/game/application/fishing/mutable_fight_frame_context.js",
  "src/game/application/fishing/bite_environment_service.js",
  "src/bootstrap/production/fishing_services_composition.js",
];

const context = vm.createContext({
  console,
  Math,
  Number,
  Object,
  JSON,
  Date,
  window: { innerWidth: 1280, innerHeight: 720 },
  GameplayOverrideReader: require("../../../src/dev/runtime/gameplay_override_reader.js").GameplayOverrideReader,
  AllocationMeter,
});

const moduleLoader = new NativeEsmTestLoader({
  projectRoot: ROOT,
  context,
});
context.nativeTestExport=(file,name)=>moduleLoader.getExports(file)[name];
moduleLoader.loadAll(CONFIG_FILES);
composeTestConfig(file => moduleLoader.getExports(file), context);
moduleLoader.loadAll(GAMEPLAY_FILES);

vm.runInContext(`
const checks = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
  checks.push(message);
}

function assertApprox(value, expected, tolerance, message) {
  const actual = Number(value);
  if (!Number.isFinite(actual) || Math.abs(actual - expected) > tolerance) {
    throw new Error(message + " (expected " + expected + ", got " + value + ")");
  }
  checks.push(message);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function hydrate(group, id, overrides = {}) {
  const source = ITEM_DB[group]?.[id];
  if (!source) throw new Error("Missing item " + group + "." + id);
  const { instanceId, ...statOverrides } = overrides;
  return {
    ...clone(source),
    effectiveStats: {
      ...clone(source.gameplayStats || {}),
      ...statOverrides,
    },
    id: source.id,
    itemId: source.id,
    instanceId: instanceId || "test_" + id,
  };
}

function createConfig() {
  const config = clone(CONFIG);
  config.debug = config.debug || {};
  config.debug.godMode = {
    ...(config.debug.godMode || {}),
    enabled: false,
    noLineBreak: false,
    noRodBreak: false,
    noFishStaminaLoss: false,
    noEquipmentLoss: false,
  };
  // TK-421: cached as in the game (the production adapter caches by the override revision; a scenario's config is
  // set up before the fight reads it and does not change during it).
  config.fightPhysicsConfig = new FightPhysicsConfigAdapter(config, { revision: () => 0 });
  return config;
}

function createRng() {
  return {
    next: () => 0.42,
    range: (min, max) => min + (max - min) * 0.42,
    int: (min, max) => Math.floor(min + (max - min + 1) * 0.42),
    chance: (probability) => Number(probability) >= 0.42,
  };
}

function createDevFlags() {
  return { isEnabled: () => false };
}

// The production fishing composition with the check's hosts: the live runtime config, inactive DEV flags, the
// deterministic step clock and no console loggers.
function composeProductionFishingServices({ config, rng, clock, equipmentRules, baitRules, getRodVirtualPos,
  getDynamicBounds, getWaterMetric, fightDiagnosticsBuilder = null, devFlags = createDevFlags(), hookEscapeRng = null }) {
  return composeFishingServices({ config, rng, hookEscapeRng: hookEscapeRng ?? createRng(), clock,
    stepClock: createStepClock(), devFlags,
    runtimeConfig: CONFIG, equipmentRules, baitRules, castDistanceCalculator: new CastDistanceCalculator(config),
    getRodVirtualPos, getDynamicBounds, getWaterMetric, fightDiagnosticsBuilder });
}

function createTestBuild({
  lineMaxLoadKg = 3,
  rodMaxLoadKg = 3,
  reelMaxLoadKg = 3,
  hookMaxLoadKg = 3,
  reelHasDrag = true,
  dragMaxKg = reelMaxLoadKg,
} = {}) {
  return {
    rod: hydrate("rods", "rod_test_feeder", {
      instanceId: "cycle_rod",
      maxLoadKg: rodMaxLoadKg,
      holdTensionRatio: 1.0,
    }),
    reel: hydrate("reels", "reel_test", {
      instanceId: "cycle_reel",
      maxLoadKg: reelMaxLoadKg,
      dragMaxKg,
      hasDrag: reelHasDrag,
      retrieveSpeedMetersPerSec: 1.2,
    }),
    line: hydrate("lines", "line_test_1", {
      instanceId: "cycle_line",
      lengthMeters: 25,
      maxLoadKg: lineMaxLoadKg,
    }),
    feederRig: hydrate("baits", "feeder_spring_basic", {
      instanceId: "cycle_feeder",
    }),
    hooks: [
      hydrate("hooks", "hook_basic", {
        instanceId: "cycle_hook",
        maxLoadKg: hookMaxLoadKg,
      }),
    ],
    baits: [
      hydrate("baits", "bread", {
        instanceId: "cycle_bait",
      }),
    ],
  };
}

function createFish({ weightKg, basePower = 0.5, baseSpeed = 1, forceMultiplier = 0.7, speedMultiplier = 1 }) {
  const template = clone(FISH_DB.find((fish) => fish.id === "crucian_stalker") || FISH_DB[0]);
  template.level = 1;
  template.weight = weightKg;
  template.maxLevel = template.weightConfig?.maxLevel || 6;
  template.levelAverageWeightKg = weightKg;
  template.physics.forceProfile.basePower = basePower;
  template.physics.movementProfile.baseSpeed = baseSpeed;
  for (const behavior of Object.values(template.physics.behaviorProfile.behaviors)) {
    behavior.forceMultiplier = forceMultiplier;
    behavior.speedMultiplier = speedMultiplier;
    behavior.minTime = 100000;
    behavior.maxTime = 100000;
    behavior.weight = behavior === template.physics.behaviorProfile.behaviors.swim ? 100 : 0;
  }
  return template;
}

function runSimplifiedStaminaChecks() {
  const mechanics = clone(CONFIG.stamina.mechanics);
  const machine = new StaminaPhaseMachine();

  const centerHold = machine.createFrame({
    phase: "stamina",
    currentStamina: 100,
    maxStamina: 100,
    rodHoldKg: 0.5,
    controlKg: 0,
    fishStaminaResistanceKg: 0.5,
    fishLateralContext: { fishLateralOffsetPx: 0, maxAllowedLateralOffsetPx: 100 },
    dtSec: 1,
    config: mechanics,
  });
  assert(centerHold.staminaModelMode === "simplified", "simplified stamina model is active");
  assert(centerHold.staminaMode === "drain", "simplified stamina drains under effective pressure");
  assert(centerHold.staminaDrain > 0 && centerHold.staminaRegen === 0, "stamina frame never drains and regens simultaneously");
  assertApprox(centerHold.holdDrainMultiplier, 1, 0.000001, "center fish gives full hold stamina multiplier");
  assertApprox(centerHold.controlDrainMultiplier, 0.1, 0.000001, "center fish gives low control stamina multiplier");

  const edgeControl = machine.createFrame({
    phase: "stamina",
    currentStamina: 100,
    maxStamina: 100,
    rodHoldKg: 0,
    controlKg: 0.5,
    controlDirectionX: -1,
    fishStaminaResistanceKg: 0.5,
    fishLateralContext: { fishLateralOffsetPx: 100, maxAllowedLateralOffsetPx: 100 },
    dtSec: 1,
    config: mechanics,
  });
  assertApprox(edgeControl.holdDrainMultiplier, 0.1, 0.000001, "edge fish gives low hold stamina multiplier");
  assertApprox(edgeControl.controlDrainMultiplier, 1, 0.000001, "edge fish gives full control stamina multiplier");
  assert(edgeControl.controlDirectionState === "centering", "control toward center is marked centering");
  const edgeControlPressureKg = edgeControl.controlStaminaPressureKg;

  const wrongControl = machine.createFrame({
    phase: "stamina",
    currentStamina: 100,
    maxStamina: 100,
    controlKg: 0.5,
    controlDirectionX: 1,
    fishStaminaResistanceKg: 0.5,
    fishLateralContext: { fishLateralOffsetPx: 100, maxAllowedLateralOffsetPx: 100 },
    dtSec: 1,
    config: mechanics,
  });
  assert(wrongControl.controlDirectionState === "wrong", "control away from center is marked wrong");
  assert(wrongControl.controlStaminaPressureKg < edgeControlPressureKg, "wrong control has lower stamina pressure than centering control");

  const noPressureStamina = machine.createFrame({
    phase: "stamina",
    currentStamina: 50,
    maxStamina: 100,
    fishStaminaResistanceKg: 0.5,
    dtSec: 1,
    config: mechanics,
  });
  assert(noPressureStamina.staminaMode === "regen", "phase 1 release pressure immediately regens stamina");

  const releaseInExhaustion = machine.createFrame({
    phase: "exhaustion",
    currentStamina: 0,
    maxStamina: 100,
    fishStaminaResistanceKg: 0.5,
    playerFatigueProgress: 0,
    dtSec: 1,
    config: mechanics,
  });
  assert(releaseInExhaustion.staminaMode === "idle", "phase 2 release pressure does not regen stamina");
  assert(releaseInExhaustion.nextPhase === "exhaustion", "phase 2 release pressure does not return to stamina");
  assert(releaseInExhaustion.staminaNoInputElapsedMs < releaseInExhaustion.staminaNoInputTimeoutMs, "phase 2 no input below timeout does not recover");

  const inactivityMachine = new StaminaPhaseMachine();
  let inactivityFrame = null;
  for (let i = 0; i < 5; i += 1) {
    inactivityFrame = inactivityMachine.createFrame({
      phase: "exhaustion",
      currentStamina: 0,
      maxStamina: 100,
      rawStaminaInputActive: false,
      fishStaminaResistanceKg: 0.5,
      playerFatigueProgress: 0,
      dtSec: 1,
      config: mechanics,
    });
  }
  assert(inactivityFrame.staminaNoInputRecoveryReady === true, "phase 2 no input timeout becomes recovery-ready");
  assert(inactivityFrame.staminaRecoveryTrigger === "no_input_timeout", "phase 2 no input timeout is recovery trigger");
  assert(inactivityFrame.staminaMode === "regen", "phase 2 no input timeout starts stamina recovery");

  const activeInputFrame = inactivityMachine.createFrame({
    phase: "exhaustion",
    currentStamina: 0,
    maxStamina: 100,
    rawStaminaInputActive: true,
    controlExhausted: true,
    controlKg: 0.5,
    fishStaminaResistanceKg: 0.5,
    playerFatigueProgress: 0,
    dtSec: 1,
    config: mechanics,
  });
  assert(activeInputFrame.staminaNoInputElapsedMs === 0, "raw input active resets no-input timer");
  assert(activeInputFrame.staminaRecoveryTrigger === "control_exhausted", "control exhausted holding input is not inactivity trigger");

  const fatigueRecovery = machine.createFrame({
    phase: "exhaustion",
    currentStamina: 0,
    maxStamina: 100,
    fishStaminaResistanceKg: 0.5,
    playerFatigueProgress: 1,
    dtSec: 1,
    config: mechanics,
  });
  assert(fatigueRecovery.staminaMode === "regen", "phase 2 full fatigue starts stamina recovery");
  assert(fatigueRecovery.nextPhase === "stamina", "phase 2 returns only after stamina recovers past threshold");
}

runSimplifiedStaminaChecks();

function createCast({
  config,
  equipment,
  distanceMeters,
  currentHookDepth = 1,
  waterProjection = null,
  bounds = { left: 0, right: 1000, top: 0, bottom: 800 },
}) {
  const rng = createRng();
  // The runtime config is injected the way GameCompositionRoot injects it (the global CONFIG object).
  const equipmentRules = new EquipmentRules(new CastDistanceCalculator(config), CONFIG);
  const baitRules = new BaitRules();
  const rodVirtualPos = { x: 500, y: bounds.bottom };
  // The metric over the check's own water, as GameWorld composes one per location (uniform without a projection).
  const waterMetric = new LocationWaterMetricResolver({ pixelsPerMeter: 50 }).resolve(bounds, waterProjection);
  const { castService } = composeProductionFishingServices({
    config,
    rng,
    clock: { now: 1000 },
    equipmentRules,
    baitRules,
    getRodVirtualPos: () => rodVirtualPos,
    getDynamicBounds: () => bounds,
    getWaterMetric: () => waterMetric,
  });
  const result = castService.cast(
    rodVirtualPos.x,
    waterMetric.yAtMeters(distanceMeters),
    2,
    {
      equipment,
      rodVirtualPos,
      currentHookDepth,
    },
  );
  assert(result.success, "cast succeeds with equipped test build and bait");
  assert(result.floatEntity, "cast creates runtime float/tackle entity");
  return { ...result, rodVirtualPos, bounds, waterMetric };
}

function runFloatDepthIntegrationChecks() {
  const config = createConfig();
  assert(
    !ITEM_DB.sinkers,
    "standalone sinker item category is removed",
  );
  assert(
    !!ITEM_DB.floats.float_day.gameplayStats.ballastProfiles,
    "float owns its ballast profiles",
  );
  assert(
    ITEM_DB.baits.feeder_spring_basic.itemType === "feeder_rig" &&
      Array.isArray(
        ITEM_DB.baits.feeder_spring_basic.gameplayStats.currentCompensation,
      ),
    "feeder spring preserves its feeder weight parameters",
  );
  const equipment = {
    rod: hydrate("rods", "rod_test_float", {
      instanceId: "float_depth_rod",
      lengthMeters: 5,
      hasReel: false,
    }),
    reel: null,
    line: hydrate("lines", "line_test_1", {
      instanceId: "float_depth_line",
      lengthMeters: 10,
    }),
    float: hydrate("floats", "float_day", {
      instanceId: "float_depth_float",
    }),
    hooks: [
      hydrate("hooks", "hook_basic", {
        instanceId: "float_depth_hook",
      }),
    ],
    baits: [
      hydrate("baits", "bread", {
        instanceId: "float_depth_bait",
      }),
    ],
  };
  const calculator = new CastDistanceCalculator(config);
  const equipmentRules = new EquipmentRules(calculator, config);

  assert(
    equipmentRules.canSelectDepth(equipment),
    "float enables depth selection",
  );
  assertApprox(
    equipmentRules.getMaxHookDepth(equipment, config),
    5,
    0.000001,
    "float maximum depth uses free line after the rod length",
  );
  assertApprox(
    calculator.getMaxCastDistanceMeters(equipment, 0, {
      selectedDepthMeters: 3,
    }),
    7,
    0.000001,
    "3m float depth reduces 10m line cast distance to 7m",
  );

  const cast = createCast({
    config,
    equipment,
    distanceMeters: 7,
    currentHookDepth: 3,
  });
  const checkWater = () => ({ depth: 10 });
  cast.floatEntity.update(cast.bounds, 6000, {}, checkWater);
  cast.floatEntity.update(cast.bounds, 6000, {}, checkWater);
  assertApprox(
    cast.floatEntity.getCurrentHookDepth(),
    3,
    0.000001,
    "float reaches selected depth using its embedded ballast",
  );

  const session = new FightSessionFactory({
    config,
    rng: createRng(),
    castDistanceCalculator: calculator,
    devFlags: createDevFlags(),
    // The live runtime config the tackle entities read, as the composition passes it.
    runtimeConfig: CONFIG,
    // Deterministic stand-in for the platform high-resolution clock bootstrap injects (pipeline step durations).
    stepClock: createStepClock(),
    fightDiagnosticsBuilder: new FightDiagnosticsSnapshotBuilder(),
  }).create(
    createFish({ weightKg: 0.25 }),
    equipment,
    { selectedDepthMeters: 3 },
  );
  assertApprox(
    session.lineSystem.getState().totalLengthMeters,
    7,
    0.000001,
    "fight radial line limit uses the depth-adjusted 7m budget",
  );
}

runFloatDepthIntegrationChecks();

function runTouchHoldControlBuildCheck() {
  const config = createConfig();
  const composer = new FightInputActionComposer();
  const earlyTouch = composer.compose(
    {
      pointerDown: true,
      pointerHoldActive: false,
      pointerDelta: { x: 120, y: 0 },
      keys: {},
    },
    {
      keys: config.input.keys,
      rodControlInput: config.physics.fight.rodControl.input,
    },
  );
  assert(earlyTouch.hold.active === false, "raw touch before hold threshold does not start Rod Hold");
  assert(earlyTouch.lateralControl.active === true, "raw touch can start Rod Control before hold threshold");

  const composed = composer.compose(
    {
      pointerDown: true,
      pointerHoldActive: true,
      pointerDelta: { x: 120, y: 0 },
      keys: {},
    },
    {
      keys: config.input.keys,
      rodControlInput: config.physics.fight.rodControl.input,
    },
  );
  assert(composed.hold.active === true, "touch lateral control keeps pointer Rod Hold active");
  assert(composed.lateralControl.active === true, "touch lateral control activates Rod Control");

  const equipment = createTestBuild({
    rodMaxLoadKg: 3,
    reelMaxLoadKg: 3,
    lineMaxLoadKg: 3,
    hookMaxLoadKg: 3,
  });
  const fishData = createFish({
    weightKg: 0.25,
    basePower: 0.5,
    baseSpeed: 0.1,
    forceMultiplier: 0.5,
    speedMultiplier: 0.1,
  });
  const rng = createRng();
  const cast = createCast({ config, equipment, distanceMeters: 2.0 });
  const fight = createFightService({ config, rng });
  fight.startFight(fishData, equipment);
  fight.updateFight(1000 / 30, {
    floatEntity: cast.floatEntity,
    bounds: cast.bounds,
    waterMetric: cast.waterMetric,
    input: {
      pointerDown: true,
      pointerHoldActive: true,
      pointerDelta: { x: 120, y: 0 },
      keys: {},
      retrieve: false,
      dragIncrease: true,
      pullDirection: { x: 0, y: 1 },
    },
    env: {},
    net: null,
    fishData,
    getRodVirtualPos: () => cast.rodVirtualPos,
    checkWater: () => true,
  });
  const debug = fight.getDiagnostics({
    floatEntity: cast.floatEntity,
    boundaries: cast.bounds,
    rodPos: cast.rodVirtualPos,
    screenOffset: 0,
    equipment,
  });

  assert(debug.playerForceBudgetReason === "hold_and_control", "touch hold + control resolves shared force-budget mode");
  assert(debug.tensionBuildMode === "hold_and_control", "touch hold + control resolves tensionBuildMode");
  assertApprox(debug.tensionBuildRateMultiplier, 1.5, 0.000001, "hold + control uses x1.5 TENSION build rate");
  assert(debug.tensionBuildHoldActive === true, "tension build sees active hold channel");
  assert(debug.tensionBuildControlActive === true, "tension build sees active control channel");
  assert(debug.rodHoldEffectiveChargePerSecond > debug.rodHoldBaseChargePerSecond, "hold + control speeds up Rod Hold charge");
  assert(debug.rodControlEffectiveBuildPerSecond > debug.rodControlBaseBuildPerSecond, "hold + control speeds up Rod Control build");
  assertApprox(debug.playerForceCombinedCeilingMultiplier, 1, 0.000001, "build rate does not increase tension ceiling multiplier");
  assert(debug.totalTensionKg <= debug.playerForceCombinedTensionCeilingKg + 0.000001, "build rate does not bypass final tension ceiling");
}

runTouchHoldControlBuildCheck();


function runRodControlHoldStyleForceCheck() {
  const config = createConfig();
  const rodControlConfig = config.physics.fight.rodControl;
  // This fixture exercises angle-based alignment, independently of the owner's live free-direction default.
  rodControlConfig.alignment.enabled = true;
  assertApprox(
    rodControlConfig.alignment.maxEffectiveAngleDeg,
    20,
    0.000001,
    "rod control reaches full geometry at 20 degrees",
  );
  assert(
    !Object.prototype.hasOwnProperty.call(rodControlConfig.force, "maxForceKg"),
    "rod control no longer uses fixed maxForceKg cap",
  );
  assert(
    !Object.prototype.hasOwnProperty.call(
      rodControlConfig.force,
      "fishWeightResistanceMultiplier",
    ),
    "rod control no longer uses fish-weight force divisor",
  );

  const allocator = new PlayerForceBudgetAllocator();
  const budget = allocator.resolve({
    rodLimitKg: 1,
    fishTensionKg: 0.5,
    holdAction: { active: false },
    controlAction: { active: true, inputRatio: 1 },
    controlEligibility: { canRequestForce: true, blockedReason: "none" },
    config: config.physics.fight.playerForceBudget,
  });
  const system = new RodLateralControlSystem();
  const result = system.update({
    dtSec: 1 / 60,
    inputState: {
      rodControlActive: true,
      rodControlDirectionX: -1,
      rodControlInputRatio: 1,
    },
    fishPosition: { x: 600, y: 300 },
    rodTipPosition: { x: 500, y: 500 },
    baseRodTipPosition: { x: 500, y: 500 },
    actualRodTipPosition: { x: 500, y: 500 },
    rodLimitKg: 1,
    maxTackleLoadKg: 1,
    currentTensionKg: 0.5,
    fishTensionKg: 0.5,
    fishVelocity: { x: 0, y: 0 },
    playerForceBudget: budget,
    dragLimitKg: 1,
    dragLocked: true,
    lineHasReserve: false,
    hardLineLimit: true,
    lineConstraintState: { dragCanPayout: false },
    config: rodControlConfig,
  });

  assertApprox(result.maxEffectiveAngleDeg, 20, 0.000001, "rod control exposes the configured full-force angle");
  assert(result.lineAngleDeg > 20, "test fish is beyond the full-force line angle");
  assertApprox(result.angleRatio, 1, 0.000001, "rod control angle ratio reaches 100 percent at 20 degrees");
  assertApprox(result.playerForceControlBudgetKg, 0.5, 0.000001, "rod control receives the remaining player budget");
  assertApprox(result.playerTensionKg, 0.5, 0.000001, "rod control applies hold-style lateral tension from available budget");
  assertApprox(result.forceKg, 0.5, 0.000001, "neutral side rod control force matches lateral tension");

  const heavyResult = system.update({
    dtSec: 1 / 60,
    inputState: {
      rodControlActive: true,
      rodControlDirectionX: -1,
      rodControlInputRatio: 1,
    },
    fishPosition: { x: 600, y: 300 },
    rodTipPosition: { x: 500, y: 500 },
    baseRodTipPosition: { x: 500, y: 500 },
    actualRodTipPosition: { x: 500, y: 500 },
    rodLimitKg: 1,
    maxTackleLoadKg: 1,
    currentTensionKg: 0.5,
    fishTensionKg: 0.5,
    fishVelocity: { x: 0, y: 0 },
    playerForceBudget: budget,
    dragLimitKg: 1,
    dragLocked: true,
    lineHasReserve: false,
    hardLineLimit: true,
    lineConstraintState: { dragCanPayout: false },
    config: rodControlConfig,
  });
  assertApprox(heavyResult.playerTensionKg, 0.5, 0.000001, "fish weight no longer reduces rod control tension");

  const dragSlipResult = system.update({
    dtSec: 1 / 60,
    inputState: {
      rodControlActive: true,
      rodControlDirectionX: -1,
      rodControlInputRatio: 1,
    },
    fishPosition: { x: 600, y: 300 },
    rodTipPosition: { x: 500, y: 500 },
    baseRodTipPosition: { x: 500, y: 500 },
    actualRodTipPosition: { x: 500, y: 500 },
    rodLimitKg: 1,
    maxTackleLoadKg: 1,
    currentTensionKg: 0.5,
    fishTensionKg: 0.5,
    fishVelocity: { x: 0, y: 0 },
    playerForceBudget: budget,
    dragLimitKg: 0.1,
    dragLocked: false,
    lineHasReserve: true,
    hardLineLimit: false,
    lineConstraintState: { dragCanPayout: true },
    config: rodControlConfig,
  });
  assertApprox(
    dragSlipResult.playerTensionKg,
    0.5,
    0.000001,
    "drag-slip Rod Control uses hold-style drag cap without subtracting post-hold current tension",
  );
  assert(
    dragSlipResult.dragLimited === false,
    "drag-slip Rod Control force is not directly capped before downstream tension resolution",
  );
}

runRodControlHoldStyleForceCheck();

function runRodPullConfigSourceCheck() {
  const legacyOnly = new RodPullCalculator({
    enabled: true,
    distanceMultiplierByRodLength: 10,
    strokeChargePerSecond: 100,
    chargePerSecond: 100,
    minStrokeMeters: 0.001,
  });
  assertApprox(
    legacyOnly.calculateMaxDistance({ rodLengthMeters: 2 }),
    2,
    0.000001,
    "legacy distanceMultiplierByRodLength no longer controls rod stroke capacity",
  );
  const legacyChargeFrame = legacyOnly.calculateNextState({
    dtSec: 0.1,
    input: { pullHeld: true },
    previousState: {},
    rodLengthMeters: 2,
    maxTackleLoadKg: 5,
    rodLimitKg: 5,
    fishTensionKg: 0,
    dragLimitKg: 5,
    dragLocked: true,
    hardLineLimit: false,
    lineHasReserve: true,
    fishDistanceMeters: 5,
  });
  assertApprox(
    legacyChargeFrame.ratio,
    0.1 / 0.35,
    0.000001,
    "legacy strokeChargePerSecond and chargePerSecond no longer control rod hold charge",
  );

  const currentConfig = new RodPullCalculator({
    enabled: true,
    capacityByRodLengthRatio: 0.25,
    chargeTimeSeconds: 1,
    minStrokeMeters: 0.001,
  });
  assertApprox(
    currentConfig.calculateMaxDistance({ rodLengthMeters: 2 }),
    0.5,
    0.000001,
    "rodStroke.capacityByRodLengthRatio controls rod stroke capacity",
  );
  const currentChargeFrame = currentConfig.calculateNextState({
    dtSec: 0.25,
    input: { pullHeld: true },
    previousState: {},
    rodLengthMeters: 2,
    maxTackleLoadKg: 5,
    rodLimitKg: 5,
    fishTensionKg: 0,
    dragLimitKg: 5,
    dragLocked: true,
    hardLineLimit: false,
    lineHasReserve: true,
    fishDistanceMeters: 5,
  });
  assertApprox(
    currentChargeFrame.ratio,
    0.25,
    0.000001,
    "rodHold.chargeTimeSeconds controls rod hold charge",
  );

  const adapterConfig = createConfig();
  adapterConfig.physics.fight.rodHold.distanceMultiplierByRodLength = 10;
  const rodPullConfig = adapterConfig.fightPhysicsConfig.getRodPullConfig();
  assertApprox(
    rodPullConfig.capacityByRodLengthRatio,
    adapterConfig.physics.fight.rodStroke.capacityByRodLengthRatio,
    0.000001,
    "rod pull adapter sources capacity from physics.fight.rodStroke only",
  );
  assertApprox(
    rodPullConfig.capacityByLineLengthRatio,
    adapterConfig.physics.fight.rodStroke.capacityByLineLengthRatio,
    0.000001,
    "rod pull adapter sources pole capacity from physics.fight.rodStroke only",
  );
  assert(
    !Object.prototype.hasOwnProperty.call(rodPullConfig, "distanceMultiplierByRodLength"),
    "rod pull adapter no longer exports distanceMultiplierByRodLength",
  );
  assert(
    !Object.prototype.hasOwnProperty.call(rodPullConfig, "strokeChargePerSecond"),
    "rod pull adapter no longer exports strokeChargePerSecond",
  );
}

runRodPullConfigSourceCheck();

function runRodStrokeCapacitySourceCheck() {
  const config = createConfig().fightPhysicsConfig.getRodPullConfig();
  const calculator = new RodPullCalculator(config);

  assertApprox(
    calculator.calculateMaxDistance({
      rodLengthMeters: 5,
      lineLengthMeters: 10,
      hasReel: false,
    }),
    10,
    0.000001,
    "pole rod stroke capacity equals equipped line length",
  );
  assertApprox(
    calculator.calculateMaxDistance({
      rodLengthMeters: 3,
      lineLengthMeters: 10,
      hasReel: true,
    }),
    3,
    0.000001,
    "reel rod stroke capacity equals rod length",
  );

  const poleSystem = new RodPullSystem(config);
  const poleFrame = poleSystem.update({
    dtSec: 0,
    inputState: { pullHeld: false },
    rod: { effectiveStats: { lengthMeters: 5 } },
    lineLengthMeters: 10,
    hasReel: false,
  });
  assertApprox(
    poleFrame.rodStrokeCapacityMeters,
    10,
    0.000001,
    "RodPullSystem preserves 10m pole stroke capacity",
  );

  const reelSystem = new RodPullSystem(config);
  const reelFrame = reelSystem.update({
    dtSec: 0,
    inputState: { pullHeld: false },
    rod: { effectiveStats: { lengthMeters: 3 } },
    lineLengthMeters: 10,
    hasReel: true,
  });
  assertApprox(
    reelFrame.rodStrokeCapacityMeters,
    3,
    0.000001,
    "RodPullSystem preserves 3m reel-rod stroke capacity",
  );
}

runRodStrokeCapacitySourceCheck();

function runRodStrokeDistanceSourceCheck() {
  const system = new RodPullSystem({
    enabled: true,
    capacityByRodLengthRatio: 1,
    chargeTimeSeconds: 1,
    minStrokeMeters: 0.001,
    tensionCeilingMultiplier: 1,
  });
  const rod = {
    effectiveStats: { lengthMeters: 1 },
    getEffectiveMaxLoadKg: () => 5,
    getHoldTensionRatio: () => 1,
  };
  const common = {
    dtSec: 1 / 60,
    inputState: { pullHeld: true },
    rod,
    fishForceKg: 0,
    fishTensionKg: 0,
    rodLimitKg: 5,
    playerForceBudget: null,
    dragLimitKg: 5,
    maxTackleLoadKg: 5,
    dragLocked: true,
    hardLineLimit: false,
    lineHasReserve: true,
    fishDistanceMeters: 5,
  };

  system.update({
    ...common,
    distanceLostBeforePullMeters: 0,
  });
  system.recordDistanceMovement({
    gainedMeters: 0.8,
    reason: "test_seed_distance",
  });
  assertApprox(system.getState().rodStrokeWonMeters, 0.8, 0.000001, "rod stroke test seeds won distance");

  const legacyYFrame = system.update({
    ...common,
    distanceLostBeforePullMeters: 0,
    yLostBeforePullMeters: 0.5,
  });
  assertApprox(legacyYFrame.rodStrokeWonMeters, 0.8, 0.000001, "legacy Y loss no longer reduces rod stroke");
  assertApprox(legacyYFrame.strokeDistanceLostMeters, 0, 0.000001, "legacy Y loss is ignored by distance-based stroke loss");

  const distanceFrame = system.update({
    ...common,
    distanceLostBeforePullMeters: 0.3,
    yLostBeforePullMeters: 0,
  });
  assertApprox(distanceFrame.rodStrokeWonMeters, 0.5, 0.000001, "distance loss remains the rod stroke loss source");
  assertApprox(distanceFrame.strokeDistanceLostMeters, 0.3, 0.000001, "distance loss diagnostics still report stroke loss");
}

runRodStrokeDistanceSourceCheck();

function runReelHoldStrokeGateCheck() {
  const system = new ReelHoldRecoverySystem();
  const common = {
    dtMs: 16.666,
    config: {
      enabled: true,
      requireRodStrokeFull: true,
      delayMs: 0,
      strokeRatio: 1,
    },
    hasReel: true,
    playerHoldActive: true,
    rodPullActive: true,
    rawTensionKg: 0.2,
    dragLimitKg: 3,
    dragLocked: false,
    shouldSlipDrag: false,
    reelMaxLoadKg: 3,
    retrieveSpeedMetersPerSecond: 1.2,
    lineRecoverableMeters: 0.5,
  };

  const earlyFrame = system.update({
    ...common,
    strokeRatio: 0.73,
    strokeCapacityMeters: 1,
    strokeUnrecoveredMeters: 0.73,
    rodPullBlockedReason: "max_distance_reached",
  });
  assert(earlyFrame.active === false, "reel hold ignores max_distance_reached until rod stroke is full");
  assert(earlyFrame.blockedReason === "stroke_not_full", "reel hold reports stroke_not_full below required rod stroke ratio");

  const fullMetersFrame = system.update({
    ...common,
    strokeRatio: 0.99,
    strokeCapacityMeters: 1,
    strokeUnrecoveredMeters: 1,
  });
  assert(fullMetersFrame.active === false, "reel hold ignores full stroke meters when rod stroke ratio is below required ratio");
  assert(fullMetersFrame.blockedReason === "stroke_not_full", "reel hold full-stroke gate uses rod stroke ratio as source of truth");

  const toleranceFrame = system.update({
    ...common,
    strokeRatio: 0.9995,
  });
  assert(toleranceFrame.active === true, "reel hold allows tiny stroke ratio tolerance for float precision");
  assertApprox(toleranceFrame.strokeRatioTolerance, 0.001, 0.000001, "reel hold diagnostics expose stroke ratio tolerance");
  assertApprox(toleranceFrame.inputStrokeRatio, 0.9995, 0.000001, "reel hold diagnostics expose input stroke ratio");

  const fullFrame = system.update({
    ...common,
    strokeRatio: 1,
    strokeCapacityMeters: 1,
    strokeUnrecoveredMeters: 1,
  });
  assert(fullFrame.active === true, "reel hold can activate after full rod stroke");
  assert(fullFrame.canPull === true, "reel hold exposes canPull when capability is engaged");
  assert(fullFrame.enabled === true, "reel hold diagnostics expose config gate");
  assert(fullFrame.hasReel === true, "reel hold diagnostics expose reel gate");
  assert(fullFrame.playerHoldActive === true, "reel hold diagnostics expose player hold gate");
  assertApprox(fullFrame.requiredStrokeRatio, 1, 0.000001, "reel hold diagnostics expose required stroke ratio");
  assert(fullFrame.strokeFull === true, "reel hold diagnostics expose stroke gate");
  assert(fullFrame.tensionBelowDragLimit === true, "reel hold diagnostics expose drag limit gate");
  assert(fullFrame.tensionBelowMaxLoad === true, "reel hold diagnostics expose reel max load gate");
  assert(fullFrame.dragCanHold === true, "reel hold diagnostics expose combined drag hold gate");
  assertApprox(fullFrame.retrieveSpeedMetersPerSecond, 1.2, 0.000001, "reel hold diagnostics expose retrieve speed");

  const noLineFrame = system.update({
    ...common,
    strokeRatio: 1,
    lineRecoverableMeters: 0,
  });
  assert(noLineFrame.active === true, "reel hold remains engaged without recoverable line");
  assert(noLineFrame.engaged === true, "reel hold engagement is separate from line recovery");
  assert(noLineFrame.canPull === true, "reel hold can pull even when line recovery has no credit");
  assert(noLineFrame.recoveringLine === false, "reel hold does not recover line when no line credit exists");
  assert(noLineFrame.blockedReason === "ready", "missing recoverable line does not block reel hold engagement");
  assert(noLineFrame.lineRecoveryBlockedReason === "no_recoverable_line", "missing recoverable line is reported as line recovery block only");
}

runReelHoldStrokeGateCheck();

function createFatigueLatchConfig() {
  return {
    enabled: true,
    source: { mode: "reel_hold_session" },
    pressureThresholdKg: 0.01,
    graceDurationMs: 3000,
    fatigueDurationMs: 6000,
    minEfficiency: 0.45,
    curvePower: 1.2,
    controlBreak: {
      enabled: true,
      fatigueProgressThreshold: 0.9,
      minContinuousPressureMs: 8000,
    },
    recovery: {
      delayAfterPressureMs: 400,
      recoveryPerSecond: 0.8,
    },
    channels: {
      rodHold: true,
      rodControl: true,
    },
  };
}

function calculateFatigueFrame({
  state,
  calculator,
  resolver,
  config,
  sessionFrame,
  reelHoldActive,
  dtSec,
}) {
  const sourceFrame = resolver.resolve({
    reelHoldActive,
    reelHoldSessionActive: sessionFrame.active,
    rodHoldActive: sessionFrame.active,
    controlActive: false,
    effectivePressureKg: 1,
    config,
  });
  const frame = calculator.calculate({
    state,
    dtSec,
    pressureKg: 1,
    sourceResult: sourceFrame,
    sourceActive: sourceFrame.active,
    sourceMode: sourceFrame.sourceMode,
    sourceReason: sourceFrame.reason,
    config,
  });
  state.applyFrame(frame);
  return frame;
}

function runPlayerReelFatigueSessionLatchCheck() {
  const config = createFatigueLatchConfig();
  const defaultSourceConfig =
    new FightPhysicsConfigAdapter(createConfig()).getPlayerPressureFatigueConfig();
  assert(
    defaultSourceConfig.source.mode === "reel_hold_session",
    "default player pressure fatigue source mode is reel_hold_session",
  );
  const session = new PlayerReelFatigueSession();
  const resolver = new PlayerPressureFatigueSourceResolver();
  const calculator = new PlayerPressureFatigueCalculator();
  const state = new PlayerPressureFatigueState();

  let sessionFrame = session.update({
    playerHoldActive: true,
    reelHoldEngagedThisFrame: true,
  });
  assert(sessionFrame.active === true, "player reel fatigue session starts on first reel hold engagement");
  assert(sessionFrame.startedThisFrame === true, "player reel fatigue session reports start frame");

  let frame = calculateFatigueFrame({
    state,
    calculator,
    resolver,
    config,
    sessionFrame,
    reelHoldActive: true,
    dtSec: 1,
  });
  assert(frame.stateName === "grace", "fatigue starts in grace after reel hold session starts");
  assert(frame.sourceActive === true, "fatigue source is active when reel hold session starts");
  const holdMsAfterStart = frame.holdElapsedMs;

  sessionFrame = session.update({
    playerHoldActive: true,
    reelHoldEngagedThisFrame: false,
  });
  frame = calculateFatigueFrame({
    state,
    calculator,
    resolver,
    config,
    sessionFrame,
    reelHoldActive: false,
    dtSec: 1,
  });
  assert(sessionFrame.active === true, "stroke drop does not end player reel fatigue session");
  assert(frame.sourceActive === true, "stroke drop keeps fatigue source active through session latch");
  assert(frame.stateName !== "recovering", "stroke drop does not start fatigue recovery");
  assert(frame.holdElapsedMs > holdMsAfterStart, "stroke drop does not reset fatigue hold timer");

  frame = calculateFatigueFrame({
    state,
    calculator,
    resolver,
    config,
    sessionFrame,
    reelHoldActive: false,
    dtSec: 2.5,
  });
  assert(sessionFrame.active === true, "drag slipping does not end player reel fatigue session");
  assert(frame.sourceActive === true, "drag slipping keeps fatigue source active through session latch");
  assert(frame.stateName === "fatiguing", "drag slipping does not restart grace or recovery");
  assert(frame.fatigueProgress > 0, "fatigue keeps building while reel hold is temporarily blocked");

  frame = calculateFatigueFrame({
    state,
    calculator,
    resolver,
    config,
    sessionFrame,
    reelHoldActive: false,
    dtSec: 0.5,
  });
  assert(frame.sourceActive === true, "drag/reel limit blocker keeps fatigue source active through session latch");
  assert(frame.stateName !== "recovering", "drag/reel limit blocker does not start fatigue recovery");

  sessionFrame = session.update({
    playerHoldActive: false,
    reelHoldEngagedThisFrame: false,
  });
  frame = calculateFatigueFrame({
    state,
    calculator,
    resolver,
    config,
    sessionFrame,
    reelHoldActive: false,
    dtSec: 0.1,
  });
  assert(sessionFrame.active === false, "release ends player reel fatigue session");
  assert(sessionFrame.endedThisFrame === true, "release reports player reel fatigue session end frame");
  assert(frame.stateName === "recovering", "release after fatigue progress starts recovery");

  const graceSession = new PlayerReelFatigueSession();
  const graceState = new PlayerPressureFatigueState();
  let graceSessionFrame = graceSession.update({
    playerHoldActive: true,
    reelHoldEngagedThisFrame: true,
  });
  calculateFatigueFrame({
    state: graceState,
    calculator,
    resolver,
    config,
    sessionFrame: graceSessionFrame,
    reelHoldActive: true,
    dtSec: 1,
  });
  graceSessionFrame = graceSession.update({
    playerHoldActive: false,
    reelHoldEngagedThisFrame: false,
  });
  const graceReleaseFrame = calculateFatigueFrame({
    state: graceState,
    calculator,
    resolver,
    config,
    sessionFrame: graceSessionFrame,
    reelHoldActive: false,
    dtSec: 0.1,
  });
  assert(graceSessionFrame.active === false, "release during grace ends player reel fatigue session");
  assert(graceReleaseFrame.stateName === "idle", "release during full-efficiency grace returns fatigue to idle");
}

runPlayerReelFatigueSessionLatchCheck();

function runReelHoldConfigSourceCheck() {
  const config = createConfig();
  config.physics.fight.reelHold = {
    enabled: true,
    requireRodStrokeFull: true,
    delayMs: 0,
    strokeRatio: 1,
  };
  config.physics.tackle.reel.holdRecoverAfterFullStrokeMs = false;
  config.physics.tackle.reel.holdRecoverStrokeRatio = 0.25;
  config.physics.tackle.reel.holdRecoverStrokeToleranceMeters = 0.25;

  const reelHold = new FightPhysicsConfigAdapter(config).getReelHoldConfig();
  assert(reelHold.enabled === true, "reel hold enabled is sourced from physics.fight.reelHold");
  assertApprox(reelHold.delayMs, 0, 0.000001, "legacy tackle reel hold delay no longer overrides reel hold config");
  assertApprox(reelHold.strokeRatio, 1, 0.000001, "legacy tackle reel hold ratio no longer overrides reel hold config");
  assertApprox(reelHold.strokeRatioTolerance, 0.001, 0.000001, "reel hold ratio tolerance defaults to a small precision guard");
  // TK-417: the reel hold has no metre tolerance any more (nothing read it); the legacy one must not reappear.
  assert(!("strokeToleranceMeters" in reelHold), "legacy tackle reel hold tolerance no longer overrides reel hold config");
}

runReelHoldConfigSourceCheck();

function runRodStrokeRecoverySourceCheck() {
  const reelSystem = new ReelService({ autoRecoverLineCredit: true });
  const lineState = {
    releasedMeters: 2,
    distanceMeters: 1,
  };
  const lineSystem = {
    getState: () => lineState,
    recoverReleasedLine: () => {
      throw new Error("rod stroke recovery must not recover line without strokeWonMeters");
    },
  };
  const reel = {
    hasReel: () => true,
    getEffectiveMaxLoadKg: () => 5,
    getRetrieveSpeedMetersPerSec: () => 1,
  };

  const noWonStroke = reelSystem.recoverRodStrokeCredit({
    dtSec: 1,
    lineSystem,
    reel,
    tensionKg: 0,
    playerHoldActive: false,
    strokeWonMeters: undefined,
    rodStrokeUnrecoveredMeters: 1,
    fishDistanceMeters: 1,
  });
  assert(noWonStroke.active === false, "rod stroke recovery does not use rodStrokeUnrecoveredMeters as fallback credit");
  assert(noWonStroke.blockedReason === "no_stroke_credit", "rod stroke recovery requires explicit rodStrokeWonMeters");

  const calculator = new ReelAutoRecoveryCalculator();
  const loadLimited = calculator.calculate({
    hasReel: true,
    playerHoldActive: false,
    strokeWonMeters: 2,
    totalTensionKg: 2,
    reelMaxLoadKg: 4,
    retrieveSpeedMetersPerSec: 1,
    releasedLineMeters: 4,
    fishDistanceMeters: 1,
    dtSec: 1,
  });
  assertApprox(loadLimited.recoverSpeedMetersPerSec, 1, 0.000001, "auto recovery speed is not reduced by tension below reel load");
  assertApprox(loadLimited.recoveredMeters, 1, 0.000001, "auto recovery recovers at reel retrieve speed when load gate passes");

  const desyncedLine = calculator.calculate({
    hasReel: true,
    playerHoldActive: false,
    strokeWonMeters: 1,
    totalTensionKg: 0,
    reelMaxLoadKg: 4,
    retrieveSpeedMetersPerSec: 1,
    releasedLineMeters: 1,
    fishDistanceMeters: 1,
    dtSec: 1,
  });
  assert(desyncedLine.active === false, "auto recovery does not recover line when line system has no recoverable meters");
  assert(desyncedLine.blockedReason === "stroke_line_desync", "rod stroke credit without recoverable line is reported as stroke_line_desync");
}

runRodStrokeRecoverySourceCheck();

function runReelHoldPostStrokeOrderCheck() {
  const config = createConfig();
  const equipment = createTestBuild({
    rodMaxLoadKg: 20,
    reelMaxLoadKg: 20,
    lineMaxLoadKg: 20,
    hookMaxLoadKg: 20,
  });
  const fishData = createFish({
    weightKg: 0.25,
    basePower: 0.5,
    baseSpeed: 0.8,
    forceMultiplier: 0.5,
    speedMultiplier: 0.8,
  });
  const cast = createCast({ config, equipment, distanceMeters: 5.8 });
  const fight = createFightService({ config, rng: createRng() });
  fight.startFight(fishData, equipment);

  let fullStrokeDebug = null;
  let movingReelHoldDebug = null;
  for (let frame = 0; frame < 160; frame++) {
    const result = fight.updateFight(1000 / 30, {
      floatEntity: cast.floatEntity,
      bounds: cast.bounds,
      waterMetric: cast.waterMetric,
      input: {
        isPulling: true,
        retrieve: false,
        pointerDown: false,
        dragIncrease: true,
        pullDirection: { x: 0, y: 1 },
      },
      env: {},
      net: null,
      fishData,
      getRodVirtualPos: () => cast.rodVirtualPos,
      checkWater: () => true,
    });
    const debug = fight.getDiagnostics({
      floatEntity: cast.floatEntity,
      boundaries: cast.bounds,
      rodPos: cast.rodVirtualPos,
      screenOffset: 0,
      equipment,
    });
    if (
      Number(debug.finalRodStrokeRatio ?? debug.rodStrokeRatio) >= 0.999 &&
      debug.reelHoldPlayerHoldActive === true &&
      debug.rodPullActive === true
    ) {
      fullStrokeDebug ||= debug;
    }
    if (Number(debug.reelHoldMoveMeters) > 0.000001) {
      movingReelHoldDebug = debug;
      break;
    }
    if (result.transition) break;
  }

  assert(fullStrokeDebug, "post-stroke reel hold check reaches full rod stroke");
  assert(
    fullStrokeDebug.holdReelRecoverBlockedReason !== "stroke_not_full",
    "reel hold uses post-stroke rod state after rodHold movement is recorded",
  );
  assert(
    Number(fullStrokeDebug.holdReelRecoverInputStrokeRatio) >=
      Number(fullStrokeDebug.reelHoldRequiredStrokeRatio) -
        Number(fullStrokeDebug.holdReelRecoverStrokeRatioTolerance),
    "reel hold input stroke ratio is the post-record stroke ratio",
  );
  assert(movingReelHoldDebug, "reel hold movement debug captures a moving reel hold frame");
  assert(
    Number(movingReelHoldDebug.reelHoldAppliedDtSec) > 0,
    "reel hold applied speed uses real frame dt",
  );
  assertApprox(
    movingReelHoldDebug.reelHoldAppliedSpeedMps,
    Number(movingReelHoldDebug.reelHoldMoveMeters) /
      Number(movingReelHoldDebug.reelHoldAppliedDtSec),
    0.000001,
    "reel hold applied speed matches reel hold move divided by frame dt",
  );
  assert(
    Object.prototype.hasOwnProperty.call(movingReelHoldDebug, "reelHoldActive"),
    "debug snapshot exposes reelHoldActive capability alias",
  );
  assert(
    Object.prototype.hasOwnProperty.call(movingReelHoldDebug, "reelHoldEngaged"),
    "debug snapshot exposes reelHoldEngaged capability alias",
  );
  assert(
    Object.prototype.hasOwnProperty.call(movingReelHoldDebug, "reelHoldCanPull"),
    "debug snapshot exposes reelHoldCanPull capability alias",
  );
  assert(
    Object.prototype.hasOwnProperty.call(movingReelHoldDebug, "reelHoldRecoveringLine"),
    "debug snapshot exposes reelHoldRecoveringLine capability alias",
  );
  assert(
    Object.prototype.hasOwnProperty.call(movingReelHoldDebug, "reelHoldBlockedReason"),
    "debug snapshot exposes reelHoldBlockedReason capability alias",
  );
  assert(
    Object.prototype.hasOwnProperty.call(movingReelHoldDebug, "playerReelFatigueSessionActive"),
    "debug snapshot exposes player reel fatigue session state",
  );
  assert(
    movingReelHoldDebug.playerPressureFatigueSourceMode === "reel_hold_session",
    "debug snapshot exposes reel_hold_session fatigue source mode",
  );
  assert(
    movingReelHoldDebug.playerPressureFatigueSourceActive ===
      movingReelHoldDebug.playerReelFatigueSessionActive,
    "debug snapshot fatigue source active follows reel fatigue session active",
  );
}

runReelHoldPostStrokeOrderCheck();

// TK-410: a fish that comes 5 m toward the rod while the player does not hold leaves the reel's line slack — the
// line pulls with fight.tension.slackTensionKg (0), the tackle takes no stress, and the reel winds the slack in.
// Silent: the cast helper's own assertions are removed again to keep the reported list.
function runSlackLineFightCheck() {
  const recorded = checks.length;
  const config = createConfig();
  const equipment = createTestBuild({ rodMaxLoadKg: 20, reelMaxLoadKg: 20, lineMaxLoadKg: 20, hookMaxLoadKg: 20 });
  const fishData = createFish({ weightKg: 2, basePower: 0.5, baseSpeed: 0.2, forceMultiplier: 0.5, speedMultiplier: 0.2 });
  const cast = createCast({ config, equipment, distanceMeters: 12 });
  const fight = createFightService({ config, rng: createRng() });
  fight.startFight(fishData, equipment);
  const step = () => {
    fight.updateFight(1000 / 30, {
      floatEntity: cast.floatEntity, bounds: cast.bounds, waterMetric: cast.waterMetric,
      input: { isPulling: false, retrieve: false, pointerDown: false, dragIncrease: true, pullDirection: { x: 0, y: 1 } },
      env: {}, net: null, fishData, getRodVirtualPos: () => cast.rodVirtualPos, checkWater: () => true,
    });
    return fight.getDiagnostics({ floatEntity: cast.floatEntity, boundaries: cast.bounds, rodPos: cast.rodVirtualPos,
      screenOffset: 0, equipment });
  };
  let taut = null;
  let closedDragFrames = 0;
  for (let frame = 0; frame < 120; frame++) {
    taut = step();
    if (Number(taut.dragRatio) < 0.999) continue;
    closedDragFrames++;
    // TK-411: the fish force model treats a fully closed drag as locked, like the rest of the fight.
    if (taut.dragCanBeExceeded !== false) throw new Error("TK-411: a closed drag cannot be exceeded");
  }
  if (closedDragFrames === 0) throw new Error("TK-411: the scenario closes the drag " + taut.dragRatio);
  if (!(Number(taut.effectiveTensionKg) > 0.1)) throw new Error("TK-410: a taut line pulls before the slack");
  cast.floatEntity.getPosition().y += 5 * 50;
  const slack = step();
  const freeBeyondStrokeMeters = Number(slack.lineReleasedMeters) - Number(slack.lineDistanceMeters) -
    (Number(slack.rodStrokeWonMeters) || 0);
  if (!(freeBeyondStrokeMeters > 4)) throw new Error("TK-410: 5 m toward the rod leaves slack");
  if (!(Number(slack.effectiveTensionKg) < 0.000001)) {
    throw new Error("TK-410: a slack line pulls with slackTensionKg 0, got " + slack.effectiveTensionKg);
  }
  if (Math.abs(Number(slack.actualSlackMeters) - freeBeyondStrokeMeters) > 0.000001) {
    throw new Error("TK-410: the snapshot reports the slack, got " + slack.actualSlackMeters);
  }
  if (!(Number(slack.autoRecoveredMeters) > 0.000001)) throw new Error("TK-410: the reel winds the slack in");
  checks.length = recorded;
}

runSlackLineFightCheck();

// TK-411: on a taut line the drag carries at most its limit whatever the player holds — a 4 kg fish against a 3 kg
// drag takes line with its 1 kg surplus over the drag while the player holds 3 kg; below the limit it does not.
function runDragSlipByFishPullCheck() {
  const DragForce = domainClass("DragForceCalculator", "src/game/domain/fishing/drag_force_calculator.js");
  const frame = (fishOppositionKg) => new DragForce().calculate({
    fishOppositionKg, effectiveRodHoldKg: 3, awayDir: { x: 0, y: -1 }, dragRatio: 0.3, dragLimitKg: 3,
    lineHasReserve: true, lineTaut: true, dragLocked: false, dragSupported: true, targetVelocity: { x: 0, y: -10 },
  });
  const slipping = frame(4);
  if (slipping.shouldSlipDrag !== true) throw new Error("TK-411: a 4 kg fish slips a 3 kg drag while the player holds");
  if (Math.abs(slipping.radialEscapeForceKg - 1) > 0.000001) {
    throw new Error("TK-411: the fish takes line with its surplus over the drag, got " + slipping.radialEscapeForceKg);
  }
  const holding = frame(2.9);
  if (holding.shouldSlipDrag !== false || holding.radialEscapeForceKg !== 0) {
    throw new Error("TK-411: a fish below the drag limit takes no line");
  }
}

runDragSlipByFishPullCheck();

// TK-413: after an overload brings the stress to 50% and the load falls below the limit, the fading stress rolls no
// failure even with a roll that always passes; under the overload it still rolls.
function runFadingStressNoFailureCheck() {
  const Accumulator = domainClass("TackleStressAccumulator", "src/game/domain/fishing/tackle_stress_accumulator.js");
  const accumulator = new Accumulator();
  const config = { stress: { capacity: 1, baseGainPerSecond: 0.45, recoveryPerSecond: 0.35, minStressToRoll: 0.01 },
    failureRoll: { intervalMs: 500, chanceScale: 1 } };
  const rng = { next: () => 0 };
  const neverRolls = { next: () => 1 };
  while (accumulator.getStressRatio() < 0.5) {
    accumulator.update({ effectiveTensionKg: 2, mainTackleLimitKg: 1, dtSec: 0.05, config, rng: neverRolls });
  }
  for (let frame = 0; frame < 20; frame++) {
    const fading = accumulator.update({ effectiveTensionKg: 0, mainTackleLimitKg: 1, dtSec: 0.05, config, rng });
    if (fading.failureTriggered) throw new Error("TK-413: a fading stress without load breaks no tackle");
  }
  let overloadFailure = false;
  for (let frame = 0; frame < 20 && !overloadFailure; frame++) {
    overloadFailure = accumulator.update({ effectiveTensionKg: 2, mainTackleLimitKg: 1, dtSec: 0.05, config, rng })
      .failureTriggered;
  }
  if (!overloadFailure) throw new Error("TK-413: an overloaded tackle still rolls its failure");
}

runFadingStressNoFailureCheck();

// TK-414 (spec 190): a still fish 0.76 m from the shore (inside the 1 m catch zone). Without a pull the line load
// eases to the fish's base; a pull lands the fish after maxSec × weight / tackle with an ease-out load; a release
// ends the landing at once; a weaker drag slips (no victory, no break); a fish heavier than a locked tackle breaks it.
function runLandingModeCheck() {
  const recorded = checks.length;
  const run = ({ fishKg, tackleKg = 1, reelKg = tackleKg, dragRatio = 1, frames = 200, pull, active = false }) => {
    const config = createConfig();
    const equipment = createTestBuild({ rodMaxLoadKg: tackleKg, reelMaxLoadKg: reelKg, lineMaxLoadKg: tackleKg,
      hookMaxLoadKg: tackleKg });
    const fishData = active
      ? createFish({ weightKg: fishKg, basePower: 0.5, baseSpeed: 0.6, forceMultiplier: 0.6, speedMultiplier: 0.6 })
      : createFish({ weightKg: fishKg, basePower: 0.5, baseSpeed: 0, forceMultiplier: 0, speedMultiplier: 0 });
    const cast = createCast({ config, equipment, distanceMeters: 0.8 });
    const fight = createFightService({ config, rng: createRng() });
    fight.startFight(fishData, equipment);
    const debugs = [];
    let debug = null;
    let transition = null;
    for (let frame = 0; frame < frames && !transition; frame++) {
      const dragReady = Number(debug?.dragRatio) >= dragRatio - 0.0001;
      const result = fight.updateFight(1000 / 30, {
        floatEntity: cast.floatEntity, bounds: cast.bounds, waterMetric: cast.waterMetric,
        input: { isPulling: dragReady && pull(frame, debugs), retrieve: false, pointerDown: false,
          dragIncrease: !dragReady, pullDirection: { x: 0, y: 1 } },
        env: {}, net: null, fishData, getRodVirtualPos: () => cast.rodVirtualPos, checkWater: () => true,
      });
      debug = fight.getDiagnostics({ floatEntity: cast.floatEntity, boundaries: cast.bounds, rodPos: cast.rodVirtualPos,
        screenOffset: 0, equipment });
      debug.frame = frame;
      debug.fishY = cast.floatEntity.getPosition().y;
      debugs.push(debug);
      transition = result.transition || null;
    }
    return { debugs, transition };
  };
  const firstLanding = (debugs) => debugs.findIndex((debug) => debug.landingActive === true);

  // Zone ease, then a landing of 0.8 kg on a 1 kg tackle with a locked drag: 2.4 s, the fish frozen.
  let pullFrom = -1;
  const landed = run({ fishKg: 0.8, pull: (frame, debugs) => {
    if (pullFrom < 0 && debugs.length > 30) pullFrom = frame;
    return pullFrom >= 0;
  } });
  const zone = landed.debugs[pullFrom - 1];
  if (!(zone.landingInZone === true && zone.landingActive === false)) throw new Error("TK-414: the fish rests in the zone");
  const baseKg = Number(zone.fishPassiveKg);
  if (!(baseKg > 0 && Math.abs(Number(zone.landingZoneKg) - baseKg) < 0.000001)) {
    throw new Error("TK-414: without a pull the zone load eases to the base " + baseKg + ", got " + zone.landingZoneKg);
  }
  const start = firstLanding(landed.debugs);
  const first = landed.debugs[start];
  if (start !== pullFrom) throw new Error("TK-414: a pull in the zone starts landing at once, frame " + start);
  if (Math.abs(Number(first.landingDurationSec) - 2.4) > 0.000001) {
    throw new Error("TK-414: landing time = 3 s × 0.8 / 1, got " + first.landingDurationSec);
  }
  if (!(Number(first.landingStartKg) >= baseKg - 0.000001 && Number(first.landingStartKg) < 0.8)) {
    throw new Error("TK-414: landing starts at base + hold, got " + first.landingStartKg);
  }
  if (landed.transition?.name !== "victory") throw new Error("TK-414: the fish is landed, got " + landed.transition?.name);
  const landingFrames = landed.debugs.length - 1 - start;
  if (Math.abs(landingFrames - 72) > 1) throw new Error("TK-414: 2.4 s of landing at 30 fps, got " + landingFrames);
  const middle = landed.debugs[start + 36];
  const linearMiddleKg = (Number(first.landingStartKg) + 0.8) / 2;
  if (!(Number(middle.landingLoadKg) > linearMiddleKg + 0.01)) {
    throw new Error("TK-414: the load rises fast first (ease-out), got " + middle.landingLoadKg);
  }
  if (Math.abs(Number(middle.totalTensionKg) - Number(middle.landingLoadKg)) > 0.000001) {
    throw new Error("TK-414: the landing load is the line tension");
  }
  for (let index = start + 2; index < landed.debugs.length; index++) {
    const previous = landed.debugs[index - 1];
    const current = landed.debugs[index];
    if (current.currentStamina !== previous.currentStamina || current.currentExhaustion !== previous.currentExhaustion) {
      throw new Error("TK-414: stamina and exhaustion stand still while landing");
    }
  }

  // A live fish: while it is lifted its behaviour (state, pull) and its own motion stand still.
  const live = run({ fishKg: 0.5, active: true, frames: 120, pull: () => true });
  const liveStart = firstLanding(live.debugs);
  if (liveStart < 0) throw new Error("TK-414: the live fish is landed in the zone");
  for (let index = liveStart + 2; index < live.debugs.length - 1; index++) {
    const previous = live.debugs[index - 1];
    const current = live.debugs[index];
    if (!current.landingActive) break;
    if (current.fishState !== previous.fishState || current.pullMult !== previous.pullMult) {
      throw new Error("TK-414: the fish behaviour stands still while landing (frame " + index + ")");
    }
  }

  // A release ends the landing at once; the next pull starts it anew.
  let releaseFrom = -1;
  const released = run({ fishKg: 0.8, frames: 90, pull: (frame, debugs) => {
    if (releaseFrom < 0 && debugs.length > 50) releaseFrom = frame;
    return releaseFrom < 0 || frame !== releaseFrom;
  } });
  const afterRelease = released.debugs[releaseFrom];
  if (afterRelease.landingActive !== false || Number(afterRelease.landingProgressRatio) !== 0) {
    throw new Error("TK-414: a release ends the landing at once");
  }
  const restart = released.debugs[releaseFrom + 1];
  if (!(restart.landingActive === true && Number(restart.landingElapsedSec) === 0)) {
    throw new Error("TK-414: the next pull starts the landing anew");
  }

  // A 0.5 kg drag (reel 2 kg at 25 %) against a 0.8 kg fish slips: no victory, no break, the fish fights again.
  const slipping = run({ fishKg: 0.8, reelKg: 2, dragRatio: 0.25, frames: 150, pull: () => true });
  const slipped = slipping.debugs.some((debug) => debug.landingReadyReason === "drag_slip");
  if (!slipped || slipping.transition) {
    throw new Error("TK-414: a weaker drag slips and keeps the fight, got " + (slipping.transition?.name || "none"));
  }

  // A 1.2 kg fish on a 1 kg tackle with a locked drag breaks it during the landing.
  const breaking = run({ fishKg: 1.2, frames: 150, pull: () => true });
  if (breaking.transition?.name !== "failed" || breaking.transition?.data?.failure?.failureSource !== "landing_overload") {
    throw new Error("TK-414: a fish heavier than the tackle breaks it, got " + JSON.stringify(breaking.transition?.data));
  }
  checks.length = recorded;
}

runLandingModeCheck();

// TK-415 (spec 190 D1): a fully closed drag weaker than the weakest tackle part still slips at its limit — a 3 kg
// tackle with a 2 kg drag never gathers stress whatever the fish pulls; a 4 kg drag at 100 % holds and stresses it.
function runDragProtectsTackleCheck() {
  const recorded = checks.length;
  const run = (dragMaxKg) => {
    const config = createConfig();
    const equipment = createTestBuild({ rodMaxLoadKg: 3, lineMaxLoadKg: 3, hookMaxLoadKg: 3, reelMaxLoadKg: 6, dragMaxKg });
    const fishData = createFish({ weightKg: 30, basePower: 1, baseSpeed: 0.6, forceMultiplier: 1, speedMultiplier: 0.6 });
    const cast = createCast({ config, equipment, distanceMeters: 12 });
    const fight = createFightService({ config, rng: createRng() });
    fight.startFight(fishData, equipment);
    let peakStress = 0;
    let peakTensionKg = 0;
    let transition = null;
    for (let frame = 0; frame < 150 && !transition; frame++) {
      transition = fight.updateFight(1000 / 30, {
        floatEntity: cast.floatEntity, bounds: cast.bounds, waterMetric: cast.waterMetric,
        input: { isPulling: frame > 40, retrieve: false, pointerDown: false, dragIncrease: true,
          pullDirection: { x: 0, y: 1 } },
        env: {}, net: null, fishData, getRodVirtualPos: () => cast.rodVirtualPos, checkWater: () => true,
      }).transition || null;
      const debug = fight.getDiagnostics({ floatEntity: cast.floatEntity, boundaries: cast.bounds,
        rodPos: cast.rodVirtualPos, screenOffset: 0, equipment });
      peakStress = Math.max(peakStress, Number(debug.stressRatio) || 0);
      peakTensionKg = Math.max(peakTensionKg, Number(debug.effectiveTensionKg) || 0);
    }
    return { peakStress, peakTensionKg, transition };
  };
  const protectedTackle = run(2);
  if (protectedTackle.transition || protectedTackle.peakStress > 0 || protectedTackle.peakTensionKg > 2.000001) {
    throw new Error("TK-415: a 2 kg drag protects a 3 kg tackle, got stress " + protectedTackle.peakStress +
      ", tension " + protectedTackle.peakTensionKg + ", " + (protectedTackle.transition?.name || "none"));
  }
  const heldTackle = run(4);
  if (!(heldTackle.peakStress > 0)) throw new Error("TK-415: a 4 kg drag at 100 % lets a 3 kg tackle be overloaded");
  checks.length = recorded;
}

runDragProtectsTackleCheck();

// TK-419: the shown tension (HUD bar, rod clips) follows a 1 kg step to 90 % within 0.25 s with the game's own
// smoothing (physics.tension, which the root tension no longer shadows).
function runShownTensionResponseCheck() {
  const config = createConfig();
  if ("kgSmoothPerSecond" in (config.tension || {})) throw new Error("TK-419: one smoothing value, in physics.tension");
  const equipment = createTestBuild({ rodMaxLoadKg: 20, reelMaxLoadKg: 20, lineMaxLoadKg: 20, hookMaxLoadKg: 20 });
  const fight = createFightService({ config, rng: createRng() });
  fight.startFight(createFish({ weightKg: 1 }), equipment);
  const tensionConfig = new FightPhysicsConfigAdapter(config).getTensionConfig();
  for (let frame = 0; frame < 15; frame++) {
    fight.tensionMeter.updateTensionFrame({ visibleTensionKg: 1, totalTensionKg: 1, dtSec: 1 / 60, tensionConfig });
  }
  const shownKg = fight.tensionMeter.getTensionKg();
  if (!(shownKg >= 0.9)) throw new Error("TK-419: the shown tension reaches 90 % in 0.25 s, got " + shownKg);
}

runShownTensionResponseCheck();

// TK-418: the bite's slack starts the fight — 3 m of free line beyond a still fish: the line is slack (no tension)
// and the reel winds it in; the DEV switch CONFIG.debug.biteSlackIntoFight false (flag tautLineAtHookSet) starts
// taut as before.
function runBiteSlackIntoFightCheck() {
  const recorded = checks.length;
  const start = (devFlags) => {
    const config = createConfig();
    const equipment = createTestBuild({ rodMaxLoadKg: 20, reelMaxLoadKg: 20, lineMaxLoadKg: 20, hookMaxLoadKg: 20 });
    const fishData = createFish({ weightKg: 1, basePower: 0.5, baseSpeed: 0, forceMultiplier: 0, speedMultiplier: 0 });
    const cast = createCast({ config, equipment, distanceMeters: 12 });
    const fight = createFightService({ config, rng: createRng(), devFlags });
    fight.startFight(fishData, equipment, { biteSlackMeters: 3 });
    const step = () => {
      fight.updateFight(1000 / 30, {
        floatEntity: cast.floatEntity, bounds: cast.bounds, waterMetric: cast.waterMetric,
        input: { isPulling: false, retrieve: false, pointerDown: false, pullDirection: { x: 0, y: 1 } },
        env: {}, net: null, fishData, getRodVirtualPos: () => cast.rodVirtualPos, checkWater: () => true,
      });
      const debug = fight.getDiagnostics({ floatEntity: cast.floatEntity, boundaries: cast.bounds,
        rodPos: cast.rodVirtualPos, screenOffset: 0, equipment });
      return { free: Number(debug.lineReleasedMeters) - Number(debug.lineDistanceMeters), debug };
    };
    return step;
  };
  const slack = start(undefined);
  const first = slack();
  if (!(first.free > 2.5 && first.free <= 3.000001)) throw new Error("TK-418: the fight starts with the bite's slack, free " + first.free + " released " + first.debug.lineReleasedMeters + " distance " + first.debug.lineDistanceMeters + " slack " + first.debug.actualSlackMeters);
  if (!(Number(first.debug.effectiveTensionKg) < 0.000001)) throw new Error("TK-418: the slack line does not pull");
  let later = first;
  for (let frame = 0; frame < 30; frame++) later = slack();
  if (!(later.free < first.free - 0.1)) throw new Error("TK-418: the reel winds the slack in, free " + later.free);
  const taut = start({ isEnabled: (flag) => flag === "tautLineAtHookSet" })();
  if (!(Math.abs(taut.free) < 0.000001)) throw new Error("TK-418: the DEV switch starts taut, free " + taut.free);
  const switchOff = new DevFlagsProvider({ config: { debug: { biteSlackIntoFight: false } } });
  const switchOn = new DevFlagsProvider({ config: { debug: { biteSlackIntoFight: true } } });
  if (switchOff.isEnabled("tautLineAtHookSet") !== true || switchOn.isEnabled("tautLineAtHookSet") !== false) {
    throw new Error("TK-418: CONFIG.debug.biteSlackIntoFight false selects the old taut start");
  }
  checks.length = recorded;
}

runBiteSlackIntoFightCheck();

// Spec 191 (TK-420): the fish comes off the hook — the chance per roll, the idle wait, GOD MODE and a real fight.
// Silent (throws on failure) so the reported check list stays the behavior reference.
function runHookEscapeCheck() {
  const recorded = checks.length;
  const near = (value, expected, message) => {
    if (!(Math.abs(Number(value) - expected) < 0.000001)) throw new Error("TK-420: " + message + ": " + value + " != " + expected);
  };
  const config = createConfig();
  const escapeConfig = config.fightPhysicsConfig.getHookEscapeConfig();
  const Calculator = domainClass("HookEscapeChanceCalculator", "src/game/domain/fishing/hook_escape_chance_calculator.js");
  const calculator = new Calculator();
  const chance = (overrides) => calculator.calculate({ idleSec: 0, tensionKg: 1, weakestLimitKg: 2, fishWeightKg: 1,
    hookLimitKg: 4, hookQuality: 1, config: escapeConfig, ...overrides });
  near(chance({ idleSec: 4.99 }), 0, "no idle chance before 5 s");
  near(chance({ idleSec: 5 }), 0.1, "idle chance after 5 s");
  near(chance({ tensionKg: 2.5 }), 0.01 + 0.01 * 2, "overload 25 % over the weakest part");
  near(chance({ idleSec: 5, tensionKg: 2.5 }), 1 - 0.9 * 0.97, "idle and overload together");
  near(chance({ idleSec: 5, fishWeightKg: 5 }), 0.1 * 1.25, "a fish heavier than the hook");
  near(chance({ idleSec: 5, hookQuality: 10 }), 0.1 * 0.3, "the best hook");
  near(chance({ idleSec: 5, hookQuality: 5.5 }), 0.1 * 0.65, "a middle hook");

  const Process = domainClass("HookEscapeProcess", "src/game/application/fishing/hook_escape_process.js");
  const Hook = domainClass("Hook", "src/game/domain/tackle/hook.js");
  const hook = new Hook({ maxLoadKg: 4, quality: 1 });
  const sequence = (devFlags) => {
    const process = new Process({ rng: { next: () => 0.05 }, physicsConfig: config.fightPhysicsConfig, devFlags });
    process.reset();
    return (pullHeld, steps, extra = {}) => {
      for (let step = 1; step <= steps; step++) {
        if (process.update({ dtMs: 50, control: { pullHeld, slackLine: false }, landingActive: false, tensionKg: 1,
          weakestLimitKg: 2, fishWeightKg: 1, hook, ...extra })) return { escapedAt: step, process };
      }
      return { escapedAt: null, process };
    };
  };
  const idle = sequence(createDevFlags())(false, 200);
  if (idle.escapedAt !== 100) throw new Error("TK-420: idle escapes at the 5 s roll, step " + idle.escapedAt);

  // TK-420.1: the config record is built once per roll, not every fight step (no per-frame allocation).
  const real = config.fightPhysicsConfig;
  let configReads = 0;
  const countingConfig = {
    getMaxDtMs: () => real.getMaxDtMs(),
    getHookEscapeCheckIntervalSec: () => real.getHookEscapeCheckIntervalSec(),
    getHookEscapeConfig: () => {
      configReads += 1;
      return real.getHookEscapeConfig();
    },
  };
  const counted = new Process({ rng: { next: () => 0.99 }, physicsConfig: countingConfig, devFlags: createDevFlags() });
  counted.reset();
  for (let step = 0; step < 200; step++) {
    counted.update({ dtMs: 50, control: { pullHeld: false, slackLine: false }, landingActive: false, tensionKg: 1,
      weakestLimitKg: 2, fishWeightKg: 1, hook });
  }
  if (configReads !== 10) throw new Error("TK-420.1: 200 steps of 50 ms read the config once per roll (10), not " + configReads);
  const pulling = sequence(createDevFlags())(true, 400);
  if (pulling.escapedAt !== null || pulling.process.getDiagnostics().rolls !== 0) {
    throw new Error("TK-420: a pull on a taut line rolls nothing");
  }
  const godMode = sequence({ isEnabled: (flag) => flag === "noHookEscape" })(false, 400, { tensionKg: 6 });
  if (godMode.escapedAt !== null || godMode.process.getDiagnostics().rolls !== 0) {
    throw new Error("TK-420: GOD MODE noHookEscape — no escape and no roll, even overloaded");
  }
  const landing = sequence(createDevFlags())(false, 400, { landingActive: true });
  if (landing.escapedAt !== null) throw new Error("TK-420: no escape while landing");
  const godReader = new GameplayOverrideReader({ debug: { godMode: { enabled: true, noHookEscape: true } } });
  if (new DevFlagsProvider({ config: {}, godModeSource: () => godReader }).isEnabled("noHookEscape") !== true) {
    throw new Error("TK-420: the GOD MODE switch reaches the noHookEscape flag");
  }

  // A real fight: the player never pulls — the fish comes off at the 5 s roll; with GOD MODE it stays on.
  const fightUntilEscape = (devFlags) => {
    const fightConfig = createConfig();
    const equipment = createTestBuild({ rodMaxLoadKg: 20, reelMaxLoadKg: 20, lineMaxLoadKg: 20, hookMaxLoadKg: 20 });
    const fishData = createFish({ weightKg: 1, basePower: 0.5, baseSpeed: 0, forceMultiplier: 0, speedMultiplier: 0 });
    const cast = createCast({ config: fightConfig, equipment, distanceMeters: 12 });
    const fight = createFightService({ config: fightConfig, rng: createRng(), devFlags, hookEscapeRng: { next: () => 0.05 } });
    fight.startFight(fishData, equipment);
    for (let frame = 1; frame <= 240; frame++) {
      const result = fight.updateFight(1000 / 30, {
        floatEntity: cast.floatEntity, bounds: cast.bounds, waterMetric: cast.waterMetric,
        input: { isPulling: false, retrieve: false, pointerDown: false, pullDirection: { x: 0, y: 1 } },
        env: {}, net: null, fishData, getRodVirtualPos: () => cast.rodVirtualPos, checkWater: () => true,
      });
      if (result.transition) return { frame, transition: result.transition };
    }
    return { frame: null, transition: null };
  };
  const escaped = fightUntilEscape(undefined);
  if (escaped.transition?.name !== "failed" || escaped.transition.data?.reason !== "hook_escape" ||
    !(escaped.frame >= 149 && escaped.frame <= 152)) {
    throw new Error("TK-420: an idle fight ends with hook_escape at ~5 s, frame " + escaped.frame + " " +
      JSON.stringify(escaped.transition?.data?.reason));
  }
  const kept = fightUntilEscape({ isEnabled: (flag) => flag === "noHookEscape" });
  if (kept.transition !== null) throw new Error("TK-420: GOD MODE keeps the fish on the hook");
  checks.length = recorded;
}

runHookEscapeCheck();

// TK-425: rod stroke distance accounts for the whole player step (beforePull -> afterControl, so lateral rodControl
// moving the fish farther returns stroke credit instead of drifting toward max_distance_reached on a pole), and
// GOD MODE pole virtual reel recovery frees rod stroke credit too (TK-364).
function runRodControlStrokeSyncCheck() {
  const recorded = checks.length;
  const makePoleEquipment = (lineLengthMeters = 5) => ({
    rod: hydrate("rods", "rod_test_float", { instanceId: "tk425_rod", lengthMeters: 5, maxLoadKg: 10, holdTensionRatio: 1 }),
    reel: null,
    line: hydrate("lines", "line_test_1", { instanceId: "tk425_line", lengthMeters: lineLengthMeters, maxLoadKg: 10 }),
    hook: hydrate("hooks", "hook_basic", { instanceId: "tk425_hook", maxLoadKg: 10 }),
    float: hydrate("floats", Object.keys(ITEM_DB.floats)[0], { instanceId: "tk425_float" }),
    bait: hydrate("baits", Object.keys(ITEM_DB.baits)[0], { instanceId: "tk425_bait" }),
  });
  const fishData = createFish({ weightKg: 0.5, basePower: 0.5, baseSpeed: 0, forceMultiplier: 0, speedMultiplier: 0 });
  const diag = (fight, cast, equipment) => fight.getDiagnostics({
    floatEntity: cast.floatEntity, boundaries: cast.bounds, rodPos: cast.rodVirtualPos, screenOffset: 0, equipment,
  });

  // 1. Lateral rodControl moving a fish away from the rod tip returns won stroke distance.
  const config = createConfig();
  const equipment = makePoleEquipment(5);
  const cast = createCast({ config, equipment, distanceMeters: 3.5 });
  const fight = createFightService({ config, rng: createRng(), hookEscapeRng: { next: () => 0.99 } });
  fight.startFight(fishData, equipment);
  for (let frame = 0; frame < 30; frame++) {
    fight.updateFight(1000 / 30, {
      floatEntity: cast.floatEntity, bounds: cast.bounds, waterMetric: cast.waterMetric,
      input: { isPulling: true, retrieve: false, pointerDown: false, pullDirection: { x: 0, y: 1 } },
      env: {}, net: null, fishData, getRodVirtualPos: () => cast.rodVirtualPos, checkWater: () => true,
    });
  }
  const beforeCtrl = diag(fight, cast, equipment);
  const beforeDist = Number(beforeCtrl.lineDistanceMeters) || 0;
  const beforeWon = Number(beforeCtrl.rodStrokeWonMeters) || 0;
  if (!(beforeWon > 0.3)) {
    throw new Error("TK-425: pole pull must build won stroke distance first, got " + beforeWon);
  }
  for (let frame = 0; frame < 30; frame++) {
    fight.updateFight(1000 / 30, {
      floatEntity: cast.floatEntity, bounds: cast.bounds, waterMetric: cast.waterMetric,
      input: { isPulling: false, retrieve: false, pointerDown: false, rodControlActive: true,
        rodControlDirectionX: 1, rodControlInputRatio: 1, pullDirection: { x: 0, y: 1 } },
      env: {}, net: null, fishData, getRodVirtualPos: () => cast.rodVirtualPos, checkWater: () => true,
    });
  }
  const afterCtrl = diag(fight, cast, equipment);
  const afterDist = Number(afterCtrl.lineDistanceMeters) || 0;
  const afterWon = Number(afterCtrl.rodStrokeWonMeters) || 0;
  const distIncrease = afterDist - beforeDist;
  const wonReturn = beforeWon - afterWon;
  if (!(distIncrease > 0.05)) {
    throw new Error("TK-425: lateral rodControl should increase distance from rod tip, delta " + distIncrease);
  }
  if (!(wonReturn >= distIncrease * 0.8)) {
    throw new Error("TK-425: lateral rodControl distance increase must return rod stroke credit (dist +" +
      distIncrease.toFixed(4) + "m, stroke returned " + wonReturn.toFixed(4) + "m)");
  }

  // 2. GOD MODE pole with virtual line beyond base line length recovers stroke credit and lands the fish.
  const godConfig = createConfig();
  const godEquip = makePoleEquipment(5);
  const godCast = createCast({ config: godConfig, equipment: godEquip, distanceMeters: 4.5 });
  const ppm = godConfig.fightPhysicsConfig.getPixelsPerMeter() || 50;
  godCast.floatEntity.setPosition(godCast.rodVirtualPos.x, godCast.rodVirtualPos.y - 8 * ppm);
  const godFight = createFightService({ config: godConfig, rng: createRng(),
    devFlags: { isEnabled: (flag) => flag === "noLineBreak" }, hookEscapeRng: { next: () => 0.99 } });
  godFight.startFight(fishData, godEquip);
  let transition = null;
  for (let frame = 0; frame < 450 && !transition; frame++) {
    transition = godFight.updateFight(1000 / 30, {
      floatEntity: godCast.floatEntity, bounds: godCast.bounds, waterMetric: godCast.waterMetric,
      input: { isPulling: true, retrieve: false, pointerDown: false, pullDirection: { x: 0, y: 1 } },
      env: {}, net: null, fishData, getRodVirtualPos: () => godCast.rodVirtualPos, checkWater: () => true,
    }).transition || null;
  }
  if (transition?.name !== "victory") {
    const end = diag(godFight, godCast, godEquip);
    throw new Error("TK-425: GOD MODE pole virtual reel frees rod stroke so far fish lands (dist " +
      end.lineDistanceMeters + "m, won " + end.rodStrokeWonMeters + "/" + end.rodStrokeCapacityMeters +
      ", blocked " + end.rodPullBlockedReason + ")");
  }
  checks.length = recorded;
}

runRodControlStrokeSyncCheck();

// TK-421: how much a fight step allocates — V8's sampling heap profiler (utils/testing/core/allocation_meter.js) on
// the production fight composition (no DEV snapshot; the config adapter cached as in the game). The budgets are the
// measured state + 5–6 % (runs differ by 1–2 %), lowered with each stage of spec 192: ~130 KB per step at TK-421,
// ~82 / 91 / 85 KB after stage A (TK-422), ~33 / 36 / 34 KB after stage B (TK-423), ~13.3 / 15.6 / 12.4 KB after
// stage C (TK-424: remaining resolvers, stamina calculators, input composer, fish behavior, catch/force services;
// what remains is V8 float64 HeapNumber boxing across ~45 modules, no per-step JS objects).
// On failure it names the allocating functions. Silent (throws) so the reported check list stays the reference.
const FIGHT_ALLOCATION_BUDGET_BYTES_PER_STEP = { idle: 14800, pull: 17400, landing: 13900 };

function runFightAllocationCheck() {
  const recorded = checks.length;
  const meter = new AllocationMeter();
  const scenario = ({ fishKg, distanceMeters, active, tackleKg }) => {
    const config = createConfig();
    const equipment = createTestBuild({ rodMaxLoadKg: tackleKg, reelMaxLoadKg: tackleKg, lineMaxLoadKg: tackleKg,
      hookMaxLoadKg: tackleKg, dragMaxKg: tackleKg });
    const fishData = active
      ? createFish({ weightKg: fishKg, basePower: 0.5, baseSpeed: 0.6, forceMultiplier: 0.6, speedMultiplier: 0.6 })
      : createFish({ weightKg: fishKg, basePower: 0.5, baseSpeed: 0, forceMultiplier: 0, speedMultiplier: 0 });
    const cast = createCast({ config, equipment, distanceMeters });
    return { config, equipment, fishData, cast };
  };
  const run = ({ name, fishKg, distanceMeters, pull, active = true, tackleKg = 20, diagnostics = false, steps = 0 }) => {
    const { config, equipment, fishData, cast } = scenario({ fishKg, distanceMeters, active, tackleKg });
    const fight = createFightService({ config, rng: createRng(), fightDiagnostics: diagnostics,
      hookEscapeRng: { next: () => 0.99 } });
    fight.startFight(fishData, equipment);
    // One input and one context for every step: the check's own loop allocates nothing per step.
    const input = { isPulling: false, retrieve: false, pointerDown: false, dragIncrease: true,
      pullDirection: { x: 0, y: 1 } };
    const getRodVirtualPos = () => cast.rodVirtualPos;
    const context = { floatEntity: cast.floatEntity, bounds: cast.bounds, waterMetric: cast.waterMetric, input, env: {},
      net: null, fishData, getRodVirtualPos, checkWater: () => true };
    let ended = null;
    let landingSteps = 0;
    const step = (frame) => {
      input.isPulling = pull(frame);
      const outcome = fight.updateFight(1000 / 30, context);
      if (outcome.transition && ended === null) ended = outcome.transition.name + " " + outcome.transition.data?.reason;
      if (diagnostics && fight.getDiagnostics({ floatEntity: cast.floatEntity, boundaries: cast.bounds,
        rodPos: cast.rodVirtualPos, screenOffset: 0, equipment }).landingActive === true) landingSteps += 1;
    };
    if (diagnostics) {
      for (let frame = 0; frame < steps; frame++) step(frame);
      return { ended, landingSteps };
    }
    const result = meter.measure({ steps: 1000, samplingInterval: 2048, step });
    if (ended !== null) throw new Error("TK-421: the " + name + " fight runs through the measurement, ended " + ended);
    const budget = FIGHT_ALLOCATION_BUDGET_BYTES_PER_STEP[name];
    if (!(result.sourceBytesPerStep <= budget)) {
      throw new Error("TK-421: a " + name + " fight step allocates " + Math.round(result.sourceBytesPerStep) +
        " B, budget " + budget + " B; the largest: " + result.sites.slice(0, 8)
        .map((site) => site.site + " " + Math.round(site.bytesPerStep) + " B").join("; "));
    }
    return result;
  };
  const scenarios = [
    { name: "idle", fishKg: 1, distanceMeters: 12, pull: () => false },
    { name: "pull", fishKg: 14, distanceMeters: 20, pull: (frame) => frame % 70 < 50 },
    // Landing: a still 0.8 kg fish in the catch zone on a 1 kg tackle (lands after 3 s × 0.8 / 1 = 2.4 s), lifted for
    // 2 s and let go, again and again — it never lands.
    { name: "landing", fishKg: 0.8, distanceMeters: 0.8, active: false, tackleKg: 1, pull: (frame) => frame % 70 < 60 },
  ];
  // The landing scenario does land: the same fight with the DEV snapshot shows the landing mode most of the time.
  const landing = run({ ...scenarios[2], diagnostics: true, steps: 700 });
  if (landing.ended !== null || !(landing.landingSteps > 400)) {
    throw new Error("TK-421: the landing scenario lands (" + landing.landingSteps + " of 700 steps, ended " +
      landing.ended + ")");
  }
  for (const options of scenarios) run(options);
  meter.disconnect();
  runFightRecordContractCheck(scenario);
  checks.length = recorded;
}

// Spec 192: a fight producer returns its own record, rewritten every step — and nothing keeps it across steps. The
// weakest part is one record for every call; the DEV snapshot of a step is a copy that the next step leaves as it was
// (a snapshot that held a producer's record would change with it).
function runFightRecordContractCheck(scenario) {
  const { config, equipment, fishData, cast } = scenario({ fishKg: 1, distanceMeters: 12, active: true, tackleKg: 20 });
  const fight = createFightService({ config, rng: createRng(), hookEscapeRng: { next: () => 0.99 } });
  fight.startFight(fishData, equipment);
  const context = { floatEntity: cast.floatEntity, bounds: cast.bounds, waterMetric: cast.waterMetric,
    input: { isPulling: true, retrieve: false, pointerDown: false, dragIncrease: true, pullDirection: { x: 0, y: 1 } },
    env: {}, net: null, fishData, getRodVirtualPos: () => cast.rodVirtualPos, checkWater: () => true };
  const snapshot = () => fight.getDiagnostics({ floatEntity: cast.floatEntity, boundaries: cast.bounds,
    rodPos: cast.rodVirtualPos, screenOffset: 0, equipment });
  for (let frame = 0; frame < 30; frame++) fight.updateFight(1000 / 30, context);
  const weakest = fight.tensionMeter.getWeakestTackleLimitFrame();
  if (fight.tensionMeter.getWeakestTackleLimitFrame() !== weakest) {
    throw new Error("spec 192: the weakest tackle part is the resolver's one record, not a new one per call");
  }
  const LineSystemCls = domainClass("LineSystem", "src/game/domain/fishing/line_system.js");
  const lineSys = new LineSystemCls({ rod: equipment.rod, reel: equipment.reel, config });
  const lineState = lineSys.getState();
  if (lineSys.getState() !== lineState) {
    throw new Error("spec 192: LineSystem.getState() returns its own record, not a new one per call");
  }
  const lineStateCopy = {};
  if (lineSys.getState(lineStateCopy) !== lineStateCopy || lineStateCopy === lineState) {
    throw new Error("spec 192: LineSystem.getState(out) writes into the caller's record");
  }
  const DragCalc = domainClass("DragForceCalculator", "src/game/domain/fishing/drag_force_calculator.js");
  const dragCalc = new DragCalc();
  const dragRec = dragCalc.calculate({ fishOppositionKg: 4, dragLimitKg: 3, dragRatio: 0.5 });
  if (dragCalc.calculate({ fishOppositionKg: 5, dragLimitKg: 3, dragRatio: 0.5 }) !== dragRec) {
    throw new Error("spec 192: DragForceCalculator.calculate() returns its own record, not a new one per call");
  }
  const StressAcc = domainClass("TackleStressAccumulator", "src/game/domain/fishing/tackle_stress_accumulator.js");
  const stressAcc = new StressAcc();
  const stressRec = stressAcc.update({ effectiveTensionKg: 2, mainTackleLimitKg: 4, dtSec: 0.033 });
  if (stressAcc.update({ effectiveTensionKg: 2, mainTackleLimitKg: 4, dtSec: 0.033 }) !== stressRec) {
    throw new Error("spec 192: TackleStressAccumulator.update() returns its own record, not a new one per call");
  }
  const FailureSel = domainClass("TackleFailureSelector", "src/game/domain/fishing/tackle_failure_selector.js");
  const failureSel = new FailureSel();
  const failureRec = failureSel.select({ lineMaxLoadKg: 4, rodMaxLoadKg: 5 });
  if (failureSel.select({ lineMaxLoadKg: 4, rodMaxLoadKg: 5 }) !== failureRec) {
    throw new Error("spec 192: TackleFailureSelector.select() returns its own record, not a new one per call");
  }
  const TensionCalc = domainClass("LineTensionCalculator", "src/game/domain/fishing/line_tension_calculator.js");
  const tensionCalc = new TensionCalc();
  const tensionRec = tensionCalc.calculate({ totalTensionKg: 3, dragLimitKg: 5, lineHasReserve: true });
  if (tensionCalc.calculate({ totalTensionKg: 3, dragLimitKg: 5, lineHasReserve: true }) !== tensionRec) {
    throw new Error("spec 192: LineTensionCalculator.calculate() returns its own record, not a new one per call");
  }
  const DebuffCalc = domainClass("EnduranceMovementDebuffCalculator", "src/game/domain/fishing/endurance/endurance_movement_debuff_calculator.js");
  const debuffCalc = new DebuffCalc();
  const debuffCfg = { enabled: true, direction: { enabled: true, exhaustedRadialRange: [-0.2, 0.4] },
    behaviorWeights: { enabled: true, multipliersAtZeroEndurance: { dash: 0.4 } } };
  const debuffRec = debuffCalc.calculate({ phase: "exhaustion", currentExhaustion: 50, maxEndurance: 100, config: debuffCfg });
  const debuffRange = debuffRec.radialRangeOverride;
  const debuffRec2 = debuffCalc.calculate({ phase: "exhaustion", currentExhaustion: 40, maxEndurance: 100, config: debuffCfg });
  if (debuffRec2 !== debuffRec || debuffRec2.radialRangeOverride !== debuffRange || !debuffRec2.active) {
    throw new Error("TK-424.1: EnduranceMovementDebuffCalculator reuses its active record and range in exhaustion");
  }
  const LineRecStage = domainClass("FightLineRecoveryStage", "src/game/application/fishing/fight_line_recovery_stage.js");
  const lineRecStage = new LineRecStage({
    physicsConfig: { getReelHoldConfig: () => ({ enabled: true, delayMs: 500, requireRodStrokeFull: false }) },
    recoverableLineCalculator: null, lineConstraint: null,
  });
  lineRecStage.updateHoldReelRecovery({
    dtMs: 300, isPullMode: true, hasReel: true,
    reel: { getEffectiveMaxLoadKg: () => 10, getRetrieveSpeedMetersPerSec: () => 2 },
    rodPullResult: { active: true, rodStrokeRatio: 1 },
    tensionPreview: { rawTensionKg: 2, shouldSlipDrag: false },
    dragContext: { effectiveDragLimitKg: 8, dragLocked: false },
    lineState: { releasedMeters: 10, distanceMeters: 8 },
  });
  if (!(lineRecStage.holdReelRecoverState.timerMs >= 300)) {
    throw new Error("TK-424.1: FightLineRecoveryStage accumulates holdReelRecover timer");
  }
  lineRecStage.reset();
  if (lineRecStage.holdReelRecoverState.timerMs !== 0 || lineRecStage.holdReelRecoverState.active !== false) {
    throw new Error("TK-424.1: FightLineRecoveryStage.reset() clears holdReelRecover timer and state");
  }
  const first = snapshot();
  const firstText = JSON.stringify(first);
  for (let frame = 0; frame < 10; frame++) fight.updateFight(1000 / 30, context);
  const later = JSON.stringify(snapshot());
  if (later === firstText) throw new Error("spec 192: the fight moved between the snapshots");
  if (JSON.stringify(first) !== firstText) {
    throw new Error("spec 192: a DEV snapshot keeps a producer's record — it changed with the later steps");
  }
}

runFightAllocationCheck();

function runFightScenario({
  name,
  equipment,
  fishData,
  startDistanceMeters,
  frames = 240,
  checkWater = () => true,
  closeDrag = false,
  requireHold = true,
  requirePlayerTension = true,
  releaseAfterDragSlip = false,
}) {
  const config = createConfig();
  const rng = createRng();
  const cast = createCast({ config, equipment, distanceMeters: startDistanceMeters });
  const fight = createFightService({ config, rng });
  fight.startFight(fishData, equipment);

  let transition = null;
  let peakLineStress = 0;
  let peakTotalTension = 0;
  let sawHold = false;
  let sawPlayerTension = false;
  let sawFishTension = false;
  let sawMovement = false;
  let sawBlockedMovement = false;
  let lastDebug = null;
  let transitionFrame = null;

  for (let frame = 0; frame < frames; frame++) {
    const result = fight.updateFight(1000 / 30, {
      floatEntity: cast.floatEntity,
      bounds: cast.bounds,
      waterMetric: cast.waterMetric,
      input: {
        // Spec 190 D8: after a drag slip the landing restarts only once the player lets go.
        isPulling: !(releaseAfterDragSlip && lastDebug?.landingReadyReason === "drag_slip"),
        retrieve: false,
        pointerDown: false,
        dragIncrease: closeDrag,
        pullDirection: { x: 0, y: 1 },
      },
      env: {},
      net: null,
      fishData,
      getRodVirtualPos: () => cast.rodVirtualPos,
      checkWater,
    });

    lastDebug = fight.getDiagnostics({
      floatEntity: cast.floatEntity,
      boundaries: cast.bounds,
      rodPos: cast.rodVirtualPos,
      screenOffset: 0,
      equipment,
    });
    peakLineStress = Math.max(peakLineStress, Number(lastDebug.lineStressRatio) || 0);
    peakTotalTension = Math.max(peakTotalTension, Number(lastDebug.totalTensionKg) || 0);
    sawHold ||= (Number(lastDebug.activeRodPullForceKg) || 0) > 0;
    sawPlayerTension ||= (Number(lastDebug.playerHoldTensionKg) || 0) > 0;
    sawFishTension ||= (Number(lastDebug.fishTensionKg) || 0) > 0;
    sawMovement ||= (Number(lastDebug.fishRetrieveAppliedMoveMeters) || 0) > 0;
    sawBlockedMovement ||= lastDebug.fishRetrieveMovementBlocked === true;

    if (result.transition) {
      transition = result.transition;
      transitionFrame = frame;
      break;
    }
  }

  if (requireHold) {
    assert(sawHold, name + ": rod hold produces force");
  }
  if (requirePlayerTension) {
    assert(sawPlayerTension, name + ": hold contributes player tension");
  }
  assert(
    sawFishTension || peakTotalTension > 0,
    name + ": fight produces blocked-force or player-hold tension",
  );

  return {
    name,
    transition,
    peakLineStress,
    peakTotalTension,
    sawMovement,
    sawBlockedMovement,
    lastDebug,
    transitionFrame,
  };
}

const victory = runFightScenario({
  name: "victory",
  equipment: createTestBuild({
    rodMaxLoadKg: 20,
    reelMaxLoadKg: 20,
    lineMaxLoadKg: 20,
    hookMaxLoadKg: 20,
  }),
  fishData: createFish({
    weightKg: 0.25,
    basePower: 0.5,
    baseSpeed: 0.8,
    forceMultiplier: 0.5,
    speedMultiplier: 0.8,
  }),
  startDistanceMeters: 1.8,
  frames: 240,
  closeDrag: true,
});
assert(
  victory.transition?.name === "victory",
  "easy fish reaches victory through full fight update cycle"
    + " (last distance "
    + Number(victory.lastDebug?.lineDistanceMeters || 0).toFixed(3)
    + "m, transition "
    + (victory.transition?.name || "none")
    + "/"
    + (victory.transition?.data?.reason || "no_reason")
    + ", landing="
    + Number(victory.lastDebug?.landingLoadKg || 0).toFixed(3)
    + "/"
    + Number(victory.lastDebug?.landingFullKg || 0).toFixed(3)
    + ", landingActive="
    + victory.lastDebug?.landingActive
    + ", landingInZone="
    + victory.lastDebug?.landingInZone
    + ", totalTension="
    + Number(victory.lastDebug?.totalTensionKg || 0).toFixed(3)
    + ")",
);
assert(victory.sawMovement, "easy fish physically moves toward player during hold");
assert(victory.peakLineStress < 1, "easy fish stays under line break stress");

const lightLanding = runFightScenario({
  name: "light_landing_lift",
  equipment: createTestBuild({
    rodMaxLoadKg: 1,
    reelMaxLoadKg: 1,
    lineMaxLoadKg: 1,
    hookMaxLoadKg: 1,
  }),
  fishData: createFish({
    weightKg: 0.1,
    basePower: 0.5,
    baseSpeed: 0,
    forceMultiplier: 0,
    speedMultiplier: 0,
  }),
  startDistanceMeters: 0.8,
  frames: 240,
  closeDrag: true,
  requirePlayerTension: false,
  releaseAfterDragSlip: true,
});
const heavyLanding = runFightScenario({
  name: "heavy_landing_lift",
  equipment: createTestBuild({
    rodMaxLoadKg: 1,
    reelMaxLoadKg: 1,
    lineMaxLoadKg: 1,
    hookMaxLoadKg: 1,
  }),
  fishData: createFish({
    weightKg: 0.9,
    basePower: 0.5,
    baseSpeed: 0,
    forceMultiplier: 0,
    speedMultiplier: 0,
  }),
  startDistanceMeters: 0.8,
  frames: 240,
  closeDrag: true,
  requirePlayerTension: false,
  releaseAfterDragSlip: true,
});
const landingState = (scenario) => " (" + (scenario.transition?.name || "none") + ", zone=" +
  scenario.lastDebug?.landingInZone + ", active=" + scenario.lastDebug?.landingActive + ", reason=" +
  scenario.lastDebug?.landingReadyReason + ", end=" + scenario.lastDebug?.landingEndReason + ", load=" +
  Number(scenario.lastDebug?.landingLoadKg || 0).toFixed(3) + ", shore=" +
  Number(scenario.lastDebug?.shoreLandingDistanceMeters || 0).toFixed(3) + ", drag=" +
  Number(scenario.lastDebug?.dragLimitKg || 0).toFixed(3) + "/" + Number(scenario.lastDebug?.dragRatio || 0).toFixed(3) +
  ", frame=" + scenario.transitionFrame + ")";
assert(
  lightLanding.transition?.name === "victory",
  "light fish reaches victory through landing lift" + landingState(lightLanding),
);
assert(
  heavyLanding.transition?.name === "victory",
  "near-limit fish can still reach victory through landing lift",
);
assert(
  lightLanding.transitionFrame < heavyLanding.transitionFrame,
  "near-limit fish takes longer to land than light fish",
);

const breakCase = runFightScenario({
  name: "line_break",
  equipment: createTestBuild({
    rodMaxLoadKg: 3,
    reelMaxLoadKg: 3,
    lineMaxLoadKg: 0.8,
    hookMaxLoadKg: 3,
    reelHasDrag: false,
  }),
  fishData: createFish({
    weightKg: 1,
    basePower: 3,
    baseSpeed: 0,
    forceMultiplier: 1.0,
    speedMultiplier: 0,
  }),
  startDistanceMeters: 5,
  frames: 90,
  checkWater: () => false,
  requireHold: false,
  requirePlayerTension: false,
});
assert(
  breakCase.peakTotalTension >= 0.8,
  "fish-pressure overload scenario exceeds line load"
    + " (peak="
    + Number(breakCase.peakTotalTension || 0).toFixed(4)
    + ", transition="
    + (breakCase.transition?.name || "none")
    + "/"
    + (breakCase.transition?.data?.reason || "no_reason")
    + ")",
);
assert(breakCase.transition?.name === "failed", "fish-pressure overload scenario fails");
assert(breakCase.transition?.data?.reason === "line", "fish-pressure overload scenario breaks the line");

// Deterministic stand-in for the platform high-resolution clock bootstrap injects (pipeline step durations).
function createStepClock() {
  let ticks = 0;
  return () => (ticks += 0.25);
}

// FightService from the production fishing composition; only casting is unused by the fight scenarios.
function createFightService({ config, rng, fightDiagnostics = true, devFlags = undefined, hookEscapeRng = null }) {
  return composeProductionFishingServices({
    config,
    rng,
    devFlags,
    hookEscapeRng,
    clock: { now: 1000 },
    equipmentRules: null,
    baitRules: null,
    getRodVirtualPos: () => null,
    getDynamicBounds: () => null,
    getWaterMetric: () => null,
    fightDiagnosticsBuilder: fightDiagnostics ? new FightDiagnosticsSnapshotBuilder() : null,
  }).fightService;
}

// Every value of the production fight frame equals the same key of the full DEV diagnostics at the same moment.
// Silent per frame (throws on the first difference) so the reported check list stays the behavior reference.
function assertFightFrameMatchesDiagnostics(fight, frameIndex) {
  const diagnostics = fight.tensionMeter.getDiagnostics();
  const frame = fight.tensionMeter.getFightFrame();
  for (const key of Object.keys(frame)) {
    if (!Object.is(frame[key], diagnostics[key])) {
      throw new Error("fight frame " + key + " differs from diagnostics at frame " + frameIndex);
    }
  }
}

function runLongFightUntilTransition({ equipment, fishData, startDistanceMeters, frames, checkWater = () => true, closeDrag = true }) {
  const config = createConfig();
  const cast = createCast({ config, equipment, distanceMeters: startDistanceMeters });
  const fight = createFightService({ config, rng: createRng() });
  fight.startFight(fishData, equipment);
  const phases = new Set();
  let debuffFrame = null;
  let peakEnduranceDrain = 0;
  let transition = null;
  let lastDebug = null;
  for (let frame = 0; frame < frames; frame++) {
    const result = fight.updateFight(1000 / 30, {
      floatEntity: cast.floatEntity,
      bounds: cast.bounds,
      waterMetric: cast.waterMetric,
      input: {
        isPulling: true,
        retrieve: false,
        pointerDown: false,
        dragIncrease: closeDrag,
        pullDirection: { x: 0, y: 1 },
      },
      env: {},
      net: null,
      fishData,
      getRodVirtualPos: () => cast.rodVirtualPos,
      checkWater,
    });
    lastDebug = fight.getDiagnostics({
      floatEntity: cast.floatEntity,
      boundaries: cast.bounds,
      rodPos: cast.rodVirtualPos,
      screenOffset: 0,
      equipment,
    });
    assertFightFrameMatchesDiagnostics(fight, frame);
    phases.add(lastDebug.staminaPhase);
    peakEnduranceDrain = Math.max(peakEnduranceDrain, Number(lastDebug.enduranceTotalDrain) || 0);
    if (debuffFrame === null && lastDebug.enduranceMovementDebuffActive === true) {
      debuffFrame = { ...lastDebug };
    }
    if (result.transition) {
      transition = result.transition;
      break;
    }
  }
  return { phases, debuffFrame, peakEnduranceDrain, transition, lastDebug };
}

// Production composes fights without the DEV snapshot: the fight frames, step results and outcome are identical.
// Silent: the helpers it reuses record their own assertions, which are removed again to keep the reported list.
function runFightFrameModeParityCheck() {
  const recorded = checks.length;
  const run = (fightDiagnostics) => {
    const equipment = createTestBuild({ rodMaxLoadKg: 50, reelMaxLoadKg: 50, lineMaxLoadKg: 50, hookMaxLoadKg: 50 });
    const fishData = createFish({ weightKg: 2, basePower: 1.5, baseSpeed: 1, forceMultiplier: 1, speedMultiplier: 1 });
    const config = createConfig();
    const cast = createCast({ config, equipment, distanceMeters: 15 });
    const fight = createFightService({ config, rng: createRng(), fightDiagnostics });
    fight.startFight(fishData, equipment);
    const trace = [];
    for (let frame = 0; frame < 900; frame++) {
      const result = fight.updateFight(1000 / 30, {
        floatEntity: cast.floatEntity,
        bounds: cast.bounds,
        waterMetric: cast.waterMetric,
        input: { isPulling: frame % 90 < 60, retrieve: false, pointerDown: false, dragIncrease: frame < 30,
          pullDirection: { x: frame % 120 < 60 ? 0.3 : -0.3, y: 1 } },
        env: {},
        net: null,
        fishData,
        getRodVirtualPos: () => cast.rodVirtualPos,
        checkWater: () => true,
      });
      trace.push(JSON.stringify(fight.tensionMeter.getFightFrame()), JSON.stringify(result));
      if (result.transition) break;
    }
    return trace;
  };
  const production = run(false), development = run(true);
  const firstDifference = production.findIndex((entry, index) => entry !== development[index]);
  checks.length = recorded;
  if (production.length < 100 || production.length !== development.length || firstDifference !== -1) {
    throw new Error("fight frames differ with and without the DEV snapshot (first difference " + firstDifference + ")");
  }
}
runFightFrameModeParityCheck();

// Fights on a water metric with a water projection run on the ground plane (FightGroundPlane). Silent: the reported
// list stays the behavior reference. A projection equal to the uniform scale (farScale 1) takes the plane path and must follow the
// direct path. On a 40 m profile the fight, measured in ground metres, must be the fight on a flat lake 40 m tall,
// and the line length equals the metric's ground distance on every frame.
function runGroundPlaneFightCheck() {
  const recorded = checks.length;
  const run = (waterProjection, distanceMeters, frames, bounds = undefined) => {
    const equipment = createTestBuild({ rodMaxLoadKg: 50, reelMaxLoadKg: 50, lineMaxLoadKg: 50, hookMaxLoadKg: 50 });
    const fishData = createFish({ weightKg: 2, basePower: 1.5, baseSpeed: 1, forceMultiplier: 1, speedMultiplier: 1 });
    const config = createConfig();
    const cast = createCast({ config, equipment, distanceMeters, waterProjection, bounds });
    const fight = createFightService({ config, rng: createRng(), fightDiagnostics: false });
    fight.startFight(fishData, equipment);
    const trace = [];
    for (let frame = 0; frame < frames; frame++) {
      const result = fight.updateFight(1000 / 30, {
        floatEntity: cast.floatEntity,
        bounds: cast.bounds,
        waterMetric: cast.waterMetric,
        input: { isPulling: frame % 90 < 60, retrieve: false, pointerDown: false, dragIncrease: frame < 30,
          pullDirection: { x: frame % 120 < 60 ? 0.3 : -0.3, y: 1 } },
        env: {},
        net: null,
        fishData,
        getRodVirtualPos: () => cast.rodVirtualPos,
        checkWater: () => true,
      });
      const position = cast.floatEntity.getPosition();
      const lineMeters = fight.tensionMeter.getFightFrame().lineDistanceMeters;
      const groundMeters = cast.waterMetric.distanceMeters(position.x, position.y, cast.rodVirtualPos.x,
        cast.rodVirtualPos.y);
      if (!Number.isFinite(position.x + position.y) || position.y > cast.bounds.bottom || position.y < cast.bounds.top) {
        throw new Error("ground plane fight left the water at frame " + frame);
      }
      const ground = cast.waterMetric.toGround(position.x, position.y, { x: 0, y: 0 });
      trace.push({ lineMeters, groundMeters, x: position.x, y: position.y, groundX: ground.x, groundY: ground.y });
      if (result.transition) break;
    }
    return { trace, metric: cast.waterMetric };
  };
  const direct = run(null, 12, 300).trace;
  const flat = run({ maxMeters: 16, farScale: 1, lateralContraction: true }, 12, 300);
  if (flat.metric.isUniform || flat.trace.length !== direct.length || direct.length < 100) {
    throw new Error("the flat-profile fight must take the plane path and last as long as the direct fight");
  }
  flat.trace.forEach((entry, frame) => {
    const reference = direct[frame];
    if (Math.abs(entry.lineMeters - reference.lineMeters) > 1e-6 || Math.abs(entry.x - reference.x) > 1e-4 ||
      Math.abs(entry.y - reference.y) > 1e-4) {
      throw new Error("the plane path differs from the direct fight at frame " + frame);
    }
  });
  const far = run({ maxMeters: 40, farScale: 0.3, lateralContraction: true }, 25, 300);
  if (Math.abs(far.trace[0].lineMeters - 25) > 0.5) {
    throw new Error("a fish cast to 25 m on the 40 m profile starts 25 m away, got " + far.trace[0].lineMeters);
  }
  const lake = run(null, 25, 300, { left: 0, right: 1000, top: 0, bottom: 2000 }).trace;
  if (lake.length !== far.trace.length) throw new Error("the 40 m profile fight must last as long as the flat lake fight");
  far.trace.forEach((entry, frame) => {
    const reference = lake[frame];
    if (Math.abs(entry.groundX - reference.groundX) > 1e-5 || Math.abs(entry.groundY - reference.groundY) > 1e-5) {
      throw new Error("in ground metres the 40 m profile fight differs from the flat lake fight at frame " + frame + " " + JSON.stringify({ e: entry, r: reference, p: far.trace[frame - 1], q: lake[frame - 1] }));
    }
    if (Math.abs(entry.lineMeters - entry.groundMeters) > 1e-6) {
      throw new Error("line length " + entry.lineMeters + " m differs from the ground distance " +
        entry.groundMeters + " m at frame " + frame);
    }
  });
  checks.length = recorded;
}
runGroundPlaneFightCheck();

// The waiting and biting states update the tackle inside GroundPlaneScope. Silent: on a 40 m profile a float that
// drifts with the current and is pulled toward the rod moves, in ground metres, exactly as on a flat lake 40 m tall.
function runGroundPlaneWaitingCheck() {
  const recorded = checks.length;
  const run = (waterProjection, bounds) => {
    const config = createConfig();
    const equipment = createTestBuild({});
    const cast = createCast({ config, equipment, distanceMeters: 25, waterProjection, bounds });
    const scope = new GroundPlaneScope();
    const float = cast.floatEntity;
    const pull = { x: 0, y: 0 };
    const environment = { current: { speedPxPerSec: 30, direction: { x: 1, y: 0.2 } } };
    const trace = [];
    for (let frame = 0; frame < 240; frame++) {
      const plane = scope.enter({ metric: cast.waterMetric, entity: float, bounds: cast.bounds,
        checkWater: () => ({ depth: 3 }) });
      try {
        const isPulling = frame % 60 < 30;
        let pullDirection = null;
        if (isPulling) {
          const rod = scope.point(0, cast.rodVirtualPos);
          const position = float.getPosition();
          const length = Math.hypot(rod.x - position.x, rod.y - position.y) || 1;
          pull.x = (rod.x - position.x) / length;
          pull.y = (rod.y - position.y) / length;
          pullDirection = pull;
        }
        float.update(plane.bounds, 1000 / 30, environment, plane.checkWater,
          { isPulling, pullDirection, idleRetrieveParams: null }, 1, pullDirection);
      } finally {
        scope.exit();
      }
      const position = float.getPosition();
      trace.push(cast.waterMetric.toGround(position.x, position.y, { x: 0, y: 0 }));
    }
    return trace;
  };
  const far = run({ maxMeters: 40, farScale: 0.3, lateralContraction: true }, undefined);
  const lake = run(null, { left: 0, right: 1000, top: 0, bottom: 2000 });
  const moved = Math.hypot(far[far.length - 1].x - far[0].x, far[far.length - 1].y - far[0].y);
  if (moved < 0.5) throw new Error("the waiting float must move on the 40 m profile, moved " + moved + " m");
  far.forEach((ground, frame) => {
    if (Math.abs(ground.x - lake[frame].x) > 1e-6 || Math.abs(ground.y - lake[frame].y) > 1e-6) {
      throw new Error("in ground metres the waiting float differs from the flat lake at frame " + frame);
    }
  });
  checks.length = recorded;
}
runGroundPlaneWaitingCheck();

const exhaustionCase = runLongFightUntilTransition({
  equipment: createTestBuild({
    rodMaxLoadKg: 50,
    reelMaxLoadKg: 50,
    lineMaxLoadKg: 50,
    hookMaxLoadKg: 50,
  }),
  fishData: createFish({
    weightKg: 2,
    basePower: 1.5,
    baseSpeed: 1,
    forceMultiplier: 1,
    speedMultiplier: 1,
  }),
  startDistanceMeters: 15,
  frames: 1200,
});
assert(exhaustionCase.phases.has("stamina"), "strong-tackle fight starts in the stamina phase");
assert(exhaustionCase.phases.has("exhaustion"), "sustained pressure drains fish stamina into exhaustion");
assert(exhaustionCase.peakEnduranceDrain > 0, "exhaustion phase drains fish endurance");
assert(exhaustionCase.debuffFrame !== null, "endurance movement debuff activates during exhaustion");
assert(
  Number(exhaustionCase.debuffFrame.enduranceMovementDebuffPower) >= 0 &&
    Number(exhaustionCase.debuffFrame.enduranceMovementDebuffPower) <= 1,
  "endurance movement debuff power stays within 0..1",
);
assert(
  exhaustionCase.transition?.name === "victory",
  "exhausted fish is landed through the full fight update cycle",
);

for (const [component, result, overrides] of [
  ["hook", "hook_bent", { hookMaxLoadKg: 0.6, lineMaxLoadKg: 5, rodMaxLoadKg: 5, reelMaxLoadKg: 5 }],
  ["rod", "rod_broken", { rodMaxLoadKg: 0.6, lineMaxLoadKg: 5, hookMaxLoadKg: 5, reelMaxLoadKg: 5 }],
]) {
  const weakCase = runLongFightUntilTransition({
    equipment: createTestBuild({ ...overrides, reelHasDrag: false }),
    fishData: createFish({
      weightKg: 1,
      basePower: 3,
      baseSpeed: 0,
      forceMultiplier: 1.0,
      speedMultiplier: 0,
    }),
    startDistanceMeters: 5,
    frames: 300,
    checkWater: () => false,
    closeDrag: false,
  });
  assert(
    weakCase.lastDebug.weakestTackleLimitComponent === component,
    "weakest tackle limit resolves the weak " + component,
  );
  assert(
    weakCase.lastDebug.selectedFailureResult === result,
    "tackle failure selector reports " + result + " for the weak " + component,
  );
  assert(
    weakCase.transition?.name === "failed" && weakCase.transition?.data?.reason === component,
    "strong fish breaks the weak " + component,
  );
}

function createPoleBuild({ lineMaxLoadKg = 20 } = {}) {
  return {
    rod: hydrate("rods", "rod_test_float", {
      instanceId: "cycle_pole_rod",
      lengthMeters: 5,
      hasReel: false,
      maxLoadKg: 20,
    }),
    reel: null,
    line: hydrate("lines", "line_test_1", {
      instanceId: "cycle_pole_line",
      lengthMeters: 6,
      maxLoadKg: lineMaxLoadKg,
    }),
    float: hydrate("floats", "float_day", {
      instanceId: "cycle_pole_float",
    }),
    hooks: [
      hydrate("hooks", "hook_basic", {
        instanceId: "cycle_pole_hook",
        maxLoadKg: 20,
      }),
    ],
    baits: [
      hydrate("baits", "bread", {
        instanceId: "cycle_pole_bait",
      }),
    ],
  };
}

const poleVictory = runFightScenario({
  name: "pole_victory",
  equipment: createPoleBuild(),
  fishData: createFish({
    weightKg: 0.2,
    basePower: 0.5,
    baseSpeed: 0.8,
    forceMultiplier: 0.5,
    speedMultiplier: 0.8,
  }),
  startDistanceMeters: 3,
  frames: 400,
  closeDrag: true,
  requireHold: false,
  requirePlayerTension: false,
});
assert(poleVictory.transition?.name === "victory", "pole rod without a reel lands a light fish");
assert(
  poleVictory.lastDebug.weakestTackleLimitComponent !== "reel",
  "pole rod weakest tackle limit ignores the missing reel",
);

const poleBreak = runFightScenario({
  name: "pole_line_break",
  equipment: createPoleBuild({ lineMaxLoadKg: 0.5 }),
  fishData: createFish({
    weightKg: 1,
    basePower: 3,
    baseSpeed: 0,
    forceMultiplier: 1.0,
    speedMultiplier: 0,
  }),
  startDistanceMeters: 4,
  frames: 400,
  checkWater: () => false,
  requireHold: false,
  requirePlayerTension: false,
});
assert(
  poleBreak.transition?.name === "failed" && poleBreak.transition?.data?.reason === "line",
  "pole rod line breaks under a strong fish",
);

const spinningBuild = createTestBuild({
  rodMaxLoadKg: 20,
  reelMaxLoadKg: 20,
  lineMaxLoadKg: 20,
  hookMaxLoadKg: 20,
});
spinningBuild.rod = hydrate("rods", "rod_test_spin", {
  instanceId: "cycle_spin_rod",
  maxLoadKg: 20,
  holdTensionRatio: 1.0,
});
delete spinningBuild.feederRig;
const spinningVictory = runFightScenario({
  name: "spinning_victory",
  equipment: spinningBuild,
  fishData: createFish({
    weightKg: 0.25,
    basePower: 0.5,
    baseSpeed: 0.8,
    forceMultiplier: 0.5,
    speedMultiplier: 0.8,
  }),
  startDistanceMeters: 1.8,
  frames: 400,
  closeDrag: true,
});
assert(spinningVictory.transition?.name === "victory", "spinning rod lands a light fish");

// Non-fight Domain hot-loop scenarios use the same native module exports as gameplay.
function domainClass(name, targetModule) {
  return nativeTestExport(targetModule, name);
}

const InventoryRepository = domainClass("FlatInventoryItemRepository",
  "src/game/domain/inventory/flat_inventory_item_repository.js");
let inventorySequence = 0;
const inventory = new InventoryRepository({
  items: [
    { instanceId: "inv_rod", itemId: "rod_test", quantity: 1, location: InventoryItemLocation.inventory() },
    { instanceId: "inv_reel", itemId: "reel_test", quantity: 1,
      location: InventoryItemLocation.attached("inv_rod", "reel") },
    { instanceId: "inv_line", itemId: "line_test", quantity: 1,
      location: InventoryItemLocation.attached("inv_reel", "line") },
    { instanceId: "inv_worm", itemId: "worm", quantity: 4, location: InventoryItemLocation.inventory() },
  ],
  instanceIdFactory: source => source.itemId + "_split_" + (++inventorySequence),
  now: () => 1790000000000,
});
const splitWorm = inventory.splitOne("inv_worm");
inventory.setLocation(splitWorm.instanceId, InventoryItemLocation.attached("inv_rod", "bait"));
assert(inventory.getChild("inv_rod", "bait")?.instanceId === splitWorm.instanceId &&
  inventory.require("inv_worm").quantity === 3, "inventory repository splits a stack and attaches one item");
assert(inventory.listDescendants("inv_rod").map(entry => entry.item.instanceId + ":" + entry.depth).join(",") ===
  "worm_split_1:1,inv_reel:1,inv_line:2", "inventory repository lists attached descendants by depth");
inventory.setLocation(splitWorm.instanceId, InventoryItemLocation.inventory());
const mergedInto = inventory.mergeInventoryItem(splitWorm.instanceId,
  { canStack: (left, right) => left.itemId === right.itemId });
assert(mergedInto === "inv_worm" && inventory.require("inv_worm").quantity === 4 && inventory.size === 4,
  "inventory repository merges a stack back");
const inventorySnapshot = inventory.toSnapshot();
let duplicateRestore = null;
try { inventory.restoreSnapshot([inventorySnapshot[0], inventorySnapshot[0]]); } catch (error) { duplicateRestore = error.name; }
let orphanRestore = null;
try {
  inventory.restoreSnapshot([{ instanceId: "orphan", itemId: "x", quantity: 1,
    location: InventoryItemLocation.attached("missing", "slot") }]);
} catch (error) { orphanRestore = error.name; }
assert(duplicateRestore === "RangeError" && orphanRestore === "Error" &&
  JSON.stringify(inventory.toSnapshot()) === JSON.stringify(inventorySnapshot) &&
  inventory.getChildren("inv_rod").length === 1, "inventory repository keeps its state after a rejected restore");
inventory.restoreSnapshot(inventorySnapshot.filter(item => item.instanceId !== "inv_line"));
assert(inventory.size === 3 && inventory.getChildren("inv_reel").length === 0,
  "inventory repository restores a snapshot and rebuilds its child index");

const WorldMap = domainClass("LocationMap", "src/game/domain/locations/location_map.js");
const worldConfig = {
  map: { lake: {
    zones: {
      castable: [{ x: 0, y: 2, w: 10, h: 4 }],
      collisions: [{ x: 0, y: 0, w: 2, h: 1 }],
      snags: [{ x: 5, y: 3, w: 1, h: 1 }],
      dynamic: [{ id: "school", type: "fish", multiplier: 1.4, x: 3, y: 3, w: 2, h: 2, moving: true, speedX: 1,
        bounds: { x: 0, y: 2, w: 10, h: 4 } }],
    },
    depthBounds: { min: 1, max: 5 },
  } },
  baseResolution: { width: 100, height: 60 },
  cellSize: 10,
  enableCastable: true,
  enableCollisions: true,
  enableSnags: true,
  enableDynamicZones: true,
};
let worldRoll = 0;
const worldRng = { next: () => { worldRoll = (worldRoll * 9301 + 49297) % 233280; return worldRoll / 233280; } };
// Backgrounds follow game time only (spec 081); the second half holds 18:30.
const lake = new WorldMap("lake", worldConfig, worldRng, { background: { dynamic: true, assetIds: { day: "day" } }, loaded: true });
const worldOpacities = [];
for (let frame = 0; frame < 120; frame++) {
  lake.update(1000 / 60, frame < 60 ? 6 + frame / 4 : 18.5);
  const background = lake.getBackgroundRenderData();
  worldOpacities.push(background.eveningOpacity + "/" + background.nightOpacity);
}
const school = lake.getDynamicZones()[0];
assert(worldOpacities[0] === "1/0.5" && worldOpacities[119] === "0.75/0" &&
  Number.isFinite(school.x) && Number.isFinite(school.y), "location map updates its background and dynamic zones");
const castable = lake.getCastableBoundsVirtual(10);
const cell = lake.getCellAtVirtualPos(35, 35, 10);
assert(lake.getCols() === 10 && lake.getRows() === 6 && cell !== null &&
  Number.isFinite(castable.left + castable.right + castable.top + castable.bottom),
  "location map exposes its grid and castable bounds");
// TK-051 (silent): a location whose castable zones were all deleted keeps whole-map water bounds and no castable cell.
{
  const dryConfig = { ...worldConfig, map: { lake: { ...worldConfig.map.lake, zones: { ...worldConfig.map.lake.zones, castable: [] } } } };
  const dry = new WorldMap("lake", dryConfig, worldRng, { background: { dynamic: false, assetIds: { day: "day" } }, loaded: true });
  const bounds = dry.getCastableBoundsVirtual(10);
  const anyCastable = dry.getGrid().some(column => column.some(cell => cell.isCastable));
  if (!(bounds.left === 0 && bounds.top === 0 && bounds.right === 100 && bounds.bottom === 60 && !anyCastable)) {
    throw new Error("a location without castable zones keeps whole-map bounds and refuses every cast");
  }
}

// World services over the same lake map (silent: hot-loop evidence for Stage 4 cluster 026, output unchanged).
{
  const verify = (condition, message) => { if (!condition) throw new Error(message); };
  const viewConfig = { ...worldConfig, map: { lake: { ...worldConfig.map.lake, initialAlignment: { x: "center", y: "center" },
    safeZone: { top: 0, bottom: 60 } } } };
  const location = new CurrentLocation(viewConfig);
  verify(location.id === "lake" && location.config === viewConfig.map.lake && location.chumCastDistance === 300 &&
    location.currentEnvironment === null, "location manager resolves the configured location");
  const metricResolver = new LocationWaterMetricResolver({ pixelsPerMeter: 50 });
  const worldPerspective = new WorldPerspective({ getWaterMetric: () => gameWorld.getWaterMetric() });
  const projector = new ViewportProjector(viewConfig, location.id,
    worldPerspective.getPerspective.bind(worldPerspective));
  const gameConfig = createConfig();
  // Spec 172: the weather draws from its own stream, shared with the wind, as in production.
  const environmentLocation = new CurrentLocation(gameConfig.locations).config;
  const weatherRng = new SeededRng(7);
  // Spec 179: the emission with its own stream, as in production.
  const environment = new EnvironmentSystem(environmentLocation, 6, weatherRng, gameConfig.spawns, null,
    new WeatherModel({ rng: weatherRng, getSettings: () => environmentLocation.weather }), null,
    new EmissionModel({ rng: new SeededRng("7:emission"), getSettings: () => environmentLocation.weather }));
  const chum = { update() {}, updateBoats() {}, getChumDataAt() { return null; } };
  const canvasMetrics = { width: 100, height: 60 };
  const clock = { now: 0, realNow: 0 };
  const waterMetricSource = new LocationWaterMetricSource({ map: lake, getLocations: () => viewConfig,
    resolver: metricResolver });
  const gameWorld = new GameWorld({ map: lake, env: environment, chum, projector, location, canvasMetrics, clock,
    locationConfig: viewConfig, waterMetricSource });
  gameWorld.refreshViewport(true);
  const frameContext = new MutableFightFrameContext();
  const floatEntity = { getPosition: () => ({ x: 35, y: 35 }), getCurrentHookDepth: () => 2 };
  const biteService = new BiteEnvironmentService({ world: gameWorld, env: environment, chum,
    inventory: { getEquipped: () => ({}) }, floatRef: () => floatEntity, clock,
    castPenalty: { getBiteChanceMultiplier: () => 1 }, equipmentRules: { isFeeder: () => false },
    getCurrentHookDepth: () => 2, getCastStartTime: () => 0, getDayOfWeek: () => 3, getTimeScale: () => 1,
    getGameStateName: () => "waiting", consumeExpiredFeederChum: () => {}, biteEnvData: { chumTargets: [] } });
  let lastBounds = null;
  for (let frame = 0; frame < 120; frame++) {
    clock.now += 1000 / 60;
    clock.realNow += 1000 / 60;
    lastBounds = gameWorld.getDynamicBounds();
    frameContext.reset();
    frameContext.setBounds(lastBounds);
    frameContext.setEnvironment(gameWorld.update(1000 / 60, 60, lastBounds));
    if (frame % 30 === 0) gameWorld.pan(1, 0);
    projector.focusOnVirtualPos(35, 1000 / 60);
    verify(biteService.getBiteEnvData().dayOfWeek === 3, "bite environment snapshot is assembled each frame");
  }
  const load = { instanceId: "feeder-load", quantity: 2 }, equipped = { feederChum: load };
  let consumes = 0, losses = 0, state = "waiting", castStartedAt = 0;
  const overrideConfig = { debug: { godMode: { enabled: true, infiniteResources: false } } };
  const devFlags = new DevFlagsProvider({ config: overrideConfig, godModeSource: () => newReader });
  const newReader = new GameplayOverrideReader(overrideConfig);
  const controller = new FishingController({ inventory: {}, equipment: {
    consumeAllBaits(eq) { verify(eq === equipped, "failure uses the equipped owner");losses++; },
    consumeFeederChum(eq, unequip) { verify(eq === equipped && unequip === true, "expiry preserves receiver and unequip contract");
      eq.feederChum.quantity--;eq.feederChum = null;consumes++;return true; },
  }, devFlags, equipmentRules: { isFeeder: () => true }, baitRules: {} });
  controller.applyFailureEquipmentLoss("hook", equipped);verify(losses === 1, "disabled override preserves ordinary failure loss");
  // Spec 191: a fish off the hook takes the bait (silent: the reported list stays the behavior reference).
  controller.applyFailureEquipmentLoss("hook_escape", equipped);
  if (losses !== 2) throw new Error("TK-420: a fish off the hook takes the bait");
  overrideConfig.debug.godMode.noEquipmentLoss = true;controller.applyFailureEquipmentLoss("hook", equipped);
  verify(losses === 2, "DEV noEquipmentLoss prevents failure consumption through the injected reader");
  const sharedEnv = { chumTargets: [] }, targets = sharedEnv.chumTargets;
  const feederFloat = { ...floatEntity, getChumBonus: elapsed => ({ isExpired: elapsed >= 1, bonus: 2, targets: ["fish"] }) };
  const feederEnvironment = new BiteEnvironmentService({ world: gameWorld, env: environment, chum,
    inventory: { getEquipped: () => equipped }, floatRef: () => feederFloat, clock,
    castPenalty: { getBiteChanceMultiplier: () => 1 }, equipmentRules: { isFeeder: () => true },
    getCurrentHookDepth: () => 2, getCastStartTime: () => castStartedAt, getDayOfWeek: () => 3, getTimeScale: () => 1,
    getGameStateName: () => state, consumeExpiredFeederChum: eq => controller.consumeExpiredFeederChum(eq), biteEnvData: sharedEnv });
  for (const query of [1, 2]) verify(feederEnvironment.getBiteEnvData() === sharedEnv && sharedEnv.chumTargets === targets,
    "gameplay and optional diagnostic queries retain one environment owner");
  verify(consumes === 1 && load.quantity === 1 && equipped.feederChum === null, "repeat query cannot consume an unequipped expired load");
  equipped.feederChum = load;state = "scouting";feederEnvironment.getBiteEnvData();
  verify(consumes === 1 && equipped.feederChum === load, "return transition cannot consume the replacement load");
  state = "waiting";castStartedAt = clock.now;feederEnvironment.getBiteEnvData();
  verify(consumes === 1 && sharedEnv.chumBonus === 2, "same-frame recast resets exposure before the optional diagnostic point");
  overrideConfig.debug.godMode.infiniteResources = true;castStartedAt = 0;
  for (const waterState of ["waiting", "biting", "playing"]) {state = waterState;feederEnvironment.getBiteEnvData();}
  verify(consumes === 1 && load.quantity === 1, "DEV infiniteResources preserves repeated-query behavior");
  const screen = projector.virtualToScreen(35, 35);
  const virtual = projector.screenToVirtual(screen.x, screen.y);
  verify(Number.isFinite(lastBounds.left + lastBounds.right + lastBounds.top + lastBounds.bottom) &&
    Number.isFinite(virtual.x + virtual.y + projector.getScale() + projector.getPerspective(35).scale) &&
    biteService.checkWater(35, 35) === gameWorld.checkWater(35, 35) &&
    environment.getSnapshot().time > 6 && typeof environment.getPhysicsEnv() === "object",
    "world services advance the environment, viewport and bite snapshot over the lake");
}

globalThis.gameCycleReport = [
  "game-cycle-check passed:",
  "- victory peak line stress: " + (victory.peakLineStress * 100).toFixed(1) + "%",
  "- victory peak total tension: " + victory.peakTotalTension.toFixed(3) + " kg",
  "- line break peak line stress: " + (breakCase.peakLineStress * 100).toFixed(1) + "%",
  "- line break reason: " + breakCase.transition.data.reason,
  ...checks.map(message => "- " + message),
];
`, context, { filename: "utils/checks/gameplay/game-cycle-check.js#scenario" });

// The report is the behavior reference. It is compared with the tracked baseline, so a behavior change shows up as a
// reviewed diff of that file; the baseline is rewritten only by `npm run baseline:game-cycle`.
const report = context.gameCycleReport.map(line => line + "\n").join("");
process.stdout.write(report);
new OutputBaseline({ file: path.join(ROOT, "utils/testing/baselines/game-cycle.txt") })
  .verify(report, { update: process.argv.includes("--update-baseline") });
console.log("Game cycle passed: the report matches the baseline.");
