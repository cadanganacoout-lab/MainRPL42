import { useEffect } from "react";
import { getWheelMovement } from "./wheel-movement.mjs";
import { wrapCorridorDistance } from "../layout.mjs";

const WHEEL_SPEED = 0.024;
const DRAG_SPEED = 0.032;
const SNAP_IDLE_MS = 160;

export function useWalkInput({
  containerRef,
  walk,
  maxDistance,
  loopLength,
  infiniteScroll,
  enabled,
  artworks,
  focused,
  onFocusedWheel,
}) {
  useEffect(() => {
    const element = containerRef.current;
    if (!element || !enabled) return undefined;

    let snapTimer;
    let pointerId = null;
    let lastY = 0;
    let dragDistance = 0;
    const clamp = value => Math.min(Math.max(value, 0), maxDistance);
    walk.lastInteractionAt = Date.now();

    function markActivity() {
      walk.lastInteractionAt = Date.now();
    }

    function markManualActivity() {
      walk.lastInteractionAt = Date.now();
    }

    function scheduleSnap() {
      if (!SNAP_IDLE_MS || artworks.length === 0) return;
      window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => {
        let closestDistance = walk.target;
        let closestGap = Infinity;
        artworks.forEach(artwork => {
          const gap = Math.abs(artwork.distance - walk.target);
          if (gap < closestGap) {
            closestGap = gap;
            closestDistance = artwork.distance;
          }
        });
        if (closestGap < 2.16) walk.target = clamp(closestDistance);
      }, SNAP_IDLE_MS);
    }

    function onWheel(event) {
      if (event.target.closest(".gallery-detail-panel")) return;
      const lineAdjusted = event.deltaMode === 1
        ? event.deltaY * 16
        : event.deltaMode === 2
          ? event.deltaY * element.clientHeight
          : event.deltaY;
      const delta = Math.min(120, Math.max(-120, lineAdjusted));
      if (delta === 0) return;
      markManualActivity();

      if (focused) {
        event.preventDefault();
        onFocusedWheel();
        return;
      }

      const atEnd = delta > 0 && walk.target >= maxDistance;
      const atStart = delta < 0 && walk.target <= 0;
      if (infiniteScroll && loopLength > 0) {
        event.preventDefault();
        walk.target = wrapCorridorDistance(
          walk.target + delta * WHEEL_SPEED,
          loopLength,
        );
        return;
      }
      if (atEnd) {
        walk.target = maxDistance;
        return;
      }
      if (atStart) {
        walk.target = 0;
        return;
      }

      event.preventDefault();
      const movement = getWheelMovement(walk.target, delta, maxDistance, WHEEL_SPEED);
      walk.target = movement.distance;
      if (movement.remainingDelta !== 0) {
        window.scrollBy({ top: movement.remainingDelta, behavior: "instant" });
      }
      scheduleSnap();
    }

    function onPointerDown(event) {
      if (
        !event.isPrimary ||
        event.button !== 0 ||
        focused ||
        event.target.closest("[data-hero-control]")
      ) return;
      pointerId = event.pointerId;
      lastY = event.clientY;
      dragDistance = 0;
    }

    function onPointerMove(event) {
      if (event.pointerId !== pointerId) return;
      const deltaY = event.clientY - lastY;
      dragDistance += Math.abs(deltaY);
      lastY = event.clientY;
      if (dragDistance > 3) {
        markManualActivity();
        if (!element.hasPointerCapture(event.pointerId)) {
          element.setPointerCapture(event.pointerId);
        }
        walk.dragged = true;
        const previousTarget = walk.target;
        if (infiniteScroll && loopLength > 0) {
          walk.target = wrapCorridorDistance(
            previousTarget - deltaY * DRAG_SPEED,
            loopLength,
          );
          return;
        }
        const nextTarget = clamp(previousTarget - deltaY * DRAG_SPEED);
        walk.target = nextTarget;
        const consumedDelta = (nextTarget - previousTarget) / -DRAG_SPEED;
        const remainingDelta = deltaY - consumedDelta;
        if (Math.abs(remainingDelta) > 0.01) {
          window.scrollBy({ top: -remainingDelta, behavior: "instant" });
        }
      }
    }

    function onPointerUp(event) {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      if (element.hasPointerCapture(event.pointerId)) {
        element.releasePointerCapture(event.pointerId);
      }
      if (dragDistance > 3) {
        if (!infiniteScroll) scheduleSnap();
        window.setTimeout(() => {
          walk.dragged = false;
        }, 0);
      }
    }

    element.addEventListener("wheel", onWheel, { passive: false });
    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerup", onPointerUp);
    element.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("pointerdown", markActivity, { passive: true });
    window.addEventListener("pointermove", markActivity, { passive: true });
    window.addEventListener("wheel", markManualActivity, { passive: true });
    window.addEventListener("keydown", markActivity);
    window.addEventListener("touchstart", markActivity, { passive: true });
    window.addEventListener("touchmove", markManualActivity, { passive: true });
    return () => {
      window.clearTimeout(snapTimer);
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerup", onPointerUp);
      element.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("pointerdown", markActivity);
      window.removeEventListener("pointermove", markActivity);
      window.removeEventListener("wheel", markManualActivity);
      window.removeEventListener("keydown", markActivity);
      window.removeEventListener("touchstart", markActivity);
      window.removeEventListener("touchmove", markManualActivity);
    };
  }, [
    artworks,
    containerRef,
    enabled,
    focused,
    infiniteScroll,
    loopLength,
    maxDistance,
    onFocusedWheel,
    walk,
  ]);
}
