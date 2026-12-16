"use strict";

const assert = require("node:assert/strict");
const { SourceRuntime } = require("../../testing/core/source_runtime");

const runtime = new SourceRuntime();
const { WaterMetric } = runtime.importModule("src/game/domain/locations/water_metric.js");
const { IllustratedDepthProfile } = runtime.importModule("src/game/domain/locations/illustrated_depth_profile.js");
const { LocationWaterMetricResolver } = runtime.importModule(
  "src/game/domain/locations/location_water_metric_resolver.js");
const { LocationWaterMetricSource } = runtime.importModule(
  "src/game/domain/locations/location_water_metric_source.js");

// Test location: castable water 520..1160 virtual px, 50 px per metre (12.8 m uniform).
const LOCATION = Object.freeze({ pixelsPerMeter: 50, shoreY: 1160, topY: 520, centerX: 1280 });
const illustrated = (options) => WaterMetric.illustrated({ ...LOCATION, ...options });

// G-112: authored metres are exact, independent of the artistic tilt.
for (const tiltDegrees of [17, 30, 53, 90]) {
  const metric = illustrated({ maxMeters: 30, tiltDegrees, farScale: .3 });
  assert.equal(metric.topMeters, 30, 'G-112: 30 m stays exactly 30 m after angle edits');
  assert.equal(metric.yAtMeters(30), LOCATION.topY, 'G-112: the 30 m aim reaches the authored far edge');
}

// G-111/G-112: angle edits flatten surface markers without zooming X or changing metres.
function checkSimpleWaterProjection() {
  const point = {}, ground = {}, velocity = {}, restored = {}, shifted = {};
  const close = (a,b,message,tolerance=1e-7) => assert(Math.abs(a-b) <= tolerance * Math.max(1,Math.abs(b)),message);
  for (const tiltDegrees of [1,17,30,53,90]) for (const maxMeters of [.1,30,1000])
    for (const farScale of [.05,.3,1]) for (const lateralContraction of [false,true]) {
    const metric = illustrated({maxMeters,tiltDegrees,farScale,lateralContraction});
    assert.equal(metric.topMeters,maxMeters,'authored length is exact at every angle and far scale');
    assert.equal(metric.topY,LOCATION.topY,'full authored height is retained');
    assert.equal(metric.yAtMeters(maxMeters),LOCATION.topY,'far metres reach the upper edge');
    assert.equal(metric.pixelsPerMeterX(metric.shoreY),50,'near X keeps the original 50 px per metre');
    close(metric.surfaceScaleAt(metric.topY),farScale,'far size means exactly the chosen share of near size');
    close(metric.pixelsPerMeterY(metric.topY) / metric.pixelsPerMeterY(metric.shoreY),farScale,
      'far depth motion has the same configured compression');
    if(tiltDegrees===30)close(metric.surfaceSquashY,.5,'30 degrees gives half-height surface ellipses');
    if(tiltDegrees===90)assert.equal(metric.surfaceSquashY,1,'90 degrees makes surface areas circular');
    assert.equal(metric.pixelsPerMeter,50,'base engine/catalog units stay unchanged');
    for(const share of [-.1,0,.1,.5,.9,1,1.1]) {
      const depth=maxMeters*share;
      metric.toVirtual(2,depth,point);metric.toGround(point.x,point.y,ground);
      close(ground.x,2,'lateral inverse');close(ground.y,depth,'depth inverse');
      assert(Number.isFinite(point.x+point.y)&&metric.pixelsPerMeterY(point.y)>0&&metric.surfaceScaleAt(point.y)>0,
        'positive finite scales throughout and outside water');
      if(!lateralContraction)assert.equal(metric.pixelsPerMeterX(point.y),50,'parallel grid never changes its X unit');
      else close(metric.pixelsPerMeterX(point.y),50*metric.surfaceScaleAt(point.y),'contraction follows the surface size');
      if(share>0&&share<1) {
        metric.velocityFromBasePlane(point.x,point.y,30,-20,velocity);
        metric.velocityToBasePlane(point.x,point.y,velocity.x,velocity.y,restored);
        close(restored.x,30,'lateral velocity inverse');close(restored.y,-20,'depth velocity inverse');
        metric.toBasePlane(point.x,point.y,ground);
        const dt=1e-5;
        metric.fromBasePlane(ground.x+30*dt,ground.y-20*dt,shifted);
        metric.fromBasePlane(ground.x-30*dt,ground.y+20*dt,restored);
        close((shifted.x-restored.x)/(2*dt),velocity.x,'off-centre lateral derivative',1e-4);
        close((shifted.y-restored.y)/(2*dt),velocity.y,'depth derivative',1e-4);
      }
    }
  }
  const resolver=new LocationWaterMetricResolver({pixelsPerMeter:50});
  const bounds={left:0,right:2560,top:LOCATION.topY,bottom:LOCATION.shoreY};
  const metric=resolver.resolve(bounds,{maxMeters:30,farScale:.3,tiltDegrees:30});
  assert.equal(metric.lateralContraction,false,'omitted grid-width settings default off');
  assert.equal(resolver.resolve(bounds,{maxMeters:30,farScale:.3,tiltDegrees:30,linearShare:.9,cameraDistanceMeters:900}),metric,
    'retired camera and legacy-only fields cannot alter the metric');
  const {CONFIG}=runtime.importModule('src/game/config/runtime/game_config.js');
  assert.equal(CONFIG.locations.map.test.waterProjection.lateralContraction,false,'reset/default grid width is off');
  assert.equal(CONFIG.locations.map.test.waterProjection.farScale,.3,'the simple default is 30% at the far edge');
  const {CastingRenderFrameBuilder}=runtime.importModule('src/game/presentation/rendering/casting_render_frame_builder.js');
  const {GameRenderFrame}=runtime.importModule('src/game/presentation/rendering/game_render_frame.js');
  const projector={virtualToScreen:(x,y,out)=>{out.x=x;out.y=y;return out;},getScale:()=>1};
  const source={};
  for(const method of ['isAiming','getEquipment','getGameStateName','getCastDistance','getPowerAimVisual',
    'getAccuracyPreview','getBounds','getNow'])source[method]=()=>false;
  const builder=new CastingRenderFrameBuilder({projector,getWaterMetric:()=>metric,config:{},
    canvasMetrics:{width:2560,height:1440},hudStyleResolver:{resolveBarStyle:()=>({})},chumSource:source,labels:{}});
  const frame=new GameRenderFrame();
  for(const metres of [10,20,30]) {
    frame.reset();
    builder.buildInto({target:frame.casting,intent:{casting:{depthLimit:{visible:false},visible:true,zoneVisible:true,
      virtualBottomY:LOCATION.shoreY,maxDistance:metres*50,mode:'rod'}},clipRegions:[]});
    close(metric.metersFromShore(frame.casting.aimingZone.lineY),metres,
      'real 10/20/30 m aiming line agrees with calibrated metres');
  }
}
checkSimpleWaterProjection();

