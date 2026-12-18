# CyberFishing changelog

Latest 10 releases. Older entries: [CHANGELOG_ARCHIVE.md](<D:/dev/cyber fishing/CHANGELOG_ARCHIVE.md>).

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

## v0.52.102 - Fight: 60 % less garbage per step, down to ~35 KB (spec 192 stage B, TK-423)

- A fight step now allocates ~33–36 KB instead of ~82–91 KB (−74 % since start of spec 192): the pipeline orchestrator, line system, pole sector, fish/rod motion, rod pull/control, retrieve, drag, pressure/fatigue and tackle stress reuse their records instead of building new objects and closures every step. The fight plays exactly as before.

## v0.52.101 - Fight: a third less garbage per step (spec 192 stage A, TK-422)

- A fight step now allocates about a third less memory (about 85 KB instead of 130 KB): the fish's stamina frame, the weakest tackle part and the fish's forces reuse their records instead of building new ones every step. This should mean fewer garbage-collection pauses in a fight. The fight plays exactly as before.

## v0.52.100 - Checks: allocation budgets for the fight (TK-421)

- The checks now measure how much memory a fight step and a fight frame of the HUD allocate and fail when new per-frame objects appear, naming where they are made. Today a fight step allocates about 130 KB (to be reduced later), a fight HUD frame about 1.9 KB.
- The checks use the same cached fight settings as the game, and the game no longer has a second, uncached copy of them. The game plays exactly as before.
- Correction to v0.52.99: the hook escape did not build a new object every frame in the game — the settings were already reused; only the checks built them anew.
