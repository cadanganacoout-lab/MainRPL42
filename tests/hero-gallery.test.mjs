import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { formatTakenDate } from "../src/features/hero-gallery/format-taken-date.mjs";
import {
  mapGalleryPhotos,
  sortGalleryPhotosByTakenAt,
} from "../src/features/hero-gallery/gallery-model.mjs";
import {
  focusPose,
  makeCurve,
  layoutArtworks,
  maxWalkDistance,
} from "../src/features/hero-gallery/layout.mjs";
import { pickNearest } from "../src/features/hero-gallery/nearest-photo.mjs";

test("formats valid ISO dates in UTC and reports missing or invalid values", () => {
  assert.equal(formatTakenDate("2024-12-31"), "31 Desember 2024");
  assert.equal(formatTakenDate("2025-01-01"), "1 Januari 2025");
  assert.equal(formatTakenDate("2024-02-31"), "Tanggal belum tersedia");
  assert.equal(formatTakenDate(""), "Tanggal belum tersedia");
});

test("maps API photos without inventing capture dates and makes unique slugs", () => {
  const photos = mapGalleryPhotos([
    { id: "1", caption: "Foto Pertama", url: "https://example.test/1.webp" },
    {
      id: "2",
      caption: "Foto Pertama",
      url: "https://example.test/2.webp",
      takenAt: "2024-08-12",
      location: "Ponorogo",
    },
  ]);

  assert.equal(photos.length, 2);
  assert.notEqual(photos[0].slug, photos[1].slug);
  assert.equal(photos[0].takenAt, "");
  assert.equal(photos[1].takenAt, "2024-08-12");
  assert.equal(photos[1].location, "Ponorogo");
  assert.equal(photos[0].images.thumb, photos[0].images.full);
});

test("sorts hero photos from oldest to newest, with undated photos last", () => {
  const photos = [
    { id: "new", takenAt: "2025-01-03" },
    { id: "undated-first", takenAt: "" },
    { id: "old", takenAt: "2024-12-31" },
    { id: "same-date-first", takenAt: "2025-01-01" },
    { id: "same-date-second", takenAt: "2025-01-01" },
    { id: "undated-second", takenAt: "" },
  ];

  const sorted = sortGalleryPhotosByTakenAt(photos);

  assert.deepEqual(
    sorted.map(photo => photo.id),
    ["old", "same-date-first", "same-date-second", "new", "undated-first", "undated-second"],
  );
  assert.equal(photos[0].id, "new");
});

test("lays artwork on both walls and keeps camera travel within the artwork corridor", () => {
  const items = [
    { id: "1", width: 4, height: 3 },
    { id: "2", width: 3, height: 4 },
  ];
  const curve = makeCurve(items.length);
  const artworks = layoutArtworks(items, curve);

  assert.deepEqual(artworks.map(artwork => artwork.side), ["right", "left"]);
  assert.ok(artworks.every(artwork => artwork.width > 0 && artwork.height > 0));
  assert.equal(maxWalkDistance(items.length), artworks.at(-1).distance);
});

test("frames a focused artwork using the active mobile camera FOV", () => {
  const artwork = {
    position: new THREE.Vector3(0, 0, 0),
    normal: new THREE.Vector3(0, 0, 1),
    width: 4,
    height: 3,
  };
  const pose = focusPose(artwork, 1.5, false, 62);
  const distance = pose.position.distanceTo(pose.target);
  const fov = THREE.MathUtils.degToRad(62);
  const expected = Math.max(
    artwork.height / 2 / Math.tan(fov / 2) / 0.7,
    artwork.width / 2 / (Math.tan(fov / 2) * 1.5) / 0.7,
  );

  assert.ok(Math.abs(distance - expected) < 1e-10);
  assert.equal(pose.target.x, artwork.position.x);
});

test("keeps portrait focus inside the corridor instead of aiming through the opposite wall", () => {
  const artwork = {
    position: new THREE.Vector3(0, 0, 0),
    normal: new THREE.Vector3(0, 0, 1),
    width: 3.2,
    height: 2.3,
  };
  const pose = focusPose(artwork, 390 / 844, false, 62);

  assert.ok(pose.position.distanceTo(pose.target) < 2 * 3.2);
  assert.equal(pose.target.x, artwork.position.x);
});

test("places 46 unique photos as 23 artworks on each wall", () => {
  const items = Array.from({ length: 46 }, (_, index) => ({ id: `photo-${index}` }));
  const artworks = layoutArtworks(items, makeCurve(items.length));
  const sideCounts = artworks.reduce((counts, artwork) => {
    counts[artwork.side] += 1;
    return counts;
  }, { left: 0, right: 0 });

  assert.deepEqual(sideCounts, { left: 23, right: 23 });
  assert.equal(new Set(artworks.map(artwork => artwork.item.id)).size, 46);
});

test("keeps the active photo stable inside the hysteresis band", () => {
  const artworks = [{ distance: 0 }, { distance: 3.6 }];
  assert.equal(pickNearest(artworks, 1.9, 0), 0);
  assert.equal(pickNearest(artworks, 2.1, 0), 0);
  assert.equal(pickNearest(artworks, 2.4, 0), 1);
  assert.equal(pickNearest([], 4), 0);
});
