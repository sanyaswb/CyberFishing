"use strict";

const assert = require("node:assert/strict");
const { SourceRuntime } = require("../../testing/core/source_runtime");

// TK-416 (spec 190 D4/D5/D9): the fight HUD model draws only the bars FightBarVisibility allows (production: tension
// and landing); the landing bar shows in the catch zone, fills with load / full weight and falls ease-out in fallSec.
function checkFightHudBars() {
  const runtime = new SourceRuntime();
  runtime.load("src/engine/rendering/render_math.js");
  runtime.load("src/game/presentation/hud/tackle_stress_bar_visibility.js");
  runtime.load("src/game/presentation/hud/fight_bar_visibility.js",
    { expose: ["FightBarVisibility", "PRODUCTION_FIGHT_BARS"] });
  runtime.load("src/game/presentation/hud/fight_hud_frame_builder.js", { expose: ["FightHudFrameBuilder"] });
  const c = runtime.context;
  const bars = new c.FightBarVisibility({ visible: c.PRODUCTION_FIGHT_BARS });
  const config = { tension: { breakThreshold: 100 }, ui: { hudStyles: { bars: { landing: { fallSec: 0.35 } } } } };
  const builder = new c.FightHudFrameBuilder({ config, canvasMetrics: { width: 800, height: 600 }, bars });
  const tensionMeter = {
    getTension: () => 50, getTensionKg: () => 0.5, getEffectiveMaxTackleLoadKg: () => 1, getPulseIntensity: () => 1,
    getStressRatio: () => 0.4, getBreakTargetReason: () => "line", getBreakReason: () => null,
  };
  const fishCondition = { maxStamina: 10, maxEndurance: 10, currentStamina: 5, currentExhaustion: 2, phase: "stamina" };
  const target = { fishCondition: {}, rodStroke: {}, rodControl: {}, tension: {}, tackleStress: {}, landing: {},
    playerPressureFatigue: {}, holdCharges: {} };
  let nowMs = 1000;
  const build = (debug, stepMs = 1000 / 60) => {
    for (const key of Object.keys(target)) if (typeof target[key] === "object" && target[key]) target[key].visible = false;
    nowMs += stepMs;
    builder.buildInto({ target, tensionMeter, fishCondition, fightDebug: debug, holdState: null, nowMs });
    return target;
  };
  const zone = { landingInZone: true, landingActive: false, landingLoadKg: 0, landingFullKg: 0.8 };
  const out = build({ landingInZone: false });
  assert.equal(out.tension.visible, true, "production draws the tension bar");
  for (const id of ["fishCondition", "rodStroke", "rodControl", "tackleStress", "landing"]) {
    assert.equal(out[id].visible, false, `production does not draw ${id} (outside the catch zone for landing)`);
  }
  assert.equal(build(zone).landing.visible, true, "the landing bar shows in the catch zone");
  assert.equal(target.landing.ratio, 0);
  build({ ...zone, landingActive: true, landingLoadKg: 0.4 });
  assert.equal(target.landing.ratio, 0.5, "the landing bar = landing load / the fish's full weight");
  assert.equal(target.landing.value, "50%");
  build(zone, 175);
  assert.ok(Math.abs(target.landing.ratio - 0.125) < 1e-9, "half the fall leaves a quarter (ease-out): " + target.landing.ratio);
  build(zone, 175);
  assert.equal(target.landing.ratio, 0, "the bar is empty after fallSec");
  build({ ...zone, landingActive: true, landingLoadKg: 0.8 });
  build({ landingInZone: false }, 1000);
  assert.equal(target.landing.visible, false, "a new fight (a gap over 250 ms) carries no fall");
  bars.setVisible("stamina", true);
  bars.setVisible("landing", false);
  build({ ...zone, landingActive: true, landingLoadKg: 0.4 });
  assert.equal(target.fishCondition.visible, true);
  assert.equal(target.fishCondition.staminaVisible, true);
  assert.equal(target.fishCondition.exhaustionVisible, false, "each condition bar has its own switch");
  assert.equal(target.landing.visible, false, "a switched-off landing bar is not drawn");
  assert.throws(() => bars.setVisible("unknown", true), /no bar unknown/);
}

// Actual Canvas renderers and composites over reused visible/hidden models and deterministic draw commands.
function checkCanvasScenes() {
  const runtime = new SourceRuntime();
  runtime.load("src/game/presentation/styles/degradation_color_resolver.js", {
    expose: ["DegradationColorResolver"],
  });
  for (const file of ["render_math", "composite_renderer", "render_pass"])
    runtime.load("src/engine/rendering/" + file + ".js");
  const definitions = [
    ["src/game/presentation/hud/hud_bar_renderer.js", "HudBarRenderer"],
    [
      "src/game/presentation/casting/cast_scene_renderer.js",
      "CastSceneRenderer",
    ],
    [
      "src/game/presentation/fishing/fight_area_renderer.js",
      "FightAreaRenderer",
    ],
    ["src/game/presentation/fishing/float_renderer.js", "FloatRenderer"],
    ["src/game/presentation/fishing/rod_line_renderer.js", "RodLineRenderer"],
    [
      "src/game/presentation/hud/fight_status_bars_renderer.js",
      "FightStatusBarsRenderer",
    ],
    [
      "src/game/presentation/hud/hold_charges_renderer.js",
      "HoldChargesRenderer",
    ],
    [
      "src/game/presentation/hud/player_pressure_fatigue_indicator_renderer.js",
      "PlayerPressureFatigueIndicatorRenderer",
    ],
    ["src/game/presentation/screens/game_over_renderer.js", "GameOverRenderer"],
    ["src/game/presentation/world/boat_chum_renderer.js", "BoatChumRenderer"],
    [
      "src/game/presentation/world/world_scene_renderer.js",
      "WorldSceneRenderer",
    ],
    [
      "src/game/presentation/fishing/fishing_scene_renderer.js",
      "FishingSceneRenderer",
    ],
    ["src/game/presentation/hud/fight_hud_renderer.js", "FightHudRenderer"],
    [
      "src/game/presentation/rendering/casting_render_pass.js",
      "CastingRenderPass",
    ],
    [
      "src/game/presentation/rendering/fishing_render_pass.js",
      "FishingRenderPass",
    ],
    ["src/game/presentation/rendering/hud_render_pass.js", "HudRenderPass"],
    [
      "src/game/presentation/rendering/outcome_render_pass.js",
      "OutcomeRenderPass",
    ],
    ["src/game/presentation/rendering/world_render_pass.js", "WorldRenderPass"],
  ];
  for (const [file, name] of definitions)
    runtime.load(file, { expose: [name] });
  const c = runtime.context,
    commands = [],
    stack = [],
    surface = { globalAlpha: 1 };
  const drawMethods = [
    "beginPath",
    "closePath",
    "moveTo",
    "lineTo",
    "arc",
    "ellipse",
    "quadraticCurveTo",
    "rect",
    "clip",
    "fill",
    "stroke",
    "fillRect",
    "strokeRect",
    "fillText",
    "translate",
    "rotate",
    "setLineDash",
    "drawImage",
    "drawCurrentSurface",
    "clear",
  ];
  for (const name of drawMethods)
    surface[name] = (...args) => {
      for (const value of args)
        if (typeof value === "number")
          assert(
            Number.isFinite(value),
            name + " received a non-finite coordinate",
          );
      commands.push([name, ...args]);
    };
  surface.save = () => {
    stack.push(surface.globalAlpha);
    commands.push(["save"]);
  };
  surface.restore = () => {
    assert(stack.length > 0, "balanced drawing save/restore");
    surface.globalAlpha = stack.pop();
    commands.push(["restore"]);
  };
  const textOptions = [],
    primitives = {
      beginClip(regions) {
        commands.push(["beginClip", regions.count]);
        return true;
      },
      endClip(clipped) {
        commands.push(["endClip", clipped]);
      },
      roundedRect(...args) {
        commands.push(["roundedRect", ...args]);
      },
      drawImageContain(...args) {
        commands.push(["imageContain", ...args]);
      },
      drawFittedText(options) {
        textOptions.push(options);
        commands.push(["fittedText", options.text, options.x, options.y]);
      },
    };
  const image = { id: "fish-image" },
    assets = { tryGet: (id) => (id === "missing" ? null : image) },
    style = {
      x: "center",
      gradient: {},
      statuses: [
        { threshold: 0, color: "#00ff00" },
        { threshold: 66, color: "#ff0000" },
      ],
    },
    styles = { resolveBarStyle: () => style };
  const areaStyle = {
    lastDashFill: "#123",
    lastDashStroke: "#456",
    lastDashDash: [4, 6],
    catchFill: "#234",
    catchStroke: "#567",
    netStroke: "#789",
    netFill: "#abc",
    sectorFill: "#234",
    sectorClampedFill: "#345",
    sectorStroke: "#456",
    sectorClampedStroke: "#567",
    sectorAxis: "#678",
    lineRadiusStroke: "#789",
  };
  const theme = {
    color: [30, 120, 200],
    maximumColor: [255, 200, 0],
    neutralColor: [90, 90, 90],
    glow: { panelAlpha: 0.3, panelBlur: 4, imageAlpha: 0.4, imageBlur: 6 },
    background: { alpha: 0.4 },
    frameAlpha: 0.7,
    borderWidth: 2,
    isAnimated: false,
    frameDash: [3, 5],
    frameDashSpeedPxPerSecond: 10,
  };
  const bars = new c.HudBarRenderer(surface),
    cast = new c.CastSceneRenderer({
      surface,
      primitives,
      hudBarRenderer: bars,
      hudStyleResolver: styles,
    }),
    fight = new c.FightAreaRenderer({
      surface,
      primitives,
      styleResolver: { resolve: () => areaStyle },
    }),
    float = new c.FloatRenderer({ surface }),
    rod = new c.RodLineRenderer({ surface }),
    status = new c.FightStatusBarsRenderer({
      surface,
      hudBarRenderer: bars,
      styleResolver: styles,
    }),
    hold = new c.HoldChargesRenderer({ surface }),
    fatigue = new c.PlayerPressureFatigueIndicatorRenderer({ surface }),
    gameOver = new c.GameOverRenderer({ surface }),
    boat = new c.BoatChumRenderer({ surface, primitives }),
    world = new c.WorldSceneRenderer({ surface, assets });
  const list = (items) => ({
      count: items.length,
      getAt: (index) => items[index],
    }),
    points = list([
      { x: 10, y: 10 },
      { x: 20, y: 20 },
      { x: 30, y: 10 },
    ]),
    empty = list([]),
    rect = { x: 10, y: 10, width: 180, height: 50 };
  const worldModel = {
    visible: true,
    backgroundColor: "#123",
    backgroundLayers: list([
      { assetId: "scene", alpha: 0.6, x: 0, y: 0, width: 800, height: 600 },
      { assetId: "missing", alpha: 0.2, x: 0, y: 0, width: 800, height: 600 },
    ]),
    clipRegions: empty,
    chumZones: list([
      { x: 100, y: 100, radiusX: 20, radiusY: 10, opacity: 0.5 },
    ]),
    waypoints: list([{ x: 200, y: 200, scale: 1, showIndex: true, index: 2 }]),
    boats: list([
      {
        x: 250,
        y: 250,
        angle: 0,
        size: 20,
        shape: { parts: [{ color: "#ffffff", points: [0.5, 0, -0.5, 0.25, -0.5, -0.25] }] },
        barWidth: 40,
        barY: 12,
        barHeight: 4,
        energyColor: "#00ff00",
        energyRatio: 0.5,
      },
    ]),
    sensorRays: list([
      { startX: 250, startY: 250, endX: 300, endY: 300, blocked: false },
    ]),
    boatRoute: list([]),
    boatWake: list([]),
    invalidCastMarker: { visible: true, x: 200, y: 200 },
  };
  const castModel = {
    visible: true,
    aimingZone: {
      visible: true,
      clipRegions: empty,
      lineY: 150,
      viewportWidth: 800,
      mode: "rod",
      fillHeight: 100,
    },
    depthLimit: {
      visible: true,
      clipRegions: empty,
      lineY: 120,
      viewportWidth: 800,
      alpha: 1,
      label: "7.4 м",
      dimColor: "#000",
      lineColor: "#fff",
      dash: [2, 3],
    },
    accuracyArea: {
      visible: true,
      x: 200,
      y: 200,
      radiusX: 20,
      radiusY: 10,
      fillColor: "#123",
      strokeColor: "#456",
      lineWidth: 2,
      dash: [2, 3],
    },
    powerAim: {
      visible: true,
      screenX: 250,
      originY: 500,
      targetY: 150,
      lineColor: "#123",
      lineWidth: 2,
      dash: [2, 3],
      dashOffset: 1,
      glowBlur: 5,
      powerRatio: 0.5,
      powerColor: "#456",
      viewportWidth: 800,
      mode: "rod",
    },
  };
  const fightModel = {
    visible: true,
    clipRegions: empty,
    lastDashZone: { visible: true, y: 100, width: 800, height: 100 },
    catchZone: {
      visible: true,
      kind: "ellipse",
      x: 200,
      y: 200,
      radiusX: 30,
      radiusY: 20,
      y: 200,
      width: 800,
      height: 100,
      lineY: 200,
    },
    netZone: { visible: true, y: 300, width: 800, height: 50 },
    showSector: true,
    sectorPoints: points,
    sectorClamped: false,
    apexX: 20,
    apexY: 20,
    axisEndX: 40,
    axisEndY: 40,
    showLineRadius: true,
    lineRadiusPoints: points,
  };
  const fishingModel = {
    visible: true,
    fightAreas: fightModel,
    rodLine: {
      visible: true,
      rodBaseX: 400,
      rodTopY: 450,
      rodWidth: 6,
      rodHeight: 100,
      lineVisible: true,
      controlX: 350,
      controlY: 350,
      targetX: 250,
      targetY: 200,
      lineColor: "#123",
      lineWidth: 2,
    },
    float: {
      visible: true,
      x: 250,
      y: 200,
      color: "#ff0000",
      glow: true,
      glowBlur: 4,
      kind: "float",
      width: 6,
      height: 20,
      radius: 5,
      radiusX: 8,
      radiusY: 4,
      rotationRad: 0.2,
    },
  };
  const hudModel = {
    visible: true,
    viewportWidth: 800,
    fishCondition: {
      visible: true,
      phase: "stamina",
      staminaRatio: 0.7,
      staminaValue: "7/10",
      exhaustionRatio: 0.2,
      exhaustionValue: "2/10",
      staminaVisible: true,
      exhaustionVisible: true,
    },
    rodStroke: { visible: true, ratio: 0.5, value: "5" },
    rodControl: { visible: true, ratio: 0.5, value: "5", active: true },
    tension: {
      visible: true,
      ratio: 0.5,
      pulse: 0.5,
      value: "50%",
      dragMarkerVisible: true,
      dragMarkerRatio: 0.6,
    },
    tackleStress: { visible: true, ratio: 0.3, label: "Stress", value: "30%" },
    landing: { visible: true, ratio: 0.4, value: "40%" },
    holdCharges: {
      visible: true,
      max: 3,
      current: 1,
      active: true,
      restoringCount: 1,
      restoreProgress: [0.5],
      viewportWidth: 800,
      viewportHeight: 600,
    },
    playerPressureFatigue: {
      viewportWidth: 800,
      config: { enabled: true, idleVisible: true },
      state: {
        stateName: "grace",
        graceDurationMs: 1000,
        graceElapsedMs: 500,
        fatigueProgress: 0.5,
      },
    },
  };
  const frame = {
    world: worldModel,
    casting: castModel,
    fishing: fishingModel,
    hud: hudModel,
    outcome: {
      visible: true,
      mode: "victory",
      gameOver: {
        visible: true,
        width: 800,
        height: 600,
        title: "LINE SNAPPED",
        titleColor: "#f00",
        description: "Tension exceeded capacity",
      },
    },
  };
  const component = (id, order, renderer, key) => ({
    id,
    order,
    renderer,
    selectModel: (model) => (key ? model[key] : model),
    isVisible: (model) => model.visible !== false,
  });
  const fishing = new c.FishingSceneRenderer({
      components: [
        component("rod", 2, rod, "rodLine"),
        component("areas", 1, fight, "fightAreas"),
        component("float", 3, float, "float"),
      ],
    }),
    hud = new c.FightHudRenderer({
      components: [
        component("status", 1, status),
        component("hold", 2, hold, "holdCharges"),
        component("fatigue", 3, fatigue, "playerPressureFatigue"),
      ],
    });
  const passes = [
    new c.WorldRenderPass({
      components: [
        component("world", 1, world, "world"),
        component("boat", 2, boat, "world"),
      ],
    }),
    new c.CastingRenderPass({ renderer: cast }),
    new c.FishingRenderPass({ renderer: fishing }),
    new c.HudRenderPass({ renderer: hud }),
    new c.OutcomeRenderPass({
      gameOverRenderer: gameOver,
    }),
  ];
  const sequence = [];
  const orderPass = new c.WorldRenderPass({
    components: [
      component("later", 2, {
        render() {
          sequence.push("later");
        },
      }),
      component("first", 1, {
        render() {
          sequence.push("first");
        },
      }),
    ],
  });
  orderPass.render(frame);
  assert.deepEqual(sequence, ["first", "later"]);
  let expected = null;
  for (let index = 0; index < 120; index++) {
    commands.length = 0;
    textOptions.length = 0;
    surface.globalAlpha = 1;
    for (const pass of passes) pass.render(frame);
    world.renderInvalidCastMarker(worldModel.invalidCastMarker);
    assert.equal(stack.length, 0);
    assert.equal(surface.globalAlpha, 1);
    const actual = JSON.stringify(commands);
    if (expected === null) expected = actual;
    else
      assert.equal(
        actual,
        expected,
        "drawing order and arguments repeat exactly",
      );
    assert(commands.some((entry) => entry[0] === "quadraticCurveTo"));
    assert(
      commands.some((entry) => entry[0] === "fillText" && entry[1] === "HOLD"),
    );
    assert(
      !commands.some((entry) => entry[0] === "fittedText"),
      "the victory window is DOM: the outcome pass draws nothing for a victory (spec 161)",
    );
  }
  for (const kind of ["hooked", "lure", "feeder", "float"]) {
    fishingModel.float.kind = kind;
    float.render(fishingModel.float);
  }
  fightModel.catchZone.kind = "line";
  fightModel.sectorClamped = true;
  fight.render(fightModel);
  for (const stateName of ["idle", "grace", "fatigue", "recovered"]) {
    hudModel.playerPressureFatigue.state.stateName = stateName;
    fatigue.render(hudModel.playerPressureFatigue);
  }
  hudModel.tension.ratio = 0.2;
  status.render(hudModel);
  hudModel.tension.ratio = 0.9;
  status.render(hudModel);
  frame.outcome.mode = "failed";
  passes[4].render(frame);
  assert(
    commands.some(
      (entry) => entry[0] === "fillText" && entry[1] === "LINE SNAPPED",
    ),
  );
  commands.length = 0;
  for (const model of [
    frame.world,
    frame.casting,
    frame.fishing,
    frame.hud,
    frame.outcome,
  ])
    model.visible = false;
  for (const pass of passes) pass.render(frame);
  assert.equal(commands.length, 0, "hidden passes do not draw");
  assert.throws(() => new c.FloatRenderer({}), /requires surface/);
  assert.equal(stack.length, 0);
}

