import React, { useEffect, useMemo, useState } from "react";
import { UI } from "../data/class-data.js";
import { apiRequest } from "../lib/api.js";

const GALLERY_HIGHLIGHT_COUNT = 5;
const VIDEO_HIGHLIGHT_COUNT = 5;

function selectVideoHighlights(videos) {
  return videos.length <= VIDEO_HIGHLIGHT_COUNT
    ? videos
    : Array.from({ length: VIDEO_HIGHLIGHT_COUNT }, (_, index) => (
      videos[Math.round(index * (videos.length - 1) / (VIDEO_HIGHLIGHT_COUNT - 1))]
    ));
}

function createGalleryHighlights(photos) {
  const galleryPhotoPool = photos
    .filter(photo => typeof photo.url === "string" && photo.url.trim())
    .filter((photo, index, items) => items.findIndex(item => item.url === photo.url) === index);
  const selectedPhotos = galleryPhotoPool.slice(0, GALLERY_HIGHLIGHT_COUNT);
  const alternatePhotos = galleryPhotoPool.slice(GALLERY_HIGHLIGHT_COUNT);

  if (alternatePhotos.length === 0 || selectedPhotos.length === 0) return selectedPhotos;

  const randomTopLeftPhoto = alternatePhotos[Math.floor(Math.random() * alternatePhotos.length)];
  return [randomTopLeftPhoto, ...selectedPhotos.slice(1)];
}

function getCollageModifierClass(prefix, index, count) {
  if (count === 1) return `${prefix}--solo`;
  if (count === 2) return `${prefix}--half`;
  if (index === 0) return `${prefix}--featured`;
  if (index === 1) return `${prefix}--top-right`;
  if (index === 2) return `${prefix}--middle-right`;
  if (count === 4 && index === 3) return `${prefix}--bottom-wide`;
  if (index === 3) return `${prefix}--bottom-left`;
  return `${prefix}--bottom-wide`;
}

function SpotlightMetric({ count, label, loading }) {
  return (
    <dl className="spotlight-metrics">
      <div>
        <dd>{loading ? "…" : count}</dd>
        <dt>{label}</dt>
      </div>
    </dl>
  );
}

function GalleryHighlightCard({ photo, index, count }) {
  const [imageStatus, setImageStatus] = useState("loading");

  return (
    <figure
      className={[
        "gallery-highlight-card",
        getCollageModifierClass("gallery-highlight-card", index, count),
        imageStatus === "loaded" && "is-loaded",
        imageStatus === "loading" && "is-image-loading",
        imageStatus === "error" && "has-image-error",
      ].filter(Boolean).join(" ")}
      style={{ "--spotlight-index": index }}
    >
      <div className="gallery-highlight-media">
        <img
          src={photo.url}
          alt={photo.caption || `Kegiatan kelas ${index + 1}`}
          loading="lazy"
          decoding="async"
          onLoad={() => setImageStatus("loaded")}
          onError={() => setImageStatus("error")}
        />
        {imageStatus === "loading" && (
          <span className="home-photo-skeleton" aria-hidden="true" />
        )}
        {imageStatus === "error" && (
          <span className="gallery-highlight-image-error" aria-hidden="true">
            Foto tidak dapat dimuat
          </span>
        )}
      </div>
      <figcaption>{photo.caption}</figcaption>
    </figure>
  );
}

