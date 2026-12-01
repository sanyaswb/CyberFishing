# CyberFishing architecture

Native ES modules, no build step. `index.html` loads `src/entrypoints/game.entry.js`; `dev.html` loads
`src/entrypoints/dev.entry.js`. Each page has exactly one module script.

```text
ENTRYPOINT → BOOTSTRAP (composition) → ENGINE / GAME / PLATFORM
DEV → production layers (never the reverse)
```

## Layers

| Layer | Path | May import | Responsibility |
| --- | --- | --- | --- |
| engine | `src/engine/` | engine | Reusable mechanisms (math, events, rendering primitives, assets, DI); no CyberFishing or browser knowledge. |
| game/config/raw | `src/game/config/raw/` | nothing | Authored data without behavior. |
| game/config | `src/game/config/` | config, raw, domain, engine | Configuration factories and catalogs. |
| game/domain | `src/game/domain/` | domain, engine | Gameplay rules, entities, policies, value objects, save-format constants. |
| game/application | `src/game/application/` | application, domain, config, engine | Use cases and orchestration. |
| game/presentation | `src/game/presentation/` | presentation, application, domain, engine | Rendering, UI, HUD and read models. |
| platform | `src/platform/` | platform, engine | Browser implementations: DOM, Canvas, storage, audio, input, timers. |
| dev | `src/dev/` | dev and every production layer | Overlay, GodMode, Fixed Catch, diagnostics and balance tools. |
| bootstrap/production | `src/bootstrap/production/` | production layers | The only place that composes concrete production implementations. |
| bootstrap/development | `src/bootstrap/development/` | everything above | Extends production composition with DEV tools. |
| entrypoints | `src/entrypoints/` | its own bootstrap | Starts the page. |

Only `platform` and `dev` may reference browser/host globals (`window`, `document`, `localStorage`,
`console`, timers, …); every other layer uses ECMAScript built-ins only and receives host services by
injection. Runtime configuration has one frozen base and one override store, composed in bootstrap.
Gameplay reads GodMode and debug switches only through the injected DEV flag port (`isEnabled`, `godModeValue`,
`isDebugEnabled`): production composes `InactiveDevFlags` (all off whatever the configuration says), DEV composes
`dev/runtime/DevFlagsProvider` over `GameplayOverrideReader` and switches GodMode on for balance testing. Fixed Catch exists only in DEV: Development startup composes `FixedCatchHook` as
the optional hooked-fish override of the waiting state, and production composes none. The full fight diagnostics
snapshot is likewise composed only for DEV (`createFightDiagnosticsBuilder` → `dev/fishing/FightDiagnosticsSnapshotBuilder`);
gameplay, HUD and render read the fight frame. Which fight HUD bars are drawn is `presentation/hud/FightBarVisibility`
(spec 190 D9): production composes `PRODUCTION_FIGHT_BARS` (tension and landing), Development startup passes its own
(`dev/data/DEV_FIGHT_BARS`) as `fightBarVisibility`, switched in DevTools «СЦЕНА» → «Шкали бою»; only the drawing
reads it.

