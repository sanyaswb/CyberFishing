# CyberFishing changelog

Latest 10 releases. Older entries: [CHANGELOG_ARCHIVE.md](<D:/dev/cyber fishing/CHANGELOG_ARCHIVE.md>).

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

## v0.52.96 - Fight HUD: the tension bar keeps up (TK-419)

- The tension bar now reaches a new value in about a quarter of a second instead of almost a second, so a fish's jerk or an overload shows right away; it still moves smoothly.

## v0.52.95 - Configuration cleanup (TK-417)

- Removed about 40 configuration parameters that no code read (an unused hook-escape block, old line-breaking timers, unread rod-visual and drag-bar settings and others). The game plays exactly as before; DevTools «Конфіг» no longer lists them.

## v0.52.94 - Fight HUD: the green landing bar, only tension and landing for players (spec 190 stage C, TK-416)

- In the catch zone a green «ВИЛОВ» bar appears under the tension bar: it fills while you lift the fish and reaches 100 % when the fish is landed; when you let go it drops quickly, slowing a little at the end.
- Players now see only the tension and landing bars in a fight. The development page keeps stamina and exhaustion too, and DevTools «СЦЕНА» → «Шкали бою» switches each fight bar on or off (drawing only).

## v0.52.93 - Fight: the drag protects the line (spec 190 stage B, TK-415)

- A fully tightened drag that is weaker than the tackle still slips at its limit, so the line no longer breaks through it. The tackle can break only when the drag is at least as strong as its weakest part, or on a pole without a reel.

## v0.52.92 - Fight: landing is a mode of its own (spec 190 stage A, TK-414)

- In the catch zone a pull lifts the fish out of the water: it stops fighting (states, motion, stamina and exhaustion stand still) and the line load grows from its base + your pull to its full weight — fast first, slower at the end, up to 3 s for a fish as heavy as the tackle. The full weight lands it.
- Letting go ends the landing at once; a drag weaker than the fish slips and the fish fights again until you let go; a fish heavier than a fully tightened tackle breaks it — take it with the net.
- In the zone without a pull the fish's load on the line eases down to its base.
