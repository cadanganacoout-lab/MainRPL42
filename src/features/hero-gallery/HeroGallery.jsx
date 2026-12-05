import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import "../../../css/hero-gallery.css";
import { galleryCopy } from "../../content/copy";
import { DetailPanel } from "./detail/DetailPanel";
import { FallbackList } from "./fallback/FallbackList";
import { LookCloserPill } from "./hud/LookCloserPill";
import { PositionIndicator } from "./hud/PositionIndicator";
import { useWalkInput } from "./input/useWalkInput";
import { CONFIG } from "./config.mjs";
import { layoutArtworks, makeCurve, wrapCorridorDistance } from "./layout.mjs";
import { sortGalleryPhotosByTakenAt } from "./gallery-model.mjs";
import { useGallery } from "./store";
import { SemanticGallery } from "./a11y/SemanticGallery";

const LazyGalleryCanvas = lazy(() => import("./scene/GalleryCanvas.jsx").then(module => ({
  default: module.GalleryCanvas,
})));

function getFallbackReason() {
  if (navigator.connection?.saveData) return galleryCopy.webglFallback;
  if (!("WebGL2RenderingContext" in window)) return galleryCopy.webglFallback;

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!context) return galleryCopy.webglFallback;
  context.getExtension("WEBGL_lose_context")?.loseContext();
  return "";
}

function Poster({ item, status }) {
  if (!item) {
    return (
      <div className="hero-gallery-poster hero-gallery-poster--empty" aria-hidden="true">
        <span className="hero-gallery-poster-arch" />
      </div>
    );
  }

  return (
    <div className="hero-gallery-poster" aria-hidden="true">
      <img
        src={item.images.thumb}
        alt=""
        width={item.width}
        height={item.height}
        loading="eager"
        fetchPriority="high"
        decoding="async"
      />
      {status === "loading" && <span className="hero-gallery-poster-loading" />}
    </div>
  );
}

