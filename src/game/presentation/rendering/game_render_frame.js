import { ReusableRenderList } from "./reusable_render_list.js";

export class GameRenderFrame {
  constructor(diagnostics = null) {
    diagnostics?.recordFrameCreated();
    this.frameNumber = 0;
    this.dt = 0;
    this.stateName = "";
    this.viewport = {
      width: 0,
      height: 0,
      scale: 1,
    };
    this.world = {
      visible: false,
      backgroundColor: "#0f171e",
      backgroundLayers: new ReusableRenderList("world.backgroundLayers", diagnostics),
      // Every background image of the location (all time-of-day phases), so the WebGL scene can upload them together
      // before a phase first appears (spec 105 D2).
      backgroundAssetIds: [],
      // The location's water current (environment.current) as a velocity in art pixels per second: the scene's water
      // drifts with the same current that carries the tackle (spec 106 D9).
      current: { x: 0, y: 0 },
      // The location's water metric and the virtual bounds the water's clip regions cover (the wave field's area).
      waterPlane: { metric: null, left: 0, right: 0, top: 0, bottom: 0, masked: false },
      clipRegions: new ReusableRenderList("world.clipRegions", diagnostics),
      debugImage: { visible: false },
      annotations: null,
      backgroundHidden: false,
      dynamicZones: new ReusableRenderList("world.dynamicZones", diagnostics),
      chumZones: new ReusableRenderList("world.chumZones", diagnostics),
      waypoints: new ReusableRenderList("world.waypoints", diagnostics),
      boats: new ReusableRenderList("world.boats", diagnostics),
      sensorRays: new ReusableRenderList("world.sensorRays", diagnostics),
      boatRoute: new ReusableRenderList("world.boatRoute", diagnostics),
      boatWake: new ReusableRenderList("world.boatWake", diagnostics),
      // Spec 172, spec 178: the weather the scene's effects show (rain, storm, fog, cloud 0…1; wind direction −1 … 1, strength & gust 0…1).
      weather: { rain: 0, storm: 0, fog: 0, cloud: 0, windDirection: 0, windStrength: 0, windGust: 0, emission: 0, ash: 0, radiation: 0,
        // Spec 182: the starfall's strength 0…1 now and the count of bolides that fell (stage D starts one on a change).
        starfall: 0, bolideSerial: 0,
        // Spec 188: the lightning strikes (a change of the count strikes) and the last one's distance 0 (near) … 1.
        strikeSerial: 0, strikeDistance: 0 },
      // Spec 172 D7: the sea state the water's waves follow (multipliers of amplitude, speed, length; travel −1 … 1).
      sea: { amplitudeScale: 1, speedScale: 1, wavelengthScale: 1, travel: 1 },
      // Spec 172 D4 (TK-273): the rain zones on screen (zones.rain, masks as rectangles); rainZoned false: the switch
      // CONFIG.locations.enableRainZones is off and the rain covers the whole screen.
      rainRegions: new ReusableRenderList("world.rainRegions", diagnostics),
      rainZoned: false,
      // TK-349: where the emission's ash (dust) flies, zones.ash — its own zones, apart from the rain's; ashZoned false:
      // CONFIG.locations.enableAshZones is off and the ash covers the whole screen.
      ashRegions: new ReusableRenderList("world.ashRegions", diagnostics),
      ashZoned: false,
      // Spec 182 D1 (TK-350): the sky where stars fall, zones.sky; skyZoned false: CONFIG.locations.enableSkyZones is
      // off and the sky is the background's top third.
      skyRegions: new ReusableRenderList("world.skyRegions", diagnostics),
      skyZoned: false,
      invalidCastMarker: { visible: false },
    };
    this.casting = {
      visible: false,
      aimingZone: { visible: false },
      depthLimit: { visible: false },
      powerAim: { visible: false },
      accuracyArea: { visible: false },
    };
    this.fishing = {
      visible: false,
      fightAreas: {
        visible: false,
        clipRegions: new ReusableRenderList("fightAreas.clipRegions", diagnostics),
        sectorPoints: new ReusableRenderList("sectorPoints", diagnostics),
        lineRadiusPoints: new ReusableRenderList("lineRadiusPoints", diagnostics),
        catchZone: { visible: false },
        lastDashZone: { visible: false },
        netZone: { visible: false },
      },
      rodLine: { visible: false },
      float: { visible: false },
    };
    this.hud = {
      visible: false,
      fishCondition: { visible: false },
      rodStroke: { visible: false },
      rodControl: { visible: false },
      tension: { visible: false },
      tackleStress: { visible: false },
      landing: { visible: false },
      drag: { visible: false },
      holdCharges: { visible: false },
      playerPressureFatigue: { visible: false },
    };
    this.outcome = {
      visible: false,
      mode: "",
      gameOver: { visible: false },
    };
    this.debug = { visible: false };
  }

