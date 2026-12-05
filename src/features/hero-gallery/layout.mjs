import * as THREE from "three";
import { CONFIG as C } from "./config.mjs";

const UP = new THREE.Vector3(0, 1, 0);

export function makeCurve(itemCount) {
  const length = 2 * C.endPadding + Math.max(itemCount - 1, 0) * C.step;
  const count = Math.ceil((length * 1.15) / C.segmentLength) + 2;
  const points = [];

  for (let index = 0; index <= count; index += 1) {
    points.push(new THREE.Vector3(
      C.bendAmplitude * Math.sin(index * C.bendFrequency),
      0,
      -index * C.segmentLength,
    ));
  }

  return new THREE.CatmullRomCurve3(points, false, "centripetal");
}

export function leftAt(curve, progress) {
  const tangent = curve.getTangentAt(progress).setY(0).normalize();
  return new THREE.Vector3().crossVectors(UP, tangent).normalize();
}

export function layoutArtworks(items, curve) {
  return items.map((item, index) => {
    const side = item.side ?? (index % 2 === 0 ? "right" : "left");
    const distance = C.endPadding + index * C.step;
    const progress = Math.min(distance / curve.getLength(), 1);
    const center = curve.getPointAt(progress);
    const left = leftAt(curve, progress);
    const sign = side === "left" ? 1 : -1;
    const normal = left.clone().multiplyScalar(-sign);
    const position = center.clone()
      .addScaledVector(left, sign * C.halfWidth)
      .addScaledVector(normal, C.artWallOffset);
    position.y = C.artCenterY;

    const width = Number.isFinite(item.width) && item.width > 0 ? item.width : 4;
    const height = Number.isFinite(item.height) && item.height > 0 ? item.height : 3;
    const aspect = width / height;
    const artHeight = Math.min(C.artHeight, C.artMaxWidth / aspect);
    const artWidth = artHeight * aspect;

    return {
      item,
      side,
      position,
      rotationY: Math.atan2(normal.x, normal.z),
      normal,
      width: artWidth,
      height: artHeight,
      progress,
      distance,
    };
  });
}

export function maxWalkDistance(itemCount) {
  return Math.max(C.endPadding, C.endPadding + Math.max(itemCount - 1, 0) * C.step);
}

export function walkPose(curve, distance) {
  const progress = THREE.MathUtils.clamp(distance / curve.getLength(), 0, 1);
  const ahead = THREE.MathUtils.clamp(
    (distance + C.lookAhead) / curve.getLength(),
    0,
    1,
  );
  const position = curve.getPointAt(progress);
  position.y = C.eyeHeight;
  const target = curve.getPointAt(ahead);
  target.y = C.eyeHeight - 0.05;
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