// Repeated render-frame storage and ordering checks; no drawing or gameplay state ownership.
function checkRenderStorage() {
  const runtime = new SourceRuntime();
  runtime.load("src/game/presentation/rendering/reusable_render_list.js", {
    expose: ["ReusableRenderList"],
  });
  runtime.load("src/game/presentation/rendering/game_render_frame.js", {
    expose: ["GameRenderFrame"],
  });
  runtime.load("src/game/presentation/rendering/render_frame_buffer.js", {
    expose: ["RenderFrameBuffer"],
  });
  runtime.load("src/game/presentation/rendering/game_render_order.js", {
    expose: [
      "GameRenderOrder",
      "RENDER_ORDER",
      "RENDER_SEQUENCE",
      "NO_RENDER_EXPORT",
    ],
  });
  assert.equal(
    runtime.context.NO_RENDER_EXPORT,
    undefined,
    "unknown explicit names do not create exports",
  );
  runtime.load("src/game/presentation/rendering/game_render_intent.js", {
    expose: ["GameRenderIntent"],
  });
  const c = runtime.context,
    growth = [],
    diagnostics = {
      recordFrameCreated() {
        growth.push("frame");
      },
      recordBufferGrowth(id) {
        growth.push(id);
      },
    };
  const buffer = new c.RenderFrameBuffer({ diagnostics }),
    frame = buffer.current,
    intent = new c.GameRenderIntent();
  const names = [
    "world.backgroundLayers",
    "world.clipRegions",
    "world.dynamicZones",
    "world.chumZones",
    "world.waypoints",
    "world.boats",
    "world.sensorRays",
    "world.boatRoute",
    "world.boatWake",
    "fishing.fightAreas.clipRegions",
    "fishing.fightAreas.sectorPoints",
    "fishing.fightAreas.lineRadiusPoints",
  ];
  const lists = names.map((path) =>
      path.split(".").reduce((value, key) => value[key], frame),
    ),
    records = lists.map((list) => list.acquire());
  const casting = intent.casting,
    fishing = intent.fishing,
    outcome = intent.outcome;
  assert.equal(c.GameRenderOrder.values, c.RENDER_ORDER);
  assert.equal(c.GameRenderOrder.sequence, c.RENDER_SEQUENCE);
  assert(
    Object.isFrozen(c.GameRenderOrder.values) &&
      Object.isFrozen(c.GameRenderOrder.sequence),
  );
  assert.equal(c.GameRenderOrder.compare(100, 400), -300);
  assert.equal(c.GameRenderOrder.compare("bad", null), 0);
  const passByName = Object.fromEntries(
    Array.from(c.RENDER_SEQUENCE, (name) => [name, { id: name, render() {} }]),
  );
  const passes = c.GameRenderOrder.createPassList(passByName);
  assert.deepEqual(
    Array.from(passes, (p) => p.id),
    ["world", "casting", "fishing", "hud", "outcome"],
  );
  assert.throws(
    () => c.GameRenderOrder.createPassList({}),
    /requires the "world" pass/,
  );
  for (let index = 1; index <= 120; index++) {
    const result =
      index % 2
        ? buffer.acquire(index, 1 / 60, "fishing")
        : buffer.acquire({
            frameNumber: index,
            dt: 1 / 30,
            stateName: "victory",
          });
    assert.equal(result, frame);
    assert.equal(buffer.current, frame);
    assert.equal(frame.frameNumber, index);
    assert.equal(frame.dt, index % 2 ? 1 / 60 : 1 / 30);
    for (let i = 0; i < lists.length; i++) {
      const list = lists[i];
      assert.equal(list.count, 0);
      assert.equal(list.getAt(0), null);
      assert.equal(list.getAt(-1), null);
      assert.equal(list.acquire(), records[i]);
      records[i].frame = index;
      assert.equal(list.count, 1);
      assert.equal(list.getAt("0.7"), records[i]);
      assert.equal(list.getActiveUnchecked(0), records[i]);
      let visited = 0;
      list.forEachActive((entry, n) => {
        assert.equal(entry, records[i]);
        assert.equal(n, 0);
        visited++;
      });
      assert.equal(visited, 1);
    }
    frame.world.visible = true;
    frame.casting.visible = true;
    frame.casting.aimingZone.visible = true;
    frame.fishing.float.visible = true;
    frame.hud.tension.visible = true;
    frame.outcome.gameOver.visible = true;
    intent.casting.visible = true;
    intent.casting.accuracyPreview = {};
    intent.fishing.tensionMeter = {};
    intent.outcome.fish = {};
    intent.stateName = "playing";
    assert.equal(intent.reset(), intent);
    assert.equal(intent.casting, casting);
    assert.equal(intent.fishing, fishing);
    assert.equal(intent.outcome, outcome);
    assert.equal(casting.visible, false);
    assert.equal(casting.accuracyPreview, null);
    assert.equal(fishing.tensionMeter, null);
    assert.equal(outcome.fish, null);
    assert.equal(intent.stateName, "");
  }
  assert.equal(
    growth.length,
    1 + lists.length,
    "storage records grow once and are reused across 120 frames",
  );
  frame.reset({ dt: -1 });
  assert.equal(frame.dt, 0);
  assert.equal(frame.world.visible, false);
  assert.equal(frame.casting.visible, false);
  assert.equal(frame.casting.aimingZone.visible, false);
  assert.equal(frame.fishing.float.visible, false);
  assert.equal(frame.hud.tension.visible, false);
  assert.equal(frame.outcome.gameOver.visible, false);
  const list = new c.ReusableRenderList();
  assert.equal(list.reset(), list);
  assert.throws(() => list.forEachActive(null), /requires callback/);
  const standalone = new c.GameRenderFrame();
  assert.equal(standalone.reset(8, "invalid", null), standalone);
  assert.equal(standalone.frameNumber, 8);
  assert.equal(standalone.dt, 0);
}