Water distances come from one `WaterMetric` per location: `LocationWaterMetricSource` is the only query (GameWorld,
chum, perspective, render and DEV receive it), and `LocationWaterMetricResolver` builds the metric from the castable
bounds and `MAP_DB.<id>.waterProjection` (spec 126; an `IllustratedDepthProfile` maps height to exact metres, no
branch means uniform water). Casting converts its base
pixels (ground metres × pixelsPerMeter) through it. `GroundPlaneScope` runs a tackle update on the metric's ground
plane (the tackle's vectors are converted in place and back): `FishingForceService` wraps the fight step in it and
the waiting and biting states wrap the tackle update, so every stage measures ground metres. A uniform metric
converts nothing.

`FightPhysicsOrchestrator` runs one fight step in `FightPhysicsPipeline` order and writes the fight frame. It owns
the shared per-session helpers (pull motion smoother, recoverable line calculator, reel-recovery fish slowdown) and
builds one object per pipeline stage for the session:
- `FightPlayerPressureStage`: force budget, pressure gain, tension build rate, pressure/reel fatigue;
- `FightFishMotionStage`: line-constrained fish motion;
- `FightRodMovementStage`: rod pull, lateral rod control, stroke distance, movement within water and bounds;
- `FightLineRecoveryStage`: line and stroke credit, reel-hold recovery, hard line limit;
- `FightLandingTensionStage`: final tension, landing mode (spec 190: zone ease to the base, landing load, its end by
  release / drag slip / overload), landing frame;
- `FightStaminaFrameBuilder`: stamina frame;
- shared by the stages: `FightLineConstraint` and `FightPoleSector`.

Bootstrap only composes. The running game session is `game/application/session/GameApplication` (state machine,
update/draw order, casting and chum flow, inventory reactions). Its debug events and diagnostics are injected ports:
production composes `InactiveDebugEvents` and `InactiveGameDiagnostics`, DEV composes `dev/runtime/BrowserDebugAdapter`
and `GameDebugFacade` (the `config-updated` subscription stays session lifecycle). `GameFishingFacade` lives in
`game/application/fishing` and `GameViewportFacade` (bounds, rod position, rod visual offset) in
`game/presentation/viewport`. `GameCompositionRoot` builds them and injects the clock, fish database and viewport facade.

Styles live in `src/game/presentation/styles/`; DEV metric/parameter descriptions in `src/dev/metadata/`.

## Inventory

`bootstrap/production/player_inventory_composition.js` composes the player's inventory once per page:

- Without its own save (`fishing_game_player_inventory_v2`, schema 4, or a previous schema) the inventory starts
  in one of two ways. A new player gets the configured starting items directly in the current format
  (`StartingInventorySnapshotFactory`; starting equipment and build templates are rejected). Spec 184 D6 (TK-377): the
  configured set is `CONFIG.player` in production (the short production start); dev.html passes
  `DEVELOPMENT_PLAYER_START` (`src/dev/data`) as the root's `playerStart`, merged by `playerStartConfig` (its items,
  equipment and assemblies; its one-time grants after the production ones, `evenIfHeld` adding even to held items). A player with the
  classic save keys (`player_inventory`, `player_equipment`) goes through `LegacyInventorySaveSource`, which
  migrates and seeds them, and then `InventoryLegacyMigration`. The legacy source is read only in that case.
- `InventoryCompositionRoot` builds the repository, assemblies, equipment state, loadouts, transactions and:
  `InventoryCommandService` (player actions from the UI), `InventoryUiState` (navigation state),
  `InventoryGameplayCommands` (consumption, line breaks, auto-refill), `InventoryItemRemovalService`,
  `InventoryGameplayBridge` (read models and readiness for gameplay) and `InventoryFacade` (view model + dispatch).
- Spec 184 (TK-375): an equipped root is one piece, except in a slot that holds stacks (`takesWholeStack` in
  `EQUIPMENT_SLOT_CONFIG`, `slotTakesWholeStack`: the hand chum, the drink): equipping and the auto-refill put the whole
  stack there, each use takes one from it, and the repository accepts such a root as a stack
  (`InventoryItemReservationPolicy.allowsStack`). Items kept as one stack (`stacksAsOne`: drinks, aquarium feed) join an
  identical loose stack on a grant (`InventoryItemGrantService`) and on load (`InventoryStackConsolidation`).
  TK-376: `InventoryItemUse` is one use of an item (its status, then −1), shared by the editor's «Випити»
  (`InventoryCommandService`) and the HUD drink button (`InventoryGameplayCommands.useEquipped` →
  `PlayerInventory.useEquipped`, not behind the tackle lock); `DrinkHudControl` (platform) is redrawn on inventory changes.
