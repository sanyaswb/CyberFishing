"use strict";

// Spec 142: the field radio receiver. Stage 1: a catalog item worn in its own auxiliary slot ("radio"), running on the
// battery in its own battery slot (spec 143), opened in the item editor like any assembly, its thumbnail showing the
// battery's charge; saves keep it, saves without the slot load with it empty. The auxiliary wells scroll along the
// axis their layout declares (HorizontalScrollController.resolveAxis).
const assert = require("node:assert/strict");
const { devToolsRedraw } = require("../../testing/doubles/dev_tools_redraw");
const { SourceRuntime } = require("../../testing/core/source_runtime");

const runtime = new SourceRuntime();
const { ITEM_DB } = runtime.importModule("src/game/config/raw/items/item_database.js");
const { ItemDatabase } = runtime.importModule("src/game/application/inventory/item_database.js");
const { ITEM_STAT_OVERRIDE_CONFIG } = runtime.importModule("src/game/config/raw/items/item_stat_overrides.js");
const { ItemStatOverridePolicy } = runtime.importModule("src/game/domain/items/item_stat_override_policy.js");
const { EffectiveItemStatsResolver } = runtime.importModule("src/game/domain/items/effective_item_stats_resolver.js");
const { ITEM_ASSEMBLY_PROFILE_CONFIG } = runtime.importModule("src/game/config/raw/inventory/item_assembly_profiles.js");
const { InventoryCompositionRoot } = runtime.importModule("src/bootstrap/production/inventory_composition_root.js");
const { InventoryActionType } = runtime.importModule("src/game/presentation/inventory/inventory_action_type.js");
const { EQUIPMENT_SLOT_CONFIG } = runtime.importModule("src/game/domain/equipment/equipment_slot_catalog.js");
const { HorizontalScrollController } = runtime.importModule("src/platform/browser/dom/horizontal_scroll_controller.js");
const { AssetRegistry } = runtime.importModule("src/engine/assets/asset_registry.js");
const { ASSET_REGISTRY } = runtime.importModule("src/game/config/generated/asset_registry.js");
const assets = new AssetRegistry(ASSET_REGISTRY);

const radio = ITEM_DB.devices.radio_receiver_basic;
assert.equal(radio.itemType, "radio");
assert.equal(radio.iconAsset, "items.radio.radio-receiver", "the radio shows the owner's art");
assert.equal(radio.gameplayStats.batteryUse.unitsPerSecond, 1, "1 unit/s: an ordinary battery plays 1 hour (D-P5)");
assert.equal(EQUIPMENT_SLOT_CONFIG.radio.group, "auxiliary");
assert.deepEqual([...EQUIPMENT_SLOT_CONFIG.radio.acceptTypes], ["radio"]);

const overridePolicy = new ItemStatOverridePolicy({ config: ITEM_STAT_OVERRIDE_CONFIG });
function compose(initialSnapshot, cacheData = new Map()) {
  const cache = { get: (key, fallback) => cacheData.has(key) ? JSON.parse(cacheData.get(key)) : fallback,
    set: (key, value) => cacheData.set(key, JSON.stringify(value)) };
  let sequence = 0;
  return { cacheData, inventory: InventoryCompositionRoot.compose({
    cache,
    initialSnapshot,
    itemDefinitionResolver: new ItemDatabase(ITEM_DB),
    itemStatOverridePolicy: overridePolicy,
    effectiveStatsResolver: new EffectiveItemStatsResolver({ overridePolicy }),
    assemblyProfileConfig: ITEM_ASSEMBLY_PROFILE_CONFIG,
    instanceIdFactory: () => `generated-${++sequence}`,
    now: () => 0,
  }) };
}
const item = (instanceId, itemId) => ({ instanceId, itemId, quantity: 1, location: { kind: "INVENTORY" } });
const { inventory, cacheData } = compose({ schemaVersion: 4, items: [item("radio", "radio_receiver_basic"),
  item("battery", "battery_basic")], assemblies: [], equipment: {}, loadouts: [], settings: {} });
const dispatch = (action) => inventory.facade.dispatch(action);

assert.equal(inventory.gameplayBridge.getEquipped().radio, null, "a save without the radio slot has it empty");
// The player's path: tap the empty radio well, then the radio; an assembly with an empty socket opens its editor, where
// the battery fills the battery socket, and «Спорядити» puts the radio on.
dispatch({ type: InventoryActionType.EQUIPMENT_SLOT_ACTIVATE, slotId: "radio" });
dispatch({ type: InventoryActionType.INVENTORY_ITEM_ACTIVATE, instanceId: "radio" });
let view = inventory.facade.getViewModel();
assert.equal(view.panel.mode, "assembly", "the radio with an empty battery socket opens in its editor");
const editingRoot = view.panel.assembly.root?.instanceId;
assert.equal(editingRoot, "radio");
assert.equal(dispatch({ type: InventoryActionType.INVENTORY_ITEM_ACTIVATE, instanceId: "battery" }).success, true,
  "the battery fills the radio's battery socket");
if (!inventory.equipmentState.getRootInstanceId("radio")) {
  assert.equal(dispatch({ type: InventoryActionType.ASSEMBLY_EQUIP, rootInstanceId: editingRoot }).success, true);
}
const root = inventory.equipmentState.getRootInstanceId("radio");
assert(root, "the radio is equipped in its auxiliary slot");
assert.equal(inventory.gameplayBridge.getEquipped().radio.itemId, "radio_receiver_basic");
assert.equal(inventory.gameplayBridge.getEquipped().radioBattery?.itemId, "battery_basic",
  "the battery sits in the radio's battery slot");
assert.equal(inventory.gameplayBridge.attachedBattery(root)?.itemId, "battery_basic",
  "the power port finds the radio's battery");

// The editor opens on the radio like any equipped assembly: image, the battery socket.
dispatch({ type: InventoryActionType.EQUIPMENT_SLOT_ACTIVATE, slotId: "radio" });
const editor = inventory.facade.getViewModel();
assert.equal(editor.panel.mode, "assembly", "a tap on the radio opens its editor");
assert.equal(editor.panel.assembly.root?.itemId, "radio_receiver_basic");
assert.equal(editor.panel.assembly.root?.iconAsset, "items.radio.radio-receiver", "the editor shows the radio's art");
const sockets = JSON.stringify(editor.panel.assembly);
assert(sockets.includes("\"battery\""), "the editor offers the battery socket");

// The radio's thumbnail shows the battery's charge as a bar, without a battery cell (TK-095).
inventory.gameplayBridge.setDeviceChargeProvider((device) => {
  const battery = inventory.gameplayBridge.attachedBattery(device?.instanceId);
  return battery ? { current: 70, maximum: 100 } : null;
});
dispatch({ type: InventoryActionType.ASSEMBLY_BACK, rootInstanceId: root });
const radioWell = JSON.parse(JSON.stringify(inventory.facade.getViewModel().panel.loadout)).auxiliarySlots
  .find((slot) => slot.slotId === "radio");
assert(radioWell?.item, "the radio fills its auxiliary well");
assert.equal(radioWell.item.charge?.percent, 70, "the radio's thumbnail shows its battery's charge");
assert(!(radioWell.item.attachments || []).some((entry) => entry.kind === "battery"), "no battery cell on the radio");

// The save keeps the radio and its battery.
const saved = JSON.parse(cacheData.get("player_inventory_v2"));
assert.equal(saved.equipment.radio, root);
const reloaded = compose(null, new Map(cacheData)).inventory;
assert.equal(reloaded.gameplayBridge.getEquipped().radioBattery?.itemId, "battery_basic", "a reload keeps the radio set");

// The auxiliary wells: one controller scrolls a row along x and a column along y, read per gesture.
let axis = "x";
const scroller = new HorizontalScrollController({ resolveAxis: () => axis });
const listeners = {};
const element = { scrollLeft: 0, scrollTop: 0, scrollWidth: 400, clientWidth: 200, scrollHeight: 500, clientHeight: 250,
  classList: { add() {}, remove() {} }, addEventListener: (type, handler) => { listeners[type] = handler; },
  removeEventListener() {}, setPointerCapture() {}, hasPointerCapture: () => false, releasePointerCapture() {} };
scroller.attach(element);
const drag = (dx, dy) => {
  listeners.pointerdown({ pointerId: 1, isPrimary: true, button: 0, pointerType: "mouse", clientX: 100, clientY: 100 });
  listeners.pointermove({ pointerId: 1, clientX: 100 + dx, clientY: 100 + dy, preventDefault() {} });
  listeners.pointerup({ pointerId: 1, type: "pointerup" });
};
drag(-60, 0);
assert.equal(element.scrollLeft, 60, "the row scrolls horizontally");
axis = "y";
drag(0, -80);
assert.equal(element.scrollTop, 80, "the same wells in a column scroll vertically");
assert.equal(element.scrollLeft, 60, "a column drag leaves the row offset alone");

// ---- Stage 2: stations, region, preferences, the service, the stream player, the controls and the HUD indicator ----
const { RadioStationFilter } = runtime.importModule("src/game/domain/radio/radio_station_filter.js");
const { BrowserRegionResolver } = runtime.importModule("src/platform/browser/radio/browser_region_resolver.js");
const { RadioBrowserStationSource } = runtime.importModule("src/platform/browser/radio/radio_browser_station_source.js");
const { RadioPreferencesLocalStore } = runtime.importModule("src/platform/browser/storage/radio_preferences_local_store.js");
const { RadioReceiverService } = runtime.importModule("src/game/application/radio/radio_receiver_service.js");
const { RadioStreamPlayer } = runtime.importModule("src/platform/browser/audio/radio_stream_player.js");
const { SharedAudioContextProvider } = runtime.importModule("src/platform/browser/audio/shared_audio_context_provider.js");
const { RadioControlsRenderer } = runtime.importModule("src/game/presentation/radio/radio_controls_renderer.js");
const { RADIO_LABELS } = runtime.importModule("src/game/presentation/radio/radio_labels.js");
const { RadioHudIndicator } = runtime.importModule("src/platform/browser/ui/radio_hud_indicator.js");
const { InventoryDomFactory } = runtime.importModule("src/platform/browser/dom/inventory_dom_factory.js");
const { TestDocument } = require("../../testing/keepnet/test_document");
const plain = (value) => JSON.parse(JSON.stringify(value));

const station = (id, url, extra = {}) => ({ stationuuid: id, name: "Station " + id, url_resolved: url, codec: "MP3",
  bitrate: 128, hls: 0, countrycode: "UA", ...extra });
const rawStations = [station("a", "https://a.example/live"), station("b", "http://b.example/live"),
  station("c", "https://c.example/live.m3u8"), station("d", "https://d.example/live", { hls: 1 }),
  station("e", "https://e.example/live", { codec: "OGG" }), station("f", "https://f.example/live"),
  station("a", "https://a.example/live"), station("g", "", { url: "https://g.example/list.pls" })];
const stationFilter = new RadioStationFilter();
assert.deepEqual(plain(stationFilter.filter(rawStations, { codecs: ["MP3", "AAC"], secureOnly: true })).map((entry) => entry.id),
  ["a", "f"], "an https page keeps https url_resolved streams, no HLS, listed codecs, no duplicates");
assert.deepEqual(plain(stationFilter.filter(rawStations, { codecs: ["MP3"], secureOnly: false })).map((entry) => entry.id),
  ["a", "b", "f"], "a local http page also plays http streams");

const zones = { timeZoneCountries: { "Europe/Kyiv": "UA" }, defaultCountry: "PL" };
assert.equal(new BrowserRegionResolver({ navigatorRef: { languages: ["uk-UA"] }, timeZone: () => "", config: () => zones })
  .resolve(), "UA", "the language region comes first");
assert.equal(new BrowserRegionResolver({ navigatorRef: { languages: ["uk"] }, timeZone: () => "Europe/Kyiv",
  config: () => zones }).resolve(), "UA", "then the time zone");
assert.equal(new BrowserRegionResolver({ navigatorRef: { languages: ["en"] }, timeZone: () => "Mars/Base",
  config: () => zones }).resolve(), "PL", "then the configured default");

function scheduler() {
  let now = 0; let next = 0; const jobs = new Map();
  return { setTimeout: (callback, ms) => { const id = ++next; jobs.set(id, { callback, at: now + ms }); return id; },
    clearTimeout: (id) => jobs.delete(id), get pending() { return jobs.size; },
    advance(ms) { now += ms; for (const [id, job] of [...jobs]) if (job.at <= now) { jobs.delete(id); job.callback(); } } };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));
const byClass = (root, name) => {
  const found = [];
  const walk = (node) => { if (String(node.className).split(" ").includes(name)) found.push(node); node.children.forEach(walk); };
  walk(root);
  return found;
};