function GalleryHighlights({ photos, status }) {
  const highlights = useMemo(() => createGalleryHighlights(photos), [photos]);
  const gridCount = status === "loading" ? GALLERY_HIGHLIGHT_COUNT : highlights.length;

  return (
    <section id="gallery-spotlight" className="home-spotlight home-gallery-spotlight" aria-labelledby="gallery-spotlight-title" tabIndex="-1">
      <div className="gallery-highlight-layout" aria-busy={status === "loading"}>
        <div className="spotlight-copy">
          <span className="spotlight-kicker">{UI.spotlights.galleryEyebrow}</span>
          <div className="spotlight-heading">
            <h2 id="gallery-spotlight-title">{UI.spotlights.galleryTitle}</h2>
          </div>
          <p className="spotlight-lede">{UI.spotlights.galleryDescription}</p>
          <a className="spotlight-link" href={UI.spotlights.galleryLink}>
            {UI.spotlights.galleryLinkLabel}
          </a>
          <SpotlightMetric
            count={photos.length}
            label={UI.spotlights.galleryCountLabel}
            loading={status === "loading"}
          />
        </div>
        <div className="gallery-highlight-stage" data-count={gridCount}>
          {status === "loading" && (
            <>
              <span className="visually-hidden" role="status">Memuat foto galeri…</span>
              {Array.from({ length: GALLERY_HIGHLIGHT_COUNT }, (_, index) => (
                <figure
                  className={[
                    "gallery-highlight-card",
                    "gallery-highlight-card--skeleton",
                    getCollageModifierClass("gallery-highlight-card", index, GALLERY_HIGHLIGHT_COUNT),
                  ].join(" ")}
                  key={index}
                  aria-hidden="true"
                  style={{ "--spotlight-index": index }}
                >
                  <span className="home-photo-skeleton" />
                  <figcaption><span className="gallery-highlight-caption-skeleton" /></figcaption>
                </figure>
              ))}
            </>
          )}
          {status === "ready" && highlights.map((photo, index) => (
            <GalleryHighlightCard
              photo={photo}
              index={index}
              count={highlights.length}
              key={photo.id || photo.url}
            />
          ))}
          {status !== "loading" && highlights.length === 0 && (
            <p className="gallery-highlight-empty" role={status === "error" ? "alert" : "status"}>
              {status === "error"
                ? "Foto galeri belum dapat dimuat."
                : "Belum ada foto galeri."}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function VideoHighlights() {
  const [videos, setVideos] = useState([]);
  const [status, setStatus] = useState("loading");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setStatus("loading");
    apiRequest("/api/videos")
      .then(payload => {
        if (!Array.isArray(payload.videos)) throw new Error("Respons video tidak valid.");
        if (active) {
          setVideos(payload.videos);
          setStatus("ready");
        }
      })
      .catch(error => {
        console.error("Could not load videos for the home page.", error);
        if (active) setStatus("error");
      });
    return () => {
      active = false;
    };
  }, [retry]);

  const videoHighlights = selectVideoHighlights(videos);
  const gridCount = status === "loading" && videoHighlights.length === 0
    ? VIDEO_HIGHLIGHT_COUNT
    : videoHighlights.length;

  return (
    <section id="video-spotlight" className="home-spotlight home-video-spotlight" aria-labelledby="video-spotlight-title" tabIndex="-1">
      <div className="video-spotlight-layout" aria-busy={status === "loading"}>
        <div className="spotlight-copy">
          <span className="spotlight-kicker">{UI.spotlights.videoEyebrow}</span>
          <div className="spotlight-heading">
            <h2 id="video-spotlight-title">{UI.spotlights.videoTitle}</h2>
          </div>
          <p className="spotlight-lede">{UI.spotlights.videoDescription}</p>
          <a className="spotlight-link" href={UI.spotlights.videoLink}>
            {UI.spotlights.videoLinkLabel}
          </a>
          <SpotlightMetric
            count={videos.length}
            label={UI.spotlights.videoCountLabel}
            loading={status === "loading"}
          />
        </div>
        <div className="video-highlight-grid" data-count={gridCount}>
          {status === "loading" && videoHighlights.length === 0 && (
            <>
              <span className="visually-hidden" role="status">Memuat video…</span>
              {Array.from({ length: VIDEO_HIGHLIGHT_COUNT }, (_, index) => (
                <div
                  className={[
                    "video-highlight-card",
                    "video-highlight-card--skeleton",
                    getCollageModifierClass("video-highlight-card", index, VIDEO_HIGHLIGHT_COUNT),
                  ].join(" ")}
                  key={index}
                  aria-hidden="true"
                  style={{ "--spotlight-index": index }}
                >
                  <span className="video-highlight-media"><span className="home-photo-skeleton" /></span>
                  <span className="video-highlight-info"><span className="video-highlight-title-skeleton" /></span>
                </div>
              ))}
            </>
          )}
          {status === "error" && (
            <div className="gallery-highlight-empty" role="alert">
              <p>Video belum dapat dimuat.</p>
              <button type="button" className="button-secondary" onClick={() => setRetry(value => value + 1)}>
                Coba muat ulang
              </button>
            </div>
          )}
          {videoHighlights.map((video, index) => (
            <a
              className={[
                "video-highlight-card",
                getCollageModifierClass("video-highlight-card", index, videoHighlights.length),
              ].join(" ")}
              href={`#/video?id=${encodeURIComponent(video.id)}`}
              key={video.id}
              style={{ "--spotlight-index": index }}
            >
              <span className="video-highlight-media">
                <img
                  src={`https://img.youtube.com/vi/${encodeURIComponent(video.youtubeId)}/mqdefault.jpg`}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                <span className="video-highlight-play-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z" />
                  </svg>
                </span>
              </span>
              <span className="video-highlight-info">
                <strong>{video.judul}</strong>
              </span>
            </a>
          ))}
          {status === "ready" && videos.length === 0 && (
            <p className="gallery-highlight-empty" role="status">Belum ada video kegiatan.</p>
          )}
        </div>
      </div>
    </section>
  );
}

export function HomeSpotlights({ photos, status }) {
  return (
    <>
      <GalleryHighlights photos={photos} status={status} />
      <VideoHighlights />
    </>
  );
}