- `PlayerInventory` is what the game uses: lock while tackle is in the water, cached equipment with the rod's cast
  display stats (`RodCastDisplayStatsWriter`, labels from presentation), tackle load limit (`TackleLoadLimitPolicy`),
  change events, consumption and gameplay events.

## Guard

`utils/checks/architecture/architecture-check.js` (Quick and Architecture suites) parses every `src/**/*.js` module and fails on:

- an import not allowed by the table above, a non-relative or extensionless specifier, an unresolved
  import or a non-literal dynamic import;
- an import cycle;
- a production module (reachable from `game.entry.js`) in `dev` or `bootstrap/development`;
- a host global outside `platform`/`dev`;
- a page that does not load exactly its one module entry;
- a module exporting more than one class, a module not named after its class (`snake_case(Class).js`), or a
  class named `*Manager`, `*Util(s)` or `*Helper(s)`;
- a Cyrillic string or template literal in `engine`, `game/domain`, `game/application`, `platform` or `bootstrap`,
  except arguments of `console.*`/logger calls (diagnostics) and the save-format names in
  `game/domain/loadouts/persisted_loadout_names.js`. Player-facing text lives in presentation catalogs
  (`INVENTORY_MESSAGES`, `FISHING_MESSAGES`, `HUD_LABELS`, …) injected through constructors by bootstrap.

It reports the production and DEV graph sizes and runs its own negative fixtures first.

## Presentation styles

Native HTML pages are the CSS composition roots. `index.html` loads 22 production stylesheets;
`dev.html` reuses the exact ordered prefix and appends three DEV stylesheets. Shared DOM tokens,
inventory theme, reusable BEM blocks and component rules have distinct owners. Responsive and
reduced-motion rules live beside the affected component. Static HUD and DEV appearance is CSS;
browser adapters supply dynamic values and presentation state classes. Domain/Application do not
know CSS, and Canvas configuration retains its existing injected owners.

[Presentation styles](styles.md) documents ownership, BEM conventions, validation and the decision
to keep native CSS until SCSS compilation is justified. The read-only page stylesheet reader checks
the actual HTML composition. The usage guard also enforces BEM, visible focus/font rules and absence
of static style injection, without weakening architecture or behavior checks.

## Checks

```text
npm run check                 all checks (syntax, architecture guard, behavior tests)
npm run check:quick           fast subset
npm run check:gameplay        fishing and game-cycle systems
npm run check:inventory       inventory systems (also :items, :tools)
node utils/run-checks.js --check game-cycle
```

`game-cycle` is the end-to-end regression. It composes casting and fights through the production
`bootstrap/production/fishing_services_composition.js` and compares its report with
`utils/testing/baselines/game-cycle.txt`. A refactor that preserves behavior leaves that file unchanged. A gameplay
change that changes the report re-baselines it (`npm run baseline:game-cycle`) in the same commit.

## Screens

World movement and render scale share one `LocationWaterMetricResolver` per location (spec 109). Bootstrap creates
it beside the `LocationMap`; `GameWorld` and `WorldPerspective` read those same instances. World X scale and ground
Y squash come from metric pixels/metre; the camera scale applies once, and the rod keeps its screen-space contract.
Waiting/biting constrain final tackle position and outward velocity on the metric plane using the same line-depth
budget as casting and fights (spec 108).

DEV's zone editor (spec 110) owns only diagnostic visibility and cached annotation geometry. Its metre grid projects
through the actual water metric; config edits use the existing runtime overrides. The production frame supports an
optional generic annotation model, drawn by one cached `PixiAnnotationRenderer` or by DEV's Canvas fallback, never
both. A hidden background clears black and removes the water's copied background layers. No additional frame loop.