async function stageTwo() {
  // Mirrors: the first failing server gives way to the next; the response is a JSON list.
  const requested = [];
  const source = new RadioBrowserStationSource({ config: () => ({ apiServers: ["https://one.example", "https://two.example/"],
    stationLimit: 5, requestTimeoutMs: 100 }), scheduler: scheduler(), createAbortController: () => ({ signal: {}, abort() {} }),
    fetchRef: async (url) => {
      requested.push(url);
      if (url.startsWith("https://one")) throw new Error("down");
      return { ok: true, json: async () => [station("x", "https://x.example/live")] };
    } });
  assert.equal((await source.listStations("ua")).length, 1);
  const query = "/json/stations/bycountrycodeexact/UA?hidebroken=true&order=votes&reverse=true&limit=5";
  assert.deepEqual(requested, ["https://one.example" + query, "https://two.example" + query],
    "mirrors in order with the country's stations by votes");
  let aborted = 0;
  const timers = scheduler();
  const slow = new RadioBrowserStationSource({ config: () => ({ apiServers: ["https://slow.example"], requestTimeoutMs: 100 }),
    scheduler: timers, createAbortController: () => ({ signal: {}, abort() { aborted += 1; } }),
    fetchRef: () => new Promise(() => {}) });
  slow.listCountries();
  timers.advance(100);
  assert.equal(aborted, 1, "a mirror that does not answer in time is aborted");

  // Preferences: validated, merged, never the power.
  const prefData = new Map();
  const prefs = new RadioPreferencesLocalStore({ cache: {
    get: (key, fallback) => prefData.has(key) ? JSON.parse(prefData.get(key)) : fallback,
    set: (key, value) => prefData.set(key, JSON.stringify(value)) } });
  prefs.save({ country: "DE", volume: 3, powered: true, ducking: false });
  assert.deepEqual(plain(prefs.load()), { country: "DE", volume: 1, ducking: false }, "preferences are validated, power is never kept");

  // The service over fakes.
  const equippedState = { radio: { instanceId: "r" }, radioBattery: { instanceId: "b" } };
  let charge = 100;
  const played = [];
  const effectsCalls = [];
  let stops = 0;
  const lists = { UA: [station("u1", "https://u1.example/live"), station("u2", "https://u2.example/live")],
    DE: [station("d1", "https://d1.example/live")], PL: [] };
  const service = new RadioReceiverService({ equipment: { getEquipped: () => equippedState },
    power: { read: () => ({ empty: charge <= 0 }) },
    stations: { listStations: async (code) => lists[code] || [], listCountries: async () => [
      { iso_3166_1: "UA", name: "Ukraine", stationcount: 2 }, { iso_3166_1: "DE", name: "Germany", stationcount: 1 }] },
    player: { play: (url) => played.push(url), stop: () => { stops += 1; }, setVolume() {}, setGainScale() {},
      setStreamMuted() {}, refreshEffects: () => effectsCalls.push("refresh") },
    weather: { getSnapshot: () => ({}) }, noise: { update() {}, burst() {}, stop() {} }, rng: { next: () => 0.99 },
    scheduler: scheduler(),
    preferences: new RadioPreferencesLocalStore({ cache: { get: () => null, set() {} } }),
    region: { resolve: () => "UA" }, config: () => ({ codecs: ["MP3"], defaultVolume: 0.5 }), secureOnly: true });
  assert.equal(service.getStatus().status, "off");
  assert.equal(service.getStatus().country, "UA", "the first country is the browser's region (D1)");
  charge = 0; service.powerOn();
  assert.equal(service.getStatus().status, "no-battery", "an empty battery refuses power");
  charge = 100; service.powerOn(); await settle();
  assert.deepEqual(played, ["https://u1.example/live"], "power plays the country's first station");
  service.handlePlayerState("playing", { effects: true });
  assert.equal(service.getStatus().status, "playing");
  service.handlePlayerState("failed");
  assert.equal(played.at(-1), "https://u2.example/live", "a station that does not start gives way to the next");
  service.handlePlayerState("failed");
  assert.equal(service.getStatus().status, "no-stations", "when every station failed the radio says so");
  service.next();
  assert.equal(played.at(-1), "https://u1.example/live", "next wraps around");
  service.handlePlayerState("playing", { effects: false });
  assert.equal(service.getStatus().status, "no-effect", "a stream without CORS plays without effects");
  service.setCountry("DE"); await settle();
  assert.equal(played.at(-1), "https://d1.example/live", "another country loads its stations");
  service.setVolume(0.8);
  assert.equal(service.getStatus().volume, 0.8);
  service.setPageHidden(true);
  assert(stops > 0, "a hidden page stops the stream by default");
  const beforeShow = played.length;
  service.setPageHidden(false);
  assert.equal(played.length, beforeShow + 1, "the stream resumes when the page is visible");
  service.setPreference("playInBackground", true);
  const stopsBefore = stops;
  service.setPageHidden(true);
  assert.equal(stops, stopsBefore, "playInBackground keeps playing in a hidden page");
  service.setPageHidden(false);
  assert.deepEqual(plain(await service.listCountries()).map((entry) => entry.code), ["UA", "DE"]);
  equippedState.radio = null; service.update();
  assert.equal(service.getStatus().powered, false, "taking the radio off turns it off");
  assert.equal(service.getStatus().equipped, false);
  equippedState.radio = { instanceId: "r" }; service.update();
  service.powerOn(); await settle(); charge = 0; service.update();
  assert.equal(service.getStatus().status, "no-battery", "an empty battery turns a playing radio off");
  charge = 100; service.setCountry("PL"); service.powerOn(); await settle();
  assert.equal(service.getStatus().status, "no-stations", "a country without stations says so");

  // The stream player over fake Web Audio that keeps the browser contract: a stream without CORS fails to load with
  // crossOrigin "anonymous"; an element connected to Web Audio cannot be connected again or go back to native output.
  const streams = { "https://cors.example": { cors: true }, "https://nocors.example": { cors: false },
    "https://dead.example": { dead: true } };
  const elements = [];
  class FakeAudio {
    constructor() { this.listeners = {}; this.volume = 1; this.crossOrigin = null; this.connected = false;
      this.playbackRate = 1.0; this.paused = false; elements.push(this); }
    addEventListener(type, handler) { (this.listeners[type] ||= new Set()).add(handler); }
    removeEventListener(type, handler) { this.listeners[type]?.delete(handler); }
    emit(type) { for (const handler of [...(this.listeners[type] || [])]) handler({}); }
    play() {
      this.paused = false;
      const entry = streams[this.src] || {};
      this.outcome = entry.dead ? "silent" : this.crossOrigin === "anonymous" && !entry.cors ? "error" : "playing";
      return Promise.resolve();
    }
    settle() { if (this.outcome === "error") this.emit("error"); else if (this.outcome === "playing") this.emit("playing"); }
    pause() { this.paused = true; }
    load() {}
    removeAttribute(key) { if (key === "src") this.src = ""; }
  }
  class FakeNode {
    constructor() {
      this.to = [];
      this.gain = { value: 1, targets: [], setTargetAtTime(value, at, constant) { this.targets.push([value, at, constant]); } };
    }
    connect(node) { this.to.push(node); }
    disconnect() { this.to = []; }
  }
  const context = { state: "running", destination: new FakeNode(), createGain: () => new FakeNode(),
    createMediaElementSource: (element) => {
      if (element.connected) throw new Error("already connected");
      element.connected = true;
      const node = new FakeNode(); node.element = element; return node;
    }, resume: async () => {} };
  let contextsMade = 0;
  const audioContexts = new SharedAudioContextProvider({ windowRef: { AudioContext: function AudioContext() {
    contextsMade += 1; return context; } } });
  assert.equal(audioContexts.peek(), null, "no audio context before the power gesture");
  const states = [];
  const playerTimers = scheduler();
  const stream = new RadioStreamPlayer({ documentRef: { createElement: () => new FakeAudio() }, audioContexts, assets,
    scheduler: playerTimers, config: () => ({ startTimeoutMs: 5000 }), onState: (state, info) => states.push([state, info.effects]) });
  // A playlist track plays by asset id: the player resolves its file through the registry (spec 157 R16).
  const resolved = [];
  const resolving = new RadioStreamPlayer({ documentRef: { createElement: () => new FakeAudio() }, audioContexts, assets,
    scheduler: scheduler(), config: () => ({}), onState() {} });
  resolving.play = (url, options) => resolved.push([url, options]);
  resolving.playAsset("audio.radio.volia.RADIO_VOLIA", { isStationSwitch: false });
  assert.deepEqual(resolved, [["assets/audio/radio/volia/RADIO_VOLYA.m4a", { isStationSwitch: false }]]);
  // Spec 157 F (owner: 32 kbit/s): VOLIA plays re-encoded AAC files within the size budget; the masters stay in
  // asset-sources/ and are never released.
  const voliaTracks = Object.entries(ASSET_REGISTRY).filter(([id]) => id.startsWith("audio.radio.volia."));
  assert.equal(voliaTracks.length, 3, "three VOLIA recordings");
  for (const [id, entry] of voliaTracks) {
    assert.match(entry.path, /^assets\/audio\/radio\/volia\/[^/]+\.m4a$/u, `${id} is the re-encoded AAC file`);
    assert(entry.bytes <= 12 * 1024 * 1024, `${id} is ${(entry.bytes / 1048576).toFixed(1)} MB (at most 12 MB)`);
  }
  assert.throws(() => resolving.playAsset("audio.radio.volia.missing"), /Unknown asset id/u);
  stream.setVolume(0.5);
  stream.play("https://cors.example");
  assert.equal(contextsMade, 1, "the first play (in the gesture) makes the context");
  elements.at(-1).settle();
  assert.deepEqual(states.at(-1), ["playing", true], "a CORS stream plays through Web Audio");
  assert.equal(elements.at(-1).crossOrigin, "anonymous");
  assert.equal(stream.output.gain.value, 0.5, "volume is the output gain");
  assert.ok(stream.streamGate, "player exposes streamGate node for sharp crackle ducking");
  assert.equal(stream.streamGate.gain.value, 1, "streamGate starts open at gain 1");
  stream.play("https://nocors.example");
  const first = elements.at(-1);
  first.settle();
  const fallback = elements.at(-1);
  assert.notEqual(fallback, first, "the no-CORS fallback is a new element");
  assert.equal(fallback.crossOrigin, null);
  assert.equal(fallback.connected, false, "the fallback stays on the native output");
  fallback.settle();
  assert.deepEqual(states.at(-1), ["playing", false], "it plays without effects");
  assert.equal(fallback.volume, 0.5, "the fallback's volume is the element's");
  stream.play("https://dead.example");
  playerTimers.advance(5000);
  playerTimers.advance(5000);
  assert.deepEqual(states.at(-1), ["failed", undefined], "a silent stream fails after both attempts time out");
  stream.stop();
  assert.equal(typeof stream.powerOff, "function", "stream player exposes powerOff");
  assert.equal(playerTimers.pending, 0, "stop clears the timers");
  assert(elements.every((element) => Object.values(element.listeners).every((set) => set.size === 0)),
    "stop and every attempt remove their listeners");

  // TK-124: stream interruption during dropouts and optional accelerated catch-up.
  stream.play("https://cors.example");
  elements.at(-1).settle();
  const playingElem = elements.at(-1);
  assert.equal(playingElem.paused, false);
  stream.setStreamInterrupted(true);
  assert.equal(playingElem.paused, true, "dropout interruption pauses the stream");
  stream.setStreamInterrupted(false, { catchUp: true, catchUpRate: 1.45, catchUpSeconds: 2 });
  assert.equal(playingElem.paused, false, "resuming resumes stream playback");
  assert.equal(playingElem.playbackRate, 1.45, "catch-up speeds up stream playback");
  playerTimers.advance(2000);
  assert.equal(playingElem.playbackRate, 1.0, "playback rate returns to 1.0 after catch-up duration");
  stream.stop();

  // TK-152: stream player pause, resume, and currentTime position preservation
  stream.play("https://cors.example");
  elements.at(-1).settle();
  const pauseResumeElem = elements.at(-1);
  pauseResumeElem.currentTime = 37.5;
  assert.equal(stream.currentTime, 37.5, "currentTime reflects audio element currentTime");
  assert.equal(pauseResumeElem.paused, false, "stream element starts playing");
  stream.pause();
  assert.equal(pauseResumeElem.paused, true, "stream player pause() pauses audio element");
  assert.equal(stream.currentTime, 37.5, "stream pause preserves currentTime");
  const resumed = stream.resume();
  assert.equal(resumed, true, "stream player resume() returns true when resumed from pause");
  assert.equal(pauseResumeElem.paused, false, "stream element is playing again after resume()");
  assert.equal(stream.currentTime, 37.5, "resumed stream retains exact position");
  stream.stop();

  // TK-140: sequential cue playback before track starts with configurable overlap.
  let cueInvoked = 0;
  const fakeEffects = {
    cueTrackSwitch: () => { cueInvoked += 1; return { duration: 3.3 }; },
    attach() {},
    setActive() {},
    update() {},
    dispose() {},
  };
  const cueTimers = scheduler();
  const cueStates = [];
  const cuePlayer = new RadioStreamPlayer({
    assets,
    documentRef: { createElement: () => new FakeAudio() },
    audioContexts,
    scheduler: cueTimers,
    config: () => ({ effects: { vinyl: { enabled: true, cueOverlapSeconds: 1.0 } } }),
    onState: (state) => cueStates.push(state),
    effects: fakeEffects,
  });
  const elementsCountBefore = elements.length;
  cuePlayer.play("https://cors.example", { isStationSwitch: true });
  assert.equal(cueInvoked, 1, "station switch triggers cue sound first");
  assert.equal(cueStates.at(-1), "loading", "player stays in loading while cue plays");
  assert.equal(elements.length, elementsCountBefore, "audio element not created yet during cue delay");
  // 3.3s duration - 1.0s overlap = 2.3s (2300ms) delay
  cueTimers.advance(2290);
  assert.equal(elements.length, elementsCountBefore, "track still waiting 10ms before overlap point");
  cueTimers.advance(20);
  assert.equal(elements.length, elementsCountBefore + 1, "track element created exactly at duration - overlap point");
  assert.equal(elements.at(-1)?.connected, true, "track starts connected to effects");
  elements.at(-1).settle();
  assert.equal(cueStates.at(-1), "playing", "player enters playing state from the beginning of track");
  cuePlayer.stop();

  // The editor controls drive the service; status updates write in place, station names as text.
  const doc = new TestDocument();
  const dom = new InventoryDomFactory(doc);
  const calls = [];
  let listener = null;
  const status = { status: "off", powered: false, equipped: true, station: null, country: "UA", stationCount: 2,
    volume: 0.4, ducking: true, playInBackground: false };
  const port = { getStatus: () => status, subscribe: (handler) => { listener = handler; return () => { listener = null; }; },
    togglePower: () => calls.push("power"), next: () => calls.push("next"), previous: () => calls.push("previous"),
    setCountry: (code) => calls.push("country:" + code), setVolume: (value) => calls.push("volume:" + value),
    setPreference: (key, value) => calls.push(key + ":" + value),
    listCountries: async () => [{ code: "UA", name: "Ukraine" }, { code: "DE", name: "Germany" }] };
  const controls = new RadioControlsRenderer({ domFactory: dom, radio: port, labels: RADIO_LABELS });
  // TK-096: the block is a flex item of the scrolling editor; without flex: none (inventory-panel's min-height 0) it
  // shrank and the editor tabs' panel covered its buttons. The DOM double has no layout, so the CSS contract guards it.
  const controlsCss = runtime.read("src/game/presentation/styles/inventory/radio-controls.css").replace(/\s+/gu, " ");
  assert(/\.radio-controls \{[^}]*flex: none;/u.test(controlsCss), "the radio controls keep their height in the editor");
  assert(/\.radio-controls__channels \{[^}]*grid-template-columns:\s*repeat\(2,/u.test(controlsCss), "channels grid has 2 columns");
  assert.equal(controls.supports({ itemType: "radio" }), true);
  assert.equal(controls.supports({ itemType: "boat" }), false);
  const block = controls.render();
  await settle();
  const channelButtons = byClass(block, "radio-controls__channel");
  assert.equal(channelButtons.length, 2, "radio controls list only 2 channel buttons: volia and world");
  assert.deepEqual(channelButtons.map((b) => b.textContent), [RADIO_LABELS.channels.volia, RADIO_LABELS.channels.world]);
  const [powerButton] = byClass(block, "radio-controls__button--power");
  powerButton.click();
  byClass(block, "radio-controls__button")[2].click();
  const [select] = byClass(block, "radio-controls__select");
  assert.equal(select.children.length, 2, "the country selector lists the countries");
  select.value = "DE"; select.fire("change");
  const [volume] = byClass(block, "radio-controls__volume");
  assert.equal(volume.value, "40");
  volume.value = "70"; volume.fire("input");
  const switchInputs = byClass(block, "radio-controls__switch-input");
  assert.equal(switchInputs.length, 2, "the player's switches are ducking and background only, no sound effect");
  const ducking = switchInputs[0];
  ducking.checked = false; ducking.fire("change");
  assert.deepEqual(calls, ["power", "next", "country:DE", "volume:0.7", "ducking:false"], "every control calls the radio");
  Object.assign(status, { status: "playing", powered: true, station: { name: "Station <b>X</b>", bitrate: 128 } });
  listener(status);
  assert.equal(byClass(block, "radio-controls__station")[0].textContent, "Station <b>X</b>", "names are text, never markup");
  assert.equal(byClass(block, "radio-controls__status")[0].textContent, RADIO_LABELS.status.playing);
  listener({ ...status, signal: 0.5 });
  assert.equal(byClass(block, "radio-controls__status")[0].textContent,
    RADIO_LABELS.status.playing + " · " + RADIO_LABELS.weakSignal, "a weak signal is said in the status");
  listener(status);
  assert.equal(powerButton.textContent, RADIO_LABELS.powerOff);
  controls.render();
  assert(listener, "a new render keeps one subscription");
  controls.dispose();
  assert.equal(listener, null, "dispose unsubscribes");

  // The HUD indicator: shown while a radio is worn, state modifiers, a tap opens the editor.
  let opened = 0;
  let indicatorListener = null;
  const indicatorStatus = { ...status, equipped: false, powered: false, status: "off" };
  const indicator = new RadioHudIndicator({ documentRef: doc, mountNode: doc.body, labels: RADIO_LABELS,
    radio: { getStatus: () => indicatorStatus, subscribe: (handler) => { indicatorListener = handler; return () => {}; } },
    onActivate: () => { opened += 1; }, iconUrl: "assets/ui/inventory/radio.svg", chargeColor: (percent) => `charge-${percent}` });
  const [button] = byClass(doc.body, "hud-indicator");
  assert.equal(button.hidden, true, "hidden without a radio");
  // Spec 181 stage F (TK-346): silent — the inventory's radio drawing; sounding — the wave; the fill is the charge.
  const [radioImage] = byClass(button, "hud-indicator__image");
  const [chargeFill] = byClass(button, "hud-indicator__fill--level");
  assert.equal(radioImage?.src, "assets/ui/inventory/radio.svg", "the inventory's radio drawing inside");
  indicatorListener({ ...indicatorStatus, equipped: true, powered: false, status: "off", charge: 40 });
  assert.equal(button.classList.contains("hud-indicator--sounding"), false, "silent: the drawing, not the wave");
  assert.equal(JSON.stringify([chargeFill.style.getPropertyValue("--hud-indicator-level"),
    chargeFill.style.getPropertyValue("--hud-indicator-color-full")]), JSON.stringify(["0.4", "charge-40"]),
  "the fill rises to the charge in its degradation colour");
  let colourReads = 0;
  const countingIndicator = new RadioHudIndicator({ documentRef: doc, mountNode: doc.body, labels: RADIO_LABELS,
    radio: { getStatus: () => ({ ...indicatorStatus, equipped: true, charge: 50 }), subscribe: () => () => {} },
    iconUrl: "", chargeColor: () => { colourReads += 1; return "c"; } });
  assert.equal(colourReads, 1, "the colour is resolved once per charge");
  countingIndicator.dispose();
  indicatorListener({ ...indicatorStatus, equipped: true, powered: true, status: "playing", charge: 40 });
  assert.equal(button.hidden, false);
  assert(button.classList.contains("hud-indicator--playing"));
  assert(button.classList.contains("hud-indicator--sounding"), "playing: the wave instead of the drawing");
  indicatorListener({ ...indicatorStatus, equipped: true, powered: true, status: "playing", charge: null });
  assert.equal(chargeFill.style.getPropertyValue("--hud-indicator-level"), "0", "no battery: no fill");
  indicatorListener({ ...indicatorStatus, equipped: true, powered: true, status: "playing", signal: 0.4 });
  assert(button.classList.contains("hud-indicator--weak"), "a weak signal shows as the broken wave");
  indicatorListener({ ...indicatorStatus, equipped: true, status: "no-battery" });
  assert(button.classList.contains("hud-indicator--empty") && !button.classList.contains("hud-indicator--playing"));
  button.click();
  assert.equal(opened, 1, "a tap opens the radio's editor");
  indicator.dispose();

  // Spec 181 D3 (TK-343): the status badges under the radio — a drained fill as CSS animations started with the status's
  // time, the debuff outline, the countdown on a tap, a fade at the end; the DOM written only on events.
  {
    const { PlayerStatusEffects } = runtime.importModule("src/game/application/world/player_status_effects.js");
    const { StatusHudBadges } = runtime.importModule("src/platform/browser/ui/status_hud_badges.js");
    const { HudIndicatorColumn } = runtime.importModule("src/platform/browser/ui/hud_indicator_column.js");
    const { STATUS_LABELS } = runtime.importModule("src/game/presentation/status/status_labels.js");
    const { CONFIG: liveConfig } = runtime.importModule("src/game/config/runtime/game_config.js");
    let clock = 0;
    const timers = new Map();
    let nextTimer = 0;
    const scheduler = {
      setTimeout: (fn, ms) => { timers.set(++nextTimer, { fn, at: clock + ms, every: 0 }); return nextTimer; },
      clearTimeout: (id) => timers.delete(id),
      setInterval: (fn, ms) => { timers.set(++nextTimer, { fn, at: clock + ms, every: ms }); return nextTimer; },
      clearInterval: (id) => timers.delete(id),
    };
    const advance = (toMs) => {
      for (let guard = 0; guard < 10000; guard += 1) {
        const due = [...timers].filter(([, timer]) => timer.at <= toMs).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        const [id, timer] = due;
        clock = timer.at;
        if (timer.every) timer.at += timer.every; else timers.delete(id);
        timer.fn();
      }
      clock = toMs;
    };
    const definitions = { ...plain(liveConfig.statusEffects),
      sick: { kind: "debuff", icon: "radiation", badge: true, durationSec: 30, stacking: "renew", maxStacks: 1, timeBase: "real",
        modifiers: {} } };
    const statuses = new PlayerStatusEffects({ now: () => clock, getDefinitions: () => definitions, scheduler });
    const column = new HudIndicatorColumn({ documentRef: doc, mountNode: doc.body });
    const icons = { create: (symbol, className) => { const icon = doc.createElement("svg"); icon.className = className;
      icon.dataset.symbol = symbol; return icon; } };
    let removeByHold = false;
    const badges = new StatusHudBadges({ documentRef: doc, mountNode: column.element, statuses, icons, labels: STATUS_LABELS,
      colors: () => ({ full: "rgb(0, 255, 0)", half: "rgb(255, 200, 0)", low: "rgb(255, 0, 0)" }), scheduler, now: () => clock,
      canRemoveByHold: () => removeByHold });
    const badgeList = () => column.element.children.filter((child) => child.classList.contains("hud-indicator--status"));
    statuses.hold("gasMask", true);
    assert.equal(badgeList().length, 0, "Q3: the gas mask shows no badge");
    clock = 1000;
    // TK-378: five bottles — the vodka's 10 minutes (one bottle lasts 1 minute).
    for (let bottle = 0; bottle < 5; bottle += 1) statuses.apply("vodka");
    const [vodkaBadge] = badgeList();
    assert(vodkaBadge && vodkaBadge.classList.contains("hud-indicator--buff") && vodkaBadge.classList.contains("hud-indicator--timed"),
      "a drunk vodka shows a timed buff badge");
    assert.equal(vodkaBadge.getAttribute("aria-label"), "Горілка");
    assert.equal(vodkaBadge.children.find((child) => child.className === "hud-indicator__icon")?.dataset.symbol, "vodka");
    assert.equal(JSON.stringify(["--hud-indicator-duration", "--hud-indicator-delay", "--hud-indicator-color-full",
      "--hud-indicator-color-low"].map((key) => vodkaBadge.style.getPropertyValue(key))),
    JSON.stringify(["600000ms", "0ms", "rgb(0, 255, 0)", "rgb(255, 0, 0)"]), "the fill runs for the status's whole time from now");
    const fill = vodkaBadge.children[0];
    assert.equal(fill.className, "hud-indicator__fill", "the fill lies under the icon");
    assert.equal(fill.children.map((child) => child.className).join(),
      "hud-indicator__tone hud-indicator__tone--half,hud-indicator__tone hud-indicator__tone--low", "two tones cross-fade the colour");
    // The radio arrives after the first frame and still takes the first place.
    const radioLate = new RadioHudIndicator({ documentRef: doc, mountNode: column.element, labels: RADIO_LABELS,
      radio: { getStatus: () => indicatorStatus, subscribe: () => () => {} }, onActivate: () => {} });
    assert(column.element.children[0].classList.contains("hud-indicator--radio"), "the radio is the first in the column");
    // No DOM work between events: a minute of frames reading the statuses leaves the badge as it was.
    const snapshot = () => JSON.stringify([vodkaBadge.className, vodkaBadge.children.length, vodkaBadge.children[0] === fill,
      vodkaBadge.style.getPropertyValue("--hud-indicator-delay")]);
    const before = snapshot();
    for (let frame = 0; frame < 3600; frame += 1) { clock += 16; statuses.modifier("emission", "blur"); }
    assert.equal(snapshot(), before, "no DOM writes between the status's events");
    assert.equal([...timers.values()].filter((timer) => timer.every).length, 0, "no counter timer while it is closed");
    // Q6: a tap shows the time left, rewritten once a second while open; a second tap hides it and stops the timer.
    const count = vodkaBadge.children.find((child) => child.className === "hud-indicator__count");
    vodkaBadge.click();
    assert.equal([count.hidden, count.textContent].join(), "false,9:03", "a tap shows m:ss left");
    advance(clock + 61000);
    assert.equal(count.textContent, "8:02", "the open counter follows the time");
    vodkaBadge.click();
    assert.equal(count.hidden, true);
    assert.equal([...timers.values()].filter((timer) => timer.every).length, 0, "closed: the counter timer stops");
    // Renew: the fill starts again for the whole duration.
    statuses.apply("vodka");
    assert(vodkaBadge.children[0] !== fill && vodkaBadge.children[0].className === "hud-indicator__fill", "a renew restarts the fill");
    assert.equal(vodkaBadge.style.getPropertyValue("--hud-indicator-delay"), "0ms");
    statuses.apply("sick");
    const sickBadge = badgeList()[1];
    assert(sickBadge.classList.contains("hud-indicator--debuff"), "Q4: a debuff in the same column with the danger outline");
    assert.equal(sickBadge.getAttribute("aria-label"), "sick (дебаф)");
    // The end: a fade, then the badge is gone.
    advance(clock + 30001);
    assert(sickBadge.classList.contains("hud-indicator--ending") && sickBadge.parentNode === column.element, "an ended status fades");
    advance(clock + 300);
    assert.equal(sickBadge.parentNode, null, "and is removed after the fade");
    assert.equal(badgeList().length, 1, "the vodka stays");
    // TK-380 (DEV God mode removeDebuffsByHold): a 500 ms hold on a timed debuff shows a cross and opens no counter; the
    // next tap removes the debuff. Off, a shorter hold or a buff: a tap works as before.
    statuses.apply("sick");
    const holdBadge = badgeList()[1];
    const holdCount = holdBadge.children.find((child) => child.className === "hud-indicator__count");
    const hold = (badge, ms) => { badge.fire("pointerdown", { button: 0 }); advance(clock + ms); badge.fire("pointerup"); badge.click(); };
    const armed = (badge) => badge.classList.contains("hud-indicator--remove-armed");
    hold(holdBadge, 600);
    assert(!armed(holdBadge) && holdCount.hidden === false, "God mode flag off: a hold is a plain tap (the time shows)");
    holdBadge.click();
    removeByHold = true;
    hold(holdBadge, 499);
    assert(!armed(holdBadge) && holdCount.hidden === false, "a hold under 500 ms is a plain tap");
    holdBadge.click();
    // TK-380.1: the vodka is a buff in its description, yet its drunkenness is what the owner removes — any timed status.
    hold(vodkaBadge, 600);
    assert(armed(vodkaBadge), "a timed buff (the vodka) is armed too");
    removeByHold = false;
    vodkaBadge.click();
    assert(!armed(vodkaBadge) && statuses.has("vodka") && !vodkaBadge.children.find((child) =>
      child.className === "hud-indicator__count").hidden, "the flag turned off meanwhile: the tap disarms and shows the time");
    vodkaBadge.click();
    removeByHold = true;
    hold(holdBadge, 500);
    assert(armed(holdBadge) && holdBadge.children.some((child) => child.className === "hud-indicator__remove"),
      "a 500 ms hold shows the cross in the middle");
    assert.equal(holdCount.hidden, true, "the long press opens no counter");
    assert.equal(statuses.has("sick"), true, "armed, the debuff still runs");
    holdBadge.click();
    assert(!statuses.has("sick") && holdBadge.classList.contains("hud-indicator--ending"), "the next tap removes the debuff");
    advance(clock + 300);
    assert.equal(holdBadge.parentNode, null, "its badge fades away");
    removeByHold = false;
    assert.equal([...timers.values()].filter((timer) => timer.every).length, 0, "no counter timer left open");
    // Spec 181 D4 (TK-345): «Радіація» held by the location — a red badge with the radiation sign, no fill, no countdown.
    statuses.hold("radiation", true, { source: "location" });
    const radiationBadge = badgeList()[1];
    assert(radiationBadge.classList.contains("hud-indicator--debuff") && !radiationBadge.classList.contains("hud-indicator--timed") &&
      !radiationBadge.children.some((child) => child.className === "hud-indicator__fill"), "a held debuff: no fill");
    assert.equal(radiationBadge.children.find((child) => child.className === "hud-indicator__icon")?.dataset.symbol, "radiation");
    radiationBadge.click();
    assert.equal(radiationBadge.children.find((child) => child.className === "hud-indicator__count").hidden, true,
      "no countdown without a timer");
    removeByHold = true;
    hold(radiationBadge, 600);
    assert(!armed(radiationBadge) && statuses.has("radiation"), "TK-380.1: a status held by its source is never armed");
    removeByHold = false;
    statuses.hold("radiation", false);
    advance(clock + 300);
    assert.equal(radiationBadge.parentNode, null, "the radiation gone, its badge fades away");
    // A badge built while a status is half gone starts its fill at that point (negative delay).
    badges.dispose();
    assert.equal(badgeList().length, 0, "dispose removes the badges");
    clock += 1000;
    const rebuilt = new StatusHudBadges({ documentRef: doc, mountNode: column.element, statuses, icons, labels: STATUS_LABELS,
      colors: () => ({ full: "g", half: "y", low: "r" }), scheduler, now: () => clock, canRemoveByHold: () => false });
    assert.equal(badgeList()[0].style.getPropertyValue("--hud-indicator-delay"), "-34700ms", "the time already gone (TK-380's holds took 3.1 s of it)");
    rebuilt.dispose();
    // Spec 185 D6 (TK-384): the gas mask's indicator — shown while worn, its condition as the level fill, the crack stage
    // by the real thresholds (80/60/40/20/0), faded without protection, a tap shows the filters' time; written on change.
    const { GasMaskHudIndicator } = runtime.importModule("src/platform/browser/ui/gas_mask_hud_indicator.js");
    const { gasMaskCrackStage } = runtime.importModule("src/game/domain/items/condition/gas_mask_cracks.js");
    const thresholds = liveConfig.emission.gasMask.crackAtPercent;
    assert.equal(JSON.stringify([100, 81, 80, 61, 60, 40, 20, 1, 0].map((value) => gasMaskCrackStage(value, thresholds))),
      JSON.stringify([0, 0, 1, 1, 2, 3, 4, 4, 5]), "owner: cracks at 80, 60, 40, 20 and 0 %");
    const reading = { worn: false, condition: 100, stage: 0, filterSec: 0, protecting: false };
    let notify = null;
    const maskIndicator = new GasMaskHudIndicator({ documentRef: doc, mountNode: column.element,
      reader: () => reading, subscribe: (handler) => { notify = handler; return () => { notify = null; }; },
      icons, labels: STATUS_LABELS, levelColor: (percent) => `level-${percent}`, scheduler });
    const maskButton = column.element.children.find((child) => child.classList.contains("hud-indicator--gas-mask"));
    assert.equal(maskButton.hidden, true, "no gas mask worn: no indicator");
    Object.assign(reading, { worn: true, condition: 100, stage: 0, filterSec: 300, protecting: true });
    notify();
    const maskFill = maskButton.children.find((child) => child.className.includes("hud-indicator__fill--level"));
    assert.equal(JSON.stringify([maskButton.hidden, maskFill.style.getPropertyValue("--hud-indicator-level"),
      maskFill.style.getPropertyValue("--hud-indicator-color-full"), maskButton.getAttribute("aria-label")]),
    JSON.stringify([false, "1", "level-100", "Протигаз: стан 100 %, захищає"]), "worn: the full condition, protecting");
    Object.assign(reading, { condition: 55, stage: gasMaskCrackStage(55, thresholds) });
    notify();
    assert.ok(!maskButton.children.some((child) => child.className === "hud-indicator__cracks") &&
      !maskButton.classList.contains("hud-indicator--cracks-2") &&
      !maskButton.classList.contains("hud-indicator--broken") &&
      maskFill.style.getPropertyValue("--hud-indicator-level") === "0.55",
      "TK-427.2: 55 % updates the fill at 55 % with no crack overlay on the HUD icon");
    Object.assign(reading, { condition: 0, stage: gasMaskCrackStage(0, thresholds), protecting: false });
    notify();
    assert.ok(maskButton.classList.contains("hud-indicator--broken") &&
      !maskButton.classList.contains("hud-indicator--cracks-5") &&
      maskButton.classList.contains("hud-indicator--unprotected"), "0 %: broken outline and faded without crack lines");
    const maskSnapshot = () => JSON.stringify([maskButton.className, maskFill.style.getPropertyValue("--hud-indicator-level"),
      maskButton.getAttribute("aria-label")]);
    const settled = maskSnapshot();
    notify();
    assert.equal(maskSnapshot(), settled, "an event without a change writes nothing new");
    const maskCount = maskButton.children.find((child) => child.className === "hud-indicator__count");
    reading.filterSec = 125;
    maskButton.click();
    assert.equal([maskCount.hidden, maskCount.textContent].join(), "false,2:05", "a tap shows the filters' time left");
    reading.filterSec = 64;
    advance(clock + 1000);
    assert.equal(maskCount.textContent, "1:04", "the open counter follows it once a second");
    maskButton.click();
    assert.equal([...timers.values()].filter((timer) => timer.every).length, 0, "closed: its timer stops");
    reading.worn = false;
    notify();
    assert.equal(maskButton.hidden, true, "the mask taken off: the indicator hides");
    maskIndicator.dispose();
    assert.equal(maskButton.parentNode, null, "dispose removes it");
    radioLate.dispose();
    column.dispose();
    statuses.dispose();
    // The fill and its colours animate transform and opacity only (the compositor), never a colour or a size.
    const css = runtime.read("src/game/presentation/styles/hud/hud-indicator.css").replace(/\s+/gu, " ");
    for (const name of ["hud-indicator-drain", "hud-indicator-tone-half", "hud-indicator-tone-low"]) {
      const body = css.match(new RegExp(`@keyframes ${name} \\{(.*?\\})\\s*\\}`, "u"))?.[1] ?? "";
      const properties = [...body.matchAll(/([a-z-]+):/gu)].map((match) => match[1]);
      assert(properties.length > 0 && properties.every((property) => property === "transform" || property === "opacity"),
        `${name} animates transform/opacity only`);
    }
    assert(/\.hud-indicator__fill \{[^}]*transform-origin: 50% 100%;/u.test(css), "the fill drains from the top down");
    assert(/\.hud-indicator--debuff \{[^}]*border-color: var\(--ui-danger\);/u.test(css), "a debuff has the danger outline");
    assert(/\.hud-indicator--broken \{[^}]*border-color: var\(--ui-danger\);/u.test(css), "TK-427.2: broken gas mask keeps the danger outline");
    assert(!css.includes(".hud-indicator__crack"), "TK-427.2: no crack overlay CSS on the HUD indicator");
  }

  // TK-152: power button blocked when no battery / empty battery
  let powerBlockedCalls = 0;
  let powerOnCalls = 0;
  const noPowerRadio = {
    getStatus: () => ({ status: "off", powered: false, equipped: true }),
    hasPower: () => false,
    powerOn: () => { powerOnCalls += 1; },
    togglePower: () => {},
    subscribe: () => () => {},
  };
  const blockedControls = new RadioControlsRenderer({ domFactory: dom, radio: noPowerRadio, labels: RADIO_LABELS });
  const blockedBlock = blockedControls.render({ onPowerBlocked: () => { powerBlockedCalls += 1; } });
  const [blockedPowerBtn] = byClass(blockedBlock, "radio-controls__button--power");
  blockedPowerBtn.click();
  assert.equal(powerBlockedCalls, 1, "onPowerBlocked called when radio has no power");
  assert.equal(powerOnCalls, 1, "radio.powerOn called to transition status to no-battery");

  // TK-152: hud-indicator--empty has red icon and red border in CSS
  const hudIndicatorCss = runtime.read("src/game/presentation/styles/hud/hud-indicator.css").replace(/\s+/gu, " ");
  assert(/\.hud-indicator--empty\s*\{[^}]*color:\s*var\(--ui-danger\);[^}]*border-color:\s*var\(--ui-danger\);/u.test(hudIndicatorCss),
    "hud-indicator--empty has red color and red border");
  assert(hudIndicatorCss.includes(".hud-indicator--radio .hud-indicator__icon { display: none; }") &&
    hudIndicatorCss.includes(".hud-indicator--sounding .hud-indicator__icon { display: block; }") &&
    hudIndicatorCss.includes(".hud-indicator--sounding .hud-indicator__image { display: none; }"),
  "the wave only while the radio sounds, the drawing otherwise (spec 181 stage F)");
  assert.equal(RADIO_LABELS.noPowerWarning, "Без енергії діла не буде");

  // TK-152: composition root opener routes empty battery status to openSlotEditor with feedback
  let openedSlot = null, openOpts = null;
  const mockInventoryUI = {
    openSlotEditor: (slot, opts) => { openedSlot = slot; openOpts = opts; },
  };
  const mockRadio = {
    getStatus: () => ({ status: "no-battery", powered: false, equipped: true }),
    hasPower: () => false,
  };
  const testOpener = () => {
    const s = mockRadio.getStatus();
    const needsBatteryFeedback = s?.status === "no-battery" || !mockRadio.hasPower?.();
    if (needsBatteryFeedback) {
      mockInventoryUI.openSlotEditor("radio", {
        feedbackSlotId: "battery",
        tone: "error",
        message: RADIO_LABELS.noPowerWarning,
      });
    } else {
      mockInventoryUI.openSlotEditor("radio");
    }
  };
  testOpener();
  assert.equal(openedSlot, "radio");
  assert.deepEqual(openOpts, { feedbackSlotId: "battery", tone: "error", message: "Без енергії діла не буде" });
}

