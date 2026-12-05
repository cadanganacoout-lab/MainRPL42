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
      <mesh geometry={geometry.ceiling}>
        <meshBasicMaterial color="#0b1224" side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
