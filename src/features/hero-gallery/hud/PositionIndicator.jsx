import React from "react";
import { galleryCopy } from "../../../content/copy";
import { formatTakenDate } from "../format-taken-date.mjs";
import { useGallery } from "../store";

export function PositionIndicator({ items }) {
  const activeIndex = useGallery(state => state.activeIndex);
  const detailOpen = useGallery(state => Boolean(state.detailId));
  const photoFocused = useGallery(state => Boolean(state.focusId));
  const item = items[activeIndex];
  if (!item) return null;

  const date = formatTakenDate(item.takenAt, galleryCopy.locale);
  const announcement = [
    `Foto ${activeIndex + 1} dari ${items.length}: ${item.title}`,
    date,
    item.event,
    item.location,
  ].filter(Boolean).join(". ") + ".";

  return (
    <>
      {!(photoFocused || detailOpen) && (
        <div className="position-indicator" aria-hidden="true">
          <div className="position-indicator__content">
            <time
              key={`date-${item.id}`}
              dateTime={item.takenAt || undefined}
              className="position-indicator__date"
            >
              {date}
            </time>
            <p key={`event-${item.id}`} className="position-indicator__event">{item.event}</p>
            {item.location && (
              <p key={`location-${item.id}`} className="position-indicator__location">{item.location}</p>
            )}
          </div>
        </div>
      )}
      <p className="hero-gallery-sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </>
  );
}
