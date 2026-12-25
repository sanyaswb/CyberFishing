import { GameRenderComposition } from "./game_render_composition.js";
import { HUD_LABELS } from "../../game/presentation/hud/hud_labels.js";
import { FightBarVisibility, PRODUCTION_FIGHT_BARS } from "../../game/presentation/hud/fight_bar_visibility.js";
import { ITEM_PROGRESSION_LABELS } from "../../game/presentation/inventory/item_progression_labels.js";
import { FISHING_MESSAGES } from "../../game/presentation/fishing/fishing_messages.js";
import { FloatWaveRocking } from "../../game/presentation/fishing/float_wave_rocking.js";
import { SeaStateResolver } from "../../game/presentation/world/sea_state_resolver.js";
import { WeatherStatusReader } from "../../game/presentation/world/weather_status_reader.js";
import { WeatherRenderModelBuilder } from "../../game/presentation/rendering/weather_render_model_builder.js";
import { AlwaysKnownBaitEffectivenessPolicy } from "../../game/domain/items/bait/always_known_bait_effectiveness_policy.js";
import { AssetPreloadCoordinator } from "../../platform/browser/assets/asset_preload_coordinator.js";
import { AuthoredItemRarityStrategy } from "../../game/domain/items/rarity/authored_item_rarity_strategy.js";
import { BaitEffectivenessCatalogResolver } from "../../game/presentation/inventory/bait_effectiveness_catalog_resolver.js";
import { BaitEffectivenessDescriptor } from "../../game/presentation/inventory/bait_effectiveness_descriptor.js";
import { BaitEffectivenessGradePolicy } from "../../game/domain/items/bait/bait_effectiveness_grade_policy.js";
import { BaitEffectivenessResolver } from "../../game/domain/items/bait/bait_effectiveness_resolver.js";
import { BaitFreshnessModifier } from "../../game/domain/items/freshness/bait_freshness_modifier.js";
import { BaitRules } from "../../game/domain/rules/bait_rules.js";
import { BiteRules } from "../../game/domain/rules/bite_rules.js";
import { BoatRules } from "../../game/domain/rules/boat_rules.js";
import { CastRules } from "../../game/domain/rules/cast_rules.js";
import { ChumRules } from "../../game/domain/rules/chum_rules.js";
import { EquipmentRules } from "../../game/domain/rules/equipment_rules.js";
import { PlayerCastRules } from "../../game/domain/rules/player_cast_rules.js";
import { BiteEnvironmentService } from "../../game/application/fishing/bite_environment_service.js";
import { BiteSystem } from "../../game/application/fishing/bite_system.js";
import { CastRodControl } from "../../game/application/fishing/cast_rod_control.js";
import { CastPenalty } from "../../game/application/fishing/cast_penalty.js";
import { BitingState } from "../../game/application/state/biting_state.js";
import { FailedState } from "../../game/application/state/failed_state.js";
import { PlayingState } from "../../game/application/state/playing_state.js";
import { ScoutingState } from "../../game/application/state/scouting_state.js";
import { StateDepsFactory } from "../../game/application/state/state_deps_factory.js";
import { StateMachine } from "../../game/application/state/state_machine.js";
import { VictoryState } from "../../game/application/state/victory_state.js";
import { WaitingState } from "../../game/application/state/waiting_state.js";
import { BrowserAudioAdapter } from "../../platform/browser/runtime/browser_audio_adapter.js";
import { CanvasMetricsProvider } from "../../platform/browser/runtime/canvas_metrics_provider.js";
import { EventLifecycle } from "../../engine/events/event_lifecycle.js";
import { LocalStorageCache } from "../../platform/browser/storage/local_storage_cache.js";
import { Canvas2DSurface } from "../../platform/browser/canvas/canvas_2d_surface.js";
import { CanvasPrimitives } from "../../platform/browser/canvas/canvas_primitives.js";
import { CastDistanceCalculator } from "../../game/domain/casting/cast_distance_calculator.js";
import { composeFishingServices } from "./fishing_services_composition.js";
import { FishingController } from "../../game/application/fishing/fishing_controller.js";
import { ChumController } from "../../game/application/chum/chum_controller.js";
import { ChumControls } from "../../platform/browser/ui/chum_controls.js";
import { ChumService } from "../../game/application/chum/chum_service.js";
import { BoatRoutePlanner } from "../../game/application/chum/boat_route_planner.js";
import { CompositeMetricStrategy } from "../../game/domain/items/progression/composite_metric_strategy.js";
import { ConsoleLogger } from "../../platform/browser/diagnostics/console_logger.js";
import { DegradationColorConfigValidator } from "../../game/presentation/visual/degradation_color_config_validator.js";
import { DegradationColorResolver } from "../../game/presentation/styles/degradation_color_resolver.js";
import { DependencyContractValidator } from "../../engine/di/dependency_contract_validator.js";
import { composeDepthSelector } from "./depth_selector_composition.js";
import { BrowserAssetTransport } from "../../platform/browser/assets/browser_asset_transport.js";
import { DerivedStatMetricStrategy } from "../../game/domain/items/progression/derived_stat_metric_strategy.js";
import { EffectiveItemStatsResolver } from "../../game/domain/items/effective_item_stats_resolver.js";
import { EnvironmentSystem } from "../../game/application/world/environment_system.js";
import { WeatherModel } from "../../game/domain/weather/weather_model.js";
import { EmissionModel } from "../../game/domain/weather/emission_model.js";
import { StarfallNight } from "../../game/domain/weather/starfall_night.js";
import { resolveSessionSeed } from "../../engine/random/session_seed.js";
import { EmissionExposure } from "../../game/application/world/emission_exposure.js";
import { PlayerStatusEffects } from "../../game/application/world/player_status_effects.js";
import { GasMaskProtection } from "../../game/application/world/gas_mask_protection.js";
import { GasMaskHudIndicator } from "../../platform/browser/ui/gas_mask_hud_indicator.js";
import { RadiationStatusSource } from "../../game/application/world/radiation_status_source.js";
import { KeepnetRadiationExposure } from "../../game/application/live_bait/keepnet_radiation_exposure.js";
import { EmissionWearExposure } from "../../game/application/world/emission_wear_exposure.js";
import { HousePresence } from "../../game/application/world/house_presence.js";
import { HudIndicatorColumn } from "../../platform/browser/ui/hud_indicator_column.js";
import { StatusHudBadges } from "../../platform/browser/ui/status_hud_badges.js";
import { createPlayerStatusesDevPort } from "../../game/application/world/player_statuses_dev_port.js";
import { DrinkHudControl } from "../../platform/browser/ui/drink_hud_control.js";
import { STATUS_LABELS } from "../../game/presentation/status/status_labels.js";
import { EmissionScreenEffect, sceneBlurPx } from "../../game/presentation/weather/emission_screen_effect.js";
import { EmissionCameraShake } from "../../game/presentation/weather/emission_camera_shake.js";
import { IntoxicationEffect } from "../../game/presentation/status/intoxication_effect.js";
import { composeEmissionScreen } from "./emission_screen_composition.js";
import { playerStartConfig } from "./player_start_config.js";
import { EmissionVeilDomRenderer } from "../../platform/browser/dom/emission_veil_dom_renderer.js";
import { WindModel } from "../../game/domain/weather/wind_model.js";
import { composeGameTime } from "./game_time_composition.js";
import { GAME_TIME_CONFIG } from "../../game/config/raw/time/game_time_config.js";
import { backgroundTimeBlend } from "../../game/domain/time/background_time_blend.js";
import { timeOfDayLayers } from "../../game/presentation/time/time_of_day_layers.js";
import { GameWorld } from "../../game/application/world/game_world.js";
import { LocationWaterMetricResolver } from "../../game/domain/locations/location_water_metric_resolver.js";
import { LocationWaterMetricSource } from "../../game/domain/locations/location_water_metric_source.js";
import { CurrentLocation } from "../../game/application/world/current_location.js";
import { EquipmentService } from "../../game/application/inventory/equipment_service.js";
import { FightAreaStyleResolver } from "../../game/presentation/styles/fight_area_style_resolver.js";
import { FightInputActionComposer } from "../../game/application/input/fight_input_action_composer.js";
import { FishAnomalyVariantResolver } from "../../game/domain/fish/fish_anomaly_variant_resolver.js";
import { FishRarityResolver } from "../../game/domain/fish/fish_rarity_resolver.js";
import { FishVisualVariantResolver } from "../../game/presentation/fish/fish_visual_variant_resolver.js";
import { FISH_DB } from "../../game/config/databases/fish_database.js";
import { InventoryActionType } from "../../game/presentation/inventory/inventory_action_type.js";
import { LiveBaitHookController } from "../../game/application/live_bait/live_bait_hook_controller.js";
import { LiveBaitStackView } from "../../game/application/live_bait/live_bait_stack_view.js";
import { GameApplication } from "../../game/application/session/game_application.js";
import { GameViewportFacade } from "../../game/presentation/viewport/game_viewport_facade.js";
import { RodVisualOffsetSystem } from "../../game/application/fishing/rod_visual_offset_system.js";
import { GameClock } from "../../platform/browser/time/game_clock.js";
import { GameLoop } from "../../platform/browser/runtime/game_loop.js";
import { HoldCharges } from "../../platform/browser/ui/hold_charges.js";
import { HudStyleResolver } from "../../game/presentation/styles/hud_style_resolver.js";
import { ImageAssetProvider } from "../../platform/browser/assets/image_asset_provider.js";
import { InputController } from "../../platform/browser/input/input_controller.js";
import { INVENTORY_RULE_MESSAGES } from "../../game/presentation/inventory/inventory_rule_messages.js";
import { InventoryEventBridge } from "../../game/application/inventory/inventory_event_bridge.js";
import { InventoryRuntimeConfigProvider } from "../../game/application/inventory/inventory_runtime_config_provider.js";
import { ItemDatabase } from "../../game/application/inventory/item_database.js";
import { LineCompatibilityRules } from "../../game/application/inventory/line_compatibility_rules.js";
import { InventoryBalanceParameterResolver } from "../../game/presentation/inventory/inventory_balance_parameter_resolver.js";
import { InventoryUiBootstrap } from "./inventory_ui_bootstrap.js";
import { composeInventorySelector } from "./inventory_selector_composition.js";
import { ITEM_DB } from "../../game/config/databases/item_catalog.js";
import { ASSET_REGISTRY } from "../../game/config/generated/asset_registry.js";
import { AssetRegistry } from "../../engine/assets/asset_registry.js";
import { AssetLoadPlan } from "../../engine/assets/asset_load_plan.js";
import { ASSET_LOAD_PLAN } from "../../game/config/raw/assets/asset_load_plan.js";
import { createAssetLoadSources } from "./asset_load_sources.js";
import { KeepnetViewModel } from "../../game/presentation/keepnet/keepnet_view_model.js";
import { HOUSE_CONFIG } from "../../game/config/raw/house/house_config.js";
import { RoomProgress } from "../../game/domain/house/room_progress.js";
import { RoomProgressLocalStore } from "../../platform/browser/storage/room_progress_local_store.js";
import { GameAssetPreloadFacade } from "./game_asset_preload_facade.js";
import { BrowserLoadConditions } from "../../platform/browser/assets/browser_load_conditions.js";
import { ItemCapacityResolver } from "../../game/domain/items/progression/item_capacity_resolver.js";
import { ItemCatalogBaselineRegistry } from "../../game/domain/items/progression/item_catalog_baseline_registry.js";
import { ItemConditionDescriptor } from "../../game/presentation/inventory/item_condition_descriptor.js";
import { ItemConditionDomAdapter } from "../../platform/browser/dom/item_condition_dom_adapter.js";
import { ItemConditionResolver } from "../../game/domain/items/condition/item_condition_resolver.js";
import { ItemFreshnessDescriptor } from "../../game/presentation/inventory/item_freshness_descriptor.js";
import { ItemFreshnessResolver } from "../../game/domain/items/freshness/item_freshness_resolver.js";
import { ItemBoundedMetricResolver } from "../../game/domain/items/metrics/item_bounded_metric_resolver.js";
import { DevicePowerService } from "../../game/application/power/device_power_service.js";
import { BrowserPageHideListener } from "../../platform/browser/runtime/browser_page_hide_listener.js";
import { RADIO_LABELS } from "../../game/presentation/radio/radio_labels.js";
import { GAME_FEATURE_MODULES } from "./game_feature_modules.js";
import { LazyFeature } from "./lazy_feature.js";
import { ItemMetricStrategyRegistry } from "../../game/domain/items/progression/item_metric_strategy_registry.js";
import { ItemProgressionConfigValidator } from "../../game/config/validation/item_progression_config_validator.js";
import { ItemProgressionDomAdapter } from "../../platform/browser/dom/item_progression_dom_adapter.js";
import { ItemProgressionResolver } from "../../game/domain/items/progression/item_progression_resolver.js";
import { ItemProgressionVisualResolver } from "../../game/presentation/inventory/item_progression_visual_resolver.js";
import { ItemQualityResolver } from "../../game/presentation/inventory/item_quality_resolver.js";
import { ItemRarityDomAdapter } from "../../platform/browser/dom/item_rarity_dom_adapter.js";
import { ItemRarityResolver } from "../../game/domain/items/rarity/item_rarity_resolver.js";
import { ItemRarityStrategyRegistry } from "../../game/domain/items/rarity/item_rarity_strategy_registry.js";
import { ItemRatingResolver } from "../../game/domain/items/progression/item_rating_resolver.js";
import { ItemRatingTierResolver } from "../../game/domain/items/progression/item_rating_tier_resolver.js";
import { ItemStatOverridePolicy } from "../../game/domain/items/item_stat_override_policy.js";
import { LocationAssetLoader } from "../../platform/browser/location/location_asset_loader.js";
import { LocationMap } from "../../game/domain/locations/location_map.js";
import { Net } from "../../game/domain/tackle/net.js";
import { NumericStatMetricStrategy } from "../../game/domain/items/progression/numeric_stat_metric_strategy.js";
import { OffscreenCanvasFactory } from "../../platform/browser/canvas/offscreen_canvas_factory.js";
import { createPlayerInventory } from "./player_inventory_composition.js";
import { composeLiveBait } from "./live_bait_composition.js";
import { composeRodAnimation } from "./rod_animation_composition.js";
import {
  FRAME_PROBE_METHODS,
  InactiveFrameProbe,
} from "../../engine/diagnostics/inactive_frame_probe.js";
import {
  STARTUP_MARKS_METHODS,
  STARTUP_STAGES,
} from "../../engine/diagnostics/startup_stages.js";
import { SCENE_LAYER_METHODS } from "../../engine/scene/inactive_scene_layer.js";
import { composeSceneLayer } from "./scene_layer_composition.js";
import { FishArtVariants } from "../../game/presentation/fish/fish_art_variants.js";
import { LiveBaitBaitCandidatePort } from "../../game/application/live_bait/live_bait_bait_candidate_port.js";
import { LiveBaitMotionAdapter } from "../../game/application/live_bait/live_bait_motion_adapter.js";
import { LiveBaitMotionProfileResolver } from "../../game/domain/live_bait/live_bait_motion_profile_resolver.js";
import { RarityAnimationResolver } from "../../game/presentation/screens/rarity_animation_resolver.js";
import { RarityConfigValidator } from "../../game/config/validation/rarity_config_validator.js";
import { RarityVisualResolver } from "../../game/presentation/styles/rarity_visual_resolver.js";
import { ReelRetrieveSpeedCalculator } from "../../game/domain/fishing/reel_retrieve_speed_calculator.js";
import { SeededRng } from "../../engine/random/seeded_rng.js";
import { GeigerClickPlanner } from "../../game/presentation/weather/geiger_click_planner.js";
import { WebAudioGeigerCounter } from "../../platform/browser/audio/web_audio_geiger_counter.js";
import { MonotonicIntervalTicker } from "../../platform/browser/time/monotonic_interval_ticker.js";
import { TargetRangeMetricStrategy } from "../../game/domain/items/progression/target_range_metric_strategy.js";
import { composeTimeDisplay } from "./time_display_composition.js";
import { composeHudIcons } from "./hud_icons_composition.js";
import { GameControls } from "../../platform/browser/ui/game_controls.js";
import { FullscreenControl } from "../../platform/browser/ui/fullscreen_control.js";
import { GameStageLayout } from "../../platform/browser/ui/game_stage_layout.js";
import { InventorySplitLayoutPolicy } from "../../game/presentation/viewport/inventory_split_layout_policy.js";
import { InactiveDebugEvents } from "../../game/application/session/inactive_debug_events.js";
import { InactiveGameDiagnostics } from "../../game/application/session/inactive_game_diagnostics.js";
import { ViewportProjector } from "../../game/application/viewport/viewport_projector.js";
import { WorldPerspective } from "../../game/domain/locations/world_perspective.js";
import { createRandomInventoryId } from "../../platform/browser/inventory/random_inventory_id.js";
import { BrowserEventTargetAdapter } from "../../platform/browser/runtime/browser_event_target_adapter.js";
import { BrowserTimeoutScheduler } from "../../platform/browser/time/browser_timeout_scheduler.js";
import { getInventoryAssemblyProfileConfig } from "../../game/config/inventory/inventory_composition_config.js";

