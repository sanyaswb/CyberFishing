# CyberFishing simplified fight physics formula map

This document describes the production fight model used from `v0.19.5`.
The old pressure-transfer / retrieve-water-drag / dynamic-relative-speed fight model is no longer the active model.

## Core idea

```txt
fish = passive water weight + active state/direction force
player = rodHold force
movement = rodHold force - fish opposition
tension = fish tension + capped player hold tension
reelHold = safe line recovery after rod stroke is full, not extra fight force
```

## 1. Fish passive force

```js
fishPassiveKg =
  fishWeightKg
  * physics.water.tautBodyResistancePerKg
  * fish.physics.forceProfile.basePower;
```

Meaning: the fish's effective water weight on a taut line.

## 2. Fish active force

```js
fishActiveKg =
  fishPassiveKg
  * fishStateForceMultiplier
  * directionMultiplier;
```

`fishStateForceMultiplier` comes from the active behavior state.
`directionMultiplier` comes from `physics.fight.directionForce`.

## 3. Fish opposition

```js
fishOppositionKg = fishPassiveKg + fishActiveKg;
fishTensionKg = isLineSlack ? 0 : fishOppositionKg;
```

Meaning: the force the player must exceed to move the fish toward the player.

## 4. Rod hold

```js
rodHoldMaxKg = Math.max(0, rodLimitKg - fishTensionKg);
effectiveRodHoldKg = min(rodHoldKg, rodHoldMaxKg) * rodAngleMultiplier;
```

Full `effectiveRodHoldKg` works against the fish. It is not clamped by the line.
A weak line can still break if the player over-holds.

## 5. Hold contribution to tension

```js
rawPlayerHoldTensionKg = effectiveRodHoldKg * holdTensionRatio;
movableHoldTensionCapKg = fishOppositionKg * movableHoldTensionCapRatio;

playerHoldTensionKg = fishCanMoveTowardPlayer
  ? Math.min(rawPlayerHoldTensionKg, movableHoldTensionCapKg)
  : rawPlayerHoldTensionKg;
```

Meaning: when the fish can move, excess player force becomes speed instead of unlimited line tension.
When movement is blocked, full raw hold tension loads the tackle.

## 6. Drag blocked force, total tension and stress

```js
fishTensionKg = lineSlack ? 0 : fishOppositionKg;
totalTensionKg = fishTensionKg + playerHoldTensionKg;

rodStressRatio = totalTensionKg / rodLimitKg;
lineStressRatio = totalTensionKg / lineLimitKg;
hookStressRatio = totalTensionKg / hookLimitKg;
```

Meaning: fish-won force controls escape movement and drag slip, but it does not replace fish tension.
`totalTensionKg` is for tackle stress only; it is not a speed source.

## 7. Movement winner and speed

```js
fishWonForceKg = Math.max(0, fishOppositionKg - effectiveRodHoldKg);

towardPlayerForceKg = Math.max(0, effectiveRodHoldKg - fishOppositionKg);

if (towardPlayerForceKg > 0) {
  speedMps = Math.sqrt(towardPlayerForceKg / physics.water.motionResistance)
    * physics.water.speedMultiplier;
  direction = "toward_player";
}

if (fishWonForceKg > 0) {
  speedMps = Math.sqrt(fishWonForceKg / physics.water.motionResistance)
    * physics.water.speedMultiplier
    * fish.physics.movementProfile.baseSpeed
    * fishStateSpeedMultiplier;
  direction = "away";
}
```

`stateSpeedMultiplier` affects movement speed only. It does not add tension.
Fish escape speed is based on clean fish-won force, never on `totalTensionKg`.
`radialAwayRatio` is the normalized outward component of fish movement along
the line axis, so a 45 degree escape projects about 0.707 of fish-won force
onto the radial direction. `yAwayRatio` remains a temporary compatibility
alias.

## 7.1. Y drag escape

