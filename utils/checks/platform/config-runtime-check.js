"use strict";
const { composeTestConfig } = require("../../testing/runtime/config_test_composition");
const assert = require("node:assert/strict");
const { devToolsRedraw } = require("../../testing/doubles/dev_tools_redraw");
const { SourceRuntime } = require("../../testing/core/source_runtime");

function check(structured) {
  let cloneCalls = 0;
  const visual = {}, degradation = {};
  const config = {physics:{enabled:true,nested:{value:1}},rarity:{visual:null},degradationColors:null};
  const runtime = new SourceRuntime({globals:{window:{},CONFIG:config,RARITY_VISUAL_CONFIG:visual,DEGRADATION_COLOR_CONFIG:degradation,
    ...(structured ? {structuredClone:value=>{cloneCalls++;return structuredClone(value);}} : {})}});
  for(const [file,expose] of [
    ["src/platform/browser/config/deep_clone_config.js",["deepCloneConfig"]],
    ["src/game/config/runtime/config_override_store.js",["ConfigOverrideStore"]],
    ["src/game/config/runtime/resolved_config_provider.js",["ResolvedConfigProvider"]],
    ["src/game/config/runtime/immutable_config.js",["deepFreezeConfig","setRuntimeConfigPath","getRuntimeConfigPath"]],
    ["src/bootstrap/production/config_context.js",["createRuntimeConfigContext"]],
    ["src/bootstrap/production/game_composition_root.js",["GameCompositionRoot"]],
    ["src/game/config/runtime/config_provider.js",["ConfigProvider"]],
    ["src/game/config/validation/config_schema_validator.js",["ConfigSchemaValidator"]],
    ["src/dev/overlay/overlay_metric_resolver.js",["OverlayMetricResolver"]],
  ]) runtime.load(file,{expose});
  composeTestConfig(file => runtime.importModule(file), runtime.context);
  const {CONFIG_RUNTIME_CONTEXT:ctx,BASE_CONFIG:base,CONFIG_OVERRIDE_STORE:store,RESOLVED_CONFIG_PROVIDER:provider} = runtime.context;
  assert.equal(config.rarity.visual,visual);
  assert.equal(config.degradationColors,degradation);
  assert.equal(ctx.overrideStore,store);
  assert.equal(ctx.resolvedProvider,provider);
  assert.equal(provider.overrideStore,store,"one authoritative override store");
  assert(Object.isFrozen(base)&&Object.isFrozen(base.physics)&&Object.isFrozen(base.physics.nested));
  const port = new runtime.context.GameCompositionRoot(config).getRuntimeConfig();
  assert.equal(port.physics,config.physics);
  const value = {value:5};
  ctx.set(["CONFIG","physics","nested"],value);
  assert.notEqual(config.physics.nested,value,"the store owns values; the runtime keeps its injected read identity");
  assert.equal(port.physics.nested.value,5);
  value.value=9;
  assert.equal(provider.get("physics.nested").value,5,"store clones the input independently");
  const detached=provider.get("physics.nested");detached.value=99;
  assert.equal(provider.get("physics.nested").value,5,"reads cannot mutate stored overrides");
  assert.equal(base.physics.nested.value,1);
  ctx.reset("physics.nested");
  assert.equal(config.physics.nested.value,1);
  assert.equal(provider.hasOverride("physics.nested"),false);
  ctx.importOverrides({"physics.enabled":false,"physics.nested":{value:7}});
  assert.equal(port.physics.enabled,false);
  assert.equal(JSON.stringify(ctx.exportOverrides()),'{"physics.enabled":false,"physics.nested":{"value":7}}');
  ctx.resetAll();
  assert.equal(port.physics.enabled,true);
  assert.equal(port.physics.nested.value,1);
  assert.equal(JSON.stringify(ctx.exportOverrides()),"{}");
  const replacement={enabled:false};config.physics=replacement;
  assert.notEqual(port.physics,replacement,"the stable runtime view does not expose caller-owned writable values");
  assert.equal(port.physics.enabled,false);
  const adapter={getRodControlConfig:()=>({value:1})};
  // A production config exposes this property before its port is created.
  Object.defineProperty(config,"fightPhysicsConfig",{value:adapter,configurable:true,enumerable:false});
  const anotherPort=new runtime.context.GameCompositionRoot(config).getRuntimeConfig();
  assert.equal(anotherPort.fightPhysicsConfig,adapter);
  const consumerConfig=new runtime.context.ConfigProvider(anotherPort);
  assert.equal(consumerConfig.fightPhysicsConfig,adapter);
  const replacementAdapter={getRodControlConfig:()=>({value:2})};
  Object.defineProperty(config,"fightPhysicsConfig",{value:replacementAdapter,configurable:true,enumerable:false});
  assert.equal(consumerConfig.fightPhysicsConfig,replacementAdapter,"existing Application consumers read adapter overrides live");
  assert.equal(consumerConfig.physics,port.physics);
  assert.equal(consumerConfig.physics.enabled,false);
  assert.equal(anotherPort.fightPhysicsConfig,replacementAdapter,"adapter overrides are read per call");
  assert.equal(Object.keys(anotherPort).includes("fightPhysicsConfig"),false);
  const metrics=new runtime.context.OverlayMetricResolver({baseConfig:base,configSource:() => config});
  assert.equal(metrics.resolvePath("BASE_CONFIG.physics.nested.value").value,1);
  const validateVersion=projectVersion=>new runtime.context.ConfigSchemaValidator({config,baseConfig:base,overrideStore:store,projectVersion}).validate();
  assert.equal(validateVersion(undefined).warnings.filter(issue=>issue.path==="project.version").length,1);
  assert.equal(validateVersion({version:"0.25.0"}).errors.filter(issue=>issue.path==="PROJECT_VERSION_CONFIG.version").length,0);
  assert.equal(validateVersion({version:"invalid"}).errors.filter(issue=>issue.path==="PROJECT_VERSION_CONFIG.version").length,1);
  const livePhysics = config.physics;
  ctx.set("physics", {enabled:true,nested:{value:10,sibling:20},list:[1,2]});
  ctx.set("physics.nested.value",0);
  assert.equal(livePhysics,config.physics,"already injected entities retain a live branch identity");
  assert.equal(livePhysics.nested.value,0); assert.equal(livePhysics.nested.sibling,20);
  assert.equal(provider.get("physics.nested").value,0,"parent reads include child overrides");
  assert.equal(provider.get("physics.nested.sibling"),20,"child reads include ancestor overrides");
  ctx.set("physics.list.1",9); assert.equal(config.physics.list[1],9); assert(Array.isArray(config.physics.list));
  ctx.set("physics.nested",{value:null}); assert.equal(provider.get("physics.nested.value",42),null);
  assert.equal(provider.get("physics.nested.sibling",42),42);
  ctx.set("physics.enabled",false); ctx.set("physics.newField",7);
  ctx.importOverrides({"physics.nested.value":11});
  assert.equal(config.physics.enabled,false,"omitted imports keep previous live values");
  assert.equal(config.physics.newField,7);
  assert.equal(JSON.stringify(ctx.exportOverrides()),'{"physics.nested.value":11}');
  ctx.reset("physics.newField"); assert.equal(config.physics.newField,7,"base-missing reset keeps live value");
  ctx.resetAll(); assert.equal(config.physics.nested.value,1);
  assert.equal(config.physics.enabled,false,"resetAll visits only currently exported paths");
  ctx.set("physics.nested.value",30); ctx.set("physics.nested.sibling",40); ctx.reset("physics.nested");
  assert.equal(config.physics.nested.value,1,"parent reset restores whole base subtree");
  assert.equal(config.physics.nested.sibling,undefined,"older child records do not reappear after parent reset");
  assert.equal(store.get("physics.nested.value"),30,"export metadata preserves the existing exact-key format");
  ctx.resetAll();
  assert.equal(config.physics.nested.value,1); assert.equal(config.physics.nested.sibling,undefined);
  assert.equal(JSON.stringify(ctx.exportOverrides()),"{}");
  ctx.set("physics",{enabled:false}); ctx.set("physics.enabled",true); ctx.set("physics",{enabled:false});
  assert.equal(config.physics.enabled,false,"latest parent write wins over earlier child writes");
  assert.equal(JSON.stringify(ctx.exportOverrides()),'{"physics":{"enabled":false},"physics.enabled":true}');
  ctx.resetAll();
  if (structured) { ctx.set("physics.nested.value",undefined); assert.equal(provider.get("physics.nested.value",42),undefined); }
  const readsBefore = cloneCalls;
  for(let i=0;i<1000;i++) assert.equal(config.physics.enabled,true);
  assert.equal(cloneCalls,readsBefore,"hot runtime reads perform no clone/materialization");
  const catalog={lake:{name:"A"}}, source={locations:{map:catalog},spawns:{fishes:[]}};
  const linked=runtime.context.createRuntimeConfigContext(source,{catalogs:{"locations.map":catalog,"spawns.fishes":source.spawns.fishes}});
  assert.equal(source.locations.map,catalog,"catalog identity stays with its separate owner");
  catalog.lake.name="B"; assert.equal(source.locations.map.lake.name,"B");
  linked.set("locations.map.lake.name","C"); assert.equal(source.locations.map.lake.name,"C"); assert.equal(catalog.lake.name,"B");
  const date = new Date("2020-01-01T00:00:00Z");
  const clonedDate=runtime.context.deepCloneConfig({date});
  if(structured){assert(clonedDate.date instanceof Date);assert(cloneCalls>0);}
  else {assert.equal(clonedDate.date,"2020-01-01T00:00:00.000Z");assert.throws(()=>runtime.context.deepCloneConfig(undefined));}
}
check(true);
check(false);
function checkDevelopmentInputs() {
  const fs = require("node:fs"), acorn = require("acorn");
  const source = fs.readFileSync(require("node:path").join(__dirname, "../../../src/bootstrap/development/development_game_startup.js"), "utf8");
  const tree = acorn.parse(source, { ecmaVersion: "latest", sourceType: "module" });
  let options;
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "NewExpression" && node.callee.name === "GameCompositionRoot") {
      assert.equal(options, undefined, "one development Root construction");
      options = node.arguments[1];
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === "object") visit(value);
    }
  }
  visit(tree);
  assert.equal(options?.type, "ObjectExpression");
  // Spec 160 stage 1: the start's small platform modules are static imports of the composition, no ports of the page.
  const rootSource = fs.readFileSync(require("node:path").join(__dirname, "../../../src/bootstrap/production/game_composition_root.js"), "utf8");
  for (const [name, symbol, specifier] of [["loadRandomInventoryId","createRandomInventoryId","../../platform/browser/inventory/random_inventory_id.js"],["loadBrowserEventTargetAdapter","BrowserEventTargetAdapter","../../platform/browser/runtime/browser_event_target_adapter.js"],["loadBrowserTimeoutScheduler","BrowserTimeoutScheduler","../../platform/browser/time/browser_timeout_scheduler.js"],["loadInventoryAssemblyProfileConfig","getInventoryAssemblyProfileConfig","../../game/config/inventory/inventory_composition_config.js"]]) {
    assert.equal(options.properties.some(item => item.key.name === name), false, name + " is no port any more");
    assert(rootSource.includes(`import { ${symbol} } from "${specifier}";`), symbol + " is a static import of the composition");
  }
  assert.equal(rootSource.includes("await import("), false);
  // TK-257 (G-001): the production console stays empty in a fight. The fish's and the catch's developer diagnostics get
  // a logger only from DEV's createDiagnosticsLogger; the production composition never creates one for them.
  let fishingCall = null;
  const visitRoot = (node) => {
    if (!node || typeof node !== "object") return;
    if (node.type === "CallExpression" && node.callee.name === "composeFishingServices") fishingCall = node;
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(visitRoot);
      else if (value && typeof value === "object") visitRoot(value);
    }
  };
  visitRoot(acorn.parse(rootSource, { ecmaVersion: "latest", sourceType: "module" }));
  const createsLogger = (node) => !!node && typeof node === "object" && (node.type === "NewExpression"
    || Object.values(node).some((value) => Array.isArray(value) ? value.some(createsLogger) : createsLogger(value)));
  for (const name of ["fightLogger", "catchResolutionLogger"]) {
    const property = fishingCall?.arguments[0]?.properties.find((item) => item.key?.name === name);
    assert(property, `the fishing composition receives ${name}`);
    assert.equal(createsLogger(property.value), false, `production creates no ${name}: only DEV's createDiagnosticsLogger supplies it`);
  }
  const devLogger = options.properties.find((item) => item.key.name === "createDiagnosticsLogger");
  assert.equal(devLogger?.value.body?.callee?.name, "ConsoleLogger", "DEV keeps the fight diagnostics in its console");
  const lifecycleSource = fs.readFileSync(require("node:path").join(__dirname, "../../../src/platform/browser/runtime/browser_game_lifecycle.js"), "utf8");
  const Lifecycle = new SourceRuntime().run(lifecycleSource.replace("export class", "class") + ";BrowserGameLifecycle");
  const calls = [], target = { addEventListener(...args) { calls.push(["add", ...args]); }, removeEventListener(...args) { calls.push(["remove", ...args]); } };
  const lifecycle = new Lifecycle(target), gameHandle = {}, watchdog = { getReport() { return this; } }, cleanup = () => {};
  target.CYBER_FISHING_GAME_CLEANUP = function () { assert.equal(this, target); calls.push(["previous"]); };
  lifecycle.cleanupPreviousGame(); assert.equal(calls.pop()[0], "previous");
  lifecycle.publishGame(gameHandle);
  lifecycle.publishWatchdog(watchdog);
  assert.equal(target.game, gameHandle);
  assert.equal(target.CYBER_FISHING_MEMORY_WATCHDOG, watchdog);
  assert.equal(target.getCyberFishingMemoryReport(), watchdog, "report receiver and identity");
  lifecycle.installPagehideCleanup(cleanup);
  assert.equal(target.CYBER_FISHING_GAME_CLEANUP, cleanup);
  assert.equal(calls[0][0], "add"); assert.equal(calls[0][1], "pagehide"); assert.equal(calls[0][2], cleanup); assert.equal(calls[0][3].once, true);
  lifecycle.removePagehideListener(cleanup);
  assert.equal(calls[1][0], "remove"); assert.equal(calls[1][1], "pagehide"); assert.equal(calls[1][2], cleanup);
  const replacementGame = {}, replacementWatchdog = {};
  lifecycle.publishGame(replacementGame); lifecycle.publishWatchdog(replacementWatchdog);
  lifecycle.clearPublishedHandles(gameHandle, watchdog);
  assert.equal(target.game, replacementGame); assert.equal(target.CYBER_FISHING_MEMORY_WATCHDOG, replacementWatchdog);
  lifecycle.clearPublishedHandles(replacementGame, replacementWatchdog);
  assert.equal(target.game, null); assert.equal(target.CYBER_FISHING_MEMORY_WATCHDOG, null);
  lifecycle.publishWatchdog(null); assert.equal(target.getCyberFishingMemoryReport(), null);
  const document = {}, window = { document, DEBUG_MODULES: { catchResolution: true } }, diagnostics = {}, configRuntime = {}, configValidation = {};
  const godModeInstance = { enabled: true }, gameLoopGuard = {}, listenerCounter = {};
  const uiSurface = { mountRoot: {} }, developmentMount = {}, toolbar = { element: {}, tackleMountNode: {}, depthMountNode: {}, selectorMountNode: {} };
  const openedScreens = [];
  const openHouse = () => openedScreens.push("house");
  const debugModules = { catchResolution: true };
  const pageParams = { get: (name) => ({ scene: "webgl" })[name] ?? null };
  class Flags { constructor(options) { this.options = options; } }
  class Renderer { constructor(options) { this.options = options; } }
  class Tools { constructor(config, synchronizer, options) { Object.assign(this, { config, synchronizer, options }); } }
  class DebugAdapter { constructor(target, isEnabled, bus, isLiveDataRequested) { Object.assign(this, { target, isEnabled, bus, isLiveDataRequested }); } }
  class DebugServiceSpy { constructor(options, modulesSource, isLiveDataRequested) { Object.assign(this, { options, modulesSource, isLiveDataRequested }); } }
  const isLiveDataRequested = () => false;
  class ListenerLifecycle { constructor(counter) { this.counter = counter; } }
  class Bus { constructor(counter) { this.counter = counter; } }
  const renderedVersions = [];
  const startupMarks = { mark() {}, markReady() {} };
  const editedPlan = { layers: [] };
  const assetLoadPlanStore = { plan: () => editedPlan };
  const developmentPlayerStart = { spec184: "the DEV player start" };
  class VersionBadge { constructor({ element }) { this.element = element; } render() { renderedVersions.push(this.element); } }
  const runtime = new SourceRuntime({ globals: { window, DevFlagsProvider: Flags, WorldDebugRenderer: Renderer, GameVersionBadge: VersionBadge,
    LocationDebugRenderFrameBuilder: Renderer, ZoneEditorGeometryBuilder: Renderer, ZoneEditorDragController: class extends Renderer { dispose() { this.disposed = true; } }, ZoneEditorBrowserPort: Renderer, ZoneEditorFullscreen: Renderer, BrowserFullscreen: Renderer, CastableDependentZones: Renderer, CastableZoneReadings: Renderer, PROJECT_VERSION_CONFIG: { version: "0.0.0" }, zoneEditorDrag: null, WaterMetric: { illustrated: options => new Renderer(options) }, zoneEditorState: {}, weatherSettings: { isManual: () => false }, readLocationMetric: null, DevTools: Tools, RenderAllocationDiagnostics: diagnostics,
    CONFIG_RUNTIME_CONTEXT: configRuntime, configRuntime, configValidation, LocationDebugMapBuilder: Renderer, ItemProgressionDebugSnapshotProvider: Renderer,
    FixedCatchFishFactory: Renderer, FixedCatchHook: Renderer, HookedFishProfileSynchronizer: Renderer, DebugService: DebugServiceSpy,
    ConsoleLogger: class { warn() {} }, isLiveDataRequested,
    itemCatalog: {}, FISH_DB: {}, mapCatalog: {}, settingsStore: {}, storageCache: {}, debugModulesSource: () => debugModules, debugModules,
    DevToolsParameterTooltipProvider: class {}, DevToolsUI: class { constructor(...args) { this.args = args; this.footer = {}; } },
    DevToolsDependencyFeedback: Renderer, BrowserTimeoutScheduler: class { constructor(host) { this.host = host; } },
    zoneEdits: { prepare: (path, value) => ({ path, value }), readDynamicZones: id => [{ id }] }, editorMap: null, maskEditor: {}, zoneDrawing: {},
    BrowserDebugAdapter: DebugAdapter, GameDebugFacade: Renderer, EventLifecycle: ListenerLifecycle, EventBus: Bus, FightDiagnosticsSnapshotBuilder: Renderer,
    documentTarget: document, windowTarget: window, gameLoopGuard, listenerCounter, uiSurface, developmentMount, toolbar,
    openHouse, godMode: godModeInstance, pageParams, startupMarks, assetLoadPlanStore, createAssetLoadGate: null, loadStepperSettings: {}, assetLoadGate: null,
    DEVELOPMENT_PLAYER_START: developmentPlayerStart, FightBarVisibility: Renderer, DEV_FIGHT_BARS: ["tension"] } });

  runtime.context.DevFlagsProvider = Flags; // Keep the constructor spy after loading the real canvas provider.
  const ports = runtime.run("(" + source.slice(options.start, options.end) + ")");
  assert.equal(ports.documentTarget, document);
  assert.equal(ports.windowTarget, window);
  assert.equal(ports.gameLoopGuard, gameLoopGuard, "the page loop guard reaches the composition root");
  assert.equal(ports.startupMarks, startupMarks, "DEV passes its startup marks to the composition root (spec 157)");
  assert.equal(ports.playerStart, developmentPlayerStart, "DEV passes its player start to the composition root (spec 184 D6)");
  assert.deepEqual(ports.fightBarVisibility.options.visible, ["tension"],
    "DEV passes its fight bars with DevTools switches to the composition root (spec 190 D9)");
  assert.equal(ports.assetLoadPlan, editedPlan, "DEV passes the owner's edited asset load plan (spec 157 D6)");
  assert.ok("createAssetLoadGate" in ports, "DEV passes the step-by-step loading gate factory (spec 167)");
  assert.equal(ports.listenerCounter, listenerCounter, "the DEV listener counter reaches the composition root");
  assert.equal(ports.uiSurface, uiSurface, "Production DOM UI receives the composed browser coordinate port");
  assert.equal(ports.toolbarMountNode, toolbar.element, "DEV reuses the composed production toolbar row");
  assert.equal(ports.tackleMountNode, toolbar.tackleMountNode, "DEV injects the shared float/net group");
  assert.equal(ports.depthMountNode, toolbar.depthMountNode, "DEV injects the independent depth expansion slot");
  assert.equal(ports.selectorMountNode, toolbar.selectorMountNode, "DEV injects the separate selector row instead of mixing it with tackle actions");
  assert.equal(ports.sceneMode, "webgl", "dev.html?scene= picks the scene mode for this page load (spec 104)");
  const config = {}, flags = ports.createDevFlags(config);
  assert.equal(flags.options.config, config);
  assert.equal(flags.options.godModeSource(), runtime.context.godMode);
  assert.equal(flags.options.weatherSettings, runtime.context.weatherSettings, "spec 187 D21: the DEV flags read the stored weather switch");
  assert.equal(flags.options.debugModulesSource(), runtime.context.debugModules);
  runtime.context.debugModules.catchResolution = false;
  assert.equal(flags.options.debugModulesSource().catchResolution, false, "flag source stays live");
  assert.equal(ports.isCatchResolutionLogEnabled(), false);
  runtime.context.debugModules.catchResolution = true;
  assert.equal(ports.isCatchResolutionLogEnabled(), true);
  // Native DEV toggles have one injected owner: unrelated window/document globals no longer drive them.
  window.DEBUG_MODULES = { catchResolution: false }; window.document = null;
  assert.equal(ports.isCatchResolutionLogEnabled(), true, "window globals do not own native DEV toggles");
  assert.equal(flags.options.debugModulesSource(), runtime.context.debugModules);
  window.document = document;
  assert.equal(ports.getRenderDiagnostics(), diagnostics);
  const replacement = {};
  runtime.context.RenderAllocationDiagnostics = replacement;
  assert.equal(ports.getRenderDiagnostics(), replacement, "diagnostics lookup stays live at each cold call site");
  const locationMetric = {};
  const rendererOptions = { surface: {}, getWaterMetric: () => locationMetric }, synchronizer = {}, progression = {};
  assert.equal(ports.createWorldDebugRenderer(rendererOptions).options, rendererOptions);
  const locationDebug = ports.createLocationDebugRenderFrameBuilder(rendererOptions).options;
  assert.equal(locationDebug.surface, rendererOptions.surface);
  assert.equal(locationDebug.zoneEditor.options.state, runtime.context.zoneEditorState, "editor UI and geometry share their session state");
  const dragTool = locationDebug.zoneEditorTool;
  assert.equal(dragTool.options.state, runtime.context.zoneEditorState, "the drag tool shares the editor's state (spec 129)");
  assert.equal(dragTool.options.maskEditor, runtime.context.maskEditor, 'mesh input shares its composed draft owner');
  assert.equal(locationDebug.zoneEditor.options.maskEditor, runtime.context.maskEditor, 'mesh geometry shares the same draft owner');
  assert(dragTool.options.zoneDrawing === runtime.context.zoneDrawing && locationDebug.zoneEditor.options.zoneDrawing === runtime.context.zoneDrawing,
    'zone drawing (spec 141) is one owner for the drag tool and the geometry');
  assert.equal(dragTool.options.mountNode, developmentMount, "the drag layer mounts in the DEV interface");
  assert.equal(typeof dragTool.options.writeZones, "function");
  assert.equal(ports.createLocationDebugRenderFrameBuilder(rendererOptions).options.zoneEditorTool === dragTool, false);
  assert.equal(dragTool.disposed, true, "a rebuilt location debug builder disposes the previous drag layer");
  assert.equal(ports.createLocationDebugMapBuilder(rendererOptions).options, rendererOptions);
  assert.equal(ports.createItemProgressionDebugSnapshotProvider(rendererOptions).options, rendererOptions);
  const hookDeps = { config, biteRules: {}, devFlags: {}, fishRarityResolver: {}, fishVisualVariantResolver: {} };
  const hook = ports.createHookedFishOverride(hookDeps);
  assert.equal(hook.options.config, config);assert.equal(hook.options.biteRules, hookDeps.biteRules);assert.equal(hook.options.devFlags, hookDeps.devFlags);
  assert.deepEqual(Object.keys(hook.options.fishFactory.options).sort(), ["fishRarityResolver", "fishVisualVariantResolver"], "DEV Fixed Catch hook composes its fish factory");
  assert.equal(ports.createHookedFishProfileSynchronizer(rendererOptions).options, rendererOptions);
  assert.equal(typeof hook.options.logger?.warn, "function", "DEV Fixed Catch hook reports a species without an anomaly id (TK-252)");
  const debugService = ports.createDebugService(config);
  assert.equal(debugService.options, config);
  assert.equal(debugService.isLiveDataRequested, isLiveDataRequested, "open DevTools ask DebugService for the live data (TK-252)");
  assert(ports.createFightDiagnosticsBuilder() instanceof Renderer, "DEV composes the fight diagnostics snapshot builder");
  const isEnabled = () => true, debugEvents = ports.createDebugEvents({ documentTarget: document, isEnabled });
  assert(debugEvents instanceof DebugAdapter);assert.equal(debugEvents.target, document);assert.equal(debugEvents.isEnabled, isEnabled);
  assert.equal(debugEvents.isLiveDataRequested, isLiveDataRequested, "open DevTools receive the live update with debug off (TK-252)");
  assert(debugEvents.bus instanceof Bus);assert.equal(debugEvents.bus.counter, listenerCounter, "the DEV debug bus is counted");
  const diagnosticsOptions = { devFlags: flags, debugEvents, documentTarget: document };
  const sessionDiagnostics = ports.createGameDiagnostics(diagnosticsOptions);
  assert.equal(sessionDiagnostics.options.devFlags, flags);assert.equal(sessionDiagnostics.options.debugEvents, debugEvents);
  assert.equal(sessionDiagnostics.options.documentTarget, document);
  assert(sessionDiagnostics.options.listeners instanceof ListenerLifecycle, "DEV session diagnostics own their listener lifecycle");
  assert.equal(sessionDiagnostics.options.listeners.counter, listenerCounter, "DEV diagnostics listeners are counted");
  const tools = ports.createDevTools(config, synchronizer, { itemProgressionResolver: progression });
  assert.equal(tools.options.createWaterMetric(rendererOptions).options, rendererOptions, "bootstrap composes candidate metrics for DEV validation");
  assert.equal(tools.options.getWaterMetric(), locationMetric, "editor controls read the same metric as grid/rendering");
  assert.equal(tools.options.zoneEditorFullscreen.options.fullscreen.options.documentRef, document,
    "the zone editor goes fullscreen through the page's own document (spec 173 F1)");
  assert.equal(tools.config, config);
  assert.equal(tools.synchronizer, synchronizer);
  assert.equal(tools.options.configRuntime, configRuntime);
  assert.equal(tools.options.configValidation, configValidation, "DEV tools validate the live config after edits");
  assert.equal(tools.options.readDynamicZones("live")[0].id, "live", "zone fields use the composed live coordinate source");
  assert.equal(tools.options.prepareZoneEdit(["CONFIG"], 42).value, 42, "zone commands use the composed edit projector");
  assert.equal(tools.options.itemProgressionResolver, progression);
  tools.options.openHouse();
  assert.deepEqual(openedScreens, ["house"], "the House opens as a screen of the page (spec 084)");
  const toggle = () => {};
  const toolsUi = tools.options.createUI(toggle, config).ui;
  assert.equal(toolsUi.args[0], toggle);
  assert.equal(toolsUi.args[4], uiSurface, "DEV dragging shares the production logical coordinate space");
  assert.equal(toolsUi.args[5], developmentMount, "DEV controls retain their independent outcome visibility branch");
  assert.equal(toolsUi.args[6], developmentMount, "TK-371.3: dev.html keeps its DevTools button (the house button is production's)");
  assert.equal(toolsUi.args[7].options.scheduler.host, window, "dependency feedback uses the composed browser scheduler");
  assert.equal(toolsUi.args[7].options.durationMs, 3000, "bootstrap owns the three-second feedback duration");
  assert.deepEqual(renderedVersions, [toolsUi.footer], "the DevTools footer shows the project version badge (TK-035)");
}
checkDevelopmentInputs();