function checkGroundChumPersistence() {
  const { ChumService } = runtime.importModule("src/game/application/chum/chum_service.js");
  const metric = illustrated({ maxMeters: 30, tiltDegrees: 45, farScale: .3 });
  const cacheData = new Map();
  const cache = { get: (key, fallback) => cacheData.has(key) ? JSON.parse(cacheData.get(key)) : fallback,
    set: (key, value) => cacheData.set(key, JSON.stringify(value)) };
  const stats = { radius: 50, targetFishes: ["carp"], rampUpTimeMs: 1000,
    peakDurationMs: 1000, totalBonusTimeMs: 4000, minBonusDurationHours: .001, maxBonus: 2, minBonus: 1.2 };
  // Production shape: the catalog projection keeps a chum's stats in effectiveStats (spec 152).
  const config = { baits: { mix: { id: "mix", gameplayStats: stats, effectiveStats: stats } } };
  let gameMs = 0;
  const services = { cache, now: () => 0, rng: { next: () => .5 }, gameTime: { getGameMs: () => gameMs },
    devicePower: { consume: () => ({ hasBattery: true, percent: 100, empty: false }) } };
  const point = {};
  let metricReads = 0;
  const service = new ChumService("projection-test", config, () => (metricReads++, metric), services);
  metric.toVirtual(2, 10, point); service.deployBait(point.x, point.y, "mix");
  gameMs = 1000; service.update();
  assert.equal(service.getChumDataAt(point.x, point.y).bonus, 2, "the delivered centre receives the peak bonus");
  metric.toVirtual(2.1, 10, point); service.deployBait(point.x, point.y, "mix");
  assert.equal(service.getZones().length, 1, "nearby ground drops of one chum form one spot");
  const saved = cacheData.get("chum_active_projection-test");
  assert.deepEqual(Object.keys(JSON.parse(saved)[0]).sort(),
    ["baitId", "drops", "feedGameMs", "feedLoad", "id", "meanDropGameMs", "x", "y"], "the spot save shape");
  const reloaded = new ChumService("projection-test", config, () => (metricReads++, metric), services);
  gameMs = 2000; reloaded.update();
  const spot = reloaded.getZones()[0];
  assert.equal(reloaded.getChumDataAt(spot.x, spot.y).bonus, 2, "reload restores the same ground influence and timing");
  reloaded.saveToStorage(); assert.equal(cacheData.get("chum_active_projection-test"), saved, "reload/save preserves bytes");
  metric.toVirtual(-6, 20, point); reloaded.deployBait(point.x, point.y, "mix"); gameMs = 3000; reloaded.update();
  metricReads = 0; reloaded.getChumDataAt(point.x, point.y);
  assert.equal(metricReads, 1, "R5: one metric query per chum lookup, however many zones are delivered");
  gameMs = 20000; reloaded.update(); assert.equal(reloaded.getZones().length, 0, "expiry still removes persisted zones");
  service.dispose(); reloaded.dispose();
}
checkGroundChumPersistence();

function checkUniformMatchesPlainArithmetic() {
  const metric = new WaterMetric(LOCATION);
  assert.equal(metric.isUniform, true);
  let seed = 7;
  const next = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let index = 0; index < 500; index++) {
    const x1 = next() * 2560, y1 = 400 + next() * 900, x2 = next() * 2560, y2 = 400 + next() * 900;
    assert(Object.is(metric.distanceMeters(x1, y1, x2, y2), Math.hypot(x1 - x2, y1 - y2) / 50),
      "a uniform metric gives the plain pixel distance divided by pixelsPerMeter");
    assert(Object.is(metric.metersFromShore(y1), (1160 - y1) / 50));
    const meters = next() * 20;
    assert(Object.is(metric.yAtMeters(meters), 1160 - meters * 50));
    assert(Object.is(metric.distanceBasePixels(x1, y1, x2, y2), Math.hypot(x1 - x2, y1 - y2)),
      "uniform base pixels are the plain virtual pixel distance");
    assert(Object.is(metric.surfaceDistanceBasePixels(x1, y1, x2, y2), Math.hypot(x1 - x2, y1 - y2)),
      "uniform surface areas are plain circles");
    const basePixels = next() * 900;
    assert(Object.is(metric.yAtBasePixels(basePixels), 1160 - basePixels), "uniform base pixels map 1:1 to height");
    assert(Object.is(metric.virtualPixelsFromShore(basePixels), basePixels), "uniform base pixels are map pixels");
    const plane = { x: NaN, y: NaN };
    metric.toBasePlane(x1, y1, plane);
    assert(Object.is(plane.x, x1) && Object.is(plane.y, y1), "the uniform ground plane is the virtual plane");
    metric.fromBasePlane(x2, y2, plane);
    assert(Object.is(plane.x, x2) && Object.is(plane.y, y2), "the uniform ground plane maps back 1:1");
    metric.velocityToBasePlane(x1, y1, x2, y2, plane);
    assert(Object.is(plane.x, x2) && Object.is(plane.y, y2), "uniform velocities are unchanged");
    metric.velocityFromBasePlane(x1, y1, x2, y2, plane);
    assert(Object.is(plane.x, x2) && Object.is(plane.y, y2), "uniform velocities map back unchanged");
  }
  assert(Object.is(metric.topBasePixels, 1160 - 520), "uniform water height in base pixels is the virtual height");
  assert.equal(metric.pixelsPerMeterX(520), 50);
  assert.equal(metric.pixelsPerMeterY(520), 50);
  assert.equal(metric.topMeters, 12.8);
  assert.equal(metric.surfaceScaleAt(520), 1);
  assert.equal(metric.surfaceSquashY, 1);
  assert.equal(metric.tiltDegrees, null);
  assert.equal(metric.farScale, null);
}