```js
dragLimitKg = reelDragMaxKg * dragRatio;
fishWonRadialForceKg = fishWonForceKg * radialAwayRatio;
// TK-411: the line runs through the drag — on a taut line the drag carries at most its limit, whatever the player
// holds (the hold is already capped by the limit), so the slip compares the fish's own radial pull with the limit.
fishPullRadialForceKg = fishOppositionKg * radialAwayRatio;
activeDrag = dragRatio > 0 && dragLimitKg > 0;

// TK-415 (spec 190 D1), DragLockPolicy — one rule for the fish force, the fish motion and the fight drag context:
// the drag cannot slip only without a drag (pole) or when fully closed AND not weaker than the weakest tackle part.
// A closed drag weaker than the tackle still slips at its limit, so the tackle cannot be overloaded through it.
dragLocked = !dragSupported || (dragRatio >= 0.999 && dragLimitKg >= weakestTackleLimitKg);

// Threshold drag model:
// - open drag blocks nothing;
// - active drag blocks Y escape up to its kg limit;
// - only the fish's pull above that kg limit becomes Y movement;
// - if the line cannot slip, Y escape is blocked and all won Y force loads the line.
shouldSlipDrag = lineTaut && outward && lineCanSlip && activeDrag && fishPullRadialForceKg > dragLimitKg;

dragBlockedForceKg = lineCanSlip
  ? activeDrag ? Math.min(fishWonRadialForceKg, dragLimitKg) : 0
  : fishWonRadialForceKg;

yEscapeForceKg = lineCanSlip
  ? activeDrag ? Math.max(0, fishPullRadialForceKg - dragLimitKg) : fishPullRadialForceKg
  : 0;

excessYForceKg = yEscapeForceKg;
excessYSpeedPx = speedFromForce(yEscapeForceKg) * Math.sign(targetYSpeedPx);

finalXSpeedPx = targetXSpeedPx;
finalYSpeedPx = lineCanSlip ? excessYSpeedPx : 0;
```

Debug note: runtime drag effect is read from `dragRatio`, `dragLimitKg`,
`fishWonRadialForceKg`, `dragBlockedForceKg`, `radialEscapeForceKg` and
`finalRadialSpeedPxPerSec`. Active drag is a force threshold: outward radial
movement on a taut line starts only from the fish's radial pull above the drag
limit. Open drag blocks nothing, so the fish's full radial pull becomes escape
speed. A line that is not taut keeps the fish-won force (the hold slows the fish).

## 7.2. Slack line (TK-410)

```js
// Reel only, while the player does not hold the rod (holding, the rod takes the slack up; a pole's fixed line is
// kept taut by the rod). The rod stroke's won metres are line the bent rod keeps taut.
slackMeters = releasedMeters - fishDistanceMeters - rodStrokeWonMeters;
slackLine = slackMeters > fight.tension.slackMinMeters;

// FightLandingTensionStage: a slack line carries neither the fish nor the player.
fishTensionKg = totalTensionKg = slackLine ? fight.tension.slackTensionKg : /* taut model */;
playerHoldTensionKg = slackLine ? 0 : /* taut model */;

// ReelAutoRecoveryCalculator: the reel winds the stroke credit, then the slack, at its retrieve speed.
recoveredMeters = min(retrieveSpeed * dt, rodStrokeWonMeters + slackMeters, releasedMeters - fishDistanceMeters);
```

TK-418: the fight starts with the bite's slack — `releasedMeters = min(spool, fishDistanceMeters + biteSlackMeters)`,
`biteSlackMeters = max(0, castLineLengthBasePx - rodToFloatBasePx) / pixelsPerMeter` (CastRodControl, the last waiting
or biting update). DEV `CONFIG.debug.biteSlackIntoFight: false` starts taut (biteSlackMeters 0).

The tackle stress and the drag follow the slack tension (no stress, no slip). The fish moves freely inside the
released radius until the line is taut again.