// Version API and original eager mounting phase, including live document replacement and errors.
function checkVersionBadge() {
  const expectedVersion = require("../../../package.json").version;
  const declaration = "src/bootstrap/production/game_version_badge.js";
  for (const readyState of ["loading", "complete"]) {
    const listeners = [],
      removed = [],
      queries = [],
      styles = [],
      node = { dataset: {}, textContent: "", title: "" };
    const document = {
      readyState,
      head: {
        appendChild(child) {
          styles.push(child);
        },
      },
      createElement(tag) {
        assert.equal(tag, "style", "badge must not create DOM nodes");
        return {
          removed: 0,
          remove() {
            this.removed += 1;
          },
        };
      },
      getElementById(id) {
        queries.push(id);
        return id === "missing" ? null : node;
      },
      addEventListener(type, callback, options) {
        listeners.push({ type, callback, options });
      },
      removeEventListener(type, callback) {
        removed.push({ type, callback });
      },
    };
    const runtime = new SourceRuntime({ globals: { document } });
    runtime.load("src/game/presentation/version/project_version.js", {
      expose: ["PROJECT_VERSION_CONFIG"],
    });
    runtime.load("src/platform/browser/dom/inventory_dom_factory.js", {
      expose: ["InventoryDomFactory"],
    });
    runtime.load(declaration, { expose: ["GameVersionBadge"] });
    runtime.load(
      "src/platform/browser/runtime/browser_startup_environment.js",
      { expose: ["activateBrowserStartupInterface"] },
    );
    const Badge = runtime.context.GameVersionBadge,
      mount = () => Badge.mountById();
    // Native startup activation (both pages): mounting waits for DOMContentLoaded once while the document loads.
    assert.equal(queries.length, 0);
    const dispose = runtime.context.activateBrowserStartupInterface(
      document,
      mount,
    );
    const loaded = listeners.filter((item) => item.type === "DOMContentLoaded");
    if (readyState === "loading") {
      assert.equal(queries.length, 0);
      assert.equal(loaded.length, 1);
      assert.equal(loaded[0].callback, mount);
      assert.equal(loaded[0].options.once, true);
      loaded[0].callback();
    } else assert.equal(loaded.length, 0);
    assert.deepEqual(queries, ["gameVersionBadge"]);
    assert.equal(node.textContent, `v${expectedVersion} prototype`);
    assert.equal(node.dataset.version, expectedVersion);
    assert.equal(
      styles.length,
      0,
      "browser startup never injects presentation styles",
    );
    dispose();
    assert.deepEqual(removed.map((item) => item.type).sort(), [
      "DOMContentLoaded",
      "contextmenu",
      "touchstart",
    ]);
    assert.equal(
      removed.find((item) => item.type === "DOMContentLoaded").callback,
      mount,
    );
    assert.equal(styles.length, 0);
    const mounted = Badge.mountById("custom");
    assert.equal(mounted.element, node);
    assert.equal(queries.at(-1), "custom");
    assert.equal(Badge.mountById("missing").element, null);
    const noElement = new Badge();
    noElement.render();
    assert.equal(noElement.element, null);
    const noConfig = new Badge({ element: node, versionConfig: null });
    noConfig.render();
    assert.equal(node.dataset.version, expectedVersion);
    const fallback = new Badge({ element: node, versionConfig: {} });
    fallback.render();
    assert.equal(node.textContent, "vunknown");
    assert.equal(node.title, "CyberFishing");
    assert.equal(node.dataset.version, "unknown");
    const custom = new Badge({
      element: node,
      versionConfig: {
        version: "1.2.3",
        label: "Custom",
        channel: "test",
        name: "Example",
        codename: "case",
        updatedAt: "2020",
      },
    });
    custom.render();
    assert.equal(node.textContent, "Custom test");
    assert.equal(node.title, "Example · case · 2020");
    const replacement = { dataset: {} };
    runtime.context.document = {
      getElementById(id) {
        assert.equal(this, runtime.context.document);
        assert.equal(id, "replacement");
        return replacement;
      },
    };
    assert.equal(
      Badge.mountById("replacement").element,
      replacement,
      "static mounting resolves the live document",
    );
    delete runtime.context.document;
    assert.throws(
      () => Badge.mountById(),
      (error) =>
        error.name === "ReferenceError" &&
        error.message === "document is not defined",
    );
    runtime.context.document = undefined;
    assert.throws(
      () => Badge.mountById(),
      (error) => error.name === "TypeError",
    );
  }
}

// Exercise original browser widgets over repeated frames and real interaction/disposal paths.
function checkBrowserWidgets() {
  const ids = new Map(),
    frames = new Map(),
    cancelled = [],
    timers = new Map(),
    saved = new Map();
  let nextFrame = 0,
    nextTimer = 0,
    clicks = 0,
    disposed = 0,
    queries = 0;
  const drainFrames = () => {
    while (frames.size) {
      const [id, fn] = frames.entries().next().value;
      frames.delete(id);
      fn();
    }
  };
  const makeNode = () => ({
    style: {
      setProperty(key, value) {
        this[key] = value;
      },
    },
    children: [],
    listeners: new Map(),
    attrs: {},
    value: "1",
    min: "0.1",
    max: "20",
    clientHeight: 120,
    classList: {
      values: new Set(),
      contains(v) {
        return this.values.has(v);
      },
      add(v) {
        this.values.add(v);
      },
      remove(v) {
        this.values.delete(v);
      },
      toggle(v, on) {
        if (on) this.add(v);
        else this.remove(v);
      },
    },
    set innerHTML(value) {
      this.html = value;
      for (const match of value.matchAll(/id="([^"]+)"/g))
        if (!ids.has(match[1])) ids.set(match[1], makeNode());
    },
    get innerHTML() {
      return this.html;
    },
    addEventListener(type, fn, opts) {
      const list = this.listeners.get(type) || [];
      list.push({ fn, opts });
      this.listeners.set(type, list);
    },
    removeEventListener(type, fn) {
      this.listeners.set(
        type,
        (this.listeners.get(type) || []).filter((x) => x.fn !== fn),
      );
    },
    emit(type, event = {}) {
      for (const { fn } of this.listeners.get(type) || [])
        fn({
          button: 0,
          pointerType: "mouse",
          pointerId: 1,
          clientX: 25,
          clientY: 25,
          stopPropagation() {},
          preventDefault() {},
          target: this,
          ...event,
        });
    },
    appendChild(node) {
      this.children.push(node);
      return node;
    },
    replaceChildren(...nodes) {
      this.children = nodes;
    },
    remove() {
      this.removed = true;
    },
    contains(node) {
      return (
        node === this || this.children.some((child) => child.contains?.(node))
      );
    },
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    setPointerCapture() {},
    releasePointerCapture() {},
    getBoundingClientRect() {
      return {
        left: 20,
        top: 20,
        right: 60,
        bottom: 60,
        width: 40,
        height: 40,
      };
    },
  });
  const document = makeNode();
  document.body = makeNode();
  document.head = makeNode();
  document.createElement = makeNode;
  document.getElementById = (id) => {
    queries++;
    assert(ids.has(id), id);
    return ids.get(id);
  };
  document.documentElement = {
    requestFullscreen() {
      document.fullscreenElement = {};
      return Promise.resolve();
    },
  };
  document.exitFullscreen = () => {
    document.fullscreenElement = null;
  };
  document.defaultView = {
    requestAnimationFrame: (fn) => {
      frames.set(++nextFrame, fn);
      return nextFrame;
    },
    cancelAnimationFrame: (id) => {
      cancelled.push(id);
      frames.delete(id);
    },
  };
  const runtime = new SourceRuntime({
    globals: {
      document,
      window: { innerWidth: 300, innerHeight: 200 },
      console: { log() {}, warn() {} },
      ...document.defaultView,
      setTimeout: (fn) => {
        timers.set(++nextTimer, fn);
        return nextTimer;
      },
      clearTimeout: (id) => timers.delete(id),
    },
  });
  const definitions = [
    [
      "src/platform/browser/dom/engine_interface.js",
      "initEngineInterface",
    ],
    ["src/platform/browser/dom/ui_event_shield.js", "UiEventShield"],
    ["src/platform/browser/dom/draggable_button.js", "DraggableButton"],
    ["src/platform/browser/ui/fullscreen_control.js", "FullscreenControl"],
    ["src/platform/browser/ui/game_controls.js", "GameControls"],
    ["src/platform/browser/ui/chum_controls.js", "ChumControls"],
    ["src/platform/browser/ui/depth_selector.js", "DepthSelector"],
    ["src/platform/browser/ui/time_display.js", "TimeDisplay"],
    ["src/platform/browser/ui/hold_charges.js", "HoldCharges"],
    ["src/engine/assets/asset_registry.js", "AssetRegistry"],
    ["src/game/config/generated/asset_registry.js", "ASSET_REGISTRY"],
  ];
  for (const [file, ...expose] of definitions) runtime.load(file, { expose });
  runtime.load("src/game/presentation/hud/hud_labels.js", {
    expose: ["HUD_LABELS"],
  });
  const c = runtime.context;
  c.initEngineInterface();
  // Player-facing HUD labels are injected the way GameCompositionRoot injects them.
  const {
    bindConstructorDefaults,
  } = require("../../testing/runtime/constructor_defaults");
  for (const name of ["DepthSelector", "HoldCharges"])
    c[name] = bindConstructorDefaults(c[name], { labels: c.HUD_LABELS });
  assert.equal(
    document.head.children.length,
    0,
    "browser widgets do not inject styles",
  );
  let blocked = false;
  document.emit("contextmenu", {
    target: { tagName: "DIV", classList: { contains: () => false }, id: "" },
    preventDefault() {
      blocked = true;
    },
  });
  assert(blocked);
  blocked = false;
  document.emit("contextmenu", {
    target: { tagName: "INPUT", classList: { contains: () => false }, id: "" },
    preventDefault() {
      blocked = true;
    },
  });
  assert(blocked, "browser context menus are disabled throughout the game, including input controls");
  const button = makeNode(),
    cache = {
      get: (key) => saved.get(key),
      set: (key, value) => saved.set(key, value),
    };
  c.UiEventShield.makeSolid(null);
  const drag = new c.DraggableButton(
    button,
    () => clicks++,
    { ui: { draggableButtons: true, dragHoldTimeMs: 10 } },
    { id: "probe", cache },
  );
  assert.equal(
    button.listeners.get("pointerdown")[0].opts.capture,
    false,
    "shield remains bubbling",
  );
  drag.onPointerDown({ button: 1, pointerType: "mouse", stopPropagation() {} });
  assert.equal(timers.size, 0);
  const point = {
    button: 0,
    pointerType: "mouse",
    pointerId: 1,
    clientX: 25,
    clientY: 25,
    stopPropagation() {},
  };
  drag.onPointerDown(point);
  drag.onPointerUp(point);
  assert.equal(clicks, 1);
  assert.equal(timers.size, 0);
  drag.onPointerDown(point);
  for (const fn of timers.values()) fn();
  timers.clear();
  assert(
    button.classList.contains("draggable-control--dragging"),
    "holding starts shared drag feedback",
  );
  for (let frame = 0; frame < 120; frame++)
    drag.onPointerMove({ ...point, clientX: frame * 4, clientY: frame * 3 });
  assert.equal(button.style.left, "260px");
  assert.equal(button.style.top, "160px");
  drag.onPointerUp({ ...point, clientX: 476, clientY: 357 });
  assert(saved.has("drag_pos_probe"));
  assert.equal(clicks, 1);
  assert(
    !button.classList.contains("draggable-control--dragging"),
    "releasing clears drag feedback",
  );
  const controls = new c.GameControls(
    { ui: { draggableButtons: false } },
    {
      dispose() {
        disposed++;
      },
    },
    {
      cache,
      labels: c.HUD_LABELS,
      logger: { warn() {} },
      assets: new c.AssetRegistry(c.ASSET_REGISTRY),
      landingNetArt: {
        asset: "items.nets.net--1",
        visibleHeight: 0.4,
        focusX: 0.5,
        anchor: "top",
      },
      fullscreenControl: new c.FullscreenControl({
        documentRef: document,
        mountNode: document.body,
        label: c.HUD_LABELS.fullscreen,
      }),
    },
  );
  const netButton = document.body.children.find((node) =>
    node.className.split(" ").includes("game-control--net"),
  );
  const netArt = netButton.children[0],
    netImage = netArt.children[0];
  assert.equal(
    netImage.src,
    "assets/items/nets/net--1.webp",
    "the landing-net HUD uses the injected optimized artwork",
  );
  assert(
    netArt.className
      .split(" ")
      .includes("game-toolbar-button__art--cropped-top") &&
      netArt.style["--game-toolbar-art-visible-height"] === "0.4",
    "the HUD net shows the upper 40% like its inventory card",
  );
  const fullscreen = document.body.children.find((node) =>
    node.className.split(" ").includes("game-control--fullscreen"),
  );
  fullscreen.emit("click");
  document.emit("fullscreenchange");
  assert(
    fullscreen.classList.contains("game-control--fullscreen-hidden") &&
      fullscreen.disabled,
    "the fullscreen button fades only after the browser confirms fullscreen",
  );
  assert.equal(fullscreen.innerHTML, "⛶", "fullscreen keeps the original icon");
  document.exitFullscreen();
  document.emit("fullscreenchange");
  assert(
    !fullscreen.classList.contains("game-control--fullscreen-hidden") &&
      !fullscreen.disabled,
    "exiting fullscreen restores the button",
  );
  const hudIcons = { create: (symbol, className) => { const icon = document.createElement("span"); icon.className = className; icon.symbol = symbol; return icon; } };
  const depth = new c.DepthSelector(),
    time = new c.TimeDisplay({ icons: hudIcons }),
    hold = new c.HoldCharges(),
    chum = new c.ChumControls(() => clicks++, { labels: c.HUD_LABELS, assets: new c.AssetRegistry(c.ASSET_REGISTRY), icons: hudIcons });
  chum.setState("idle", "hand", 4);
  assert.equal(chum.currentSymbol, "chum", "chum is an icon-only toolbar action");
  assert(
    chum.button.attrs["aria-label"].includes("4"),
    "the accessible label retains the quantity",
  );
  depth.show(20, 3, (value) => {
    depth.lastChange = value;
  });
  const initialQueries = queries;
  let circle = null;
  for (let frame = 0; frame < 120; frame++) {
    controls.updateNetButtonState(frame >= 30, frame >= 60);
    controls.updateContinueButtonState(frame >= 90);
    controls.setOutcomeOverlayActive(frame >= 100);
    depth.updateMax(frame < 60 ? 20 : 2);
    depth.setIcon(frame % 2 ? "🪶" : "🥢");
    time.update(frame < 30 ? 4 : frame < 60 ? 6 : frame < 90 ? 12 : 19);
    hold.update({
      hasHold: true,
      max: frame < 60 ? 3 : 4,
      current: 1,
      isActive: frame % 2 === 0,
      restoring: [0.5],
      restoreMaxTime: 1,
    });
    if (frame === 1) circle = hold.circles[0];
    if (frame > 1 && frame < 60)
      assert.equal(
        hold.circles[0],
        circle,
        "stable capacity reuses DOM circles",
      );
    const state = ["disabled", "empty", "moving", "ready", "idle", "aiming"][
      frame % 6
    ];
    chum.setState(state, frame % 2 ? "boat" : "hand", 4);
    chum.button.emit("click");
    drainFrames();
  }
  assert.equal(queries, initialQueries, "updates use cached DOM references");
  assert.equal(depth.lastChange, 2);
  assert.equal(time.phaseSymbol, "sunset");
  assert.equal(clicks, 81, "only enabled chum states and actionable empty boat dispatch clicks");
  assert.equal(hold.circles.length, 4);
  assert.equal(hold.textLabel.innerText, "УТРИМАННЯ");
  const depthRoot = document.body.children.find((node) =>
    node.className.split(" ").includes("depth-selector"),
  );
  assert.equal(
    depthRoot.children[0].children[1].textContent,
    "2.0 м",
    "injected HUD labels reach the widgets",
  );
  assert.equal(depthRoot.children[0].children[0].textContent, "🪶");
  controls.setScoutingPointerDimmed(true);
  controls.setScoutingPointerDimmed(false);
  drainFrames();
  controls.hideNetButton();
  depth.hide();
  hold.update(null);
  assert.equal(hold.container.style.display, "none");
  controls.dispose();
  controls.dispose();
  time.dispose();
  hold.dispose();
  chum.dispose();
  assert.equal(disposed, 1);
  assert.equal(timers.size, 0);
  checkDepthSelector(c, document, depth, depthRoot);
}

