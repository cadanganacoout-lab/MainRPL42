import * as THREE from "three";
import { CONFIG as C } from "./config.mjs";

const UP = new THREE.Vector3(0, 1, 0);
const FRAME_BORDER = Object.freeze({
  mat: C.artHeight * 0.035,
  wood: C.artHeight * 0.025,
  shadow: C.artHeight * 0.02,
});

export function makeCurve(itemCount) {
  const length = Math.max(
    Math.PI * 2 * (C.halfWidth + 1.5),
    2 * C.endPadding + Math.max(itemCount, 1) * C.step,
  );
  const radius = length / (Math.PI * 2);
  const count = Math.max(32, Math.ceil(length / C.segmentLength) * 4);
  const points = [];

  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    points.push(new THREE.Vector3(
      radius * Math.sin(angle),
      0,
      radius * (Math.cos(angle) - 1),
    ));
  }

  return new THREE.CatmullRomCurve3(points, true, "centripetal");
}

export function leftAt(curve, progress) {
  const tangent = curve.getTangentAt(progress).setY(0).normalize();
  return new THREE.Vector3().crossVectors(UP, tangent).normalize();
}

export function layoutArtworks(items, curve) {
  const curveRadius = curve.getLength() / (Math.PI * 2);

  return items.map((item, index) => {
    const side = item.side ?? (index % 2 === 0 ? "right" : "left");
    const distance = ((index + 0.5) / Math.max(items.length, 1)) * curve.getLength();
    const progress = Math.min(distance / curve.getLength(), 1);
    const center = curve.getPointAt(progress);
    const left = leftAt(curve, progress);
    const sign = side === "left" ? 1 : -1;
    const normal = left.clone().multiplyScalar(-sign);
    const width = Number.isFinite(item.width) && item.width > 0 ? item.width : 4;
    const height = Number.isFinite(item.height) && item.height > 0 ? item.height : 3;
    const aspect = width / height;
    const artHeight = Math.min(C.artHeight, C.artMaxWidth / aspect);
    const artWidth = artHeight * aspect;
    const frameSizes = getArtworkFrameSizes(artWidth, artHeight);
    const outerWallRadius = curveRadius + C.halfWidth;
    const frameHalfWidth = frameSizes.shadowWidth / 2;
    const wallSagitta = outerWallRadius - Math.sqrt(
      outerWallRadius ** 2 - frameHalfWidth ** 2,
    );
    const frameDepth = side === "right"
      ? wallSagitta + 0.02
      : 0;
    const position = center.clone()
      .addScaledVector(left, sign * C.halfWidth)
      .addScaledVector(normal, C.artWallOffset);
    position.y = C.artCenterY;

    return {
      item,
      side,
      position,
      frameDepth,
      rotationY: Math.atan2(normal.x, normal.z),
      normal,
      width: artWidth,
      height: artHeight,
      progress,
      distance,
    };
  });
}

export function getArtworkFrameSizes(width, height) {
  const matWidth = width + FRAME_BORDER.mat * 2;
  const matHeight = height + FRAME_BORDER.mat * 2;
  const woodWidth = matWidth + FRAME_BORDER.wood * 2;
  const woodHeight = matHeight + FRAME_BORDER.wood * 2;

  return {
    matWidth,
    matHeight,
    woodWidth,
    woodHeight,
    shadowWidth: woodWidth + FRAME_BORDER.shadow * 2,
    shadowHeight: woodHeight + FRAME_BORDER.shadow * 2,
  };
}

export function maxWalkDistance(itemCount) {
  return Math.max(
    Math.PI * 2 * (C.halfWidth + 1.5),
    2 * C.endPadding + Math.max(itemCount, 1) * C.step,
  );
}

export function shouldAutoMoveCamera({
  focused,
  paused,
  infiniteScroll,
  idleFor,
  loopLength,
}) {
  return !focused &&
    !paused &&
    loopLength > 0 &&
    (infiniteScroll || idleFor >= 6000);
}

export function wrapCorridorDistance(distance, loopLength) {
  if (!Number.isFinite(loopLength) || loopLength <= 0) return 0;
  return THREE.MathUtils.euclideanModulo(distance, loopLength);
}

export function isWithinArtworkRange(
  cameraDistance,
  artworkDistance,
  loopLength,
) {
  const forwardDistance = THREE.MathUtils.euclideanModulo(
    artworkDistance - cameraDistance,
    loopLength,
  );
  const backwardDistance = THREE.MathUtils.euclideanModulo(
    cameraDistance - artworkDistance,
    loopLength,
  );
  return forwardDistance <= C.textureBefore || backwardDistance <= C.textureAfter;
}

export function walkPose(curve, distance) {
  const length = curve.getLength();
  const progress = curve.closed
    ? THREE.MathUtils.euclideanModulo(distance, length) / length
    : THREE.MathUtils.clamp(distance / length, 0, 1);
  const aheadDistance = curve.closed
    ? THREE.MathUtils.euclideanModulo(distance + C.lookAhead, length)
    : THREE.MathUtils.clamp(distance + C.lookAhead, 0, length);
  const ahead = aheadDistance / length;
  const position = curve.getPointAt(progress);
  position.y = C.eyeHeight;
  const target = curve.getPointAt(ahead);
  target.y = C.eyeHeight - 0.52;
  return { position, target };
}

export function focusPose(
  artwork,
  viewportAspect,
  detailOpen = false,
  cameraFov = C.cameraFov,
) {
  const fov = THREE.MathUtils.degToRad(cameraFov);
  const verticalDistance = artwork.height / 2 / Math.tan(fov / 2) / C.focusFill;
  const horizontalDistance = artwork.width / 2 /
    (Math.tan(fov / 2) * viewportAspect) / C.focusFill;
  const maxCorridorDistance = C.halfWidth * 2 - 1;
  const position = artwork.position.clone().addScaledVector(
    artwork.normal,
    Math.min(Math.max(verticalDistance, horizontalDistance), maxCorridorDistance),
  );
  const target = artwork.position.clone();

  if (detailOpen) {
    const forward = artwork.normal.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
    const offset = artwork.width * 0.42;
    position.addScaledVector(right, -offset);
    target.addScaledVector(right, -offset);
  }

  return { position, target };
}

export function advanceCorridorLoop(distance, delta, speed, loopLength) {
  if (!Number.isFinite(loopLength) || loopLength <= 0) return 0;
  const nextDistance = distance + Math.max(delta, 0) * Math.max(speed, 0);
  return wrapCorridorDistance(nextDistance, loopLength);
}
