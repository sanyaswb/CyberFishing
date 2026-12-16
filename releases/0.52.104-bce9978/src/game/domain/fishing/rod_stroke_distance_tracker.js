const REASON_BY_PREFIX = {
  pre_player: {
    invalid: "pre_player_invalid_distance",
    gained: "pre_player_distance_gained",
    lost: "pre_player_distance_lost",
    stable: "pre_player_stable_distance",
  },
  player_frame: {
    invalid: "player_frame_invalid_distance",
    gained: "player_frame_distance_gained",
    lost: "player_frame_distance_lost",
    stable: "player_frame_stable_distance",
  },
  line_distance: {
    invalid: "line_distance_invalid_distance",
    gained: "line_distance_distance_gained",
    lost: "line_distance_distance_lost",
    stable: "line_distance_stable_distance",
  },
};

export class RodStrokeDistanceTracker {
  #result = {
    previousDistanceMeters: 0,
    currentDistanceMeters: 0,
    deltaMeters: 0,
    gainedMeters: 0,
    lostMeters: 0,
    reason: "line_distance_stable_distance",
  };

  calculate({
    previousDistanceMeters,
    currentDistanceMeters,
    epsilonMeters = 0.000001,
    reasonPrefix = "line_distance",
  } = {}, out = null) {
    const previous = this.#positive(previousDistanceMeters);
    const current = this.#positive(currentDistanceMeters);
    const epsilon = Math.max(0, Number(epsilonMeters) || 0.000001);
    const target = out || this.#result;
    const table = REASON_BY_PREFIX[reasonPrefix];

    if (!Number.isFinite(previous) || !Number.isFinite(current)) {
      target.previousDistanceMeters = 0;
      target.currentDistanceMeters = 0;
      target.deltaMeters = 0;
      target.gainedMeters = 0;
      target.lostMeters = 0;
      target.reason = table ? table.invalid : `${reasonPrefix}_invalid_distance`;
      return target;
    }

    const delta = previous - current;
    target.previousDistanceMeters = previous;
    target.currentDistanceMeters = current;
    if (delta > epsilon) {
      target.deltaMeters = delta;
      target.gainedMeters = delta;
      target.lostMeters = 0;
      target.reason = table ? table.gained : `${reasonPrefix}_distance_gained`;
      return target;
    }

    if (delta < -epsilon) {
      target.deltaMeters = delta;
      target.gainedMeters = 0;
      target.lostMeters = Math.abs(delta);
      target.reason = table ? table.lost : `${reasonPrefix}_distance_lost`;
      return target;
    }

    target.deltaMeters = 0;
    target.gainedMeters = 0;
    target.lostMeters = 0;
    target.reason = table ? table.stable : `${reasonPrefix}_stable_distance`;
    return target;
  }

  #positive(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return NaN;
    return Math.max(0, number);
  }
}
