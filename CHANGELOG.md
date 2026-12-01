# CyberFishing changelog

Latest 10 releases. Older entries: [CHANGELOG_ARCHIVE.md](<D:/dev/cyber fishing/CHANGELOG_ARCHIVE.md>).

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

## v0.52.91 - Fight: the tackle no longer breaks once nothing pulls it (TK-413)

- After an overload the tackle's stress fades without failure chances: the line, rod or hook can break only while the load is above their limit.

## v0.52.90 - Fight: a slack line does not pull, the drag slips by the fish's pull (TK-410, TK-411)

- A fish that swims toward the rod faster than the reel winds leaves the line slack: while the rod is not held, a slack line carries no tension and puts no stress on the tackle, and the reel winds the slack in. Holding the rod keeps the line taut as before.
- The drag gives line when the fish pulls harder than the drag is set, also while the rod is held; before, a held drag stopped a fish pulling up to twice its setting.

## v0.52.89 - Review before the push: lightning draws no hidden quads, one way to read weather values (TK-406.3, TK-405.1, TK-408.1)

- The lightning no longer makes the GPU draw hundreds of invisible quads during a strike.
- dev.html «ПОГОДА»: the fields at a slider's level and the links read their values without building a record on every live update; the weather import applies a file exactly as apply:weather does; apply:weather names a broken file's own reason first.

## v0.52.88 - Weather export: a rule and a check that it stays complete (spec 189, stage C)

- Checks only: a new weather setting that DevTools «ПОГОДА» can edit but the export would leave out now fails the checks; DEVELOPMENT_RULES «Weather export» says how to add or rename weather settings.

## v0.52.87 - Weather export: every weather setting, only the changes (spec 189, stage B)

- dev.html: «ПОГОДА» → «Експорт погоди» now carries every part the section edits — the lightning, starfall, water, emission screen, radiation hiss, Geiger counter and the location's current too — and only the changed parameters (was → is). `npm run apply:weather` applies just those, so a file still applies after the code changed elsewhere; a parameter changed in the code since the export is the only conflict. Old files still apply.

## v0.52.86 - Weather settings in their own data files (spec 189, stage A)

- No change in the game: the lightning, starfall, water, emission screen, radiation hiss, Geiger counter and the location's current now live in their own data files, so the weather export can carry them (next step).