export class GameCompositionRoot {
  #config;
  #seed = null;
  // Spec 180 D16: the current location's id for the scene's look overrides (set when the location is composed).
  #lookLocationId = null;
  #itemDb;
  // Spec 157 R16: every asset by stable id; the places that load files resolve ids through it.
  #assets = new AssetRegistry(ASSET_REGISTRY);
  // Fish art variants over the registry (spec 100 D4): one victory display source for the outcome frame and preloader.
  #fishArt = new FishArtVariants({ assets: this.#assets, species: FISH_DB });
  // Spec 157 R15 (stage D1): the asset load plan's runner over the game's image store, composed in create().
  #preload = null;
  #assetLoadPlan;
  #runtimeConfig;
  #createLocationDebugMapBuilder;
  #createItemProgressionDebugSnapshotProvider;
  #createHookedFishOverride;
  #createInventorySplitSource;
  #stageLayout = null;
  #createHookedFishProfileSynchronizer;
  #createDebugService;
  #documentTarget;
  #windowTarget;
  // Spec 181 D1: the player's buffs and debuffs, shared by the inventory (a drink applies one), the equipment (the gas
  // mask holds one), EmissionExposure, the HUD and DevTools.
  #playerStatusEffects = null;
  #gameLoopGuard;
  #listenerCounter;
  #createDevFlags;
  #createAssetLoadGate;
  #assetLoadGate = null;
  #createDebugEvents;
  #createGameDiagnostics;
  #createDevTools;
  #createTimeDisplay;
  #sessionServices = null;
  // Spec 179 D12 (TK-371): the player in the house — one per game, read by the emission's effects, the radiation
  // debuff and (TK-371.2) the Geiger counter's sound.
  #housePresence = new HousePresence();
  #weatherStatus = null;
  // Spec 157 R11: loads that wait until the game is ready (startDeferredAssetLoads), registered during create().
  #deferredAssetLoads = [];
  #assetDuplicates = null;
  #deferredAssetLoadsStarted = false;
  // Opens the radio's editor once the inventory UI exists (spec 142: the HUD indicator's tap).
  #radioEditorOpener = null;
  // The game state the radio quiets down for during a bite, kept for a radio that arrives later (spec 157 R12).
  #stateName = null;
  #victoryFeature = null;
  #createRadioEffectTuning = null;
  #getRenderDiagnostics;
  #isCatchResolutionLogEnabled;
  #createDiagnosticsLogger;
  #offlineCache;
  #createFightDiagnosticsBuilder;
  #frameProbe;
  #startupMarks;
  #sceneMode;
  #fightBars;
  #storageCache;
  #rendering;
  #uiSurface;
  #playerStart;
  #toolbarMountNode;
  #tackleMountNode;
  #depthMountNode;
  #selectorMountNode;
  constructor(
    config,
    {
      createLocationDebugMapBuilder,
      createItemProgressionDebugSnapshotProvider,
      createHookedFishOverride,
      createHookedFishProfileSynchronizer,
      createDebugService,
      itemDb = ITEM_DB,
      // Spec 157 R15: the asset load plan (DEV passes the owner's edited plan; production the configured one).
      assetLoadPlan = ASSET_LOAD_PLAN,
      documentTarget,
      windowTarget,
      gameLoopGuard,
      listenerCounter = null,
      createDevFlags,
      // DEV (spec 167): (plan: AssetLoadPlan) -> the step-by-step loading gate, or null; production passes none.
      createAssetLoadGate = null,
      createDebugEvents,
      createGameDiagnostics,
      createWorldDebugRenderer,
      createDevTools,
      createTimeDisplay,
      createLocationDebugRenderFrameBuilder,
      getRenderDiagnostics,
      isCatchResolutionLogEnabled,
      // DEV (TK-257, G-001): () -> the console logger of the fight's and the catch's developer diagnostics. Production
      // passes none: the fight has no diagnostics logger and the production console stays empty in a fight (spec 020).
      createDiagnosticsLogger = null,
      // Spec 171 stage 4: the release's offline cache ({ enable() }), enabled after the full load; null without a worker.
      offlineCache = null,
      // DEV (spec 184 D6, TK-377): a new player's start ({ equipment, assemblies, inventory, oneTimeGrants }) instead of
      // CONFIG.player's production set; its grants join the production ones. Production passes none.
      playerStart = null,
      createFightDiagnosticsBuilder,
      createInventorySplitSource,
      createFrameProbe,
      startupMarks,
      // DEV (TK-098): ({ config }) -> the radio effects' tuning port shown in the radio's editor; absent in production.
      createRadioEffectTuning = null,
      sceneMode = null,
      // DEV (spec 190 D9): the fight HUD bars with DevTools switches; production draws PRODUCTION_FIGHT_BARS.
      fightBarVisibility = null,
      uiSurface = null,
      toolbarMountNode = null,
      tackleMountNode = toolbarMountNode,
      depthMountNode = tackleMountNode,
      selectorMountNode = toolbarMountNode,
    } = {},
  ) {
    for (const [name, factory] of Object.entries({
      createLocationDebugMapBuilder,
      createItemProgressionDebugSnapshotProvider,
      createHookedFishOverride,
      createHookedFishProfileSynchronizer,
      createDebugService,
      createWorldDebugRenderer,
      createDevTools,
      createTimeDisplay,
      createLocationDebugRenderFrameBuilder,
      getRenderDiagnostics,
      isCatchResolutionLogEnabled,
      createDebugEvents,
      createGameDiagnostics,
      createFightDiagnosticsBuilder,
      createInventorySplitSource,
      createFrameProbe,
      createRadioEffectTuning,
      createAssetLoadGate,
      createDiagnosticsLogger,
    })) {
      if (factory != null && typeof factory !== "function") {
        throw new TypeError(
          "GameCompositionRoot requires optional callback " + name,
        );
      }
    }
    const worldDebugFactories = [
      createLocationDebugMapBuilder,
      createWorldDebugRenderer,
      createLocationDebugRenderFrameBuilder,
    ];
    const worldDebugCount = worldDebugFactories.filter(
      (factory) => factory != null,
    ).length;
    if (
      worldDebugCount !== 0 &&
      worldDebugCount !== worldDebugFactories.length
    ) {
      throw new TypeError(
        "GameCompositionRoot requires coherent world debug factories",
      );
    }
    if ((createDebugEvents == null) !== (createGameDiagnostics == null)) {
      throw new TypeError(
        "GameCompositionRoot requires coherent diagnostics factories",
      );
    }
    if (createDevTools != null && createHookedFishProfileSynchronizer == null) {
      throw new TypeError(
        "GameCompositionRoot requires hooked fish synchronizer for DEV tools",
      );
    }
    this.#createLocationDebugMapBuilder = createLocationDebugMapBuilder;
    this.#createItemProgressionDebugSnapshotProvider =
      createItemProgressionDebugSnapshotProvider;
    this.#createHookedFishOverride = createHookedFishOverride;
    // DEV landscape split inventory (spec 098); production passes none and composes no stage.
    this.#createInventorySplitSource = createInventorySplitSource;
    this.#createHookedFishProfileSynchronizer =
      createHookedFishProfileSynchronizer;
    this.#createDebugService = createDebugService;
    this.#documentTarget = documentTarget;
    this.#windowTarget = windowTarget;
    this.#gameLoopGuard = gameLoopGuard;
    // DEV memory diagnostics only; production composes no counter.
    this.#listenerCounter = listenerCounter;
    this.#createDevFlags = createDevFlags;
    this.#createAssetLoadGate = createAssetLoadGate;
    this.#createDebugEvents = createDebugEvents;
    this.#createGameDiagnostics = createGameDiagnostics;
    this.#createDevTools = createDevTools;
    this.#createRadioEffectTuning = createRadioEffectTuning;
    this.#createTimeDisplay = createTimeDisplay;
    this.#getRenderDiagnostics = getRenderDiagnostics;
    this.#isCatchResolutionLogEnabled = isCatchResolutionLogEnabled;
    this.#createDiagnosticsLogger = createDiagnosticsLogger;
    if (offlineCache !== null && typeof offlineCache?.enable !== "function") {
      throw new TypeError(
        "GameCompositionRoot requires an offline cache with enable()",
      );
    }
    this.#offlineCache = offlineCache;
    this.#playerStart = playerStart;
    this.#createFightDiagnosticsBuilder = createFightDiagnosticsBuilder;
    this.#uiSurface = uiSurface;
    this.#toolbarMountNode = toolbarMountNode;
    this.#tackleMountNode = tackleMountNode;
    this.#depthMountNode = depthMountNode;
    this.#selectorMountNode = selectorMountNode;
    // Frame timing port (spec 101): the DEV FrameProfiler when Development composes one, inactive otherwise.
    this.#frameProbe =
      createFrameProbe == null ? new InactiveFrameProbe() : createFrameProbe();
    new DependencyContractValidator({
      consumer: "GameCompositionRoot",
    }).requireMethods(this.#frameProbe, "frameProbe", FRAME_PROBE_METHODS);
    // Startup stage marks (spec 157 R9): composed by both pages, read by the DEV startup overlay and the measurer.
    this.#startupMarks = startupMarks;
    // WebGL scene mode for this page load (spec 104 D1): DEV's ?scene= value; production reads CONFIG.canvas.scene.
    this.#sceneMode = sceneMode;
    this.#fightBars = fightBarVisibility ?? new FightBarVisibility({ visible: PRODUCTION_FIGHT_BARS });
    this.#rendering = new GameRenderComposition({
      readRenderDiagnostics: () => this.#readRenderDiagnostics(),
      createOptionalDiagnostic: (factory, name, args, methods) =>
        this.#createOptionalDiagnostic(factory, name, args, methods),
      createWorldDebugRenderer,
      createLocationDebugRenderFrameBuilder,
      frameProbe: this.#frameProbe,
    });
    this.#storageCache = new LocalStorageCache({
      storage: windowTarget?.localStorage,
      logger: new ConsoleLogger(),
    });
    this.#config = config || {};
    this.#itemDb = itemDb;
    this.#assetLoadPlan = assetLoadPlan;
    this.#runtimeConfig = {};
    for (const key of Object.getOwnPropertyNames(this.#config)) {
      Object.defineProperty(this.#runtimeConfig, key, {
        enumerable: Object.getOwnPropertyDescriptor(this.#config, key)
          .enumerable,
        get: () => this.#config[key],
      });
    }
  }

  getRuntimeConfig() {
    return this.#runtimeConfig;
  }

  printStorageUsage() {
    this.#storageCache.printStorageUsage();
  }

  // Spec 157 R11: called by the page startup once the first frame is drawn; starts each registered load once.
  // A load's failure is its owner's to report; the startup never waits for these loads.
  startDeferredAssetLoads() {
    if (this.#deferredAssetLoadsStarted) return;
    this.#deferredAssetLoadsStarted = true;
    // The asset load plan's layer-two (and layer-three after it) start with the first frame (spec 157 R15).
    void this.#preload?.startOn("ready", {
      keepnetPercent: this.#keepnetPercent(),
    });
    void this.#preload?.whenFullyLoaded().then(() => {
      this.#startupMarks.mark(STARTUP_STAGES.fullLoad);
      // Spec 171 stage 4: the offline cache starts only now, so it never competes with the start.
      void this.#offlineCache?.enable();
    });
    for (const load of this.#deferredAssetLoads) load();
  }

  // The keepnet's fill when the first frame is drawn: the plan loads that stage's art first (TK-219).
  #keepnetPercent() {
    const liveBait = this.#sessionServices?.liveBait;
    return liveBait
      ? new KeepnetViewModel().build(liveBait.getView()).capacityPercent
      : 0;
  }

  // TK-291: the weather and the waves right now for the DEV overlay «ПОГОДА й хвилі»; null before create().
  getWeatherReading() {
    return this.#weatherStatus?.read() ?? null;
  }

  // The asset load plan's state for the DEV overlay "ЗАВАНТАЖЕННЯ" (spec 157 D6): layers -> groups -> asset ids with
  // their files and sizes, the registry's duplicate contents; null before create().
  getAssetLoadStatus() {
    if (!this.#preload) return null;
    const file = (id) => {
      const entry = this.#assets.entryOf(id);
      return {
        id,
        kind: entry.kind,
        path: entry.path ?? entry.json,
        bytes: entry.bytes,
        low: entry.low ?? null,
        state: this.#preload.getImageState(id),
      };
    };
    return {
      layers: this.#preload
        .getStatus()
        .map((layer) => ({
          ...layer,
          groups: layer.groups.map((group) => ({
            ...group,
            files: group.ids.map(file),
          })),
        })),
      duplicates: (this.#assetDuplicates ??= this.#assets.duplicates()),
      queue: this.#preload.getQueueSnapshot(),
      // Spec 167: the DEV step-by-step loading, or null.
      stepper: this.#assetLoadGate?.getSnapshot() ?? null,
    };
  }

  // Services of the running session that other screens share instead of composing their own (spec 084).
  getSessionServices() {
    if (!this.#sessionServices)
      throw new Error("GameCompositionRoot.getSessionServices before build");
    return this.#sessionServices;
  }

  getMemoryWatchdogConfig() {
    return this.#config.debug?.memoryWatchdog || {};
  }

  async build(canvasId) {
    const canvas = this.#documentTarget.getElementById(canvasId);
    const stageLayout =
      this.#createInventorySplitSource == null
        ? null
        : new GameStageLayout({
            shell: this.#documentTarget.body,
            windowRef: this.#windowTarget,
            uiSurface: this.#uiSurface,
            source: this.#createInventorySplitSource({
              documentTarget: this.#documentTarget,
              listeners: new EventLifecycle(this.#listenerCounter),
            }),
            policy: new InventorySplitLayoutPolicy(),
            listeners: new EventLifecycle(this.#listenerCounter),
          });
    this.#stageLayout = stageLayout;
    // Logical CSS pixels for the game, a backing store at the device pixel ratio up to the cap (spec 100 D1).
    const resolutionOptions = {
      devicePixelRatio: () => this.#windowTarget.devicePixelRatio,
      maxPixelRatio: this.#config.canvas?.maxPixelRatio,
    };
    const canvasMetrics = new CanvasMetricsProvider(
      canvas,
      stageLayout ? () => stageLayout.getViewport() : null,
      resolutionOptions,
    );
    canvasMetrics.resizeToViewport();
    const devFlags = this.#createDevFlags(this.#config);
    const contracts = new DependencyContractValidator({
      consumer: "GameCompositionRoot.build",
    });
    contracts.requireMethods(devFlags, "devFlags", [
      "isEnabled",
      "godModeValue",
      "isDebugEnabled",
    ]);
    contracts.requireMethods(this.#gameLoopGuard, "gameLoopGuard", [
      "acquire",
      "release",
      "getDiagnostics",
    ]);
    contracts.requireMethods(
      this.#startupMarks,
      "startupMarks",
      STARTUP_MARKS_METHODS,
    );
    if (this.#listenerCounter != null) {
      contracts.requireMethods(this.#listenerCounter, "listenerCounter", [
        "added",
        "removed",
      ]);
    }
    const audio = new BrowserAudioAdapter({ assets: this.#assets });
    const clock = new GameClock();
    // Debug events and session diagnostics exist only when DEV composes them; production gets inactive ports.
    const debugEvents =
      this.#createDebugEvents == null
        ? new InactiveDebugEvents()
        : this.#createDebugEvents({
            documentTarget: this.#documentTarget,
            isEnabled: () => devFlags.isDebugEnabled(),
          });
    const diagnostics =
      this.#createGameDiagnostics == null
        ? new InactiveGameDiagnostics()
        : this.#createGameDiagnostics({
            devFlags,
            debugEvents,
            documentTarget: this.#documentTarget,
          });
    contracts.requireMethods(debugEvents, "debugEvents", [
      "on",
      "emit",
      "clear",
    ]);
    contracts.requireMethods(diagnostics, "diagnostics", [
      "isDebugEnabled",
      "emit",
      "on",
      "subscribeHookedFishRuntimeUpdated",
      "dispose",
    ]);
    let runtime;
    try {
      runtime = await this.create(
        canvas,
        canvasMetrics,
        clock,
        debugEvents,
        devFlags,
        audio,
      );
    } catch (error) {
      stageLayout?.dispose();
      throw error;
    }
    if (stageLayout) {
      stageLayout.attachInventory(runtime.inventoryUI);
      runtime.stageLayout = stageLayout;
    }
    return new GameApplication({
      messages: FISHING_MESSAGES,
      canvas,
      canvasMetrics,
      config: this.#runtimeConfig,
      compositionRoot: this,
      devFlags,
      audio,
      debugEvents,
      diagnostics,
      listeners: new EventLifecycle(this.#listenerCounter),
      windowTarget: this.#windowTarget,
      documentTarget: this.#documentTarget,
      runtime,
      clock,
      fishDatabase: FISH_DB,
      logger: new ConsoleLogger(),
    });
  }

  async create(canvas, canvasMetrics, clock, debugEvents, devFlags, audio) {
    // Cold startup owns resources until successful construction transfers them to Application.
    const owned = [];
    const own = (value) => {
      if (value != null) owned.push(value);
      return value;
    };
    try {
      // The item stat override table reaches the Domain policy only through composition.
      const itemStatOverridePolicy = new ItemStatOverridePolicy({
        config: this.#config.itemStatOverrides,
      });
      const effectiveItemStatsResolver = new EffectiveItemStatsResolver({
        overridePolicy: itemStatOverridePolicy,
        // Spec 179 D10: how the condition lowers the quality (live).
        qualityCurve: () => this.#config.emission.wear.qualityCurve,
      });
      this.#validateRarityConfiguration();
      this.#validateItemProgressionConfiguration(effectiveItemStatsResolver);
      this.#validateDegradationColorConfiguration();
      const contracts = new DependencyContractValidator({
        stage: "bootstrap",
        consumer: "GameCompositionRoot.create",
      });
      // One image store for the 2D passes and the WebGL scene's textures (spec 105 D2).
      const imageAssets = new ImageAssetProvider();
      // Spec 166: set once the rod's Spine is composed; the lazy layer asks it long after composition.
      let spineAvailable = () => Promise.resolve(false);
      const assetTransport = new BrowserAssetTransport();
      contracts.requireMethods(imageAssets, "imageAssets", [
        "preload",
        "tryGet",
      ]);
      const assetLoadPlan = new AssetLoadPlan({
        plan: this.#assetLoadPlan,
        registry: this.#assets,
        sources: createAssetLoadSources({
          locations: this.#config.locations,
          itemDb: this.#itemDb,
        }),
        modules: Object.keys(GAME_FEATURE_MODULES),
      });
      this.#assetLoadGate = this.#createAssetLoadGate?.(assetLoadPlan) ?? null;
      this.#preload = own(
        new GameAssetPreloadFacade({
          assets: this.#assets,
          imageAssets,
          plan: assetLoadPlan,
          gate: this.#assetLoadGate,
          modules: GAME_FEATURE_MODULES,
          warmFile: (path) => assetTransport.warm(path),
          spineAvailable: () => spineAvailable(),
          scheduler: this.#windowTarget,
          now: () => this.#windowTarget.performance?.now?.() ?? Date.now(),
          // Background layers wait in a hidden tab, offline or with save-data (spec 047 FR-017, spec 157 D2).
          conditions: own(
            new BrowserLoadConditions({
              documentRef: this.#documentTarget,
              windowRef: this.#windowTarget,
            }),
          ),
        }),
      );
      // Config styles first: the scene and the 2D canvas draw the fight areas with one resolver (spec 107).
      const {
        rarityVisualResolver,
        degradationColorResolver,
        hudStyleResolver,
        fightAreaStyleResolver,
      } = this.#composeStyleResolvers();
      // Spec 179 stage E: the emission's darkening and blur. Made before the scene: with includeHud off the scene blurs
      // the world itself (TK-324.3). Visual only: the blur's irregular pulses draw from Math.random, never a gameplay stream.
      const emissionScreenEffect = new EmissionScreenEffect({ random: Math.random });
      // Spec 179 stage L (TK-374): the vodka's intoxication — its blur goes through the scene's blur too.
      const intoxicationEffect = new IntoxicationEffect({ random: Math.random });
      // The scene layer before the 2D surface: its mode decides whether the 2D canvas is transparent (spec 104 D6).
      const { sceneLayer, sceneRouter, transparentCanvas } = composeSceneLayer({
        config: this.#config,
        modeOverride: this.#sceneMode,
        documentTarget: this.#documentTarget,
        gameCanvas: canvas,
        canvasMetrics,
        images: imageAssets,
        clock,
        fightAreaStyles: fightAreaStyleResolver,
        probe: this.#frameProbe,
        logger: new ConsoleLogger(),
        getImageSize: (assetId) => this.#assets.sizeOf(assetId),
        preload: this.#preload,
        // Spec 180 D16: the location is composed later; its look overrides are read live once it is known.
        getLookOverrides: () => this.#config.locations?.map?.[this.#lookLocationId]?.weather?.look ?? null,
        getSceneBlurPx: () => sceneBlurPx(emissionScreenEffect.record) + intoxicationEffect.record.blurPx,
      });
      own(sceneLayer);
      contracts.requireMethods(sceneLayer, "sceneLayer", SCENE_LAYER_METHODS);
      const {
        surface,
        primitives,
        assetPreloadCoordinator,
        locationAssetLoader,
        locationDebugMapBuilder,
      } = this.#composeRenderingInfrastructure({
        canvas,
        canvasMetrics,
        contracts,
        transparentCanvas,
        imageAssets,
      });
      const {
        itemFreshnessResolver,
        itemChargeResolver,
        itemRarityResolver,
        itemProgressionResolver,
        itemConditionResolver,
        itemProgressionDebugProvider,
        itemRarityDomAdapter,
        itemProgressionDomAdapter,
        itemConditionDomAdapter,
      } = this.#composeItemModels({
        rarityVisualResolver,
        effectiveItemStatsResolver,
        contracts,
        degradationColorResolver,
      });
      const { victoryFeature, victoryWindow } = this.#composeOutcomeInteraction(
        { rarityVisualResolver, own },
      );
      this.#victoryFeature = victoryFeature;
      const {
        baitEffectivenessCatalogResolver,
        hookedFishProfileSynchronizer,
        fishRarityResolver,
        fishAnomalyVariantResolver,
        fishVisualVariantResolver,
        baitEffectivenessResolver,
      } = this.#composeFishModels({ contracts, itemFreshnessResolver });
      const rodAnimation = own(
        composeRodAnimation({
          windowTarget: this.#windowTarget,
          config: this.#runtimeConfig,
          scene: {
            layer: sceneLayer,
            router: sceneRouter,
            webgl: transparentCanvas,
          },
          assets: this.#assets,
          images: imageAssets,
          preload: this.#preload,
        }),
      );
      // Spec 166: the lazy layer warms Spine exports only where Spine plays.
      spineAvailable = rodAnimation.probeSpine;
      const boatFeature = own(
        new LazyFeature({
          name: "boat",
          preload: this.#preload,
          compose: ({ composeBoatAnimation }) =>
            composeBoatAnimation({
              windowTarget: this.#windowTarget,
              scene: {
                layer: sceneLayer,
                router: sceneRouter,
                webgl: transparentCanvas,
              },
              assets: this.#assets,
              preload: this.#preload,
              images: imageAssets,
            }),
        }),
      );
      const boatAnimation = {
        controller: new LazyBoatAnimationController(boatFeature),
        dispose: () => boatFeature.get()?.dispose?.(),
      };
      contracts.requireMethods(rodAnimation.controller, "rodAnimation", [
        "setSkin",
        "advance",
        "getAnchor",
        "getStatus",
        "setSpineEnabled",
        "getClips",
        "setClipEnabled",
        "getBones",
        "setBoneSetup",
        "exportSkeleton",
        "dispose",
      ]);
      const { pipeline } = this.#rendering.composePipeline({
        surface,
        imageAssets,
        primitives,
        hudStyleResolver,
        fightAreaStyleResolver,
        contracts,
        rarityVisualResolver,
        sceneRouter,
      });
      // The game clock comes before the location: startup loads only the background phase of the current game time
      // (spec 157 R4).
      const gameTimeClock = composeGameTime({
        storage: this.#windowTarget.localStorage,
        now: () => Date.now(),
        initialHours: this.#config.debug?.initialTime,
        timeScale: this.#config.debug?.timeScale || 1,
      });
      const {
        projector,
        locId,
        rng,
        locationResources,
        locCfg,
        location,
        locationMap,
        waterMetricSource,
        getWaterMetric,
      } = await this.#composeLocation({
        locationAssetLoader,
        startupHours: gameTimeClock.getHours(),
      });
      this.#startupMarks.mark(STARTUP_STAGES.location);
      const { inventory, castDistanceCalculator, physicsConfig } =
        this.#composePlayerInventory({
          own,
          itemRarityResolver,
          itemProgressionResolver,
          itemConditionResolver,
          itemFreshnessResolver,
          itemChargeResolver,
          baitEffectivenessCatalogResolver,
          effectiveItemStatsResolver,
          itemStatOverridePolicy,
        });
      const liveBait = composeLiveBait({
        storage: this.#windowTarget.localStorage,
        config: this.#config.liveBait,
        fishDb: FISH_DB,
        rng,
        synchronizeInventory: (items) =>
          inventory.synchronizeAquariumFeed(items),
        backpackSlots: inventory.backpackSlots,
      });
      const onFeedStorage = (event) => {
        if (event.key === "fishing_game_player_inventory_v2")
          liveBait.synchronizeInventory();
      };
      this.#windowTarget.addEventListener("storage", onFeedStorage);
      own({
        dispose: () =>
          this.#windowTarget.removeEventListener("storage", onFeedStorage),
      });
      // A new fishing session has no in-flight cast to own a persisted hook fish.
      liveBait.recoverInterruptedCast();
      // Spec 179 D8 (TK-369): the keepnet's radiation dose with the game frame.
      const keepnetRadiation = new KeepnetRadiationExposure({ liveBait, config: this.#config.liveBait });
      const liveBaitCandidate = new LiveBaitBaitCandidatePort(
        liveBait,
        FISH_DB,
      );
      const liveBaitMotionProfiles = new LiveBaitMotionProfileResolver(
        FISH_DB,
        this.#config.liveBait.motionSourceSpeciesId,
      );
      const createLiveBaitMotion = (speciesId) => {
        const physics = liveBaitMotionProfiles.resolve(speciesId);
        return physics
          ? new LiveBaitMotionAdapter({
              physics,
              multiplier: this.#config.liveBait.motionMultiplier,
              rng,
            })
          : null;
      };
      const { chumConfigObj, eq } = this.#composeChumConfig({
        inventory,
        effectiveItemStatsResolver,
      });
      this.#sessionServices = Object.freeze({
        liveBait,
        gameTime: gameTimeClock,
        assets: this.#assets,
        fishArt: this.#fishArt,
        openRoomLevel: (level) => {
          void this.#preload.setProgress({ openedRoomLevel: level });
        },
        // Spec 179 D12 (TK-371): the location's world as it goes on while the player is in the house (weather, the
        // emission) — the port for the house's future window layer; nothing reads it yet.
        getEnvironment: () => worldSystems?.env?.getSnapshot() ?? null,
      });
      // Spec 172 D7: one sea state (wind, night, storm) for the water's waves and the float's rocking. The environment
      // is composed with the world systems below, so it is read lazily.
      let worldSystems = null;
      const seaState = new SeaStateResolver({
        getEnvironment: () => worldSystems?.env?.getSnapshot() ?? null,
        getSettings: () => this.#config.canvas?.water?.seaState,
      });
      // Spec 172 / 180: what the scene's weather effects read each frame; one instance, so DevTools can hold the ash.
      // TK-373: the statuses' share of the radiation's hiss (the gas mask mutes it).
      const weatherRenderModel = new WeatherRenderModelBuilder({ getEnvironment: () => worldSystems?.env?.getSnapshot() ?? null,
        getGrainShare: () => this.#playerStatuses().modifier("radiation", "grain") });
      // Spec 128: the float's rocking, shared by the render model and the DEV scene section (its live status).
      const floatRocking = new FloatWaveRocking({
        getSettings: () => this.#config.canvas?.water,
        seaState,
      });
      const { systems } = this.#composeWorldSystems({
        // Spec 180 D15: DEV loads an on-demand image (the wave test background) into the shared image store.
        requestImage: (assetId) => this.#preload.request([assetId]),
        // Spec 180 D10: DevTools holds the ash's and the waves' strength.
        weatherRenderModel,
        seaState,
        projector,
        locId,
        rng,
        locationResources,
        locCfg,
        locationMap,
        waterMetricSource,
        getWaterMetric,
        own,
        canvas,
        hookedFishProfileSynchronizer,
        itemProgressionDebugProvider,
        itemProgressionResolver,
        chumConfigObj,
        debugEvents,
        devFlags,
        fishRarityResolver,
        fishAnomalyVariantResolver,
        fishVisualVariantResolver,
        baitEffectivenessResolver,
        inventory,
        clock,
        gameTimeClock,
        rodAnimation: rodAnimation.controller,
        boatAnimation: boatAnimation.controller,
        scene: { layer: sceneLayer, router: sceneRouter, floatRocking, fightBars: this.#fightBars },
      });
      worldSystems = systems;
      this.#weatherStatus = new WeatherStatusReader({
        getEnvironment: () => systems.env?.getSnapshot() ?? null,
        seaState,
        getWater: () => this.#config.canvas?.water,
      });
      this.#composeInventoryUi({
        inventory,
        systems,
        own,
        itemRarityDomAdapter,
        rarityVisualResolver,
        itemProgressionDomAdapter,
        itemConditionDomAdapter,
        degradationColorResolver,
        castDistanceCalculator,
        physicsConfig,
        liveBait,
        imageAssets,
        spineLoader: rodAnimation.spineLoader,
      });
      this.#startupMarks.mark(STARTUP_STAGES.inventory);
      const {
        world,
        fishing,
        equipment,
        net,
        castPenalty,
        depthUI,
        timeUI,
        holdUI,
        equipmentRules,
        baitRules,
        castRules,
        biteRules,
        chumRules,
        boatRules,
        playerCastRules,
      } = this.#composeRulesAndWorld({
        castDistanceCalculator,
        systems,
        location,
        canvasMetrics,
        clock,
        devFlags,
        debugEvents,
        eq,
        physicsConfig,
        own,
        gameTimeClock,
        imageAssets,
      });
      // Spec 104 D8, spec 105 D2: the scene's warm-up frame and the upload of every background phase of the location
      // happen during loading, not in the first frames of play.
      // Spec 127: the float art (every float's scene image and tip glow) loads and uploads here too, as the plan's
      // layer-one group "scene"; an image that fails to load leaves that float a bar.
      const floatArt = (await this.#preload.whenGroup("scene")).ids;
      // TK-183: the first frame renders on the 2D canvas; the Pixi scene warms up after ready.
      void sceneLayer.whenReady().then((ready) => {
        if (ready)
          sceneLayer.prepare([
            ...Object.values(
              systems.map.getBackgroundRenderData().assetIds,
            ).filter(Boolean),
            ...floatArt,
          ]);
      });
      // Spec 179 stage E: how the emission reaches the player (gas mask, the screen veil, the cast gate); spec 181: the
      // statuses weaken it, the gas mask in its slot holds its own.
      // TK-358: the statuses' end timer goes with the game.
      own(this.#playerStatuses());
      const gasMask = systems.gasMask;
      // Spec 179 D12 (TK-371): the player in the house — the location's effects on them stop, the world goes on.
      const housePresence = this.#housePresence;
      const emissionExposure = new EmissionExposure({ getEnvironment: () => systems.env.getSnapshot(),
        gasMask, statuses: this.#playerStatuses(), house: housePresence });
      // Spec 181 D4: the debuff «Радіація» while the location's radiation is above zero (checked with the frame).
      const radiationStatus = new RadiationStatusSource({ getEnvironment: () => systems.env.getSnapshot(),
        statuses: this.#playerStatuses(), house: housePresence });
      const emissionScreen = this.#composeEmissionScreen({ canvas, canvasMetrics, effect: emissionScreenEffect,
        intoxication: intoxicationEffect, sceneLayer,
        emissionExposure, own, radiationStatus });
      // Spec 179 D10 (TK-370): the radiation wears the items with a condition (its own `:wear` stream of the session).
      const emissionWear = new EmissionWearExposure({ inventory: systems.inventory,
        getWeather: () => this.#config.locations?.map?.[location.id]?.weather ?? null,
        getSettings: () => this.#config.emission.wear, rng: new SeededRng(`${this.#sessionSeed()}:wear`) });
      // The game is ready only once the plan's first layer has loaded (spec 157 R15).
      await this.#preload.whenLayer("layer-one");
      this.#startupMarks.mark(STARTUP_STAGES.scene);
      return {
        liveBait,
        keepnetRadiation,
        emissionWear,
        gasMask,
        housePresence,
        liveBaitCandidate,
        createLiveBaitMotion,
        location,
        rng,
        projector: systems.projector,
        map: systems.map,
        env: systems.env,
        input: systems.input,
        ui: systems.ui,
        chum: systems.chum,
        devicePower: systems.devicePower,
        radio: systems.radio,
        bite: systems.bite,
        inventory: systems.inventory,
        inventoryUI: systems.inventoryUI,
        keepnetUI: systems.keepnetUI,
        world,
        rendering: {
          weatherRenderModel,
          surface,
          imageAssets,
          assetPreloadCoordinator,
          locationAssetLoader,
          pipeline,
          sceneLayer,
          sceneRouter,
          locationDebugMapBuilder,
          hudStyleResolver,
          fightAreaStyleResolver,
          rarityVisualResolver,
          rodAnimation,
          boatAnimation,
          floatRocking,
          seaState,
          fishArt: this.#fishArt,
        },
        interaction: {
          victoryWindow,
        },
        fishRarityResolver,
        itemRarityResolver,
        fishAnomalyVariantResolver,
        fishVisualVariantResolver,
        fishing,
        equipment,
        net,
        castPenalty,
        depthUI,
        timeUI,
        holdUI,
        debugEvents,
        devFlags,
        audio,
        canvasMetrics,
        castDistanceCalculator,
        equipmentRules,
        baitRules,
        castRules,
        biteRules,
        chumRules,
        boatRules,
        playerCastRules,
        emissionExposure,
        emissionScreen,
      };
    } catch (error) {
      for (let index = owned.length - 1; index >= 0; index--) {
        try {
          owned[index].dispose?.();
        } catch (cleanupError) {
          new ConsoleLogger().error(cleanupError);
        }
      }
      throw error;
    }
  }

  // Spec 179 stage E: the emission's darkening and blur, one DOM veil updated once a frame (a page without a UI surface
  // has no veil: the effect still runs, nothing is drawn). TK-324.3: with includeHud off and the WebGL scene active the
  // scene blurs the world (PixiSceneBlur) and the veil only darkens; otherwise the veil's backdrop-filter blurs.
  #composeEmissionScreen({ canvas, canvasMetrics, effect, intoxication, sceneLayer, emissionExposure, own, radiationStatus }) {
    const veil = this.#uiSurface
      ? own(new EmissionVeilDomRenderer({ documentRef: this.#documentTarget, portalRoot: this.#uiSurface.portalRoot,
        gameCanvas: canvas }))
      : null;
    // Visual only: the shake's jolts draw from Math.random, never a gameplay stream.
    return composeEmissionScreen({ effect, veil, cameraShake: new EmissionCameraShake({ random: Math.random }), intoxication,
      sceneLayer, emissionExposure, radiationStatus, statuses: this.#playerStatuses(), getViewWidth: () => canvasMetrics.width,
      getConfig: () => this.#config });
  }

  // Canvas surface, image assets, offscreen canvases and the location asset loaders.
  #composeRenderingInfrastructure({
    canvas,
    canvasMetrics,
    contracts,
    transparentCanvas,
    imageAssets,
  }) {
    const surface = new Canvas2DSurface(canvas, {
      contextAttributes: { alpha: transparentCanvas },
      resolution: canvasMetrics,
    });
    const primitives = new CanvasPrimitives(surface);
    const canvasFactory = new OffscreenCanvasFactory();
    const assetPreloadCoordinator = new AssetPreloadCoordinator({
      imageAssets,
      resolveFishImage: (fish) => this.#fishArt.displayImagePath(fish),
      locationsConfig: this.#config.locations,
      assets: this.#assets,
      diagnostics: this.#readRenderDiagnostics(),
    });
    contracts.requireMethods(
      assetPreloadCoordinator,
      "assetPreloadCoordinator",
      [
        "preloadApplicationAssets",
        "preloadLocation",
        "preloadFishingAssets",
        "preloadVictoryAssets",
      ],
    );
    const locationAssetLoader = new LocationAssetLoader({
      imageAssets,
      canvasFactory,
      assets: this.#assets,
    });
    contracts.requireMethods(locationAssetLoader, "locationAssetLoader", [
      "load",
    ]);
    const locationDebugMapBuilder = this.#createOptionalDiagnostic(
      this.#createLocationDebugMapBuilder,
      "locationDebugMapBuilder",
      [{ canvasFactory }],
      ["build"],
    );
    return {
      surface,
      primitives,
      assetPreloadCoordinator,
      locationAssetLoader,
      locationDebugMapBuilder,
    };
  }

  // Config-driven HUD, fight area, outcome, rarity and degradation styles.
  #composeStyleResolvers() {
    const hudStyleResolver = new HudStyleResolver({
      hudStylesProvider: () => this.#config.ui?.hudStyles || {},
    });
    const fightAreaStyleResolver = new FightAreaStyleResolver({
      configProvider: () => this.#config.ui?.catchZone || {},
    });
    const rarityAnimationResolver = new RarityAnimationResolver();
    const rarityVisualResolver = new RarityVisualResolver({
      configProvider: () => this.#config.rarity?.visual || {},
      animationResolver: rarityAnimationResolver,
    });
    const degradationColorResolver = new DegradationColorResolver({
      configProvider: () => this.#config.degradationColors || {},
    });
    return {
      rarityVisualResolver,
      degradationColorResolver,
      hudStyleResolver,
      fightAreaStyleResolver,
    };
  }

  // Item rarity, condition, freshness and progression read models with their DOM adapters.
  #composeItemModels({
    rarityVisualResolver,
    effectiveItemStatsResolver,
    contracts,
    degradationColorResolver,
  }) {
    const itemRarityStrategyRegistry = new ItemRarityStrategyRegistry([
      new AuthoredItemRarityStrategy(),
    ]);
    const itemRarityResolver = new ItemRarityResolver({
      strategyRegistry: itemRarityStrategyRegistry,
    });
    const itemRarityDomAdapter = new ItemRarityDomAdapter({
      visualResolver: rarityVisualResolver,
    });
    const metricCapabilityProvider = (capabilityId) => (item) => {
      const groupId = item?.progressionProfile?.groupId;
      return this.#config.itemProgression?.groups?.[groupId]?.[capabilityId];
    };
    const itemConditionResolver = new ItemConditionResolver({
      profileProvider: metricCapabilityProvider("condition"),
      descriptorFactory: (values) => new ItemConditionDescriptor(values),
    });
    const itemFreshnessResolver = new ItemFreshnessResolver({
      profileProvider: metricCapabilityProvider("freshness"),
      descriptorFactory: (values) => new ItemFreshnessDescriptor(values),
    });
    // Spec 143: a battery's charge, the bounded metric of its "power.battery" group.
    const itemChargeResolver = new ItemBoundedMetricResolver({
      capabilityId: "charge",
      profileProvider: metricCapabilityProvider("charge"),
      descriptorFactory: (values) => new ItemConditionDescriptor(values),
    });
    const itemConditionDomAdapter = new ItemConditionDomAdapter();
    const itemMetricStrategyRegistry = new ItemMetricStrategyRegistry([
      new NumericStatMetricStrategy(),
      new DerivedStatMetricStrategy(),
      new TargetRangeMetricStrategy(),
      new CompositeMetricStrategy(),
    ]);
    const itemCatalogBaselineRegistry = new ItemCatalogBaselineRegistry({
      itemDb: this.#itemDb || {},
      strategyRegistry: itemMetricStrategyRegistry,
      effectiveStatsResolver: effectiveItemStatsResolver,
      logger: new ConsoleLogger(),
    });
    const itemRatingResolver = new ItemRatingResolver({
      strategyRegistry: itemMetricStrategyRegistry,
      baselineRegistry: itemCatalogBaselineRegistry,
    });
    const itemProgressionResolver = new ItemProgressionResolver({
      configProvider: () => this.#config.itemProgression || {},
      ratingResolver: itemRatingResolver,
      ratingTierResolver: new ItemRatingTierResolver(),
      qualityResolver: new ItemQualityResolver(),
      capacityResolver: new ItemCapacityResolver({
        effectiveStatsResolver: effectiveItemStatsResolver,
        messages: INVENTORY_RULE_MESSAGES,
      }),
      baselineRegistry: itemCatalogBaselineRegistry,
      effectiveStatsResolver: effectiveItemStatsResolver,
    });
    const itemProgressionVisualResolver = new ItemProgressionVisualResolver({
      rarityVisualResolver,
    });
    const itemProgressionDomAdapter = new ItemProgressionDomAdapter({
      visualResolver: itemProgressionVisualResolver,
      labels: ITEM_PROGRESSION_LABELS,
    });
    const itemProgressionDebugProvider = this.#createOptionalDiagnostic(
      this.#createItemProgressionDebugSnapshotProvider,
      "itemProgressionDebugProvider",
      [
        {
          itemDb: this.#itemDb || {},
          progressionResolver: itemProgressionResolver,
          effectiveStatsResolver: effectiveItemStatsResolver,
        },
      ],
      ["getSnapshots"],
    );
    contracts.requireMethods(itemRarityResolver, "itemRarityResolver", [
      "resolve",
    ]);
    contracts.requireMethods(
      degradationColorResolver,
      "degradationColorResolver",
      ["resolvePercent"],
    );
    contracts.requireMethods(itemRarityDomAdapter, "itemRarityDomAdapter", [
      "apply",
      "clear",
    ]);
    contracts.requireMethods(itemConditionResolver, "itemConditionResolver", [
      "resolve",
    ]);
    contracts.requireMethods(itemFreshnessResolver, "itemFreshnessResolver", [
      "resolve",
    ]);
    contracts.requireMethods(
      itemConditionDomAdapter,
      "itemConditionDomAdapter",
      ["apply", "clear"],
    );
    contracts.requireMethods(
      itemProgressionResolver,
      "itemProgressionResolver",
      ["resolve", "invalidate"],
    );
    contracts.requireMethods(
      itemProgressionDomAdapter,
      "itemProgressionDomAdapter",
      ["apply", "clear"],
    );
    return {
      itemFreshnessResolver,
      itemChargeResolver,
      itemRarityResolver,
      itemProgressionResolver,
      itemConditionResolver,
      itemProgressionDebugProvider,
      itemRarityDomAdapter,
      itemProgressionDomAdapter,
      itemConditionDomAdapter,
    };
  }

  // The victory window (spec 161) as a feature loaded after ready (spec 157 R12, TK-184). Until its module arrives a
  // show() waits for it, so a catch right after the start still opens the window.
  #composeOutcomeInteraction({ rarityVisualResolver, own }) {
    const victoryFeature = own(
      new LazyFeature({
        name: "victory",
        preload: this.#preload,
        compose: ({ composeVictoryFeature }) =>
          composeVictoryFeature({
            documentRef: this.#documentTarget,
            assets: this.#assets,
            mountNode: this.#uiSurface.portalRoot,
            rarityVisualResolver,
            resolveFishImage: (fish) => this.#fishArt.displayImagePath(fish),
            species: FISH_DB,
          }),
      }),
    );
    let pending = null;
    const victoryWindow = Object.freeze({
      show: (fish, handlers) => {
        const real = victoryFeature.get();
        if (real) {
          pending = null;
          real.show(fish, handlers);
          return;
        }
        pending = { fish, handlers };
        void victoryFeature.request().then((feature) => {
          if (!feature || !pending) return;
          const { fish: waiting, handlers: waitingHandlers } = pending;
          pending = null;
          feature.show(waiting, waitingHandlers);
        });
      },
      hide: () => {
        pending = null;
        victoryFeature.get()?.hide();
      },
    });
    return { victoryFeature, victoryWindow };
  }

  // Fish rarity, visual and anomaly variants, bait effectiveness and the DEV hooked fish synchronizer.
  #composeFishModels({ contracts, itemFreshnessResolver }) {
    const fishRarityResolver = new FishRarityResolver(this.#config.rarity);
    contracts.requireMethods(fishRarityResolver, "fishRarityResolver", [
      "resolve",
      "resolveLevel",
      "resolveForLevel",
      "resolveRarity",
    ]);
    const fishVisualVariantResolver = new FishVisualVariantResolver({
      assets: this.#assets,
      noneAnomalyIds: this.#config.rarity?.fish?.noneAnomalyIds,
    });
    const fishAnomalyVariantResolver = new FishAnomalyVariantResolver({
      noneAnomalyId: "none",
    });
    const baitEffectivenessResolver = new BaitEffectivenessResolver({
      gradePolicy: new BaitEffectivenessGradePolicy(),
      knowledgePolicy: new AlwaysKnownBaitEffectivenessPolicy(),
      freshnessResolver: itemFreshnessResolver,
      freshnessModifier: new BaitFreshnessModifier(),
      descriptorFactory: (values) => new BaitEffectivenessDescriptor(values),
    });
    const baitEffectivenessCatalogResolver =
      new BaitEffectivenessCatalogResolver({
        fishDatabase: this.#config.spawns,
        resolver: baitEffectivenessResolver,
      });
    contracts.requireMethods(
      baitEffectivenessResolver,
      "baitEffectivenessResolver",
      [
        "resolve",
        "resolveMultiplier",
        "resolveBestMultiplier",
        "resolveBestMatch",
      ],
    );
    contracts.requireMethods(
      baitEffectivenessCatalogResolver,
      "baitEffectivenessCatalogResolver",
      ["resolve"],
    );
    const hookedFishProfileSynchronizer = this.#createOptionalDiagnostic(
      this.#createHookedFishProfileSynchronizer,
      "hookedFishProfileSynchronizer",
      [
        {
          fishRarityResolver,
          fishVisualVariantResolver,
        },
      ],
      ["synchronize"],
    );
    return {
      baitEffectivenessCatalogResolver,
      hookedFishProfileSynchronizer,
      fishRarityResolver,
      fishAnomalyVariantResolver,
      fishVisualVariantResolver,
      baitEffectivenessResolver,
    };
  }

  // TK-321.2 (owner): the session's seed for every gameplay stream (the fish's bites and catches, weather, wind,
  // emission). Without CONFIG.debug.seed it is a fresh random 32-bit number per launch, so no two sessions repeat the
  // same random sequence (before, an unset seed fell back to one constant for everyone); a DEV seed keeps a session
  // repeatable for tests. Read once; DevTools shows it («ПОГОДА» → «сід сесії») to repeat a session on purpose.
  #sessionSeed() {
    if (this.#seed === null) {
      const crypto = this.#windowTarget?.crypto;
      this.#seed = resolveSessionSeed(this.#config.debug?.seed ?? this.#config.rng?.seed,
        crypto?.getRandomValues ? (values) => crypto.getRandomValues(values) : null);
    }
    return this.#seed;
  }

  // Current location, RNG, preloaded location resources and the viewport projector.
  // startupHours: the game time at startup; its background phases (base, and the overlay at dusk or dawn) load before
  // the game starts, the others right after it (spec 157 R4, spec 083 decision 3).
  async #composeLocation({ locationAssetLoader, startupHours }) {
    const location = new CurrentLocation(
      this.#config.locations,
      this.#config.player?.locationId,
    );
    const rng = new SeededRng(this.#sessionSeed());
    const locId = location.id;
    this.#lookLocationId = locId;
    const locCfg = location.config;
    const blend = backgroundTimeBlend(startupHours, { evening: 0, night: 0 });
    const layers = timeOfDayLayers(blend.evening, blend.night, {});
    const phases = [layers.base, layers.overlay].filter(Boolean);
    // The plan's layer-one starts here (its sources need the location and the startup phases); its "location" group is
    // the current phase and the depth map. The other phases are layer-two, after the first frame; the scene uploads each
    // one in the frame after it arrives.
    const roomProgress = new RoomProgress(
      HOUSE_CONFIG.room,
      new RoomProgressLocalStore(this.#windowTarget.localStorage).load(),
    );
    void this.#preload.start("layer-one", {
      locationId: locId,
      phases,
      openedRoomLevel: roomProgress.openedLevel,
    });
    const locationGroup = await this.#preload.whenGroup("location");
    if (locationGroup.status === "failed") {
      const error = new Error(
        `location:${locId} critical assets failed: ${locationGroup.error?.message || "load error"}`,
      );
      error.scope = `location:${locId}`;
      error.critical = true;
      throw error;
    }
    const locationResources = await locationAssetLoader.load(
      locId,
      locCfg,
      this.#config.locations,
      { phases },
    );
    // Session starts vary even when gameplay uses a fixed seed; sampling never advances gameplay RNG.
    const locationMap = new LocationMap(
      locId,
      this.#config.locations,
      rng,
      locationResources,
      { next: () => Math.random() },
    );
    const waterMetricResolver = new LocationWaterMetricResolver({
      pixelsPerMeter: new CastDistanceCalculator(this.#config).pixelsPerMeter,
      logger: new ConsoleLogger(),
    });
    const waterMetricSource = new LocationWaterMetricSource({
      map: locationMap,
      getLocations: () => this.#config.locations,
      resolver: waterMetricResolver,
    });
    const getWaterMetric = () => waterMetricSource.current();
    const worldPerspective = new WorldPerspective({ getWaterMetric });
    const projector = new ViewportProjector(
      this.#config.locations,
      locId,
      worldPerspective.getPerspective.bind(worldPerspective),
    );
    return {
      projector,
      locId,
      rng,
      locationResources,
      locCfg,
      location,
      locationMap,
      waterMetricSource,
      getWaterMetric,
    };
  }

  // Physics-backed line and cast rules and the player's inventory.
  #composePlayerInventory({
    own,
    itemRarityResolver,
    itemProgressionResolver,
    itemConditionResolver,
    itemFreshnessResolver,
    itemChargeResolver,
    baitEffectivenessCatalogResolver,
    effectiveItemStatsResolver,
    itemStatOverridePolicy,
  }) {
    // TK-421: the one adapter of the config composition (cached by the override revision); no uncached second one.
    const physicsConfig = this.#config.fightPhysicsConfig;
    if (typeof physicsConfig?.getLineConfig !== "function") {
      throw new TypeError("GameCompositionRoot requires config.fightPhysicsConfig (createProductionConfigContext)");
    }
    const castDistanceCalculator = new CastDistanceCalculator(this.#config);
    const lineRules = new LineCompatibilityRules(
      physicsConfig.getLineConfig() || {},
      { messages: INVENTORY_RULE_MESSAGES },
    );
    const runtimeConfigProvider = new InventoryRuntimeConfigProvider(
      this.#runtimeConfig,
      physicsConfig,
    );
    const inventory = own(
      createPlayerInventory({
        itemDB: this.#itemDb,
        // Spec 184 D6 (TK-377): DEV starts a new player with its own set.
        playerConfig: playerStartConfig(this.#config.player, this.#playerStart),
        events: new InventoryEventBridge(
          new BrowserEventTargetAdapter(this.#documentTarget),
        ),
        castDistanceCalculator,
        lineRules,
        runtimeConfigProvider,
        itemRarityResolver,
        itemProgressionResolver,
        itemConditionResolver,
        itemFreshnessResolver,
        itemChargeResolver,
        baitEffectivenessCatalogResolver,
        effectiveStatsResolver: effectiveItemStatsResolver,
        itemStatOverridePolicy,
        cache: this.#storageCache,
        assemblyProfileConfig: getInventoryAssemblyProfileConfig(),
        makeRandomId: createRandomInventoryId,
        now: () => Date.now(),
      }),
    );
    return { inventory, castDistanceCalculator, physicsConfig };
  }

  // Equipped items at startup and the chum service catalog projected through effective stats.
  #composeChumConfig({ inventory, effectiveItemStatsResolver }) {
    const eq = inventory.getEquipped();
    const chumConfigObj = { baits: {}, deliveryMethods: {} };
    const bootstrapItemDatabase = new ItemDatabase(this.#itemDb);
    const bootstrapStatsResolver = effectiveItemStatsResolver;
    const projectDefinition = (itemId) => {
      const definition = bootstrapItemDatabase.getItemData(itemId);
      if (!definition) return null;
      return {
        ...definition,
        effectiveStats: bootstrapStatsResolver.resolve({ definition }),
      };
    };
    if (this.#itemDb && this.#itemDb.chums) {
      for (const [key, item] of Object.entries(this.#itemDb.chums)) {
        chumConfigObj.baits[key] = projectDefinition(item.id);
      }
    }
    if (this.#itemDb && this.#itemDb.deliveryMethods) {
      const firstBoatKey = Object.keys(this.#itemDb.deliveryMethods)[0];
      if (firstBoatKey) {
        const boatDefinition = this.#itemDb.deliveryMethods[firstBoatKey];
        chumConfigObj.deliveryMethods.boat = projectDefinition(
          boatDefinition.id,
        );
      }
    }
    return { chumConfigObj, eq };
  }

  // Map, environment, input, game controls, device power, chum service and bite system; the inventory reads the boat's
  // charge from the battery in its slot (spec 143).
  // Spec 172 stage A (owner Q1): the weather and the wind draw from their own seeded stream, derived from the session's
  // seed, so weather never changes the fish's random numbers. The model reads the location's live weather settings.
  // Spec 179: the emission and the radiation have their own stream too (they never shift the weather's numbers).
  // TK-321.2: every stream derives from the one session seed (#sessionSeed: random per launch unless a DEV seed is set).
  #composeEnvironment({ locId, locCfg, gameTimeClock, devFlags }) {
    const seed = this.#sessionSeed();
    const weatherRng = new SeededRng(`${seed}:weather`);
    const windRng = new SeededRng(`${seed}:wind`);
    const emissionRng = new SeededRng(`${seed}:emission`);
    // Spec 182 (TK-351): the starfall's own stream (visual only, it never shifts the weather's numbers).
    const starfallRng = new SeededRng(`${seed}:starfall`);
    const getWeatherSettings = () =>
      this.#config.locations?.map?.[locId]?.weather ??
      locCfg?.weather ??
      null;
    // Spec 180 D3: the storm's and the wind's general settings (CONFIG.weather), the same on every location.
    const getGeneralWeather = () => this.#config.weather ?? null;
    const weather = new WeatherModel({
      rng: weatherRng,
      getSettings: getWeatherSettings,
      getGeneralSettings: getGeneralWeather,
    });
    const wind = new WindModel({
      rng: windRng,
      getSettings: () => getWeatherSettings()?.wind ?? null,
      getGeneralSettings: getGeneralWeather,
    });
    // Spec 179 D4 (TK-322.1): an emission begins only once the plan's group "location-states" has settled: it loads
    // after every phase of the map, and a progressive group settles with its full files, so the low copy never stands
    // for the emission's picture. A location without a state background has nothing to wait for.
    const emissionBackground = locCfg?.stateBackgroundAssets?.emission ?? "";
    let emissionArtReady = !emissionBackground;
    if (emissionBackground) {
      void this.#preload.whenGroup("location-states").then((group) => { emissionArtReady = group?.status === "ready"; });
    }
    const emission = new EmissionModel({
      rng: emissionRng,
      getSettings: getWeatherSettings,
      canStart: () => emissionArtReady,
    });
    const starfall = new StarfallNight({ rng: starfallRng, getSettings: () => getWeatherSettings()?.starfall ?? null });
    const environment = new EnvironmentSystem(
      locCfg,
      this.#config.debug?.initialTime ?? GAME_TIME_CONFIG.initialHours,
      weatherRng,
      this.#config.spawns,
      gameTimeClock,
      weather,
      wind,
      emission,
      starfall,
    );
    // Spec 187 D21: dev.html remembers «Автоматична погода» off (the DEV flag; production's flags are always off).
    if (devFlags.isEnabled("frozenWeather")) environment.setAutomaticWeather(false);
    return environment;
  }

  #composeWorldSystems({
    requestImage,
    weatherRenderModel,
    seaState,
    projector,
    locId,
    rng,
    locationResources,
    locCfg,
    locationMap,
    waterMetricSource,
    getWaterMetric,
    own,
    canvas,
    hookedFishProfileSynchronizer,
    itemProgressionDebugProvider,
    itemProgressionResolver,
    chumConfigObj,
    debugEvents,
    devFlags,
    fishRarityResolver,
    fishAnomalyVariantResolver,
    fishVisualVariantResolver,
    baitEffectivenessResolver,
    inventory,
    clock,
    gameTimeClock,
    rodAnimation,
    boatAnimation,
    scene,
  }) {
    const uiLogger = new ConsoleLogger();
    // Spec 143: battery consumption; pending consumption is written when the page hides or closes.
    const devicePower = own(
      new DevicePowerService({
        batteries: inventory,
        config: () => this.#config.power || {},
      }),
    );
    own(
      new BrowserPageHideListener({
        documentRef: this.#documentTarget,
        windowRef: this.#windowTarget,
        onHide: () => devicePower.flush(),
      }),
    );
    const systems = {
      projector,
      devicePower,
      map: locationMap,
      waterMetricSource,
      env: this.#composeEnvironment({ locId, locCfg, gameTimeClock, devFlags }),
      input: own(
        new InputController(canvas, Number(this.#config.ui?.rod?.x) || null, {
          runtimeConfig: this.#runtimeConfig,
          listeners: new EventLifecycle(this.#listenerCounter),
          fightInputActionComposer: new FightInputActionComposer(),
          ...(this.#stageLayout
            ? { getOriginX: () => this.#stageLayout.originX }
            : {}),
        }),
      ),
      ui: own(
        new GameControls(
          this.#config,
          this.#createUiLifecycle(
            own(
              this.#createOptionalDiagnostic(
                this.#createDevTools,
                "devTools",
                [
                  this.#config,
                  hookedFishProfileSynchronizer,
                  {
                    itemProgressionDebugProvider,
                    itemProgressionResolver,
                    // DEV item grant; DevTools exist only in Development, so production never calls it.
                    grantCatalogItem: (itemId, quantity) =>
                      inventory.grantCatalogItem(itemId, quantity),
                    assets: this.#assets,
                    // DEV Spine section (spec 099 Phase 4, spec 150): rod and boat controllers' DEV ports.
                    rodSpine: rodAnimation.controller ?? rodAnimation,
                    boatSpine: boatAnimation.controller ?? boatAnimation,
                    // DEV radio section (spec 142): status and discharging through the ordinary consumption path.
                    radio: {
                      getStatus: () =>
                        systems.radio.get()?.radio.getStatus() ?? {
                          status: "loading",
                          powered: false,
                          station: null,
                          country: "—",
                          stationCount: 0,
                          signal: null,
                        },
                      batteryPercent: () => {
                        const batteryId =
                          inventory.getEquipped()?.radioBattery?.instanceId;
                        return batteryId
                          ? systems.devicePower.read(batteryId).percent
                          : null;
                      },
                      discharge: (target) => {
                        const equipped = inventory.getEquipped();
                        const batteryId = equipped?.radioBattery?.instanceId;
                        const stored = batteryId
                          ? inventory.readBattery(batteryId)
                          : null;
                        if (!stored) return;
                        const units = Math.max(
                          0,
                          ((systems.devicePower.read(batteryId).percent -
                            target) /
                            100) *
                            stored.capacityUnits,
                        );
                        systems.devicePower.consume({
                          deviceId: "dev",
                          batteryInstanceId: batteryId,
                          unitsPerSecond: units,
                          seconds: 1,
                        });
                        systems.devicePower.flush();
                        systems.radio.get()?.radio.update();
                      },
                    },
                    // DEV weather section (spec 172 stage A, spec 178): the environment's weather & wind models.
                    weather: {
                      getModel: () => systems.env?.weather ?? null,
                      // TK-398: «Автоматична погода» — the environment owns the switch and passes it to every model.
                      isAutomatic: () => systems.env?.automaticWeather ?? true,
                      setAutomatic: (on) => systems.env?.setAutomaticWeather(on),
                      getWindModel: () => systems.env?.wind ?? null,
                      // Spec 179: the emission model (parts, intensity, radiation and its DEV override).
                      getEmissionModel: () => systems.env?.emission ?? null,
                      // Spec 182 stage E: the starfall's night (state, hold, a night or a bolide now).
                      getStarfallModel: () => systems.env?.starfall ?? null,
                      // TK-354.1: the «Зорепад» test switch moves the game clock to the night.
                      setGameHour: (hours) => gameTimeClock?.setHours(hours) ?? false,
                      // Spec 180 D15: on-demand images for DEV (the wave test background).
                      requestImage,
                      // Spec 180 D10: the ash's and the waves' strength held by hand (null: automatic).
                      holdAsh: (strength) => weatherRenderModel.holdAsh(strength),
                      holdWaves: (scale) => seaState.holdAmplitude(scale),
                      // TK-367: the live state the «Керування» switches follow, and the water current held by hand.
                      getAshHold: () => weatherRenderModel.ashHold,
                      getAshStrength: () => weatherRenderModel.ashStrength,
                      getWavesHold: () => seaState.amplitudeHold,
                      getWavesScale: () => seaState.state.amplitudeScale,
                      getCurrentHold: () => systems.env?.currentSpeedOverride ?? null,
                      getCurrentSpeed: () => systems.env?.resolveCurrent(locCfg?.environment?.current ?? null)
                        ?.speedPxPerSec ?? null,
                      holdCurrent: (speed) => systems.env?.setCurrentSpeedOverride(speed),
                      // TK-321.2: the session's seed (CONFIG.debug.seed repeats this session).
                      sessionSeed: this.#sessionSeed(),
                      locationId: locId,
                      // TK-271 / Spec 178: wind direction and continuous strength by hand (null: automatic).
                      getWind: () => systems.env?.getSnapshot()?.wind ?? null,
                      setWind: (direction) =>
                        systems.env?.setWindOverride(direction),
                      setWindStrength: (strength) =>
                        systems.env?.setWindStrengthOverride(strength),
                      triggerWindGust: () =>
                        systems.env?.triggerWindGust?.() ?? false,
                    },
                    // DEV keepnet section (TK-227): fill to a share of the capacity through the ordinary keep/release commands.
                    // Spec 181 D5: the player's statuses for «СТАТУСИ» (give, take, the active ones).
                    statuses: this.#playerStatusesPort(),
                    keepnet: {
                      getView: () => this.#sessionServices.liveBait.getView(),
                      keepCatch: (fish) =>
                        this.#sessionServices.liveBait.keepCatch(fish),
                      releaseCatch: (id) =>
                        this.#sessionServices.liveBait.releaseCatch(id),
                      releaseBait: (id) =>
                        this.#sessionServices.liveBait.releaseBait(id),
                      species: FISH_DB,
                      imagePathOf: (fish) => this.#fishArt.imagePathOf(fish),
                    },
                    // DEV scene section (spec 104 D5): the scene layer's DEV methods and the router's runtime switch.
                    scene,
                  },
                ],
                ["dispose"],
              ),
            ),
          ),
          {
            cache: this.#storageCache,
            labels: HUD_LABELS,
            landingNetArt: this.#itemDb.nets.net_basic.skin.thumbnail,
            assets: this.#assets,
            icons: composeHudIcons({
              documentRef: this.#documentTarget,
              assets: this.#assets,
            }),
            fullscreenControl: own(
              new FullscreenControl({
                documentRef: this.#documentTarget,
                mountNode:
                  this.#uiSurface?.mountRoot || this.#documentTarget.body,
                label: HUD_LABELS.fullscreen,
                onError: (error) =>
                  uiLogger.warn(
                    `Error attempting to enable full-screen mode: ${error.message}`,
                  ),
              }),
            ),
            mountNode: this.#uiSurface?.mountRoot || this.#documentTarget.body,
            toolbarMountNode:
              this.#toolbarMountNode ||
              this.#uiSurface?.mountRoot ||
              this.#documentTarget.body,
            netMountNode:
              this.#tackleMountNode ||
              this.#uiSurface?.mountRoot ||
              this.#documentTarget.body,
            documentRef: this.#documentTarget,
            frameScheduler: this.#windowTarget,
          },
        ),
      ),
      chum: own(
        new ChumService(locId, chumConfigObj, getWaterMetric, {
          cache: this.#storageCache,
          configEvents: this.#documentTarget,
          rng,
          now: () => clock.realNow,
          gameTime: gameTimeClock,
          legacyTimeScale: this.#config.debug?.timeScale,
          devicePower,
          onBoatReturned: (context) => inventory.handleBoatReturned?.(context),
          // Spec 151: the cargo slot is spent at the drop, a lost boat leaves the inventory with its battery and cargo,
          // and a saved boat is restored from the equipped boat item.
          consumeBoatChum: (slotIndex) =>
            inventory.consumeEquipped(`deliveryChums_${slotIndex}`, 1),
          onBoatLost: ({ rootInstanceId }) =>
            inventory.consumeItem(rootInstanceId, 1),
          isInertialMotion: () =>
            this.#config.ui?.boat?.inertialMotion === true,
          // Spec 154: boat routes on the current map, with the boat physics' water test (GameWorld.checkWater).
          routePlanner: new BoatRoutePlanner({
            getRevision: () => locationMap.getRevision(),
            getCellSize: () => this.#config.locations.cellSize,
            getBounds: () =>
              locationMap.getCastableBoundsVirtual(
                this.#config.locations.cellSize,
              ),
            isWater: (x, y) =>
              !!locationMap.getCellAtVirtualPos(
                x,
                y,
                this.#config.locations.cellSize,
              ) && locationMap.isCastableAt(x, y),
          }),
          findBoatItem: (rootInstanceId) => {
            const boatItem = inventory.getEquipped().delivery;
            return boatItem?.instanceId === rootInstanceId ? boatItem : null;
          },
        }),
      ),
      bite: new BiteSystem(
        this.#config.spawns,
        this.#config,
        rng,
        debugEvents,
        fishRarityResolver,
        fishAnomalyVariantResolver,
        fishVisualVariantResolver,
        baitEffectivenessResolver,
        devFlags,
      ),
      inventory,
    };
    // Spec 151 D5: the inventory leaves a boat on the water unchanged (its slot, battery and cargo).
    inventory.setBusyDevices({
      rootInstanceIds: () => systems.chum.rootInstanceIdsAway(),
    });
    // Spec 185 D9 (TK-385): on the location under radiation or an emission the gas mask's filters change one at a time;
    // in the house (no radiation reaches the player) and without either — freely.
    inventory.setFilterSwapRestriction({
      isActive: () => {
        if (this.#housePresence.isInHouse()) return false;
        const snapshot = systems.env.getSnapshot();
        const phase = snapshot?.emission?.phase;
        return Number(snapshot?.radiation) > 0 || (typeof phase === "string" && phase !== "idle");
      },
    });
    // Spec 181 D3: the HUD indicator column under the clock — the radio first, then the status badges.
    const indicatorColumn = this.#uiSurface ? own(new HudIndicatorColumn({ documentRef: this.#documentTarget,
      mountNode: this.#uiSurface.mountRoot })) : null;
    systems.radio = this.#composeRadio({
      own,
      inventory,
      devicePower,
      weather: systems.env,
      mountNode: indicatorColumn?.element ?? null,
    });
    // Spec 185 (TK-382…TK-384): the gas mask protects through its filters (their time is spent like a battery's charge);
    // its HUD indicator (condition, cracks) stands after the radio, before the status badges.
    systems.gasMask = this.#composeGasMask({ own, inventory, devicePower,
      mountNode: indicatorColumn?.element ?? null });
    if (indicatorColumn) this.#composeStatusBadges({ own, mountNode: indicatorColumn.element, devFlags });
    this.#composeGeigerCounter({ own, environment: systems.env });
    // A device card's charge is its battery's (null without a battery: no bar); battery and gas_filter cards read live charge directly.
    inventory.setDeviceChargeProvider?.((deviceItem) => {
      const batteryId =
        deviceItem?.itemType === "battery" || deviceItem?.itemType === "gas_filter"
          ? deviceItem?.instanceId
          : devicePower.batteryOf(deviceItem?.instanceId);
      if (!batteryId) return null;
      return { current: devicePower.read(batteryId).percent, maximum: 100 };
    });
    return { systems };
  }

  // Spec 142: the field radio receiver, a feature loaded after the first frame (spec 157 R12): the asset load plan
  // warms it up after ready, the radio's editor asks for it on first use. Until it arrives there is no HUD indicator and
  // no radio controls; a radio left on in the preferences starts once it has.
  #composeRadio({ own, inventory, devicePower, weather, mountNode }) {
    const config = () => this.#config.radio || {};
    // DEV only: the main parameters of the enabled sound effects as sliders (TK-098); null in production.
    const tuning = this.#createRadioEffectTuning?.({ config }) || null;
    const chargeColors = new DegradationColorResolver({ configProvider: () => this.#config.degradationColors || {} });
    const radio = own(
      new LazyFeature({
        name: "radio",
        preload: this.#preload,
        compose: ({ composeRadioFeature }) =>
          composeRadioFeature({
            windowTarget: this.#windowTarget,
            documentTarget: this.#documentTarget,
            config,
            assets: this.#assets,
            storageCache: this.#storageCache,
            inventory,
            devicePower,
            weather,
            mountNode: mountNode || this.#uiSurface?.mountRoot || this.#documentTarget.body,
            onActivate: () => this.#radioEditorOpener?.(),
            // Spec 181 stage F: the battery's charge in the degradation palette (the shared meters' colours).
            chargeColor: (percent) => chargeColors.resolvePercent(percent).cssColor ?? "var(--ui-success)",
            tuning,
          }),
      }),
    );
    radio.onReady((feature) =>
      feature.radio.setBiting(this.#stateName === "biting"),
    );
    return radio;
  }

  // Spec 185: GasMaskProtection (filters, protection, wear) and its HUD indicator; the gathered wear is written when the
  // page hides or closes, as the filters' time.
  #composeGasMask({ own, inventory, devicePower, mountNode }) {
    const gasMask = own(new GasMaskProtection({ getEquipped: () => inventory.getEquipped(), power: devicePower,
      statuses: this.#playerStatuses(), inventory, getSettings: () => this.#config.emission.gasMask }));
    own(new BrowserPageHideListener({ documentRef: this.#documentTarget, windowRef: this.#windowTarget,
      onHide: () => gasMask.flush() }));
    if (mountNode) {
      const palette = new DegradationColorResolver({ configProvider: () => this.#config.degradationColors || {} });
      own(new GasMaskHudIndicator({ documentRef: this.#documentTarget, mountNode, reader: () => gasMask.read(),
        subscribe: (handler) => inventory.onInventoryChanged(handler),
        icons: composeHudIcons({ documentRef: this.#documentTarget, assets: this.#assets }), labels: STATUS_LABELS,
        levelColor: (percent) => palette.resolvePercent(percent).cssColor ?? "var(--ui-success)",
        scheduler: this.#windowTarget }));
    }
    return gasMask;
  }

  // Spec 181 D3 (TK-343): the player's statuses as round badges under the radio; the fill's colours come from the
  // degradation palette (full, half, a fifth left).
  // TK-380: a hold removes a debuff only with the DEV God mode flag (production's inactive flags: never).
  #composeStatusBadges({ own, mountNode, devFlags }) {
    const palette = new DegradationColorResolver({ configProvider: () => this.#config.degradationColors || {} });
    const color = (percent, fallback) => { const resolved = palette.resolvePercent(percent);
      return resolved.available ? resolved.cssColor : fallback; };
    own(new StatusHudBadges({
      documentRef: this.#documentTarget,
      mountNode,
      statuses: this.#playerStatuses(),
      icons: composeHudIcons({ documentRef: this.#documentTarget, assets: this.#assets }),
      labels: STATUS_LABELS,
      colors: () => ({ full: color(100, "var(--ui-success)"), half: color(50, "var(--ui-warning)"),
        low: color(20, "var(--ui-danger)") }),
      scheduler: this.#windowTarget,
      now: () => this.#windowTarget.performance.now(),
      canRemoveByHold: () => devFlags.isEnabled("removeDebuffsByHold"),
    }));
  }

  // Spec 181 D5: the DEV port of the player's statuses (TK-378.1: built where its checks build it).
  #playerStatusesPort() {
    return createPlayerStatusesDevPort(this.#playerStatuses());
  }

  #playerStatuses() {
    this.#playerStatusEffects ??= new PlayerStatusEffects({ now: () => this.#windowTarget.performance.now(),
      getDefinitions: () => this.#config.statusEffects, scheduler: this.#windowTarget });
    return this.#playerStatusEffects;
  }

  // Spec 179 stage D, TK-339: the Geiger counter's clicks, faster with the location's radiation (CONFIG.ui.audio.geiger).
  // Its own random (never the gameplay rng) and its own AudioContext, opened by the player's first gesture.
  #composeGeigerCounter({ own, environment }) {
    const seed = new Uint32Array(1);
    this.#windowTarget.crypto?.getRandomValues?.(seed);
    const rng = new SeededRng(seed[0] || 0x6e16e5);
    const random = () => rng.next();
    const counter = own(new WebAudioGeigerCounter({
      windowRef: this.#windowTarget,
      planner: new GeigerClickPlanner({ rng: random }),
      getSettings: () => this.#config.ui?.audio?.geiger ?? null,
      // TK-371.2: nothing of the location reaches the player in the house — the counter is quiet there.
      getRadiation: () => this.#housePresence.feltRadiation(environment.getSnapshot()?.radiation ?? 0),
      random,
    }));
    own(new MonotonicIntervalTicker({ windowRef: this.#windowTarget, intervalMs: 50,
      now: () => this.#windowTarget.performance.now(), onTick: () => counter.tick() }));
    own(new BrowserPageHideListener({ documentRef: this.#documentTarget, windowRef: this.#windowTarget,
      onHide: () => counter.setPageHidden(true), onShow: () => counter.setPageHidden(false) }));
  }

  // The radio editor's controls over the lazily loaded radio: none until it arrives (the open editor refreshes then).
  #radioControlsRenderer(radio, domFactory) {
    let renderer = null;
    const current = () =>
      (renderer ??= radio.get()?.createControlsRenderer(domFactory) ?? null);
    return {
      supports: (item) => current()?.supports(item) === true,
      render: (options) => current().render(options),
      dispose: () => renderer?.dispose(),
    };
  }

  // Inventory UI over the composed facade and item read-model adapters.
  #composeInventoryUi({
    inventory,
    systems,
    own,
    itemRarityDomAdapter,
    rarityVisualResolver,
    itemProgressionDomAdapter,
    itemConditionDomAdapter,
    degradationColorResolver,
    castDistanceCalculator,
    physicsConfig,
    liveBait,
    imageAssets,
    spineLoader = null,
  }) {
    const inventoryFacade = inventory.inventoryFacade;
    if (!inventoryFacade) {
      throw new Error("Inventory composition is required");
    }
    systems.inventoryUI = own(
      InventoryUiBootstrap.create({
        facade: inventoryFacade,
        assets: this.#assets,
        progressive: this.#preload,
        spineLoader,
        createDeviceControlsRenderer: (domFactory) =>
          this.#radioControlsRenderer(systems.radio, domFactory),
        documentRef: this.#documentTarget,
        mountNode: this.#uiSurface?.mountRoot || this.#documentTarget.body,
        buttonMountNode:
          this.#toolbarMountNode ||
          this.#uiSurface?.mountRoot ||
          this.#documentTarget.body,
        uiSurface: this.#uiSurface,
        warningTimers: new BrowserTimeoutScheduler(),
        onAction: (action) => inventory.dispatchInventoryAction(action),
        rarityDomAdapter: itemRarityDomAdapter,
        rarityVisualResolver,
        progressionDomAdapter: itemProgressionDomAdapter,
        conditionDomAdapter: itemConditionDomAdapter,
        degradationColorResolver,
        balanceParameterResolver: new InventoryBalanceParameterResolver({
          castDistanceCalculator,
          retrieveSpeedCalculator: new ReelRetrieveSpeedCalculator(),
          reelConfig: physicsConfig?.getReelConfig?.() || {},
          physicsConfig: this.#config.physics,
          debugConfig: this.#config.debug?.inventory,
          rarityVisualResolver,
        }),
      }),
    );
    systems.radio.onReady(() => systems.inventoryUI?.refreshWhenOpen());
    const itemEditor = own(
      new LazyFeature({
        name: "item-editor",
        preload: this.#preload,
        compose: (module) => module,
      }),
    );
    itemEditor.onReady(() => systems.inventoryUI?.refreshWhenOpen());
    this.#radioEditorOpener = () => {
      void itemEditor.request();
      const radio = systems.radio.get()?.radio;
      // The first use before the radio has arrived waits for it (spec 157 R12).
      if (!radio) {
        void systems.radio.request().then((feature) => {
          if (feature) this.#radioEditorOpener?.();
        });
        return;
      }
      const status = radio.getStatus();
      const needsBatteryFeedback =
        status?.status === "no-battery" || !radio.hasPower();
      if (needsBatteryFeedback) {
        systems.inventoryUI?.openSlotEditor("radio", {
          feedbackSlotId: "battery",
          tone: "error",
          message: RADIO_LABELS.noPowerWarning,
        });
      } else {
        systems.inventoryUI?.openSlotEditor("radio");
      }
    };
    const keepnetUI = InventoryUiBootstrap.createKeepnet({
      documentRef: this.#documentTarget,
      assets: this.#assets,
      fishArt: this.#fishArt,
      progressive: this.#preload,
      liveBait,
      inventoryUI: systems.inventoryUI,
      degradationColorResolver,
      uiSurface: this.#uiSurface,
      buttonMountNode:
        this.#toolbarMountNode ||
        this.#uiSurface?.mountRoot ||
        this.#documentTarget.body,
    });
    if (keepnetUI) systems.keepnetUI = own(keepnetUI);
    // Spec 162 stage 2: the chosen live bait on the hook, shared by the bait switcher and the keepnet cards.
    const liveBaitHook = new LiveBaitHookController({
      liveBait,
      iconAssetOf: (imagePath) => this.#fishArt.displayIdOf(imagePath),
      inventory: {
        getEquipped: () => inventory.getEquipped(),
        get isLocked() {
          return inventory.isLocked;
        },
        removeHookBait: (instanceId) =>
          inventory.dispatchInventoryAction({
            type: InventoryActionType.CONSUMABLE_SLOT_LONG_PRESS,
            kind: "bait",
            slotIndex: 0,
            instanceId,
          }),
      },
    });
    inventoryFacade.setLiveBaitHook(liveBaitHook);
    inventoryFacade.setItemEffects(this.#playerStatuses());
    systems.inventoryUI.setLiveBaitHook(liveBaitHook);
    keepnetUI?.setLiveBaitHook(liveBaitHook);
    // Spec 163 stage 2: the backpack shows a stack per species chosen with «В інвентар».
    const liveBaitStacks = new LiveBaitStackView({
      liveBait,
      iconAssetOf: (imagePath) => this.#fishArt.displayIdOf(imagePath),
    });
    inventoryFacade.setLiveBaitStacks(liveBaitStacks);
    systems.inventoryUI.setLiveBaitStacks(liveBaitStacks);
    const selector = own(
      composeInventorySelector({
        documentRef: this.#documentTarget,
        windowRef: this.#windowTarget,
        uiSurface: this.#uiSurface,
        mountNode:
          this.#selectorMountNode ||
          this.#uiSurface?.mountRoot ||
          this.#documentTarget.body,
        inventoryUI: systems.inventoryUI,
        keepnetUI,
        config: this.#config,
        logger: new ConsoleLogger(),
        // The equipped rod's art in the selector, when the player changes the rod: ahead of the background (spec 157 D2).
        requestArtwork: (ids) => this.#preload.request(ids),
        equipmentSource: inventory,
        assets: this.#assets,
        progressive: this.#preload,
        keepnetPercent: () => this.#keepnetPercent(),
        // Spec 157 R15: the selector's artwork is the plan's layer-two group "selector" (after the first frame).
        preloadArtwork: () =>
          this.#preload.whenGroup("selector").then((group) => {
            if (group.status === "failed") throw group.error;
          }),
      }),
    );
    // The selector's artwork waits for the started game (spec 157 R11); its sectors show sprite symbols until then.
    this.#deferredAssetLoads.push(() => {
      void selector.loadArtwork();
    });
    // Spec 157 TK-174: the classic shortcuts swap their sprite icons for the backpack and keepnet art.
    this.#deferredAssetLoads.push(() => {
      systems.inventoryUI.showShortcutArtwork();
      keepnetUI?.showShortcutArtwork();
    });
    // Spec 157 R5: every keepnet fill stage warms up as the plan's layer-two group "keepnet-stages".
    return {};
  }

  // Gameplay rules, the game world, fishing controller and HUD widgets.
  #composeRulesAndWorld({
    castDistanceCalculator,
    systems,
    location,
    canvasMetrics,
    clock,
    devFlags,
    debugEvents,
    eq,
    physicsConfig,
    gameTimeClock,
    own,
    imageAssets,
  }) {
    const equipmentRules = new EquipmentRules(
      castDistanceCalculator,
      this.#config,
      INVENTORY_RULE_MESSAGES,
    );
    const baitRules = new BaitRules();
    const castRules = new CastRules(equipmentRules, devFlags);
    const biteRules = new BiteRules(baitRules);
    const chumRules = new ChumRules();
    const boatRules = new BoatRules();
    const playerCastRules = new PlayerCastRules(boatRules, equipmentRules);
    const world = new GameWorld({
      map: systems.map,
      env: systems.env,
      chum: systems.chum,
      projector: systems.projector,
      location,
      canvasMetrics,
      clock,
      locationConfig: this.#config.locations,
      waterMetricSource: systems.waterMetricSource,
      isZoneMotionPaused: () => devFlags.isEnabled("pauseDynamicZones"),
    });
    const equipment = new EquipmentService(systems.inventory);
    const fishing = new FishingController({
      inventory: systems.inventory,
      equipment,
      devFlags,
      equipmentRules,
      baitRules,
      debugEvents,
      logger: new ConsoleLogger(),
    });
    const net = new Net(
      eq.net || { active: false, maxWeight: 0, length: 10 },
      physicsConfig?.getDistanceConfig?.() || {},
    );
    const castPenalty = new CastPenalty();
    const mountNode = this.#uiSurface?.mountRoot || this.#documentTarget.body;
    const depthUI = own(
      composeDepthSelector({
        documentRef: this.#documentTarget,
        mountNode: this.#depthMountNode || mountNode,
        uiSurface: this.#uiSurface,
        itemDb: this.#itemDb,
        assets: this.#assets,
      }),
    );
    const timeUI = own(
      this.#createTimeDisplay
        ? this.#createTimeDisplay({
            documentRef: this.#documentTarget,
            mount: mountNode,
            clock: gameTimeClock,
            assets: this.#assets,
          })
        : composeTimeDisplay({
            documentRef: this.#documentTarget,
            mount: mountNode,
            clock: gameTimeClock,
            assets: this.#assets,
          }),
    );
    const holdUI = own(
      new HoldCharges({
        labels: HUD_LABELS,
        documentRef: this.#documentTarget,
        mountNode,
      }),
    );
    return {
      world,
      fishing,
      equipment,
      net,
      castPenalty,
      depthUI,
      timeUI,
      holdUI,
      equipmentRules,
      baitRules,
      castRules,
      biteRules,
      chumRules,
      boatRules,
      playerCastRules,
    };
  }

  createApplicationServices({
    runtime,
    appPorts,
    config,
    clock,
    rng,
    devFlags,
    runtimeConfig,
    audio,
    debugEvents,
    canvasMetrics,
    biteEnvData,
  }) {
    // Cold startup owns resources until successful construction transfers them to Application.
    const owned = [];
    const own = (value) => {
      if (value != null) owned.push(value);
      return value;
    };
    try {
      const contracts = new DependencyContractValidator({
        stage: "bootstrap",
        consumer: "GameCompositionRoot.createApplicationServices",
      });
      const { fightService, castService, debugService } =
        this.#composeFishingServices({
          config,
          rng,
          clock,
          runtime,
          appPorts,
          debugEvents,
          devFlags,
          runtimeConfig,
        });

      const { biteEnvironmentService } = this.#composeBiteEnvironment({
        runtime,
        appPorts,
        clock,
        biteEnvData,
        config,
      });

      const castRodControl = new CastRodControl({
        config,
        projector: runtime.projector,
        canvasMetrics,
        getBaseRodVirtualPos: appPorts.getBaseRodVirtualPos,
      });
      const { stateMachine, stateDepsFactory } = this.#composeStateMachine({
        runtime,
        config,
        devFlags,
        audio,
        fightService,
        appPorts,
        rng,
        clock,
        own,
        castRodControl,
      });

      const { chumController } = this.#composeChumController({
        own,
        runtime,
        clock,
        config,
        rng,
        appPorts,
      });
      this.#composeDrinkControl({ own, runtime });

      const { frameBuilder } = this.#rendering.composeFrameBuilders({
        runtime,
        config,
        canvasMetrics,
        appPorts,
        clock,
        contracts,
        fightService,
        fightBars: this.#fightBars,
        devFlags,
      });
      const { renderCoordinator } = this.#rendering.composeCoordinator({
        stateMachine,
        frameBuilder,
        runtime,
        appPorts,
        contracts,
      });

      const loop = new GameLoop(
        clock,
        (dt) => appPorts.update(dt),
        () => appPorts.draw(),
        this.#gameLoopGuard,
        this.#frameProbe,
      );

      const viewportFacade = new GameViewportFacade({
        rodVisualOffsetSystem: new RodVisualOffsetSystem(),
        world: runtime.world,
        projector: runtime.projector,
        canvasMetrics,
        config,
        biteEnvironmentService,
        getCastRodScreenX: () => castRodControl.getScreenX(),
      });

      return {
        castService,
        castRodControl,
        fightService,
        debugService,
        biteEnvironmentService,
        viewportFacade,
        stateDepsFactory,
        stateMachine,
        chumController,
        renderCoordinator,
        loop,
        debugEvents,
      };
    } catch (error) {
      for (let index = owned.length - 1; index >= 0; index--) {
        try {
          owned[index].dispose?.();
        } catch (cleanupError) {
          new ConsoleLogger().error(cleanupError);
        }
      }
      throw error;
    }
  }

  // Casting and fight services and the optional DEV debug service.
  #composeFishingServices({
    config,
    rng,
    clock,
    runtime,
    appPorts,
    debugEvents,
    devFlags,
    runtimeConfig,
  }) {
    const { castService, fightService } = composeFishingServices({
      config,
      rng,
      hookEscapeRng: new SeededRng(`${this.#sessionSeed()}:hookEscape`),
      clock,
      stepClock: () => clock.highResolutionNow(),
      devFlags,
      runtimeConfig,
      equipmentRules: runtime.equipmentRules,
      baitRules: runtime.baitRules,
      castDistanceCalculator: runtime.castDistanceCalculator,
      getRodVirtualPos: appPorts.getRodVirtualPos,
      getDynamicBounds: appPorts.getDynamicBounds,
      getWaterMetric: appPorts.getWaterMetric,
      castReadinessEvaluator: (equipment) =>
        runtime.inventory.evaluateCastReadiness?.(equipment),
      debugEvents,
      // Developer diagnostics of the fight and the catch only where DEV composes a logger (TK-257).
      catchResolutionLogger: this.#createDiagnosticsLogger?.() ?? null,
      fightLogger: this.#createDiagnosticsLogger?.() ?? null,
      isCatchResolutionLogEnabled: this.#isCatchResolutionLogEnabled,
      // The DEV fight snapshot exists only when Development startup composes its builder.
      fightDiagnosticsBuilder:
        this.#createFightDiagnosticsBuilder == null
          ? null
          : this.#createFightDiagnosticsBuilder(),
    });

    const debugService = this.#createOptionalDiagnostic(
      this.#createDebugService,
      "debugService",
      [config],
      ["update"],
    );
    return { fightService, castService, debugService };
  }

  // Bite environment queries over the world, location and live bite data.
  #composeBiteEnvironment({ runtime, appPorts, clock, biteEnvData, config }) {
    const biteEnvironmentService = new BiteEnvironmentService({
      world: runtime.world,
      env: runtime.env,
      chum: runtime.chum,
      inventory: runtime.inventory,
      floatRef: appPorts.getFloat,
      clock,
      castPenalty: runtime.castPenalty,
      equipmentRules: runtime.equipmentRules,
      getCurrentHookDepth: appPorts.getCurrentHookDepth,
      getCastStartTime: appPorts.getCastStartTime,
      getDayOfWeek: appPorts.getDayOfWeek,
      getTimeScale: () => config.debug?.timeScale || 1,
      getGameStateName: appPorts.getGameStateName,
      consumeExpiredFeederChum: (eq) =>
        runtime.fishing.consumeExpiredFeederChum(eq),
      biteEnvData,
    });
    return { biteEnvironmentService };
  }

  // Game states with their dependency factory.
  #composeStateMachine({
    runtime,
    config,
    devFlags,
    audio,
    fightService,
    appPorts,
    rng,
    clock,
    own,
    castRodControl,
  }) {
    const stateFactoryRoot = {
      logger: new ConsoleLogger(),
      inventory: runtime.inventory,
      input: runtime.input,
      projector: runtime.projector,
      bite: runtime.bite,
      castRodControl,
      ui: runtime.ui,
      config,
      equipmentRules: runtime.equipmentRules,
      baitRules: runtime.baitRules,
      castRules: runtime.castRules,
      biteRules: runtime.biteRules,
      chumRules: runtime.chumRules,
      boatRules: runtime.boatRules,
      playerCastRules: runtime.playerCastRules,
      devFlags,
      audio,
      depthUI: runtime.depthUI,
      holdUI: runtime.holdUI,
      fishing: runtime.fishing,
      fight: fightService,
      netRef: appPorts.getNet,
      rng,
      clock,
      castPenalty: runtime.castPenalty,
      getCastStartTime: appPorts.getCastStartTime,
      getChumCastDistance: appPorts.getChumCastDistance,
      isAimingChum: appPorts.isAimingChum,
      eatenBaits: appPorts.eatenBaits,
      currentHookDepthRef: appPorts.currentHookDepthRef,
      floatRef: appPorts.getFloat,
      canPlayerCast: appPorts.canPlayerCast,
      getMaxHookDepth: appPorts.getMaxHookDepth,
      checkWater: appPorts.checkWater,
      getBiteEnv: appPorts.getBiteEnv,
      getDynamicBounds: appPorts.getDynamicBounds,
      getWaterMetric: appPorts.getWaterMetric,
      getRodVirtualPos: appPorts.getRodVirtualPos,
      getScreenOffsetRatio: appPorts.getScreenOffsetRatio,
      victoryWindow: runtime.interaction.victoryWindow,
      liveBait: runtime.liveBait,
      onCatchResult: (result) => runtime.keepnetUI?.showCatchResult(result),
      liveBaitCandidate: runtime.liveBaitCandidate,
      getLiveBaitMotion: appPorts.getLiveBaitMotion,
      hookedFishOverride: this.#createOptionalDiagnostic(
        this.#createHookedFishOverride,
        "hookedFishOverride",
        [
          {
            config,
            biteRules: runtime.biteRules,
            devFlags,
            fishRarityResolver: runtime.fishRarityResolver,
            fishVisualVariantResolver: runtime.fishVisualVariantResolver,
          },
        ],
        ["apply"],
      ),
      setState: appPorts.setState,
      castLine: appPorts.castLine,
      markInvalidCast: appPorts.markInvalidCast,
      showMissingRodInventoryWarning: appPorts.showMissingRodInventoryWarning,
      showMissingReelInventoryWarning: appPorts.showMissingReelInventoryWarning,
      showMissingLineInventoryWarning: appPorts.showMissingLineInventoryWarning,
      showGasMaskRequiredWarning: appPorts.showGasMaskRequiredWarning,
      emissionCastGate: appPorts.emissionCastGate,
      setInvalidCastMarker: appPorts.setInvalidCastMarker,
      panViewport: appPorts.panViewport,
      isDebugEnabled: appPorts.isDebugEnabled,
      emitDebugEvent: appPorts.emitDebugEvent,
      subscribeConfigUpdated: appPorts.subscribeConfigUpdated,
      getViewportSize: appPorts.getViewportSize,
    };

    const stateDepsFactory = new StateDepsFactory(stateFactoryRoot);
    const stateMachine = own(
      new StateMachine({
        stateRegistry: (name) => {
          const states = {
            scouting: ScoutingState,
            waiting: WaitingState,
            biting: BitingState,
            playing: PlayingState,
            failed: FailedState,
            victory: VictoryState,
          };
          const StateClass = states[name];
          if (!StateClass) throw new Error(`Unknown game state: ${name}`);
          return new StateClass(stateDepsFactory.create(name));
        },
        // Spec 142 stage 5: the radio gets quieter during a bite (its «Тихіше при кльові» switch).
        onStateChanged: (name) => {
          appPorts.onStateChanged(name);
          this.#stateName = name;
          if (name === "biting" || name === "victory") {
            void this.#victoryFeature?.request();
          }
          runtime.radio.get()?.radio.setBiting(name === "biting");
        },
      }),
    );
    return { stateMachine, stateDepsFactory };
  }

  // Chum and bait boat control with its HUD button.
  #composeChumController({ own, runtime, clock, config, rng, appPorts }) {
    const chumController = own(
      new ChumController({
        messages: FISHING_MESSAGES,
        inventory: runtime.inventory,
        chum: runtime.chum,
        projector: runtime.projector,
        inventoryUI: runtime.inventoryUI,
        fishing: runtime.fishing,
        location: runtime.location,
        clock,
        config,
        rng,
        getViewportSize: appPorts.getViewportSize,
        panViewport: appPorts.panViewport,
        depthUI: runtime.depthUI,
        getDynamicBounds: appPorts.getDynamicBounds,
        getWaterMetric: appPorts.getWaterMetric,
        getRodVirtualPos: appPorts.getRodVirtualPos,
        checkWater: appPorts.checkWater,
        markInvalidCast: appPorts.markInvalidCast,
        canPlayerCast: appPorts.canPlayerCast,
        getGameStateName: appPorts.getGameStateName,
        devicePower: runtime.devicePower,
        createUi: (onClick) =>
          new ChumControls(onClick, {
            labels: HUD_LABELS,
            assets: this.#assets,
            icons: composeHudIcons({
              documentRef: this.#documentTarget,
              assets: this.#assets,
            }),
            documentRef: this.#documentTarget,
            mountNode:
              this.#toolbarMountNode ||
              this.#uiSurface?.mountRoot ||
              this.#documentTarget.body,
          }),
        chumRules: runtime.chumRules,
        boatRules: runtime.boatRules,
      }),
    );
    return { chumController };
  }

  // Spec 184 D4 (TK-376): the HUD drink button over the drink slot: redrawn on each inventory change, a tap drinks one
  // (also while fishing); a refused drink shows its warning like the chum button's.
  #composeDrinkControl({ own, runtime }) {
    const inventory = runtime.inventory;
    const control = own(new DrinkHudControl({
      documentRef: this.#documentTarget,
      mountNode: this.#toolbarMountNode || this.#uiSurface?.mountRoot || this.#documentTarget.body,
      assets: this.#assets,
      labels: HUD_LABELS,
      onDrink: () => {
        const result = inventory.useEquipped("drink");
        if (!result?.success && result?.warning) runtime.inventoryUI?.showWarning(result.warning);
      },
    }));
    const refresh = () => control.update(inventory.getEquipped()?.drink ?? null);
    const stop = inventory.onInventoryChanged(refresh);
    own({ dispose: () => stop() });
    refresh();
  }

  #validateRarityConfiguration() {
    new RarityConfigValidator().assertValid({
      rarityConfig: this.#config.rarity,
      fishDb: this.#config.spawns?.fishes || [],
      itemDb: this.#itemDb || {},
      mapDb: this.#config.locations?.map || {},
    });
  }

  #validateItemProgressionConfiguration(effectiveStatsResolver) {
    new ItemProgressionConfigValidator({ effectiveStatsResolver }).assertValid({
      progressionConfig: this.#config.itemProgression,
      itemDb: this.#itemDb || {},
    });
  }

  #validateDegradationColorConfiguration() {
    new DegradationColorConfigValidator().assertValid(
      this.#config.degradationColors,
    );
  }

  #createOptionalDiagnostic(factory, name, args, methods) {
    if (factory == null) return null;
    const value = factory.apply(this, args);
    return new DependencyContractValidator({
      consumer: "GameCompositionRoot",
    }).requireMethods(value, name, methods);
  }

  #readRenderDiagnostics() {
    const diagnostics = this.#getRenderDiagnostics?.();
    if (diagnostics != null) {
      new DependencyContractValidator({
        consumer: "GameCompositionRoot",
      }).requireMethods(diagnostics, "renderDiagnostics", [
        "recordAssetRequestCreated",
        "recordRenderPassCreated",
        "recordFrameCreated",
        "recordBufferGrowth",
      ]);
    }
    return diagnostics;
  }

  #createUiLifecycle(devTools) {
    return devTools == null ? null : { dispose: () => devTools?.dispose?.() };
  }
}

