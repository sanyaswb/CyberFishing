"use strict";

// Spine in the engine (spec 099): the vendored 4.3 runtime against the owner's bamboo rod export, atlas reading,
// bundle loading through AssetLoadQueue, the GL surface lifecycle, the scene adapter (placement, tracks, points,
// bounds, failures, dispose), the transport and the scalar smoother. No WebGL: textures and the surface are fakes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ROOT_DIR = path.resolve(__dirname, "../../..");
const EXPORT_DIR = "assets/animations/rods";
// The rod skin names its export by asset id (spec 157 R16); the registry gives the files.
const DESCRIPTOR = Object.freeze({ asset: "animations.rods.bamboo-rod-v1", skin: "default", linePoint: "line-tip" });
const FILES = Object.freeze({ skeleton: `${EXPORT_DIR}/bamboo-rod-v1.json`, atlas: `${EXPORT_DIR}/bamboo-rod-v1.atlas` });
let assets = null;
const near = (actual, expected, tolerance, label) =>
  assert(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} is not within ${tolerance} of ${expected}`);
const importSource = (file) => import(pathToFileURL(path.join(ROOT_DIR, file)).href);
const read = (file) => fs.readFileSync(path.join(ROOT_DIR, file), "utf8");
const timers = { setTimeout, clearTimeout };

// Spec 170: the Spine runtime is spine-pixi-v8 inside the scene bundle (no spine-webgl in vendor/).
function checkVendorManifest() {
  const manifest = JSON.parse(read("vendor/manifest.json"));
  assert.equal(manifest.packages.some((item) => item.name === "@esotericsoftware/spine-webgl"), false, "no spine-webgl bundle");
  const entry = manifest.packages.find((item) => item.name === "pixi.js");
  assert(entry.bundles.includes("@esotericsoftware/spine-pixi-v8@4.3.13"), "the scene bundle carries spine-pixi-v8 4.3.13");
  assert.equal(entry.importer, "src/platform/browser/scene/pixi_runtime_module.js");
  const tracked = require("node:child_process").spawnSync("git", ["ls-files", "--", EXPORT_DIR, entry.file, entry.license],
    { cwd: ROOT_DIR, encoding: "utf8" }).stdout.split(/\r?\n/u).filter(Boolean);
  for (const file of [FILES.skeleton, FILES.atlas, `${EXPORT_DIR}/bamboo-rod-v1.webp`, entry.file, entry.license]) {
    assert(tracked.includes(file), `${file} is tracked in git (Pages serves tracked files only)`);
  }
  return entry.bundles.find((item) => item.startsWith("@esotericsoftware/spine-pixi-v8@")).split("@").pop();
}

function checkAtlasReader(SpineAtlasTextReader) {
  const { pages } = SpineAtlasTextReader.read(read(FILES.atlas));
  assert.equal(pages.length, 1);
  assert.deepEqual({ ...pages[0], regions: undefined },
    { name: "bamboo-rod-v1.webp", width: 147, height: 3844, pma: false, minFilter: "Linear", magFilter: "Linear", regions: undefined });
  assert.deepEqual({ ...pages[0].regions[0] },
    { name: "bamboo_rod--1", x: 2, y: 2, width: 143, height: 3840, rotate: 0, index: -1 });
  const twoPages = SpineAtlasTextReader.read("a.webp\nsize:4,4\npma:true\nr1\nbounds:0,0,2,2\n\nb.webp\nsize:8,8\nr2\nrotate:true\n");
  assert.deepEqual(twoPages.pages.map((page) => [page.name, page.pma, page.regions[0].name, page.regions[0].rotate]),
    [["a.webp", true, "r1", 0], ["b.webp", false, "r2", 90]], "a blank line starts the next page");
  assert.throws(() => SpineAtlasTextReader.read(""), /empty atlas/u);
  assert.throws(() => SpineAtlasTextReader.read("a.webp\nfilter:Linear,Linear\n"), /has no size/u);
  assert.throws(() => SpineAtlasTextReader.read("../a.webp\nsize:4,4\n"), /relative file name/u);
}

function fakeTransport({ failText = null, failJson = null, failImage = null } = {}) {
  const calls = [];
  return {
    calls,
    async loadText(url) {
      calls.push(url);
      if (url === failText) throw new Error(`404 ${url}`);
      return url.endsWith(".atlas") && url.includes("broken") ? "page\n" : read(url);
    },
    async loadJson(url) {
      calls.push(url);
      if (url === failJson) throw new Error(`404 ${url}`);
      return JSON.parse(read(url));
    },
    async loadImage(url) {
      calls.push(url);
      if (url === failImage) throw new Error(`404 ${url}`);
      return { url, width: 147, height: 3844 };
    },
  };
}

async function checkBundleLoader(SpineBundleLoader, AssetLoadQueue) {
  const queue = () => new AssetLoadQueue({ scheduler: timers, maxAttempts: 1 });
  const transport = fakeTransport();
  const loader = new SpineBundleLoader({ queue: queue(), transport, assets });
  const load = loader.load(DESCRIPTOR);
  const pages = await load.pages;
  assert.equal(pages.status, "ready", "atlas and pages are ready on their own (static picture)");
  assert.deepEqual([...pages.pages.keys()], ["bamboo-rod-v1.webp"]);
  assert.equal(pages.pages.get("bamboo-rod-v1.webp").url, `${EXPORT_DIR}/bamboo-rod-v1.webp`, "pages resolve next to the atlas");
  const result = await load.result;
  assert.equal(result.status, "ready");
  assert.equal(result.bundle.version, "4.3.26");
  assert.equal(result.bundle.skin, "default", "the skin named by the rod's config");
  assert.equal(result.bundle.linePoint, "line-tip");
  assert.deepEqual([...transport.calls].sort(), [FILES.atlas, `${EXPORT_DIR}/bamboo-rod-v1.webp`, FILES.skeleton].sort(),
    "one request per resource");

  // Spec 193: dual-atlas Spine (-l first, then upgrade() to -h).
  const dualTransport = fakeTransport();
  const dualLoader = new SpineBundleLoader({ queue: queue(), transport: dualTransport, assets });
  const dualLoad = dualLoader.load({ asset: "items.gas-masks.gas-mask--1.gasmask--1" }, { pages: "low" });
  const dualLow = await dualLoad.result;
  assert.equal(dualLow.status, "ready");
  assert.equal(dualLow.bundle.lowPages, true, "starts on -l atlas");
  assert.equal(dualLow.bundle.atlas.pages[0].name, "gasmask--1-l.webp");
  assert.equal(dualLow.bundle.atlas.pages[0].scale, 0.25);
  assert.equal(dualLow.bundle.pages.get("gasmask--1-l.webp").url, "assets/items/gas-masks/gas-mask--1/gasmask--1-l.webp");
  const dualHigh = await dualLoad.upgrade();
  assert.equal(dualHigh.status, "ready");
  assert.equal(dualHigh.atlas.pages[0].name, "gasmask--1-h.webp");
  assert.equal(dualHigh.atlas.pages[0].scale, 0.5);
  assert.equal(dualHigh.pages.get("gasmask--1-h.webp").url, "assets/items/gas-masks/gas-mask--1/gasmask--1-h.webp");

  const shared = fakeTransport();
  const sharedLoader = new SpineBundleLoader({ queue: queue(), transport: shared, assets });
  const [one, two] = [sharedLoader.load(DESCRIPTOR), sharedLoader.load(DESCRIPTOR)];
  await Promise.all([one.result, two.result]);
  assert.equal(shared.calls.length, 3, "concurrent loads of one bundle share the queue jobs");

  const outcome = async (options, descriptor = DESCRIPTOR) =>
    (await new SpineBundleLoader({ queue: queue(), transport: fakeTransport(options), assets }).load(descriptor).result).reason;
  assert.equal(await outcome({ failText: FILES.atlas }), "atlas-failed");
  assert.equal(await outcome({ failImage: `${EXPORT_DIR}/bamboo-rod-v1.webp` }), "page-failed");
  assert.equal(await outcome({ failJson: FILES.skeleton }), "skeleton-failed");
  assert.equal(await outcome({}, { ...DESCRIPTOR, asset: "test.broken-atlas" }), "atlas-invalid");
  const released = new SpineBundleLoader({ queue: queue(), transport: fakeTransport(), assets }).load(DESCRIPTOR);
  released.release();
  assert.equal((await released.result).reason, "cancelled", "a released load settles as cancelled");
  assert.throws(() => new SpineBundleLoader({ queue: {}, transport }), /requires an AssetLoadQueue/u);
  assert.throws(() => new SpineBundleLoader({ queue: queue(), transport }), /requires assets/u);
  assert.equal(result.bundle.skeletonFile, "bamboo-rod-v1.json", "the bundle keeps the skeleton file's name for the DEV export");
}

function fakeSurface({ height = 600, maxTextureSize = 4096 } = {}) {
  const listeners = new Set();
  return {
    width: 300, height, maxTextureSize, gl: null, canvas: { id: "gl-canvas" }, lost: false,
    ensureContext: () => true,
    resize(width, nextHeight) { this.width = Math.max(1, Math.ceil(width)); this.height = Math.max(1, Math.ceil(nextHeight)); },
    isContextLost() { return this.lost; },
    onContextChange(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    emit(lost) { this.lost = lost; for (const listener of listeners) listener(lost); },
    get listenerCount() { return listeners.size; },
  };
}

function fakeGraphics() {
  const graphics = { textures: [], disposed: 0 };
  graphics.createTexture = (image, pma) => {
    const texture = { image, pma, disposed: false, setFilters() {}, setWraps() {}, getImage: () => image,
      dispose() { this.disposed = true; } };
    graphics.textures.push(texture);
    return texture;
  };
  graphics.dispose = () => { graphics.disposed += 1; };
  return graphics;
}

async function realBundle(SpineBundleLoader, AssetLoadQueue, overrides = {}) {
  const loader = new SpineBundleLoader({ queue: new AssetLoadQueue({ scheduler: timers }), transport: fakeTransport(), assets });
  const { bundle } = await loader.load(DESCRIPTOR).result;
  return { ...bundle, ...overrides };
}

async function checkScene(spine, SpineScene, SKELETAL_SCENE_METHODS, bundle) {
  const create = (overrides = {}) => {
    const surface = overrides.surface ?? fakeSurface();
    const graphics = fakeGraphics();
    const created = SpineScene.create({ spine, bundle: overrides.bundle ?? bundle, surface, graphics,
      runtimeVersion: overrides.runtimeVersion ?? "4.3.13" });
    return { ...created, surface, graphics };
  };
  for (const method of SKELETAL_SCENE_METHODS) {
    assert.equal(typeof SpineScene.prototype[method], "function", `SpineScene implements ${method}`);
  }
  assert.equal(create({ runtimeVersion: "4.2.120" }).reason, "version-mismatch");
  assert.equal(create({ bundle: { ...bundle, skin: "rod-9" } }).reason, "skin-missing");
  assert.equal(create({ bundle: { ...bundle, pages: new Map() } }).reason, "page-missing");
  assert.equal(create({ surface: fakeSurface({ maxTextureSize: 2048 }) }).reason, "texture-too-large");
  const invalid = create({ bundle: { ...bundle, skeleton: "{ not json" } });
  assert.equal(invalid.reason, "skeleton-invalid");
  assert(invalid.graphics.textures.every((texture) => texture.disposed), "a failed scene disposes its textures");

  // Spec 100 D3: mipmaps wherever the surface can build them; otherwise the atlas filter stays.
  const filters = [];
  const mipmappedGraphics = fakeGraphics();
  const plainCreate = mipmappedGraphics.createTexture;
  mipmappedGraphics.createTexture = (image, pma) => {
    const texture = plainCreate(image, pma);
    texture.setFilters = (min, mag) => filters.push([min, mag]);
    return texture;
  };
  mipmappedGraphics.canMipmap = (width, height) => width === 147 && height === 3844;
  const mipmapped = SpineScene.create({ spine, bundle, surface: fakeSurface(), graphics: mipmappedGraphics,
    runtimeVersion: "4.3.13" }).scene;
  assert.equal(mipmapped.isMipmapped(), true);
  assert.deepEqual(filters.at(-1), [spine.TextureFilter.MipMapLinearLinear, spine.TextureFilter.Linear],
    "the page is switched to trilinear mipmaps");
  mipmapped.dispose();

  const { scene, surface, graphics } = create();
  assert(scene, "the bamboo rod builds a scene");
  assert.equal(scene.isMipmapped(), false, "without mipmap support the atlas filter stays");
  assert.equal(graphics.textures.length, 1);
  assert.equal(graphics.textures[0].pma, false, "the page's straight alpha reaches the texture");
  for (const clip of ["rod_idle-2", "rod_idle-1--left", "rod_idle-1--right", "rod_fighting-1--left",
    "rod_fighting-1--front", "rod_fighting-1--right"]) {
    assert(scene.hasClip(clip), `${clip} exists`);
  }
  near(scene.clipDuration("rod_fighting-1--front"), 3.333333, 1e-5, "fight ramp duration");

  const point = { x: 0, y: 0 };
  scene.setPlacement(0, surface.height, 1);
  scene.update(0);
  assert(scene.getPoint("line-tip", point));
  near(point.x, 1.16, 0.01, "setup line-tip x");
  near(point.y, surface.height - 466.10, 0.01, "setup line-tip y (surface y down)");
  scene.setPlacement(100, 500, 0.5);
  scene.update(0);
  scene.getPoint("line-tip", point);
  near(point.x, 100 + 1.16 * 0.5, 0.01, "placed x");
  near(point.y, 500 - 466.10 * 0.5, 0.01, "placed y");

  scene.setPlacement(0, surface.height, 1);
  scene.setSampled(1, "rod_fighting-1--front", 1, 1);
  scene.update(0.016);
  scene.getPoint("line-tip", point);
  near(point.x, 1.23, 0.02, "full front bend x");
  near(surface.height - point.y, 325.83, 0.02, "full front bend height");
  const front = { ...point };
  // Front keys only scale, the sides only rotation, so front alpha 1 - |side| and side alpha |side| blend exactly.
  scene.setSampled(1, "rod_fighting-1--front", 1, 0);
  scene.setSampled(2, "rod_fighting-1--left", 1, 1);
  scene.update(0.016);
  scene.getPoint("line-tip", point);
  near(point.x, -93.68, 0.02, "full side weight is the pure left bend x");
  near(surface.height - point.y, 388.16, 0.02, "full side weight is the pure left bend height");
  scene.setSampled(1, "rod_fighting-1--front", 1, 0.5);
  scene.setSampled(2, "rod_fighting-1--left", 1, 0.5);
  scene.update(0.016);
  scene.getPoint("line-tip", point);
  assert(point.x < front.x && point.x > -93.68, "half side weight lies between front and left");
  // The critical clip plays additively as its change from its first frame: no jump at its start, a small tremble.
  scene.setSampled(1, "rod_fighting-1--front", 1, 0);
  scene.setSampled(2, "rod_fighting-1--left", 1, 1);
  scene.update(0);
  scene.getPoint("line-tip", point);
  const fullLeft = { x: point.x, y: point.y };
  scene.setLoop(3, "rod_fight--left-critical", 0, true);
  scene.update(0);
  scene.getPoint("line-tip", point);
  near(point.x, fullLeft.x, 1e-6, "the additive tremble starts at zero change (x)");
  near(point.y, fullLeft.y, 1e-6, "the additive tremble starts at zero change (y)");
  let largest = 0;
  for (let frame = 0; frame < 9; frame += 1) {
    scene.update(1 / 60);
    scene.getPoint("line-tip", point);
    largest = Math.max(largest, Math.hypot(point.x - fullLeft.x, point.y - fullLeft.y));
  }
  assert(largest > 0.05 && largest < 10, `the tremble moves the tip a little over the bend: ${largest} units`);
  scene.clearTrack(3, 0);
  scene.update(0);
  scene.getPoint("line-tip", point);
  near(point.x, fullLeft.x, 1e-6, "clearing the tremble returns to the bend");
  scene.setSampled(1, "rod_fighting-1--front", 0, 1);
  scene.setSampled(2, "rod_fighting-1--left", 0, 1);
  scene.update(0.016);
  scene.getPoint("line-tip", point);
  near(point.x, 1.16, 0.01, "zero bend is the setup pose again (no build-up between frames)");
  scene.clearTrack(1);
  scene.clearTrack(2);

  scene.setLoop(0, "rod_idle-2");
  scene.update(1.3333334);
  scene.getPoint("line-tip", point);
  assert(Math.abs(point.x - 1.16) > 0.05, "the idle clip moves the tip");
  const swayed = point.x;
  scene.setLoop(0, "rod_idle-2");
  scene.update(0);
  scene.getPoint("line-tip", point);
  near(point.x, swayed, 1e-9, "setting the same loop does not restart it");
  scene.setTrackTimeScale(0, 0);
  scene.update(1);
  scene.getPoint("line-tip", point);
  near(point.x, swayed, 1e-9, "time scale 0 holds the idle (reduced motion)");

  assert.equal(scene.setLoop(3, "rod_cast-1"), false);
  assert.deepEqual(scene.getMissingClips(), ["rod_cast-1"], "a missing clip is recorded, not thrown");
  assert(scene.getPoint("bone29", point), "a bone name is a point");
  assert(scene.getPoint("no-such-point", point), "an unknown point falls back to the deepest bone tip");

  const bounds = scene.getLocalBounds({});
  assert(bounds.x <= -93.68 && bounds.x + bounds.width >= 10 && bounds.y <= -2 && bounds.y + bounds.height >= 466,
    `bounds cover the setup pose and the full bends: ${JSON.stringify(bounds)}`);

  scene.dispose();
  scene.dispose();
  assert.equal(surface.listenerCount, 0, "dispose unsubscribes from the surface");
  assert(graphics.textures.every((texture) => texture.disposed), "dispose releases the page textures");
  assert.equal(graphics.disposed, 1);
}

async function checkTransport(BrowserAssetTransport) {
  const transport = new BrowserAssetTransport({
    fetchResource: async (url) => (url.includes("missing")
      ? { ok: false, status: 404 } : { ok: true, text: async () => (url.endsWith(".json") ? '{"a":1}' : "text") }),
    createImage: () => ({ src: "", decoding: "", decode: async () => {} }),
  });
  assert.equal(await transport.loadText("a.atlas"), "text");
  assert.deepEqual(await transport.loadJson("a.json"), { a: 1 });
  await assert.rejects(transport.loadText("missing.atlas"), /HTTP 404/u);
  const image = await transport.loadImage("a.webp");
  assert.equal(image.src, "a.webp");
  assert.equal(image.decoding, "async");
  assert.equal(await transport.loadImage("a.webp", { cancelled: true }), null, "a cancelled image is dropped");
  assert.equal(await transport.loadText("a.atlas", { cancelled: true }), null);
}

function checkSmoother(ScalarSmoother) {
  for (const fps of [30, 60, 144]) {
    const smoother = new ScalarSmoother({ timeConstantSec: 0.12 });
    const frames = Math.round(0.12 * fps);
    for (let frame = 0; frame < frames; frame += 1) smoother.step(1, 1 / fps);
    near(smoother.value, 1 - Math.exp(-frames / fps / 0.12), 1e-12, `exact approach at ${fps} fps`);
    near(smoother.value, 0.632, 0.06, `about 63 % after one time constant at ${fps} fps`);
  }
  const snap = new ScalarSmoother({ timeConstantSec: 0 });
  assert.equal(snap.step(0.7, 0.016), 0.7, "no time constant follows at once");
  assert.equal(snap.step(Number.NaN, 0.016), 0.7, "a non-finite target keeps the value");
  snap.reset(0.2);
  assert.equal(snap.value, 0.2);
}

function checkSetupPose(SpineSetupPoseReader, bundle) {
  const pose = bundle.staticPose;
  assert(pose, "the bundle carries the static setup pose");
  near(pose.bounds.x, -6.404347, 1e-6, "header bounds x");
  near(pose.bounds.height, 468.8626, 1e-6, "header bounds height");
  near(pose.linePoint.x, 1.16, 0.01, "setup line-tip x without the runtime");
  near(pose.linePoint.y, 466.10, 0.01, "setup line-tip y without the runtime");
  assert.deepEqual([pose.region.pageName, pose.region.name, pose.region.rotate, pose.region.width, pose.region.height],
    ["bamboo-rod-v1.webp", "bamboo_rod--1", 0, 143, 3840], "the one drawn region");
  const atlas = { pages: [{ name: "p.webp", regions: [{ name: "a", x: 0, y: 0, width: 4, height: 8, rotate: 0 }] }] };
  const json = (overrides = {}) => ({
    skeleton: { x: 0, y: 0, width: 4, height: 8 },
    bones: [{ name: "root" }, { name: "tip", parent: "root", y: 8, ...overrides.tip }],
    slots: overrides.slots ?? [{ name: "s", bone: "root", attachment: "a" }],
    skins: [{ name: "default", attachments: { s: { a: { type: "mesh" }, p: { type: "point", x: 1, y: 2 } } } }],
  });
  assert.deepEqual({ ...SpineSetupPoseReader.read(json(), atlas, { linePoint: "p" }).linePoint }, { x: 1, y: 2 },
    "a point attachment is a line point");
  assert.equal(SpineSetupPoseReader.read(json({ tip: { shearX: 5 } }), atlas, { linePoint: "tip" }).linePoint, null,
    "a sheared chain is not followed");
  const twoSlots = json({ slots: [{ name: "s", bone: "root", attachment: "a" }, { name: "s", bone: "root", attachment: "a" }] });
  assert.equal(SpineSetupPoseReader.read(twoSlots, atlas, {}).region, null, "two drawn slots have no single picture");
}

function checkResolver(RodAnimationStateResolver, config) {
  const resolver = new RodAnimationStateResolver();
  const out = resolver.createSnapshot();
  const input = (overrides) => ({ state: "waiting", stressRatio: 0.5, fishScreenX: 640, rodBaseX: 640, canvasWidth: 1000,
    windDirection: 0, rainMultiplier: 1, reducedMotion: false, ...overrides });
  for (const [wind, clip] of [[-1, config.windClips.left], [0, config.windClips.calm], [1, config.windClips.right]]) {
    resolver.resolve(input({ windDirection: wind }), config, out);
    assert.equal(out.idleClip, clip, `wind ${wind} plays ${clip}`);
    assert.equal(out.fighting, false);
    assert.equal(out.bendTarget, 0, "no bend outside the fight");
  }
  resolver.resolve(input({ reducedMotion: true }), config, out);
  assert.equal(out.idleTimeScale, 0, "reduced motion holds the idle");
  resolver.resolve(input({ rainMultiplier: 1.5 }), { ...config, windRainTimeScale: true }, out);
  assert.equal(out.idleTimeScale, 1.5, "rain speeds the sway only when enabled");
  resolver.resolve(input({ rainMultiplier: 1.5 }), config, out);
  assert.equal(out.idleTimeScale, 1);
  resolver.resolve(input({ state: "playing", fishScreenX: 640 - 350 * 0.5, tensionRatio: 1.4 }), config, out);
  assert.equal(out.fighting, true);
  assert.equal(out.sideClip, config.fightClips.left, "a fish left of the rod bends it left");
  near(out.side, -0.5, 1e-12, "side is the offset over sideRangeRatio of the width");
  near(out.frontAlpha + out.sideAlpha, 1, 1e-12, "front and side weights sum to one");
  assert.equal(out.bendTarget, 1, "the tension bar's fill is clamped to 0..1");
  resolver.resolve(input({ state: "playing", tensionRatio: 1, stressRatio: 0.25 }), { ...config, bendSource: "rodStress" }, out);
  assert.equal(out.bendTarget, 0.25, "bendSource rodStress follows the rod's own load");
  resolver.resolve(input({ state: "playing", fishScreenX: 5000 }), config, out);
  assert.deepEqual([out.sideClip, out.side, out.frontAlpha], [config.fightClips.right, 1, 0], "far right is the pure side");
  assert.equal(out.critical, false);
  resolver.resolve(input({ state: "playing", fishScreenX: 5000, critical: true }), config, out);
  assert.deepEqual([out.critical, out.criticalClip], [true, config.criticalClips.right], "critical on the fish's side");
  resolver.resolve(input({ state: "playing", fishScreenX: 0, critical: true }), config, out);
  assert.equal(out.criticalClip, config.criticalClips.left);
  resolver.resolve(input({ state: "waiting", critical: true }), config, out);
  assert.equal(out.critical, false, "no tremble outside the fight");
}

function recordingSurface() {
  const calls = [];
  const record = (name) => (...args) => calls.push([name, ...args]);
  return {
    calls,
    set fillStyle(value) { calls.push(["fillStyle", value]); },
    set strokeStyle(value) { calls.push(["strokeStyle", value]); },
    set lineWidth(value) { calls.push(["lineWidth", value]); },
    fillRect: record("fillRect"), save: record("save"), restore: record("restore"), beginPath: record("beginPath"),
    moveTo: record("moveTo"), quadraticCurveTo: record("quadraticCurveTo"), stroke: record("stroke"),
    translate: record("translate"), rotate: record("rotate"), drawImage: record("drawImage"),
  };
}

// TK-181: the rod is never a rectangle on a normal start: its start picture (first layer of the load plan) stands in the
// export's setup pose until the export arrives, at the same scale and line tip, so nothing jumps when it does.
async function checkStartPicture({ RodAnimationController, RodAnimationStateResolver, SpineSetupPoseReader, bundle, config,
  startPicture, surface }) {
  const pose = bundle.staticPose;
  assert.deepEqual({ ...startPicture.bounds }, { ...pose.bounds }, "the start picture's bounds are the export's (re-copy after a new export)");
  assert.deepEqual({ ...startPicture.linePoint }, { ...pose.linePoint }, "the start picture's line point is the export's");
  assert.equal(assets.entryOf(startPicture.asset).kind, "image");

  // The file is the export's atlas region turned upright, small enough for the first layer.
  const sharp = require(require.resolve("sharp", { paths: [ROOT_DIR] }));
  const file = path.join(ROOT_DIR, assets.pathOf(startPicture.asset));
  const { width, height } = await sharp(file).metadata();
  assert(Math.abs(width / height - pose.region.width / pose.region.height) < 0.002, "the picture has the region's proportion");
  // TK-250: the first layer shows the low copy (readyOn "low"); the owner's 3840 px picture follows after the first frame.
  const { ASSET_LOAD_PLAN } = await importSource("src/game/config/raw/assets/asset_load_plan.js");
  const plan = ASSET_LOAD_PLAN.layers[0].groups.find((group) => group.id === "rod-start");
  assert.equal(plan.readyOn, "low", "the first frame waits only for the start picture's low copy");
  const low = path.join(ROOT_DIR, assets.entryOf(startPicture.asset).low);
  assert(fs.statSync(low).size <= 20 * 1024, "the start picture's low copy is at most 20 KB");
  const alphaBars = async (input) => (await sharp(input).ensureAlpha().extractChannel(3).resize(1, 32, { fit: "fill" }).raw().toBuffer());
  const pagePath = path.join(ROOT_DIR, EXPORT_DIR, "bamboo-rod-v1.webp");
  const rotated = pose.region.rotate === 90;
  const upright = await sharp(pagePath).extract({ left: pose.region.x, top: pose.region.y,
    width: rotated ? pose.region.height : pose.region.width, height: rotated ? pose.region.width : pose.region.height })
    .rotate(rotated ? 90 : 0).toBuffer();
  const [picture, region] = [await alphaBars(file), await alphaBars(upright)];
  const difference = picture.reduce((sum, value, index) => sum + Math.abs(value - region[index]), 0) / picture.length;
  assert(difference < 6, `the picture matches the upright region along its length (mean difference ${difference})`);

  let image = null;
  const asked = [];
  let finish;
  const controller = new RodAnimationController({
    loadBundle: () => ({ release() {}, result: new Promise((resolve) => { finish = resolve; }) }),
    loadRuntime: async () => ({ available: false, runtime: null, reason: "not-needed" }),
    glSurface: surface, resolver: new RodAnimationStateResolver(), getConfig: () => config,
    readSetupPose: (json, atlas, descriptor) => SpineSetupPoseReader.read(json, atlas, descriptor),
    getStartImage: (id) => { asked.push(id); return image; },
  });
  const context = { dtSec: 1 / 60, state: "waiting", stressRatio: 0, fishScreenX: 640, baseX: 640, baseY: 800, canvasWidth: 1280,
    canvasHeight: 800, windDirection: 0, rainMultiplier: 1 };
  controller.setSkin({ ...DESCRIPTOR, startPicture });
  assert.equal(controller.advance(context).mode, "rectangle", "without the image (a failed load) the rectangle stays");
  assert.equal(asked.at(-1), startPicture.asset);
  image = { naturalWidth: width, naturalHeight: height };
  const before = { ...controller.advance(context) };
  assert.equal(before.mode, "static", "the start picture replaces the rectangle");
  assert.equal(before.image, image);
  assert.deepEqual({ ...before.region }, { x: 0, y: 0, width, height, rotate: 0 }, "the whole upright image is the region");
  const region1 = before.region;
  assert.equal(controller.advance(context).region, region1, "no new region object per frame");
  await Promise.resolve(); // Spec 166: the export loads once the Spine probe has answered.
  finish({ status: "ready", bundle });
  for (let index = 0; index < 8; index += 1) await Promise.resolve();
  const after = { ...controller.advance(context) };
  assert.equal(after.mode, "static");
  assert.notEqual(after.image, image, "the export's page replaces the start picture");
  for (const key of ["scale", "tipX", "tipY"]) near(after[key], before[key], 1e-9, `no jump in ${key} when the export arrives`);
  assert.deepEqual({ ...after.bounds }, { ...before.bounds }, "no jump in the bounds");
  controller.setSkin(null);
  assert.equal(controller.advance(context).mode, "rectangle", "no rod skin, no start picture");
  controller.dispose();
}

async function checkController({ RodAnimationController, RodAnimationStateResolver, SpineScene, SpineSetupPoseReader,
  spine, bundle, config }) {
  const surface = fakeSurface();
  const runtimeOutcome = { available: true, reason: null, runtime: { version: "4.3.13",
    createScene: (sceneBundle, glSurface) => SpineScene.create({ spine, bundle: sceneBundle, surface: glSurface,
      graphics: fakeGraphics(), runtimeVersion: "4.3.13" }) } };
  let runtime = runtimeOutcome;
  const loads = [];
  const controller = new RodAnimationController({
    loadBundle: (descriptor) => {
      const load = { descriptor, released: false, release() { this.released = true; } };
      load.result = Promise.resolve({ status: "ready", bundle });
      loads.push(load);
      return load;
    },
    loadRuntime: async () => runtime,
    glSurface: surface,
    resolver: new RodAnimationStateResolver(),
    getConfig: () => config,
    readSetupPose: (json, atlas, descriptor) => SpineSetupPoseReader.read(json, atlas, descriptor),
  });
  const context = (overrides = {}) => ({ dtSec: 1 / 60, state: "waiting", stressRatio: 0, fishScreenX: 640, baseX: 640,
    baseY: 800, canvasWidth: 1280, canvasHeight: 800, windDirection: 0, rainMultiplier: 1, ...overrides });
  const flush = async () => { for (let index = 0; index < 8; index += 1) await Promise.resolve(); };

  controller.setSkin(null);
  let anchor = controller.advance(context());
  assert.deepEqual([anchor.mode, anchor.tipX, anchor.tipY], ["rectangle", 640, 600], "no animated skin: today's rectangle top");

  const animation = { asset: DESCRIPTOR.asset, skin: "default", linePoint: "line-tip" };
  runtime = { available: false, runtime: null, reason: "import-failed" };
  controller.setSkin(animation);
  controller.setSkin({ ...animation });
  await Promise.resolve(); // Spec 166: the export loads once the Spine probe has answered.
  assert.equal(loads.length, 1, "the same descriptor does not reload");
  assert.equal(controller.advance(context()).mode, "rectangle", "the rectangle stays until the bundle is ready");
  await flush();
  anchor = controller.advance(context());
  assert.equal(anchor.mode, "static", "an unavailable runtime keeps the static picture");
  assert.equal(controller.getStatus().reason, "import-failed");
  const scale = (800 * config.heightRatio) / bundle.staticPose.bounds.height;
  near(anchor.tipX, 640 + 1.16 * scale, 0.01, "static tip x from the setup pose");
  near(anchor.tipY, 800 - 466.10 * scale, 0.01, "static tip y from the setup pose");
  const staticTip = { x: anchor.tipX, y: anchor.tipY };

  runtime = runtimeOutcome;
  controller.setSkin(null);
  assert.equal(loads[0].released, true, "a skin change releases the previous load");
  controller.setSkin(animation);
  await flush();
  anchor = controller.advance(context({ dtSec: 0 }));
  assert.equal(anchor.mode, "spine");
  near(anchor.tipX, staticTip.x, 0.02, "the Spine tip at rest matches the static tip x");
  near(anchor.tipY, staticTip.y, 0.02, "the Spine tip at rest matches the static tip y");
  // Spec 100 D3: at pixel ratio 2 the GL surface has twice the pixels, the tip and the copy stay in logical pixels.
  const logicalWidth = surface.width;
  const sharpAnchor = { ...controller.advance(context({ dtSec: 0, pixelRatio: 2 })) };
  near(sharpAnchor.tipX, staticTip.x, 0.02, "the tip is logical at pixel ratio 2 (x)");
  near(sharpAnchor.tipY, staticTip.y, 0.02, "the tip is logical at pixel ratio 2 (y)");
  assert(Math.abs(surface.width - 2 * logicalWidth) <= 2, `the GL surface doubles: ${logicalWidth} -> ${surface.width}`);
  near(sharpAnchor.destWidth * 2, surface.width, 1e-9, "the copy's destination is the surface size in logical pixels");
  assert.equal(controller.getStatus().pixelRatio, 2);
  anchor = controller.advance(context({ dtSec: 0 }));
  const originX = 640 - anchor.destX;
  const originY = 800 - anchor.destY;
  assert(originX > 0 && originX < surface.width && originY > 0 && originY <= surface.height,
    `the rod base lies inside the GL surface: origin ${originX},${originY} in ${surface.width}x${surface.height}`);
  for (let frame = 0; frame < 60; frame += 1) {
    anchor = controller.advance(context({ state: "playing", tensionRatio: 1, fishScreenX: 0 }));
  }
  assert(anchor.tipX < staticTip.x - 50 * scale, "a loaded rod bends toward a fish on its left");
  assert(controller.getStatus().bend > 0.99, "the bend reaches the load after many time constants");
  const bentX = anchor.tipX;
  for (let frame = 0; frame < 3; frame += 1) anchor = controller.advance(context());
  assert(anchor.tipX < staticTip.x && anchor.tipX > bentX, "after the fight the rod springs back on the same side");
  for (let frame = 0; frame < 120; frame += 1) anchor = controller.advance(context());
  near(controller.getStatus().bend, 0, 0.001, "the bend relaxes to zero");
  surface.lost = true;
  assert.equal(controller.advance(context()).mode, "static", "a lost context shows the static picture");
  surface.lost = false;
  controller.setSpineEnabled(false);
  assert.equal(controller.advance(context()).mode, "static", "the DEV switch shows the static picture");
  controller.setSpineEnabled(true);
  assert.equal(controller.advance(context()).mode, "spine");
  checkDevPort(controller, context, staticTip, scale);
  checkCritical(controller, context);
  controller.setSkin(null);
  assert.equal(controller.advance(context()).mode, "rectangle", "removing the skin returns to the rectangle");
  controller.setSkin(animation);
  controller.setSkin(null);
  await flush();
  assert.equal(controller.advance(context()).mode, "rectangle", "a stale load does not come back");
  controller.dispose();
  controller.dispose();
}

// Critical load (the tackle STRESS bar shows): the side's tremble loop plays over the full bend; disabled, it does not.
function checkCritical(controller, context) {
  const fight = (critical, seconds = 1) => {
    let anchor = null;
    for (let frame = 0; frame < Math.round(seconds * 60); frame += 1) {
      anchor = controller.advance(context({ state: "playing", tensionRatio: 1, fishScreenX: 0, critical }));
    }
    return { x: anchor.tipX, y: anchor.tipY };
  };
  const calm = fight(false, 3);
  const trembling = fight(true, 0.5);
  const shift = Math.hypot(trembling.x - calm.x, trembling.y - calm.y);
  const back = fight(false, 0.5);
  near(back.x, calm.x, 0.01, "leaving critical mixes the tremble out");
  controller.setClipEnabled("rod_fight--left-critical", false);
  const disabled = fight(true, 0.5);
  near(disabled.x, calm.x, 0.01, "a disabled critical clip does not play");
  controller.setClipEnabled("rod_fight--left-critical", true);
  fight(false, 2);
  for (let frame = 0; frame < 120; frame += 1) controller.advance(context());
}

// The DevTools port (spec 099 Phase 4): clips with switches, bone setup edits (scene and static picture), export.
function checkDevPort(controller, context, staticTip, scale) {
  const clips = controller.getClips();
  assert.deepEqual(clips.map((clip) => clip.name), ["rod_fight--left-critical", "rod_fight--right-critical", "rod_fighting-1--front", "rod_fighting-1--left",
    "rod_fighting-1--right", "rod_idle-1--left", "rod_idle-1--right", "rod_idle-2"], "every clip of the skeleton");
  assert(clips.every((clip) => clip.enabled && clip.duration > 0));
  const advanceFor = (seconds) => {
    let anchor = null;
    for (let frame = 0; frame < Math.round(seconds * 60); frame += 1) anchor = controller.advance(context());
    return anchor;
  };
  let anchor = advanceFor(1.3);
  assert(Math.abs(anchor.tipX - staticTip.x) > 0.01, "the calm idle sways the tip");
  controller.setClipEnabled("rod_idle-2", false);
  assert.equal(controller.getClips().find((clip) => clip.name === "rod_idle-2").enabled, false);
  anchor = advanceFor(1.5);
  near(anchor.tipX, staticTip.x, 0.02, "a disabled idle leaves the setup pose");
  assert.deepEqual(controller.getStatus().missingClips, [], "a disabled clip is not reported as missing");
  controller.setClipEnabled("rod_idle-2", true);

  const rod = controller.getBones().find((bone) => bone.name === "rod");
  assert.deepEqual([rod.parent, rod.x, rod.y], ["root", 0, 0], "the rod bone's setup values");
  assert.equal(controller.setBoneSetup("no-such-bone", { x: 1 }), false);
  controller.setClipEnabled("rod_idle-2", false);
  advanceFor(1.5);
  assert(controller.setBoneSetup("rod", { x: 50 }));
  anchor = controller.advance(context({ dtSec: 0 }));
  near(anchor.tipX, staticTip.x + 50 * scale, 0.02, "a bone edit moves the Spine tip");
  controller.setSpineEnabled(false);
  near(controller.advance(context()).tipX, staticTip.x + 50 * scale, 0.02, "the static picture's line point follows");
  controller.setSpineEnabled(true);
  assert.deepEqual(Object.keys(controller.getBoneEdits()), ["rod"]);

  const original = JSON.parse(read(FILES.skeleton));
  let exported = controller.exportSkeleton();
  assert.equal(exported.fileName, "bamboo-rod-v1.json", "the export keeps the file's own name");
  const edited = JSON.parse(exported.text);
  assert.equal(edited.bones.find((bone) => bone.name === "rod").x, 50, "the edit is written into the bones entry");
  delete edited.bones.find((bone) => bone.name === "rod").x;
  assert.deepEqual(edited, original, "everything else in the file is unchanged");
  controller.setBoneSetup("rod", { x: 0 });
  exported = controller.exportSkeleton();
  assert.deepEqual(JSON.parse(exported.text), original, "default values are omitted, as Spine writes them");
  controller.setClipEnabled("rod_idle-2", true);
}

function checkRenderModel({ FishingEquipmentRenderModelBuilder, RodAnimationController, RodAnimationStateResolver,
  RodLineRenderer, RodStaticRenderer, config }) {
  const controller = new RodAnimationController({
    loadBundle: () => ({ result: new Promise(() => {}), release() {} }), loadRuntime: async () => ({ available: false }),
    glSurface: fakeSurface(), resolver: new RodAnimationStateResolver(), getConfig: () => config,
  });
  const gameConfig = { ui: { rod: { x: "center", yOffset: 12 }, line: { sagOffset: 60 } } };
  const builder = new FishingEquipmentRenderModelBuilder({
    projector: {}, canvasMetrics: { width: 1280, height: 800 }, clock: { now: 1000, delta: 16 }, config: gameConfig,
    getRodScreenX: () => 610.5, rodAnimation: controller, getWind: () => ({ direction: 1, rainMult: 1 }),
    getTimeOfDay: () => 12,
    floatPose: { advance: () => null }, floatRocking: { compute: () => ({ dx: 0, dy: 0, turnRad: 0 }) }, getWaterMetric: () => null,
  });
  const lineFrame = { renderRatio: 0.73, renderDrop: 4.5, straightFactor: 0.4 };
  const floatPosition = { x: 900.25, y: 333.5 };
  const anchor = builder.prepareRod({ state: "waiting", equipment: { rod: {} }, fightFrame: null, floatScreenX: 900.25 });
  assert.equal(anchor.tipY, 800 - 12 - 200, "the line frame's rod top equals today's base - 200");
  const target = {};
  builder.buildRodLine({ target, floatPosition, state: "waiting", tension: 0, lineFrame });
  // Today's formulas (before spec 099) for the same inputs.
  const rodBaseX = 610.5;
  const rodTopY = 800 - 12 - 200;
  const targetX = rodBaseX + (floatPosition.x - rodBaseX) * lineFrame.renderRatio;
  const targetY = rodTopY + (floatPosition.y - rodTopY) * lineFrame.renderRatio + lineFrame.renderDrop;
  const straightY = (rodTopY + targetY) / 2;
  const slackY = Math.max(rodTopY, targetY) + 60;
  assert.deepEqual(
    [target.rodMode, target.rodBaseX, target.rodTopY, target.rodWidth, target.rodHeight, target.lineStartX,
      target.lineStartY, target.targetX, target.targetY, target.controlX, target.controlY],
    ["rectangle", rodBaseX, rodTopY, 3, 200, rodBaseX, rodTopY, targetX, targetY, (rodBaseX + targetX) / 2,
      slackY + (straightY - slackY) * lineFrame.straightFactor],
    "without an animated skin the rod line model is bit for bit today's");

  const lineSurface = recordingSurface();
  new RodLineRenderer({ surface: lineSurface }).render({ ...target, lineVisible: true });
  assert.deepEqual(lineSurface.calls.find((call) => call[0] === "fillRect"), ["fillRect", rodBaseX - 1.5, rodTopY, 3, 200]);
  const spineLine = recordingSurface();
  new RodLineRenderer({ surface: spineLine }).render({ ...target, rodMode: "spine", lineStartX: 5, lineStartY: 6, lineVisible: true });
  assert(!spineLine.calls.some((call) => call[0] === "fillRect"), "no rectangle under a skinned rod");
  assert.deepEqual(spineLine.calls.find((call) => call[0] === "moveTo"), ["moveTo", 5, 6], "the line starts at the tip");

  const staticSurface = recordingSurface();
  const region = { x: 2, y: 2, width: 85, height: 2735, rotate: 90 };
  const bounds = { x: -6, y: -2, width: 16, height: 468 };
  new RodStaticRenderer({ surface: staticSurface }).render({ visible: true, rodMode: "static", rodImage: "img",
    rodRegion: region, rodBounds: bounds, rodScale: 0.5, rodBaseX: 100, rodBaseY: 700 });
  assert.deepEqual(staticSurface.calls.map((call) => call[0]), ["save", "translate", "rotate", "drawImage", "restore"]);
  assert.deepEqual(staticSurface.calls[1], ["translate", 100 + (-6 + 16) * 0.5, 700 - (466) * 0.5]);
  assert.deepEqual(staticSurface.calls[3], ["drawImage", "img", 2, 2, 2735, 85, 0, 0, 234, 8],
    "a 90 degree region is drawn from its rotated page footprint");

}

// Spec 107 D6, spec 170: the scene on spine-pixi-v8 (y down, a Pixi Spine view that owns the skeleton) gives the same
// line tip, bounds and bones as the scene's own skeleton on the same spine-core; the view is the scene's, updated by it.
async function checkPixiRuntime(spine, SpineScene, bundle) {
  const pixi = await importSource("vendor/pixi/8.22.0/pixi-scene.js");
  const { createPixiSpineRuntime } = await importSource("src/platform/browser/scene/pixi_spine_runtime.js");
  const { SceneSkeletalSurface } = await importSource("src/platform/browser/scene/scene_skeletal_surface.js");
  assert.throws(() => createPixiSpineRuntime({}), /requires pixi\.Spine/u);
  let onScene = true;
  let webglVersion = 2;
  const sceneSurface = new SceneSkeletalSurface({ drawsRod: () => onScene, getWebGLVersion: () => webglVersion });
  assert.deepEqual([sceneSurface.canvas, sceneSurface.isContextLost(), sceneSurface.ensureContext(),
    sceneSurface.canMipmap(2739, 89)], [undefined, false, true, true], "a coordinate space: no canvas, mipmaps on WebGL 2");
  onScene = false;
  assert.equal(sceneSurface.isContextLost(), true, "while the scene does not draw the rod the controller shows the static picture");
  webglVersion = 1;
  assert.deepEqual([sceneSurface.canMipmap(2739, 89), sceneSurface.canMipmap(256, 64)], [false, true]);
  webglVersion = null;
  assert.equal(sceneSurface.ensureContext(), false);
  assert.equal(createPixiSpineRuntime(pixi).createScene(bundle, sceneSurface).reason, "context-unavailable");
  sceneSurface.resize(120.2, 300.7);
  assert.deepEqual([sceneSurface.width, sceneSurface.height], [121, 301], "sized like the GL surface (whole pixels)");

  const views = { updated: 0, disposed: 0 };
  const pixiGraphics = { ...fakeGraphics(), yDown: true,
    createView: (data) => { const view = new pixi.Spine({ skeletonData: data, autoUpdate: false });
      return { view, skeleton: view.skeleton, state: view.state }; },
    viewUpdated: () => { views.updated += 1; },
    disposeView: (view) => { views.disposed += 1; view.destroy(); } };
  const onPixi = SpineScene.create({ spine: pixi, bundle, surface: fakeSurface(), graphics: pixiGraphics, runtimeVersion: "4.3.13" });
  const onPlain = SpineScene.create({ spine, bundle, surface: fakeSurface(), graphics: fakeGraphics(), runtimeVersion: "4.3.13" });
  assert(onPixi.scene && onPlain.scene, "the bamboo rod builds with and without a view");
  const view = onPixi.scene.getView();
  assert(view instanceof pixi.Spine, "the Pixi scene exposes its Spine display object");
  assert.equal(view.autoUpdate, false, "the view never runs its own update (Pixi's ticker is stopped anyway)");
  assert.equal(onPlain.scene.getView(), null, "without a view runtime the scene has no display object");
  const boundsA = onPixi.scene.getLocalBounds({});
  const boundsB = onPlain.scene.getLocalBounds({});
  for (const key of ["x", "y", "width", "height"]) {
    near(boundsA[key], boundsB[key], 1e-9, `bounds ${key} in skeleton units with y up from a y-down world`);
  }
  const steps = [
    () => {},
    (scene) => scene.setSampled(1, "rod_fighting-1--front", 0.8, 0.6),
    (scene) => scene.setSampled(2, "rod_fighting-1--left", 0.8, 0.4),
    (scene) => scene.setLoop(3, "rod_fight--left-critical", 0, true),
    (scene) => scene.setLoop(0, "rod_idle-2", 0.2),
  ];
  const a = { x: 0, y: 0 };
  const b = { x: 0, y: 0 };
  for (const step of steps) {
    for (const scene of [onPixi.scene, onPlain.scene]) {
      step(scene);
      scene.setPlacement(40, 520, 0.75);
      scene.update(1 / 30);
    }
    assert(onPixi.scene.getPoint("line-tip", a) && onPlain.scene.getPoint("line-tip", b));
    near(a.x, b.x, 1e-6, "line tip x with and without the view");
    near(a.y, b.y, 1e-6, "line tip y with and without the view (surface pixels, y down)");
    const bonesA = onPixi.scene.getBones();
    const bonesB = onPlain.scene.getBones();
    for (let index = 0; index < bonesB.length; index += 1) {
      near(bonesA[index].worldX, bonesB[index].worldX, 1e-6, `${bonesB[index].name} x`);
      near(bonesA[index].worldY, bonesB[index].worldY, 1e-6, `${bonesB[index].name} y`);
    }
  }
  assert.equal(views.updated, steps.length, "each update marks the view changed once");
  onPixi.scene.dispose();
  onPlain.scene.dispose();
  assert.equal(views.disposed, 1, "the view is destroyed with its scene");
}

// Spec 166: Spine decides what the rod loads. The export starts on its half-size page and the full page replaces it in
// the same texture; without Spine only the full start picture loads; a failed export asks for it too.
async function checkSpineLoadOrder({ SpineBundleLoader, AssetLoadQueue, SpineScene, spine, bundle, RodAnimationController,
  RodAnimationStateResolver, config, startPicture }) {
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const pageName = "bamboo-rod-v1.webp";
  const lowUrl = `${EXPORT_DIR}/bamboo-rod-v1--low.webp`;
  const fullUrl = `${EXPORT_DIR}/${pageName}`;
  const lowImage = (url) => ({ url, naturalWidth: 74, naturalHeight: 1922, width: 74, height: 1922 });
  const fullImage = (url) => ({ url, naturalWidth: 147, naturalHeight: 3844, width: 147, height: 3844 });
  const transport = () => {
    const fake = fakeTransport();
    fake.loadImage = async (url) => { fake.calls.push(url); return url === lowUrl ? lowImage(url) : fullImage(url); };
    return fake;
  };
  const queue = () => new AssetLoadQueue({ scheduler: timers, maxAttempts: 1 });

  // The loader: the half-size page first, upgrade() the full page through the same queue.
  const lowTransport = transport();
  const lowLoad = new SpineBundleLoader({ queue: queue(), transport: lowTransport, assets }).load(DESCRIPTOR, { pages: "low" });
  const lowResult = await lowLoad.result;
  assert.equal(lowResult.bundle.lowPages, true);
  assert.equal(lowResult.bundle.pages.get(pageName).url, lowUrl, "the bundle starts on the half-size page");
  assert(!lowTransport.calls.includes(fullUrl), "the full page is not loaded with the export");
  const upgraded = await lowLoad.upgrade();
  assert.equal(upgraded.status, "ready");
  assert.equal(upgraded.pages.get(pageName).url, fullUrl, "upgrade() brings the full page");
  const fullLoad = new SpineBundleLoader({ queue: queue(), transport: transport(), assets }).load(DESCRIPTOR);
  assert.equal((await fullLoad.result).bundle.lowPages, false, "pages full (an export without low copies): the full page at once");
  assert.deepEqual(await fullLoad.upgrade(), { status: "none" }, "nothing to upgrade");

  // The scene: the full page into the same texture; a wrong size or a runtime without replaceTexture keeps the copy.
  const replaced = [];
  const graphics = { ...fakeGraphics(), replaceTexture: (texture, image) => replaced.push([texture, image]) };
  const lowBundle = { ...bundle, pages: new Map([[pageName, lowImage(lowUrl)]]), lowPages: true };
  const scene = SpineScene.create({ spine, bundle: lowBundle, surface: fakeSurface(), graphics, runtimeVersion: "4.3.13" }).scene;
  assert.equal(scene.upgradePages(new Map([[pageName, lowImage(lowUrl)]])), false, "an image of another size is refused");
  assert.equal(scene.upgradePages(new Map([[pageName, fullImage(fullUrl)]])), true);
  assert.deepEqual(replaced.map(([texture, image]) => [texture === graphics.textures[0], image.url]), [[true, fullUrl]],
    "the page's own texture takes the full image");
  scene.dispose();
  const plain = SpineScene.create({ spine, bundle: lowBundle, surface: fakeSurface(), graphics: fakeGraphics(), runtimeVersion: "4.3.13" }).scene;
  assert.equal(plain.upgradePages(new Map([[pageName, fullImage(fullUrl)]])), false, "a runtime without texture replacement keeps its pages");
  plain.dispose();

  // The Pixi swap on Pixi's own classes: the same source takes the image, its size and every texture over it follow.
  const pixi = await importSource("vendor/pixi/8.22.0/pixi-scene.js");
  const { replacePixiPageTexture } = await importSource("src/platform/browser/scene/pixi_spine_runtime.js");
  const TextureSource = new pixi.Texture().source.constructor;
  const source = new TextureSource({ resource: lowImage(lowUrl), width: 74, height: 1922 });
  const spineTexture = pixi.SpineTexture.from(source);
  const pixiTexture = spineTexture.texture;
  const resized = [];
  source.on("resize", () => resized.push(source.pixelHeight));
  replacePixiPageTexture(spineTexture, fullImage(fullUrl));
  assert.deepEqual([source.resource.url, source.pixelWidth, source.pixelHeight, pixiTexture.frame.width, pixiTexture.frame.height],
    [fullUrl, 147, 3844, 147, 3844], "the source holds the full page and its texture's frame follows");
  assert.deepEqual(resized, [3844], "a resize, which Pixi's texture system answers with an upload at the new size");
  assert.equal(spineTexture.texture, pixiTexture, "the same texture objects: spine-pixi-v8's references stay valid");

  // The runtime probe: the one import, without the export's version.
  const { SpineRuntimeProvider } = await importSource("src/platform/browser/animation/spine_runtime_provider.js");
  const fakeModule = { createSpineRuntime: () => ({ version: "4.3.13", createScene() {} }) };
  assert.equal(await new SpineRuntimeProvider({ importModule: async () => fakeModule }).probe(), true);
  assert.equal(await new SpineRuntimeProvider({ importModule: async () => { throw new Error("no scene"); } }).probe(), false);

  // The controller's order.
  const context = { dtSec: 1 / 60, state: "waiting", stressRatio: 0, fishScreenX: 640, baseX: 640, baseY: 800, canvasWidth: 1280,
    canvasHeight: 800, windDirection: 0, rainMultiplier: 1 };
  const make = ({ available, outcome = null, runtime = { available: false, runtime: null, reason: "version-mismatch" } }) => {
    const calls = { bundles: 0, statics: [], finishUpgrade: null };
    const controller = new RodAnimationController({
      loadBundle: () => {
        calls.bundles += 1;
        return {
          result: Promise.resolve(outcome ?? { status: "ready", bundle: lowBundle }),
          upgrade: () => new Promise((resolve) => {
            calls.finishUpgrade = () => resolve({ status: "ready", pages: new Map([[pageName, fullImage(fullUrl)]]) });
          }),
          release() {},
        };
      },
      loadRuntime: async () => runtime,
      glSurface: fakeSurface(), resolver: new RodAnimationStateResolver(), getConfig: () => config,
      probeSpine: async () => available,
      requestStatic: (assetId) => calls.statics.push(assetId),
    });
    controller.setSkin({ ...DESCRIPTOR, startPicture });
    return { controller, calls };
  };
  const noSpine = make({ available: false });
  await flush();
  assert.equal(noSpine.calls.bundles, 0, "without Spine nothing of the export loads");
  assert.deepEqual(noSpine.calls.statics, [startPicture.asset], "only the full start picture is asked for");
  assert.equal(noSpine.controller.getStatus().reason, "spine-unavailable");
  const failed = make({ available: true, outcome: { status: "failed", reason: "page-failed" } });
  await flush(); await flush();
  assert.deepEqual(failed.calls.statics, [startPicture.asset], "an export that did not load asks for the full start picture");
  const withSpine = make({ available: true });
  await flush(); await flush(); await flush();
  assert.equal(withSpine.calls.bundles, 1, "with Spine the export loads");
  assert.deepEqual(withSpine.calls.statics, [], "the full start picture is never loaded with Spine");
  // Without the runtime (here an export of another line) the static picture comes from the page, scaled to the copy.
  const onCopy = withSpine.controller.advance(context);
  const region = bundle.staticPose.region;
  assert.equal(onCopy.mode, "static");
  assert.equal(onCopy.image.url, lowUrl);
  near(onCopy.region.width, region.width * 74 / 147, 1e-9, "the region scaled to the half-size page");
  near(onCopy.region.height, region.height * 1922 / 3844, 1e-9);
  withSpine.calls.finishUpgrade();
  await flush();
  const onFull = withSpine.controller.advance(context);
  assert.equal(onFull.image.url, fullUrl, "the full page replaces the copy");
  assert.equal(onFull.region, region, "the atlas's own region on the full page");
}

async function main() {
  const version = checkVendorManifest();
  const { AssetRegistry } = await importSource("src/engine/assets/asset_registry.js");
  const { ASSET_REGISTRY } = await importSource("src/game/config/generated/asset_registry.js");
  assets = new AssetRegistry({ ...ASSET_REGISTRY, "test.broken-atlas": { kind: "spine", json: FILES.skeleton,
    atlas: `${EXPORT_DIR}/broken.atlas`, textures: [], bytes: 0, sha256: "0", tags: [], label: "" } });
  assert.deepEqual({ ...assets.spineOf(DESCRIPTOR.asset), textures: undefined, lowTextures: undefined },
    { ...FILES, textures: undefined, lowTextures: undefined }, "the registry names the tracked rod export");
  assert.deepEqual(assets.spineOf(DESCRIPTOR.asset).lowTextures, [`${EXPORT_DIR}/bamboo-rod-v1--low.webp`],
    "the export's half-size page (spec 166)");
  // Spec 193: dual-atlas Spine export (-l.atlas -> -h.atlas) in assets/items/.
  const maskSpine = assets.spineOf("items.gas-masks.gas-mask--1.gasmask--1");
  assert.equal(maskSpine.lowAtlas, "assets/items/gas-masks/gas-mask--1/gasmask--1-l.atlas", "dual-atlas exposes -l.atlas");
  assert.deepEqual(maskSpine.lowTextures, ["assets/items/gas-masks/gas-mask--1/gasmask--1-l.webp"], "dual-atlas exposes -l.webp");
  assert.equal(maskSpine.atlas, "assets/items/gas-masks/gas-mask--1/gasmask--1-h.atlas", "dual-atlas exposes -h.atlas");
  assert.deepEqual(maskSpine.textures, ["assets/items/gas-masks/gas-mask--1/gasmask--1-h.webp"], "dual-atlas exposes -h.webp");
  const spine = await importSource("vendor/pixi/8.22.0/pixi-scene.js");
  const { SpineAtlasTextReader } = await importSource("src/platform/browser/animation/spine_atlas_text_reader.js");
  const { SpineBundleLoader } = await importSource("src/platform/browser/animation/spine_bundle_loader.js");
  const { SpineScene } = await importSource("src/platform/browser/animation/spine_scene.js");
  const { createSpineRuntime } = await importSource("src/platform/browser/scene/pixi_runtime_module.js");
  const { BrowserAssetTransport } = await importSource("src/platform/browser/assets/browser_asset_transport.js");
  const { AssetLoadQueue } = await importSource("src/engine/assets/asset_load_queue.js");
  const { ScalarSmoother } = await importSource("src/engine/animation/scalar_smoother.js");
  const { SKELETAL_SCENE_METHODS } = await importSource("src/engine/animation/skeletal_scene_contract.js");

  const runtime = createSpineRuntime();
  assert.equal(runtime.version, version, "the runtime module reports the manifest version");
  const bundle = await realBundle(SpineBundleLoader, AssetLoadQueue);
  assert.equal(runtime.createScene(bundle, { ensureContext: () => false }).reason, "context-unavailable");
  checkAtlasReader(SpineAtlasTextReader);
  await checkBundleLoader(SpineBundleLoader, AssetLoadQueue);
  await checkScene(spine, SpineScene, SKELETAL_SCENE_METHODS, bundle);
  await checkPixiRuntime(spine, SpineScene, bundle);
  await checkTransport(BrowserAssetTransport);
  checkSmoother(ScalarSmoother);

  const { SpineSetupPoseReader } = await importSource("src/platform/browser/animation/spine_setup_pose_reader.js");
  const { RodAnimationStateResolver } = await importSource("src/game/presentation/fishing/rod_animation_state_resolver.js");
  const { RodAnimationController } = await importSource("src/game/presentation/fishing/rod_animation_controller.js");
  const { RodLineRenderer } = await importSource("src/game/presentation/fishing/rod_line_renderer.js");
  const { RodStaticRenderer } = await importSource("src/game/presentation/fishing/rod_static_renderer.js");
  const { FishingEquipmentRenderModelBuilder } =
    await importSource("src/game/presentation/fishing/fishing_equipment_render_model_builder.js");
  const { CONFIG } = await importSource("src/game/config/runtime/game_config.js");
  const { ITEM_DB } = await importSource("src/game/config/raw/items/item_database.js");
  const config = CONFIG.ui.rod.spine;
  const { startPicture, ...skinExport } = ITEM_DB.rods.rod_test_float.skin.animation;
  assert.deepEqual(skinExport, { ...DESCRIPTOR }, "the bamboo rod skin names the tracked export");
  const { TackleStressBarVisibility } = await importSource("src/game/presentation/hud/tackle_stress_bar_visibility.js");
  // The HUD rule before it was shared: stressRatio > 0 || tension >= (breakThreshold || 100) - 0.1.
  for (const [stressRatio, tension, breakThreshold, visible] of [[0, 50, 100, false], [0.01, 0, 100, true],
    [0, 99.9, 100, true], [0, 99.89, 100, false], [0, 99.9, undefined, true], [0, 79.9, 80, true]]) {
    assert.equal(TackleStressBarVisibility.isVisible({ stressRatio, tension, breakThreshold }), visible,
      `STRESS bar for stress ${stressRatio}, tension ${tension}, threshold ${breakThreshold}`);
  }
  for (const clip of Object.values(config.criticalClips)) assert(bundle.skeleton.animations[clip], `${clip} is in the export`);
  checkSetupPose(SpineSetupPoseReader, bundle);
  checkResolver(RodAnimationStateResolver, config);
  await checkController({ RodAnimationController, RodAnimationStateResolver, SpineScene, SpineSetupPoseReader, spine,
    bundle, config });
  await checkStartPicture({ RodAnimationController, RodAnimationStateResolver, SpineSetupPoseReader, bundle, config,
    startPicture, surface: fakeSurface() });
  await checkSpineLoadOrder({ SpineBundleLoader, AssetLoadQueue, SpineScene, spine, bundle, RodAnimationController,
    RodAnimationStateResolver, config, startPicture });
  checkRenderModel({ FishingEquipmentRenderModelBuilder, RodAnimationController, RodAnimationStateResolver,
    RodLineRenderer, RodStaticRenderer, config });
  // Spec 193 D1/D6 (TK-430): Canvas 2D Spine assembly preview for gasmask--1.json + -l/-h progressive atlases.
  {
    const { SpineStaticQuadComposer } = await importSource("src/platform/browser/animation/spine_static_quad_composer.js");
    const { SpineAssemblyPreviewRenderer } = await importSource("src/platform/browser/animation/spine_assembly_preview_renderer.js");
    const maskDef = ITEM_DB.gasMasks.gas_mask_basic;
    const coalDef = ITEM_DB.gasFilters.gas_filter_coal;
    const titanDef = ITEM_DB.gasFilters.gas_filter_titan;
    const skeleton = JSON.parse(read("assets/items/gas-masks/gas-mask--1/gasmask--1.json"));
    const lowAtlas = SpineAtlasTextReader.read(read("assets/items/gas-masks/gas-mask--1/gasmask--1-l.atlas"));
    const highAtlas = SpineAtlasTextReader.read(read("assets/items/gas-masks/gas-mask--1/gasmask--1-h.atlas"));
    const bounds = SpineStaticQuadComposer.measureAllBounds(skeleton);
    assert(bounds && bounds.width > 1200 && bounds.height > 1200, "union bounds cover mask and both side filter ports");
    const emptyDraws = SpineStaticQuadComposer.resolveDraws({ skeleton, atlas: highAtlas });
    assert.deepEqual(emptyDraws.map((d) => d.slotName), ["gasmask--1"], "without filters only the base mask draws");
    const bothSlots = SpineAssemblyPreviewRenderer.resolveActiveSlots(maskDef.skin.assembly, [
      { slotId: "filter", slotIndex: 0, item: coalDef },
      { slotId: "filter", slotIndex: 1, item: titanDef },
    ]);
    assert.deepEqual([...bothSlots].sort(), ["filter--1-ecip", "filter--3-ecip-right"],
      "slot 0 enables left attachment, slot 1 enables -right attachment");
    for (const atlas of [lowAtlas, highAtlas]) {
      const draws = SpineStaticQuadComposer.resolveDraws({ skeleton, atlas, extraVisibleSlots: bothSlots });
      assert.equal(draws[0].slotName, "gasmask--1", "mask draws behind filters");
      assert.deepEqual(draws.map((d) => d.slotName).sort(), ["filter--1-ecip", "filter--3-ecip-right", "gasmask--1"]);
      const leftDraw = draws.find((d) => d.slotName === "filter--1-ecip");
      const rightDraw = draws.find((d) => d.slotName === "filter--3-ecip-right");
      assert(leftDraw.p00[0] < 0 && leftDraw.p10[0] > leftDraw.p00[0], "left filter sits on negative X, upright");
      assert(rightDraw.p00[0] > 0 && rightDraw.p10[0] < rightDraw.p00[0], "right filter sits on positive X, horizontally mirrored");
    }
    // Progressive -l -> -h mount, cache reuse on re-mount, and clean dispose.
    const drawOps = [];
    const makeCtx = () => ({
      clearRect: () => {},
      save: () => {},
      restore: () => {},
      translate: () => {},
      scale: () => {},
      transform: () => {},
      drawImage: (img, sx, sy, sw, sh) => drawOps.push({ url: img.url, sx, sy, sw, sh }),
    });
    const makeNode = (tag) => {
      const classes = new Set();
      return {
        tag,
        className: "",
        dataset: {},
        children: [],
        classList: { add: (c) => classes.add(c), contains: (c) => classes.has(c) },
        setAttribute: () => {},
        appendChild(child) { this.children.push(child); return child; },
        getContext: tag === "canvas" ? makeCtx : undefined,
      };
    };
    const fakeDoc = { createElement: (tag) => makeNode(tag) };
    const makeCard = () => {
      const card = makeNode("button");
      card.ownerDocument = fakeDoc;
      const content = makeNode("span");
      content.className = "inventory-item-card__content";
      const visual = makeNode("span");
      visual.className = "inventory-item-card__visual";
      content.appendChild(visual);
      card.appendChild(content);
      card.querySelector = (sel) => (sel === ".inventory-item-card__visual" ? visual : null);
      return { card, visual };
    };
    let resolveUpgrade = null;
    let loadCalls = 0;
    const flushMicrotasks = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };
    const preview = new SpineAssemblyPreviewRenderer({
      windowRef: { devicePixelRatio: 2, document: fakeDoc },
      spineLoader: {
        load() {
          loadCalls += 1;
          return {
            result: Promise.resolve({
              status: "ready",
              bundle: { skeleton, atlas: lowAtlas, pages: new Map([["gasmask--1-l.webp", { url: "low" }]]), lowPages: true },
            }),
            upgrade: () => new Promise((resolve) => { resolveUpgrade = resolve; }),
            release: () => {},
          };
        },
      },
    });
    const first = makeCard();
    assert.equal(preview.supports(maskDef), true);
    assert.equal(preview.mount(first.card, { rootItem: maskDef, sockets: [{ slotId: "filter", slotIndex: 0, item: coalDef }] }), true);
    await flushMicrotasks();
    assert.equal(first.visual.classList.contains("inventory-item-card__visual--spine-ready"), true, "ready on -l");
    assert.equal(first.visual.children[0].dataset.spineQuality, "low");
    assert.equal(first.visual.children[0].width, 360, "TK-431: -l preview paints at native 360px");
    assert.equal(drawOps.filter((op) => op.url === "low").length, 2, "mask + left filter drawn from -l");
    resolveUpgrade({ status: "ready", atlas: highAtlas, pages: new Map([["gasmask--1-h.webp", { url: "high" }]]) });
    await flushMicrotasks();
    assert.equal(first.visual.children[0].dataset.spineQuality, "full", "upgraded to -h in place");
    assert.equal(first.visual.children[0].width, 720, "TK-431: -h preview upgrades canvas to 720px (1:1 with -h atlas)");
    assert.equal(drawOps.filter((op) => op.url === "high").length, 2, "mask + left filter redrawn from -h");
    // Re-mounting with 2 filters draws synchronously from cache without a second load call.
    const second = makeCard();
    preview.mount(second.card, { rootItem: maskDef, sockets: [
      { slotId: "filter", slotIndex: 0, item: coalDef },
      { slotId: "filter", slotIndex: 1, item: titanDef },
    ] });
    assert.equal(loadCalls, 1, "cached bundle reused without reloading");
    assert.equal(second.visual.children[0].dataset.spineQuality, "full");
    assert.equal(second.visual.children[0].width, 720, "TK-431: cached -h preview opens directly at 720px");
    assert.equal(drawOps.filter((op) => op.url === "high").length, 5, "mask + both filters drawn synchronously (+3)");
    preview.dispose();

    // TK-430.1 & TK-431: SpineAssemblyThumbnailCache shares ONE offscreen canvas (360px on -l -> 512px on -h)
    // and exports lossless PNG via toBlob + ObjectURL (revoking replaced/disposed URLs) with PNG dataURL fallback.
    const { SpineAssemblyThumbnailCache } = await importSource("src/platform/browser/animation/spine_assembly_thumbnail_cache.js");
    let thumbCanvasCount = 0;
    let thumbLoadCalls = 0;
    let resolveThumbUpgrade = null;
    const thumbOps = [];
    const blobCalls = [];
    const canvasSizes = [];
    const createdUrls = [];
    const revokedUrls = [];
    const fakeUrlApi = {
      createObjectURL: (blob) => {
        const url = `blob:thumb-${createdUrls.length + 1}-${blob.tag}`;
        createdUrls.push(url);
        return url;
      },
      revokeObjectURL: (url) => { revokedUrls.push(url); },
    };
    const thumbDoc = {
      createElement(tag) {
        assert.equal(tag, "canvas");
        thumbCanvasCount += 1;
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => ({
            clearRect: () => {},
            save: () => {},
            restore: () => {},
            translate: () => {},
            scale: () => {},
            transform: () => {},
            drawImage: (img) => thumbOps.push(img.url),
          }),
          toBlob: (cb, mime) => {
            blobCalls.push(mime);
            canvasSizes.push(canvas.width);
            const tag = `${thumbOps.at(-1)}_${canvas.width}`;
            Promise.resolve().then(() => cb({ mime, tag }));
          },
          toDataURL: (mime) => `data:${mime};base64,${thumbOps.at(-1)}_${canvas.width}`,
        };
        return canvas;
      },
    };
    const thumbs = new SpineAssemblyThumbnailCache({
      documentRef: thumbDoc,
      urlRef: fakeUrlApi,
      spineLoader: {
        load() {
          thumbLoadCalls += 1;
          return {
            result: Promise.resolve({
              status: "ready",
              bundle: { skeleton, atlas: lowAtlas, pages: new Map([["gasmask--1-l.webp", { url: "low" }]]), lowPages: true },
            }),
            upgrade: () => new Promise((resolve) => { resolveThumbUpgrade = resolve; }),
            release: () => {},
          };
        },
      },
    });
    const bareMask = { ...maskDef, attachments: [{ kind: "filter", slotIndex: 0, empty: true }] };
    const bareImg = { src: "static.webp" };
    assert.equal(thumbs.bind(bareImg, bareMask), false, "mask without filters keeps static image without Spine work");
    assert.equal(thumbLoadCalls, 0);
    const equippedMask = {
      ...maskDef,
      attachments: [
        { kind: "filter", slotIndex: 0, empty: false, spineAttachment: coalDef.spineAttachment },
        { kind: "filter", slotIndex: 1, empty: false, spineAttachment: titanDef.spineAttachment },
      ],
    };
    const cardImg1 = { src: "static.webp" };
    const cardImg2 = { src: "static.webp" };
    assert.equal(thumbs.bind(cardImg1, equippedMask), true);
    assert.equal(thumbs.bind(cardImg2, equippedMask), true);
    await flushMicrotasks();
    assert.equal(thumbLoadCalls, 1, "one Spine load serves all cards");
    assert.equal(thumbCanvasCount, 1, "one shared offscreen canvas serves all cards");
    assert.equal(cardImg1.src, cardImg2.src, "cards with identical filters share one cached ObjectURL");
    assert.equal(cardImg1.src, "blob:thumb-1-low_360", "TK-431: -l snapshot renders at 360px via lossless PNG ObjectURL");
    assert.deepEqual(blobCalls, ["image/png"], "TK-431: lossless image/png (no double lossy WebP compression)");
    assert.deepEqual(canvasSizes, [360], "TK-431: -l uses 360px canvas");
    resolveThumbUpgrade({ status: "ready", atlas: highAtlas, pages: new Map([["gasmask--1-h.webp", { url: "high" }]]) });
    // Card bound while -h bundle has landed and its async toBlob is still encoding still joins the -h encode.
    await Promise.resolve();
    const midUpgradeImg = { src: "static.webp", isConnected: true };
    assert.equal(thumbs.bind(midUpgradeImg, equippedMask), true);
    await flushMicrotasks();
    assert.equal(cardImg1.src, cardImg2.src, "both cards upgrade to the same -h ObjectURL");
    assert.equal(midUpgradeImg.src, cardImg1.src, "TK-431: card bound mid-encode joins the -h ObjectURL before -l is revoked");
    assert.equal(cardImg1.src, "blob:thumb-2-high_512", "TK-431: -h snapshot upgrades to 512px lossless PNG ObjectURL");
    assert.deepEqual(blobCalls, ["image/png", "image/png"], "one -l and one -h encode");
    assert.deepEqual(canvasSizes, [360, 512], "TK-431: -l 360px -> -h 512px");
    assert.deepEqual(revokedUrls, ["blob:thumb-1-low_360"], "TK-431: replaced -l ObjectURL is revoked after -h replaces it");
    const opsBeforeCacheHit = thumbOps.length;
    const cardImg3 = { src: "static.webp" };
    assert.equal(thumbs.bind(cardImg3, equippedMask), true);
    assert.equal(cardImg3.src, cardImg1.src, "later cards reuse cached -h snapshot synchronously");
    assert.equal(thumbOps.length, opsBeforeCacheHit, "zero redraw on cache hit");
    thumbs.dispose();
    assert.deepEqual(revokedUrls, ["blob:thumb-1-low_360", "blob:thumb-2-high_512"], "TK-431: dispose revokes all remaining ObjectURLs");

    // TK-431: fallback without toBlob uses lossless image/png DataURL (never lossy webp).
    const dataUrlOnlyDoc = {
      createElement() {
        const canvas = {
          width: 0, height: 0,
          getContext: () => ({ clearRect() {}, save() {}, restore() {}, translate() {}, scale() {}, transform() {}, drawImage() {} }),
          toDataURL: (mime) => `data:${mime};base64,fallback_${canvas.width}`,
        };
        return canvas;
      },
    };
    const fallbackThumbs = new SpineAssemblyThumbnailCache({
      documentRef: dataUrlOnlyDoc,
      spineLoader: {
        load: () => ({
          result: Promise.resolve({
            status: "ready",
            bundle: { skeleton, atlas: highAtlas, pages: new Map([["gasmask--1-h.webp", { url: "high" }]]), lowPages: false },
          }),
          upgrade: async () => ({ status: "none" }),
          release() {},
        }),
      },
    });
    const fbImg = { src: "static.webp", isConnected: true };
    fallbackThumbs.bind(fbImg, equippedMask);
    await flushMicrotasks();
    assert.equal(fbImg.src, "data:image/png;base64,fallback_512", "TK-431: fallback uses lossless PNG at 512px");
    fallbackThumbs.dispose();

    // TK-430.2 (review): failed loads do not wedge preview/thumbnail caches (next attempt retries cleanly),
    // disconnected <img> waiters are skipped, and InventoryAssemblyEditorRenderer mounts Spine preview once per render.
    {
      let attempt = 0;
      const flakyLoader = {
        load() {
          attempt += 1;
          if (attempt === 1) {
            return { result: Promise.resolve({ status: "failed", reason: "page-failed" }), upgrade: async () => ({ status: "none" }), release() {} };
          }
          return {
            result: Promise.resolve({
              status: "ready",
              bundle: { skeleton, atlas: highAtlas, pages: new Map([["gasmask--1-h.webp", { url: "retry-high" }]]), lowPages: false },
            }),
            upgrade: async () => ({ status: "none" }),
            release() {},
          };
        },
      };
      const retryPreview = new SpineAssemblyPreviewRenderer({ windowRef: { devicePixelRatio: 1, document: fakeDoc }, spineLoader: flakyLoader });
      const failCard = makeCard();
      retryPreview.mount(failCard.card, { rootItem: maskDef, sockets: [] });
      await flushMicrotasks();
      assert.equal(failCard.visual.classList.contains("inventory-item-card__visual--spine-ready"), false, "failed load stays on static fallback");
      const retryCard = makeCard();
      retryPreview.mount(retryCard.card, { rootItem: maskDef, sockets: [] });
      await flushMicrotasks();
      assert.equal(attempt, 2, "failed load entry is evicted so next mount retries");
      assert.equal(retryCard.visual.classList.contains("inventory-item-card__visual--spine-ready"), true, "retry succeeds");
      retryPreview.dispose();

      // Thumbnail cache: retry after failed load + skip disconnected <img> waiters.
      let thumbAttempt = 0;
      const flakyThumbLoader = {
        load() {
          thumbAttempt += 1;
          if (thumbAttempt === 1) {
            return { result: Promise.resolve({ status: "failed", reason: "page-failed" }), upgrade: async () => ({ status: "none" }), release() {} };
          }
          return {
            result: Promise.resolve({
              status: "ready",
              bundle: { skeleton, atlas: highAtlas, pages: new Map([["gasmask--1-h.webp", { url: "thumb-retry" }]]), lowPages: false },
            }),
            upgrade: async () => ({ status: "none" }),
            release() {},
          };
        },
      };
      const retryThumbs = new SpineAssemblyThumbnailCache({ documentRef: thumbDoc, urlRef: fakeUrlApi, spineLoader: flakyThumbLoader });
      const failedImg = { src: "static.webp", isConnected: true };
      retryThumbs.bind(failedImg, equippedMask);
      await flushMicrotasks();
      assert.equal(failedImg.src, "static.webp", "failed load keeps static image");
      const detachedImg = { src: "static.webp", isConnected: false };
      const liveImg = { src: "static.webp", isConnected: true };
      retryThumbs.bind(detachedImg, equippedMask);
      retryThumbs.bind(liveImg, equippedMask);
      await flushMicrotasks();
      assert.equal(thumbAttempt, 2, "thumbnail cache retries after failed load");
      assert.equal(detachedImg.src, "static.webp", "disconnected <img> waiter is skipped");
      assert(liveImg.src.startsWith("blob:thumb-"), "connected <img> receives retried lossless ObjectURL snapshot");
      retryThumbs.dispose();

      // InventoryAssemblyEditorRenderer: mounts assemblyPreviewRenderer ONCE per render (not twice via #renderRootVisual + onTabSelect).
      const { InventoryAssemblyEditorRenderer } = await importSource("src/game/presentation/inventory/inventory_assembly_editor_renderer.js");
      let mountCount = 0;
      const makeDomEl = (tag) => {
        const classes = new Set();
        const el = {
          tag, className: "", children: [], style: {}, dataset: {},
          classList: { add: (c) => classes.add(c), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
          setAttribute: () => {}, addEventListener: () => {},
          append(...nodes) { for (const n of nodes) if (n) this.children.push(n); },
          appendChild(n) { if (n) this.children.push(n); return n; },
          replaceChildren(...nodes) { this.children = nodes.filter(Boolean); },
        };
        return el;
      };
      const editorDom = {
        element: (tag) => makeDomEl(tag),
        button: () => makeDomEl("button"),
        replaceChildren: (host, ...nodes) => host.replaceChildren(...nodes),
      };
      const editor = new InventoryAssemblyEditorRenderer({
        domFactory: editorDom,
        itemRenderer: { renderItem: () => makeDomEl("button") },
        parametersRenderer: { hasParameters: () => true, update: () => {} },
        rodRemovalRenderer: { render: () => makeDomEl("div") },
        tabsRenderer: {
          resetView: () => {},
          items: () => [],
          render: (model, { onTabSelect }) => {
            onTabSelect?.({ kind: "root", item: model.root });
            return makeDomEl("section");
          },
        },
        assemblyPreviewRenderer: {
          supports: () => true,
          mount: () => { mountCount += 1; return true; },
          detach: () => {},
          dispose: () => {},
        },
      });
      editor.render({ root: maskDef, sockets: [] });
      assert.equal(mountCount, 1, "editor mounts Spine preview once per render (no duplicate canvas from #renderRootVisual)");
      editor.dispose();

      // InventoryItemCardRenderer.dispose() disposes its assemblyThumbnailBinder (covers custom assemblyRenderer callers).
      const { InventoryItemCardRenderer } = await importSource("src/game/presentation/inventory/inventory_item_card_renderer.js");
      let binderDisposed = 0;
      const cardRenderer = new InventoryItemCardRenderer({
        domFactory: editorDom,
        attachmentRenderer: { render: () => {} },
        assemblyThumbnailBinder: { bind: () => false, dispose: () => { binderDisposed += 1; } },
      });
      cardRenderer.dispose();
      assert.equal(binderDisposed, 1, "InventoryItemCardRenderer.dispose releases assemblyThumbnailBinder");

      // Shared SpineAssemblyBundleCache serves both thumbnail cache and editor preview with a single spineLoader.load call,
      // and clears waiters even when upgrade() fails.
      const { SpineAssemblyBundleCache } = await importSource("src/platform/browser/animation/spine_assembly_bundle_cache.js");
      let sharedLoads = 0;
      let rejectUpgrade = null;
      const sharedCache = new SpineAssemblyBundleCache({
        spineLoader: {
          load() {
            sharedLoads += 1;
            return {
              result: Promise.resolve({
                status: "ready",
                bundle: { skeleton, atlas: lowAtlas, pages: new Map([["gasmask--1-l.webp", { url: "shared-low" }]]), lowPages: true },
              }),
              upgrade: () => new Promise((resolve) => { rejectUpgrade = resolve; }),
              release() {},
            };
          },
        },
      });
      const sharedThumbs = new SpineAssemblyThumbnailCache({ bundleCache: sharedCache, documentRef: thumbDoc, urlRef: fakeUrlApi });
      const sharedPreview = new SpineAssemblyPreviewRenderer({ bundleCache: sharedCache, windowRef: { devicePixelRatio: 1, document: fakeDoc } });
      const sImg = { src: "static.webp", isConnected: true };
      const sCard = makeCard();
      sharedThumbs.bind(sImg, equippedMask);
      sharedPreview.mount(sCard.card, { rootItem: maskDef, sockets: [{ slotId: "filter", slotIndex: 0, item: coalDef }] });
      await flushMicrotasks();
      assert.equal(sharedLoads, 1, "shared bundleCache loads Spine bundle once for both thumbnail cache and editor preview");
      assert(sImg.src.startsWith("blob:thumb-"), "thumbnail painted from shared -l bundle");
      assert.equal(sCard.visual.classList.contains("inventory-item-card__visual--spine-ready"), true, "editor preview painted from shared -l bundle");
      rejectUpgrade({ status: "failed", reason: "page-failed" });
      await flushMicrotasks();
      assert.equal(sharedCache.get(maskDef.skin.assembly.animation.asset)?.quality, "low", "failed upgrade keeps working -l bundle");
      sharedPreview.dispose();
      sharedThumbs.dispose();
      sharedCache.dispose();
    }
  }
  console.log(`Spine rod passed: runtime ${version} (manifest, tracked export), atlas reader, bundle loading through the `
    + "queue (shared jobs, failures, release), scene from the real export (failures, placement, line-tip at setup and full "
    + "bends, side blend, idle loop and time scale, missing clips, bounds, dispose), the scene with a spine-pixi-v8 view "
    + "(y down, line tip, bounds and bones equal to the scene's own skeleton), the scene surface, "
    + "transport and frame-rate independent smoothing; setup pose without the runtime, pose resolver (wind, reduced "
    + "motion, rain, side weights), controller modes rectangle -> start picture -> static -> spine (unavailable runtime, context loss, "
    + "DEV static, stale loads, spring-back), static/Spine/line renderers and the bit-for-bit rod line model without a "
    + "skin; DEV port (clip list and switches, bone setup edits in the scene and the static picture, skeleton JSON "
    + "export with edits only); critical tremble while the tackle STRESS bar shows (shared HUD rule, side clip, mix out, "
    + "disabled clip).");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