DevTools (spec 174): `DevTools` (`src/dev/tools/dev_tools.js`) owns the panel's lifecycle, navigation and the order of
its modules (`src/dev/tools/modules/*`, contract in `dev_panel_module.js`); every edit goes through `DevConfigEditService`
(`src/dev/tools/config/`: override store, catalogs, the hooked fish, events), config and catalog trees are drawn by
`ConfigTreeRenderer`, controls are classes in `src/dev/tools/controls/` and `DevToolsUI` lays them out (rail, pages,
sections, search, drill-in, dialog). Modules still receive their collaborators through the `DevTools` constructor (one
composition point in `development_game_startup.js`).

Location zones (spec 130) are data-only modules `src/game/config/raw/locations/zones/<locationId>.js` (`ZONES`), which
`game/config/databases/location_catalog.js` joins to the raw `MAP_DB` (raw data imports nothing); `src/dev/location/zone_export_format.js` owns their canonical form (key order, JSON, SHA-256 hash,
file envelope, validation, diff, module source). The DevTools "Редактор" works on one chosen location
(`ZoneEditorState.locationId`) and draws and drags only the location on screen (`loadedLocationId`); another one is
opened by reloading `dev.html?location=<id>`. Its "Збереження" exports that location's zones as a file, imports such a
file into the session's overrides and resets them to the code. `npm run apply:zones -- <file>` (`utils/apply-zones.js`)
writes a file into the module after validation, a clean-target and conflict check, confirmation and a backup under the
Git directory; it never commits. A bare file name that is not in the command's directory is taken from the user's
Downloads folder (TK-285: DevTools shows this command after the export). The radio's sound settings (TK-099) follow the same path: the data module
`src/game/config/raw/radio/radio_sound_settings.js` (`RADIO_SOUND_SETTINGS`: `effects`, `signal`) feeds `CONFIG.radio`,
`src/dev/radio/radio_sound_settings_format.js` owns its canonical form, DevTools «РАДІО» exports the live values and
`npm run apply:radio -- <file>` (`utils/apply-radio-sound.js`, shared steps in `utils/apply-module-helpers.js`) writes them
back. The section "Зони риболовлі" holds the zones inside the castable area (spec 136): `CastableZoneReadings` reads their real values through the game's own classes (location, equipment, a chosen net and fish), `CastableDependentZones` previews them from the rod's real position with the editor's line length and a conditional float, and owns their hover, the hand-chum far line (the only value it writes, the location's `chumCastDistance`) and the test chum zones (`ChumTestZones`, drawn as the game's own chum records).

One page, several screens (spec 084). `engine/screens/ScreenHost` keeps one active screen above the base game:
opening suspends the base, a lazy factory creates the screen, closing disposes it and resumes the base. The House
is such a screen: `bootstrap/production/house_screen_composition.js` mounts `HOUSE_SCREEN_MARKUP` into the page's UI
surface and composes the House over the session's live bait service and game clock
(`GameCompositionRoot.getSessionServices()`), so no second config runtime, clock or storage owner exists.
Spec 179 stages E, J, L: `bootstrap/production/emission_screen_composition.js` is the screen's per-frame update — the
«Радіація» status, the emission's veil, then one view motion for the scene (`SceneLayer.setViewMotion`): the emission's
shake (`EmissionCameraShake`) plus the vodka's sway without radiation (`IntoxicationEffect`, whose blur joins the scene's
blur). Presentation computes numbers; the platform's `SceneCanvasMotion` moves the scene's canvas by CSS.