  reset(frameNumber = this.frameNumber + 1, dt = 0, stateName = "") {
    if (frameNumber && typeof frameNumber === "object") {
      const options = frameNumber;
      frameNumber = options.frameNumber ?? this.frameNumber + 1;
      dt = options.dt ?? 0;
      stateName = options.stateName ?? "";
    }
    this.frameNumber = frameNumber;
    this.dt = Math.max(0, Number(dt) || 0);
    this.stateName = String(stateName || "");
    this.world.visible = false;
    this.world.backgroundLayers.reset();
    this.world.backgroundAssetIds.length = 0;
    this.world.current.x = 0;
    this.world.current.y = 0;
    this.world.waterPlane.metric = null;
    this.world.waterPlane.masked = false;
    this.world.clipRegions.reset();
    this.world.dynamicZones.reset();
    this.world.chumZones.reset();
    this.world.waypoints.reset();
    this.world.boats.reset();
    this.world.sensorRays.reset();
    this.world.boatRoute.reset();
    this.world.boatWake.reset();
    const weather = this.world.weather;
    weather.rain = 0; weather.storm = 0; weather.fog = 0; weather.cloud = 0; weather.windDirection = 0;
    weather.windStrength = 0; weather.windGust = 0; weather.emission = 0; weather.ash = 0;
    weather.starfall = 0;
    const sea = this.world.sea;
    sea.amplitudeScale = 1; sea.speedScale = 1; sea.wavelengthScale = 1; sea.travel = 1;
    this.world.rainRegions.reset();
    this.world.rainZoned = false;
    this.world.ashRegions.reset();
    this.world.ashZoned = false;
    this.world.skyRegions.reset();
    this.world.skyZoned = false;
    this.world.debugImage.visible = false;
    this.world.annotations = null;
    this.world.backgroundHidden = false;
    this.world.invalidCastMarker.visible = false;
    this.casting.visible = false;
    this.casting.aimingZone.visible = false;
    this.casting.depthLimit.visible = false;
    this.casting.powerAim.visible = false;
    this.casting.accuracyArea.visible = false;
    this.fishing.visible = false;
    this.fishing.fightAreas.visible = false;
    this.fishing.fightAreas.clipRegions.reset();
    this.fishing.fightAreas.sectorPoints.reset();
    this.fishing.fightAreas.lineRadiusPoints.reset();
    this.fishing.fightAreas.catchZone.visible = false;
    this.fishing.fightAreas.lastDashZone.visible = false;
    this.fishing.fightAreas.netZone.visible = false;
    this.fishing.rodLine.visible = false;
    this.fishing.float.visible = false;
    this.hud.visible = false;
    this.hud.fishCondition.visible = false;
    this.hud.rodStroke.visible = false;
    this.hud.rodControl.visible = false;
    this.hud.tension.visible = false;
    this.hud.tackleStress.visible = false;
    this.hud.landing.visible = false;
    this.hud.drag.visible = false;
    this.hud.holdCharges.visible = false;
    this.hud.playerPressureFatigue.visible = false;
    this.outcome.visible = false;
    this.outcome.mode = "";
    this.outcome.gameOver.visible = false;
    this.debug.visible = false;
    return this;
  }
}