function checkPerspectiveCurve() {
  const close = (actual, expected, message, epsilon = 1e-9) =>
    assert(Math.abs(actual - expected) <= epsilon, `${message}: expected ${expected}, received ${actual}`);
  for (const lateralContraction of [false, true]) {
    const metric = illustrated({ maxMeters: 30, farScale: .3, lateralContraction });
    close(metric.metersFromShore(1160), 0, "the shore line is 0 m");
    close(metric.metersFromShore(520), 30, "the top edge lies at maxMeters");
    let previous = -Infinity, previousScale = Infinity;
    for (let y = 1300; y >= 300; y -= 5) {
      const meters = metric.metersFromShore(y);
      assert(meters > previous, "metres grow monotonically away from the shore");
      const scale = metric.pixelsPerMeterY(y);
      assert(scale <= previousScale + 1e-12, "pixels per metre never grow with distance");
      close(metric.yAtMeters(meters), y, `yAtMeters inverts metersFromShore at y=${y}`, 1e-7);
      previous = meters;
      previousScale = scale;
    }
    close(metric.metersFromShore(1170) * metric.pixelsPerMeterY(1160), -10,
      "below the shore the profile continues along its near tangent", 1e-9);
    close((metric.metersFromShore(510) - 30) * metric.pixelsPerMeterY(520), 10,
      "above the far edge the profile continues along its far tangent", 1e-9);
    close(metric.distanceMeters(1280, 1160, 1280, 520), 30, "straight out from the shore to the top is 30 m");
    close(metric.distanceMeters(1280, 520, 1380, 520), 100 / metric.pixelsPerMeterX(520),
      "a sideways distance uses the lateral scale at its height");
    const ground = { x: 0, y: 0 }, back = { x: 0, y: 0 };
    for (const [x, y] of [[1280, 1160], [100, 900], [2400, 600], [1500, 450]]) {
      metric.toVirtual(metric.toGround(x, y, ground).x, ground.y, back);
      close(back.x, x, "toVirtual inverts toGround (x)", 1e-7);
      close(back.y, y, "toVirtual inverts toGround (y)", 1e-7);
    }
    const fish = { x: 0, y: 0 }, nearFish = { x: 0, y: 0 };
    metric.toVirtual(2, 25, fish);
    metric.toVirtual(2, 2, nearFish);
    if (lateralContraction) {
      assert(fish.x - 1280 < nearFish.x - 1280, "with contraction the same 2 m sideways spans fewer pixels far away");
    } else {
      close(fish.x - 1280, 100, "without contraction 2 m sideways is always 100 virtual px");
      close(nearFish.x - 1280, 100, "near and far lateral offsets match");
    }
  }
}

function checkBasePixels() {
  const metric = illustrated({ maxMeters: 30 });
  const close = (actual, expected, message) =>
    assert(Math.abs(actual - expected) <= 1e-7, `${message}: expected ${expected}, received ${actual}`);
  close(metric.topBasePixels, 1500, "the top edge lies at maxMeters x pixelsPerMeter base pixels");
  for (const basePixels of [0, 160, 320, 700, 1200, 1500, 1700]) {
    close(metric.yAtBasePixels(basePixels), metric.yAtMeters(basePixels / 50), `yAtBasePixels(${basePixels})`);
  }
  close(metric.distanceBasePixels(1280, 1160, 1400, 600), metric.distanceMeters(1280, 1160, 1400, 600) * 50,
    "distanceBasePixels is the ground distance in base pixels");
  close(metric.virtualPixelsFromShore(0), 0, "the shore is at 0 map pixels");
  close(metric.virtualPixelsFromShore(1500), 640, "the far edge is the full map height of the water");
}

function checkGroundPlane() {
  const close = (actual, expected, message, epsilon) =>
    assert(Math.abs(actual - expected) <= epsilon, `${message}: expected ${expected}, received ${actual}`);
  const plane = { x: 0, y: 0 }, back = { x: 0, y: 0 }, velocity = { x: 0, y: 0 }, velocityBack = { x: 0, y: 0 };
  const shifted = { x: 0, y: 0 };
  for (const lateralContraction of [false, true]) {
    const metric = illustrated({ maxMeters: 30, farScale: .3, lateralContraction });
    for (const [x, y] of [[1280, 1160], [100, 1100], [2400, 900], [300, 700], [2000, 530], [1500, 450]]) {
      metric.toBasePlane(x, y, plane);
      close(metric.distanceBasePixels(1280, 1160, x, y), Math.hypot(plane.x - 1280, plane.y - 1160),
        `plane distance from the shore centre equals the ground distance at (${x}, ${y})`, 1e-7);
      metric.fromBasePlane(plane.x, plane.y, back);
      close(back.x, x, "fromBasePlane inverts toBasePlane (x)", 1e-7);
      close(back.y, y, "fromBasePlane inverts toBasePlane (y)", 1e-7);
      for (const [vx, vy] of [[120, 0], [0, -80], [-60, 45]]) {
        metric.velocityFromBasePlane(x, y, vx, vy, velocity);
        const h = 1e-4;
        metric.fromBasePlane(plane.x + vx * h, plane.y + vy * h, shifted);
        close(velocity.x, (shifted.x - x) / h, `velocity x is the derivative of fromBasePlane at (${x}, ${y})`, 1e-2);
        close(velocity.y, (shifted.y - y) / h, `velocity y is the derivative of fromBasePlane at (${x}, ${y})`, 1e-2);
        metric.velocityToBasePlane(x, y, velocity.x, velocity.y, velocityBack);
        close(velocityBack.x, vx, "velocityToBasePlane inverts velocityFromBasePlane (x)", 1e-9);
        close(velocityBack.y, vy, "velocityToBasePlane inverts velocityFromBasePlane (y)", 1e-9);
      }
    }
    metric.velocityFromBasePlane(1280, 1159, 0, -100, velocity);
    const near = velocity.y;
    metric.velocityFromBasePlane(1280, 521, 0, -100, velocity);
    close(velocity.y / near, .3, "far away the same ground speed covers farScale of the near virtual pixels", 1e-2);
  }
}

