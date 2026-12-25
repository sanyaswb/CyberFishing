import { DEVELOPMENT_PLAYER_START } from "../../dev/data/development_player_start.js";
import { RadioEffectTuning } from "../../dev/radio/radio_effect_tuning.js";
import { ConsoleLogger } from "../../platform/browser/diagnostics/console_logger.js";
import { LocalStorageCache } from "../../platform/browser/storage/local_storage_cache.js";
import { WaterMetric } from "../../game/domain/locations/water_metric.js";
import { GameplayOverrideReader } from "../../dev/runtime/gameplay_override_reader.js";
import { BrowserDebugAdapter } from "../../dev/runtime/browser_debug_adapter.js";
import { BrowserGameLifecycle } from "../../platform/browser/runtime/browser_game_lifecycle.js";
import { CONFIG } from "../../game/config/runtime/game_config.js";
import { composeDevConfigValidation } from "./dev_config_validation_composition.js";
import { DebugService } from "../../dev/runtime/debug_service.js";
import { DevFlagsProvider } from "../../dev/runtime/dev_flags_provider.js";
import { DevInventorySplitSource } from "../../dev/runtime/dev_inventory_split_source.js";
import { DevTools } from "../../dev/tools/dev_tools.js";
import { DevToolsParameterTooltipProvider } from "../../dev/tools/dev_tools_parameter_tooltip_provider.js";
import { DevToolsUI } from "../../dev/tools/dev_tools_ui.js";
import { DevToolsDependencyFeedback } from "../../dev/services/dev_tools_dependency_feedback.js";
import { BrowserTimeoutScheduler } from "../../platform/browser/time/browser_timeout_scheduler.js";
import { EventBus } from "../../engine/events/event_bus.js";
import { EventLifecycle } from "../../engine/events/event_lifecycle.js";
import { FISH_DB } from "../../game/config/databases/fish_database.js";
import { FightDiagnosticsSnapshotBuilder } from "../../dev/fishing/fight_diagnostics_snapshot_builder.js";
import { FixedCatchFishFactory } from "../../dev/fishing/fixed_catch_fish_factory.js";
import { FixedCatchHook } from "../../dev/fishing/fixed_catch_hook.js";
import { Game } from "../production/game.js";
import { GameCompositionRoot } from "../production/game_composition_root.js";
import { DEV_FIGHT_BARS } from "../../dev/data/development_fight_bars.js";
import { FightBarVisibility } from "../../game/presentation/hud/fight_bar_visibility.js";
import { GameDebugFacade } from "../../dev/runtime/game_debug_facade.js";
import { ActiveGameLoopGuard } from "../../platform/browser/runtime/active_game_loop_guard.js";
import { GameVersionBadge } from "../production/game_version_badge.js";
import { GameToolbar } from "../../platform/browser/ui/game_toolbar.js";
import { HookedFishProfileSynchronizer } from "../../dev/fishing/hooked_fish_profile_synchronizer.js";
import { ITEM_DB } from "../../game/config/databases/item_catalog.js";
import { ItemProgressionDebugSnapshotProvider } from "../../dev/items/item_progression_debug_snapshot_provider.js";
import { LocationDebugMapBuilder } from "../../dev/location/location_debug_map_builder.js";
import { ZoneEditorState } from "../../dev/location/zone_editor_state.js";
import { ZoneEditorConfigEdits } from "../../dev/location/zone_editor_config_edits.js";
import { ZoneEditorBrowserPort } from "../../dev/location/zone_editor_browser_port.js";
import { ZoneEditorFullscreen } from "../../dev/location/zone_editor_fullscreen.js";
import { BrowserFullscreen } from "../../platform/browser/ui/browser_fullscreen.js";
import { CastableDependentZones } from "../../dev/location/castable_dependent_zones.js";
import { CastableZoneReadings } from "../../dev/location/castable_zone_readings.js";
import { ZoneEditorGeometryBuilder } from "../../dev/location/zone_editor_geometry_builder.js";
import { ZoneEditorDragController } from "../../dev/location/zone_editor_drag_controller.js";
import { ZoneMaskEditor } from "../../dev/location/zone_mask_editor.js";
import { ZoneDrawing } from "../../dev/location/zone_drawing.js";
import { DevCheatInput } from "../../dev/tools/dev_cheat_input.js";
import { LocationDebugRenderFrameBuilder } from "../../dev/location/location_debug_render_frame_builder.js";
import { ManagedListenerCounter } from "../../dev/services/managed_listener_counter.js";
import { MemoryLeakWatchdog } from "../../dev/services/memory_leak_watchdog.js";
import { OVERLAY_MODULES } from "../../dev/overlay/config/overlay_modules_config.js";
import { OverlaySettingsStore } from "../../dev/overlay/overlay_settings_store.js";
import { PROJECT_VERSION_CONFIG } from "../../game/presentation/version/project_version.js";
import { PROJECT_RELEASE_NOTES } from "../../dev/version/project_release_notes.js";
import { RenderAllocationDiagnostics } from "../../dev/diagnostics/render_allocation_diagnostics.js";
import { WorldDebugRenderer } from "../../dev/rendering/world_debug_renderer.js";
import {
  activateBrowserStartupInterface,
  getBrowserStartupEnvironment,
  publishBrowserStartupConfig,
} from "../../platform/browser/runtime/browser_startup_environment.js";
import { createDebugConsoleRuntime } from "./debug_console_bootstrap.js";
import { createDebugOverlayRuntime } from "./debug_overlay_bootstrap.js";
import { composeFightBalanceWindows } from "./fight_balance_windows_composition.js";
import { DevAssetLoadPlanStore } from "../../dev/assets/dev_asset_load_plan_store.js";
import { AssetLoadGate } from "../../dev/assets/asset_load_gate.js";
import { DevLoadStepperSettings } from "../../dev/assets/dev_load_stepper_settings.js";
import { DevWeatherSettings } from "../../dev/weather/dev_weather_settings.js";
import { AssetLoadStepPlan } from "../../engine/assets/asset_load_step_plan.js";
import { ASSET_LOAD_PLAN } from "../../game/config/raw/assets/asset_load_plan.js";
import { ASSET_REGISTRY } from "../../game/config/generated/asset_registry.js";
import { AssetRegistry } from "../../engine/assets/asset_registry.js";
import { createAssetLoadSources } from "../production/asset_load_sources.js";
import { createProductionConfigContext } from "../production/game_config_composition.js";
import { UiSurfaceAdapter } from "../../platform/browser/dom/ui_surface_adapter.js";
import { composeDevTimeDisplay } from "./dev_time_composition.js";
import { composeHouseVisit } from "../production/house_visit_composition.js";
import { createDevHouseScreenFactory } from "./dev_house_screen_composition.js";
import { FrameProfiler } from "../../dev/diagnostics/frame_profiler.js";
import { PerformanceStartupMarks } from "../../platform/browser/diagnostics/performance_startup_marks.js";
import { STARTUP_STAGES } from "../../engine/diagnostics/startup_stages.js";
import { markStartupReady } from "../production/startup_ready_signal.js";
import { showStartupFailure } from "../production/startup_failure_composition.js";

