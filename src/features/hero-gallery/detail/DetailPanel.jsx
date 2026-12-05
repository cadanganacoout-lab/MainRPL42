import React, { useEffect, useRef, useState } from "react";
import { galleryCopy } from "../../../content/copy";
import { formatTakenDate } from "../format-taken-date.mjs";

const FOCUSABLE = "a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])";

export function DetailPanel({ item, onClose, onStep }) {
  const closeRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const longDescription = item.description.length > 300;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        onStep(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        onStep(1);
      } else if (event.key === "Tab") {
        const controls = [...(event.currentTarget.querySelectorAll(FOCUSABLE) || [])];
        if (controls.length === 0) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    const panel = document.getElementById("gallery-detail-panel");
    panel?.addEventListener("keydown", onKeyDown);
    return () => {
      panel?.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [item.id, onClose, onStep]);

  useEffect(() => {
    setExpanded(false);
    setLoadError(false);
  }, [item.id]);

  const description = longDescription && !expanded
    ? `${item.description.slice(0, 300).trimEnd()}…`
    : item.description;

  return (
    <aside
      id="gallery-detail-panel"
      className="gallery-detail-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gallery-detail-title"
      data-hero-control
    >
      <button
        ref={closeRef}
        className="gallery-detail-close"
        type="button"
        onClick={onClose}
      >
        <span aria-hidden="true">×</span>
        <span className="hero-gallery-sr-only">{galleryCopy.detail.close}</span>
      </button>
      <figure className="gallery-detail-image">
        {!loadError ? (
          <img
            src={item.images.full}
            alt={item.alt}
            loading="eager"
            decoding="async"
            onError={() => setLoadError(true)}
          />
        ) : (
          <div className="gallery-detail-image-error" role="img" aria-label={galleryCopy.imageError}>
            {galleryCopy.imageError}
          </div>
        )}
      </figure>
      <div className="gallery-detail-copy">
        <p className="gallery-detail-date">{formatTakenDate(item.takenAt)}</p>
        <h2 id="gallery-detail-title">{item.title}</h2>
        <p className="gallery-detail-event">{item.event}</p>
        {item.location && <p className="gallery-detail-location">{item.location}</p>}
        <p className="gallery-detail-artist">{item.artist}</p>
        <p className="gallery-detail-description">{description}</p>
        {longDescription && (
          <button
            className="gallery-detail-readmore"
            type="button"
            onClick={() => setExpanded(value => !value)}
          >
            {expanded ? galleryCopy.detail.readLess : galleryCopy.detail.readMore}
          </button>
        )}
      </div>
    </aside>
  );
}