function checkResolver() {
  const errors = [];
  const resolver = new LocationWaterMetricResolver({ pixelsPerMeter: 50, logger: { error: (message) => errors.push(message) } });
  const bounds = { left: 0, right: 2560, top: 520, bottom: 1160 };
  const uniform = resolver.resolve(bounds, undefined);
  assert.equal(uniform.isUniform, true, "a location without waterProjection gets a uniform metric");
  assert.equal(uniform.shoreY, 1160, "the shore line is the bottom edge of the castable water");
  assert.equal(resolver.resolve({ ...bounds }, null), uniform, "unchanged inputs return the same metric");
  const projection = { maxMeters: 30, tiltDegrees: 30, farScale: .3 };
  const profiled = resolver.resolve(bounds, projection);
  assert.notEqual(profiled, uniform, "adding a projection rebuilds the metric");
  assert.equal(profiled.topMeters, 30, "the projection reaches maxMeters at the top edge");
  assert.equal(resolver.resolve(bounds, { ...projection }), profiled, "an equal projection object keeps the metric");
  assert.equal(profiled.toGround(1280, 520, { x: NaN, y: NaN }).x, 0, "the centre line is between the side edges");
  projection.tiltDegrees = 60;
  const edited = resolver.resolve(bounds, projection);
  assert(edited !== profiled && edited.tiltDegrees === 60, "a live tilt edit rebuilds the metric");
  projection.farScale = 0;
  assert.equal(resolver.resolve(bounds, projection), edited, "an invalid live edit keeps the previous metric");
  assert.equal(resolver.resolve(bounds, projection), edited, "the rejected input is not rebuilt every frame");
  assert(errors.length === 1 && /farScale/u.test(errors[0]), "the rejection is logged once");
  projection.farScale = .6;
  assert.notEqual(resolver.resolve(bounds, projection), edited, "a valid edit after a rejection applies again");
  projection.lateralContraction = true;
  const contracted = resolver.resolve(bounds, projection);
  assert.equal(contracted.lateralContraction, true, "toggling lateralContraction rebuilds the metric");
  assert(contracted.pixelsPerMeterX(520) < 50);
  assert.notEqual(resolver.resolve({ ...bounds, top: 600 }, projection), contracted, "changed bounds rebuild the metric");
  // R1 (spec 126): a projection without its length fails fast with a range error, never a TypeError.
  assert.throws(() => new LocationWaterMetricResolver({ pixelsPerMeter: 50, logger: null })
    .resolve(bounds, { tiltDegrees: 30 }), (error) => error.name === "RangeError" && /maxMeters/u.test(error.message),
  "a projection without maxMeters is rejected at startup");
  assert.throws(() => new WaterMetric({ ...LOCATION, tiltDegrees: 30,
    depthProfile: new IllustratedDepthProfile({ heightPx: 100, maxMeters: 30, farScale: .3 }) }), /height differs/u,
  "a depth profile of another water is rejected");
}

// R3 (spec 126): one metric source for every consumer, following the map's current location.
function checkSingleMetricSource() {
  const { GameWorld } = runtime.importModule("src/game/application/world/game_world.js");
  const resolver = new LocationWaterMetricResolver({ pixelsPerMeter: 50 });
  const bounds = { left: 0, right: 2560, top: 520, bottom: 1160 };
  const map = { currentLocationId: "lake", getCastableBoundsVirtual: () => bounds };
  const locations = { cellSize: 40, map: { lake: { waterProjection: { maxMeters: 30 } },
    river: { waterProjection: { maxMeters: 60, farScale: .5 } }, pond: {} } };
  let resolves = 0;
  const countingResolver = { resolve: (...args) => (resolves++, resolver.resolve(...args)) };
  const source = new LocationWaterMetricSource({ map, getLocations: () => locations, resolver: countingResolver });
  const world = new GameWorld({ map, locationConfig: locations, waterMetricSource: source });
  for (const [id, meters] of [["lake", 30], ["river", 60], ["pond", 12.8], ["lake", 30]]) {
    map.currentLocationId = id;
    const metric = world.getWaterMetric();
    assert.equal(metric.topMeters, meters, "the metric follows the current location: " + id);
    assert.equal(source.current(), metric, "GameWorld and the other consumers share the same metric instance");
    assert.equal(source.current(), metric, "repeated queries keep the instance");
  }
  assert.equal(resolves, 12, "every query goes through the one resolver");
}

// The production test location: castable zone rows 13..29 of 40 px cells (520..1160 virtual px).
function checkTestLocationProfile() {
  const { CONFIG } = runtime.importModule("src/game/config/runtime/game_config.js");
  const locations = CONFIG.locations;
  const map = locations.map.test;
  const zone = map.zones.castable[0];
  const bounds = { left: zone.x * locations.cellSize, right: (zone.x + zone.w) * locations.cellSize,
    top: zone.y * locations.cellSize, bottom: (zone.y + zone.h) * locations.cellSize };
  const resolver = new LocationWaterMetricResolver({ pixelsPerMeter: CONFIG.physics.simulation.pixelsPerMeter });
  const metric = resolver.resolve(bounds, map.waterProjection);
  assert.equal(metric.tiltDegrees, map.waterProjection.tiltDegrees, "the shipped location composes its projection");
  assert.equal(metric.topY, bounds.top, "the shipped projection never crops the green zone");
  assert.equal(metric.shoreY, bounds.bottom);
  assert.equal(metric.topMeters, map.waterProjection.maxMeters, "the production 30 m stays exactly 30 m");
  const overhead = resolver.resolve(bounds, { ...map.waterProjection, tiltDegrees: 90 });
  assert.equal(overhead.topMeters, map.waterProjection.maxMeters, "angle edits preserve the authored length");
  assert.equal(metric.pixelsPerMeterX(bounds.bottom), overhead.pixelsPerMeterX(bounds.bottom),
    "the production tilt preserves reference width");
}