function checkDevOverrideReader() {
  const { GameplayOverrideReader } = require("../../../src/dev/runtime/gameplay_override_reader.js");
  const config = { debug: {} }, source = new SourceRuntime({ globals: { CONFIG: config, window: {} } });
  source.load("src/dev/runtime/dev_flags_provider.js", { expose: ["DevFlagsProvider"] });
  source.load("src/bootstrap/production/game_composition_root.js", { expose: ["GameCompositionRoot"] });
  // DEV flags read GodMode through this reader; production composes InactiveDevFlags instead.
  const reader = new GameplayOverrideReader(config);
  const flags = new source.context.DevFlagsProvider({ config, godModeSource: () => reader });
  for (const enabled of [undefined, false, 0, true, 1, "enabled"]) {
    for (const value of [undefined, false, true, 1, "yes"]) {
      config.debug.godMode = { enabled, infiniteResources:value, noEquipmentLoss:value, noHookEscape:value,
        noLineBreak:value, noRodBreak:value, noFishStaminaLoss:value, infiniteCasting:value,
        fixedBiteChanceEnabled:value, fixedBiteChancePercent:-20, forceAnomalyChance:value, biteSequenceMode:"GUARANTEED" };
      assert.equal(flags.isEnabled("noEquipmentLoss"), reader.noEquipmentLoss === true);
      assert.equal(flags.godModeValue("biteSequenceMode"), reader.biteSequenceMode);
      assert.equal(flags.godModeValue("activeSettings"), enabled ? config.debug.godMode : null, "BiteSystem reads the live settings only while GodMode is on");
    }
  }
  const expectedPercents = [0,0,50,100,100,42,100,100];
  [-5,0,50,100,150,"42",NaN,Infinity].forEach((percent, index) => {
    config.debug.godMode = { enabled:true,fixedBiteChanceEnabled:true,fixedBiteChancePercent:percent };
    assert.equal(reader.fixedBiteChancePercent, expectedPercents[index], "fixed bite percent " + String(percent));
  });
  const expectedModes = ["default","default","normal","guaranteed","default"];
  [undefined,"default","NORMAL","guaranteed","other"].forEach((mode, index) => {
    config.debug.godMode.biteSequenceMode = mode;
    assert.equal(reader.biteSequenceMode, expectedModes[index], "bite sequence mode " + String(mode));
  });
  config.debug.godMode = { enabled:true,noEquipmentLoss:true };
  assert.equal(flags.isEnabled("noEquipmentLoss"), true, "live owner replacement enables the DEV effect");
  config.debug.godMode.enabled = false;
  assert.equal(flags.isEnabled("noEquipmentLoss"), false, "master setting is read live");
  const Root = source.context.GameCompositionRoot;
  assert.doesNotThrow(() => new Root(config));
  for (const option of ["createDebugService","createDevTools","getRenderDiagnostics","isCatchResolutionLogEnabled","createDebugEvents","createGameDiagnostics","createFightDiagnosticsBuilder","createDiagnosticsLogger"])
    assert.throws(() => new Root(config, { [option]:false }), /optional callback/);
  for (const option of ["createDebugEvents","createGameDiagnostics"])
    assert.throws(() => new Root(config, { [option]:() => ({}) }), /coherent diagnostics/);
  assert.throws(() => new Root(config, { createWorldDebugRenderer:()=>({render(){}}) }), /coherent world debug/);
  assert.throws(() => new Root(config, { createDevTools:()=>({dispose(){}}) }), /synchronizer/);
  assert.doesNotThrow(() => new Root(config, { createDebugService:null, getRenderDiagnostics:null }));
}
checkDevOverrideReader();

