import { StaminaBalanceFrame } from "../../domain/fishing/stamina/stamina_balance_frame.js";
import { hasFinitePoint } from "../../../engine/math/number_normalization.js";
import { isLineTaut } from "../../domain/fishing/line_state_queries.js";

const EMPTY_CONFIG = Object.freeze({});

// A finite positive number, or null for the next source.
function firstPositive(candidate) {
  const value = Number(candidate);
  return Number.isFinite(value) && value > 0 ? value : null;
}

// Fight pipeline stage resolve_stamina_frame: the fish stamina frame of one step (resistance, lateral context,
// line angle and tautness) and the one-time budget overflow warning; reset() re-arms the warning. Spec 192: it
// returns the balance frame's own record (valid until the next step) and allocates nothing per step.
export class FightStaminaFrameBuilder {
  #staminaBalanceFrame = new StaminaBalanceFrame();
  #balanceInput = {};
  #lateralContext = { fishLateralOffsetPx: 0, maxAllowedLateralOffsetPx: 0, angleRatio: 0 };
  #staminaBudgetOverflowWarningActive = false;
  #config;
  #logger;

  constructor({ config, logger }) {
    this.#config = config;
    this.#logger = logger;
  }

  buildStaminaFrame({
    forceData,
    rodPullResult,
    rodControlResult,
    fishRetrieveResult,
    lineState,
    stressSystem,
    fishCondition,
    floatEntity,
    rodTipPosition,
    physics,
    fightInput,
    dtSec,
    isPullMode,
    isRecoverMode,
    holdReelRecover,
    playerPressureFatigue,
  } = {}) {
    const playerIsPulling = !!isPullMode && !isRecoverMode;
    const appliedRodHoldKg = Math.max(
      0,
      Number(
        fishRetrieveResult?.effectiveRodHoldKg ??
          rodPullResult?.effectiveForceKg ??
          rodPullResult?.forceKg,
      ) || 0,
    );
    const appliedControlKg = Math.max(
      0,
      Number(rodControlResult?.forceKg) || 0,
    );
    const appliedReelHoldKg = holdReelRecover?.active === true
      ? Math.max(
          0,
          (Number(holdReelRecover?.reelMaxLoadKg) || 0) *
            (Number(holdReelRecover?.reelLoadReserveRatio) || 0),
        )
      : 0;
    const playerPressureControlExhausted =
      playerPressureFatigue?.isControlExhausted === true;
    const weakestFrame = stressSystem.getWeakestTackleLimitFrame();
    // Spec 192: one input record for the balance frame, written in place every step (no argument object per step).
    const input = this.#balanceInput;
    input.phase = fishCondition?.phase || "stamina";
    input.playerIsPulling = playerIsPulling;
    input.fishTensionKg = fishRetrieveResult?.fishTensionKg ?? forceData?.fishTensionKg;
    input.appliedRodHoldKg = appliedRodHoldKg;
    input.appliedReelHoldKg = appliedReelHoldKg;
    input.appliedControlKg = appliedControlKg;
    input.playerPressureControlExhausted = playerPressureControlExhausted;
    input.playerFatigueProgress = playerPressureFatigue?.fatigueProgress ?? 0;
    input.weakestTackleLimitKg = weakestFrame.weakestTackleLimitKg;
    input.weakestTackleLimitComponent = weakestFrame.component;
    input.weakestTackleLimitCandidates = weakestFrame.candidates;
    input.currentStamina = fishCondition?.currentStamina;
    input.maxStamina = fishCondition?.maxStamina ?? fishCondition?.maxPoints;
    input.lineAngleDeg = this.#resolveLineAngleDeg(floatEntity, rodTipPosition, rodControlResult);
    input.fishLateralContext = this.#resolveStaminaLateralContext(rodControlResult);
    input.controlDirectionX = rodControlResult?.inputDirectionX ?? 0;
    input.rawStaminaInputActive = this.#resolveRawStaminaInputActive(fightInput);
    input.fishStaminaResistanceKg = this.#resolveFishStaminaResistanceKg(forceData, fishRetrieveResult);
    input.isLineFullyExtended = !!lineState?.isFullyExtended;
    input.fishWonRadialForceKg = fishRetrieveResult?.fishWonRadialForceKg ?? forceData?.fishWonRadialForceKg;
    input.dragBlockedForceKg = fishRetrieveResult?.dragBlockedForceKg ?? forceData?.dragBlockedForceKg;
    input.lineTaut = fishRetrieveResult?.lineTaut ?? forceData?.lineTaut ?? isLineTaut(lineState);
    input.lineTautRatio = this.#resolveLineTautRatio(fishRetrieveResult, forceData, lineState);
    input.fishBehaviorName = this.#resolveFishBehaviorName(forceData);
    input.shouldSlipDrag = fishRetrieveResult?.shouldSlipDrag ?? forceData?.shouldSlipDrag;
    input.hardLineLimit = !!lineState?.isFullyExtended || !!fishRetrieveResult?.tensionBlocked;
    input.currentExhaustion = fishCondition?.currentExhaustion;
    input.maxEndurance = fishCondition?.maxEndurance ?? fishCondition?.maxPoints;
    input.dtSec = dtSec;
    input.config = this.#config?.stamina?.mechanics || physics?.stamina?.mechanics || EMPTY_CONFIG;
    // The balance frame's own record, valid until the next step (spec 192); it carries the weakest part too.
    const frame = this.#staminaBalanceFrame.create(input);
    this.#warnStaminaBudgetOverflow(frame);
    return frame;
  }

