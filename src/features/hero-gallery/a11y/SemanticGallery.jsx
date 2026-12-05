import React from "react";
import { formatTakenDate } from "../format-taken-date.mjs";

export function SemanticGallery({ items }) {
  return (
    <ul className="hero-gallery-sr-only" aria-label="Daftar foto galeri">
      {items.map((item, index) => (
        <li key={item.id}>
          <a href={`/gallery/${encodeURIComponent(item.slug)}`} tabIndex={-1}>
            {item.title}. {formatTakenDate(item.takenAt)}. {item.event}.
            {item.location && ` ${item.location}.`} Foto {index + 1}.
          </a>
        </li>
      ))}
    </ul>
  );
}