Spec 179 D12 (TK-371): `bootstrap/production/house_visit_composition.js` composes the House on both pages — production's HUD
house button (`HouseEntryControl`, top-left, `entryControl: true`; dev.html keeps its DevTools button there, TK-371.3) asks `Game.requestHouseEntry()` (tackle put away), and the base's
suspend/resume are `Game.enterHouse()/leaveHouse()`: the game loop keeps running but only steps the location's world
(`GameApplication`, every `CONFIG.houseVisit.worldTickMs`, no drawing), while `HousePresence` stops the location's effects
on the player (emission screen, keepnet dose, item wear, the radiation debuff). The House's code is in the page bundle
(TK-371.1: a lazy `import()` split shared modules into extra start chunks over spec 160's limit); DEV also opens it directly (DevTools → House, `dev.html?screen=house`).

## Assets and preloading

Today `AssetPreloadCoordinator` (platform) preloads location backgrounds, the depth map and fish sprites through
`ImageAssetProvider` and returns `AssetLoadResult`. The smart preloader ([spec 047](../specs/047-smart-asset-preloader/spec.md),
first step [spec 083](../specs/083-preloader-foundation/spec.md)) replaces it in steps: `engine/assets` holds the
immutable `AssetCatalog`, the pure `AssetVariantSelector`, the shared priority `AssetLoadQueue` and
`StartupLoadProgress`; the browser transport (`platform/browser/assets/browser_asset_transport.js`) and the optional
Spine capability stay in platform. Until the facade step these engine modules are exercised only by checks. Raster
art is WebP under `assets/`; image masters live in `asset-sources/` and are never published
([spec 082](../specs/082-webp-art/spec.md)).

Assets by stable id ([spec 157](../specs/157-startup-load-optimization/spec.md) R16): `npm run assets:sync` keeps the
generated registry `src/game/config/generated/asset_registry.js`; `engine/assets/asset_registry.js` (`AssetRegistry`,
pure) is composed once in `GameCompositionRoot` and passed through constructors. Configuration and code name assets by
id; the place that loads a file (the DOM factory, image/audio loaders, the Spine loader, the scene's float art)
resolves it. No source holds an `"assets/…"` literal (`asset-references` check); paths already stored in game state (a
caught fish's `imagePath`) are mapped back with `idOfPath`.

Render resolution ([spec 100](../specs/100-render-resolution-and-image-quality/spec.md)): the game works in logical
(CSS) pixels. `CanvasMetricsProvider` (platform) is the only owner of the game canvas element's size: its backing store
is logical × `min(devicePixelRatio, CONFIG.canvas.maxPixelRatio)` and its CSS size the logical size. `Canvas2DSurface`
reports logical sizes; `beginFrame()`, called by `GameRenderCoordinator` before each frame, applies the base
transform, and `drawImage` chooses the image filter from each draw's scale (spec 102: `"medium"` for downscales over
1.5×, otherwise `"low"`, never `"high"`). Offscreen data surfaces keep ratio 1. Rules:
[docs/rendering.md](rendering.md) (mandatory before rendering work). Fish art comes in sized variants
(`game/presentation/fish/fish_art_variants.js`: thumbnail 128, display 768). The victory image source
`fishDisplayImagePath` is injected into both `OutcomeRenderFrameBuilder` and `AssetPreloadCoordinator`.

Spine ([spec 099](../specs/099-spine-rod-animation/spec.md)): `engine/animation` holds the scene port method list
(`SKELETAL_SCENE_METHODS`) and `ScalarSmoother`. `platform/browser/animation` holds `SpineRuntimeProvider` (lazy
import, version line; the composition names the runtime module: the WebGL scene's `pixi_runtime_module.js`, spec 170),
`SpineScene` (the only user of the Spine API), `SpineBundleLoader` (atlas, pages and skeleton through `AssetLoadQueue`)
and `SpineAtlasTextReader`. Third-party code lives in `vendor/` and is
pinned by `vendor/manifest.json`. `utils/vendor-libraries.js` writes every entry from the exact npm devDependencies
(`--check` compares). The architecture check verifies each vendor file's SHA-256, that it has no imports and that only
its one named importer imports it. The rod (presentation, `game/presentation/fishing`): `RodAnimationStateResolver` (pure pose choice) and
`RodAnimationController` (modes rectangle → static → spine, the `RodAnchorFrame` whose tip starts the line) are
advanced by `FishingEquipmentRenderModelBuilder.prepareRod` while the fishing frame is built. `RodStaticRenderer`,
and `RodLineRenderer` draw the 2D reserve from the frame model; Spine draws only on the WebGL scene (spec 170). `bootstrap/production/rod_animation_composition.js`
wires them for the session. `SpineSetupPoseReader` (platform) gives the static picture without the runtime. DEV:
`SpineDevSection` (DevTools «SPINE», subjects `ROD` and `BOAT`, TK-389) uses only the controller's DEV port: Spine
on/off, clip switches, live bone setup edits and the export of the edited skeleton JSON through the DEV file port.

WebGL scene layer ([spec 103](../specs/103-webgl-scene-layer/spec.md); stages 0 and 1, the latter in
[spec 104](../specs/104-scene-layer-infrastructure/spec.md)): `engine/scene` holds the port (`SCENE_LAYER_METHODS`:
`render(frame)`, `isActive()`, `whenReady()`, `prepare(assetIds)` (uploads during loading, spec 105 D2), the DEV
`getStatus`/`loseContext`/`restoreContext`, `dispose()`),
`InactiveSceneLayer` and `DeferredSceneLayer` (the port at composition time while the runtime loads lazily).
`bootstrap/production/scene_layer_composition.js` composes it from `CONFIG.canvas.scene` (`"canvas"`:
inactive layer, opaque 2D canvas, no Pixi download; `"webgl"`, production since spec 105 D6: lazy Pixi layer,
transparent 2D canvas); DEV overrides
the mode with `dev.html?scene=`. `game/presentation/rendering/SceneLayerRouter` decides once per frame which layer draws
each world kind (`SCENE_KINDS`, bottom first): a kind is on the scene only while WebGL is active, the scene has a
renderer for it and every kind under it is there; otherwise its 2D component draws (`canvasVisibility`), so a lost
context falls back to the 2D canvas. `GameRenderCoordinator` updates the router, renders the scene in the probe's
`scene` section only while a kind is on it, then starts the 2D frame (cleared only when the background is on the scene)
and runs the 2D passes. `platform/browser/scene/pixi_runtime_module.js` is the only importer of the vendored Pixi 8 +
spine-pixi-v8 esbuild bundle (`vendor/pixi/8.22.0/pixi-scene.js`) and keeps Pixi's tickers stopped. `PixiSceneLayer`
puts an Application on a `game-shell__scene` canvas right before the game canvas (without ticker, event system,
browser extensions, auto density or GC, sized from `CanvasMetricsProvider`) and renders a warm-up frame during loading;
startup waits for it. Stage 2 ([spec 105](../specs/105-scene-background/spec.md)): the scene draws the `background`
kind (`PixiBackgroundRenderer`: the world model's time-of-day layers as two pooled sprites) from `SceneTextureCache`
textures of the images the page's `ImageAssetProvider` loaded, presents a frame only when the background changed, and
sets its pixel ratio from the art. Stage 3 ([spec 106](../specs/106-scene-water/spec.md)): `PixiWaterRenderer` draws
ripples over the background inside the location's castable zones (a copy of the background's layers through Pixi's
`DisplacementFilter`, its map refilled by `WaterWaveField` at `CONFIG.canvas.water.frameRate`, drifting with the location's
current, `world.current`). Stage 4 ([spec 107](../specs/107-scene-entities-rod/spec.md)): `PixiWorldEntitiesRenderer` and
`PixiFightAreaRenderer` draw the bait boats, chum zones and fight areas with `Graphics` in the 2D renderers' colours
(dashes as segments, clips as masks, emoji as `SceneTextTextures` sprites), rebuilt only when their
`SceneChangeFingerprint` changes; `PixiLineRenderer`, `PixiRodRenderer` and `PixiFloatRenderer` draw the line, the rod and the
tackle. The Spine rod runs on spine-pixi-v8 inside the scene: `SpineScene` drives a Pixi `Spine` view
(`createPixiSpineRuntime`, y-down world) over a `SceneSkeletalSurface`, and `composeRodAnimation` picks that runtime and
surface; without a ready WebGL scene the rod and the boat keep their static pictures on the 2D reserve (spec 170). DEV: DevTools
"🖼️ СЦЕНА WebGL" (`dev/tools/SceneLayerDevSection`, with the live water settings). Rules:
[docs/rendering.md](rendering.md).

## Client-server architecture and TypeScript roadmap

```text
CLIENT (Browser Vanilla JS / 60 FPS) ↔ [WebSocket / REST Fastify] ↔ BACKEND (Node.js TypeScript)
```

### 1. Authoritative Backend (Node.js & TypeScript)
- **Backend Stack**: The backend runs on Node.js and is written entirely in **TypeScript** from the start. Recommended frameworks: Fastify for high-performance HTTP/REST endpoints and `ws`/`uWebSockets.js` for real-time game traffic.
- **Authoritative Server Model (Anti-Cheat & Integrity)**: Critical calculations, probabilities, and chances live authoritatively on the backend:
  - Random Number Generation (RNG), bite chances and drop tables;
  - Fish weight, species generation, and bite timing;
  - Validation of fight legitimacy, tackle tension, and landing physics;
  - Authoritative inventory state, transactions, shop validation, and coin balance;
  - Game persistence and database storage (PostgreSQL / Redis).
  - The client never decides or dictates catch outcomes or currency grants.
- **Isomorphic / Shared Domain**: Pure Domain and Engine layers (`src/game/domain/`, `src/engine/`) contain zero DOM, Canvas or browser global dependencies. This enables mathematical and policy models (tackle load limits, stress models, gear integrity, formulas) to run or be shared directly on the TypeScript backend without duplicating logic.

### 2. Client-Server Separation & Framework Policy
- **Client Responsibilities**: The client is strictly a rendering, animation, audio, and input layer. It executes a 60 FPS frame loop (Canvas 2D / WebGL PixiJS), Spine skeletal models, HUD updates, DOM inventory/dialog layout (BEM, CSS tokens, 320px responsive baseline), and pointer/gesture input.
- **No Heavy Frameworks**: Heavy enterprise frameworks (such as Angular) and reactive Virtual DOM frameworks (such as Vue) are prohibited on the client to avoid game-loop interference, Zone.js change-detection overhead, GC pause stutter, and unnecessary abstraction layers.
- **Communication Protocols**: Real-time gameplay events (casting confirmation, bite triggers, fight synchronization, time-of-day phases) use WebSockets; account, persistence, and transactional inventory actions use REST/RPC (Fastify).

### 3. Language and TypeScript Roadmap
- **Backend**: 100% written in TypeScript from inception.
- **Client prior to version 1.0.0**: The browser client codebase remains on zero-build native ESM in Vanilla JavaScript for maximum iteration speed, instant browser refresh, and transparent debugging. The repository and local development run without a build; only a release is bundled (`utils/build-release.js`, spec 157 R13, [deployment.md](deployment.md)).
- **Client after version 1.0.0**: A planned migration of the entire client codebase to TypeScript will take place, establishing an end-to-end type-safe TypeScript codebase with shared type contracts across client and backend.

## Migration history

The classic-script → ESM migration (Stages 1–7.1) and all of its records, evidence, Manifest and
tooling are archived at annotated Git tags; `develop` keeps only the game, its DEV tools and its tests.

- `migration-final-archive` — the complete migration apparatus at v0.27.2 + Stage 7.1 preparations
  (64-check catalog). Reproduce with `git worktree add <dir> migration-final-archive`, `npm ci`, `npm run check`.
- Earlier recovery tags: `stage3-evidence-archive`, `stage6-classic-runtime-archive`,
  `stage7-compat-tools-archive` and the other `*-archive` tags.