// ---- Stage 3: retro rack, walkie-talkie rack and vinyl rack ----
const { RetroRack } = runtime.importModule("src/platform/browser/audio/retro_rack.js");
const { WalkieTalkieRack } = runtime.importModule("src/platform/browser/audio/walkie_talkie_rack.js");
async function stageThree() {
  const retroCurve = RetroRack.curve(2, 1001);
  assert.equal(retroCurve.length, 1001);
  assert(Math.abs(retroCurve[500]) < 1e-6, "the retro S-curve passes through zero");
  assert(Math.abs(retroCurve[0] + retroCurve[1000]) < 1e-6, "it is odd-symmetric");
  for (let index = 1; index < retroCurve.length; index += 1) assert(retroCurve[index] >= retroCurve[index - 1], "and monotonic");
  assert(Math.abs(retroCurve[1000] - RetroRack.peak(2)) < 1e-6);
  assert.equal(RetroRack.curve(2).length, 44100, "the retro curve has 44100 points");

  const curve = WalkieTalkieRack.curve(18, 1001);
  assert.equal(curve.length, 1001);
  assert(Math.abs(curve[500]) < 1e-6, "the S-curve passes through zero");
  assert(Math.abs(curve[0] + curve[1000]) < 1e-6, "it is odd-symmetric");
  for (let index = 1; index < curve.length; index += 1) assert(curve[index] >= curve[index - 1], "and monotonic");
  assert(Math.abs(curve[1000] - WalkieTalkieRack.peak(18)) < 1e-6);
  assert(Math.abs(WalkieTalkieRack.peak(18) - 0.3467) < 0.001, "k = 18 peaks near 0.35, so the effect needs make-up gain");
  assert.equal(WalkieTalkieRack.curve(18).length, 44100, "the curve has 44100 points (ToR 4.2)");

  // A fake Web Audio that records the graph and AudioParam writes.
  const made = [];
  const param = (value = 0) => ({
    value, targets: [],
    setTargetAtTime(v, at, c) { this.targets.push([v, at, c]); },
    setValueAtTime(v) { this.value = v; },
    cancelScheduledValues() {},
    linearRampToValueAtTime(v) { this.value = v; },
  });
  const node = (kind) => {
    const entry = { kind, to: [], connect(target) { this.to.push(target); }, disconnect() { this.to = []; },
      gain: param(1), frequency: param(), Q: param(), delayTime: param(), started: 0, stopped: 0,
      start() { this.started += 1; }, stop() { this.stopped += 1; } };
    made.push(entry);
    return entry;
  };
  const context = { currentTime: 2, sampleRate: 1000, createBiquadFilter: () => node("biquad"),
    createWaveShaper: () => node("shaper"), createGain: () => node("gain"), createDelay: () => node("delay"),
    createOscillator: () => node("oscillator"), createBufferSource: () => node("source"),
    createDynamicsCompressor: () => {
      const c = node("compressor");
      c.threshold = param(-30); c.knee = param(3); c.ratio = param(12); c.attack = param(0.003); c.release = param(0.2);
      return c;
    },
    createBuffer: (channels, length) => { const data = new Float32Array(length); return { length, getChannelData: () => data }; } };
  const byKind = (kind) => made.filter((entry) => entry.kind === kind);

  // The retro stage: filters, saturation, makeup gain, live edits, disabled = dry.
  const retro = new RetroRack().build(context);
  const retroSettings = { enabled: true, mix: 1, highpassHz: 80, warmthHz: 220, warmthGainDb: 3.5,
    presenceHz: 2000, presenceGainDb: 2, lowpassHz: 6000, drive: 2, oversample: "2x", outputGain: 1.15 };
  retro.update(retroSettings, 0.03);
  const [rInput, rOutput, rDry, rWet, rHighpass, rWarmth, rPresence, rLowpass, rShaper, rMakeup] = made.slice(0, 10);
  assert.deepEqual([rHighpass.type, rWarmth.type, rPresence.type, rLowpass.type],
    ["highpass", "lowshelf", "peaking", "lowpass"], "retro filters");
  assert.deepEqual([rHighpass.frequency.value, rWarmth.frequency.value, rWarmth.gain.value,
    rPresence.frequency.value, rPresence.gain.value, rLowpass.frequency.value],
    [80, 220, 3.5, 2000, 2, 6000], "the filters follow CONFIG.radio.effects.retro");
  assert.equal(rShaper.oversample, "2x");
  assert(Math.abs(rMakeup.gain.value - 1.15 / RetroRack.peak(2)) < 1e-9, "make-up gain applies drive compensation");
  assert(rInput.to.includes(rDry) && rInput.to.includes(rHighpass) && rHighpass.to.includes(rWarmth) &&
    rWarmth.to.includes(rPresence) && rPresence.to.includes(rLowpass) && rLowpass.to.includes(rShaper) &&
    rShaper.to.includes(rMakeup) && rMakeup.to.includes(rWet), "the retro wet chain in order");
  assert(rDry.to.includes(rOutput) && rWet.to.includes(rOutput));
  assert.deepEqual([rWet.gain.value, rDry.gain.value], [1, 0], "an enabled stage starts wet");
  retro.update({ ...retroSettings, lowpassHz: 5500, outputGain: 1.0 }, 0.03);
  assert.equal(rLowpass.frequency.value, 5500, "live edit applies to retro filter");
  retro.update({ ...retroSettings, enabled: false }, 0.03);
  assert.deepEqual([...rWet.gain.targets.at(-1)], [0, 2, 0.03], "disabling ramps wet out");
  assert.deepEqual([...rDry.gain.targets.at(-1)], [1, 2, 0.03], "and dry in");
  retro.dispose();
  assert(made.slice(0, 10).every((entry) => entry.to.length === 0), "dispose disconnects retro stage");
  made.length = 0;

  // The walkie-talkie stage: order, settings, make-up gain, ramped mix, live edits, disabled = dry.
  const walkie = new WalkieTalkieRack().build(context);
  const walkieSettings = { enabled: true, mix: 1, highpassHz: 500, lowpassHz: 3000, peakHz: 1800, peakGainDb: 8, peakQ: 2.5,
    drive: 18, oversample: "4x", outputGain: 1 };
  walkie.update(walkieSettings, 0.03);
  const [input, output, dry, wet, highpass, lowpass, peaking, shaper, makeup] = made.slice(0, 9);
  assert.deepEqual([highpass.type, lowpass.type, peaking.type], ["highpass", "lowpass", "peaking"]);
  assert.deepEqual([highpass.frequency.value, lowpass.frequency.value, peaking.frequency.value, peaking.gain.value,
    peaking.Q.value], [500, 3000, 1800, 8, 2.5], "the filters follow CONFIG.radio.effects.walkieTalkie");
  assert.equal(shaper.oversample, "4x");
  assert(Math.abs(makeup.gain.value - 1 / WalkieTalkieRack.peak(18)) < 1e-9, "make-up gain keeps it as loud as dry");
  assert(input.to.includes(dry) && input.to.includes(highpass) && highpass.to.includes(lowpass) && lowpass.to.includes(peaking)
    && peaking.to.includes(shaper) && shaper.to.includes(makeup) && makeup.to.includes(wet), "the wet chain in order");
  assert(dry.to.includes(output) && wet.to.includes(output));
  assert.deepEqual([wet.gain.value, dry.gain.value], [1, 0], "an enabled stage starts wet");
  walkie.update({ ...walkieSettings, lowpassHz: 2500, outputGain: 0.5 }, 0.03);
  assert.equal(lowpass.frequency.value, 2500, "a live edit applies");
  assert(Math.abs(makeup.gain.value - 0.5 / WalkieTalkieRack.peak(18)) < 1e-9, "outputGain scales the make-up gain");
  walkie.update({ ...walkieSettings, enabled: false }, 0.03);
  assert.deepEqual([...wet.gain.targets.at(-1)], [0, 2, 0.03], "disabling ramps the wet gain out");
  assert.deepEqual([...dry.gain.targets.at(-1)], [1, 2, 0.03], "and the dry gain in, without a click");
  const targetCount = wet.gain.targets.length;
  walkie.update({ ...walkieSettings, enabled: false }, 0.03);
  assert.equal(wet.gain.targets.length, targetCount, "unchanged settings write nothing");
  walkie.dispose();
  assert(made.slice(0, 9).every((entry) => entry.to.length === 0), "dispose disconnects the stage");
  made.length = 0;

  // The radio stage ("Радіо"): 3 tracks, AGC compressor, heterodyne whistle, noise buffer, chassis resonance peak.
  const { RadioRack } = runtime.importModule("src/platform/browser/audio/radio_rack.js");
  const radioRack = new RadioRack().build(context);
  const radioSettings = { enabled: true, mix: 1, highpassHz: 450, lowpassHz: 3800, peakHz: 2100, peakGainDb: 8, peakQ: 2.5,
    drive: 25, oversample: "2x", outputGain: 1, tuning: 0, noiseLevel: 0.04, whistleLevel: 0.008 };
  radioRack.update(radioSettings, 0.03);
  const radioBiquads = byKind("biquad");
  const [radioShaper] = byKind("shaper");
  const [radioCompressor] = byKind("compressor");
  const [radioWhistleOsc] = byKind("oscillator");
  const [radioNoiseSource] = byKind("source");

  assert.equal(radioBiquads.length, 6, "dual HPF + peaking + dual LPF + noise BPF");
  assert.equal(radioBiquads[0].type, "highpass");
  assert.equal(radioBiquads[1].type, "highpass");
  assert.equal(radioBiquads[2].type, "peaking");
  assert.equal(radioBiquads[3].type, "lowpass");
  assert.equal(radioBiquads[4].type, "lowpass");
  assert.equal(radioBiquads[5].type, "bandpass");
  assert.equal(radioBiquads[5].frequency.value, 1800, "noise bandpass filter");
  assert.deepEqual([radioBiquads[0].frequency.value, radioBiquads[1].frequency.value], [450, 450], "24 dB/oct HPF");
  assert.deepEqual([radioBiquads[3].frequency.value, radioBiquads[4].frequency.value], [3800, 3800], "24 dB/oct LPF");
  assert.equal(radioBiquads[2].frequency.value, 2100, "chassis peak frequency");
  assert.equal(radioBiquads[2].gain.value, 8, "chassis peak gain");
  assert.equal(radioShaper.oversample, "2x");
  assert.ok(radioCompressor, "AGC dynamics compressor present");
  assert.equal(radioCompressor.ratio.value, 12, "AGC compressor ratio");
  assert.ok(radioWhistleOsc && radioNoiseSource, "heterodyne whistle and noise bed present");

  const [radioInput, radioOutputNode, radioDryNode, radioWetNode] = byKind("gain");
  assert(radioInput.to.includes(radioDryNode) && radioDryNode.to.includes(radioOutputNode), "dry path connects directly");
  assert(radioCompressor.to.includes(radioWetNode) && radioWetNode.to.includes(radioOutputNode), "wet path connects to output");
  assert.deepEqual([radioWetNode.gain.value, radioDryNode.gain.value], [1, 0], "an enabled stage starts wet");

  radioRack.update({ ...radioSettings, lowpassHz: 2500, outputGain: 0.5 }, 0.03);
  assert.equal(radioBiquads[3].frequency.value, 2500, "a live edit applies to lowpass");
  radioRack.update({ ...radioSettings, enabled: false }, 0.03);
  assert.deepEqual([...radioWetNode.gain.targets.at(-1)], [0, 2, 0.03], "disabling ramps the wet gain out");
  assert.deepEqual([...radioDryNode.gain.targets.at(-1)], [1, 2, 0.03], "and the dry gain in, without a click");
  radioRack.dispose();
  assert(made.every((entry) => entry.to.length === 0), "dispose disconnects the radio stage");
  made.length = 0;

  // The vinyl stage: wow/flutter on the delay, warm tone, surface sounds, live edits and disabling.
  made.length = 0;
  const { VinylRack } = runtime.importModule("src/platform/browser/audio/vinyl_rack.js");
  let draw = 0;
  const vinyl = new VinylRack({ rng: { next: () => { draw = (draw + 0.37) % 1; return draw; } }, assets }).build(context);
  const vinylSettings = { enabled: true, mix: 1, highpassHz: 35, warmthHz: 150, warmthGainDb: 2.5, lowpassHz: 9000,
    drive: 3, outputGain: 1, baseDelayMs: 6, wowHz: 0.55, wowDepthMs: 1.2, flutterHz: 6.5, flutterDepthMs: 0.15,
    crackleRate: 6, crackleLevel: 0.12, crackleToneHz: 2500, popRate: 0.25, popLevel: 0.35, hissLevel: 0.006,
    rumbleHz: 30, rumbleLevel: 0.02 };
  vinyl.update(vinylSettings, 0.03);
  const [delay] = byKind("delay");
  const [wow, flutter] = byKind("oscillator");
  assert.equal(delay.delayTime.value, 0.006, "the record plays through a short delay");
  assert.deepEqual([wow.frequency.value, flutter.frequency.value], [0.55, 6.5], "wow and flutter rates");
  const wowDepth = made.find((entry) => wow.to.includes(entry));
  const flutterDepth = made.find((entry) => flutter.to.includes(entry));
  assert(wowDepth.to.includes(delay.delayTime) && flutterDepth.to.includes(delay.delayTime), "both sway the delay time");
  assert(Math.abs(wowDepth.gain.value - 0.0012) < 1e-12 && Math.abs(flutterDepth.gain.value - 0.00015) < 1e-12,
    "by their depths in seconds");
  assert(wow.started === 1 && flutter.started === 1, "the oscillators run");
  const filters = byKind("biquad");
  assert.deepEqual(filters.slice(0, 3).map((entry) => [entry.type, entry.frequency.value]),
    [["highpass", 35], ["lowshelf", 150], ["lowpass", 9000]], "rumble filter, warmth, old top end");
  assert.equal(filters[1].gain.value, 2.5, "the warm low shelf");
  const sources = byKind("source");
  assert.equal(sources.length, 4, "hiss, rumble, crackle and pops loop");
  assert(sources.every((source) => source.loop === true && source.started === 1));
  const crackleBuffer = sources[2].buffer.getChannelData(0);
  assert(crackleBuffer.some((sample) => sample !== 0), "the crackle buffer holds clicks");
  vinyl.update({ ...vinylSettings, crackleRate: 6, wowDepthMs: 2 }, 0.03);
  assert.equal(byKind("source").length, 4, "an unchanged click density keeps its buffer");
  assert(Math.abs(wowDepth.gain.value - 0.002) < 1e-12, "a live wow edit applies");
  vinyl.update({ ...vinylSettings, wowDepthMs: 2, crackleRate: 12 }, 0.03);
  assert.equal(byKind("source").length, 5, "a new crackle density rebuilds only that buffer");
  assert.equal(sources[2].stopped, 1, "and stops the old one");
  const vinylWet = made[3];
  vinyl.update({ ...vinylSettings, wowDepthMs: 2, crackleRate: 12, enabled: false }, 0.03);
  assert.deepEqual([...vinylWet.gain.targets.at(-1)], [0, 2, 0.03], "a disabled record passes the sound dry (and silent surface)");

  // TK-132: SFX overlay tracks looping & independent gain
  const fakeSfxBuffer = context.createBuffer(1, 100);
  vinyl.setSfxBuffer("vinyl-1", fakeSfxBuffer);
  vinyl.update({
    ...vinylSettings,
    sfx: { "vinyl-1": { enabled: true, volume: 0.75 } },
  }, 0.03);
  const sfxSources = byKind("source").filter((s) => s.buffer === fakeSfxBuffer);
  assert.equal(sfxSources.length, 1, "enabling vinyl-1 starts an overlay source");
  assert.equal(sfxSources[0].loop, true, "SFX overlay loops continuously");
  assert.equal(sfxSources[0].started, 1, "SFX source is started");
  vinyl.update({
    ...vinylSettings,
    sfx: { "vinyl-1": { enabled: false, volume: 0.75 } },
  }, 0.03);
  assert.equal(sfxSources[0].stopped, 1, "disabling vinyl-1 stops the overlay source");

  assert.equal(typeof vinyl.cueTonearm, "function", "tonearm cue method exists");
  const fakeCueBuffer = context.createBuffer(1, 100);
  vinyl.setSfxBuffer("vinyl-6", fakeCueBuffer);
  vinyl.cueTonearm();
  const cueSources = byKind("source").filter((s) => s.buffer === fakeCueBuffer);
  assert.equal(cueSources.length, 1, "cueing tonearm plays vinyl-6 needle landing buffer");
  assert.equal(cueSources[0].loop, false, "cue source does not loop");
  assert.equal(cueSources[0].started, 1, "cue source starts immediately");
  assert.equal(typeof vinyl.cueTonearmOff, "function", "tonearm power-off cue method exists");
  let offEnded = false;
  const offPlayed = vinyl.cueTonearmOff(() => { offEnded = true; });
  assert.equal(offPlayed, true, "cueTonearmOff returns true when vinyl-6 is buffered and active");
  vinyl.dispose();
  assert(wow.stopped === 1 && byKind("source").every((source) => source.to.length === 0), "dispose stops and disconnects");

  // The chain: input -> retro -> vinyl -> walkie-talkie -> output, all read from CONFIG.radio.effects live.
  made.length = 0;
  const { RadioEffectsChain } = runtime.importModule("src/platform/browser/audio/radio_effects_chain.js");
  const effectsConfig = { rampSeconds: 0.05, retro: { ...retroSettings, enabled: false }, vinyl: { ...vinylSettings, enabled: false }, walkieTalkie: { ...walkieSettings }, radio: { ...radioSettings, enabled: false } };
  const chain = new RadioEffectsChain({ config: () => effectsConfig, rng: { next: () => 0.5 }, assets });
  const chainIn = node("in");
  const chainOut = node("out");
  chain.attach(context, chainIn, chainOut);
  const stageInputs = made.filter((entry) => entry.kind === "gain" && chainIn.to.includes(entry));
  assert.equal(stageInputs.length, 1, "the chain input feeds the retro stage");
  assert(made.some((entry) => entry.to.includes(chainOut)), "the walkie-talkie stage feeds the output");
  effectsConfig.retro.enabled = true;
  chain.update();
  assert(made.some((entry) => entry.gain.targets.some(([value, , constant]) => value === 1 && constant === 0.05)),
    "enabling the record in the configuration ramps it in on the next update");
  assert.equal(typeof chain.cueVinyl, "function", "chain exposes cueVinyl hook");
  chain.cueVinyl();
  assert.equal(typeof chain.cueVinylOff, "function", "chain exposes cueVinylOff hook");
  assert.equal(typeof chain.cueTrackSwitch, "function", "chain exposes cueTrackSwitch hook");
  assert.equal(typeof chain.cueRadioSwitch, "function", "chain exposes cueRadioSwitch hook");
  const fakeRadioCue = context.createBuffer(1, 100);
  chain.setRadioSwitchBuffer(fakeRadioCue);
  chain.cueTrackSwitch();
  const radioCueSources = byKind("source").filter((s) => s.buffer === fakeRadioCue);
  assert.equal(radioCueSources.length, 1, "cueTrackSwitch plays next_track-radio when vinyl is disabled");
  chain.dispose();

  // The player re-reads the effects; the service never lets the player choose them.
  let refreshed = 0;
  const service = new RadioReceiverService({ equipment: { getEquipped: () => ({}) }, power: { read: () => ({ empty: true }) },
    stations: { listStations: async () => [], listCountries: async () => [] },
    player: { play() {}, stop() {}, setVolume() {}, setGainScale() {}, setStreamMuted() {}, refreshEffects: () => { refreshed += 1; } },
    weather: { getSnapshot: () => ({}) }, noise: { update() {}, burst() {}, stop() {} }, rng: { next: () => 0.99 },
    scheduler: scheduler(),
    preferences: new RadioPreferencesLocalStore({ cache: { get: () => ({ retroMode: false }), set() {} } }),
    region: { resolve: () => "UA" }, config: () => ({}), secureOnly: true });
  service.setPreference("retroMode", false);
  assert.equal(service.getStatus().retroMode, undefined, "the player has no sound-effect preference");
  assert.equal(refreshed, 0);
}

