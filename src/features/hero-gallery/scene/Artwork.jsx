import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { CONFIG } from "../config.mjs";
import { useGallery } from "../store";
import { getGlowTexture, getPoolTexture, makeLabelTexture } from "./textures";

function useArtworkTexture({ url, walk, distance, focused }) {
  const [near, setNear] = useState(false);
  const [texture, setTexture] = useState(null);
  const active = useRef(false);

  useFrame(() => {
    const next = focused || (
      walk.dist >= distance - CONFIG.textureBefore &&
      walk.dist <= distance + CONFIG.textureAfter
    );
    if (next !== active.current) {
      active.current = next;
      setNear(next);
    }
  });

  useEffect(() => {
    if (!near || !url) {
      setTexture(null);
      return undefined;
    }

    let cancelled = false;
    let loadedTexture;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(
      url,
      nextTexture => {
        if (cancelled) {
          nextTexture.dispose();
          return;
        }
        const source = nextTexture.image;
        const maxDimension = focused ? 1600 : 768;
        if (source.width > maxDimension || source.height > maxDimension) {
          const scale = Math.min(maxDimension / source.width, maxDimension / source.height);
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(source.width * scale);
          canvas.height = Math.round(source.height * scale);
          const context = canvas.getContext("2d");
          if (!context) {
            nextTexture.dispose();
            console.error("Could not prepare a gallery image texture.");
            return;
          }
          context.drawImage(source, 0, 0, canvas.width, canvas.height);
          nextTexture.dispose();
          loadedTexture = new THREE.CanvasTexture(canvas);
        } else {
          loadedTexture = nextTexture;
        }
        loadedTexture.colorSpace = THREE.SRGBColorSpace;
        loadedTexture.anisotropy = 4;
        setTexture(loadedTexture);
      },
      undefined,
      error => {
        if (!cancelled) console.error("Could not load gallery artwork.", error);
      },
    );

    return () => {
      cancelled = true;
      loadedTexture?.dispose();
    };
  }, [focused, near, url]);

  return texture;
}

export function Artwork({ artwork, index, walk, onOpenDetail }) {
  const groupRef = useRef(null);
  const imageMaterialRef = useRef(null);
  const { gl } = useThree();
  const focusId = useGallery(state => state.focusId);
  const hoverId = useGallery(state => state.hoverId);
  const setHoverId = useGallery(state => state.setHoverId);
  const focused = focusId === artwork.item.id;
  const hovered = hoverId === artwork.item.id;
  const texture = useArtworkTexture({
    url: focused ? artwork.item.images.mid : artwork.item.images.thumb,
    walk,
    distance: artwork.distance,
    focused,
  });
  const labelTexture = useMemo(
    () => makeLabelTexture(artwork.item.artist, artwork.item.title),
    [artwork.item.artist, artwork.item.title],
  );
  const glowTexture = getGlowTexture();
  const poolTexture = getPoolTexture();
  const imageSize = useMemo(() => {
    const source = texture?.image;
    if (!source?.width || !source?.height) {
      return { width: artwork.width, height: artwork.height };
    }
    const aspect = source.width / source.height;
    const height = Math.min(CONFIG.artHeight, CONFIG.artMaxWidth / aspect);
    return { width: height * aspect, height };
  }, [artwork.height, artwork.width, texture]);

  useEffect(() => {
    if (imageMaterialRef.current) imageMaterialRef.current.needsUpdate = true;
  }, [texture]);

  useEffect(() => () => labelTexture.dispose(), [labelTexture]);

  useFrame(() => {
    if (!groupRef.current) return;
    const withinTextureRange = (
      walk.dist >= artwork.distance - CONFIG.textureBefore &&
      walk.dist <= artwork.distance + CONFIG.textureAfter
    );
    groupRef.current.visible = focused || withinTextureRange;
  });

  function focusArtwork(event) {
    event.stopPropagation();
    if (walk.dragged) return;
    if (focused) {
      onOpenDetail(artwork);
      return;
    }
    useGallery.getState().focus(artwork.item.id, index);
    setHoverId(null);
  }

  return (
    <group
      ref={groupRef}
      position={artwork.position}
      rotation-y={artwork.rotationY}
      userData={{ id: artwork.item.id }}
      visible={focused || (
        walk.dist >= artwork.distance - CONFIG.textureBefore &&
        walk.dist <= artwork.distance + CONFIG.textureAfter
      )}
    >
      <mesh position={[0, 0, -0.035]}>
        <planeGeometry args={[imageSize.width * 1.04, imageSize.height * 1.04]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.18} />
      </mesh>
      <mesh
        onPointerOver={event => {
          event.stopPropagation();
          if (!event.nativeEvent.pointerType || event.nativeEvent.pointerType === "mouse") {
            setHoverId(artwork.item.id);
            gl.domElement.style.cursor = "pointer";
          }
        }}
        onPointerOut={event => {
          event.stopPropagation();
          if (useGallery.getState().hoverId === artwork.item.id) setHoverId(null);
          gl.domElement.style.cursor = "grab";
        }}
        onClick={focusArtwork}
      >
        <planeGeometry args={[imageSize.width, imageSize.height]} />
        <meshBasicMaterial
          ref={imageMaterialRef}
          color={texture ? (hovered ? "#ffffff" : "#f0f0f0") : "#b8b4aa"}
          map={texture || undefined}
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, -imageSize.height / 2 - 0.42, 0.025]}>
        <planeGeometry args={[Math.max(imageSize.width, 1.5), 0.52]} />
        <meshBasicMaterial map={labelTexture} toneMapped={false} transparent />
      </mesh>
      <mesh position={[0, 0.12, -0.015]}>
        <planeGeometry args={[imageSize.width * 1.9, imageSize.height * 1.5]} />
        <meshBasicMaterial
          map={glowTexture}
          transparent
          opacity={hovered ? 1 : 0.85}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh
        position={[
          0,
          -CONFIG.artCenterY + 0.03,
          0,
        ]}
        rotation-x={-Math.PI / 2}
      >
        <planeGeometry args={[imageSize.width * 1.9, 2.8]} />
        <meshBasicMaterial
          map={poolTexture}
          transparent
          opacity={0.35}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}