class LazyBoatAnimationController {
  #feature;
  #lastDescriptor = null;
  #spineEnabled = true;

  constructor(feature) {
    this.#feature = feature;
    feature.onReady((instance) => {
      if (this.#lastDescriptor && instance?.controller) {
        instance.controller.setDescriptor(this.#lastDescriptor);
      }
    });
  }

  setDescriptor(descriptor) {
    this.#lastDescriptor = descriptor;
    const real = this.#feature.get()?.controller;
    if (real) real.setDescriptor(descriptor);
    else void this.#feature.request();
  }

  advance(boat, context) {
    const real = this.#feature.get()?.controller;
    return real ? real.advance(boat, context) : null;
  }

  // Spec 166: the boat's static picture without Spine, or null (also while the boat module loads).
  getStaticPicture() {
    return this.#feature.get()?.controller?.getStaticPicture() ?? null;
  }

  get scene() {
    return this.#feature.get()?.controller?.scene ?? null;
  }

  setSpineEnabled(enabled) {
    this.#spineEnabled = enabled;
    this.#feature.get()?.controller?.setSpineEnabled(enabled);
  }

  isSpineEnabled() {
    return (
      this.#feature.get()?.controller?.isSpineEnabled() ?? this.#spineEnabled
    );
  }

  getStatus() {
    return (
      this.#feature.get()?.controller?.getStatus() ?? {
        status: "loading",
        reason: "module loading",
      }
    );
  }

  getClips() {
    return this.#feature.get()?.controller?.getClips() ?? [];
  }

  setClipEnabled(clipName, enabled) {
    this.#feature.get()?.controller?.setClipEnabled(clipName, enabled);
  }

  getBones() {
    return this.#feature.get()?.controller?.getBones() ?? [];
  }

  setBoneSetup(boneName, values) {
    this.#feature.get()?.controller?.setBoneSetup(boneName, values);
  }

  getBoneEdits() {
    return this.#feature.get()?.controller?.getBoneEdits() ?? new Map();
  }

  exportSkeleton() {
    return this.#feature.get()?.controller?.exportSkeleton() ?? null;
  }

  dispose() {
    this.#feature.get()?.dispose?.();
  }
}
