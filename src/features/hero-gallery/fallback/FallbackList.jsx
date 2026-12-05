import React from "react";
import { useGallery } from "../store";
import { formatTakenDate } from "../format-taken-date.mjs";

export function FallbackList({ items, message, onOpenDetail }) {
  const focusId = useGallery(state => state.focusId);

  return (
    <div className="hero-gallery-fallback">
      {message && <p className="hero-gallery-fallback-message" role="status">{message}</p>}
      <ul className="hero-gallery-fallback-list">
        {items.map((item, index) => (
          <li key={item.id}>
            <button
              className="hero-gallery-fallback-item"
              type="button"
              onClick={() => {
                if (focusId === item.id) onOpenDetail(item, index);
                else useGallery.getState().focus(item.id, index);
              }}
            >
              <img src={item.images.thumb} alt={item.alt} loading="lazy" decoding="async" />
              <span>
                <time dateTime={item.takenAt || undefined}>{formatTakenDate(item.takenAt)}</time>
                <strong>{item.title}</strong>
                <span>{item.event}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
