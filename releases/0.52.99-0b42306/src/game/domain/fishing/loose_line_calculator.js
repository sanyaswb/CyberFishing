// TK-410: the slack of a fight line — free line (released past the fish) beyond the rod stroke's won metres, which
// the bent rod keeps taut. Only a reel's line goes slack, and only while the player does not hold the rod: holding,
// the player takes the slack up with the rod; a pole's fixed line is kept taut by the rod. Below minSlackMeters the
// line counts as taut (the line constraint's tolerance and frame-to-frame desync).
export class LooseLineCalculator {
  calculateActualSlackMeters({
    hasReel,
    playerHolding,
    releasedMeters,
    fishDistanceMeters,
    strokeCreditMeters,
    minSlackMeters,
  }) {
    if (!hasReel || playerHolding) return 0;
    const slack =
      (Number(releasedMeters) || 0) -
      (Number(fishDistanceMeters) || 0) -
      Math.max(0, Number(strokeCreditMeters) || 0);
    return slack > Math.max(0, Number(minSlackMeters) || 0) ? slack : 0;
  }
}