// Depth control: closed after show (clean map), the float toggles the track, drags, keys and the wheel select on the
// 0.1 m grid, a canvas press only closes it, and nothing runs after dispose.
function checkDepthSelector(c, document, depth, root) {
  const floatButton = root.children[0],
    track = root.children[1].children[1],
    changes = [];
  assert.equal(
    track.attrs["aria-orientation"],
    "horizontal",
    "the depth slider runs left to right",
  );
  assert.notEqual(
    root.style.pointerEvents,
    "all",
    "the transparent depth wrapper must never shield the game",
  );
  assert(
    root.className.includes("game-toolbar-frame"),
    "the shared float container reuses the toolbar frame appearance",
  );
  depth.show(5, 1.5, (value) => changes.push(value));
  assert.equal(root.hidden, false);
  assert.equal(
    depth.isOpen,
    false,
    "the map stays clean until the float is pressed",
  );
  assert(
    root.children[1].hidden && root.children[1].inert,
    "closed panel has no layout, input or accessibility footprint",
  );
  track.emit("pointerdown", { clientX: 40 });
  assert.equal(changes.length, 0, "a closed track ignores presses");
  floatButton.emit("click");
  assert(depth.isOpen && root.classList.contains("depth-selector--open"));
  assert.equal(floatButton.attrs["aria-expanded"], "true");
  track.emit("pointerdown", { clientX: 40 });
  assert.equal(depth.value, 2.6, "the track maps its width to min..max");
  track.emit("pointermove", { clientX: 60 });
  track.emit("pointermove", { clientX: 0 });
  assert.equal(depth.value, 0.1);
  track.emit("pointerup", {});
  track.emit("pointermove", { clientX: 60 });
  assert.equal(depth.value, 0.1, "moves after release do not drag");
  track.emit("keydown", { key: "End" });
  track.emit("keydown", { key: "ArrowUp" });
  track.emit("keydown", { key: "PageUp" });
  assert.equal(depth.value, 3.9);
  track.emit("keydown", { key: "Home" });
  root.emit("wheel", { deltaY: 120 });
  assert.deepEqual(
    changes,
    [2.6, 5, 0.1, 5, 4.9, 3.9, 0.1, 0.2],
    "every change on the 0.1 m grid reaches the game once",
  );
  assert.equal(track.attrs["aria-valuenow"], "0.2");
  assert.equal(track.attrs["aria-valuemax"], "5.0");
  assert.equal(floatButton.children[1].textContent, "0.2 м");
  assert.equal(
    root.children[1].children[2].textContent,
    "5.0 м",
    "the track shows its deepest depth",
  );
  track.emit("keydown", { key: "ArrowRight" });
  assert.equal(depth.value, 0.3);
  track.emit("keydown", { key: "ArrowLeft" });
  assert.equal(depth.value, 0.2);
  let consumed = 0;
  const press = (target) =>
    document.emit("pointerdown", {
      target,
      stopPropagation() {
        consumed++;
      },
    });
  press(track);
  assert(depth.isOpen, "presses inside the control keep it open");
  press({ tagName: "CANVAS" });
  assert.equal(depth.isOpen, false);
  assert.equal(consumed, 1, "a canvas press only closes the track");
  press({ tagName: "CANVAS" });
  assert.equal(consumed, 1, "a closed track lets the game receive presses");
  floatButton.emit("click");
  press({ tagName: "DIV" });
  assert.equal(depth.isOpen, false);
  assert.equal(consumed, 1, "other UI still receives its press");
  floatButton.emit("click");
  document.emit("keydown", { key: "Escape" });
  assert.equal(depth.isOpen, false);
  floatButton.emit("click");
  floatButton.emit("click");
  assert.equal(depth.isOpen, false, "the float closes the track again");
  depth.updateMax(3);
  floatButton.emit("click");
  track.emit("keydown", { key: "End" });
  assert.equal(depth.value, 3);
  depth.updateMax(2);
  assert.equal(depth.value, 2);
  assert.equal(
    changes.at(-1),
    2,
    "a lower maximum clamps and reports the depth",
  );
  depth.hide();
  assert.equal(depth.isOpen, false);
  assert.equal(root.hidden, true);
  const listeners = document.listeners.get("pointerdown").length;
  depth.dispose();
  depth.dispose();
  assert(root.removed);
  assert.equal(
    document.listeners.get("pointerdown").length,
    listeners - 1,
    "dispose removes the document listener",
  );
  floatButton.emit("click");
  depth.show(5, 1, () => {
    throw Error("disposed callback");
  });
  depth.updateMax(1);
  depth.setIcon("x");
  assert.equal(depth.isOpen, false);
  assert.equal(
    depth.isActive,
    false,
    "public operations do nothing after dispose",
  );
  const reentrant = new c.DepthSelector();
  reentrant.show(10, 5, () => reentrant.dispose());
  const reentrantRoot = document.body.children.at(-1);
  reentrantRoot.children[0].emit("click");
  reentrantRoot.children[1].children[1].emit("keydown", { key: "End" });
  reentrantRoot.children[1].children[1].emit("keydown", { key: "Home" });
  assert(
    reentrantRoot.removed && !reentrant.isOpen,
    "dispose from onChange stops further input",
  );
}

function checkTimeoutScheduler() {
  const {
    BrowserTimeoutScheduler,
  } = require("../../../src/platform/browser/time/browser_timeout_scheduler.js");
  const callback = () => {};
  const handle = {};
  const calls = [];
  const host = {
    setTimeout(fn, delay) {
      assert.strictEqual(this, host);
      calls.push([fn, delay]);
      return handle;
    },
    clearTimeout(value) {
      assert.strictEqual(this, host);
      calls.push(value);
      return "cancelled";
    },
  };
  const scheduler = new BrowserTimeoutScheduler(host);
  assert.strictEqual(scheduler.setTimeout(callback, 2500), handle);
  assert.strictEqual(
    calls[0][0],
    callback,
    "the original callback is scheduled without wrapping",
  );
  assert.equal(calls[0][1], 2500);
  assert.equal(scheduler.clearTimeout(handle), "cancelled");
  assert.strictEqual(calls[1], handle);
  const error = new Error("scheduler failure");
  host.setTimeout = function () {
    assert.strictEqual(this, host);
    throw error;
  };
  assert.throws(
    () => scheduler.setTimeout(callback, 1),
    (thrown) => thrown === error,
    "live host replacement and original errors",
  );
  host.clearTimeout = function (value) {
    assert.strictEqual(this, host);
    return value;
  };
  assert.strictEqual(
    scheduler.clearTimeout(handle),
    handle,
    "cancellation reads the live host method",
  );
}

// Presentation frame consumers share style caches and reused line/layout frames; invalidation reads live config.
function checkVisualFrames() {
  const runtime = new SourceRuntime();
  runtime.load("src/platform/browser/time/game_clock.js", {
    expose: ["GameClock"],
  });
  runtime.load("src/engine/rendering/render_math.js", {
    expose: ["RenderMath"],
  });
  const definitions = [
    [
      "src/game/presentation/styles/fight_area_style_resolver.js",
      "FightAreaStyleResolver",
    ],
    ["src/game/presentation/styles/hud_style_resolver.js", "HudStyleResolver"],
    [
      "src/game/presentation/screens/rarity_animation_resolver.js",
      "RarityAnimationResolver",
    ],
    [
      "src/game/presentation/styles/rarity_visual_resolver.js",
      "RarityVisualResolver",
    ],
    [
      "src/game/presentation/screens/victory_theme_resolver.js",
      "VictoryThemeResolver",
    ],
    [
      "src/game/presentation/fishing/line_visual_state_controller.js",
      "LineVisualStateController",
    ],
    [
      "src/game/application/fishing/rod_visual_offset_system.js",
      "RodVisualOffsetSystem",
    ],
  ];
  for (const [path, name] of definitions)
    runtime.load(path, { expose: [name] });
  const c = runtime.context;
  let fightConfig = { color: "red" },
    hudConfig = {
      bars: { shared: { width: 12, dash: [1, 2] }, tension: { width: 20 } },
    };
  const fight = new c.FightAreaStyleResolver({
    configProvider: () => fightConfig,
  });
  const hud = new c.HudStyleResolver({ hudStylesProvider: () => hudConfig });
  const fightStyle = fight.resolve(),
    hudStyle = hud.resolveBarStyle("tension");
  assert(Object.isFrozen(fightStyle));
  assert(Object.isFrozen(fightStyle.lastDashDash));
  assert.equal(hudStyle.width, 20);
  assert.notEqual(hudStyle.dash, hudConfig.bars.shared.dash);
  assert.equal(
    hud.resolveBarStyle("tension", { overrides: { width: 30 } }).width,
    30,
  );
  const animation = new c.RarityAnimationResolver();
  const rarity = new c.RarityVisualResolver({
    configProvider: () => ({
      colorStops: [
        { id: "first", position: 0, color: [0, 0, 0] },
        { id: "last", position: 1, color: [255, 255, 255] },
      ],
      uniqueEffects: { pulseDurationMs: 1200 },
    }),
    animationResolver: animation,
  });
  const theme = new c.VictoryThemeResolver({ rarityVisualResolver: rarity });
  const ordinary = theme.resolve({ level: 2, maxLevel: 4 }, 0);
  const animated = theme.resolve({ level: 4, maxLevel: 4, isUnique: true }, 0);
  const line = new c.LineVisualStateController(),
    rod = new c.RodVisualOffsetSystem();
  let lineFrame = null;
  for (let frame = 0; frame < 120; frame++) {
    assert.equal(fight.resolve(), fightStyle);
    assert.equal(hud.resolveBarStyle("tension"), hudStyle);
    assert.equal(
      theme.resolve({ level: 2, maxLevel: 4 }, frame * 16),
      ordinary,
    );
    assert.equal(
      theme.resolve({ level: 4, maxLevel: 4, isUnique: true }, frame * 16),
      animated,
    );
    const currentLine = line.update({
      state: frame < 40 ? "waiting" : frame < 80 ? "biting" : "playing",
      nowMs: 1000 + frame * 16,
      castStartTime: 1000,
      inputPulling: frame >= 60,
      hookDepth: 3,
      castDistanceRatio: 0.5,
      tensionRatio: 0.7,
      sinkRate: 1,
      lineConfig: { shrinkPercent: 30 },
    });
    if (lineFrame) assert.equal(currentLine, lineFrame);
    lineFrame = currentLine;
    assert(currentLine.lengthRatio >= 0 && currentLine.lengthRatio <= 1);
    assert(Number.isFinite(currentLine.dropOffset));
    rod.update({
      dtSec: 0.016,
      inputState: {
        rodControlActive: frame < 90,
        rodControlDirectionX: 1,
        rodControlInputRatio: 0.8,
      },
      fightDebug: {
        lineCanRelease: frame < 40,
        reelSlip: frame >= 40 && frame < 80,
      },
      config: {},
      referenceWidth: 800,
    });
    // Spec 153 (TK-262): the playable water (here its right edge at screen 800) limits the rod, not the canvas.
    const screenX = rod.resolveScreenX({
      baseX: 790,
      playableRight: 800,
      config: {},
      scale: 1,
    });
    assert(screenX <= 784);
    assert.equal(rod.isClamped(), true);
    assert(Number.isFinite(rod.getOffsetPx()));
    assert.equal(
      rod.getFrame().lineMode,
      frame < 40 ? "free_line" : frame < 80 ? "drag_slip" : "tight_line",
    );
  }
  assert(lineFrame.straightFactor > 0);
  rod.reset();
  assert.equal(rod.getOffsetPx(), 0);
  assert.equal(rod.isClamped(), false);
  fightConfig = { color: "blue" };
  hudConfig = { bars: { shared: { width: 40 } } };
  fight.invalidate();
  hud.invalidate();
  assert.equal(fight.resolve().catchFill, "blue");
  assert.equal(hud.resolveBarStyle("tension").width, 40);
  assert.notEqual(fight.resolve(), fightStyle);
  assert.notEqual(hud.resolveBarStyle("tension"), hudStyle);
  console.log(
    "Visual frames passed: 120 cached styles and ordinary/animated themes; reused line identities, line waiting/biting/playing and rod free/slip/tight/reset states; live config invalidation.",
  );
}

