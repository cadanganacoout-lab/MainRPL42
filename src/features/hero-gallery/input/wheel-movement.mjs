export function getWheelMovement(distance, delta, maxDistance, speed) {
  const requestedDistance = distance + delta * speed;
  const nextDistance = Math.min(Math.max(requestedDistance, 0), maxDistance);
  const crossedBoundary = (delta > 0 && requestedDistance > maxDistance) ||
    (delta < 0 && requestedDistance < 0);

  return {
    distance: nextDistance,
    remainingDelta: crossedBoundary
      ? delta - (nextDistance - distance) / speed
      : 0,
  };
}