async function checkNativeProductionStartup() {
  const acorn = require("acorn"), fs = require("node:fs"), path = require("node:path");
  const { Game } = require("../../../src/bootstrap/production/game.js");
  const { BrowserGameLifecycle } = require("../../../src/platform/browser/runtime/browser_game_lifecycle.js");
  const { FightPhysicsConfigAdapter } = require("../../../src/game/config/physics/fight_physics_config_adapter.js");
  const { PerformanceStartupMarks } = require("../../../src/platform/browser/diagnostics/performance_startup_marks.js");
  const { STARTUP_STAGES } = require("../../../src/engine/diagnostics/startup_stages.js");
  const { markStartupReady } = require("../../../src/bootstrap/production/startup_ready_signal.js");
  // Evaluate the actual module bodies with controlled imported collaborators and import callbacks.
  function evaluate(file, names, bindings) {
    const source = fs.readFileSync(path.join(__dirname, "../../..", file), "utf8");
    const tree = acorn.parse(source, { ecmaVersion: "latest", sourceType: "module" }), edits = [];
    for (const node of tree.body) {
      if (node.type === "ImportDeclaration") edits.push([node.start, node.end, ""]);
      else if (node.type === "ExportNamedDeclaration") {
        assert(node.declaration, "fixture expects a native declaration export");
        edits.push([node.start, node.declaration.start, ""]);
      }
    }
    function visit(node) {
      if (!node || typeof node !== "object") return;
      if (node.type === "ImportExpression") edits.push([node.start, node.start + 6, "importModule"]);
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(visit);
        else if (value && typeof value === "object") visit(value);
      }
    }
    visit(tree);
    let evaluated = source;
    for (const [start, end, replacement] of edits.sort((a, b) => b[0] - a[0]))
      evaluated = evaluated.slice(0, start) + replacement + evaluated.slice(end);
    return new SourceRuntime({ globals: bindings }).run("(function(){\n" + evaluated + "\nreturn {" + names.join(",") + "};})()", file);
  }
  const { InactiveDevFlags } = evaluate("src/game/application/session/inactive_dev_flags.js", ["InactiveDevFlags"], {});
  const { ActiveGameLoopGuard } = evaluate("src/platform/browser/runtime/active_game_loop_guard.js", ["ActiveGameLoopGuard"], {});
  const { createRuntimeConfigContext } = evaluate("src/bootstrap/production/config_context.js", ["createRuntimeConfigContext"], {
    ...require("../../../src/game/config/runtime/config_override_store.js"), ...require("../../../src/game/config/runtime/resolved_config_provider.js"),
    ...require("../../../src/platform/browser/config/deep_clone_config.js"), ...require("../../../src/game/config/runtime/immutable_config.js"),
  });
  for (const readyState of ["loading", "interactive", "complete"]) {
    const fishCatalog = [], mapCatalog = {}, physicsCatalog = {};
    const config = { physics: physicsCatalog, spawns: { fishes: fishCatalog }, locations: { map: mapCatalog }, rarity: { visual: null }, degradationColors: null,
      debug: { godMode: { enabled: true, noEquipmentLoss: true } } };
    const visual = {}, degradation = {}, version = {}, windowListeners = new Map(), documentListeners = new Map();
    let adapters = 0, contexts = 0, activations = 0, mounts = 0, roots = 0, builds = 0, starts = 0, disposals = 0, storage = 0, previous = 0, pagehideAdds = 0, surfaces = 0, surfaceDisposals = 0, toolbars = 0, toolbarDisposals = 0;
    const toolbarElement = {};
    const tackleMountNode = {}, depthMountNode = {}, selectorMountNode = {};
    const marks = [], frames = [], rootAttributes = {}, deferredStarts = [];
    const windowTarget = { performance: { mark(name) { marks.push(name); } }, requestAnimationFrame(callback) { frames.push(callback); },
      addEventListener(type, fn, options) { assert.equal(type, "pagehide");assert.equal(options.once, true);pagehideAdds++;windowListeners.set(type, fn); },
      removeEventListener(type, fn) { assert.equal(windowListeners.get(type), fn);windowListeners.delete(type); },
      CYBER_FISHING_GAME_CLEANUP() { assert.equal(this, windowTarget);previous++; } };
    const documentTarget = { readyState, body: { appendChild() {} }, getElementById() { return null; },
      documentElement: { setAttribute(name, value) { rootAttributes[name] = value; } },
      addEventListener(type, fn, options) { assert.equal(options.once, true);documentListeners.set(type, fn); },
      removeEventListener(type,fn){if(documentListeners.get(type)===fn)documentListeners.delete(type);} };
    class Surface {
      constructor(options) {
        surfaces++; assert.equal(options.hostElement, documentTarget.body);
        assert.equal(options.documentRef, documentTarget); assert.equal(options.windowRef, windowTarget);
        assert.equal(options.viewport, true); this.mountRoot = { appendChild() {} };
      }
      dispose() { surfaceDisposals++; }
    }
    class Toolbar {
      constructor(options) {
        toolbars++; assert.equal(options.documentRef, documentTarget);
        assert(options.mountNode?.appendChild); assert.equal(options.versionBadge, null);
        this.element = toolbarElement;
        this.tackleMountNode = tackleMountNode;
        this.depthMountNode = depthMountNode;
        this.selectorMountNode = selectorMountNode;
      }
      dispose() { toolbarDisposals++; }
    }
    class Adapter extends FightPhysicsConfigAdapter { constructor(owner) { super(owner);adapters++;assert.equal(owner, config); } }
    const composition = evaluate("src/bootstrap/production/game_config_composition.js", ["createProductionConfigContext"], {
      ...require("../../../src/game/config/validation/inventory_selector_config_validator.js"),
      CONFIG: config, RARITY_VISUAL_CONFIG: visual, DEGRADATION_COLOR_CONFIG: degradation, FightPhysicsConfigAdapter: Adapter,
      createRuntimeConfigContext(owner, options) { contexts++;assert.equal(owner, config);assert.equal(owner.rarity.visual, visual);
        assert.equal(owner.degradationColors, degradation);assert(owner.fightPhysicsConfig instanceof FightPhysicsConfigAdapter);return createRuntimeConfigContext(owner, options); },
    });
    const platform = evaluate("src/platform/browser/runtime/browser_startup_environment.js",
      ["getBrowserStartupEnvironment", "publishBrowserStartupConfig", "activateBrowserStartupInterface"],
      { window: windowTarget, document: documentTarget, initEngineInterface() { activations++; } });
    const imports = [];
    const houseVisits = [];
    let houseVisitDisposals = 0;
    let resolveBuild;
    const buildReady = new Promise(resolve => { resolveBuild = resolve; });
    const app = { start() { starts++;return true; }, dispose() { disposals++; } };
    class Root {
      constructor(owner, ports) {
        roots++;assert.equal(owner, config);assert.equal(ports.windowTarget, windowTarget);assert.equal(ports.documentTarget, documentTarget);
        assert.deepEqual(Object.keys(ports).sort(), ["windowTarget", "documentTarget", "gameLoopGuard", "createDevFlags", "startupMarks", "uiSurface", "toolbarMountNode", "tackleMountNode", "depthMountNode", "selectorMountNode", "offlineCache"].sort(), "production supplies only gameplay and platform ports (no Fixed Catch)");
        assert.equal(ports.offlineCache, null, "a page without a declared worker gets no offline cache (spec 171 stage 4)");
        assert.equal(ports.toolbarMountNode, toolbarElement, "startup injects the shared toolbar mount");
        assert.equal(ports.tackleMountNode, tackleMountNode, "startup injects the shared float/net group");
        assert.equal(ports.depthMountNode, depthMountNode, "startup injects the independent depth expansion slot");
        assert.equal(ports.selectorMountNode, selectorMountNode, "production injects its separate selector mount");
        assert(ports.uiSurface instanceof Surface, "startup injects one browser coordinate surface into production composition");
        assert(ports.gameLoopGuard instanceof ActiveGameLoopGuard, "startup composes the page loop guard");
        assert(ports.startupMarks instanceof PerformanceStartupMarks, "startup composes the page's startup marks (spec 157)");
        this.ports = ports;
        const flags = ports.createDevFlags(owner);assert(flags instanceof InactiveDevFlags, "production composes the inactive DEV flags");
        assert.equal(owner.debug.godMode.enabled, true);assert.equal(flags.isEnabled("noEquipmentLoss"), false, "production ignores an enabled GodMode config");
        assert.equal(flags.godModeValue("activeSettings"), undefined);assert.equal(flags.isDebugEnabled(), false);
      }
      async build(canvasId) {
        builds++;assert.equal(canvasId, "gameCanvas");
        return buildReady;
      }
      printStorageUsage() { storage++; }
      startDeferredAssetLoads() { deferredStarts.push(marks.length); }
    }
    const startup = evaluate("src/bootstrap/production/game_startup.js", ["startProductionGame"], {
      CONFIG: config, PROJECT_VERSION_CONFIG: version, Game, BrowserGameLifecycle, InactiveDevFlags,
      GameCompositionRoot: Root, ActiveGameLoopGuard, UiSurfaceAdapter: Surface, GameToolbar: Toolbar, ...composition, ...platform,
      PerformanceStartupMarks, STARTUP_STAGES, markStartupReady, BrowserOfflineCache: { fromPage: () => null },
      GameVersionBadge: { mountById() { mounts++; } }, ConsoleLogger: class { error(error) { throw error; } },
      composeHouseVisit(options) { houseVisits.push(options); return { dispose() { houseVisitDisposals++; } }; },
      importModule(specifier) { imports.push(specifier);return Promise.resolve({}); },
    });
    const first = startup.startProductionGame(), second = startup.startProductionGame();
    assert.equal(first, second, "concurrent startup shares the original promise");resolveBuild(app);
    const game = await first, context = windowTarget.CYBER_FISHING_CONFIG_RUNTIME;
    assert(game instanceof Game);assert.equal(await game.ready, app);assert.equal(windowTarget.game, game);
    const stageMarks = ["entry", "config", "composition", "loop"].map(stage => "startup:" + stage);
    assert.deepEqual(marks, stageMarks, "spec 157: stage marks in order up to the started loop");
    assert.equal(rootAttributes["data-game-ready"], undefined, "ready waits for the loop's first frame");
    assert.deepEqual(deferredStarts, [], "deferred loads wait for the ready frame (spec 157 R11)");
    assert.equal(frames.length, 1);frames[0]();
    assert.deepEqual(deferredStarts, [5], "deferred loads start right after the ready mark");
    frames[0]();
    assert.deepEqual(marks, [...stageMarks, "startup:ready"], "the frame after the loop's first frame marks ready once");
    assert.equal(rootAttributes["data-game-ready"], "", "ready sets the measurer's signal");
    assert.equal(composition.createProductionConfigContext(), context);assert.equal(composition.createProductionConfigContext(), context);
    assert.equal(context.overrideStore, context.resolvedProvider.overrideStore);assert(Object.isFrozen(context.baseConfig));
    assert.equal(config.rarity.visual, visual);assert.equal(config.degradationColors, degradation);assert.equal(config.fightPhysicsConfig.config, config);
    assert.equal(config.spawns.fishes, fishCatalog);assert.equal(config.locations.map, mapCatalog);assert.equal(config.physics, physicsCatalog);
    const descriptor = Object.getOwnPropertyDescriptor(config, "fightPhysicsConfig");
    assert.equal(descriptor.enumerable, false);assert.equal(descriptor.configurable, true);assert.equal(descriptor.writable, false);
    assert.deepEqual(imports, [], "the production start makes no import() of its own (spec 160)");assert.deepEqual([roots, builds, starts, contexts, adapters, activations, storage, previous], [1,1,1,1,1,1,0,1], "production startup prints no storage report");
    assert.equal(windowTarget.CYBER_FISHING_PROJECT_VERSION, version);assert.equal(windowTarget.CYBER_FISHING_MEMORY_WATCHDOG, null);assert.equal(windowTarget.getCyberFishingMemoryReport(), null);
    if (readyState === "loading") { assert.equal(mounts, 0);assert.equal(documentListeners.size, 1);documentListeners.get("DOMContentLoaded")(); }
    else assert.equal(documentListeners.size, 0);
    assert.equal(mounts, 1);assert.equal(windowListeners.size, 1);assert.equal(pagehideAdds, 1);
    const cleanup = windowListeners.get("pagehide");assert.equal(cleanup, windowTarget.CYBER_FISHING_GAME_CLEANUP);cleanup();cleanup();
    // Spec 179 D12 (TK-371, owner Q18): production composes the house over its game and disposes it with the page.
    assert.equal(houseVisits.length, 1);assert.equal(houseVisits[0].game, game);assert.equal(houseVisitDisposals, 1);
    assert.equal(disposals, 1);assert.equal(windowListeners.size, 0);assert.equal(windowTarget.game, null);assert.equal(windowTarget.CYBER_FISHING_MEMORY_WATCHDOG, null);
    assert.equal(surfaces, 1);assert.equal(surfaceDisposals, 1, "page cleanup disposes the coordinate surface exactly once");
    assert.equal(toolbars, 1);assert.equal(toolbarDisposals, 1, "page cleanup disposes the shared toolbar exactly once");
    assert.equal(startup.startProductionGame(), first, "completed single-shot startup retains its original promise");assert.equal(roots, 1);
    // Spec 157 R3: a failed composition and a loop that does not start both reach the startup screen's failure.
    let failures = 0;
    const logged = [];
    const startWith = (RootClass) => evaluate("src/bootstrap/production/game_startup.js", ["startProductionGame"], {
      CONFIG: config, PROJECT_VERSION_CONFIG: version, Game, BrowserGameLifecycle, InactiveDevFlags,
      GameCompositionRoot: RootClass, ActiveGameLoopGuard, UiSurfaceAdapter: Surface, GameToolbar: Toolbar, ...composition, ...platform,
      PerformanceStartupMarks, STARTUP_STAGES, markStartupReady, BrowserOfflineCache: { fromPage: () => null }, showStartupFailure() { failures++; },
      GameVersionBadge: { mountById() {} }, ConsoleLogger: class { error(...args) { logged.push(args); } },
      composeHouseVisit() { return { dispose() {} }; },
    }).startProductionGame();
    const rootThat = (build) => class { build = build; getRuntimeConfig() { return config; } startDeferredAssetLoads() { assert.fail("no ready after a failure"); } };
    const criticalAsset = new Error("location:lake critical assets failed");
    await assert.rejects(startWith(rootThat(async () => { throw criticalAsset; })), criticalAsset, "the failure still rejects the startup");
    await Promise.resolve();
    assert.equal(failures, 1, "a failed composition shows the failure on the startup screen");
    assert(logged.some((args) => args.includes(criticalAsset)), "the cause stays in the console");
    await startWith(rootThat(async () => ({ start: () => false, dispose() {} })));
    assert.equal(failures, 2, "a loop that does not start shows it too");
  }
}
function checkNativeDevelopmentDisplays() {
  const fs = require("node:fs"), path = require("node:path"), acorn = require("acorn");
  const root = path.resolve(__dirname,"../../..");
  const devModules = fs.readdirSync(path.join(root,"src/dev"),{recursive:true}).map(file => "src/dev/" + String(file).replaceAll("\\","/"))
    .filter(file => file.endsWith(".js")).sort().map(target => ({target,exports:Object.keys(require(path.join(root,target)))}));
  const globals = {};
  for (const module of devModules) Object.assign(globals,require(path.join(root,module.target)));
  const config = require("../../../src/game/config/runtime/game_config.js").CONFIG;
  const settingsStore = new globals.OverlaySettingsStore(Object.fromEntries(Object.keys(globals.OVERLAY_MODULES).map(key=>[key,true])));
  const captured = [];
  const overlayModules = devModules.filter(module => module.target.startsWith("src/dev/overlay/") &&
    module.exports.some(name => globals[name]?.prototype?.isActive));
  const bindings = {...globals};
  for (const module of overlayModules) for (const name of module.exports) {
    const Native = globals[name]; if (!Native?.prototype?.isActive || name === "OverlayModule") continue;
    bindings[name] = class extends Native { constructor(options) { super(options); captured.push({module,name,options,instance:this}); } };
  }
  bindings.OverlayController = class { start() {} dispose() {} };
  bindings.OverlayMetricCatalog = class { getEntry() { return null; } };
  bindings.OverlayMetricInfoBridge = class { start() {} dispose() {} };
  bindings.OverlayUpdateLoop = class { constructor(options) { assert.equal(options.intervalMs,150); } };
  const file = "src/bootstrap/development/debug_overlay_bootstrap.js", source = fs.readFileSync(path.join(root,file),"utf8");
  const tree = acorn.parse(source,{ecmaVersion:"latest",sourceType:"module"});
  const body = tree.body.filter(node => node.type !== "ImportDeclaration").map(node => source.slice(node.declaration?.start || node.start,node.end)).join("\n");
  const factory = new SourceRuntime({globals:bindings}).run("(function(){"+body+";return createDebugOverlayRuntime;})()",file);
  // Spec 101: the performance module reads the injected DEV frame profiler; the overlay rebuild is measured through it.
  const frameProfiler={getSnapshot:()=>({frames:0}),measure:(id,callback)=>callback()};
  const timingWindow={performance:{getEntriesByType:()=>[]},navigator:{},location:{href:""}};
  const runtime = factory({config,baseConfig:config,settingsStore,documentTarget:{},windowTarget:timingWindow,frameProfiler,readRenderInfo:()=>null,gameVersion:"9.9.9"});
  assert.equal(captured.length,22,"all main overlays (19 + performance + startup + weather) are composed exactly once");
  // TK-291: the weather overlay reads the composition's live reading; before the game it says so.
  const weatherRecord=captured.find(record=>record.name==="WeatherOverlayModule");
  assert(weatherRecord&&/Гра ще не створена/u.test(weatherRecord.instance.render({})),"the weather overlay waits for the game");
  const startupRecord=captured.find(record=>record.name==="StartupLoadOverlayModule");
  assert(startupRecord,"spec 157: the startup overlay is composed");
  assert.equal(JSON.parse(startupRecord.instance.reportText()).version,"9.9.9","the report names the game version");
  assert(captured.some(record=>record.name==="PerformanceOverlayModule"&&record.options.profiler===frameProfiler),
    "the performance overlay gets the shared profiler");
  const data = {gameState:"playing",hookedFish:{id:"fish",name:"Fish",physics:{behaviors:{swim:{forceMultiplier:1,speedMultiplier:1,weight:1}}}},
    fishState:"swim",fishBasePower:1,fishInitialPower:1,fishBaseForceCurrentKg:1,fishCurrentStateMaxForceKg:1,
    fishPassiveKg:1,fishOppositionKg:1,fishConditionPhase:"stamina",currentStamina:1,fishConditionMaxStamina:2,
    liveChances:[],chumZones:[],baits:[],equipment:{},bottomDepth:2,hookDepth:1,lineLength:3};
  let comparisons = 0;
  for (const record of captured) {
    for (const state of ["playing","waiting","biting","scouting"]) {
      data.gameState = state;
      if (!record.instance.isActive(data)) continue;
      const html = record.instance.render(data);
      assert(typeof html === "string" && html.length > 0,record.name+" renders "+state);
      comparisons++;
    }
  }
  assert(comparisons >= 15);
  runtime.dispose();runtime.dispose();
  const {formatDebuffName} = require("../../../src/dev/formatting/debuff_name_formatter.js");
  for (const [state,label] of [[{active:false,type:"swimPull"},"Немає"],[{active:true,type:null},"Невідомий"],[{active:true,type:"dashPull"},"dashPull"]])
    assert.equal(formatDebuffName(state),label);
  const {Fish,FishPhysicsProfile} = require("../../../src/game/domain/fish/fish.js");
  const fish = new Fish(1,1,{behaviors:{swim:{forceMultiplier:1}}});
  const facts = fish.getDebuffState();assert(Object.isFrozen(facts));assert.equal(facts,fish.getDebuffState());
  assert.equal(facts.active,false);assert.equal(formatDebuffName(facts),"Немає");assert.equal(formatDebuffName(null),"Немає");
  console.log("Native DEV displays: 19 overlays, "+comparisons+" active renders, exact no-active/unknown/type labels and stable Domain facts.");
}

