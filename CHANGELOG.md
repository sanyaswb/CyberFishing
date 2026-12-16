# CyberFishing changelog

Latest 10 releases. Older entries: [CHANGELOG_ARCHIVE.md](<D:/dev/cyber fishing/CHANGELOG_ARCHIVE.md>).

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

## v0.52.99 - Review before the push: the hook escape reads its settings once per roll (TK-420.1)

- The hook escape reads only its check interval every fight frame and its full settings once per roll. The game plays exactly as before. (Corrected in v0.52.100: the game already reused those settings between frames; only the checks built them anew.)

## v0.52.98 - Fight: the fish can come off the hook (spec 191, TK-420)

- Every second of a fight the fish may shake the hook loose: after 5 s without a pull (or on a slack line) with a 10 % chance per second, and whenever the tension is above the weakest tackle part (1 % plus 1 % for every 10 % over). A fish heavier than the hook's limit escapes more often, a better hook less often (quality 10: × 0.3). The fight then ends with «FISH ESCAPED» and the bait is lost. No escapes while landing.
- GOD MODE «Риба ніколи не зривається з гачка» works again: the fish never comes off, overload included.
- The numbers are in DevTools «Конфіг» → `physics.fight.hookEscape`.

## v0.52.97 - Fight: a slack line stays slack at the strike (TK-418)

- If the line hung slack when the fish bit, the fight now starts with that slack: the fish runs without tension at first and the reel takes the line up. Before, the strike pulled the line taut at once.
- On the development page «Провис ліски переходить у бій» in DevTools «Конфіг» switches back to the old taut start.