let startup;
// One loop guard and one listener counter per page: a restarted DEV game shares them with the previous one.
let gameLoopGuard;
let listenerCounter;

export function startDevelopmentGame() {
  if (startup) return startup;
  const requested = startGame();
  startup = requested;
  requested.catch((error) => {
    if (startup === requested) startup = null;
    new ConsoleLogger().error(
      "[Bootstrap] CyberFishing DEV startup failed.",
      error,
    );
    showStartupFailure();
  });
  return requested;
}

async function startGame() {
  const { windowTarget, documentTarget } = getBrowserStartupEnvironment();
  // Spec 157 R9: the same stage marks as production; the DEV startup overlay reads them.
  const startupMarks = new PerformanceStartupMarks({
    performance: windowTarget.performance,
    rootElement: documentTarget.documentElement,
  });
  startupMarks.mark(STARTUP_STAGES.entry);
  // DEV page switches: ?screen=house opens the House after startup; ?scene=webgl|canvas picks the scene mode (spec 104);
  // ?location=<id> starts on that location (spec 130 D2: the location editor's "Відкрити локацію").
  const pageParams = new windowTarget.URLSearchParams(
    windowTarget.location.search,
  );
  const requestedLocation = pageParams.get("location");
  const configRuntime = createProductionConfigContext((config) => {
    if (
      requestedLocation &&
      Object.hasOwn(config.locations.map, requestedLocation)
    )
      config.locations.currentLocationId = requestedLocation;
    config.debug.godMode.enabled = true;
    config.debug.fixedCatch.enabled = true;
    config.liveBait = {
      ...config.liveBait,
      visual: { ...config.liveBait.visual, showZone: true },
    };
  });
  startupMarks.mark(STARTUP_STAGES.config);
  publishBrowserStartupConfig(
    windowTarget,
    configRuntime,
    Object.freeze({ ...PROJECT_VERSION_CONFIG, notes: PROJECT_RELEASE_NOTES }),
  );
  const disposeInterface = activateBrowserStartupInterface(documentTarget, () =>
    GameVersionBadge.mountById(),
  );
  const browserLifecycle = new BrowserGameLifecycle(windowTarget);
  browserLifecycle.cleanupPreviousGame();
  const uiSurface = new UiSurfaceAdapter({
    hostElement: documentTarget.body,
    documentRef: documentTarget,
    windowRef: windowTarget,
    viewport: true,
  });
  const badge = documentTarget.getElementById("gameVersionBadge");
  const toolbar = new GameToolbar({
    documentRef: documentTarget,
    mountNode: uiSurface.mountRoot,
    versionBadge: badge,
  });
  const developmentMount = documentTarget.createElement("div");
  developmentMount.className = "game-shell__dev-ui";
  uiSurface.portalRoot.appendChild(developmentMount);
  gameLoopGuard ??= new ActiveGameLoopGuard({
    logger: new ConsoleLogger(),
    warningTarget: windowTarget,
  });
  listenerCounter ??= new ManagedListenerCounter();
  const debugModules = { ...(CONFIG.debug?.consoleModules || {}) };
  const debugModulesSource = () => debugModules;
  const settingsStore = new OverlaySettingsStore(OVERLAY_MODULES);
  // Spec 101: one DEV frame profiler for the game loop, the render passes, the Spine rod and the overlay.
  const frameProfiler = new FrameProfiler();
  const readRenderInfo = () => {
    const canvas = documentTarget.getElementById("gameCanvas");
    if (!canvas) return null;
    const cssWidth = Number.parseFloat(canvas.style.width) || canvas.width || 1;
    const memory = windowTarget.performance?.memory;
    return {
      backingWidth: canvas.width,
      backingHeight: canvas.height,
      pixelRatio: Number((canvas.width / cssWidth).toFixed(2)),
      memoryMb: memory ? memory.usedJSHeapSize / 1048576 : null,
    };
  };
  // DEV window positions and section states share the game's storage prefix.
  const storageCache = new LocalStorageCache({
    storage: windowTarget.localStorage,
    logger: new ConsoleLogger(),
  });
  // Spec 157 D6: the owner's edited asset load plan (DevTools), used from the next start.
  const assetLoadPlanStore = new DevAssetLoadPlanStore({
    cache: storageCache,
    basePlan: ASSET_LOAD_PLAN,
    registry: new AssetRegistry(ASSET_REGISTRY),
    logger: new ConsoleLogger(),
    sources: createAssetLoadSources({
      locations: CONFIG.locations,
      itemDb: ITEM_DB,
    }),
  });
  // Spec 167: step-by-step loading (DevTools), chosen for the next start; the gate exists only while the mode is on.
  const loadStepperSettings = new DevLoadStepperSettings({
    cache: storageCache,
  });
  // Spec 187 D21: «Автоматична погода» off is remembered between starts of dev.html (DEV only).
  const weatherSettings = new DevWeatherSettings({ cache: storageCache });
  let assetLoadGate = null;
  const createAssetLoadGate = loadStepperSettings.isEnabled()
    ? (plan) =>
        (assetLoadGate = new AssetLoadGate({
          steps: new AssetLoadStepPlan(plan).steps,
          now: () => windowTarget.performance.now(),
        }))
    : null;
  const godMode = new GameplayOverrideReader(CONFIG);
  const itemCatalog = ITEM_DB;
  const zoneEditorState = new ZoneEditorState();
  let editorMap = null;
  let dependentZones = null;
  const zoneEdits = new ZoneEditorConfigEdits({
    config: CONFIG,
    getMap: () => editorMap,
  });
  const mapCatalog = CONFIG.locations.map;
  const configValidation = composeDevConfigValidation({
    configRuntime,
    itemCatalog,
  });
  let consoleRuntime, overlayRuntime, game, watchdog;
  let readLocationMetric = null;
  let timeControl = null;
  let devTools = null;
  // TK-252: the open DevTools panel reads the live data (ACTIVE FISH in the fight) with Overlay off; spec 168: so do the
  // balance windows ACTIVE FISH / ACTIVE ROD while they are on.
  let balanceWindows = null;
  const isLiveDataRequested = () =>
    devTools?.isOpen === true || balanceWindows?.isLiveDataRequested() === true;
  const cheatInput = new DevCheatInput({
    target: windowTarget,
    scheduler: windowTarget,
    fetchCommand: (...args) => windowTarget.fetch(...args),
    createAbortController: () => new windowTarget.AbortController(),
    open: () => devTools?.open(),
  });
  const maskEditor = new ZoneMaskEditor({
    state: zoneEditorState,
    config: CONFIG,
    getMap: () => editorMap,
    writeConfig: (path, value) => devTools?.updateConfig(path, value),
  });
  const zoneDrawing = new ZoneDrawing({
    state: zoneEditorState,
    config: CONFIG,
    getMap: () => editorMap,
    writeConfig: (path, value) => devTools?.updateConfig(path, value),
  });
  let zoneEditorDrag = null;
  let compositionRoot = null;
  // The House is a screen of this page (spec 084), composed over the session's live bait and clock. Spec 179 D12
  // (TK-371): the game goes on under it (the world without drawing). The HUD's house button is production's only
  // (TK-371.3, owner): this page keeps its DevTools button in that corner and opens the house from DevTools
  // («Відкрити будинок», ?screen=house) directly for testing.
  const houseVisit = composeHouseVisit({
    documentTarget,
    uiSurface,
    logger: new ConsoleLogger(),
    entryControl: false,
    game: {
      requestHouseEntry: () => game?.requestHouseEntry() === true,
      enterHouse: () => game?.enterHouse(),
      leaveHouse: () => game?.leaveHouse(),
    },
    createHouseScreen: createDevHouseScreenFactory({
      documentTarget,
      windowTarget,
      uiSurface,
      config: CONFIG,
      getSessionServices: () => compositionRoot.getSessionServices(),
      getGameTimeControl: () => timeControl,
      getDevTools: () => devTools,
    }),
  });
  const openHouse = () => houseVisit.openDirect();
  let gameReady = false;
  let disposed = false;
  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    cheatInput.dispose();
    browserLifecycle.removePagehideListener(cleanup);
    houseVisit.dispose();
    zoneEditorDrag?.dispose();
    watchdog?.dispose();
    balanceWindows?.dispose();
    overlayRuntime?.dispose();
    frameProfiler.dispose();
    consoleRuntime?.dispose();
    disposeInterface?.();
    if (gameReady) game?.dispose();
    toolbar.dispose();
    uiSurface.dispose();
    browserLifecycle.clearPublishedHandles(game, watchdog, cleanup);
    startup = null;
  };
  try {
    consoleRuntime = createDebugConsoleRuntime({
      config: CONFIG,
      debugModulesSource,
      documentTarget,
      windowTarget,
      logger: windowTarget.console,
      getWaterMetric: () => readLocationMetric?.(),
    });
    overlayRuntime = createDebugOverlayRuntime({
      config: CONFIG,
      baseConfig: configRuntime.baseConfig,
      settingsStore,
      documentTarget,
      windowTarget,
      storageCache,
      uiSurface,
      mountNode: developmentMount,
      frameProfiler,
      readRenderInfo,
      gameVersion: PROJECT_VERSION_CONFIG.version,
      // Spec 157 D6: the asset load plan's state, from the composition once it exists.
      readAssetLoadStatus: () =>
        compositionRoot?.getAssetLoadStatus?.() ?? null,
      // TK-291: the weather and the waves right now for the overlay «ПОГОДА й хвилі».
      readWeather: () => compositionRoot?.getWeatherReading?.() ?? null,
      // Spec 177 (TK-296): hyperlinks in overlays open DevTools at the corresponding parameter.
      revealDevToolsParameter: (path) => devTools?.revealParameter?.(path),
      // TK-396: the startup report without a clipboard goes to the DevTools text dialog.
      showDevToolsText: (title, text) => devTools?.showText(title, text) === true,
    });
    balanceWindows = composeFightBalanceWindows({
      documentTarget,
      windowTarget,
      mountNode: developmentMount,
      uiSurface,
      settingsStore,
      storageCache,
      config: CONFIG,
      baseConfig: configRuntime.baseConfig,
      fishes: FISH_DB,
      items: itemCatalog,
      updateConfig: (path, value) => devTools?.updateConfig(path, value),
    });
    compositionRoot = new GameCompositionRoot(CONFIG, {
      itemDb: itemCatalog,
      // Spec 184 D6 (TK-377): dev.html starts a new player with every test item, 10 vodka and a gas mask.
      playerStart: DEVELOPMENT_PLAYER_START,
      assetLoadPlan: assetLoadPlanStore.plan(),
      documentTarget,
      windowTarget,
      gameLoopGuard,
      listenerCounter,
      uiSurface,
      toolbarMountNode: toolbar.element,
      tackleMountNode: toolbar.tackleMountNode,
      depthMountNode: toolbar.depthMountNode,
      selectorMountNode: toolbar.selectorMountNode,
      createAssetLoadGate,
      createDevFlags: (config) =>
        new DevFlagsProvider({
          config,
          godModeSource: () => godMode,
          debugModulesSource,
          zoneEditorState,
          weatherSettings,
        }),
      createFrameProbe: () => frameProfiler,
      startupMarks,
      // TK-098: the radio's enabled effects tuned with sliders in its editor (DEV only).
      createRadioEffectTuning: ({ config }) =>
        new RadioEffectTuning({ config, configRuntime }),
      sceneMode: pageParams.get("scene"),
      // Spec 190 D9: DEV starts with stamina, exhaustion, tension and landing; DevTools «СЦЕНА» → «Шкали бою».
      fightBarVisibility: new FightBarVisibility({ visible: DEV_FIGHT_BARS }),
      createInventorySplitSource: ({ documentTarget: target, listeners }) =>
        new DevInventorySplitSource({
          config: CONFIG,
          documentRef: target,
          listeners,
        }),
      createDebugEvents: ({ documentTarget: target, isEnabled }) =>
        new BrowserDebugAdapter(
          target,
          isEnabled,
          new EventBus(listenerCounter),
          isLiveDataRequested,
        ),
      createGameDiagnostics: (options) =>
        new GameDebugFacade({
          ...options,
          listeners: new EventLifecycle(listenerCounter),
        }),
      createLocationDebugMapBuilder: (options) =>
        new LocationDebugMapBuilder(options),
      createItemProgressionDebugSnapshotProvider: (options) =>
        new ItemProgressionDebugSnapshotProvider(options),
      createHookedFishOverride: ({
        config,
        biteRules,
        devFlags,
        ...resolvers
      }) =>
        new FixedCatchHook({
          config,
          biteRules,
          devFlags,
          fishFactory: new FixedCatchFishFactory(resolvers),
          logger: new ConsoleLogger(),
        }),
      createHookedFishProfileSynchronizer: (options) =>
        new HookedFishProfileSynchronizer(options),
      createDebugService: (config) =>
        new DebugService(config, debugModulesSource, isLiveDataRequested, () => windowTarget.performance.now()),
      createFightDiagnosticsBuilder: () =>
        new FightDiagnosticsSnapshotBuilder(),
      createWorldDebugRenderer: (options) => new WorldDebugRenderer(options),
      createDevTools: (config, synchronizer, options) =>
        (devTools = new DevTools(config, synchronizer, {
          ...options,
          // Spec 187 D21: «Автоматична погода» is remembered for the next start of dev.html.
          weather: options.weather ? { ...options.weather, setAutomatic: (on) => {
            options.weather.setAutomatic(on);
            weatherSettings.setAutomatic(on);
          } } : options.weather,
          configRuntime,
          configValidation,
          zoneEditorState,
          prepareZoneEdit: (path, value) => zoneEdits.prepare(path, value),
          readDynamicZones: (id) => zoneEdits.readDynamicZones(id),
          getDependentZones: () => dependentZones,
          maskEditor,
          zoneDrawing,
          assetLoadPlanStore,
          loadStepper: {
            settings: loadStepperSettings,
            getGate: () => assetLoadGate,
            readStatus: () => compositionRoot?.getAssetLoadStatus?.() ?? null,
            restart: () => windowTarget.location.reload(),
          },
          zoneEditorFiles: new ZoneEditorBrowserPort({
            windowTarget,
            documentTarget,
          }),
          gameVersion: PROJECT_VERSION_CONFIG.version,
          // Spec 173 F1: editing zones takes the page fullscreen (and leaves it only if it entered it).
          zoneEditorFullscreen: new ZoneEditorFullscreen({
            fullscreen: new BrowserFullscreen({ documentRef: documentTarget }),
            onError: (error) =>
              new ConsoleLogger().warn(
                "[ZoneEditor] Fullscreen was refused.",
                error,
              ),
          }),
          createWaterMetric: (options) => WaterMetric.illustrated(options),
          getWaterMetric: () => readLocationMetric?.() ?? null,
          openHouse,
          catalogs: { items: itemCatalog, fishes: FISH_DB, maps: mapCatalog },
          settingsStore,
          debugModulesSource,
          storageCache,
          createUI: (toggle, liveConfig) => {
            const tooltipProvider = new DevToolsParameterTooltipProvider();
            const feedback = new DevToolsDependencyFeedback({
              scheduler: new BrowserTimeoutScheduler(windowTarget),
              durationMs: 3000,
            });
            // TK-274.1: the DevTools edge waits while a zone editor gesture is going on.
            const ui = new DevToolsUI(
              toggle,
              liveConfig,
              tooltipProvider,
              storageCache,
              uiSurface,
              developmentMount,
              developmentMount,
              feedback,
              () => zoneEditorDrag?.gestureActive === true,
            );
            // Phones hide the toolbar's version badge; the panel's footer shows the same version text.
            new GameVersionBadge({ element: ui.footer }).render();
            return { tooltipProvider, ui };
          },
        })),
      createTimeDisplay: (options) => {
        timeControl = composeDevTimeDisplay({
          ...options,
          config: CONFIG,
          uiSurface,
        });
        return timeControl;
      },
      createLocationDebugRenderFrameBuilder: (options) => {
        editorMap = options.map;
        readLocationMetric = options.getWaterMetric;
        zoneEditorDrag?.dispose();
        const writeConfig = (path, value) =>
          devTools?.updateConfig(path, value);
        dependentZones = new CastableDependentZones({
          ...options,
          state: zoneEditorState,
          writeConfig,
          readings: new CastableZoneReadings({
            ...options,
            nets: itemCatalog.nets,
            fishes: FISH_DB,
          }),
        });
        zoneEditorDrag = new ZoneEditorDragController({
          ...options,
          state: zoneEditorState,
          documentTarget,
          mountNode: developmentMount,
          getCanvas: () => documentTarget.getElementById("gameCanvas"),
          writeZones: writeConfig,
          dependentZones,
          maskEditor,
          zoneDrawing,
        });
        return new LocationDebugRenderFrameBuilder({
          ...options,
          zoneEditor: new ZoneEditorGeometryBuilder({
            ...options,
            state: zoneEditorState,
            dependentZones,
            maskEditor,
            zoneDrawing,
          }),
          zoneEditorTool: zoneEditorDrag,
          chumPreview: dependentZones,
          editorState: zoneEditorState,
        });
      },
      getRenderDiagnostics: () => RenderAllocationDiagnostics,
      isCatchResolutionLogEnabled: () => debugModules.catchResolution === true,
      createDiagnosticsLogger: () => new ConsoleLogger(),
    });
    game = new Game("gameCanvas", compositionRoot);
    browserLifecycle.publishGame(game);
    browserLifecycle.installPagehideCleanup(cleanup);
    await game.ready;
    startupMarks.mark(STARTUP_STAGES.composition);
    gameReady = true;
    if (disposed) {
      game.dispose();
      return game;
    }
    const started = await game.start();
    if (disposed) return game;
    if (started)
      markStartupReady({
        marks: startupMarks,
        windowTarget,
        onReady: () => compositionRoot.startDeferredAssetLoads(),
      });
    const memoryConfig = compositionRoot.getMemoryWatchdogConfig();
    watchdog =
      memoryConfig.enabled === true
        ? new MemoryLeakWatchdog({
            intervalMs: memoryConfig.intervalMs,
            maxSamples: memoryConfig.maxSamples,
            minTrendSamples: memoryConfig.minTrendSamples,
            thresholds: memoryConfig.thresholds,
            metricsProvider: () => {
              const loop = gameLoopGuard.getDiagnostics();
              return {
                activeGameLoops: loop.activeCount,
                duplicateLoopStarts: loop.duplicateStartAttempts,
                managedListeners: listenerCounter.getActiveCount(),
              };
            },
          })
        : null;
    watchdog?.start();
    browserLifecycle.publishWatchdog(watchdog);
    if (!started) {
      windowTarget.console.error(
        new Error("[Bootstrap] CyberFishing game loop did not start."),
      );
      showStartupFailure();
    }
    if (pageParams.get("screen") === "house") openHouse();
    compositionRoot.printStorageUsage();
    return game;
  } catch (error) {
    cleanup();
    throw error;
  }
}
