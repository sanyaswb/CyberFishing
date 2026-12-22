# CyberFishing changelog

Latest 10 releases. Older entries: [CHANGELOG_ARCHIVE.md](<D:/dev/cyber fishing/CHANGELOG_ARCHIVE.md>).

## v0.52.112 - Gas mask filters: 3 rarity tiers, differentiated stats and strongest-filter protection (spec 193 stage B, TK-429)

- Added the 3rd gas-mask filter (`gas_filter_titan`) and gave all three filters green/blue/purple rarity frames (`tier` 2/3/4 on `maxTier` 5), WebP icons, and differentiated stats: 3 min / −50 % rad (`gas_filter_coal`), 5 min / −70 % rad (`gas_filter_ash`), 8 min / −90 % rad (`gas_filter_titan`), with live remaining seconds and resistance stats in the editor and DEV grants/shop.
- Updated `GasMaskProtection` to drain the live filter with the fewest remaining seconds (instead of percent) while applying the strongest protection among all equipped live filters (G-159).

## v0.52.111 - Assets & Smart Loader: gas mask Spine (-l/-h), WebP filter icons, SVG empty slot (spec 193 stage A, TK-428)

- Converted the three gas-mask filter icons to WebP (~52–88 KB, masters archived in `asset-sources/`), extracted upright `gas-mask--1.webp` from `gasmask--1-h.atlas`, and switched the empty gas-mask equipment slot to the new `#gas-mask` sprite symbol (old `gas-mask.svg` archived).
- Added dual-atlas progressive Spine (`-l.atlas`/`-l.webp` first → `-h.atlas`/`-h.webp` upgrade) to `asset_registry_sync`, `assets-sync`, `SpineBundleLoader`, and the smart loader (`GameAssetPreloadFacade`, `asset_load_plan.js`).

## v0.52.110 - HUD: enlarge gas mask icon inside circle with minimal padding (TK-427.3)

- Expanded the `gas-mask` symbol in `assets/ui/inventory-sections.svg` to fill its 24×24 viewBox and enlarged `.hud-indicator--gas-mask .hud-indicator__icon` to `86%` in `hud-indicator.css` so the icon sits tightly in the HUD circle with minimal padding.

## v0.52.109 - HUD: remove crack lines overlay from gas mask indicator (TK-427.2)

- Removed the crack SVG overlay (`.hud-indicator__cracks` / `.hud-indicator__crack` / `--cracks-*`) from `GasMaskHudIndicator` and `hud-indicator.css` so the minimalist gas mask icon stays clean; cracks will be implemented later as a fullscreen first-person glass overlay (domain `gasMaskCrackStage` preserved). Broken masks (0 %) keep the danger border via `.hud-indicator--broken`.

## v0.52.108 - HUD: sculpted minimalist gas mask SVG icon (variant 3, TK-427.1)

- Updated the `gas-mask` outline symbol in `assets/ui/inventory-sections.svg` to the owner-approved variant 3: smooth dome, tilted oval lenses, prominent central round valve and two compact side filter canisters, with no straps.

## v0.52.107 - HUD: minimalist gas mask SVG icon without straps (TK-427)

- Redrew the `gas-mask` outline symbol in `assets/ui/inventory-sections.svg` used by the HUD gas-mask indicator: clean symmetric twin-filter silhouette (dome, round eyepieces, central exhale valve, two side filter canisters) with no straps.

## v0.52.106 - Fight overlay: anchor sector and line radius to base rod position and highlight clamped state (TK-426)

- Fixed the fight sector and line-radius overlay sliding with the rod's visual sideways offset during a fight: `FightAreaRenderFrameBuilder` now uses `getBaseRodVirtualPos`, matching the stationary physical boundary.
- Forwarded `poleFightSectorClamped` from `FightPhysicsOrchestrator` through the fight frame to the 2D/WebGL renderers so the clamped sector highlight works when the fish hits the sector edge.

## v0.52.105 - Fight: rod stroke tracks lateral control and pole virtual reel recovery (TK-425)

- Fixed a rod stroke accounting gap: `FightPhysicsOrchestrator` now records the full player-step distance (`beforePull → afterControl`, including lateral rod control) instead of stopping before `rodControl`, so sideways steering on a pole rod without a reel no longer drifts toward `max_distance_reached` before the catch zone.
- GOD MODE pole virtual reel recovery (`virtualRecoveredMeters`) now also frees rod stroke credit (TK-364).

## v0.52.104 - Review before push: fight stage reset and exhaustion/landing cleanup (spec 192, TK-424.1)

- Full critic's code review of spec 192 stages B–C: `FightPhysicsOrchestrator.resetPlayerPullMotion()` now also resets the reel-hold recovery timer and catch-zone flag; `EnduranceMovementDebuffCalculator` reuses its record in the exhaustion phase; removed per-step scratch objects in `FightPoleSector` / `FightLandingTensionStage` and dead `#writeFrame` in `LineConstrainedFishMotionResolver`. The fight plays as before.

## v0.52.103 - Fight: ~90 % less garbage per step, down to ~12–16 KB (spec 192 stage C, TK-424)

- Completed spec 192: a fight step now allocates ~12.4–15.6 KB instead of ~129–139 KB (−89 %): the remaining stamina/endurance calculators, reel recovery, line constraints, failure selector, tension calculator, input composer, fish behavior, water entity and fight/catch/force services all reuse their records with zero per-step JS object allocations (what remains is V8 float64 HeapNumber boxing across ~45 modules). The fight plays exactly as before.