  #resolveLineTautRatio(fishRetrieveResult, forceData, lineState) {
    const explicit = Number(
      fishRetrieveResult?.lineTautRatio ?? forceData?.lineTautRatio,
    );
    if (Number.isFinite(explicit)) {
      return Math.max(0, Math.min(1, explicit));
    }
    const lineTaut =
      fishRetrieveResult?.lineTaut ??
      forceData?.lineTaut ??
      isLineTaut(lineState);
    return lineTaut ? 1 : 0;
  }

  #resolveFishBehaviorName(forceData) {
    const value =
      forceData?.behavior?.name ??
      forceData?.diagnostics?.fishState ??
      forceData?.fishState ??
      forceData?.fishBehaviorName ??
      "unknown";
    const normalized = String(value || "unknown").trim().toLowerCase();
    return normalized || "unknown";
  }

  #resolveLineAngleDeg(floatEntity, rodTipPosition, rodControlResult) {
    const fishPosition = floatEntity.getPosition();
    if (hasFinitePoint(fishPosition) && hasFinitePoint(rodTipPosition)) {
      const absOffsetX = Math.abs(fishPosition.x - rodTipPosition.x);
      const dy = Math.abs(rodTipPosition.y - fishPosition.y);
      return Math.atan2(absOffsetX, Math.max(1, dy)) * 180 / Math.PI;
    }
    const existing = Number(rodControlResult?.lineAngleDeg);
    return Number.isFinite(existing) && existing >= 0 ? existing : 0;
  }

  // Spec 192: the builder's own lateral context record, written in place.
  #resolveStaminaLateralContext(rodControlResult) {
    const fishOffsetX = Number(rodControlResult?.fishOffsetX) || 0;
    const angleRatio = Math.max(
      0,
      Math.min(1, Number(rodControlResult?.angleRatio) || 0),
    );
    const absOffset = Math.abs(fishOffsetX);
    const context = this.#lateralContext;
    context.fishLateralOffsetPx = fishOffsetX;
    context.maxAllowedLateralOffsetPx = angleRatio > 0.000001 ? absOffset / angleRatio : 0;
    context.angleRatio = angleRatio;
    return context;
  }

  #resolveRawStaminaInputActive(fightInput) {
    const actions = fightInput?.fightActions;
    if (actions?.hold?.active === true) return true;
    if (actions?.lateralControl?.active === true) return true;
    return (
      fightInput?.isPulling === true ||
      fightInput?.pullHeld === true ||
      fightInput?.rodControlActive === true
    );
  }

  // The first positive of these sources, in this order (spec 192: no candidate array per step).
  #resolveFishStaminaResistanceKg(forceData, fishRetrieveResult) {
    return firstPositive(forceData?.fishCurrentStateMaxForceKg) ??
      firstPositive(forceData?.diagnostics?.fishCurrentStateMaxForceKg) ??
      firstPositive(forceData?.fishStateMaxForceWithoutPowerDebuffKg) ??
      firstPositive(fishRetrieveResult?.fishOppositionKg) ??
      firstPositive(forceData?.fishOppositionKg) ??
      firstPositive(forceData?.totalFishForceKg) ??
      firstPositive(forceData?.fishWeightKg) ??
      0;
  }

  #warnStaminaBudgetOverflow(frame) {
    if (!frame?.budgetOverflowWarning) {
      this.#staminaBudgetOverflowWarningActive = false;
      return;
    }
    if (this.#staminaBudgetOverflowWarningActive) return;
    this.#staminaBudgetOverflowWarningActive = true;
    this.#logger?.warn(
      "[STAMINA] Stamina received applied player pressure above available tackle budget. This means physics budget and stamina frame are out of sync.",
      frame,
    );
  }

  reset() {
    this.#staminaBudgetOverflowWarningActive = false;
  }
}