// Spec 183 D5 (TK-362, owner: «якщо область перекриває не ігрову зону шанс потрапляння снасті … за межами можливий»):
// on the production test map (its masked castable zone and collisions) a cast whose accuracy area crosses the zone's
// edge still lands inside it: every sample is checked with the castable test, a miss is drawn again, and the centre
// fallback is checked the same way (otherwise no cast).
function checkCastLandsInCastableZone() {
  const { CONFIG } = runtime.importModule("src/game/config/runtime/game_config.js");
  const { LocationMap } = runtime.importModule("src/game/domain/locations/location_map.js");
  const { CastPowerAim } = runtime.importModule("src/game/application/casting/cast_power_aim.js");
  const { SeededRng } = runtime.importModule("src/engine/random/seeded_rng.js");
  const locations = JSON.parse(JSON.stringify(CONFIG.locations));
  const map = new LocationMap("test", locations, new SeededRng("tk362:map"), { depthReader: { getDepthAtPixel: () => 2 } });
  const bounds = map.getCastableBoundsVirtual(locations.cellSize);
  const resolver = new LocationWaterMetricResolver({ pixelsPerMeter: CONFIG.physics.simulation.pixelsPerMeter });
  const metric = resolver.resolve(bounds, locations.map.test.waterProjection);
  const identity = (x, y, out = {}) => { out.x = x; out.y = y; return out; };
  const projector = { getScale: () => 1, screenToVirtual: identity, virtualToScreen: identity,
    getPerspective: () => ({ scale: 1, squashY: 0.6 }) };
  let rejected = 0;
  const checkWater = (x, y) => {
    if (map.isCastableAt(x, y)) return { depth: 2 };
    rejected += 1;
    return null;
  };
  const rng = new SeededRng("tk362:cast");
  const aim = new CastPowerAim({ config: { casting: { accuracyAttempts: 10 } }, projector, getWaterMetric: () => metric,
    getViewportSize: () => ({ width: locations.baseResolution.width, height: locations.baseResolution.height }), rng });
  let landed = 0;
  for (let index = 0; index < 4000; index += 1) {
    const release = { active: true, screenX: rng.range(0, locations.baseResolution.width), screenY: 0, startX: 0, startY: 0,
      power: rng.range(0.05, 1), mode: "rod" };
    const target = aim.resolveTarget(release, { bounds, maxDistance: metric.topBasePixels, accuracyPx: 0,
      accuracyPercent: 25, checkWater });
    if (!target?.success) continue;
    landed += 1;
    assert.ok(map.isCastableAt(target.x, target.y), `a cast lands inside the castable zone (${target.x}, ${target.y})`);
  }
  assert.ok(landed > 3900, "nearly every cast lands");
  assert.ok(rejected > 100, "the accuracy areas did cross the zone's edge (samples outside were drawn and refused)");
  // TK-362.2: God mode infiniteCasting (canCastAnywhere) lifts only the distance; full-power casts toward the masked
  // top-left stairs, whose accuracy circles reach onto land, still land on the castable water.
  let godLanded = 0;
  const godRejectedBefore = rejected;
  for (let index = 0; index < 2000; index += 1) {
    const release = { active: true, screenX: rng.range(0, 900), screenY: 0, startX: 0, startY: 0, power: 1, mode: "rod" };
    const target = aim.resolveTarget(release, { bounds, maxDistance: Infinity, accuracyPx: 0, accuracyPercent: 25,
      canCastAnywhere: true, checkWater });
    if (!target?.success) continue;
    godLanded += 1;
    assert.ok(map.isCastableAt(target.x, target.y), `a God mode cast lands inside the castable zone (${target.x}, ${target.y})`);
  }
  // A circle centred on land with no water among its samples is an invalid cast, as without God mode.
  assert.ok(godLanded > 1000, "most God mode casts land");
  assert.ok(rejected - godRejectedBefore > 100, "God mode accuracy circles did reach onto land");
}