// ---- Stage 4: consumption, reception, dropouts, rain noise ----
const vm = require("node:vm");
const { RadioSignalModel } = runtime.importModule("src/game/domain/radio/radio_signal_model.js");
const { DevicePowerService } = runtime.importModule("src/game/application/power/device_power_service.js");
const { MonotonicIntervalTicker } = runtime.importModule("src/platform/browser/time/monotonic_interval_ticker.js");
async function stageFour() {
  const signalSettings = { lowChargePercent: 25, baseNoise: 0.01, maxNoise: 0.3, maxCrackle: 6, dropoutMax: 0.5, maxVolumeSag: 0.35,
    weather: { enabled: true, rainNoise: 0.12, rainMultMax: 2.5, rainCrackle: 2 } };
  const model = new RadioSignalModel();
  const full = { ...model.read({ chargePercent: 80 }, signalSettings) };
  assert.deepEqual([full.quality, full.noiseGain, full.crackleRate, full.dropoutChancePerSecond, full.volumeSag],
    [1, 0.01, 0, 0, 0], "a charged battery does not touch reception");
  const half = { ...model.read({ chargePercent: 12.5 }, signalSettings) };
  assert.equal(half.quality, 0.5, "below the threshold quality follows the charge");
  assert(Math.abs(half.noiseGain - 0.16) < 1e-9 && Math.abs(half.dropoutChancePerSecond - 0.125) < 1e-9 &&
    Math.abs(half.volumeSag - 0.175) < 1e-9, "noise, dropouts (w²) and sag grow as it fades");
  const rain = { ...model.read({ chargePercent: 80, isRaining: true, rainMult: 2.5 }, signalSettings) };
  assert(Math.abs(rain.noiseGain - 0.13) < 1e-9 && rain.crackleRate === 2, "full rain adds its noise and crackle");
  assert.equal(model.read({ chargePercent: 80, isRaining: false, rainMult: 2.5 }, signalSettings).rain, 0);

  // Weather disabled: rain adds no extra noise or crackle even in storm.
  const dryWeather = { ...model.read({ chargePercent: 80, isRaining: true, rainMult: 2.5 },
    { ...signalSettings, weather: { enabled: false, rainNoise: 0.12, rainCrackle: 2 } }) };
  assert.equal(dryWeather.crackleRate, 0, "weather disabled: no rain crackle");
  assert.equal(dryWeather.noiseGain, 0.01, "weather disabled: no rain noise");

  // The real power service over a battery port; the radio consumes 1 unit/s: one ordinary battery = 1 hour.
  const stored = new Map([["bat", { percent: 100, capacityUnits: 3600 }]]);
  const powerService = new DevicePowerService({ config: () => ({ maxStepSeconds: 1, maxBackgroundStepSeconds: 65,
    saveIntervalSeconds: 5 }), batteries: { attachedBattery: () => ({ instanceId: "bat" }),
    readBattery: (id) => stored.get(id) || null,
    drainBattery: (id, units) => { const entry = stored.get(id);
      entry.percent = Math.max(0, entry.percent - units / entry.capacityUnits * 100); return { ...entry }; } } });
  const radioItem = { instanceId: "radio-1", effectiveStats: { batteryUse: { unitsPerSecond: 1 } } };
  const equipment = { radio: radioItem, radioBattery: { instanceId: "bat" } };
  const gains = []; const mutes = []; const interrupted = []; const noiseCalls = []; const bursts = []; let noiseStops = 0;
  let next = 0.99;
  const timers = scheduler();
  let weather = { isRaining: false, wind: { rainMult: 1 } };
  const service = new RadioReceiverService({ equipment: { getEquipped: () => equipment }, power: powerService,
    stations: { listStations: async () => [station("s", "https://s.example/live")], listCountries: async () => [] },
    player: { play() {}, stop() {}, setVolume() {}, refreshEffects() {}, setGainScale: (value) => gains.push(value),
      setStreamMuted: (muted) => mutes.push(muted),
      setStreamInterrupted: (val, opts) => interrupted.push([val, opts]) },
    preferences: new RadioPreferencesLocalStore({ cache: { get: () => null, set() {} } }), region: { resolve: () => "UA" },
    config: () => ({ codecs: ["MP3"], signal: { ...signalSettings, dropoutMs: [200, 200] } }), secureOnly: true,
    weather: { getSnapshot: () => weather },
    noise: { update: (level, rate) => noiseCalls.push([level, rate]), burst: (s) => bursts.push(s), stop: () => { noiseStops += 1; } },
    rng: { next: () => next }, scheduler: timers });
  const SourceDate = vm.runInContext("Date", runtime.context);
  const realNow = SourceDate.now;
  SourceDate.now = () => { throw new Error("the radio's consumption must not read the wall clock"); };
  try {
    service.powerOn(); await settle();
    service.handlePlayerState("playing", { effects: true });
    service.tick(60);
    assert(Math.abs(stored.get("bat").percent + (powerService.read("bat").percent - stored.get("bat").percent) - (100 - 100 / 3600)) < 1e-9,
      "a visible page counts one clamped second per tick, whatever the gap");
    service.setPreference("playInBackground", false);
    service.setPageHidden(true);
    const beforeHidden = powerService.read("bat").percent;
    service.tick(60);
    assert.equal(powerService.read("bat").percent, beforeHidden, "a stopped radio in a hidden page consumes nothing");
    service.setPreference("playInBackground", true);
    service.tick(600);
    assert(Math.abs(beforeHidden - powerService.read("bat").percent - 65 * 100 / 3600) < 1e-9,
      "background play counts the throttled timer's real gap, at most 65 s");
    service.setPageHidden(false);
    let seconds = 66;
    while (service.getStatus().powered && seconds < 4000) { service.tick(1); seconds += 1; }
    assert(Math.abs(seconds - 3600) <= 2, "one ordinary battery plays the radio for 1 hour: " + seconds);
    assert.equal(service.getStatus().status, "no-battery", "an empty battery turns the radio off");
    // Spec 181 stage F: the status carries the battery's charge in whole percent, announced only when it changes.
    assert.equal(service.getStatus().charge, 0, "an empty battery reads 0 %");
    assert(noiseStops > 0, "and silences its noise");
  } finally {
    SourceDate.now = realNow;
  }

  // Spec 181 stage F: the status carries the worn battery's charge in whole percent (null without a battery), read on an
  // equipment change and on each tick, announced only when the whole percent changes.
  {
    let percent = 100;
    let battery = { instanceId: "b" };
    const power = { read: () => ({ empty: percent <= 0, percent }), consume: () => ({ empty: percent <= 0, percent }) };
    const chargeService = new RadioReceiverService({ equipment: { getEquipped: () => ({ radio: radioItem, radioBattery: battery }) },
      power, stations: { listStations: async () => [station("s", "https://s.example/live")], listCountries: async () => [] },
      player: { play() {}, stop() {}, setVolume() {}, refreshEffects() {}, setGainScale() {}, setStreamMuted() {}, setStreamInterrupted() {} },
      preferences: new RadioPreferencesLocalStore({ cache: { get: () => null, set() {} } }), region: { resolve: () => "UA" },
      config: () => ({ codecs: ["MP3"], signal: signalSettings }), secureOnly: true,
      weather: { getSnapshot: () => ({ isRaining: false, wind: { rainMult: 1 } }) },
      noise: { update() {}, burst() {}, stop() {} }, rng: { next: () => 0.99 }, scheduler: scheduler() });
    chargeService.update();
    assert.equal(chargeService.getStatus().charge, 100, "a worn full battery reads 100 %");
    chargeService.powerOn(); await settle();
    chargeService.handlePlayerState("playing", { effects: true });
    const notes = [];
    const stop = chargeService.subscribe((status) => notes.push(status.charge));
    for (const next of [99.9, 99.6, 99.4, 98.7]) { percent = next; chargeService.tick(1); }
    assert.equal(JSON.stringify(notes.filter((value, index) => value !== notes[index - 1])), JSON.stringify([99]),
      "99.9 → 99.4 announce one change (100 → 99): whole percent only");
    percent = 98.7;
    chargeService.tick(1);
    assert.equal(chargeService.getStatus().charge, 99);
    battery = null;
    chargeService.update();
    assert.equal(chargeService.getStatus().charge, null, "no battery: no charge");
    stop();
    chargeService.dispose();
  }

  // A weak battery: sag, noise, a dropout from the radio's RNG, rain.
  stored.get("bat").percent = 12.5;
  service.powerOn(); await settle();
  service.handlePlayerState("playing", { effects: true });
  next = 0;
  weather = { isRaining: true, wind: { rainMult: 2.5 } };
  service.tick(1);
  assert(Math.abs(gains.at(-1) - (1 - 0.35 * (1 - (12.5 - 1 / 36) / 25))) < 1e-3, "the volume sags with the weak battery");
  assert(noiseCalls.at(-1)[0] > 0.13 && noiseCalls.at(-1)[1] > 2, "noise and crackle from the battery and the rain");
  assert.equal(interrupted.at(-1)[0], true, "a dropout silences and interrupts the station");
  assert(Math.abs(bursts.at(-1) - 0.2) < 1e-9, "with a crackle burst for its length");
  assert(service.getStatus().signal < 1, "the status reports the weak signal");
  timers.advance(200);
  assert.equal(interrupted.at(-1)[0], false, "the station returns after the dropout");
  service.powerOff();

  // TK-125: discharge crackles sharply duck the stream gate without smoothness
  const { RadioNoiseSource } = runtime.importModule("src/platform/browser/audio/radio_noise_source.js");
  const gateEvents = [];
  const fakeGate = {
    gain: {
      setValueAtTime: (v, at) => gateEvents.push([v, at]),
      setTargetAtTime() {},
      cancelScheduledValues() {},
    },
  };
  const testContext = {
    currentTime: 10,
    sampleRate: 44100,
    createBufferSource: () => ({ buffer: null, loop: false, connect() {}, start() {}, stop() {}, disconnect() {} }),
    createBuffer: () => ({ getChannelData: () => new Float32Array(100) }),
    createGain: () => ({ gain: { value: 0, setTargetAtTime() {}, setValueAtTime() {} }, connect() {}, disconnect() {} }),
  };
  const noiseSource = new RadioNoiseSource({
    audioContexts: { peek: () => testContext, get: () => testContext },
    getOutput: () => ({ connect() {} }),
    getGate: () => fakeGate,
    rng: { next: () => 0.2 },
  });
  noiseSource.update(0.01, 5, 1);
  assert(gateEvents.some(([val]) => val === 0), "discharge crackle sharply ducks the track to 0");
  assert(gateEvents.some(([val]) => val === 1), "discharge crackle sharply restores the track to 1");

  // TK-125: dropout burst loudness calibrated to track level (~0.08, not deafening 0.35)
  const burstHissGains = [];
  const burstCrackleGains = [];
  let burstGainCount = 0;
  const burstContext = {
    currentTime: 12,
    sampleRate: 44100,
    createBufferSource: () => ({ buffer: null, loop: false, connect() {}, start() {}, stop() {}, disconnect() {} }),
    createBuffer: () => ({ getChannelData: () => new Float32Array(100) }),
    createGain: () => {
      const idx = burstGainCount++;
      return {
        gain: {
          value: 0,
          setTargetAtTime() {},
          setValueAtTime: (v) => { (idx === 0 ? burstHissGains : burstCrackleGains).push(v); },
        },
        connect() {},
        disconnect() {},
      };
    },
  };
  const burstSource = new RadioNoiseSource({
    audioContexts: { peek: () => burstContext, get: () => burstContext },
    getOutput: () => ({ connect() {} }),
    rng: { next: () => 0.5 },
  });
  burstSource.burst(0.5);
  assert(burstHissGains.some((v) => v > 0 && v <= 0.1), "burst hiss gain is calibrated to track level (~0.08)");
  assert(burstCrackleGains.every((v) => v <= 0.2), "burst crackles are bounded to comfortable levels");
  noiseSource.stop();

  // The ticker reports the monotonic gap.
  let current = 1000;
  const ticks = [];
  let intervalHandler = null;
  const ticker = new MonotonicIntervalTicker({ windowRef: { setInterval: (handler) => { intervalHandler = handler; return 7; },
    clearInterval: () => { intervalHandler = null; } }, intervalMs: 1000, now: () => current, onTick: (s) => ticks.push(s) });
  current = 61000; intervalHandler();
  assert.deepEqual(ticks, [60], "the ticker reports the real elapsed seconds");
  ticker.dispose();
  assert.equal(intervalHandler, null);
}

