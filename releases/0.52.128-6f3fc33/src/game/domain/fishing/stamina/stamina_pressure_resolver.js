import { StaminaLateralPositionResolver } from "./stamina_lateral_position_resolver.js";
import { clampUnitFinite, nonNegativeOr } from "../../../../engine/math/number_normalization.js";

export class StaminaPressureResolver {
  #lateralPositionResolver;
  #emptyObject = Object.freeze({});
  #lateralIn = { fishLateralOffsetPx: 0, maxAllowedLateralOffsetPx: 0, angleRatio: 0, config: null };
  #result = {
    playerStaminaPressureKg: 0,
    rodHoldStaminaPressureKg: 0,
    reelHoldStaminaPressureKg: 0,
    controlStaminaPressureKg: 0,
    holdDrainMultiplier: 1,
    controlDrainMultiplier: 1,
    controlCenteringFactor: 1,
    lateralEdgeRatio: 0,
    fishSide: "center",
    expectedControlDirectionToCenter: 0,
    controlDirectionState: "neutral",
    controlExhausted: false,
    fishLateralOffsetPx: 0,
    maxAllowedLateralOffsetPx: 0,
  };

  constructor({
    lateralPositionResolver = new StaminaLateralPositionResolver(),
  } = {}) {
    this.#lateralPositionResolver = lateralPositionResolver;
  }

  resolve({
    rodHoldKg = 0,
    reelHoldKg = 0,
    controlKg = 0,
    controlExhausted = false,
    fishLateralContext = null,
    controlDirectionX = 0,
    config = null,
  } = {}) {
    const pressureConfig = config || this.#emptyObject;
    const inputWeights = pressureConfig.inputWeights || this.#emptyObject;
    const lateralWeights = pressureConfig.lateralPositionWeights || this.#emptyObject;
    const directionConfig = pressureConfig.controlDirection || this.#emptyObject;
    const lateralCtx = fishLateralContext || this.#emptyObject;
    const latIn = this.#lateralIn;
    latIn.fishLateralOffsetPx = lateralCtx.fishLateralOffsetPx ?? lateralCtx.fishOffsetX;
    latIn.maxAllowedLateralOffsetPx = lateralCtx.maxAllowedLateralOffsetPx ?? lateralCtx.maxOffsetPx;
    latIn.angleRatio = lateralCtx.angleRatio;
    latIn.config = directionConfig;
    const lateralFrame = this.#lateralPositionResolver.resolve(latIn);

    const edgeCurve = Math.pow(
      lateralFrame.lateralEdgeRatio,
      Math.max(0.001, nonNegativeOr(lateralWeights.curvePower, 1)),
    );
    const clampedEdge = clampUnitFinite(edgeCurve);
    let holdDrainMultiplier = 1;
    let controlDrainMultiplier = 1;
    if (lateralWeights.enabled !== false) {
      const cHold = nonNegativeOr(lateralWeights.centerHoldMultiplier, 1);
      const eHold = nonNegativeOr(lateralWeights.edgeHoldMultiplier, 0.1);
      holdDrainMultiplier = cHold + (eHold - cHold) * clampedEdge;
      const cCtrl = nonNegativeOr(lateralWeights.centerControlMultiplier, 0.1);
      const eCtrl = nonNegativeOr(lateralWeights.edgeControlMultiplier, 1);
      controlDrainMultiplier = cCtrl + (eCtrl - cCtrl) * clampedEdge;
    }

    let controlCenteringFactor;
    let controlDirectionState;
    if (directionConfig.enabled === false) {
      controlCenteringFactor = 1;
      controlDirectionState = "disabled";
    } else {
      const inputDirection = Math.sign(Number(controlDirectionX) || 0);
      const expectedDirection = lateralFrame.expectedControlDirectionToCenter;
      if (expectedDirection === 0) {
        controlCenteringFactor = nonNegativeOr(directionConfig.neutralMultiplier, 0.5);
        controlDirectionState = "neutral";
      } else if (inputDirection === 0) {
        controlCenteringFactor = nonNegativeOr(directionConfig.neutralMultiplier, 0.5);
        controlDirectionState = "no_input";
      } else if (inputDirection === expectedDirection) {
        controlCenteringFactor = nonNegativeOr(directionConfig.centeringMultiplier, 1);
        controlDirectionState = "centering";
      } else {
        controlCenteringFactor = nonNegativeOr(directionConfig.wrongDirectionMultiplier, 0.15);
        controlDirectionState = "wrong";
      }
    }

    const disabledByFatigue = controlExhausted === true;
    const rodHoldPressureKg = disabledByFatigue
      ? 0
      : nonNegativeOr(rodHoldKg) * nonNegativeOr(inputWeights.rodHold, 1) * holdDrainMultiplier;
    const reelHoldPressureKg = disabledByFatigue
      ? 0
      : nonNegativeOr(reelHoldKg) * nonNegativeOr(inputWeights.reelHold, 1) * holdDrainMultiplier;
    const controlPressureKg = disabledByFatigue
      ? 0
      : nonNegativeOr(controlKg) *
        nonNegativeOr(inputWeights.control, 1) *
        controlDrainMultiplier *
        controlCenteringFactor;
    const playerStaminaPressureKg = rodHoldPressureKg + reelHoldPressureKg + controlPressureKg;

    const out = this.#result;
    out.playerStaminaPressureKg = playerStaminaPressureKg;
    out.rodHoldStaminaPressureKg = rodHoldPressureKg;
    out.reelHoldStaminaPressureKg = reelHoldPressureKg;
    out.controlStaminaPressureKg = controlPressureKg;
    out.holdDrainMultiplier = holdDrainMultiplier;
    out.controlDrainMultiplier = controlDrainMultiplier;
    out.controlCenteringFactor = controlCenteringFactor;
    out.lateralEdgeRatio = lateralFrame.lateralEdgeRatio;
    out.fishSide = lateralFrame.fishSide;
    out.expectedControlDirectionToCenter = lateralFrame.expectedControlDirectionToCenter;
    out.controlDirectionState = controlDirectionState;
    out.controlExhausted = disabledByFatigue;
    out.fishLateralOffsetPx = lateralFrame.fishLateralOffsetPx;
    out.maxAllowedLateralOffsetPx = lateralFrame.maxAllowedLateralOffsetPx;
    return out;
  }
}