// G-112: actual illustrated chum containment and calibrated landing range through each viewport.
function checkUnifiedWaterAreas() {
  const { CONFIG } = runtime.importModule("src/game/config/runtime/game_config.js");
  const { WorldPerspective } = runtime.importModule("src/game/domain/locations/world_perspective.js");
  const { ViewportProjector } = runtime.importModule("src/game/application/viewport/viewport_projector.js");
  const { BoatChumRenderFrameBuilder } = runtime.importModule("src/game/presentation/rendering/boat_chum_render_frame_builder.js");
  const { GameRenderFrame } = runtime.importModule("src/game/presentation/rendering/game_render_frame.js");
  const { ChumZone } = runtime.importModule("src/game/application/chum/chum_zone.js");
  const { LandingAreaRenderFrameBuilder } = runtime.importModule("src/game/presentation/rendering/landing_area_render_frame_builder.js");
  const { WorldRenderFrameBuilder } = runtime.importModule("src/game/presentation/rendering/world_render_frame_builder.js");
  const { GameWorld } = runtime.importModule("src/game/application/world/game_world.js");
  const resolver = new LocationWaterMetricResolver({ pixelsPerMeter: 50 });
  // TK-079: the real water edges of the test location: its castable zones in map pixels, as WorldRenderFrameBuilder
  // reads them, so the check follows the authored castable area.
  const cell = CONFIG.locations.cellSize, castable = CONFIG.locations.map.test.zones.castable;
  const bounds = { left: Math.min(...castable.map(zone => zone.x * cell)), right: Math.max(...castable.map(zone => (zone.x + zone.w) * cell)),
    top: Math.min(...castable.map(zone => zone.y * cell)), bottom: Math.max(...castable.map(zone => (zone.y + zone.h) * cell)) };
  let projection = { maxMeters: 30, farScale: .3, tiltDegrees: 90, lateralContraction: true };
  const getWaterMetric = () => resolver.resolve(bounds, projection);
  const perspective = new WorldPerspective({ getWaterMetric });
  const projector = new ViewportProjector(CONFIG.locations, "test", y => perspective.getPerspective(y));
  const stableWidths = new Map();
  const metricPoint = {}, screenPoint = { set(x, y) { this.x = x; this.y = y; return this; } };
  const zones = [];
  const chum = { getZones: () => zones, getBoats: () => [] };
  const builder = new BoatChumRenderFrameBuilder({ projector, config: CONFIG, chum, getWaterMetric });
  const frame = new GameRenderFrame();
  const rodPoint = { set(x, y) { this.x = x; this.y = y; return this; } };
  const landing = new LandingAreaRenderFrameBuilder({ projector, getWaterMetric,
    config: { ...CONFIG, locations: { ...CONFIG.locations, showCatchZone: true } },
    canvasMetrics: { width: 1000, height: 1000 }, getNet: () => null,
    getRodScreenX: () => projector.virtualToScreen(1500, bounds.bottom, rodPoint).x,
    landingPolicyResolver: { resolve: () => ({ getLandingDistanceMeters: () => 1 }) } });
  for (const lateralContraction of [false, true]) for (const tiltDegrees of [17, 53, 90, 1, 45]) {
    projection = { ...projection, lateralContraction, tiltDegrees };
    const metric = getWaterMetric();
    const waterCell = { isCastable: true, hasCollision: false };
    const map = { currentLocationId: "test", getCastableBoundsVirtual: () => bounds,
      getCellAtVirtualPos: (_x, y) => y >= bounds.top && y <= bounds.bottom ? waterCell : null, getBackgroundRenderData: () => ({ loaded: false }) };
    const config = { ...CONFIG, locations: { ...CONFIG.locations,
      map: { test: { ...CONFIG.locations.map.test, waterProjection: projection } } } };
    const waterMetricSource = new LocationWaterMetricSource({ map, getLocations: () => config.locations, resolver });
    const world = new GameWorld({ map, projector, locationConfig: config.locations, waterMetricSource,
      canvasMetrics: { width: 1000, height: 1000 } });
    assert.equal(world.getWaterMetric(), metric, "runtime, visual projection and clipping retain one metric instance");
    assert.equal(world.getDynamicBounds().top, metric.topY, "casting bounds retain the fixed authored water edge");
    assert.equal(world.checkWater(1280, metric.topY + .01), waterCell);
    assert.equal(world.checkWater(1280, metric.topY - .01), null,
      "points above the fixed castable zone remain unavailable to physics");
    const worldBuilder = new WorldRenderFrameBuilder({ map, projector, config, getWaterMetric,
      canvasMetrics: { width: 1000, height: 1000 }, locationId: "test", boatChumBuilder: builder });
    assert.equal(getWaterMetric(), metric, "unchanged projection reuses the exact runtime metric");
    zones.length = 0;
    for (const share of [.1, .5, .9]) {
      const depth = metric.topMeters * share;
      metric.toVirtual(3, depth, metricPoint);
      const zone = new ChumZone({ id: depth, x: metricPoint.x, y: metricPoint.y,
        baitConfig: { id: "test", radius: 50, minBonus: 1, maxBonus: 2, targetFishes: ["carp"] }, meanDropGameMs: 0 });
      zone.currentBonus = 2; zones.push(zone);
      assert.equal(zone.getMultiplierAt(zone.x, zone.y, "pike", metric), 1, "species filtering stays intact");
      assert.equal(zone.getMultiplierAt(zone.x, zone.y, null, metric), 2, "centre always receives the bonus");
    }
    for (const [width, height] of [[390, 844], [844, 390]]) {
      projector.update(width, height); projector.pan(73, 91); frame.reset(); builder.buildInto(frame.world);
      for (let i = 0; i < zones.length; i++) {
        const rendered = frame.world.chumZones.getAt(i), source = zones[i];
        for(const angle of [0,Math.PI/4,Math.PI/2,Math.PI]) for(const fraction of [.99,1.01]) {
          projector.screenToVirtual(rendered.x+Math.cos(angle)*rendered.radiusX*fraction,
            rendered.y+Math.sin(angle)*rendered.radiusY*fraction,screenPoint);
          assert.equal(source.getMultiplierAt(screenPoint.x,screenPoint.y,'carp',metric),fraction<1?2:1,
            'near/far/off-centre rendered ellipses and actual chum bonus have the same boundary');
        }
        const widthKey=width+'/'+height+'/'+i;
        if(!stableWidths.has(widthKey))stableWidths.set(widthKey,rendered.radiusX);
        assert(Math.abs(rendered.radiusX-stableWidths.get(widthKey))<1e-7,
          'tilt and grid width do not zoom an existing surface marker');
        if(tiltDegrees===90)assert.equal(rendered.radiusX,rendered.radiusY,'90-degree areas are circular');
      }
      const record=frame.world.chumZones.getAt(0);
      frame.reset();builder.buildInto(frame.world);
      assert.equal(frame.world.chumZones.getAt(0),record,'unchanged areas reuse their frame record');
      landing.buildInto({ target: frame.fishing.fightAreas, bottom: bounds.bottom, debug: {}, equipment: {} });
      const catchZone = frame.fishing.fightAreas.catchZone;
      assert.equal(catchZone.kind, "polygon");
      for (let j = 0; j < catchZone.pointCount; j++) {
        projector.screenToVirtual(catchZone.points[j*2], catchZone.points[j*2+1], screenPoint);
        assert(Math.abs(metric.distanceBasePixels(1500, bounds.bottom, screenPoint.x, screenPoint.y) - 50) < 1e-7,
          "landing contours continue to show actual ground range, including off-centre shear");
      }
      frame.reset(); worldBuilder.buildInto({ target: frame.world });
      const waterPlane = frame.world.waterPlane;
      // A masked zone clips by several rectangles (TK-079). The wave field covers their union, which lies inside the
      // castable rectangles: an empty first or last mask row leaves that strip without waves (the owner's test mask has
      // no water in its last 20 px row, 1180..1200).
      const clips = Array.from({ length: frame.world.clipRegions.count }, (_, index) => frame.world.clipRegions.getAt(index));
      const clipTop = Math.min(...clips.map(clip => clip.y)), clipBottom = Math.max(...clips.map(clip => clip.y + clip.height));
      const clipLeft = Math.min(...clips.map(clip => clip.x));
      const scale = projector.getScale(), close = (x, y) => Math.abs(x - y) < 1e-6;
      assert(waterPlane.metric === metric && waterPlane.left === 0 && waterPlane.right === 2560 &&
        close((clipBottom - clipTop) / scale, waterPlane.bottom - waterPlane.top),
        "R4: the wave field gets the metric and the virtual bounds its clip regions cover");
      assert(waterPlane.top >= bounds.top - 1e-6 && waterPlane.bottom <= bounds.bottom + 1e-6,
        "water animation/clipping stays inside the castable rectangles");
      assert(close(waterPlane.top, bounds.top), "the mask's first row has water: waves reach the far castable edge");
      projector.screenToVirtual(clipLeft, clipTop, screenPoint);
      assert(Math.abs(metric.metersFromShore(screenPoint.y) - metric.topMeters) < 1e-7,
        "render/wave clipping and gameplay bounds agree on the visible far distance");
    }
    const original = zones[0];
    const other=new ChumZone({id:'other',x:original.x+metric.surfaceScaleAt(original.y)*20,y:original.y,
      baitConfig:{id:'test',radius:50},meanDropGameMs:0});
    assert(original.isSameSpot('test',other.x,other.y,metric)&&other.isSameSpot('test',original.x,original.y,metric),
      'surface same-spot test is symmetric');
    original.isExpired = true;
    assert.equal(original.getMultiplierAt(original.x, original.y, null, metric), 1);
  }
  const before=getWaterMetric(); projection={...projection,farScale:.6};
  assert.notEqual(getWaterMetric(),before,"far scale edits invalidate the shared metric");
  const last = getWaterMetric(); projection = { ...projection, tiltDegrees: 0 };
  assert.equal(getWaterMetric(), last, "invalid live tilt edits retain the previous metric");
}