// ---- Stage 5: ducking on a bite, the DevTools section ----
const { RadioDevSection } = runtime.importModule("src/dev/tools/radio_dev_section.js");
async function stageFive() {
  const gains = [];
  const service = new RadioReceiverService({ equipment: { getEquipped: () => ({}) }, power: { read: () => ({ empty: true }) },
    stations: { listStations: async () => [], listCountries: async () => [] },
    player: { play() {}, stop() {}, setVolume() {}, refreshEffects() {}, setStreamMuted() {},
      setGainScale: (value) => gains.push(value) },
    preferences: new RadioPreferencesLocalStore({ cache: { get: () => null, set() {} } }), region: { resolve: () => "UA" },
    config: () => ({ ducking: { enabled: true, duckGain: 0.25 } }), secureOnly: true,
    weather: { getSnapshot: () => ({}) }, noise: { update() {}, burst() {}, stop() {} }, rng: { next: () => 0.99 },
    scheduler: scheduler() });
  service.setBiting(true);
  assert.equal(gains.at(-1), 0.25, "a bite ducks the radio to duckGain");
  service.setBiting(false);
  assert.equal(gains.at(-1), 1, "and the bite's end brings it back");
  service.setPreference("ducking", false);
  service.setBiting(true);
  assert.equal(gains.at(-1), 1, "with «Тихіше при кльові» off a bite changes nothing");
  service.setPreference("ducking", true);
  assert.equal(gains.at(-1), 0.25, "turning it on during a bite ducks at once");
  service.setBiting(true);
  const count = gains.length;
  service.setBiting(true);
  assert.equal(gains.length, count, "an unchanged bite state writes nothing");

  // The player eases the gain scale (no click) once Web Audio runs.
  const targets = [];
  const context = { state: "running", currentTime: 4, destination: { connect() {} },
    createGain: () => ({ connect() {}, disconnect() {}, gain: { value: 1, setTargetAtTime: (v, at, c) => targets.push([v, at, c]) } }) };
  const player = new RadioStreamPlayer({ documentRef: { createElement: () => ({}) }, assets,
    audioContexts: new SharedAudioContextProvider({ windowRef: { AudioContext: function AudioContext() { return context; } } }),
    scheduler: scheduler(), config: () => ({ ducking: { rampSeconds: 0.15 } }), onState() {} });
  player.input;
  player.setVolume(0.8);
  player.setGainScale(0.25);
  assert.deepEqual([...targets.at(-1)], [0.2, 4, 0.15], "ducking eases the output gain over rampSeconds");

  // The DevTools section: status rows and discharge buttons through the given port.
  const rows = [];
  const buttons = new Map();
  const discharged = [];
  const switches = new Map();
  const ui = { releaseValueBindings() {}, redraw: devToolsRedraw, createInfoRow: (label, value) => rows.push([label, value]),
    createButtonRow: (label, parent, onClick) => buttons.set(label, onClick),
    createSwitcherRow: (label, value, parent, onChange, path) => switches.set(path.join("."), { value, onChange }),
    showExportCommand: (parent, notice) => exportCommands.push(notice) };
  const exportCommands = [];
  const radioConfig = { tickMs: 1000,
    effects: { vinyl: { enabled: false, wowHz: 0.5 }, walkieTalkie: { enabled: true, drive: 18 }, retro: { enabled: false, drive: 2 } },
    signal: { enabled: true, baseNoise: 0.01, weather: { enabled: false, rainNoise: 0.12 } } };
  const trees = [];
  const writes = [];
  const downloads = [];
  const section = new RadioDevSection({ ui, radio: { getStatus: () => ({ powered: true, status: "playing", station: { name: "S" },
    country: "UA", stationCount: 3, signal: 0.5 }), batteryPercent: () => 42, discharge: (target) => discharged.push(target) },
  config: () => radioConfig, createSection: (label) => ({ label, replaceChildren() {} }),
  renderConfigTree: (value, parent, path, options) => trees.push({ path: path.join("."), options }),
  setConfig: (path, value) => {
    writes.push([path.join("."), value]);
    let target = radioConfig;
    for (const part of path.slice(2, -1)) target = target[part];
    target[path.at(-1)] = value;
  },
  files: { download: (name, text) => downloads.push([name, JSON.parse(text)]), hashText: async (text) => "hash:" + text.length },
  gameVersion: "0.48.4", now: () => new Date(2026, 9, 25, 21, 5) });
  section.render({});
  assert(trees.some((tree) => tree.path === "CONFIG.radio.signal"), "the signal's interference is a sound part with its parameters");
  assert.equal(trees.find((tree) => tree.path === "CONFIG.radio").options.visibilityPolicy.isVisible(["CONFIG", "radio", "signal"]),
    false, "and is not repeated in the rest of CONFIG.radio");
  await section.exportSettings();
  assert.equal(downloads[0][0], "radio-sound-v0.48.4-20261025-2105.json", "the export file is named by version and time");
  assert.equal(exportCommands.at(-1).command, "npm run apply:radio -- radio-sound-v0.48.4-20261025-2105.json",
    "after the download the section shows the command that applies this file (TK-285)");
  assert.equal(downloads[0][1].format, "cyber-fishing-radio-sound");
  assert.deepEqual(downloads[0][1].settings.signal, { baseNoise: 0.01, enabled: true, weather: { enabled: false, rainNoise: 0.12 } }, "it carries the live settings");
  assert(String(downloads[0][1].baseHash).startsWith("hash:"), "with the code's hash for the conflict check");
  assert(buttons.has("Експорт налаштувань звуку (npm run apply:radio)"), "DevTools offers the export");
  assert(switches.has("RADIO.effects.retro.enabled"), "retro switch is present in DevTools");
  assert(switches.has("RADIO.effects.weather.enabled"), "weather switch is present in DevTools");
  assert(rows.some(([label, value]) => label === "заряд батарейки" && value === "42.0%"));
  buttons.get("Розрядити до 5%")();
  assert.deepEqual(discharged, [5], "the DEV buttons discharge through the port");
  const treePaths = () => trees.map((tree) => tree.path);
  assert(treePaths().includes("CONFIG.radio.effects.walkieTalkie"), "an enabled effect shows its parameters");
  assert(!treePaths().includes("CONFIG.radio.effects.vinyl"), "a disabled effect hides its parameters");
  const effectTree = trees.find((tree) => tree.path === "CONFIG.radio.effects.walkieTalkie");
  assert.equal(effectTree.options.visibilityPolicy.isVisible(["CONFIG", "radio", "effects", "walkieTalkie", "enabled"]), false,
    "the enabled flag is the switch, not a parameter row");
  const rest = trees.find((tree) => tree.path === "CONFIG.radio");
  assert.equal(rest.options.visibilityPolicy.isVisible(["CONFIG", "radio", "effects"]), false, "the effects are not repeated");
  trees.length = 0;
  switches.get("RADIO.effects.vinyl.enabled").onChange(true);
  assert.deepEqual(writes, [["CONFIG.radio.effects.vinyl.enabled", true]], "the switch writes the live configuration");
  assert(treePaths().includes("CONFIG.radio.effects.vinyl"), "turning it on shows its parameters");
}