function checkLocationMapConfigChanges() {
  const source = new SourceRuntime({globals:{window:{},document:{addEventListener(){},removeEventListener(){},dispatchEvent(){}},
    CustomEvent:class {constructor(type,options){this.type=type;this.detail=options.detail;}}, console:{...console,log(){}}},
  });
  const {CONFIG} = source.importModule('src/game/config/runtime/game_config.js');
  const {createRuntimeConfigContext} = source.importModule('src/bootstrap/production/config_context.js');
  const {LocationMap} = ({ ...source.importModule('src/game/domain/locations/grid_cell.js'), ...source.importModule('src/game/domain/locations/dynamic_zone.js'), ...source.importModule('src/game/domain/locations/location_map.js') });
  const fields = ['enableCastable','enableCollisions','enableSnags','enableDynamicZones'];
  const config = JSON.parse(JSON.stringify(CONFIG));
  const context = createRuntimeConfigContext(config);
  const resources = {background:{dynamic:false},loaded:true};
  const locationId = Object.keys(config.locations.map)[0];
  const map = new LocationMap(locationId,config.locations,{next:()=>0.5},resources);
  let calls = 0;
  const recalculate = map.recalculateZones;
  map.recalculateZones = function(...args) {calls++;return recalculate.apply(this,args);};
  const verify = (expectedCalls,expectedRevision) => {
    assert.equal(calls,expectedCalls,'only location flag changes recalculate zones');
    assert.equal(map.getRevision(),expectedRevision,'revision preserves the original update order');
  };
  verify(0,1);map.update(16,12);verify(1,2);
  for(let frame=0;frame<128;frame++) map.update(16,12);
  verify(1,2);
  for(const [index,field] of fields.entries()) {
    assert.equal(typeof config.locations[field],'boolean','supported location writers use booleans');
    context.set('locations.'+field,!config.locations[field]);
    map.update(16,12);verify(index+2,index+3);
    map.update(16,12);verify(index+2,index+3);
  }
  const exported = JSON.parse(JSON.stringify(context.exportOverrides()));
  context.set('debug.godMode.enabled',!config.debug.godMode.enabled);
  context.set('physics.enabled',!config.physics.enabled);
  map.update(16,12);verify(5,6);
  context.resetAll();map.update(16,12);verify(6,7);
  context.importOverrides(exported);map.update(16,12);verify(7,8);
  context.importOverrides(exported);map.update(16,12);verify(7,8);
  const replacement = JSON.parse(JSON.stringify(config.locations));
  map.refreshConfig(replacement,resources);verify(8,9);
  map.update(16,12);verify(8,9);
  replacement.enableCollisions = !replacement.enableCollisions;
  map.update(16,12);verify(9,10);
  const changedReplacement = JSON.parse(JSON.stringify(replacement));
  changedReplacement.enableSnags = !changedReplacement.enableSnags;
  map.refreshConfig(changedReplacement,resources);verify(10,11);
  map.update(16,12);verify(11,12);
  const switches = new Map();
  const navigationButtons = new Map();
  const buttonBadges = new Map();
  const sections = [], controlParents = new Map(), controlCounts = new Map(), panelBody = {replaceChildren(){}};
  let houseOpens = 0, itemGrants = 0, overlayEdits = 0;
  // Spec 174 C2: each rail module gets its own page host.
  const pageHosts = new Map();
  const ui = new Proxy({body:panelBody,
    // TK-387: a section redraws through DevToolsUI.redraw; the double draws again as the panel does.
    redraw: devToolsRedraw,
    createPages(modules){pageHosts.clear();for(const module of modules)pageHosts.set(module.id,{page:module.id,children:[]});return new Map(pageHosts);},
    createSection(label,parent,expanded,onToggle,path,options){
      const section = {label,parent,expanded,onToggle,path,options,replaceChildren(){}}; sections.push(section);
      // TK-308: a lazy section is drawn when opened; this double opens every section at once.
      options?.render?.(section); return section;
    },
    createNavigation(pages){for(const [label,click] of pages) navigationButtons.set(label,click);},
    // As DevToolsUI.createAlert: the alert element is returned (TK-364 hides and refills it).
    createAlert(title,lines,parent,path){return {title,parent,path,hidden:false,children:[]};},
    createButtonRow(label,parent,click,navigation,iconUrl,path,options={}){navigationButtons.set(label,click);if(options.badge)buttonBadges.set(label,options.badge);},
    createSwitcherRow(key,value,parent,change,path){if(path){const id=path.join('.');switches.set(id,change);controlParents.set(id,[...(controlParents.get(id)||[]),parent]);}},
    // Spec 174 B1: the config tree adds its rows through addParameter (one description per row).
    addParameter(parent,{control,value,onCommit,path,bindingPath,requires}){if(control==='switch')this.createSwitcherRow('',value,parent,onCommit,path,bindingPath,{requires});}},
    {get:(target,key)=>target[key] || (()=>{})});
  const {DevTools} = source.importModule('src/dev/tools/dev_tools.js');
  const {ZoneEditorState} = source.importModule('src/dev/location/zone_editor_state.js');
  const {LocationWaterMetricResolver} = source.importModule('src/game/domain/locations/location_water_metric_resolver.js');
  const {WaterMetric} = source.importModule('src/game/domain/locations/water_metric.js');
  const editorState = new ZoneEditorState(); editorState.locationId = locationId;
  let draftStops = 0;
  const maskEditor = { isActive: () => false, stop: () => draftStops++, opacity: .3 };
  const editorMetric = new LocationWaterMetricResolver({pixelsPerMeter:50,logger:console});
  const tools = new DevTools(config,{synchronize(){}},{configRuntime:context,
    catalogs:{items:{rods:{testRod:{itemType:'rod',name:'Test rod',strength:4}}},fishes:[],maps:{}},
    settingsStore:{getSnapshot:()=>({player:true}),keys:()=>['player'],isEnabled:()=>true,setEnabled:()=>overlayEdits++,subscribe:()=>()=>{}},
    grantCatalogItem:()=>{itemGrants++;return {success:true};},
    itemProgressionDebugProvider:{getSnapshots:()=>[{itemId:'testRod',capacity:'N/A',breakdown:[]}]},
    rodSpine:{getStatus:()=>({mode:'rectangle',missingClips:[],pixelRatio:1}),exportSkeleton:()=>({fileName:'test-rod.json',text:'{}'}),
      isSpineEnabled:()=>true,getClips:()=>[],getBones:()=>[]},
    storageCache:{get:()=>({}),set(){},remove(){}},
    createWaterMetric:options=>WaterMetric.illustrated(options),
    zoneEditorState:editorState, maskEditor, getWaterMetric:()=>editorMetric.resolve(map.getCastableBoundsVirtual(config.locations.cellSize),config.locations.map[locationId].waterProjection),
    debugModulesSource:()=>({}),createUI:()=>({ui,tooltipProvider:{ready:Promise.resolve()}}),
    openHouse:()=>houseOpens++});
  tools.toggle();
  const overlaySection = sections.find(section => section.path?.join('.') === 'OVERLAY');
  const page = id => pageHosts.get(id);
  // Spec 180 stage E (TK-334): «Конфіг» shows every CONFIG key as in the code, debug too — a raw copy beside the module
  // that owns a control. The owning pages keep exactly one writable control per path (relocation rule below).
  const pageOf = node => { while (node && !node.page) node = node.parent; return node?.page; };
  const owners = id => (controlParents.get(id) || []).filter(parent => pageOf(parent) !== 'config');
  for (const [id, parents] of controlParents) controlCounts.set(id, owners(id).length);
  const controlParent = id => owners(id)[0];
  assert.ok((controlParents.get('CONFIG.debug.overlay') || []).some(parent => pageOf(parent) === 'config'),
    '«Конфіг» also shows CONFIG.debug.overlay (the raw view, spec 180 D6)');
  assert.deepEqual([...pageHosts.keys()], ['game','config','data','location','scene','diagnostics','service','panel'],
    'seven modules on the rail, in order (spec 174 C2, Q1), then the panel settings (TK-312)');
  assert.equal(overlaySection?.parent, page('diagnostics'), 'Overlay is a root section of «Діагностика»');
  assert.equal(controlParent('CONFIG.debug.overlay'), overlaySection, 'overlay enable keeps its canonical path in Overlay');
  const inventorySection = sections.find(section => section.path?.join('.') === 'DEBUG_INVENTORY');
  assert.equal(controlParent('CONFIG.debug.inventory.showEffectiveStats'), inventorySection,
    'inventory diagnostics live in the combined Inventory section');
  assert.equal(controlParent('CONFIG.debug.inventorySplit.enabled')?.parent, inventorySection,
    'inventory split controls live under Inventory without changing their runtime paths');
  const rootsOf = id => sections.filter(section => section.parent === page(id)).map(section => section.path?.join('.'));
  assert.deepEqual(rootsOf('game'), ['ITEM_SHOP','CONFIG.debug'], '«Гра»: the shop first, then DEBUG');
  assert.deepEqual(rootsOf('config'), ['CONFIG'], '«Конфіг» holds CONFIG');
  assert.deepEqual(rootsOf('data'), ['DATABASE','ITEM_PROGRESSION'], '«Бази»: the catalogs and item progression');
  assert.equal(rootsOf('location')[0], 'ZONE_EDITOR', '«Локація» holds the zone editor');
  assert.deepEqual(rootsOf('scene'), ['SPINE'], '«Сцена»: Spine (no scene or radio in this composition)');
  assert.deepEqual(rootsOf('diagnostics'), ['OVERLAY'], '«Діагностика»: Overlay (no fish on the hook)');
  assert.deepEqual(rootsOf('service'), ['DEV_SERVICE'], '«Сервіс» holds the service tools');
  const byPath = path => sections.find(section => section.path?.join('.') === path);
  assert.equal(byPath('ITEM_SHOP').options.buttonTitle,true,'the shop has a button disclosure');
  for(const path of ['MAP_DB','FISH_DB','ITEM_DB']) assert.equal(byPath(path).parent,byPath('DATABASE'),'database editors share one root');
  assert.equal(byPath('SPINE_ROD').parent,byPath('SPINE'),'the rod editor lives in the Spine root');
  assert.equal(byPath('SPINE_ROD').label,'test-rod','the Spine editor uses the skeleton file name');
  assert.equal(byPath('CONFIG_OVERRIDES').parent,byPath('DEV_SERVICE'),'overrides are a service tool');
  assert.equal(byPath('OVERLAY_MODULES').parent,overlaySection,'overlay modules live under Overlay');
  for(const path of ['CONFIG.debug.overlay','CONFIG.debug.inventory.showEffectiveStats','CONFIG.debug.inventorySplit.enabled'])
    assert.equal(controlCounts.get(path),1,'relocation does not leave a duplicate writable control: '+path);
  switches.get('OVERLAY_MODULES.player')(false);assert.equal(overlayEdits,1,'moved module controls still edit the settings store');
  const grantTarget = {innerText:''};
  assert.equal(buttonBadges.get('Test rod'),'FREE','a shop item shows the FREE badge, not the word (TK-314)');
  navigationButtons.get('Test rod')({currentTarget:{querySelector:selector=>selector==='.devtools__action-label'?grantTarget:null}});
  assert.equal(itemGrants,1,'the top shop retains its real grant action');
  assert.match(grantTarget.innerText,/· видано ×1$/,'grant confirmation stays with the selected item');
  assert.equal(navigationButtons.has("Каталог UI 🧩"), false, "DEV menu no longer exposes the removed UI catalog");
  navigationButtons.get("Будинок рибалки")();
  assert.equal(houseOpens, 1);
  // The map receives the same live view that actual checkbox callbacks write through the authoritative store.
  map.refreshConfig(config.locations,resources);verify(12,13);
  map.update(16,12);verify(13,14);
  for(const [index,field] of fields.entries()) {
    const change = switches.get('CONFIG.locations.'+field);
    assert.equal(typeof change,'function','location checkbox exists: '+field);
    change(!config.locations[field]);map.update(16,12);verify(index+14,index+15);
    map.update(16,12);verify(index+14,index+15);
  }
  const projectionPath = 'locations.map.'+locationId+'.waterProjection';
  const metricBefore = editorMetric.resolve(map.getCastableBoundsVirtual(config.locations.cellSize),config.locations.map[locationId].waterProjection);
  // Overrides of the branches spec 126 retired, as an old local store may still hold them.
  context.set('locations.map.'+locationId+'.perspective.tiltDegrees',10);
  context.set('locations.map.'+locationId+'.distanceProfile',{enabled:true,linearShare:.5,maxMeters:90});
  assert.equal(editorMetric.resolve(map.getCastableBoundsVirtual(config.locations.cellSize),config.locations.map[locationId].waterProjection),
    metricBefore,'retired perspective/distanceProfile overrides never reach the metric');
  context.set(projectionPath+'.tiltDegrees',45);
  context.set(projectionPath+'.farScale',.6);
  const unrelatedFlag = config.locations.showChumZones;
  navigationButtons.get('Скинути перспективу цієї локації')();
  assert.equal(config.locations.map[locationId].waterProjection.tiltDegrees,30,'the local reset restores the original 30-degree angle');
  assert.equal(config.locations.showChumZones,unrelatedFlag,'local reset preserves other DEV settings');
  assert.equal(config.locations.map[locationId].waterProjection.maxMeters,30,'reset restores exact 30 m length');
  assert.equal(config.locations.map[locationId].waterProjection.farScale,.3,'reset restores the simple far-size ratio');
  assert.equal(config.locations.map[locationId].waterProjection.lateralContraction,false,'local reset defaults width contraction off');
  assert.deepEqual(Object.keys(context.exportOverrides()).filter(key=>/\.(perspective|distanceProfile)(\.|$)/u.test(key)),[],
    'reset drops exported overrides of the retired branches');
  const resetSnapshot = JSON.parse(JSON.stringify(context.exportOverrides()));
  context.set(projectionPath+'.tiltDegrees',15);
  context.importOverrides(resetSnapshot);
  assert.equal(config.locations.map[locationId].waterProjection.tiltDegrees,30,'export/import preserves the local reset, without resurrecting old child overrides');
  tools.toggle(); tools.open();
  assert.equal(draftStops, 0, 'reopening the panel must not end mask editing');
  const openSections = sections.length; tools.open();
  assert.equal(sections.length, openSections, 'server open action is idempotent');
  tools.dispose();
  assert.equal(draftStops, 1, 'final disposal still releases mask editing');
  const missingFlags = JSON.parse(JSON.stringify(config.locations));
  for(const field of fields) delete missingFlags[field];
  const first = new LocationMap(locationId,missingFlags,{next:()=>0.5},resources);
  first.update(16,12);assert.equal(first.getRevision(),2,'first update recalculates even with missing flags');
  first.update(16,12);assert.equal(first.getRevision(),2);
}

