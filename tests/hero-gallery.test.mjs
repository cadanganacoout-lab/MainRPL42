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
  getArtworkFrameSizes,
  isWithinArtworkRange,
  makeCurve,
  layoutArtworks,
  maxWalkDistance,
  shouldAutoMoveCamera,
  walkPose,
  wrapCorridorDistance,
} from "../src/features/hero-gallery/layout.mjs";
import { pickNearest } from "../src/features/hero-gallery/nearest-photo.mjs";
import { getWheelMovement } from "../src/features/hero-gallery/input/wheel-movement.mjs";
import { CONFIG } from "../src/features/hero-gallery/config.mjs";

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
  assert.ok(curve.getLength() > artworks.at(-1).distance);
});

test("corridor curve is closed and keeps a forward camera loop continuous", () => {
  const curve = makeCurve(10);
  const start = curve.getPointAt(0);
  const end = curve.getPointAt(1);
  assert.equal(curve.closed, true);
  assert.ok(start.distanceTo(end) < 1e-8);
  assert.ok(curve.getTangentAt(0).distanceTo(curve.getTangentAt(1)) < 1e-3);
  assert.ok(Math.abs(curve.getLength() - maxWalkDistance(10)) < 0.1);
  assert.equal(advanceCorridorLoop(99, 2, 0.5, 100), 0);
  assert.ok(advanceCorridorLoop(12, 1, 0.5, 100) > 12);
  assert.equal(advanceCorridorLoop(12, 1, 0.5, 0), 0);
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

test("keeps the unique photo order continuous across the closed corridor seam", () => {
  const items = Array.from({ length: 4 }, (_, index) => ({ id: `photo-${index}` }));
  const curve = makeCurve(items.length);
  const artworks = layoutArtworks(items, curve);
  const firstCyclePose = walkPose(curve, artworks[0].distance);
  const nextCyclePose = walkPose(curve, curve.getLength() + artworks[0].distance);

  assert.deepEqual(artworks.map(artwork => artwork.item.id), items.map(item => item.id));
  assert.ok(artworks.at(-1).distance < curve.getLength());
  assert.ok(firstCyclePose.position.distanceTo(nextCyclePose.position) < 1e-8);
});

test("keeps the active photo stable inside the hysteresis band", () => {
  const artworks = [{ distance: 0 }, { distance: 3.6 }];
  assert.equal(pickNearest(artworks, 1.9, 0), 0);
  assert.equal(pickNearest(artworks, 2.1, 0), 0);
  assert.equal(pickNearest(artworks, 2.4, 0), 1);
  assert.equal(pickNearest([], 4), 0);
});

test("keeps portrait and landscape photos above the brown wall panel", () => {
  const artworks = layoutArtworks([
    { id: "portrait", width: 3, height: 4 },
    { id: "landscape", width: 16, height: 9 },
  ], makeCurve(2));

  assert.ok(artworks.every(
    artwork => artwork.position.y -
      getArtworkFrameSizes(artwork.width, artwork.height).shadowHeight / 2 >= CONFIG.wainscotTop,
  ));
});

test("uses the same physical frame-line width for portrait and landscape photos", () => {
  const landscape = getArtworkFrameSizes(3.2, 1.8);
  const portrait = getArtworkFrameSizes(1.5, 2.4);

  for (const [frame, width, height] of [
    [landscape, 3.2, 1.8],
    [portrait, 1.5, 2.4],
  ]) {
    const matSide = (frame.matWidth - width) / 2;
    const matTop = (frame.matHeight - height) / 2;
    const woodSide = (frame.woodWidth - frame.matWidth) / 2;
    const woodTop = (frame.woodHeight - frame.matHeight) / 2;
    const shadowSide = (frame.shadowWidth - frame.woodWidth) / 2;
    const shadowTop = (frame.shadowHeight - frame.woodHeight) / 2;

    assert.ok(Math.abs(matSide - matTop) < 1e-12);
    assert.ok(Math.abs(woodSide - woodTop) < 1e-12);
    assert.ok(Math.abs(shadowSide - shadowTop) < 1e-12);
  }

  assert.ok(Math.abs(
    (landscape.woodWidth - landscape.matWidth) -
    (portrait.woodWidth - portrait.matWidth),
  ) < 1e-12);
  assert.ok(Math.abs(
    (landscape.woodHeight - landscape.matHeight) -
    (portrait.woodHeight - portrait.matHeight),
  ) < 1e-12);
});

test("raises right-wall frames in front of the curved outer wall", () => {
  const curve = makeCurve(3);
  const rightLandscape = layoutArtworks([{ id: "landscape-right", width: 16, height: 9, side: "right" }], curve)[0];
  const leftLandscape = layoutArtworks([
    { id: "landscape-left", width: 16, height: 9, side: "left" },
  ], curve)[0];
  const rightPortrait = layoutArtworks([{ id: "portrait-right", width: 3, height: 4, side: "right" }], curve)[0];

  assert.ok(rightLandscape.frameDepth > 0);
  assert.equal(leftLandscape.frameDepth, 0);
  assert.ok(rightPortrait.frameDepth > 0);
});

test("keeps artwork textures ready during manual movement and across automatic loop seams", () => {
  const loopLength = 100;

  assert.equal(isWithinArtworkRange(20, 32, loopLength), true);
  assert.equal(isWithinArtworkRange(20, 82, loopLength), false);
  assert.equal(isWithinArtworkRange(98, 2, loopLength), true);
  assert.equal(isWithinArtworkRange(2, 98, loopLength), true);
});

test("hands excess wheel movement to the page at the manual gallery boundary", () => {
  const movement = getWheelMovement(9.8, 100, 10, 0.016);

  assert.equal(movement.distance, 10);
  assert.ok(movement.remainingDelta > 87);
  assert.ok(movement.remainingDelta < 88);
});

test("keeps infinite camera motion active during manual scrolling", () => {
  const input = {
    focused: false,
    paused: false,
    infiniteScroll: true,
    idleFor: 0,
    loopLength: 100,
  };

  assert.equal(shouldAutoMoveCamera(input), true);
  assert.equal(shouldAutoMoveCamera({ ...input, infiniteScroll: false }), false);
  assert.equal(shouldAutoMoveCamera({ ...input, paused: true }), false);
  assert.equal(shouldAutoMoveCamera({ ...input, focused: true }), false);
  assert.equal(shouldAutoMoveCamera({ ...input, idleFor: 6000, infiniteScroll: false }), true);
  assert.equal(wrapCorridorDistance(101, 100), 1);
  assert.equal(wrapCorridorDistance(-1, 100), 99);
});
import { advanceCorridorLoop } from "../src/features/hero-gallery/layout.mjs";