function checkLongPressFrames(usePerformance) {
  let now = 0,
    clockReads = 0,
    frameRequests = 0,
    nextFrame = 0,
    nextTimer = 0,
    styleWrites = 0,
    createdNodes = 0,
    removedNodes = 0,
    fired = 0,
    clicks = 0;
  const frames = new Map(),
    timers = new Map(),
    listeners = new Map(),
    styles = new Map();
  const document = {
    querySelector() {
      throw new Error("frame must not query DOM");
    },
    createElement(tag) {
      assert.equal(tag, "span");
      createdNodes++;
      return {
        setAttribute() {},
        style: {
          setProperty(key, value) {
            styleWrites++;
            styles.set(key, value);
          },
        },
        remove() {
          removedNodes++;
        },
      };
    },
  };
  const globals = {
    document,
    Date: class extends Date {
      static now() {
        clockReads++;
        return now;
      }
    },
    ...(usePerformance
      ? {
          performance: {
            now() {
              clockReads++;
              return now;
            },
          },
        }
      : {}),
    setTimeout(callback, duration) {
      timers.set(++nextTimer, { callback, duration });
      return nextTimer;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    requestAnimationFrame(callback) {
      frameRequests++;
      frames.set(++nextFrame, callback);
      return nextFrame;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
  };
  const runtime = new SourceRuntime({ globals });
  runtime.load("src/platform/browser/dom/inventory_long_press_controller.js", {
    expose: ["InventoryLongPressController"],
  });
  const controller = new runtime.context.InventoryLongPressController();
  const classes = new Set();
  const element = {
    ownerDocument: document,
    dataset: {},
    classList: {
      add(name) {
        classes.add(name);
      },
      remove(...names) {
        for (const name of names) classes.delete(name);
      },
    },
    appendChild() {},
    addEventListener(name, callback) {
      listeners.set(name, callback);
    },
    removeEventListener(name, callback) {
      assert.equal(listeners.get(name), callback);
      listeners.delete(name);
    },
  };
  controller.bind(element, {
    // Explicit slow binding provides enough frames for allocation/clock regression coverage.
    durationMs: 1500,
    activationDelayMs: 300,
    onLongPress() {
      fired++;
    },
    onClick() {
      clicks++;
    },
  });
  assert.equal(listeners.size, 7);
  const pointer = {
    pointerId: 7,
    clientX: 0,
    clientY: 0,
    button: 0,
    isPrimary: true,
  };
  const runTimeout = (duration) => {
    const [id, timer] = timers.entries().next().value;
    assert.equal(timer.duration, duration);
    timers.delete(id);
    now += duration;
    timer.callback();
  };
  // Short clicks stay immediate and allocate no animation frames during the activation delay.
  listeners.get("pointerdown")(pointer);
  assert.equal(controller.hasActivePress, true);
  assert.equal(timers.size, 1);
  assert.equal(frames.size, 0);
  assert.equal(classes.has("inventory-press--pressing"), false);
  assert.equal(styleWrites, 0);
  now = 299;
  listeners.get("pointerup")(pointer);
  listeners.get("click")({});
  assert.equal(clicks, 1);
  assert.equal(fired, 0);
  assert.equal(timers.size, 0);
  clicks = 0;
  now = 0;
  listeners.get("pointerdown")(pointer);
  assert.equal(controller.hasActivePress, true);
  assert.equal(createdNodes, 1);
  assert.equal(
    clockReads,
    0,
    "the activation delay does not sample the progress clock",
  );
  runTimeout(300);
  assert.equal(classes.has("inventory-press--pressing"), true);
  assert.equal(fired, 0);
  const callback = frames.values().next().value;
  const before = { clockReads, frameRequests, styleWrites, createdNodes };
  for (let frame = 1; frame <= 120; frame++) {
    now = 300 + frame * 10;
    const [id, current] = frames.entries().next().value;
    assert.equal(
      current,
      callback,
      "progress callback must be reused on every frame",
    );
    frames.delete(id);
    current();
    assert.equal(frames.size, 1, "one scheduled continuation per frame");
  }
  assert.equal(clockReads - before.clockReads, 120);
  assert.equal(frameRequests - before.frameRequests, 120);
  assert.equal(styleWrites - before.styleWrites, 120);
  assert.equal(
    createdNodes,
    before.createdNodes,
    "frames allocate no DOM nodes",
  );
  assert.equal(styles.get("--inventory-long-press-angle"), "288deg");
  assert.equal(fired, 0, "RAF progress does not own the press deadline");
  now = 300;
  runTimeout(1500);
  assert.equal(fired, 1);
  assert.equal(controller.hasActivePress, false);
  assert.equal(frames.size, 0, "the deadline cancels its scheduled frame");
  assert.equal(styles.get("--inventory-long-press-angle"), "360deg");
  let suppressed = 0;
  listeners.get("click")({
    preventDefault() {
      suppressed++;
    },
    stopPropagation() {},
    stopImmediatePropagation() {},
  });
  assert.equal(suppressed, 1);
  assert.equal(clicks, 0);
  // Movement, cancellation and lost capture cancel the pending activation as well as an active countdown.
  for (const eventName of [
    "pointermove",
    "pointercancel",
    "lostpointercapture",
  ]) {
    listeners.get("pointerdown")(pointer);
    listeners.get(eventName)({ ...pointer, clientX: 9 });
    assert.equal(controller.hasActivePress, false);
    assert.equal(timers.size, 0);
    assert.equal(frames.size, 0);
    assert.equal(classes.has("inventory-press--pressing"), false);
  }
  listeners.get("pointerdown")(pointer);
  runTimeout(300);
  assert.equal(frames.size, 1);
  listeners.get("pointerup")(pointer);
  assert.equal(timers.size, 0);
  assert.equal(frames.size, 0);
  assert.equal(controller.hasActivePress, false);
  assert.equal(classes.has("inventory-press--pressing"), false);
  listeners.get("pointerdown")(pointer);
  controller.dispose();
  assert.equal(listeners.size, 0);
  assert.equal(removedNodes, 1);
  assert.equal(frames.size, 0);
  assert.equal(timers.size, 0);

  // Every cell first distinguishes a click from a hold, then fills progress in 200ms.
  let mountedProgress = null;
  const progressHost = { ownerDocument: document, appendChild(node) { mountedProgress = node; } };
  controller.bind(element, {
    progressHost,
    onLongPress() { fired++; },
  });
  assert(mountedProgress, "the supplied artwork host owns the feedback node");
  const startTime = now;
  listeners.get("pointerdown")(pointer);
  assert.equal(classes.has("inventory-press--pressing"), false);
  assert.equal(timers.size, 1);
  assert.equal(frames.size, 0, "short click classification schedules no progress frames");
  runTimeout(300);
  assert.equal(classes.has("inventory-press--pressing"), true, "progress starts after the activation delay");
  assert.equal(styles.get("--inventory-long-press-angle"), "0deg");
  assert.equal(timers.size, 1);
  assert.equal(frames.size, 1);
  now = startTime + 400;
  const [frameId, advanceProgress] = frames.entries().next().value;
  frames.delete(frameId);
  advanceProgress();
  assert.equal(styles.get("--inventory-long-press-angle"), "180deg");
  assert.equal(fired, 1, "halfway feedback cannot remove the item");
  now = startTime + 300;
  runTimeout(200);
  assert.equal(fired, 2);
  assert.equal(styles.get("--inventory-long-press-angle"), "360deg");
  assert.equal(frames.size, 0);
  controller.dispose();
  assert.equal(listeners.size, 0);
  assert.equal(removedNodes, 2);
  assert.equal(timers.size, 0);
  assert.equal(classes.size, 0);
}

// Game loop frames and the browser runtime adapters (cluster 019): one reused frame callback, the clock's deltaTime
// passed through, duplicate-start refusal and stop; DEV flag sources, debug events, audio players, canvas metrics.
async function checkGameLoopAndAdapters() {
  const frames = new Map(),
    cancelled = [],
    dispatched = [],
    errors = [];
  let nextFrame = 0;
  class CustomEventProbe {
    constructor(type, init) {
      this.type = type;
      this.detail = init?.detail;
    }
  }
  const audios = [];
  class AudioProbe {
    constructor(src) {
      this.src = src;
      this.calls = [];
      audios.push(this);
    }
    pause() {
      this.calls.push("pause");
    }
    play() {
      this.calls.push(`play:${this.currentTime}:${this.volume}`);
      return Promise.resolve();
    }
    removeAttribute(name) {
      this.calls.push(`remove:${name}`);
    }
    load() {
      this.calls.push("load");
    }
  }
  const window = {
    dispatchEvent: (event) => {
      dispatched.push(event);
      return true;
    },
    innerWidth: 800,
    innerHeight: 600,
  };
  const fetched = [];
  const runtime = new SourceRuntime({
    globals: {
      window,
      CustomEvent: CustomEventProbe,
      Audio: AudioProbe,
      fetch: async (src) => {
        fetched.push(src);
        return { arrayBuffer: async () => `bytes:${src}` };
      },
      console: { log() {}, warn() {}, error: (error) => errors.push(error) },
      requestAnimationFrame(callback) {
        frames.set(++nextFrame, callback);
        return nextFrame;
      },
      cancelAnimationFrame(id) {
        cancelled.push(id);
        frames.delete(id);
      },
    },
  });
  runtime.load("src/platform/browser/time/game_clock.js", {
    expose: ["GameClock"],
  });
  runtime.load("src/engine/events/event_bus.js", { expose: ["EventBus"] });
  runtime.load("src/engine/events/event_lifecycle.js", {
    expose: ["EventLifecycle"],
  });
  runtime.load("src/dev/services/managed_listener_counter.js", {
    expose: ["ManagedListenerCounter"],
  });
  runtime.load("src/platform/browser/runtime/active_game_loop_guard.js", {
    expose: ["ActiveGameLoopGuard"],
  });
  runtime.load("src/engine/diagnostics/inactive_frame_probe.js", {
    expose: ["FRAME_SECTIONS", "InactiveFrameProbe"],
  });
  runtime.load("src/platform/browser/runtime/game_loop.js", {
    expose: ["GameLoop"],
  });
  runtime.load(
    "src/platform/browser/runtime/browser_buffered_audio_player.js",
    { expose: ["BrowserBufferedAudioPlayer"] },
  );
  runtime.load("src/platform/browser/runtime/browser_audio_adapter.js", {
    expose: ["BrowserAudioAdapter"],
  });
  runtime.load("src/engine/assets/asset_registry.js", { expose: ["AssetRegistry"] });
  runtime.load("src/dev/runtime/browser_debug_adapter.js", {
    expose: ["BrowserDebugAdapter"],
  });
  runtime.load("src/game/application/session/inactive_debug_events.js", {
    expose: ["InactiveDebugEvents"],
  });
  runtime.load("src/game/application/session/inactive_game_diagnostics.js", {
    expose: ["InactiveGameDiagnostics"],
  });
  runtime.load("src/platform/browser/runtime/browser_event_target_adapter.js", {
    expose: ["BrowserEventTargetAdapter"],
  });
  runtime.load("src/platform/browser/runtime/canvas_metrics_provider.js", {
    expose: ["CanvasMetricsProvider"],
  });
  runtime.load("src/game/config/runtime/config_provider.js", {
    expose: ["ConfigProvider"],
  });
  runtime.load("src/dev/runtime/dev_flags_provider.js", {
    expose: ["DevFlagsProvider"],
  });
  runtime.load("src/game/application/session/inactive_dev_flags.js", {
    expose: ["InactiveDevFlags"],
  });
  const {
    ActiveGameLoopGuard,
    GameLoop,
    DevFlagsProvider,
    InactiveDevFlags,
    BrowserDebugAdapter,
    InactiveDebugEvents,
    InactiveGameDiagnostics,
    CanvasMetricsProvider,
    ConfigProvider,
    BrowserAudioAdapter,
    BrowserEventTargetAdapter,
  } = runtime.context;
  const json = (value) => JSON.stringify(value);

  const clockCalls = [],
    updates = [];
  let draws = 0;
  const clock = {
    reset() {
      clockCalls.push("reset");
    },
    tick(time) {
      clockCalls.push(time);
      return time / 1000;
    },
  };
  const loopLogger = { error: (error) => errors.push(error) };
  const guard = new ActiveGameLoopGuard({
    logger: loopLogger,
    warningTarget: window,
  });
  // Spec 101: every frame reports beginFrame, update, draw and endFrame to the injected probe, in that order.
  const probeCalls = [];
  const probe = {
    beginFrame: (time) => probeCalls.push(["frame", time]),
    begin: (id) => probeCalls.push(["begin", id]),
    end: (id) => probeCalls.push(["end", id]),
    gauge() {},
    endFrame: () => probeCalls.push(["endFrame"]),
  };
  assert.throws(
    () =>
      new GameLoop(
        clock,
        () => {},
        () => {},
        guard,
      ),
    /requires a frame probe/,
    "the probe is composed, never defaulted",
  );
  const loop = new GameLoop(
    clock,
    (dt) => updates.push(dt),
    () => draws++,
    guard,
    probe,
  );
  assert.equal(loop.start(), true);
  assert.equal(loop.start(), true, "a running loop starts idempotently");
  assert.equal(loop.isRunning, true);
  assert.equal(frames.size, 1);
  const callback = frames.get(1);
  for (let frame = 1; frame <= 120; frame++) {
    const [id, current] = frames.entries().next().value;
    assert.equal(
      current,
      callback,
      "one frame callback is reused on every frame",
    );
    frames.delete(id);
    current(frame * 16);
    assert.equal(frames.size, 1, "one scheduled continuation per frame");
  }
  assert.equal(updates.length, 120);
  assert.equal(draws, 120);
  assert.equal(
    json(probeCalls.slice(0, 6)),
    json([
      ["frame", 16],
      ["begin", "update"],
      ["end", "update"],
      ["begin", "draw"],
      ["end", "draw"],
      ["endFrame"],
    ]),
  );
  assert.equal(
    probeCalls.length,
    720,
    "six probe calls per frame, nothing else",
  );
  assert.equal(updates[0], 0.016);
  assert.equal(
    updates[119],
    1.92,
    "the clock's deltaTime is passed through unchanged",
  );
  assert.equal(json(clockCalls.slice(0, 3)), json(["reset", 16, 32]));
  const second = new GameLoop(
    clock,
    () => {},
    () => {},
    guard,
    new runtime.context.InactiveFrameProbe(),
  );
  assert.equal(second.start(), false, "a second active loop is refused");
  assert.equal(errors.length, 1);
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].type, "cyber-fishing-memory-warning");
  assert.equal(
    json(dispatched[0].detail.issue),
    json({
      code: "duplicate_game_loop_start",
      severity: "critical",
      message: "[GameLoop] Refused to start a second active game loop.",
    }),
  );
  assert.equal(
    json(guard.getDiagnostics()),
    json({ activeCount: 1, duplicateStartAttempts: 1 }),
  );
  const otherPage = new ActiveGameLoopGuard({
    logger: loopLogger,
    warningTarget: window,
  });
  assert.equal(
    json(otherPage.getDiagnostics()),
    json({ activeCount: 0, duplicateStartAttempts: 0 }),
    "a guard counts only its own page's loops",
  );
  loop.stop();
  loop.stop();
  assert.equal(loop.isRunning, false);
  assert.equal(json(cancelled), json([121]));
  assert.equal(frames.size, 0);
  assert.equal(
    json(guard.getDiagnostics()),
    json({ activeCount: 0, duplicateStartAttempts: 1 }),
  );
  assert.equal(second.start(), true, "a stopped loop releases the active slot");
  second.stop();

  const bare = new DevFlagsProvider({ config: {} });
  assert.equal(bare.isEnabled("noLineBreak"), false);
  assert.equal(bare.godModeValue("noLineBreak"), undefined);
  assert.equal(
    bare.isDebugEnabled(),
    false,
    "without DEV sources the provider is inactive",
  );
  const dev = new DevFlagsProvider({
    config: { debug: { consoleModules: { fish: false } } },
    godModeSource: () => ({ noLineBreak: true, fixedBiteChancePercent: 40 }),
    debugModulesSource: () => ({ fish: true }),
  });
  assert.equal(dev.isEnabled("noLineBreak"), true);
  assert.equal(dev.isEnabled("fixedBiteChancePercent"), false);
  assert.equal(dev.godModeValue("fixedBiteChancePercent"), 40);
  assert.equal(dev.isDebugEnabled(), true);
  for (const [config, expected] of [
    [{ debug: { overlay: true } }, true],
    [{ debug: { events: true } }, true],
    [{ debug: { consoleModules: { fish: false } } }, false],
    [{ debug: { consoleModules: { fish: true } } }, true],
  ]) {
    assert.equal(
      new DevFlagsProvider({ config }).isDebugEnabled(),
      expected,
      json(config),
    );
    const inactive = new InactiveDevFlags();
    assert.equal(
      inactive.isDebugEnabled(),
      false,
      "production debug output stays off: " + json(config),
    );
  }
  const production = new InactiveDevFlags();
  for (const name of [
    "noLineBreak",
    "noRodBreak",
    "noFishStaminaLoss",
    "noEquipmentLoss",
    "infiniteResources",
    "infiniteCasting",
  ])
    assert.equal(
      production.isEnabled(name),
      false,
      "production GodMode flag " + name + " stays off",
    );
  for (const name of [
    "activeSettings",
    "biteSequenceMode",
    "fixedBiteChancePercent",
  ])
    assert.equal(
      production.godModeValue(name),
      undefined,
      "production GodMode value " + name + " is absent",
    );

  let debugEnabled = false;
  const targetEvents = [],
    received = [];
  const { EventBus, EventLifecycle, ManagedListenerCounter } = runtime.context;
  const counter = new ManagedListenerCounter();
  const debug = new BrowserDebugAdapter(
    { dispatchEvent: (event) => targetEvents.push(event) },
    () => debugEnabled,
    new EventBus(counter),
  );
  const unsubscribe = debug.on("bite", (detail) => received.push(detail));
  debug.emit("bite", { n: 1 });
  assert.equal(
    received.length + targetEvents.length,
    0,
    "disabled debug events are dropped",
  );
  debugEnabled = true;
  debug.emit("bite", { n: 2 });
  assert.equal(json(received), json([{ n: 2 }]));
  assert.equal(targetEvents[0].type, "bite");
  assert.equal(targetEvents[0].detail.n, 2);
  unsubscribe();
  debug.emit("bite", { n: 3 });
  assert.equal(received.length, 1);
  assert.equal(targetEvents.length, 2);
  assert.equal(counter.getActiveCount(), 0, "unsubscribe is counted");
  debug.on("bite", (detail) => received.push(detail));
  debug.on("tick", () => {});
  assert.equal(counter.getActiveCount(), 2);
  // TK-252: with debug off, the open DevTools panel still receives the live update (ACTIVE FISH), nothing else.
  let liveRequested = true;
  const liveEvents = [];
  const liveDebug = new BrowserDebugAdapter({ dispatchEvent: (event) => liveEvents.push(event.type) },
    () => false, new EventBus(new ManagedListenerCounter()), () => liveRequested);
  liveDebug.emit("debug-bite-tick", {});
  liveDebug.emit("debug-live-update", { hookedFish: { id: "fish" } });
  liveRequested = false;
  liveDebug.emit("debug-live-update", {});
  assert.equal(json(liveEvents), json(["debug-live-update"]), "the live update goes out only while DevTools asks for it");
  runtime.load("src/dev/runtime/debug_service.js", { expose: ["DebugService"] });
  const liveContextEvents = [];
  const liveContext = { emitDebugEvent: (type) => liveContextEvents.push(type), getEnvSnapshot: () => ({}),
    getFloatPosition: () => ({ x: 0, y: 0 }), getBiteEnv: () => ({}), getEquipment: () => ({}), getGameStateName: () => "playing",
    getLiveChances: () => null, getChumZones: () => [], getActiveBoat: () => null, getStateDebugData: () => null };
  let clockMs = 0;
  const debugConfig = { debug: { overlay: false, overlayUpdateMs: 150 } };
  const debugService = new runtime.context.DebugService(debugConfig, () => ({}), () => liveRequested, () => clockMs);
  liveRequested = false;
  debugService.update(liveContext);
  liveRequested = true;
  debugService.update(liveContext);
  assert.equal(json(liveContextEvents), json(["debug-live-update"]), "DebugService builds the live update for open DevTools");
  // TK-392 (spec 186 D2): every consumer keeps only the latest snapshot and reads it every overlayUpdateMs, so one second
  // of 60 frames builds it 6–7 times, not 60; after nobody asked for it, the first asked frame builds one at once.
  liveContextEvents.length = 0;
  for (let frame = 1; frame <= 60; frame++) {
    clockMs = frame * (1000 / 60);
    debugService.update(liveContext);
  }
  // The one at 0 ms came before; then at 150, 300, … 900 ms.
  assert.equal(liveContextEvents.length, 6, "60 more frames in a second build the snapshot every 150 ms: 6 times");
  liveRequested = false;
  debugService.update(liveContext);
  liveRequested = true;
  clockMs += 1;
  liveContextEvents.length = 0;
  debugService.update(liveContext);
  assert.equal(liveContextEvents.length, 1, "asked again, the next frame builds one at once");
  debug.clear();
  debug.emit("bite", { n: 4 });
  assert.equal(received.length, 1);
  assert.equal(
    counter.getActiveCount(),
    0,
    "clear removes every counted handler",
  );
  const domTarget = { addEventListener() {}, removeEventListener() {} },
    lifecycle = new EventLifecycle(counter);
  const removeResize = lifecycle.add(domTarget, "resize", () => {});
  lifecycle.add(domTarget, "keydown", () => {});
  assert.equal(counter.getActiveCount(), 2);
  removeResize();
  removeResize();
  assert.equal(counter.getActiveCount(), 1, "a cleanup counts once");
  lifecycle.dispose();
  assert.equal(counter.getActiveCount(), 0);
  const uncounted = new EventLifecycle();
  uncounted.add(domTarget, "resize", () => {});
  uncounted.dispose();
  assert.equal(
    counter.getActiveCount(),
    0,
    "production lifecycles carry no counter",
  );
  const quietEvents = new InactiveDebugEvents(),
    quiet = new InactiveGameDiagnostics();
  const quietOff = quietEvents.on("bite", (detail) => received.push(detail));
  quietEvents.emit("bite", { n: 5 });
  quietEvents.clear();
  assert.equal(quietOff(), false);
  assert.equal(
    quietEvents.on("other", () => {}),
    quietOff,
    "one shared unsubscribe, no allocation",
  );
  assert.equal(
    quiet.isDebugEnabled(),
    false,
    "production diagnostics stay off",
  );
  quiet.emit("bite", { n: 6 });
  assert.equal(quiet.on("bite", (detail) => received.push(detail))(), false);
  assert.equal(
    typeof quiet.subscribeHookedFishRuntimeUpdated(() =>
      received.push("hooked"),
    ),
    "function",
  );
  quiet.dispose();
  assert.equal(
    received.length,
    1,
    "inactive production ports never deliver debug events or DEV hooks",
  );

  const listeners = [];
  const events = new BrowserEventTargetAdapter({
    addEventListener: (...args) => listeners.push(["add", ...args]),
    removeEventListener: (...args) => listeners.push(["remove", ...args]),
    dispatchEvent: (event) => targetEvents.push(event),
  });
  const handler = () => {};
  const remove = events.add("resize", handler, { passive: true });
  remove();
  events.emit("ready", { ok: true });
  assert.equal(
    json(listeners.map((item) => [item[0], item[1], item[3]])),
    json([
      ["add", "resize", { passive: true }],
      ["remove", "resize", { passive: true }],
    ]),
  );
  assert.equal(listeners[1][2], handler);
  assert.equal(targetEvents.at(-1).type, "ready");

  const canvas = { width: 1, height: 1, style: {} };
  const metrics = new CanvasMetricsProvider(canvas);
  metrics.resizeToViewport();
  assert.equal(
    json([metrics.width, metrics.height]),
    json([800, 600]),
    "default viewport reads the window size",
  );
  const custom = new CanvasMetricsProvider(canvas, () => ({
    width: 320,
    height: 200,
  }));
  custom.resizeToViewport();
  assert.equal(json([canvas.width, canvas.height]), json([320, 200]));
  let bitmapWrites = 0,
    bitmapWidth = 320,
    bitmapHeight = 200;
  let styleWrites = 0;
  const style = {};
  const measuredCanvas = {
    get width() {
      return bitmapWidth;
    },
    set width(value) {
      bitmapWrites++;
      bitmapWidth = value;
    },
    get height() {
      return bitmapHeight;
    },
    set height(value) {
      bitmapWrites++;
      bitmapHeight = value;
    },
    style: new Proxy(style, {
      set(target, key, value) {
        styleWrites++;
        target[key] = value;
        return true;
      },
    }),
  };
  const viewportSize = { width: 320, height: 200 };
  const stableMetrics = new CanvasMetricsProvider(
    measuredCanvas,
    () => viewportSize,
  );
  for (let notification = 0; notification < 100; notification++)
    stableMetrics.resizeToViewport();
  assert.equal(
    bitmapWrites,
    0,
    "unchanged Canvas dimensions must not reset its bitmap/context",
  );
  assert.equal(
    styleWrites,
    2,
    "the CSS size is written once (width, height), then never for unchanged readings",
  );
  // Spec 100 D1: logical CSS pixels stay the game's unit; the backing store follows the device pixel ratio up to the cap.
  for (const [device, cap, ratio] of [
    [1, 2, 1],
    [2, 2, 2],
    [3, 2, 2],
    [3, 3, 3],
    [2.5, 3, 2.5],
    [0.5, 2, 1],
    [undefined, 2, 1],
  ]) {
    const sharp = { width: 1, height: 1, style: {} };
    const sharpMetrics = new CanvasMetricsProvider(
      sharp,
      () => ({ width: 390.7, height: 844 }),
      { devicePixelRatio: () => device, maxPixelRatio: cap },
    );
    sharpMetrics.resizeToViewport();
    assert.equal(
      json([sharpMetrics.width, sharpMetrics.height, sharpMetrics.pixelRatio]),
      json([390, 844, ratio]),
      `logical size is truncated CSS pixels and the ratio is clamp(${device}, 1, ${cap})`,
    );
    assert.equal(
      json([sharp.width, sharp.height, sharp.style.width, sharp.style.height]),
      json([
        Math.round(390 * ratio),
        Math.round(844 * ratio),
        "390px",
        "844px",
      ]),
      "backing store = logical x ratio, CSS size = logical",
    );
  }
  viewportSize.width = 321;
  stableMetrics.resizeToViewport();
  assert.equal(
    bitmapWrites,
    1,
    "only the dimension that changes resets the bitmap",
  );

  const raw = {
    physics: { g: 1 },
    debug: { overlay: true },
    fightPhysicsConfig: { f: 1 },
  };
  const provider = new ConfigProvider(raw);
  assert.equal(provider.raw, raw);
  assert.equal(provider.physics, raw.physics);
  assert.equal(provider.fightPhysicsConfig, raw.fightPhysicsConfig);
  assert.equal(
    json([
      provider.tension,
      provider.ui,
      provider.casting,
      provider.feederConfig,
    ]),
    json([{}, {}, {}, {}]),
  );
  assert.equal(new ConfigProvider({}).fightPhysicsConfig, null);

  const { AssetRegistry: AudioAssetRegistry } = runtime.context;
  const sound = (file) => ({ kind: "audio", path: file, bytes: 1, sha256: "0", tags: [], label: "" });
  const audioAssets = new AudioAssetRegistry({ "sfx.splash": sound("splash.mp3"), "sfx.reel": sound("reel.mp3") });
  assert.throws(() => new BrowserAudioAdapter({}), /requires assets/u);
  const pooled = new BrowserAudioAdapter({ assets: audioAssets }).createPlayer("sfx.splash");
  assert.equal(pooled.src, "splash.mp3");
  assert.equal(audios.length, 4, "no AudioContext: a pool of four elements");
  await pooled.warm();
  for (let index = 0; index < 5; index++) pooled.play(index / 10);
  assert.equal(
    json(
      audios.map((audio) =>
        audio.calls.filter((call) => call.startsWith("play")),
      ),
    ),
    json([
      ["play:0:0", "play:0:0.4"],
      ["play:0:0.1"],
      ["play:0:0.2"],
      ["play:0:0.3"],
    ]),
    "the pool cycles its cursor",
  );
  pooled.dispose();
  assert(
    audios.every((audio) => audio.calls.slice(-2).join() === "remove:src,load"),
  );

  const graph = [];
  class AudioContextProbe {
    constructor() {
      this.state = "suspended";
      this.destination = "destination";
    }
    async decodeAudioData(data) {
      graph.push(`decode:${data}`);
      return `buffer:${data}`;
    }
    resume() {
      graph.push("resume");
      this.state = "running";
      return Promise.resolve();
    }
    close() {
      graph.push("close");
      this.state = "closed";
      return Promise.resolve();
    }
    createGain() {
      const gain = {
        gain: { value: 0 },
        connect: (target) => graph.push(`gain->${target}`),
        disconnect() {
          graph.push("gain-off");
        },
      };
      return gain;
    }
    createBufferSource() {
      const source = {
        connect: () => graph.push("source->gain"),
        disconnect() {
          graph.push("source-off");
        },
        start: (at) => graph.push(`start:${at}:${source.buffer}`),
      };
      return source;
    }
  }
  window.AudioContext = AudioContextProbe;
  const buffered = new BrowserAudioAdapter({ assets: audioAssets }).createPlayer("sfx.reel");
  buffered.play(0.5);
  await buffered.warm();
  await Promise.resolve();
  buffered.dispose();
  assert.equal(json(fetched), json(["reel.mp3"]));
  assert.equal(
    json(graph),
    json([
      "decode:bytes:reel.mp3",
      "resume",
      "source->gain",
      "gain->destination",
      "start:0:buffer:bytes:reel.mp3",
      "close",
    ]),
    "a play before decoding waits for the buffer",
  );
  delete window.AudioContext;
}