// Spec 179 D12 (owner Q20): production's HUD house button goes in only with the tackle put away; TK-371.3: without
// entryControl (dev.html) there is no button, and the flag is required.
async function checkHouseVisitEntryControl() {
  const controls=[];let disposedControls=0,allowed=false,requests=0,enters=0,leaves=0,screens=0,close=null;
  const source=new SourceRuntime({moduleStubs:{'src/platform/browser/ui/house_entry_control.js':{HouseEntryControl:class{
    constructor(options){controls.push(options);}dispose(){disposedControls++;}}}}});
  const {composeHouseVisit}=source.importModule('src/bootstrap/production/house_visit_composition.js');
  const options=(entryControl)=>({documentTarget:{},uiSurface:{mountRoot:{}},logger:{error(error){throw error;}},entryControl,
    game:{requestHouseEntry(){requests++;return allowed;},enterHouse(){enters++;},leaveHouse(){leaves++;}},
    createHouseScreen:async({close:onClose})=>{screens++;close=onClose;return{dispose(){}};}});
  assert.throws(()=>composeHouseVisit(options(undefined)),/entryControl/,"the HUD button is an explicit choice of the page");
  composeHouseVisit(options(false)).dispose();
  assert.equal(controls.length,0,"without entryControl the page gets no house button");
  const visit=composeHouseVisit(options(true));
  assert.equal(controls.length,1);assert.equal(controls[0].label,"Будинок");
  controls[0].onEnter();await Promise.resolve();await Promise.resolve();
  assert.equal(screens,0,"tackle still out: the HUD button does not open the House");assert.equal(requests,1);
  allowed=true;controls[0].onEnter();for(let i=0;i<4;i++)await Promise.resolve();
  assert.equal(screens,1,"tackle put away: the HUD button opens the House");assert.equal(enters,1);
  close();await Promise.resolve();await Promise.resolve();assert.equal(leaves,1);
  visit.dispose();assert.equal(disposedControls,1);
}
async function checkNativeDevelopmentLifecycle() {
  const startupErrors = [];
  const counts={root:0,start:0,stop:0,gameDispose:0,consoleDispose:0,overlayDispose:0,balanceDispose:0,watchdogDispose:0,surfaces:0,surfaceDispose:0};
  let balanceOptions=null;
  const listeners=new Map(), registered=new Map();
  // Spec 187 D21: the page's local storage (DEV settings are kept there).
  const storedValues=new Map();
  const windowTarget={console,URLSearchParams,performance:{mark(){}},requestAnimationFrame(){},setTimeout,clearTimeout,location:{origin:"https://game.example",search:""},
    localStorage:{getItem:(key)=>storedValues.has(key)?storedValues.get(key):null,setItem:(key,value)=>storedValues.set(key,String(value)),removeItem:(key)=>storedValues.delete(key),
      key:(index)=>[...storedValues.keys()][index]??null,get length(){return storedValues.size;}},
    addEventListener(type,fn){if(!registered.has(type))registered.set(type,new Set());registered.get(type).add(fn);listeners.set(type,fn);},
    removeEventListener(type,fn){registered.get(type)?.delete(fn);const remaining=[...(registered.get(type)||[])];if(remaining.length)listeners.set(type,remaining.at(-1));else listeners.delete(type);}};
  const config={liveBait:{visual:{showZone:false}},rarity:{},spawns:{fishes:[]},locations:{map:{}},debug:{timeScale:240,timeAccelerationEnabled:false,godMode:{enabled:false,noEquipmentLoss:true},fixedCatch:{enabled:false},consoleModules:{},memoryWatchdog:{enabled:true}}};
  const composition = new SourceRuntime({moduleStubs:{'src/game/config/runtime/game_config.js':{CONFIG:config}}})
    .importModule('src/bootstrap/production/game_config_composition.js');
  let configRuntime;
  let resolveBuild,rejectBuild,buildReady;
  const resetBuild=()=>{buildReady=new Promise((resolve,reject)=>{resolveBuild=resolve;rejectBuild=reject;});};
  let houseAllowed=false,houseControl=null;
  const app={start(){counts.start++;return true;},stop(){counts.stop++;},dispose(){counts.gameDispose++;},
    requestHouseEntry(){counts.houseRequests=(counts.houseRequests||0)+1;return houseAllowed;},
    enterHouse(){counts.houseEnter=(counts.houseEnter||0)+1;},leaveHouse(){counts.houseLeave=(counts.houseLeave||0)+1;}};
  let rootPorts;
  class Root { constructor(config,options){counts.root++;this.options=options;rootPorts=options;}build(){return buildReady;}getSessionServices(){return sessionServices;}getMemoryWatchdogConfig(){return config.debug.memoryWatchdog;}printStorageUsage(){}startDeferredAssetLoads(){} }
  const resource=key=>({dispose(){counts[key]++;}});
  const frames = [], timeResumes = [];
  const sessionServices = { liveBait: {}, gameTime: {} };
  let houseFactoryOptions = null, closeHouse = null, houseScreens = 0, houseDisposals = 0;
  const documentTarget = { documentElement: { setAttribute() {} }, body: { appendChild() {} }, getElementById() { return null; },
    createElement(tag) {
      if(tag!=="iframe")return{children:[],appendChild(node){this.children.push(node);},remove(){this.removed=true;}};
      const frame={contentWindow:{},addEventListener(type,callback){this[type]=callback;},remove(){this.removed=true;}};
      frames.push(frame);return frame;
    }, addEventListener() {}, removeEventListener() {} };
  const timeControl = { suspend:()=>({enabled:true,multiplier:2,timeScale:240}),resume:snapshot=>timeResumes.push(snapshot) };
  class Surface {
    constructor(options) {
      counts.surfaces++; assert.equal(options.hostElement, documentTarget.body);
      assert.equal(options.documentRef, documentTarget); assert.equal(options.windowRef, windowTarget);
      this.mountRoot = { appendChild() {} }; this.portalRoot = { appendChild() {} };
    }
    dispose() { counts.surfaceDispose++; }
  }
  const source=new SourceRuntime({globals:{console:{...console,error:(...args)=>startupErrors.push(args)}},moduleStubs:{
    'src/platform/browser/runtime/browser_startup_environment.js':{getBrowserStartupEnvironment:()=>({windowTarget,documentTarget}),publishBrowserStartupConfig(target,runtime){target.CYBER_FISHING_CONFIG_RUNTIME=runtime;},activateBrowserStartupInterface(){}},
    'src/platform/browser/dom/ui_surface_adapter.js':{UiSurfaceAdapter:Surface},
    'src/bootstrap/development/dev_time_composition.js':{composeDevTimeDisplay:()=>timeControl},
    'src/dev/tools/dev_tools.js':{DevTools:class{constructor(config,synchronizer,options){this.options=options;}}},
    'src/bootstrap/development/dev_house_screen_composition.js':{createDevHouseScreenFactory:options=>{houseFactoryOptions=options;
      return async({close})=>{closeHouse=close;houseScreens++;return{dispose(){houseDisposals++;}};};}},
    'src/platform/browser/ui/house_entry_control.js':{HouseEntryControl:class{constructor(options){houseControl=options;}dispose(){counts.houseControlDispose=(counts.houseControlDispose||0)+1;}}},
    'src/game/config/runtime/game_config.js':{CONFIG:config},
    'src/bootstrap/production/game_config_composition.js':{createProductionConfigContext(initialize){configRuntime=composition.createProductionConfigContext(initialize);return configRuntime;}},
    'src/bootstrap/production/game_composition_root.js':{GameCompositionRoot:Root},
    'src/bootstrap/production/startup_failure_composition.js':{showStartupFailure(){counts.startupFailure=(counts.startupFailure||0)+1;}},
    'src/bootstrap/development/debug_console_bootstrap.js':{createDebugConsoleRuntime:()=>resource('consoleDispose')},
    'src/bootstrap/development/debug_overlay_bootstrap.js':{createDebugOverlayRuntime:()=>resource('overlayDispose')},
    'src/bootstrap/development/fight_balance_windows_composition.js':{composeFightBalanceWindows:options=>{balanceOptions=options;
      return{...resource('balanceDispose'),isLiveDataRequested:()=>false};}},
    'src/dev/services/memory_leak_watchdog.js':{MemoryLeakWatchdog:class{start(){}dispose(){counts.watchdogDispose++;}getReport(){return{};}}},
  }});
  const startup=source.importModule('src/bootstrap/development/development_game_startup.js');
  assert.equal(source.context.__CYBER_FISHING_COMPAT_RUNTIME__,undefined,'native harness never publishes a transport');
  const Game=source.importModule('src/bootstrap/production/game.js').Game;
  assert.equal(Game,source.importModule('src/bootstrap/production/game.js').Game,'one native class per VM context');
  assert.notEqual(Game,new SourceRuntime().importModule('src/bootstrap/production/game.js').Game,'different VM realms retain isolated module identity');
  resetBuild();const first=startup.startDevelopmentGame();assert.equal(startup.startDevelopmentGame(),first);resolveBuild(app);
  const game=await first;assert(game instanceof Game);assert.equal(counts.root,1);assert.equal(counts.start,1);
  const { StartingInventorySnapshotFactory } = source.importModule('src/game/application/inventory/persistence/starting_inventory_snapshot_factory.js');
  const { CONFIG: productionConfig } = new SourceRuntime().importModule('src/game/config/runtime/game_config.js');
  const freshInventory = new StartingInventorySnapshotFactory({ itemSnapshotMapper: { toSnapshots: items => items } }).create({
    items: productionConfig.player.inventory,
    equipment: productionConfig.player.equipment,
    settings: productionConfig.player.inventorySettings,
    buildTemplates: rootPorts.itemDb.builds,
  });
  assert.equal(freshInventory.items.length, productionConfig.player.inventory.length, 'DEV can start without a save using only configured items');
  assert.equal(freshInventory.assemblies.length, 0, 'DEV starts without assembled tackle');
  assert.equal(freshInventory.loadouts.length, 0, 'DEV starts without saved builds');
  assert.equal(rootPorts.itemDb, source.importModule('src/game/config/databases/item_catalog.js').ITEM_DB, 'DEV shares the production item catalog');
  assert.equal(rootPorts.toolbarMountNode.className, "game-toolbar", "DEV startup composes the production toolbar");
  assert.deepEqual([...listeners.keys()].sort(),['blur','keydown','pagehide'],'DEV cheat and page cleanup listeners are active');
  rootPorts.createTimeDisplay({clock:{},documentRef:documentTarget,mount:{}});
  // Spec 187 D21 (owner: «запам'ятовувати (тільки в dev)»): DevTools' «Автоматична погода» off is stored, and the next
  // start's DEV flags tell the composition to start the weather frozen; on again forgets it. (Made before the page's
  // DevTools below: the startup keeps the last one it made.)
  assert.equal(rootPorts.createDevFlags(config).isEnabled("frozenWeather"), false, "a first start: the automatic weather on");
  const automaticCalls = [];
  const weatherTools = rootPorts.createDevTools(config, { synchronize(){} }, { weather: { setAutomatic: (on) => automaticCalls.push(on) } });
  weatherTools.options.weather.setAutomatic(false);
  assert.deepEqual([automaticCalls, storedValues.get("fishing_game_cyber-fishing:dev-weather-manual"), rootPorts.createDevFlags(config).isEnabled("frozenWeather")],
    [[false], "true", true], "off reaches the game, is stored, and the next start's flags see it");
  weatherTools.options.weather.setAutomatic(true);
  assert.deepEqual([automaticCalls, storedValues.has("fishing_game_cyber-fishing:dev-weather-manual"), rootPorts.createDevFlags(config).isEnabled("frozenWeather")],
    [[false, true], false, false], "on again: forgotten");
  const navigationTools=rootPorts.createDevTools(config,{synchronize(){}},{});
  assert.equal(navigationTools.options.catalogs.items, rootPorts.itemDb, 'the free shop uses the same catalog without obsolete DEV builds');
  // Spec 168: the balance windows edit through DevTools and share the overlay's switches and catalogs.
  assert.equal(balanceOptions.items,rootPorts.itemDb,'the balance windows edit the game item catalog');
  assert.equal(balanceOptions.baseConfig,configRuntime.baseConfig,'↺ of the fight rules reads the base config');
  const balanceEdits=[];navigationTools.updateConfig=(editPath,value)=>balanceEdits.push([editPath,value]);
  balanceOptions.updateConfig(['CONFIG','physics'],1);
  assert.deepEqual(balanceEdits,[[['CONFIG','physics'],1]],'the balance windows edit through DevTools.updateConfig');
  assert.equal(houseFactoryOptions.getSessionServices(),sessionServices,"the House screen reuses the session services");
  assert.equal(houseFactoryOptions.getGameTimeControl(),timeControl,"the game's DEV time control hands its rate to the House");
  assert.equal(houseFactoryOptions.getDevTools(),navigationTools,"the House header toggles the page DevTools");
  await navigationTools.options.openHouse();
  assert.equal(houseScreens,1);assert.equal(frames.length,0,"the House is a screen, not a frame");
  assert.equal(counts.houseEnter,1,"spec 179 D12: opening the House puts the player in it");
  assert.equal(counts.stop||0,0,"spec 179 D12: the location's loop goes on under the House");
  await navigationTools.options.openHouse();assert.equal(houseScreens,1,"an open House is not created twice");
  closeHouse();await Promise.resolve();await Promise.resolve();
  assert.equal(houseDisposals,1);assert.equal(counts.houseLeave,1,"closing the House brings the player back once");
  assert.equal(counts.start,1,"the loop was never stopped, so it is not started again");
  // TK-371.3 (owner): the HUD's house button is production's only; dev.html opens the house from DevTools.
  assert.equal(houseControl,null,"dev.html has no HUD house button");
  await checkHouseVisitEntryControl();
  configRuntime.resetAll();
  assert.equal(configRuntime.baseConfig.debug.godMode.enabled,true,'DEV explicitly enables its balance default before freezing the base');
  assert.equal(configRuntime.baseConfig.debug.fixedCatch.enabled,true);
  const {GameplayOverrideReader} = source.importModule('src/dev/runtime/gameplay_override_reader.js');
  const reader = new GameplayOverrideReader(config);
  assert.equal(reader.noEquipmentLoss,true);
  configRuntime.set('debug.godMode.enabled',false);configRuntime.set('debug.fixedCatch.enabled',false);
  assert.equal(reader.noEquipmentLoss,false);assert.equal(config.debug.fixedCatch.enabled,false);
  const saved = JSON.parse(JSON.stringify(configRuntime.exportOverrides()));
  configRuntime.resetAll();assert.equal(reader.noEquipmentLoss,true);assert.equal(config.debug.fixedCatch.enabled,true);
  configRuntime.importOverrides(saved);assert.equal(reader.noEquipmentLoss,false);assert.equal(config.debug.fixedCatch.enabled,false);
  const cleanup=windowTarget.CYBER_FISHING_GAME_CLEANUP;cleanup();cleanup();
  assert.equal(rootPorts.toolbarMountNode.removed, true, "cleanup removes the toolbar alongside its surface");
  assert.equal(counts.gameDispose,1);assert.equal(counts.watchdogDispose,1);assert.equal(listeners.size,0);
  assert.equal(windowTarget.game,null);assert.equal(windowTarget.CYBER_FISHING_GAME_CLEANUP,null);assert.equal(windowTarget.getCyberFishingMemoryReport,null);
  resetBuild();const second=startup.startDevelopmentGame();assert.notEqual(second,first);resolveBuild(app);await second;windowTarget.CYBER_FISHING_GAME_CLEANUP();
  assert.equal(config.debug.godMode.enabled,false,'restart preserves the live override instead of reapplying DEV defaults');
  assert.equal(config.debug.fixedCatch.enabled,false);
  assert.equal(counts.root,2);assert.equal(counts.start,2,'two starts: the House no longer restarts the loop (spec 179 D12)');assert.equal(counts.gameDispose,2);assert.equal(windowTarget.CYBER_FISHING_CONFIG_RUNTIME,configRuntime);
  assert.equal(startupErrors.length, 0, 'successful startup reports no errors');
  resetBuild();const failed=startup.startDevelopmentGame();assert.equal(startup.startDevelopmentGame(), failed);
  const startupFailure = new Error('fixture build failure');rejectBuild(startupFailure);await assert.rejects(failed,/fixture build failure/);
  assert.equal(startupErrors.length, 1, 'a failed shared startup reports once');
  assert.equal(counts.startupFailure, 1, 'a failed DEV startup shows the failure on the startup screen (spec 157 R3)');
  assert(startupErrors[0].includes(startupFailure), 'startup reports the original error with its stack');
  assert.equal(listeners.size,0);assert.equal(windowTarget.game,null);assert.equal(counts.consoleDispose,3);assert.equal(counts.overlayDispose,3);
  resetBuild();const hidden=startup.startDevelopmentGame();listeners.get('pagehide')();resolveBuild(app);await hidden;
  assert.equal(counts.start,2,'pagehide during a pending build never starts a late game loop');assert.equal(counts.gameDispose,3);
  assert.equal(counts.consoleDispose,4);assert.equal(counts.overlayDispose,4);assert.equal(counts.watchdogDispose,2);
  assert.equal(counts.balanceDispose,4,'every DEV cleanup disposes the balance windows');
  assert.equal(counts.surfaces,4);assert.equal(counts.surfaceDispose,4, "DEV restart, failed build and pagehide clean every surface exactly once");
}