// The cast accuracy spread lives in map pixels: for the same target height on the map, the spread ellipse is the
// same with and without a water projection (the owner keeps accuracy apart from perspective metres).
function checkAccuracyIndependentOfProfile() {
  const { CastPowerAim } = runtime.importModule("src/game/application/casting/cast_power_aim.js");
  const projector = {
    virtualToScreen: (x, y, out) => { out.x = x; out.y = y; return out; },
    screenToVirtual: (x, y, out) => { out.x = x; out.y = y; return out; },
    getScale: () => 1,
    getPerspective: (y) => ({ scale: 0.4 + y / 2000, squashY: 0.6 }),
  };
  const preview = (metric, maxDistance) => {
    const aim = new CastPowerAim({ config: { casting: { accuracyDistancePercent: 10 } }, projector,
      getWaterMetric: () => metric, getViewportSize: () => ({ width: 2560, height: 1440 }), rng: { next: () => 0.5 } });
    aim.update({ pointerDown: true, pointerStart: { x: 1280, y: 100 }, pointerCurrent: { x: 1280, y: 300 } }, null, 16);
    return aim.getAccuracyPreview({ left: 0, right: 2560, top: 520, bottom: 1160 }, maxDistance, 80, null, 1);
  };
  const curve = illustrated({ maxMeters: 30 });
  const mapHeight = curve.virtualPixelsFromShore(750);
  const curved = preview(curve, 750);
  const flat = preview(new WaterMetric(LOCATION), mapHeight);
  assert(Math.abs(curved.radiusPx - mapHeight * 0.1 / 2) < 1e-9, "the spread is a share of the map height of the cast");
  for (const key of ["radiusPx", "radiusX", "radiusY", "x", "y"]) {
    assert(Math.abs(curved[key] - flat[key]) < 1e-9, `accuracy ${key} is the same with and without the projection`);
  }
}

function checkValidation() {
  for (const tiltDegrees of [0, -1, 91, Infinity, NaN]) {
    assert.throws(() => illustrated({ maxMeters: 30, tiltDegrees }), /tiltDegrees/u);
  }
  for (const farScale of [0, .01, -1, 1.1, Infinity, NaN]) {
    assert.throws(() => illustrated({ maxMeters:30, tiltDegrees:30, farScale }), /farScale/u);
  }
  for (const maxMeters of [0, -1, Infinity, NaN, undefined]) {
    assert.throws(() => illustrated({ maxMeters }), /positive and finite/u);
  }
  assert.throws(() => new WaterMetric({ ...LOCATION, pixelsPerMeter: 0 }), /positive pixelsPerMeter/u);
  assert.throws(() => new WaterMetric({ ...LOCATION, shoreY: 500 }), /shore below the top edge/u);
  assert.throws(() => new WaterMetric({ ...LOCATION, pixelsPerMeter: Infinity }), /positive pixelsPerMeter/u);
  assert.throws(() => new WaterMetric({ ...LOCATION, shoreY: Infinity }), /shore below the top edge/u);
  const defaults = illustrated({ maxMeters: 5 });
  assert(defaults.tiltDegrees === 30 && defaults.farScale === .3 && defaults.lateralContraction === false,
    "omitted fields take the documented defaults; water shorter than its uniform 12.8 m is allowed");
}

// TK-071: in a fight the fight frame carries only the sector's switch and radius (the released line), no geometry
// points; the fight sector and the line radius are built from the rod with that radius, so they stay drawn.
function checkFightSectorDuringFight() {
  const { FightAreaRenderFrameBuilder } = runtime.importModule("src/game/presentation/rendering/fight_area_render_frame_builder.js");
  const { PoleFightSectorGeometry } = runtime.importModule("src/game/domain/fishing/pole_fight_sector_geometry.js");
  const { ReusableRenderList } = runtime.importModule("src/game/presentation/rendering/reusable_render_list.js");
  const metric = new WaterMetric({ pixelsPerMeter: 50, shoreY: 1000, topY: 0, centerX: 500 });
  const projector = { virtualToScreen: (x, y, out) => out.set(x, y), screenToVirtual: (x, y, out) => out.set(x, y), getScale: () => 1 };
  const config = { locations: { debugVisuals: true, showPoleFightSector: true, showFightLineRadius: true },
    physics: { fight: { poleFightSector: { enabled: true, maxAngleFromCenterDeg: 50, shoreOpeningWidthMeters: 3 } } } };
  const builder = new FightAreaRenderFrameBuilder({ projector, getWaterMetric: () => metric, config, canvasMetrics: { width: 1000, height: 1000 },
    getRodScreenX: () => 500, landingAreaBuilder: { buildInto() {} }, sectorGeometry: new PoleFightSectorGeometry() });
  const target = { visible: false, sectorPoints: new ReusableRenderList("sector"), lineRadiusPoints: new ReusableRenderList("line") };
  const fightFrame = { poleFightSectorActive: true, poleFightSectorLimitRadiusPx: 300 };
  builder.buildInto({ target, clipRegions: null, state: "playing", bottom: 1000, fightDebug: fightFrame, equipment: {},
    floatVirtualPosition: { x: 520, y: 760 } });
  const points = list => Array.from({ length: list.count }, (_, index) => list.getAt(index));
  const sector = points(target.sectorPoints), line = points(target.lineRadiusPoints);
  assert(sector.length > 3 && line.length > 3 && [...sector, ...line].every(point => Number.isFinite(point.x) && Number.isFinite(point.y)),
    "the fight sector and line radius have finite points while a fish is on");
  assert(line.every(point => Math.abs(Math.hypot(point.x - 500, point.y - 1000) - 300) < 1e-6),
    "their radius is the fight frame's released line (300 px), round the rod on the shore");

  // TK-426: with getBaseRodVirtualPos provided, lateral visual rod offset (getRodScreenX = 640) does not move the
  // drawn sector/radius away from the physical base anchor (500), and poleFightSectorClamped reaches target.sectorClamped.
  const anchoredBuilder = new FightAreaRenderFrameBuilder({ projector, getWaterMetric: () => metric, config,
    canvasMetrics: { width: 1000, height: 1000 }, getRodScreenX: () => 640,
    getBaseRodVirtualPos: () => ({ x: 500, y: 1000 }),
    landingAreaBuilder: { buildInto() {} }, sectorGeometry: new PoleFightSectorGeometry() });
  const anchoredTarget = { visible: false, sectorPoints: new ReusableRenderList("sector"), lineRadiusPoints: new ReusableRenderList("line") };
  anchoredBuilder.buildInto({ target: anchoredTarget, clipRegions: null, state: "playing", bottom: 1000,
    fightDebug: { poleFightSectorActive: true, poleFightSectorLimitRadiusPx: 300, poleFightSectorClamped: true },
    equipment: {}, floatVirtualPosition: { x: 520, y: 760 } });
  const anchoredLine = points(anchoredTarget.lineRadiusPoints);
  assert(anchoredLine.every(point => Math.abs(Math.hypot(point.x - 500, point.y - 1000) - 300) < 1e-6),
    "TK-426: fight sector and line radius stay anchored at base rod pos (500), ignoring visual rod offset (640)");
  assert(anchoredTarget.sectorClamped === true,
    "TK-426: fight sector forwards poleFightSectorClamped to the render target");
}