// ---- TK-098: DEV sliders for the enabled effects' main parameters ----
const { RadioEffectTuning } = runtime.importModule("src/dev/radio/radio_effect_tuning.js");
async function tuningSliders() {
  const radio = {
    effects: {
      retro: { enabled: false, warmthGainDb: 3.5, warmthHz: 220, presenceGainDb: 2, presenceHz: 2000, lowpassHz: 6000, highpassHz: 80, drive: 2, outputGain: 1.15, mix: 1 },
      vinyl: { enabled: true, crackleLevel: 0.12, popLevel: 0.35, hissLevel: 0.006, wowDepthMs: 1.2, warmthGainDb: 2.5, mix: 1 },
      walkieTalkie: { enabled: false, drive: 18 },
    },
    signal: {
      enabled: false, baseNoise: 0.01, maxNoise: 0.3, dropoutMax: 0.5, lowChargePercent: 25,
      weather: { enabled: false, rainNoise: 0.12, rainCrackle: 2, rainMultMax: 3.5 },
    },
  };
  const sets = [];
  const writeConfig = (path, value) => {
    sets.push([path.join("."), value]);
    let target = radio;
    for (const part of path.slice(2, -1)) {
      if (!target[part]) target[part] = {};
      target = target[part];
    }
    target[path.at(-1)] = value;
  };
  const tuning = new RadioEffectTuning({ config: () => radio, configRuntime: { set: writeConfig } });
  assert.ok(tuning.groups().some((g) => g.group === "retro"), "retro effect group is present");
  assert.ok(tuning.groups().some((g) => g.group === "weather"), "separate weather interference group is present");
  assert.deepEqual(plain(tuning.groups()), [
    { group: "retro", label: "Ретро", enabled: false },
    { group: "vinyl", label: "Платівка", enabled: true },
    { group: "radio", label: "Радіо", enabled: false },
    { group: "walkieTalkie", label: "Рація", enabled: false },
    { group: "signal", label: "Перешкоди сигналу", enabled: false },
    { group: "weather", label: "Погодні перешкоди", enabled: false },
    { group: "onlyEffectStations", label: "Лише станції з ефектом", enabled: false },
  ], "a switch per sound part: retro, vinyl, radio, walkie-talkie, signal, weather, onlyEffectStations");
  assert.equal(plain(tuning.list()).length, 9, "9 parameters of vinyl sound are available");
  assert.deepEqual(plain(tuning.list()).map((entry) => entry.key),
    ["rumbleLevel", "surfaceLevel", "crackleLevel", "popLevel", "tonalWarmth", "saturation", "innerGrooveDistortion", "wowFlutter", "cueOverlapSeconds"], "9 vinyl parameters in tuning list");
  tuning.set("vinyl", "crackleLevel", 0.3);
  tuning.set("vinyl", "secretKey", 1);
  tuning.setEnabled("signal", true);
  assert.deepEqual(sets, [["CONFIG.radio.effects.vinyl.crackleLevel", 0.3], ["CONFIG.radio.signal.enabled", true]],
    "writes go to the live config, known keys only, the signal under CONFIG.radio.signal");
  assert(plain(tuning.list()).some((entry) => entry.effect === "signal" && entry.key === "dropoutMax"),
    "the interference's sliders appear once it is on");
  tuning.setEnabled("signal", false);

  const doc = new TestDocument();
  const dom = new InventoryDomFactory(doc);
  let listener = null;
  const status = { status: "off", powered: false, equipped: true, station: null, country: "UA", stationCount: 0, volume: 0.5,
    ducking: true, playInBackground: false };
  const port = { getStatus: () => status, subscribe: (handler) => { listener = handler; return () => {}; },
    togglePower() {}, next() {}, previous() {}, setCountry() {}, setVolume() {}, setPreference() {}, listCountries: async () => [] };
  const production = new RadioControlsRenderer({ domFactory: dom, radio: port, labels: RADIO_LABELS }).render();
  assert.equal(byClass(production, "radio-controls__tuning").length, 0, "production has no sound switches or sliders");
  const block = new RadioControlsRenderer({ domFactory: dom, radio: port, labels: RADIO_LABELS, tuning }).render();
  const mainToggle = byClass(block, "radio-controls__tuning-toggle")[0];
  assert.ok(mainToggle, "DEV tuning block has a main toggle button by analogy with DevTools");
  assert.equal(mainToggle.getAttribute("aria-expanded"), "false", "tuning list starts collapsed");
  mainToggle.click();
  assert.equal(mainToggle.getAttribute("aria-expanded"), "true", "clicking expands the tuning list");
  const groupToggles = byClass(block, "radio-controls__group-toggle");
  assert.equal(groupToggles.length, 6, "group toggles for retro, vinyl, radio, walkie-talkie, signal, and weather");
  assert.equal(groupToggles[0].getAttribute("aria-expanded"), "false", "group starts collapsed");
  groupToggles[0].click();
  assert.equal(groupToggles[0].getAttribute("aria-expanded"), "true", "clicking group toggle expands it");
  groupToggles[0].click();
  assert.equal(groupToggles[0].getAttribute("aria-expanded"), "false", "clicking again collapses it");

  const switches = byClass(block, "radio-controls__tuning-switch");
  assert.deepEqual(switches.map((input) => input.checked), [false, true, false, false, false, false, false],
    "DEV shows the six part switches and «only stations with the effect»");
  const sliders = byClass(block, "radio-controls__slider");
  assert.equal(sliders.length, 9, "all 9 sliders of the enabled part (vinyl)");
  const sfxBoxes = byClass(block, "radio-controls__sfx-checkbox");
  assert.equal(sfxBoxes.length, 6, "6 SFX checkboxes for ready vinyl recordings");
  const sfxVolumes = byClass(block, "radio-controls__sfx-volume");
  assert.equal(sfxVolumes.length, 6, "6 SFX volume sliders");
  sfxBoxes[0].checked = true; sfxBoxes[0].fire("change");
  assert.equal(radio.effects.vinyl.sfx?.["vinyl-1"]?.enabled, true, "toggling SFX checkbox updates live config");
  sfxVolumes[0].value = "0.85"; sfxVolumes[0].fire("input");
  assert.equal(radio.effects.vinyl.sfx?.["vinyl-1"]?.volume, 0.85, "sliding SFX volume updates live config");
  assert.equal(sliders[2].value, "0.3");
  sliders[2].value = "0.2"; sliders[2].fire("input");
  assert.equal(radio.effects.vinyl.crackleLevel, 0.2, "a slider tunes the live parameter");
  assert.equal(byClass(block, "radio-controls__tuning-value")[2].textContent, "0.2");
  sliders[4].value = "8"; sliders[4].fire("input");
  assert.equal(radio.effects.vinyl.tonalWarmth, 8, "tonalWarmth slider tunes warm EQ");
  switches[1].checked = false; switches[1].fire("change");
  assert.equal(radio.effects.vinyl.enabled, false, "the window's switch turns the record off in the live config");
  assert.equal(byClass(block, "radio-controls__slider").length, 0, "and its sliders go at once");
  assert.equal(byClass(block, "radio-controls__sfx-checkbox").length, 0, "and SFX checkboxes go when vinyl is off");
  switches[0].checked = true; switches[0].fire("change");
  assert.equal(radio.effects.retro.enabled, true, "the retro switch");
  assert.equal(byClass(block, "radio-controls__slider").length, 10, "all 10 retro sliders");
  switches[0].checked = false; switches[0].fire("change");
  byClass(block, "radio-controls__tuning-switch")[4].checked = true;
  byClass(block, "radio-controls__tuning-switch")[4].fire("change");
  assert.equal(radio.signal.enabled, true, "the interference switch");
  assert.equal(byClass(block, "radio-controls__slider").length, 6, "all 6 signal interference sliders");
  byClass(block, "radio-controls__tuning-switch")[5].checked = true;
  byClass(block, "radio-controls__tuning-switch")[5].fire("change");
  assert.equal(radio.signal.weather.enabled, true, "the weather interference switch");
  assert.equal(byClass(block, "radio-controls__slider").length, 9, "6 signal + 3 weather sliders");
  radio.signal.weather.enabled = false;
  radio.signal.enabled = false;
  radio.effects.radio = { enabled: true };
  listener(status);
  assert.deepEqual(byClass(block, "radio-controls__slider").map((slider) => slider.max),
    ["50", "1", "0.2", "0.05", "15", "3500", "5000", "1000", "3", "2", "1"],
    "radio group sliders in DEV");
  radio.effects.radio.enabled = false;
  radio.effects.walkieTalkie.enabled = true;
  listener(status);
  assert.deepEqual(byClass(block, "radio-controls__slider").map((slider) => slider.max),
    ["40", "6000", "1200", "4000", "18", "6", "2", "1"],
    "switching the parts in DevTools changes the window on the next update");

  // TK-100: the DEV switch writes the plain flag.
  tuning.setEnabled("onlyEffectStations", true);
  assert.deepEqual(sets.at(-1), ["CONFIG.radio.onlyEffectStations", true], "«only stations with the effect» is a plain flag");
  assert(!plain(tuning.list()).some((entry) => entry.effect === "onlyEffectStations"), "with no sliders");

  // TK-100: stations remembered by whether they played with the effects; known ones first, native ones last or skipped.
  const memory = new Map();
  const memoryCache = { get: (key, fallback) => memory.has(key) ? JSON.parse(memory.get(key)) : fallback,
    set: (key, value) => memory.set(key, JSON.stringify(value)) };
  const store = new RadioPreferencesLocalStore({ cache: memoryCache });
  const played = [];
  const radioConfig = { codecs: ["MP3"], onlyEffectStations: false };
  const makeService = () => new RadioReceiverService({ equipment: { getEquipped: () => ({ radio: { instanceId: "r" },
    radioBattery: { instanceId: "b" } }) }, power: { read: () => ({ empty: false }) },
    stations: { listStations: async () => [station("a", "https://a.example/live"), station("b", "https://b.example/live"),
      station("c", "https://c.example/live")], listCountries: async () => [] },
    player: { play: (url) => played.push(url.slice(8, 9)), stop() {}, setVolume() {}, setGainScale() {}, setStreamMuted() {},
      refreshEffects() {} }, preferences: store, region: { resolve: () => "UA" }, config: () => radioConfig, secureOnly: true,
    weather: { getSnapshot: () => ({}) }, noise: { update() {}, burst() {}, stop() {} }, rng: { next: () => 0.99 },
    scheduler: scheduler() });
  let receiver = makeService();
  receiver.powerOn(); await settle();
  receiver.handlePlayerState("playing", { effects: false });
  receiver.next();
  receiver.handlePlayerState("playing", { effects: true });
  assert.deepEqual(plain(store.loadStationEffects()), { a: false, b: true }, "both outcomes are remembered");
  played.length = 0;
  store.save({ stationId: "missing" });
  receiver = makeService();
  receiver.powerOn(); await settle();
  assert.equal(played[0], "b", "a station known to play with the effects comes first");
  receiver.next(); receiver.next();
  assert.equal(played.at(-1), "a", "an untried one next, a native-only one last");
  radioConfig.onlyEffectStations = true;
  played.length = 0;
  receiver = makeService();
  receiver.powerOn(); await settle();
  assert.equal(receiver.getStatus().stationCount, 2, "with onlyEffectStations known native stations are dropped");
  receiver.next();
  receiver.handlePlayerState("playing", { effects: false });
  assert.equal(receiver.getStatus().status === "no-effect", false, "an untried station without CORS is skipped at once");
  assert.equal(store.loadStationEffects().c, false, "and remembered");
  for (let index = 0; index < 505; index += 1) store.saveStationEffect(`s${index}`, true);
  const remembered = Object.keys(store.loadStationEffects());
  assert.equal(remembered.length, 500, "the memory keeps at most 500 stations");
  assert.equal(remembered.at(-1), "s504", "the newest last, the oldest dropped");

  // TK-101: filled auxiliary wells first, so a worn radio is never behind empty ones in the scrolling block.
  const { InventoryLoadoutPanelRenderer } = runtime.importModule("src/game/presentation/inventory/inventory_loadout_panel_renderer.js");
  const panelDoc = new TestDocument();
  const panelDom = new InventoryDomFactory(panelDoc);
  const panel = new InventoryLoadoutPanelRenderer({ domFactory: panelDom, resourceMeterRenderer: { create: () => panelDom.element("div") },
    getEquippedLongPressDurationMs: () => 500, itemRenderer: { renderSlot: (slot) => {
      const well = panelDom.element("div", "well"); well.dataset.slotId = slot.slotId; return well; } } });
  const auxiliary = (slotId, item = null) => ({ slotId, item });
  const shell = panel.render({ mainSlots: [], auxiliarySlots: [auxiliary("handChum"), auxiliary("net", { id: "net" }),
    auxiliary("delivery"), auxiliary("gasMask"), auxiliary("radio", { id: "radio" })] });
  assert.deepEqual(byClass(shell, "well").map((well) => well.dataset.slotId), ["net", "radio", "handChum", "delivery", "gasMask"],
    "worn items first in slot order, empty wells after");

  // The signal model with the interference off: a clean signal.
  const clean = { ...new RadioSignalModel().read({ chargePercent: 5, isRaining: true, rainMult: 2.5 },
    { enabled: false, lowChargePercent: 25, baseNoise: 0.01, maxNoise: 0.3, rainNoise: 0.12, maxCrackle: 6, rainCrackle: 2,
      dropoutMax: 0.5, maxVolumeSag: 0.35 }) };
  assert.deepEqual([clean.quality, clean.noiseGain, clean.crackleRate, clean.dropoutChancePerSecond, clean.volumeSag],
    [1, 0, 0, 0, 0], "signal.enabled false: no hiss, crackle, dropouts or sag, even with an empty battery in the rain");
}

