import React, { useEffect, useRef, useState } from "react";
import {
  HARI_LIST,
  MOTIVASI,
  SITE,
  UI,
} from "../data/class-data.js";
import { HomeSpotlights } from "../components/HomeSpotlights.jsx";
import { HeroGallery } from "../features/hero-gallery/HeroGallery.jsx";
import { mapGalleryPhotos } from "../features/hero-gallery/gallery-model.mjs";
import { initialsOf } from "../components/Avatar.jsx";
import { apiRequest } from "../lib/api.js";

function getISOWeek(date) {
  const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNumber = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - dayNumber);
  const yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
  return Math.ceil(((day - yearStart) / 86400000 + 1) / 7);
}

function parityFor(date) {
  return getISOWeek(date) % 2 === 1 ? "genap" : "ganjil";
}

function minutesOfDay(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function formatAgendaDate(date) {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

function ScheduleList({ date, now, isToday, agenda, teachers }) {
  const day = HARI_LIST[date.getDay()];
  const parity = parityFor(date);
  const rows = agenda?.schedule?.[parity]?.[day]?.filter(Boolean) || [];
  if (rows.length === 0) {
    return <p className="empty-note">Tidak ada jadwal pelajaran untuk hari {day}.</p>;
  }
  const nowInMinutes = now.getHours() * 60 + now.getMinutes();
  const currentIndex = isToday
    ? rows.findIndex(row =>
      row.mulai &&
      row.selesai &&
      minutesOfDay(row.mulai) <= nowInMinutes &&
      nowInMinutes < minutesOfDay(row.selesai)
    )
    : -1;
  const nextIndex = isToday && currentIndex < 0
    ? rows.findIndex(row =>
      row.mulai && minutesOfDay(row.mulai) > nowInMinutes
    )
    : -1;

  return rows.map((row, index) => {
    const isCurrent = index === currentIndex;
    const isNext = index === nextIndex;
    const hasTime = Boolean(row.mulai && row.selesai);
    const isPast = isToday && hasTime && minutesOfDay(row.selesai) <= nowInMinutes;
    const start = hasTime ? minutesOfDay(row.mulai) : 0;
    const end = hasTime ? minutesOfDay(row.selesai) : 0;
    const progress = isCurrent && hasTime
      ? Math.min(100, Math.max(0, ((nowInMinutes - start) / (end - start)) * 100))
      : 0;
    const rowClassName = [
      "agenda-row",
      !hasTime && "agenda-row--text",
      row.istirahat && "agenda-row--break",
      isCurrent && "agenda-row--current",
      isNext && "agenda-row--next",
      isPast && "agenda-row--past",
    ].filter(Boolean).join(" ");

    return (
      <div className={rowClassName} key={`${index}-${row.mulai || row.text || row.mapel}`} aria-current={isCurrent ? "time" : undefined}>
        <span className="agenda-row-marker" aria-hidden="true" />
        {hasTime && (
          <time className="agenda-row-time">
            <span>{row.mulai}</span>
            <span>{row.selesai}</span>
          </time>
        )}
        <div className="agenda-row-content">
          <div className="agenda-row-title">
            <strong>{row.istirahat ? row.label : row.mapel || row.text}</strong>
            {(isCurrent || isNext) && (
              <span className="agenda-row-badge">
                {isCurrent ? row.istirahat ? "Istirahat" : "Berlangsung" : "Berikutnya"}
              </span>
            )}
          </div>
          {!row.istirahat && row.teacherId && (
            <small>{teachers.find(teacher => teacher.id === row.teacherId)?.nama || "Guru belum tersedia"}</small>
          )}
          {isCurrent && hasTime && (
            <>
              <div
                className="agenda-progress"
                role="progressbar"
                aria-label="Progres pelajaran berlangsung"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
              >
                <span style={{ width: `${progress}%` }} />
              </div>
              <small>Sisa {end - nowInMinutes} menit</small>
            </>
          )}
        </div>
      </div>
    );
  });
}

function DutyList({ date, agenda, students }) {
  const day = HARI_LIST[date.getDay()];
  const duties = agenda?.duties?.[day]?.filter(Boolean) || [];
  if (duties.length === 0) return <p className="agenda-empty">Tidak ada jadwal piket untuk hari {day}.</p>;
  return (
    <ul className="duty-list piket-list">
      {duties.map((duty, index) => {
        const name = students.find(student => student.id === duty.studentId)?.nama || duty.text;
        if (!name) return null;
        return (
          <li key={`${duty.studentId || duty.text}-${index}`}>
            <span className="duty-avatar" aria-hidden="true">{initialsOf(name)}</span>
            <span>{name}</span>
          </li>
        );
      })}
    </ul>
  );
}

function AgendaDashboard({ now }) {
  const [dayOffset, setDayOffset] = useState(0);
  const [agenda, setAgenda] = useState(null);
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);
  const [agendaError, setAgendaError] = useState("");
  const date = new Date(now);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      apiRequest("/api/agenda"),
      apiRequest("/api/teachers"),
      apiRequest("/api/cards"),
    ]).then(([agendaResult, teachersResult, studentsResult]) => {
      if (!active) return;
      if (agendaResult.status === "fulfilled" && agendaResult.value.agenda) {
        setAgenda(agendaResult.value.agenda);
      } else {
        setAgendaError("Jadwal kelas belum tersedia.");
      }
      if (teachersResult.status === "fulfilled" && Array.isArray(teachersResult.value.teachers)) {
        setTeachers(teachersResult.value.teachers);
      }
      if (studentsResult.status === "fulfilled" && Array.isArray(studentsResult.value.cards)) {
        setStudents(studentsResult.value.cards);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  date.setDate(date.getDate() + dayOffset);
  const day = HARI_LIST[date.getDay()];
  const parity = parityFor(date);
  const isToday = dayOffset === 0;
  const options = [0, 1].map(offset => {
    const optionDate = new Date(now);
    optionDate.setDate(optionDate.getDate() + offset);
    return { offset, date: optionDate };
  });
  const rows = agenda?.schedule?.[parity]?.[day]?.filter(Boolean) || [];
  const nowInMinutes = now.getHours() * 60 + now.getMinutes();
  const currentRow = isToday
    ? rows.find(row =>
      row.mulai &&
      row.selesai &&
      minutesOfDay(row.mulai) <= nowInMinutes &&
      nowInMinutes < minutesOfDay(row.selesai)
    )
    : null;
  const nextRow = isToday && !currentRow
    ? rows.find(row => row.mulai && minutesOfDay(row.mulai) > nowInMinutes)
    : null;
  const scheduleStatus = rows.length === 0
    ? "Tidak ada jadwal pelajaran"
    : currentRow
      ? currentRow.istirahat ? "Waktu istirahat" : "Pelajaran sedang berlangsung"
      : nextRow ? "Menunggu pelajaran berikutnya" : "Jadwal hari ini selesai";

  return (
    <section className="agenda-dashboard" aria-labelledby="agenda-heading">
      <div className="section-head agenda-heading">
        <div>
          <span className="route-label">AGENDA KELAS</span>
          <h2 id="agenda-heading" tabIndex="-1">Jadwal &amp; piket</h2>
          <p>Rencana belajar dan petugas kelas dalam satu tampilan.</p>
        </div>
        <div className="agenda-day-picker" aria-label="Pilih hari jadwal">
          {options.map(({ offset, date: optionDate }) => (
            <button
              className="agenda-day-button"
              type="button"
              key={offset}
              aria-pressed={dayOffset === offset}
              onClick={() => setDayOffset(offset)}
            >
              <span>{offset === 0 ? "Hari ini" : "Besok"}</span>
              <small>{new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" }).format(optionDate)}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="agenda-layout">
        <section className="agenda-card agenda-card--schedule" aria-labelledby="schedule-heading">
          <header className="agenda-card-header">
            <div>
              <span className="agenda-eyebrow">{formatAgendaDate(date)}</span>
              <h3 id="schedule-heading">Jadwal pelajaran</h3>
            </div>
            <span className="agenda-week">Minggu {parity}</span>
          </header>
          {isToday && (
            <div className={`agenda-status${currentRow ? " agenda-status--active" : ""}`} aria-live="polite">
              <span className="agenda-status-dot" aria-hidden="true" />
              <span>{scheduleStatus}</span>
              <time>{new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit" }).format(now)}</time>
            </div>
          )}
          <div className="agenda-timeline">
            <ScheduleList
              date={date}
              now={now}
              isToday={isToday}
              agenda={agenda}
              teachers={teachers}
            />
          </div>
        </section>

        <section className="agenda-card agenda-card--duty" aria-labelledby="duty-heading">
          <header className="agenda-card-header">
            <div>
              <span className="agenda-eyebrow">{day}</span>
              <h3 id="duty-heading">Petugas piket</h3>
            </div>
            <span className="duty-count">{agenda?.duties?.[day]?.filter(Boolean).length || 0} petugas</span>
          </header>
          <p className="duty-intro">Tim yang bertugas menjaga kelas tetap nyaman.</p>
          {agendaError && <p className="empty-note" role="status">{agendaError}</p>}
          <DutyList date={date} agenda={agenda} students={students} />
        </section>
      </div>
    </section>
  );
}

const icons = {
  users: "M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM21 20v-1.5a4 4 0 0 0-3-3.87M15 4.13a3.5 3.5 0 0 1 0 6.74",
  book: "M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2V4ZM22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7V4Z",
  badge: "M12 3 4 6v5.5c0 4.7 3.2 8.2 8 9.5 4.8-1.3 8-4.8 8-9.5V6l-8-3ZM9 12l2 2 4-4",
  image: "M3 5h18v14H3V5ZM3 16l5-5 4 4 3-3 6 6M8.5 9.5h.01",
  play: "M5 4.5v15l14-7.5-14-7.5Z",
  arrow: "M7 17 17 7M8 7h9v9",
};

function Icon({ name, size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  );
}

const exploreLinks = UI.home.explore;

export function HomePage({ gallerySlug }) {
  const [motivationIndex, setMotivationIndex] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [gallery, setGallery] = useState({ photos: [], status: "loading" });
  const [summary, setSummary] = useState(null);
  const dashboardRef = useRef(null);

  useEffect(() => {
    let active = true;
    apiRequest("/api/gallery")
      .then(payload => {
        if (!Array.isArray(payload?.photos)) {
          throw new Error("Respons galeri tidak valid.");
        }
        const photos = mapGalleryPhotos(payload.photos);
        if (active) setGallery({ photos, status: "ready" });
      })
      .catch(error => {
        console.error("Could not load gallery photos for the home page.", error);
        if (active) setGallery({ photos: [], status: "error" });
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest("/api/dashboard/summary")
      .then(payload => {
        if (active) setSummary(payload);
      })
      .catch(error => {
        console.error("Could not load dashboard statistics.", error);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const dashboard = dashboardRef.current;
    if (!dashboard || typeof window.IntersectionObserver !== "function") return undefined;

    const observer = new window.IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        dashboard.classList.add("is-visible");
        observer.unobserve(dashboard);
      }
    }, { threshold: 0.05, rootMargin: "0px 0px -6% 0px" });

    observer.observe(dashboard);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (MOTIVASI.length < 2) return undefined;
    const timeoutId = window.setTimeout(() => {
      setMotivationIndex(index => (index + 1) % MOTIVASI.length);
    }, 6000);
    return () => window.clearTimeout(timeoutId);
  }, [motivationIndex]);

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const featuredMotivation = MOTIVASI[motivationIndex] || "";

  return (
    <div className="home-unveil">
      <HeroGallery items={gallery.photos} status={gallery.status} gallerySlug={gallerySlug} />

      <HomeSpotlights photos={gallery.photos} status={gallery.status} />

      <section className="dashboard-reveal" id="dashboard" ref={dashboardRef} tabIndex="-1">
        <div className="container">
          <AgendaDashboard now={now} />

          <h2 className="group-title">{UI.home.summaryTitle}</h2>
          <div className="stat-row">
            <div className="stat-item stat-card">
              <span className="stat-icon"><Icon name="users" /></span>
              <div className="stat-body">
                <span className="stat-value">{summary?.students ?? "—"}</span>
                <span className="stat-label">{UI.home.summary.studentLabel}</span>
              </div>
            </div>
            <div className="stat-item stat-card">
              <span className="stat-icon"><Icon name="book" /></span>
              <div className="stat-body">
                <span className="stat-value">{summary?.teachers ?? "—"}</span>
                <span className="stat-label">{UI.home.summary.teacherLabel}</span>
              </div>
            </div>
            <div className="stat-item stat-card">
              <span className="stat-icon"><Icon name="image" /></span>
              <div className="stat-body">
                <span className="stat-value">{summary?.photos ?? "—"}</span>
                <span className="stat-label">Foto galeri</span>
              </div>
            </div>
            <div className="stat-item stat-card">
              <span className="stat-icon"><Icon name="play" /></span>
              <div className="stat-body">
                <span className="stat-value">{summary?.videos ?? "—"}</span>
                <span className="stat-label">Video</span>
              </div>
            </div>
            <div className="stat-item stat-card stat-item--homeroom">
              <span className="stat-icon"><Icon name="badge" /></span>
              <div className="stat-body">
                <span className="stat-value stat-value--name">{SITE.waliKelas}</span>
                <span className="stat-label">{UI.home.summary.homeroomLabel}</span>
              </div>
            </div>
          </div>

          <h2 className="group-title">{UI.home.exploreTitle}</h2>
          <nav className="explore-grid" aria-label={UI.home.exploreAriaLabel}>
            {exploreLinks.map(({ href, title, text, icon }) => (
              <a className="explore-card" href={href} key={href}>
                <span className="explore-icon"><Icon name={icon} /></span>
                <div className="explore-text">
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
                <span className="explore-arrow"><Icon name="arrow" size={18} /></span>
              </a>
            ))}
          </nav>

          <h2 className="group-title">{UI.home.motivationTitle}</h2>
          <section className="home-motivation" aria-label={UI.home.motivationAriaLabel}>
            <svg className="motivation-mark" width="96" height="96" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M9.6 6C6.5 7 4 9.8 4 13.6V18h6v-6H7c.1-2 1.2-3.4 3.3-4L9.6 6Zm9 0c-3.1 1-5.6 3.8-5.6 7.6V18h6v-6h-3c.1-2 1.2-3.4 3.3-4L18.6 6Z" />
            </svg>
            <blockquote key={motivationIndex} className="motivation-quote">
              {featuredMotivation}
            </blockquote>
            <div className="motivation-footer">
              <span className="motivation-label">
                Motivasi {motivationIndex + 1} dari {MOTIVASI.length}
              </span>
              <div className="motivation-dots" role="group" aria-label="Pilih motivasi">
                {MOTIVASI.map((_, index) => (
                  <button
                    className="motivation-dot"
                    type="button"
                    key={index}
                    aria-label={`Motivasi ${index + 1}`}
                    aria-current={index === motivationIndex}
                    onClick={() => setMotivationIndex(index)}
                  />
                ))}
              </div>
            </div>
          </section>
        </div>
      </section>
    </div>
  );
}