async function main() {
  let dateReads = 0,
    performanceReads = 0;
  class FixedDate extends Date {
    static now() {
      dateReads++;
      return 1700;
    }
  }
  const calls = [];
  const context = {
    drawImage: (...args) => calls.push(args),
    getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }),
  };
  const canvases = [];
  const runtime = new SourceRuntime({
    globals: {
      Date: FixedDate,
      performance: {
        now() {
          performanceReads++;
          return 50;
        },
      },
      document: {
        createElement(type) {
          assert.equal(type, "canvas");
          const canvas = {
            getContext() {
              return context;
            },
          };
          canvases.push(canvas);
          return canvas;
        },
      },
    },
  });
  for (const [file, name] of [
    ["src/platform/browser/canvas/canvas_2d_surface.js", "Canvas2DSurface"],
    [
      "src/platform/browser/canvas/offscreen_canvas_factory.js",
      "OffscreenCanvasFactory",
    ],
    [
      "src/platform/browser/assets/image_asset_provider.js",
      "ImageAssetProvider",
    ],
    ["src/platform/browser/location/depth_map_reader.js", "DepthMapReader"],
    [
      "src/platform/browser/location/location_asset_loader.js",
      "LocationAssetLoader",
    ],
    ["src/platform/browser/time/game_clock.js", "GameClock"],
    [
      "src/platform/browser/assets/asset_preload_coordinator.js",
      "AssetPreloadCoordinator",
    ],
    [
      "src/platform/browser/storage/local_storage_cache.js",
      "LocalStorageCache",
    ],
    ["src/engine/assets/asset_registry.js", "AssetRegistry"],
  ])
    runtime.load(file, { expose: [name] });
  for (const module of [
    "src/engine/assets/asset_manifest.js",
    "src/engine/assets/asset_load_result.js",
  ])
    runtime.load(module);
  const {
    GameClock,
    ImageAssetProvider,
    OffscreenCanvasFactory,
    LocationAssetLoader,
    AssetRegistry,
  } = runtime.context;
  const image = (path) => ({ kind: "image", path, bytes: 1, sha256: "0", tags: [], label: "" });
  const assetRegistry = new AssetRegistry({ "pond.background": image("pond.png"), "pond.depth": image("depth.png") });
  const clock = new GameClock(100);
  const deltas = [
    clock.tick(100),
    clock.tick(116),
    clock.tick(500),
    clock.tick(490),
  ];
  assert.deepEqual(deltas, [0, 16, 100, -10]);
  assert.equal(clock.total, 106);
  assert.equal(clock.realNow, 2140);
  clock.reset(400);
  assert.equal(clock.tick(450), 50);
  assert.equal(clock.total, 50);
  assert.equal(clock.realNow, 2100);
  assert.equal(dateReads, 2, "tick/reset must not read the wall clock");
  assert.equal(
    performanceReads,
    1,
    "explicit frame times must not read the host clock",
  );

  const images = [];
  const assets = new ImageAssetProvider({
    imageFactory: () => {
      const image = {};
      images.push(image);
      return image;
    },
    fallbackAssetId: "fallback",
  });
  const first = assets.preload({
    fallback: "fallback.png",
    depth: "depth.png",
  });
  const duplicate = assets.preload({ depth: "depth.png" });
  assert.equal(
    images.length,
    2,
    "duplicate pending assets must reuse the same image and promise",
  );
  assert.equal(assets.isReady("depth"), false);
  assert.equal(assets.tryGet("missing"), null);
  images.forEach((image) => image.onload());
  assert.equal(await first, assets);
  await duplicate;
  assert.equal(assets.tryGet("depth"), images[1]);
  assert.equal(assets.tryGet("missing"), images[0]);
  await assets.preload({ depth: "depth.png" });
  assert.equal(images.length, 2, "ready assets must not reload");
  const failed = assets.preload({ broken: "broken.png" });
  images[2].onerror(new Error("failed image"));
  await assert.rejects(failed, /failed image/);
  const retried = assets.preload({ broken: "broken.png" });
  assert.equal(images.length, 4, "failed assets must remain retryable");
  images[3].onload();
  await retried;
  // Spec 105: an image is ready once decoded, so the first draw or WebGL upload does not decode on the main thread.
  let decodeImage = null,
    finishDecode = null;
  const decodingAssets = new ImageAssetProvider({
    imageFactory: () =>
      (decodeImage = {
        decode: () =>
          new Promise((resolve, reject) => {
            finishDecode = { resolve, reject };
          }),
      }),
  });
  const decodedPreload = decodingAssets.preload({ art: "art.webp" });
  decodeImage.onload();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(
    decodingAssets.isReady("art"),
    false,
    "loaded but still decoding is not ready",
  );
  finishDecode.resolve();
  await decodedPreload;
  assert.equal(
    decodingAssets.tryGet("art"),
    decodeImage,
    "ready after decode()",
  );
  const oddPreload = decodingAssets.preload({ odd: "odd.webp" });
  decodeImage.onload();
  finishDecode.reject(new Error("EncodingError"));
  await oddPreload;
  assert.equal(
    decodingAssets.isReady("odd"),
    true,
    "a failed decode still counts as loaded",
  );

  let diagnosticCalls = 0;
  const pending = [],
    ready = new Set();
  const coordinator = new runtime.context.AssetPreloadCoordinator({
    locationsConfig: {},
    assets: assetRegistry,
    resolveFishImage: (fish) => fish?.imagePath || "",
    imageAssets: {
      isReady: (id) => ready.has(id),
      preload: (manifest) =>
        new Promise((resolve, reject) =>
          pending.push({ manifest, resolve, reject }),
        ),
    },
    diagnostics: {
      recordAssetRequestCreated() {
        diagnosticCalls++;
      },
    },
  });
  const makeManifest = (id, critical) => {
    const manifest = new runtime.context.AssetManifest();
    manifest.add(id, id + ".png", { critical });
    return manifest;
  };
  const firstManifest = makeManifest("shared", true);
  const firstRequest = coordinator.preloadManifest(firstManifest, "first");
  const sharedRequest = coordinator.preloadManifest(firstManifest, "shared");
  assert.equal(pending.length, 1);
  assert.equal(diagnosticCalls, 1, "coalesced requests record once");
  ready.add("shared");
  pending[0].resolve();
  assert.equal((await firstRequest).ok, true);
  assert.equal((await sharedRequest).ok, true);
  await coordinator.preloadManifest(firstManifest);
  assert.equal(pending.length, 1);
  assert.equal(diagnosticCalls, 1, "ready cache does not request or diagnose");
  const optional = coordinator.preloadManifest(makeManifest("optional", false));
  pending.at(-1).reject(new Error("optional failed"));
  assert.equal((await optional).ok, true);
  const critical = coordinator.preloadManifest(
    makeManifest("critical", true),
    "critical-scope",
  );
  pending.at(-1).reject(new Error("critical failed"));
  await assert.rejects(
    critical,
    (error) =>
      error.critical === true &&
      error.scope === "critical-scope" &&
      error.result.ok === false,
  );
  const retry = coordinator.preloadManifest(makeManifest("critical", true));
  pending.at(-1).resolve();
  assert.equal((await retry).ok, true);
  assert.equal(
    diagnosticCalls,
    4,
    "failed pending entries are removed and can retry",
  );

  const saved = new Map([["foreign", "keep"]]);
  const storage = {
    get length() {
      return saved.size;
    },
    key: (index) => [...saved.keys()][index],
    setItem: (key, value) => saved.set(key, value),
    getItem: (key) => saved.get(key) || null,
    removeItem: (key) => saved.delete(key),
  };
  const warnings = [];
  const LocalStorageCache = new runtime.context.LocalStorageCache({
    storage,
    logger: { log() {}, warn: (...args) => warnings.push(args) },
  });
  const save = {
    version: 1,
    items: [{ id: "item-1", condition: 0.73 }],
    equipped: { rodId: "item-1" },
  };
  LocalStorageCache.set("save", save);
  assert.equal(
    saved.get("fishing_game_save"),
    JSON.stringify(save),
    "save prefix and JSON bytes are unchanged",
  );
  assert.equal(
    JSON.stringify(LocalStorageCache.get("save")),
    JSON.stringify(save),
  );
  assert.notEqual(LocalStorageCache.get("save"), save);
  LocalStorageCache.remove("save");
  assert.equal(LocalStorageCache.get("save", "default"), "default");
  saved.set("fishing_game_broken", "invalid JSON");
  assert.equal(
    LocalStorageCache.get("broken", "safe fallback"),
    "safe fallback",
  );
  assert.equal(
    warnings.length,
    1,
    "failed reads retain their warning and caller fallback",
  );
  LocalStorageCache.set("one", save);
  LocalStorageCache.set("two", []);
  LocalStorageCache.clearAll();
  assert.deepEqual(
    [...saved],
    [["foreign", "keep"]],
    "clearAll preserves other applications' keys",
  );

  const factory = new OffscreenCanvasFactory();
  const surface = factory.createSurface(12.9, 0, { willReadFrequently: true });
  assert.equal(canvases[0].width, 12);
  assert.equal(canvases[0].height, 1);
  surface.drawImage(images[1], 0, 0);
  assert.equal(calls[0][0], images[1]);
  const preloads = [];
  const loader = new LocationAssetLoader({
    imageAssets: {
      preload: async (manifest) => preloads.push(manifest),
      tryGet: () => images[1],
    },
    canvasFactory: factory,
    assets: assetRegistry,
  });
  const result = await loader.load(
    "pond",
    { backgroundAsset: "pond.background", depthAsset: "pond.depth" },
    { baseResolution: { width: 1, height: 1 } },
  );
  assert.equal(
    result.background.assetIds.default,
    "pond.background",
    "location images are keyed by their asset id (spec 157 D1)",
  );
  assert.equal(Object.keys(preloads[0]).length, 2);
  assert(
    result.depthReader,
    "depth data must be created through the injected canvas factory",
  );
  assert.equal(calls.at(-1)[0], images[1]);
  checkCanvasScenes();
  checkFightHudBars();
  checkRenderStorage();
  checkVersionBadge();
  checkBrowserWidgets();
  checkTimeoutScheduler();
  checkVisualFrames();
  checkLongPressFrames(true);
  checkLongPressFrames(false);
  await checkGameLoopAndAdapters();
  await checkImageContain();
  await checkGeigerCounter();
  checkDepthMapReader(runtime);
  console.log(
    "Platform runtime passed: frame delta clamp/reset and clock read counts; pending/ready/failed asset cache identity; injected canvas and location depth loading.",
  );
  console.log(
    "Long press passed: 120 frames on performance/Date clocks; same callback, one clock/style/scheduling call per frame, no DOM nodes/queries; deadline, click suppression and listener/frame disposal.",
  );
  console.log(
    "Game loop and adapters passed: 120 frames with one reused callback and pass-through deltaTime, duplicate start refused and reported, stop cancels; DEV flag sources, debug events, event target, canvas metrics, config provider, pooled and buffered audio.",
  );
}
// Spec 179 stage D, TK-339: the Geiger counter's clicks through WebAudio over a fake context with the real contract —
// a context made before a gesture stays suspended (autoplay policy); buffer sources start at audio-clock times.
async function checkGeigerCounter() {
  const { WebAudioGeigerCounter } = await import("../../../src/platform/browser/audio/web_audio_geiger_counter.js");
  const { GeigerClickPlanner } = await import("../../../src/game/presentation/weather/geiger_click_planner.js");
  const listeners = new Map();
  const contexts = [];
  class AudioContextProbe {
    constructor() {
      Object.assign(this, { state: "suspended", currentTime: 10, sampleRate: 48000, destination: { id: "destination" },
        starts: [], gains: [], buffers: 0, closed: false });
      contexts.push(this);
    }
    // Like a browser: resume() settles later; the state changes when it does.
    resume() { return Promise.resolve().then(() => { this.state = "running"; }); }
    close() { this.closed = true; return Promise.resolve(); }
    createGain() { const gain = { gain: { value: 1 }, connect() {}, disconnect() {} }; this.gains.push(gain); return gain; }
    createBuffer(channels, length, rate) {
      this.buffers += 1;
      const data = new Float32Array(length);
      return { length, sampleRate: rate, getChannelData: () => data };
    }
    createBufferSource() {
      const source = { playbackRate: { value: 1 }, connect() {}, disconnect() {}, start: (at) => this.starts.push(at) };
      return source;
    }
  }
  const windowRef = {
    AudioContext: AudioContextProbe,
    addEventListener: (type, listener) => listeners.set(type, listener),
    removeEventListener: (type, listener) => { if (listeners.get(type) === listener) listeners.delete(type); },
  };
  const settings = { enabled: true, volume: 0.5, fromRadiation: 0.05, clicksPerSec: [1, 400], toneHz: 3500, clickMs: 4 };
  let radiation = 1, seed = 7;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const counter = new WebAudioGeigerCounter({ windowRef, planner: new GeigerClickPlanner({ rng: random }),
    getSettings: () => settings, getRadiation: () => radiation, random });
  counter.tick();
  assert.equal(contexts.length, 0, "no AudioContext before the player's first gesture (autoplay policy)");
  assert.ok(["pointerdown", "keydown", "touchstart"].every((type) => listeners.has(type)), "it waits for a gesture");
  listeners.get("pointerdown")();
  counter.tick();
  assert.equal(contexts[0].starts.length, 0, "nothing while the context is still resuming");
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(contexts.length, 1, "the first gesture opens one context");
  const context = contexts[0];
  assert.equal(context.state, "running", "and resumes it");
  listeners.get("keydown")?.();
  assert.equal(contexts.length, 1, "later gestures make no new context");
  assert.equal(listeners.size, 0, "the gesture listeners are removed once it runs");
  counter.tick();
  const first = context.starts.length;
  assert.ok(first > 0, "radiation 1: clicks are scheduled");
  assert.ok(context.starts.every((at) => at >= 10.02 && at < 10.2), "inside the lookahead window of the audio clock");
  assert.equal(context.gains[0].gain.value, 0.5, "the master gain is the volume");
  assert.equal(context.buffers, 1, "one click sound made in code");
  counter.tick();
  assert.equal(context.starts.length, first, "the same moment again: that window is already planned (no doubles)");
  context.currentTime = 10.15;
  counter.tick();
  assert.ok(context.starts.slice(first).every((at) => at >= 10.2 && at < 10.35), "the next window starts where the last ended");
  assert.equal(context.buffers, 1, "the click sound is made once");
  let before = context.starts.length;
  radiation = 0.04;
  context.currentTime = 11;
  counter.tick();
  assert.equal(context.starts.length, before, "below the threshold: silence");
  radiation = 1;
  counter.setPageHidden(true);
  context.currentTime = 12;
  counter.tick();
  assert.equal(context.starts.length, before, "a hidden page: silence");
  counter.setPageHidden(false);
  settings.enabled = false;
  context.currentTime = 13;
  counter.tick();
  assert.equal(context.starts.length, before, "switched off: silence");
  settings.enabled = true;
  settings.toneHz = 5000;
  context.currentTime = 14;
  counter.tick();
  assert.ok(context.starts.length > before && context.buffers === 2, "a new tone remakes the click sound once");
  counter.dispose();
  assert.equal(context.closed, true, "dispose closes the context");
}

