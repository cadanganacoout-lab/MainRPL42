import React, { useMemo } from "react";
import * as THREE from "three";
import { CONFIG } from "../config.mjs";
import { leftAt } from "../layout.mjs";

function buildRibbon(curve, startOffset, endOffset, startY, endY, segments = 200) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let index = 0; index <= segments; index += 1) {
    const progress = index / segments;
    const center = curve.getPointAt(progress);
    const left = leftAt(curve, progress);
    const start = center.clone().addScaledVector(left, startOffset);
    const end = center.clone().addScaledVector(left, endOffset);
    start.y = startY;
    end.y = endY;
    positions.push(start.x, start.y, start.z, end.x, end.y, end.z);
    uvs.push(progress * curve.getLength(), 0, progress * curve.getLength(), 1);
    if (index < segments) {
      const vertex = index * 2;
      indices.push(vertex, vertex + 1, vertex + 2, vertex + 1, vertex + 3, vertex + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function Corridor({ curve }) {
  const geometry = useMemo(() => ({
    left: buildRibbon(curve, CONFIG.halfWidth, CONFIG.halfWidth, 0, CONFIG.wallHeight),
    right: buildRibbon(curve, -CONFIG.halfWidth, -CONFIG.halfWidth, 0, CONFIG.wallHeight),
    floor: buildRibbon(curve, CONFIG.halfWidth, -CONFIG.halfWidth, 0, 0),
    panelLeft: buildRibbon(
      curve,
      CONFIG.halfWidth - 0.025,
      CONFIG.halfWidth - 0.025,
      0.12,
      CONFIG.wainscotTop,
    ),
    panelRight: buildRibbon(
      curve,
      -CONFIG.halfWidth + 0.025,
      -CONFIG.halfWidth + 0.025,
      0.12,
      CONFIG.wainscotTop,
    ),
    railLeft: buildRibbon(
      curve,
      CONFIG.halfWidth - 0.08,
      CONFIG.halfWidth - 0.015,
      CONFIG.wainscotTop,
      CONFIG.wainscotTop,
    ),
    railRight: buildRibbon(
      curve,
      -CONFIG.halfWidth + 0.08,
      -CONFIG.halfWidth + 0.015,
      CONFIG.wainscotTop,
      CONFIG.wainscotTop,
    ),
    baseboardLeft: buildRibbon(
      curve,
      CONFIG.halfWidth - 0.065,
      CONFIG.halfWidth - 0.015,
      0.16,
      0.16,
    ),
    baseboardRight: buildRibbon(
      curve,
      -CONFIG.halfWidth + 0.065,
      -CONFIG.halfWidth + 0.015,
      0.16,
      0.16,
    ),
    carpet: buildRibbon(curve, 1.2, -1.2, 0.025, 0.025),
    carpetEdgeLeft: buildRibbon(curve, 1.08, 1.13, 0.035, 0.035),
    carpetEdgeRight: buildRibbon(curve, -1.08, -1.13, 0.035, 0.035),
    ceiling: buildRibbon(
      curve,
      CONFIG.halfWidth,
      -CONFIG.halfWidth,
      CONFIG.wallHeight,
      CONFIG.wallHeight,
    ),
  }), [curve]);

  return (
    <group>
      <mesh geometry={geometry.left} receiveShadow>
        <meshStandardMaterial color="#e7e5df" roughness={0.95} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geometry.right} receiveShadow>
        <meshStandardMaterial color="#e7e5df" roughness={0.95} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geometry.floor} receiveShadow>
        <meshStandardMaterial color="#26262b" roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geometry.panelLeft}>
        <meshStandardMaterial color="#594332" roughness={0.86} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geometry.panelRight}>
        <meshStandardMaterial color="#594332" roughness={0.86} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geometry.railLeft}>
        <meshStandardMaterial color="#aa8752" roughness={0.58} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geometry.railRight}>
        <meshStandardMaterial color="#aa8752" roughness={0.58} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geometry.baseboardLeft}>
        <meshStandardMaterial color="#aa8752" roughness={0.58} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geometry.baseboardRight}>
        <meshStandardMaterial color="#aa8752" roughness={0.58} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geometry.carpet} receiveShadow>
        <meshStandardMaterial color="#7c1d2b" roughness={0.96} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geometry.carpetEdgeLeft}>
        <meshBasicMaterial color="#c5a366" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geometry.carpetEdgeRight}>
        <meshBasicMaterial color="#c5a366" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geometry.ceiling}>
        <meshBasicMaterial color="#0b1224" side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