function checkLineRadiusOverlayOutsideFight() {
  const { FightAreaRenderFrameBuilder } = runtime.importModule("src/game/presentation/rendering/fight_area_render_frame_builder.js");
  const { PoleFightSectorGeometry } = runtime.importModule("src/game/domain/fishing/pole_fight_sector_geometry.js");
  const { ReusableRenderList } = runtime.importModule("src/game/presentation/rendering/reusable_render_list.js");
  const metric = new WaterMetric({ pixelsPerMeter: 50, shoreY: 1000, topY: 0, centerX: 500 });
  const projector = { virtualToScreen: (x, y, out) => out.set(x, y), screenToVirtual: (x, y, out) => out.set(x, y), getScale: () => 1 };
  const config = { locations: { debugVisuals: true, showPoleFightSector: false, showFightLineRadius: true },
    physics: { fight: { poleFightSector: { enabled: true, maxAngleFromCenterDeg: 50, shoreOpeningWidthMeters: 3 } } } };
  const builder = new FightAreaRenderFrameBuilder({ projector, getWaterMetric: () => metric, config, canvasMetrics: { width: 1000, height: 1000 },
    getRodScreenX: () => 500, landingAreaBuilder: { buildInto() {} }, sectorGeometry: new PoleFightSectorGeometry() });
  const target = { visible: false, sectorPoints: new ReusableRenderList("sector"), lineRadiusPoints: new ReusableRenderList("line") };
  builder.buildInto({ target, clipRegions: null, state: "waiting", bottom: 1000, fightDebug: null, equipment: {},
    floatVirtualPosition: { x: 500, y: 990 }, releasedLineLengthPx: 350 });
  const points = Array.from({ length: target.lineRadiusPoints.count }, (_, index) => target.lineRadiusPoints.getAt(index));
  assert(points.length > 3, "line radius points are built outside fight");
  assert(points.every(p => Math.abs(Math.hypot(p.x - 500, p.y - 1000) - 350) < 1e-4),
    "line radius overlay uses the released/fixed line length (350 px), not the float's position (10 px)");
}

// TK-266.1: float and tackle read exact pixel depth from DepthMapReader directly at (x, y) without grid stepping.
function checkDirectPixelDepthReading() {
  const { LocationMap } = runtime.importModule("src/game/domain/locations/location_map.js");
  const { GameWorld } = runtime.importModule("src/game/application/world/game_world.js");
  const { DepthMapReader } = runtime.importModule("src/platform/browser/location/depth_map_reader.js");
  const { FloatEntity } = runtime.importModule("src/game/domain/tackle/float_entity.js");
  const { GroundPlaneScope } = runtime.importModule("src/game/application/world/ground_plane_scope.js");

  const width = 80, height = 40;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      let c = 217;
      if (x === 20) c = 217;
      else if (x === 40) c = 147;
      else if (x === 60) c = 54;
      pixels[idx] = c;
      pixels[idx + 1] = c;
      pixels[idx + 2] = c;
      pixels[idx + 3] = 255;
    }
  }

  const depthReader = new DepthMapReader({ width, height, pixels });
  const cfg = {
    cellSize: 40,
    designCellSize: 40,
    baseResolution: { width: 80, height: 40 },
    enableCastable: true,
    enableCollisions: false,
    enableSnags: false,
    map: {
      test: {
        depthBounds: { min: 0.1, max: 15.0 },
        zones: {
          castable: [{ x: 0, y: 0, w: 2, h: 1 }],
          collisions: [],
          snags: [],
          dynamic: [],
        },
      },
    },
  };

  const map = new LocationMap("test", cfg, { next: () => 0 }, { depthReader });
  assert.equal(map.getCellAtVirtualPos(0, 0, 40).depth, 0.5, "grid cell 0 center depth is 0.5m");
  assert.equal(map.getCellAtVirtualPos(40, 0, 40).depth, 5.0, "grid cell 1 center depth is 5.0m");
  assert.equal(map.getDepthAtVirtualPos(40, 20), 1.0, "direct depth reading at x=40 gives exact pixel depth 1.0m");

  const world = new GameWorld({
    map,
    projector: { pan() {}, update() {} },
    locationConfig: cfg,
    canvasMetrics: { width: 80, height: 40 },
  });

  assert.equal(world.getDepthAt(40, 20), 1.0, "GameWorld.getDepthAt gives exact pixel depth");
  assert.equal(typeof world.checkWater.getDepth, "function", "world.checkWater provides getDepth function");
  assert.equal(world.checkWater.getDepth(40, 20), 1.0, "world.checkWater.getDepth gives 1.0m at x=40");
}

checkFightSectorDuringFight();
checkLineRadiusOverlayOutsideFight();
checkUniformMatchesPlainArithmetic();
checkPerspectiveCurve();
checkBasePixels();
checkGroundPlane();
checkResolver();
checkSingleMetricSource();
checkTestLocationProfile();
checkCastLandsInCastableZone();
checkUnifiedWaterAreas();
checkAccuracyIndependentOfProfile();
checkDirectPixelDepthReading();
checkValidation();
console.log("Water metric passed: casts land in the castable zone, exact authored metres/aiming, simple tilt/far scale, matching surface ellipse bonuses, full bounds, inverses/velocities/tangents, one metric source per location, save timing and buffer reuse.");