// TK-222: trimmed fish art (no empty edges) is drawn whole in the catch panel's square box, centred, never cropped.
async function checkImageContain() {
  const { CanvasPrimitives } = await import("../../../src/platform/browser/canvas/canvas_primitives.js");
  const draws = [];
  const primitives = new CanvasPrimitives({ beginPath() {}, drawImage: (...args) => draws.push(args) });
  const fish = { naturalWidth: 768, naturalHeight: 384 };
  assert.equal(primitives.drawImageContain(fish, 10, 20, 260, 260), true);
  assert.deepEqual(draws[0], [fish, 10, 85, 260, 130], "a wide fish fills the box's width, centred vertically");
  assert.equal(primitives.drawImageContain({ naturalWidth: 0, naturalHeight: 0 }, 0, 0, 260, 260), false);
  assert.equal(draws.length, 1, "an unloaded image draws nothing");
}

// TK-266: depth map reader maps grayscale pixel color to depth through piecewise non-linear calibration.
function checkDepthMapReader(runtime) {
  const { DepthMapReader } = runtime.context;
  const pixels = new Uint8ClampedArray([
    255, 255, 255, 255, // (0, 0): c=255 -> 0.1 (clamped to minDepth 0.1)
    254, 254, 254, 255, // (1, 0): c=254 -> 0.1 (or 0 if minDepth 0)
    217, 217, 217, 255, // (2, 0): c=217 -> 0.5
    147, 147, 147, 255, // (3, 0): c=147 -> 1.0
    54,  54,  54,  255, // (0, 1): c=54  -> 5.0
    35,  35,  35,  255, // (1, 1): c=35  -> 7.5
    10,  10,  10,  255, // (2, 1): c=10  -> 15.0
    0,   0,   0,   255, // (3, 1): c=0   -> 15.0
  ]);
  const reader = new DepthMapReader({ width: 4, height: 2, pixels });

  // Test reference location bounds (min: 0.1, max: 15.0)
  assert.equal(reader.getDepthAtPixel(0, 0, 0.1, 15.0), 0.1);
  assert.equal(reader.getDepthAtPixel(1, 0, 0.1, 15.0), 0.1);
  assert.equal(reader.getDepthAtPixel(2, 0, 0.1, 15.0), 0.5);
  assert.equal(reader.getDepthAtPixel(3, 0, 0.1, 15.0), 1.0);
  assert.equal(reader.getDepthAtPixel(0, 1, 0.1, 15.0), 5.0);
  assert.equal(reader.getDepthAtPixel(1, 1, 0.1, 15.0), 7.5);
  assert.equal(reader.getDepthAtPixel(2, 1, 0.1, 15.0), 15.0);
  assert.equal(reader.getDepthAtPixel(3, 1, 0.1, 15.0), 15.0);

  // Test with minDepth = 0
  assert.equal(reader.getDepthAtPixel(1, 0, 0, 15.0), 0);

  // Test custom depthBounds scaling (e.g. min: 1, max: 5)
  assert.equal(reader.getDepthAtPixel(1, 0, 1.0, 5.0), 1.0);
  assert.equal(reader.getDepthAtPixel(1, 1, 1.0, 5.0), 3.0);
  assert.equal(reader.getDepthAtPixel(2, 1, 1.0, 5.0), 5.0);

  // Test intermediate interpolation (c=235 is between 254 and 217)
  const midReader = new DepthMapReader({
    width: 1,
    height: 1,
    pixels: new Uint8ClampedArray([235, 235, 235, 255]),
  });
  const midDepth = midReader.getDepthAtPixel(0, 0, 0.1, 15.0);
  assert(
    Math.abs(midDepth - ((254 - 235) / (254 - 217)) * 0.5) < 1e-6,
    "interpolates intermediate colors smoothly",
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