checkNativeProductionStartup().then(checkNativeDevelopmentLifecycle).then(() => {
checkNativeDevelopmentDisplays();
checkLocationMapConfigChanges();
for(let reload=0;reload<2;reload++) {
  const production = new SourceRuntime();
  const {createProductionConfigContext} = production.importModule('src/bootstrap/production/game_config_composition.js');
  const context = createProductionConfigContext();
  const {GameplayOverrideReader} = production.importModule('src/dev/runtime/gameplay_override_reader.js');
  assert.equal(context.runtimeConfig.debug.godMode.enabled,false,'actual production composition has safe defaults on startup/reload');
  assert.equal(context.runtimeConfig.debug.fixedCatch.enabled,false);
  assert.equal(new GameplayOverrideReader(context.runtimeConfig).noEquipmentLoss,false);
  assert.equal(context.overrideStore.entries().length,0,'DEV settings never leak into the production realm');
  assert.equal(createProductionConfigContext(),context,'one config context');
  // Normalized physics settings are computed once per runtime config revision and follow every live override.
  const physics = context.runtimeConfig.fightPhysicsConfig;
  const water = physics.getWaterConfig(), rodControl = physics.getRodControlConfig();
  assert.equal(physics.getWaterConfig(), water, 'unchanged config reuses the normalized water settings');
  assert.equal(physics.getRodControlConfig(), rodControl, 'unchanged config reuses the normalized rod control settings');
  const path = 'physics.water.motionResistance', original = water.motionResistance;
  context.set(path, original + 7);
  assert.equal(physics.getWaterConfig().motionResistance, original + 7, 'a live override reaches the adapter');
  assert.notEqual(physics.getRodControlConfig(), rodControl, 'an override recomputes dependent settings');
  assert.equal(physics.getRodControlConfig().water.motionResistance, original + 7);
  context.reset(path);
  assert.equal(physics.getWaterConfig().motionResistance, original, 'resetting the override restores the setting');
  context.set(path, original + 1);context.resetAll();
  assert.equal(physics.getWaterConfig().motionResistance, original, 'reset all restores the setting');
}
console.log("Config runtime passed: structured-clone and JSON fallback; frozen base, authoritative override identity, detached reads, live set/reset/import/export, root/adapter replacements and injected DEV base metrics.");
}).catch(error => { console.error(error);process.exitCode = 1; });