## 7.3. Landing mode (spec 190, TK-414)

```js
// FightLandingTensionStage; config physics.fight.landing.mode. baseKg = fishPassiveKg (weight × tautBodyResistancePerKg
// × fishBasePower), fullKg = the fish's weight.
// In the catch zone without a pull: the fish loads the line with at most an ease to its base.
zoneKg -= (zoneFromKg - baseKg) / baseBlendSec * dt;   // not below baseKg; zoneFromKg = the fish tension at the entry
fishTensionKg = min(fishTensionKg, zoneKg);

// A pull in the zone starts landing (not again after a drag slip / overload until the player lets go):
startKg = min(fullKg, baseKg + playerHoldTensionKg);
durationSec = max(minSec, maxSec * min(1, fullKg / weakestTackleLimitKg) ^ timeRatioPower);
t = clamp01(elapsedSec / durationSec);
landingLoadKg = startKg + (fullKg - startKg) * (1 - (1 - t) ^ curvePower);   // ease-out
totalTensionKg = fishTensionKg = landingLoadKg;  playerHoldTensionKg = 0;

// End of landing, in this order:
//   released or left the zone        -> fight again (the progress is gone);
//   landingLoadKg > dragLimitKg (drag can slip) -> drag slip, fight again;
//   landingLoadKg > weakestTackleLimitKg        -> that part breaks at once (breakFromOverload, no stress roll);
//   elapsedSec >= durationSec                   -> landed = victory.
```

While landing the fish motion stage runs with no time passing (states, own motion and water drift stand still) and
FightService does not update its stamina or exhaustion. A fish heavier than the weakest part can only be taken with the
net.

## 7.4. Hook escape (spec 191, TK-420)

```js
// HookEscapeProcess (FightService, after the catch resolution); config physics.fight.hookEscape.
// GOD MODE noHookEscape or landing mode: no roll, idle time reset.
idle = !pullHeld || slackLine;            // the fight's control frame (FightPhysicsOrchestrator)
idleSec = idle ? idleSec + dt : 0;        // dt as the fight counts it (≤ maxDtMs)
// every checkIntervalSec (one roll per step at most):
idleChance = idleSec >= idleDelaySec ? idleChance : 0;
overRatio = totalTensionKg / weakestTackleLimitKg - 1;
overloadChance = overRatio > 0 ? overloadBaseChance + overloadStepChance * floor(overRatio / overloadStepRatio) : 0;
chance = (1 - (1 - idleChance) * (1 - overloadChance))
  * max(1, fishWeightKg / hookEffectiveMaxLoadKg)
  * lerp(1, bestQualityMultiplier, (hookQuality - 1) / 9);
escaped = hookEscapeRng.next() < chance;  // own stream <seed>:hookEscape
```

An escape ends the fight `failed` with the reason `hook_escape` («FISH ESCAPED»; the bait is lost).

## 8. Reel hold

```js
reelSafeMarginKg = reelHoldLimitKg - totalTensionKg;

reelHoldActive =
  rodStrokeRatio >= 1.0
  && playerHoldActive
  && reelSafeMarginKg > 0
  && !dragSlipping;

reelRetrieveSpeedMps =
  baseReelRetrieveSpeedMps
  * clamp01(reelSafeMarginKg / reelHoldLimitKg)
  * reelBearingBonusMultiplier;
```

Reel hold is safe post-stroke line recovery. It does not add to `netForceKg`.


## 9. Authoritative hooked movement

After the formula in section 7 produces target speed, hooked fish movement is applied directly:

```js
targetVelocityPxPerSec = moveDirection * speedMps * pixelsPerMeter;
position += targetVelocityPxPerSec * deltaTimeSeconds;
```

The generic `WaterEntity` velocity damping is skipped for hooked fight movement because the simplified fight model already includes water resistance and drag escape limiting.

`movementProfile.agility` still smooths behavior state transitions, but it does not damp stable fight speed.
