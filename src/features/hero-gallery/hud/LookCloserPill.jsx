import React, { useEffect, useRef } from "react";
import { galleryCopy } from "../../../content/copy";
import { useGallery } from "../store";

export function LookCloserPill({ containerRef }) {
  const hoverId = useGallery(state => state.hoverId);
  const pillRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    const pill = pillRef.current;
    if (!container || !pill) return undefined;

    function movePill(event) {
      const bounds = container.getBoundingClientRect();
      pill.style.transform = `translate3d(${event.clientX - bounds.left + 16}px, ${event.clientY - bounds.top + 16}px, 0)`;
    }

    container.addEventListener("pointermove", movePill, { passive: true });
    return () => container.removeEventListener("pointermove", movePill);
  }, [containerRef]);

  return (
    <span ref={pillRef} className="look-closer-pill" aria-hidden="true" data-visible={Boolean(hoverId)}>
      {galleryCopy.hoverPill}
    </span>
  );
}