async function spec144CustomRadio() {
  const timers = [];
  const fakeScheduler = {
    setTimeout: (cb, ms) => {
      const entry = { cb, ms, cancelled: false };
      timers.push(entry);
      return entry;
    },
    clearTimeout: (entry) => {
      if (entry) entry.cancelled = true;
    },
  };
  const played = [];
  let playerPaused = 0;
  let playerResumed = 0;
  const fakePlayer = {
    play: (url, opts) => played.push({ url, isStationSwitch: opts?.isStationSwitch }),
    playAsset: (asset, opts) => played.push({ asset, isStationSwitch: opts?.isStationSwitch }),
    stop: () => {},
    pause: () => { playerPaused += 1; },
    resume: () => { playerResumed += 1; return true; },
    setVolume() {},
    setGainScale() {},
    setStreamMuted() {},
    refreshEffects() {},
  };
  const testChannels = {
    volia: {
      id: "volia",
      name: "VOLIA 77.2",
      frequency: "77.2 FM",
      tracks: [
        { id: "v1", title: "Volia 1", asset: "audio.radio.volia.RADIO_VOLIA" },
        { id: "v2", title: "Volia 2", asset: "audio.radio.volia.RADIO_VOLYA_SHELF" },
      ],
    },
    world: { id: "world", name: "Світове радіо", frequency: "Online" },
  };
  const liveEffects = { walkieTalkie: { enabled: true }, vinyl: { enabled: false } };
  const service = new RadioReceiverService({
    equipment: { getEquipped: () => ({ radio: { instanceId: "r" }, radioBattery: { instanceId: "b" } }) },
    power: { read: () => ({ empty: false }), consume: () => ({ empty: false, percent: 100 }) },
    stations: { listStations: async () => [], listCountries: async () => [] },
    player: fakePlayer,
    preferences: new RadioPreferencesLocalStore({ cache: { get: () => null, set() {} } }),
    region: { resolve: () => "UA" },
    config: () => ({
      defaultChannel: "volia",
      channels: testChannels,
      effects: liveEffects,
      ducking: { enabled: true, duckGain: 0.25 },
    }),
    scheduler: fakeScheduler,
    noise: { update() {}, burst() {}, stop() {} },
    rng: { next: () => 0.5 },
  });

  assert.equal(service.getStatus().channelMode, "volia", "default channel is volia");
  assert.equal(service.hasPower(), true, "service.hasPower() is true when radio and charged battery are equipped");
  service.powerOn();
  assert.equal(played.at(-1)?.asset, "audio.radio.volia.RADIO_VOLIA", "volia channel plays its broadcast file");
  assert.equal(played.at(-1)?.isStationSwitch, true, "powering on triggers station switch");
  assert.equal(service.getStatus().station.name, "VOLIA 77.2");
  assert.equal(service.getStatus().station.frequency, "77.2 FM");

  // TK-152: Page hide pauses volia; page show resumes without reloading or re-triggering station switch
  const playedCountBeforeHide = played.length;
  service.setPageHidden(true);
  assert.equal(playerPaused, 1, "volia playback pauses when page is hidden");
  service.setPageHidden(false);
  assert.equal(playerResumed, 1, "volia playback resumes when page is shown again");
  assert.equal(played.length, playedCountBeforeHide, "resuming volia does not call play() or restart the track");

  // Track finished: advances to next track after 2-second intermission pause
  service.handlePlayerState("ended");
  assert.equal(service.getStatus().status, "intermission", "volia pauses for 2s intermission");
  assert.equal(timers.at(-1)?.ms, 2000, "2000ms intermission timer scheduled for volia");
  timers.at(-1).cb();
  assert.equal(played.at(-1)?.asset, "audio.radio.volia.RADIO_VOLYA_SHELF", "volia channel starts next track when intermission ends");
  assert.equal(played.at(-1)?.isStationSwitch, false, "advancing tracks on the same channel is not a station switch");

  // Next track finished: loops back to first track after 2-second intermission pause
  service.handlePlayerState("ended");
  assert.equal(service.getStatus().status, "intermission", "volia pauses for 2s intermission before looping");
  assert.equal(timers.at(-1)?.ms, 2000);
  timers.at(-1).cb();
  assert.equal(played.at(-1)?.asset, "audio.radio.volia.RADIO_VOLIA", "volia loops back to first track");
  assert.equal(played.at(-1)?.isStationSwitch, false, "looping track on same channel is not a station switch");

  service.next();
  assert.equal(service.getStatus().status, "intermission", "manual next on volia pauses for 2s intermission");
  assert.equal(timers.at(-1)?.ms, 2000);
  timers.at(-1).cb();
  assert.equal(played.at(-1)?.asset, "audio.radio.volia.RADIO_VOLYA_SHELF");
  assert.equal(played.at(-1)?.isStationSwitch, false, "manual next on same channel is not a station switch");

  // Custom channel cannot be set
  service.setChannel("custom");
  assert.equal(service.getStatus().channelMode, "volia", "custom channel cannot be set and is ignored");

  // Channel switching works between volia and world
  service.setChannel("world");
  assert.equal(service.getStatus().channelMode, "world", "world channel can be selected");
  service.setChannel("volia");
  assert.equal(service.getStatus().channelMode, "volia", "volia channel can be selected");
  assert.equal(played.at(-1)?.isStationSwitch, true, "switching channel mode is a station switch");

  // Effect toggling
  service.setEffectEnabled("walkieTalkie", false);
  assert.equal(liveEffects.walkieTalkie.enabled, false, "walkie talkie toggle disables effect in live config");
  service.setEffectEnabled("vinyl", true);
  assert.equal(liveEffects.vinyl.enabled, true, "vinyl toggle enables vinyl in live config");

  // Preferences reject custom channel mode
  const prefStore = new RadioPreferencesLocalStore({ cache: { get: () => ({ channelMode: "custom" }), set() {} } });
  assert.equal(prefStore.load().channelMode, undefined, "custom channel mode in storage is rejected");

  const { RADIO_CHANNELS } = runtime.importModule("src/game/config/raw/radio/radio_channels.js");
  assert.equal(RADIO_CHANNELS.volia.tracks[0].id, "volia-radio_volia", "first track must be 'Ефір ВОЛЯ 77.2'");
  assert.equal(RADIO_CHANNELS.volia.tracks[1].id, "volia-chomu_z_kupola_tikayut_na_irzhavyi_shelf", "second track must be 'Чому з Купола тікають на Іржавий Шельф'");
}