export function HeroGallery({ items: sourceItems, status, gallerySlug }) {
  const items = useMemo(() => sortGalleryPhotosByTakenAt(sourceItems), [sourceItems]);
  const containerRef = useRef(null);
  const walk = useRef({ target: 0, dist: 0 });
  const pointer = useRef({ x: 0, y: 0 });
  const returnUrl = useRef("/#/beranda");
  const originalDescription = useRef("");
  const [fallbackReason, setFallbackReason] = useState("");
  const [rendererReady, setRendererReady] = useState(false);
  const [inView, setInView] = useState(true);
  const [interactive, setInteractive] = useState(false);
  const [tabActive, setTabActive] = useState(true);
  const curve = useMemo(() => makeCurve(items.length), [items.length]);
  const artworks = useMemo(() => layoutArtworks(items, curve), [curve, items]);
  const maxDistance = artworks.length
    ? artworks[artworks.length - 1].distance
    : curve.getLength();
  const focusId = useGallery(state => state.focusId);
  const detailId = useGallery(state => state.detailId);
  const infiniteScroll = useGallery(state => state.infiniteScroll);
  const detailItem = items.find(item => item.id === detailId);
  const loopLength = curve.getLength();

  const closeDetail = useCallback(() => {
    useGallery.getState().closeDetail();
    const focused = useGallery.getState().focusId;
    if (!focused) useGallery.getState().clearFocus();
    window.history.replaceState(null, "", returnUrl.current || "/#/beranda");
    document.title = "Beranda — Kelas XI RPL";
    const description = document.querySelector('meta[name="description"]');
    if (description) description.content = originalDescription.current;
    containerRef.current?.focus({ preventScroll: true });
  }, []);

  const onFocusedWheel = useCallback(() => {
    if (useGallery.getState().detailId) closeDetail();
    else useGallery.getState().clearFocus();
  }, [closeDetail]);

  useWalkInput({
    containerRef,
    walk: walk.current,
    maxDistance,
    loopLength,
    infiniteScroll,
    enabled: interactive && tabActive && items.length > 0,
    artworks,
    focused: Boolean(focusId),
    onFocusedWheel,
  });

  useEffect(() => {
    setFallbackReason(getFallbackReason());
  }, []);

  useEffect(() => {
    originalDescription.current = document.querySelector('meta[name="description"]')?.content || "";
    function updateTabState() {
      setTabActive(document.visibilityState === "visible");
    }
    document.addEventListener("visibilitychange", updateTabState);
    return () => {
      document.removeEventListener("visibilitychange", updateTabState);
      const description = document.querySelector('meta[name="description"]');
      if (description && originalDescription.current) {
        description.content = originalDescription.current;
      }
    };
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;
    if (typeof IntersectionObserver !== "function") {
      setInView(true);
      setInteractive(true);
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      setInView(entry.isIntersecting);
      setInteractive(entry.isIntersecting);
    }, { threshold: [0] });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!gallerySlug) {
      if (useGallery.getState().detailId) {
        useGallery.getState().clearFocus();
        document.title = "Beranda — Kelas XI RPL";
      }
      return;
    }
    if (status === "loading") return;
    const index = items.findIndex(item => item.slug === gallerySlug);
    if (index < 0) {
      window.history.replaceState(null, "", "/#/beranda");
      window.dispatchEvent(new PopStateEvent("popstate"));
      return;
    }
    const item = items[index];
    returnUrl.current = "/#/beranda";
    walk.current.target = artworks[index].distance;
    useGallery.getState().focus(item.id, index);
    useGallery.getState().openDetail(item.id);
    document.title = `${item.title} — Galeri XI RPL`;
    const description = document.querySelector('meta[name="description"]');
    if (description) description.content = item.description.slice(0, 160);
  }, [artworks, gallerySlug, items, status]);

  useEffect(() => () => {
    useGallery.getState().clearFocus();
    useGallery.getState().setHoverId(null);
  }, []);

  const openDetail = useCallback(artwork => {
    const item = artwork.item || artwork;
    if (!useGallery.getState().detailId) {
      const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      returnUrl.current = currentUrl === "/gallery" || currentUrl.startsWith("/gallery/")
        ? "/#/beranda"
        : currentUrl || "/#/beranda";
      window.history.pushState(
        { galleryDetail: true, returnUrl: returnUrl.current },
        "",
        `/gallery/${encodeURIComponent(item.slug)}`,
      );
    } else {
      window.history.replaceState(
        { galleryDetail: true, returnUrl: returnUrl.current },
        "",
        `/gallery/${encodeURIComponent(item.slug)}`,
      );
    }
    useGallery.getState().openDetail(item.id);
    document.title = `${item.title} — Galeri XI RPL`;
    const description = document.querySelector('meta[name="description"]');
    if (description) description.content = item.description.slice(0, 160);
  }, []);

  const onCanvasContextLost = useCallback(() => {
    setFallbackReason(galleryCopy.webglFallback);
  }, []);

  function onPointerMove(event) {
    const bounds = containerRef.current?.getBoundingClientRect();
    if (!bounds) return;
    pointer.current.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    pointer.current.y = -(((event.clientY - bounds.top) / bounds.height) * 2 - 1);
  }

  const stepArtwork = useCallback(direction => {
    if (items.length === 0) return;
    const activeIndex = useGallery.getState().activeIndex;
    const index = (activeIndex + direction + items.length) % items.length;
    const item = items[index];
    const artwork = artworks[index];
    walk.current.target = artwork.distance;
    useGallery.getState().focus(item.id, index);
    if (useGallery.getState().detailId) openDetail(item);
  }, [artworks, items, openDetail]);

  function onKeyDown(event) {
    if (event.target.closest("button, a, input, [data-hero-control]")) return;
    const state = useGallery.getState();
    if (event.key === "Escape") {
      if (state.detailId) closeDetail();
      else if (state.focusId) state.clearFocus();
      else return;
      event.preventDefault();
    } else if (event.key === "ArrowDown" && !state.focusId) {
      walk.current.lastInteractionAt = Date.now();
      if (infiniteScroll) {
        walk.current.target = wrapCorridorDistance(
          walk.current.target + CONFIG.step,
          loopLength,
        );
      } else if (walk.current.target >= maxDistance) {
        void continueToGallery();
      } else {
        walk.current.target = Math.min(maxDistance, walk.current.target + CONFIG.step);
      }
      event.preventDefault();
    } else if (event.key === "ArrowUp" && !state.focusId) {
      walk.current.lastInteractionAt = Date.now();
      walk.current.target = infiniteScroll
        ? wrapCorridorDistance(walk.current.target - CONFIG.step, loopLength)
        : Math.max(0, Math.min(maxDistance, walk.current.target) - CONFIG.step);
      event.preventDefault();
    } else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && state.focusId) {
      stepArtwork(event.key === "ArrowRight" ? 1 : -1);
      event.preventDefault();
    } else if (event.key === "Enter") {
      if (state.focusId) {
        const item = items.find(photo => photo.id === state.focusId);
        if (item) openDetail(item);
      } else if (items[state.nearestIndex]) {
        const item = items[state.nearestIndex];
        walk.current.target = artworks[state.nearestIndex].distance;
        state.focus(item.id, state.nearestIndex);
      }
      event.preventDefault();
    }
  }

  async function continueToGallery() {
    const section = document.getElementById("gallery-spotlight");
    if (!section) return;
    await section.scrollIntoView({ block: "start" });
    section.focus({ preventScroll: true });
  }

  const heroFallback = (
    <FallbackList
      items={items}
      message={fallbackReason || galleryCopy.loading}
      onOpenDetail={(item, index) => {
        useGallery.getState().focus(item.id, index);
        openDetail(item);
      }}
    />
  );
  const showFallback = Boolean(fallbackReason);
  const posterItem = items[0];
  const isHeroLoading = status === "loading" ||
    (status === "ready" && items.length > 0 && !rendererReady && !showFallback);

  return (
    <section
      ref={containerRef}
      className="hero-gallery"
      aria-labelledby="welcome-title"
      aria-describedby="hero-gallery-instructions"
      onPointerMove={onPointerMove}
      onPointerLeave={() => {
        useGallery.getState().setHoverId(null);
        const canvas = containerRef.current?.querySelector("canvas");
        if (canvas) canvas.style.cursor = "grab";
      }}
      onKeyDown={onKeyDown}
      tabIndex={0}
      role="region"
    >
      <h1 id="welcome-title" className="hero-gallery-sr-only">Kelas XI RPL SMK PGRI 2 Ponorogo</h1>
      <p id="hero-gallery-instructions" className="hero-gallery-sr-only">
        {galleryCopy.instructions}
      </p>
      {isHeroLoading && (
        <div className="hero-gallery-loading-screen" role="status" aria-live="polite">
          <progress
            className="hero-gallery-loading-spinner"
            aria-label={galleryCopy.loading}
          />
          <p>{galleryCopy.loading}</p>
        </div>
      )}
      {status === "error" && (
        <p className="hero-gallery-status" role="alert">{galleryCopy.loadError}</p>
      )}
      {status === "ready" && items.length === 0 && (
        <p className="hero-gallery-status" role="status">{galleryCopy.empty}</p>
      )}
      <Poster item={posterItem} status={status} />
      {status === "ready" && items.length > 0 && (
        showFallback ? (
          <FallbackList
            items={items}
            message={fallbackReason}
            onOpenDetail={(item, index) => {
              useGallery.getState().focus(item.id, index);
              openDetail(item);
            }}
          />
        ) : (
          <Suspense fallback={heroFallback}>
            <LazyGalleryCanvas
              curve={curve}
              artworks={artworks}
              walk={walk.current}
              pointer={pointer.current}
              active={inView && tabActive}
              onOpenDetail={openDetail}
              onContextLost={onCanvasContextLost}
              fallback={heroFallback}
              onReady={() => setRendererReady(true)}
              onPointerMissed={() => {
                const state = useGallery.getState();
                if (state.focusId && !state.detailId) state.clearFocus();
              }}
            />
          </Suspense>
        )
      )}
      {!rendererReady && !showFallback && (
        <Poster item={posterItem} status={status} />
      )}
      <PositionIndicator items={items} />
      <button
        className="hero-gallery-next"
        type="button"
        data-hero-control
        aria-controls="gallery-spotlight"
        onClick={continueToGallery}
      >
        <span>Lanjut ke galeri</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5v14m-7-7 7 7 7-7" />
        </svg>
      </button>
      <LookCloserPill containerRef={containerRef} />
      <SemanticGallery items={items} />
      {detailItem && (
        <DetailPanel
          item={detailItem}
          onClose={closeDetail}
          onStep={stepArtwork}
        />
      )}
    </section>
  );
}
