export function pickNearest(artworks, distance, currentIndex = 0, hysteresis = 0.8) {
  if (artworks.length === 0) return 0;
  const safeIndex = Math.min(Math.max(currentIndex, 0), artworks.length - 1);
  let bestIndex = safeIndex;
  let bestGap = Math.abs(artworks[safeIndex].distance - distance) - hysteresis;

  artworks.forEach((artwork, index) => {
    const gap = Math.abs(artwork.distance - distance);
    if (gap < bestGap) {
      bestIndex = index;
      bestGap = gap;
    }
  });

  return bestIndex;
}
