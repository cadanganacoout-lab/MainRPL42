import React, { useEffect } from "react";
import { useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import * as THREE from "three";
import { CONFIG } from "../config.mjs";
import { Corridor } from "./Corridor";
import { Artwork } from "./Artwork";
import { CameraRig } from "./CameraRig";
import { useGallery } from "../store";

function AdaptiveDpr() {
  const { setDpr } = useThree();
  return (
    <PerformanceMonitor
      flipflops={3}
      onDecline={() => setDpr(1)}
      onIncline={() => setDpr(Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr))}
    />
  );
}

function Scene({ curve, artworks, walk, pointer, onOpenDetail }) {
  const detailId = useGallery(state => state.detailId);
  const loopLength = curve.getLength();

  return (
    <>
      <color attach="background" args={["#0b1224"]} />
      <fog attach="fog" args={["#0b1224", 8, 38]} />
      <ambientLight intensity={0.9} />
      <directionalLight position={[0, 5, 2]} intensity={0.8} />
      <Corridor curve={curve} />
      {artworks.map((artwork, index) => (
        <Artwork
          artwork={artwork}
          index={index}
          key={artwork.item.id}
          walk={walk}
          loopLength={loopLength}
          onOpenDetail={onOpenDetail}
        />
      ))}
      <CameraRig curve={curve} artworks={artworks} walk={walk} pointer={pointer} />
      <AdaptiveDpr key={detailId || "walking"} />
    </>
  );
}

function ContextMonitor({ onContextLost }) {
  const { gl } = useThree();

  useEffect(() => {
    const handleContextLost = event => {
      event.preventDefault();
      onContextLost();
    };
    gl.domElement.addEventListener("webglcontextlost", handleContextLost, { once: true });
    return () => gl.domElement.removeEventListener("webglcontextlost", handleContextLost);
  }, [gl, onContextLost]);

  return null;
}

export function GalleryCanvas({
  curve,
  artworks,
  walk,
  pointer,
  active,
  onOpenDetail,
  onContextLost,
  fallback,
  onReady,
  onPointerMissed,
}) {
  const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr);
  const [autoPaused, setAutoPaused] = useState(false);
  const infiniteScroll = useGallery(state => state.infiniteScroll);

  useEffect(() => {
    walk.lastInteractionAt = Date.now();
    if (infiniteScroll && walk.autoPaused) {
      walk.autoPaused = false;
      setAutoPaused(false);
    }
  }, [infiniteScroll, walk]);

  function toggleAutoMotion() {
    const nextPaused = !autoPaused;
    walk.autoPaused = nextPaused;
    walk.lastInteractionAt = Date.now();
    setAutoPaused(nextPaused);
  }

  return (
    <div className="hero-gallery-scene-wrap">
      <Canvas
        aria-hidden="true"
        className="hero-gallery-scene"
        camera={{ position: [0, CONFIG.eyeHeight, 0], fov: CONFIG.cameraFov, near: 0.1, far: 100 }}
        dpr={[1, Math.min(dpr, window.innerWidth < 640 ? CONFIG.mobileMaxDpr : CONFIG.maxDpr)]}
        frameloop={active ? "always" : "never"}
        gl={{
          antialias: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
        }}
        fallback={fallback}
        onCreated={() => onReady?.()}
        onPointerMissed={onPointerMissed}
      >
        <ContextMonitor onContextLost={onContextLost} />
        <Scene
          curve={curve}
          artworks={artworks}
          walk={walk}
          pointer={pointer}
          onOpenDetail={onOpenDetail}
        />
      </Canvas>
      <button
        className="hero-gallery-motion-toggle"
        type="button"
        data-hero-control
        aria-label={autoPaused ? "Lanjutkan gerakan otomatis kamera" : "Jeda gerakan otomatis kamera"}
        onClick={toggleAutoMotion}
      >
        {autoPaused ? "Lanjutkan perjalanan" : "Jeda perjalanan"}
      </button>
    </div>
  );
}