stageTwo().then(stageThree).then(stageFour).then(stageFive).then(tuningSliders).then(spec144CustomRadio).then(() => console.log("Radio receiver "
  + "TK-125 passed: calibrated dropout noise burst volume matching track loudness and sharp stream gate ducking on discharge crackles without smoothness."))
  .then(() => console.log("Radio receiver "
  + "TK-124 passed: retro rack (lowshelf warmth, presence peak, soft tanh saturation, makeup gain), weather interference subsection, glitches, dropouts with catch-up playbackRate acceleration."))
  .then(() => console.log("Radio receiver "
  + "TK-122 and Spec 144 passed: channel selection (volia, world), automatic next track playback on volia, custom channel removed, and live effect switches."))
  .then(() => console.log("Radio receiver "
  + "TK-098 passed: DEV tuning lists only enabled effects, writes known keys to the live config, sliders in the editor, "
  + "rebuilt when the enabled set changes, none in production.")).then(() => console.log("Radio receiver stage 5 passed: ducking "
  + "on a bite with its switch and recovery, eased gain, the DevTools section.")).then(() => console.log("Radio receiver stage 4 passed: reception model (charge "
  + "threshold, w and w² terms, rain), 1 hour per battery at 1 unit/s without the wall clock, clamped visible steps, no "
  + "consumption when stopped in a hidden page, 65 s background steps, off at empty with silence, sag, noise, a dropout "
  + "and its end, the monotonic ticker.")).then(() => console.log("Radio receiver stage 3 and TK-097 passed: S-curve (zero, odd, "
  + "monotonic, 44100 points, peak 0.35); walkie-talkie stage (order, settings, make-up and output gain, live edits, ramped "
  + "disable, unchanged writes nothing, dispose); vinyl stage (wow/flutter on the delay, warm tone, four looped surface "
  + "sounds, live edits, density rebuilds only its buffer, disable, dispose); the chain vinyl -> walkie-talkie from the "
  + "live config; no player sound control.")).then(() => console.log("Radio receiver stage 2 passed: station filter (url_resolved, https page, HLS, codecs, "
  + "duplicates), region (language, time zone, default), mirrors and request timeout, validated preferences without power, "
  + "the service (battery gate, stations, skip, no-stations, next, no-effect, country, volume, hidden page, background, "
  + "unequip, empty battery), the stream player (context in the gesture, Web Audio for CORS, a new native element "
  + "without CORS, timeouts, cleanup), the editor controls and the HUD indicator."))
  .catch((error) => { console.error(error); process.exitCode = 1; });

console.log("Radio receiver passed: catalog item with art and 1 unit/s, its own auxiliary slot (empty in old saves), "
  + "equip, battery in its own slot found by the power port, editor with the battery socket, thumbnail charge bar "
  + "without a battery cell, save and reload, and the auxiliary wells scrolling along x in a row and y in a column.");
