function slugify(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function shortEvent(value) {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= 60) return text;
  const prefix = text.slice(0, 59);
  const wordBoundary = prefix.lastIndexOf(" ");
  return `${prefix.slice(0, wordBoundary > 40 ? wordBoundary : 59).trimEnd()}…`;
}

export function mapGalleryPhotos(photos) {
  const usedSlugs = new Set();

  return photos
    .filter(photo => photo && typeof photo.url === "string" && photo.url.trim())
    .map((photo, index) => {
      const id = typeof photo.id === "string" && photo.id
        ? photo.id
        : photo.url.trim();
      const title = typeof photo.caption === "string" && photo.caption.trim()
        ? photo.caption.trim()
        : `Foto kegiatan ${index + 1}`;
      const baseSlug = slugify(title) || `foto-${index + 1}`;
      let slug = baseSlug;
      let suffix = 2;
      while (usedSlugs.has(slug)) {
        slug = `${baseSlug}-${suffix}`;
        suffix += 1;
      }
      usedSlugs.add(slug);

      const takenAt = isValidIsoDate(photo.takenAt) ? photo.takenAt : "";
      const event = typeof photo.event === "string" && photo.event.trim()
        ? shortEvent(photo.event)
        : "Acara belum ditentukan";
      const location = typeof photo.location === "string" ? photo.location.trim() : "";
      const url = photo.url.trim();

      return {
        id,
        slug,
        title,
        caption: title,
        url,
        artist: "Dokumentasi XI RPL",
        takenAt,
        event,
        location,
        description: typeof photo.description === "string" && photo.description.trim()
          ? photo.description.trim()
          : title,
        width: Number.isFinite(photo.width) && photo.width > 0 ? photo.width : 4,
        height: Number.isFinite(photo.height) && photo.height > 0 ? photo.height : 3,
        side: photo.side === "left" || photo.side === "right" ? photo.side : null,
        images: {
          thumb: photo.thumbUrl || url,
          mid: photo.midUrl || url,
          full: photo.url.trim(),
        },
        alt: title,
      };
    });
}

export function sortGalleryPhotosByTakenAt(photos) {
  return photos.toSorted((left, right) => {
    if (!left.takenAt) return right.takenAt ? 1 : 0;
    if (!right.takenAt) return -1;
    return left.takenAt.localeCompare(right.takenAt);
  });
}
