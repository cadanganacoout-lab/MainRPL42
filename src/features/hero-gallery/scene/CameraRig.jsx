import React, { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { CONFIG } from "../config.mjs";
import {
  advanceCorridorLoop,
  focusPose,
  shouldAutoMoveCamera,
  walkPose,
} from "../layout.mjs";
import { pickNearest } from "../nearest-photo.mjs";
import { useGallery } from "../store";

export function CameraRig({ curve, artworks, walk, pointer }) {
  const { camera, size } = useThree();
  const current = useRef({ distance: 0, position: new THREE.Vector3(), target: new THREE.Vector3() });
  const blend = useRef(0);
  const lastFov = useRef(0);
  const prefersReducedMotion = useRef(false);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => {
      prefersReducedMotion.current = preference.matches;
    };
    updatePreference();
    preference.addEventListener("change", updatePreference);
    return () => preference.removeEventListener("change", updatePreference);
  }, []);

  useFrame((_, delta) => {
    const state = useGallery.getState();
    const focusedArtwork = artworks.find(artwork => artwork.item.id === state.focusId);
    const loopLength = curve.getLength();
    const idleFor = Date.now() - (walk.lastInteractionAt || Date.now());
    const shouldAutoMove = shouldAutoMoveCamera({
      focused: Boolean(focusedArtwork),
      paused: Boolean(walk.autoPaused),
      infiniteScroll: state.infiniteScroll,
      idleFor,
      loopLength,
    });

    if (shouldAutoMove) {
      const speed = prefersReducedMotion.current
        ? 0.18
        : 1;
      walk.target = advanceCorridorLoop(walk.target, delta, speed, loopLength);
    }

    const fov = size.width < 640 ? 62 : size.width < 1024 ? 55 : CONFIG.cameraFov;
    if (lastFov.current !== fov && camera instanceof THREE.PerspectiveCamera) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
      lastFov.current = fov;
    }

    if (shouldAutoMove) {
      const difference = THREE.MathUtils.euclideanModulo(
        walk.target - current.current.distance + loopLength / 2,
        loopLength,
      ) - loopLength / 2;
      current.current.distance = THREE.MathUtils.euclideanModulo(
        current.current.distance + difference * (1 - Math.exp(-4 * delta)),
        loopLength,
      );
    } else {
      current.current.distance = THREE.MathUtils.damp(
        current.current.distance,
        walk.target,
        4,
        delta,
      );
    }
    walk.dist = current.current.distance;

    const nearestIndex = pickNearest(
      artworks,
      current.current.distance,
      state.nearestIndex,
    );
    if (nearestIndex !== state.nearestIndex) state.setNearestIndex(nearestIndex);

    const walkingPose = walkPose(curve, current.current.distance);
    blend.current = THREE.MathUtils.damp(blend.current, focusedArtwork ? 1 : 0, 2, delta);
    const focusedPose = focusedArtwork
      ? focusPose(
        focusedArtwork,
        size.width / size.height,
        Boolean(state.detailId) && size.width >= 768,
        fov,
      )
      : walkingPose;

    current.current.position.copy(walkingPose.position).lerp(focusedPose.position, blend.current);
    current.current.target.copy(walkingPose.target).lerp(focusedPose.target, blend.current);

    const parallax = 1 - blend.current;
    const pointerOffsetX = pointer.x * 0.25 * parallax;
    camera.position.set(
      current.current.position.x + pointerOffsetX,
      current.current.position.y + pointer.y * 0.12 * parallax,
      current.current.position.z,
    );
    camera.lookAt(
      current.current.target.x + pointerOffsetX * 2,
      current.current.target.y,
      current.current.target.z,
    );
  });

  return null;
}
