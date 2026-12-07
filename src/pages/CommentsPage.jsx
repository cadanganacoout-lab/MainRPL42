import React, { useEffect, useRef, useState } from "react";
import { CommentCard, useCommentFeed } from "../components/Comments.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export function CommentsSection({ chatMode = false }) {
  const feed = useCommentFeed();
  const { user } = useAuth();
  const isMainAdmin = user?.role === "admin" && user?.username === "admin";
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const discussionRef = useRef(null);
  const followLatest = useRef(true);
  const visibleComments = chatMode ? [...feed.comments].reverse() : feed.comments;

  useEffect(() => {
    if (!chatMode || !followLatest.current) return;
    const discussion = discussionRef.current;
    if (discussion) discussion.scrollTop = discussion.scrollHeight;
  }, [chatMode, visibleComments.length]);

  function chooseReply(comment) {
    setReplyTo(comment.parent_id || comment.id);
    document.getElementById("commentInput")?.focus();
  }

  async function submitComment(event) {
    event.preventDefault();
    const content = text.trim();
    if (!content) {
      setNotice("Tulis komentar terlebih dahulu.");
      return;
    }
    if (content.length > 500) {
      setNotice("Komentar maksimal 500 karakter.");
      return;
    }

    try {
      setSubmitting(true);
      setNotice("Mengirim komentar...");
      if (isMainAdmin) await feed.insertAdminComment(content, replyTo);
      else await feed.insertComment(content, replyTo);
      setText("");
      setReplyTo(null);
      setNotice(replyTo !== null
        ? "Balasan terkirim ke ruang diskusi."
        : "Komentar terkirim ke ruang diskusi.");
    } catch (error) {
      setNotice(`Komentar gagal dikirim: ${error.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  const composer = (
    <form
      className={`panel comment-form${chatMode ? " comment-form--chat" : ""}`}
      aria-label={chatMode ? "Kirim pesan chat" : undefined}
      onSubmit={submitComment}
    >
      <label className={chatMode ? "visually-hidden" : undefined} htmlFor="commentInput">
        Tulis komentar
      </label>
      {replyTo !== null && (
        <div className="replying-to">
          <span className="replying-to-label">
            <svg
              className="reply-indicator"
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 4v5a4 4 0 0 0 4 4h7m-4-4 4 4-4 4" />
            </svg>
            Membalas komentar #{replyTo}
          </span>
          <button className="reply-cancel" type="button" onClick={() => setReplyTo(null)}>
            Batal
          </button>
        </div>
      )}
      {chatMode ? (
        <div className="chat-composer-row">
          <button
            className="comment-submit chat-send"
            type="submit"
            aria-label={submitting ? "Mengirim pesan" : "Kirim pesan"}
            disabled={!feed.enabled || submitting}
          >
            {submitting ? (
              <span className="chat-send-loading" aria-hidden="true">…</span>
            ) : (
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m22 2-7 20-4-9-9-4Z" />
                <path d="M22 2 11 13" />
              </svg>
            )}
          </button>
          <textarea
            id="commentInput"
            name="comment"
            maxLength={500}
            rows={1}
            required
            placeholder="Tulis pesan..."
            enterKeyHint="send"
            value={text}
            onChange={event => setText(event.target.value)}
          />
        </div>
      ) : (
        <>
          <textarea
            id="commentInput"
            name="comment"
            maxLength={500}
            rows={3}
            required
            placeholder="Tulis pesan yang sopan untuk kelas..."
            enterKeyHint="send"
            value={text}
            onChange={event => setText(event.target.value)}
          />
          <div className="comment-form-footer">
            <span className={text.length > 450 ? "is-near" : undefined}>{text.length}/500</span>
            <button className="comment-submit" type="submit" disabled={!feed.enabled || submitting}>
              {submitting
                ? "Mengirim..."
                : isMainAdmin
                  ? replyTo !== null ? "Kirim balasan sebagai admin" : "Kirim sebagai admin"
                  : replyTo !== null ? "Kirim balasan" : "Kirim anonim"}
            </button>
          </div>
        </>
      )}
      {chatMode && (
        <div className="comment-form-footer visually-hidden">
          <span className={text.length > 450 ? "is-near" : undefined}>{text.length}/500</span>
        </div>
      )}
      <p
        className={`comment-notice${/gagal|terlebih dahulu|maksimal/i.test(notice) ? " is-error" : ""}`}
        role="status"
        aria-live="polite"
      >
        {notice}
      </p>
    </form>
  );
  const messagePanel = (
    <div
      className={`panel comments-panel${chatMode ? " comments-panel--chat" : ""}`}
      role={chatMode ? "region" : undefined}
      aria-labelledby={chatMode ? "chat-messages-title" : undefined}
    >
      {chatMode ? (
        <h3 className="visually-hidden" id="chat-messages-title">Pesan chat</h3>
      ) : (
        <div className="panel-head">
          <h3>Semua Komentar</h3>
          <span className={`filetag feed-status${feed.status.startsWith("Terhubung") ? " is-online" : ""}`}>{feed.status}</span>
        </div>
      )}
      <div
        ref={discussionRef}
        className={`discussion-scroll${chatMode ? " discussion-scroll--chat" : ""}`}
        aria-label="Daftar komentar"
        onScroll={event => {
          const area = event.currentTarget;
          if (chatMode) {
            followLatest.current =
              area.scrollHeight - area.clientHeight - area.scrollTop < 80;
            if (area.scrollTop <= 80) feed.loadOlder();
          } else if (area.scrollTop + area.clientHeight >= area.scrollHeight - 100) {
            feed.loadOlder();
          }
        }}
      >
        <div className={`comments-list${chatMode ? " comments-list--chat" : ""}`} aria-live="polite">
          {visibleComments.length ? visibleComments.map(comment => (
            <CommentCard key={comment.id} comment={comment} onReply={chooseReply} />
          )) : (
            <p className="comments-empty">
              {chatMode
                ? feed.enabled
                  ? "Belum ada pesan."
                  : feed.status.startsWith("Gagal")
                    ? "Pesan gagal dimuat. Periksa koneksi lalu muat ulang halaman."
                    : "Memuat pesan..."
                : feed.enabled
                  ? "Belum ada komentar. Jadilah yang pertama berbagi pesan!"
                  : feed.status.startsWith("Gagal")
                    ? "Komentar gagal dimuat. Periksa koneksi lalu muat ulang halaman."
                    : "Menghubungkan ke ruang diskusi..."}
            </p>
          )}
        </div>
        <div className={`comments-pagination${chatMode ? " comments-pagination--chat" : ""}`}>
          <button
            className="comment-submit"
            type="button"
            hidden={!feed.hasOlder}
            disabled={feed.loadingOlder}
            onClick={feed.loadOlder}
          >
            {feed.loadingOlder ? "Memuat..." : "Muat komentar sebelumnya"}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <section
      className={`container home-discussion${chatMode ? " home-discussion--chat" : ""}`}
      id={chatMode ? undefined : "diskusi"}
      aria-labelledby={chatMode ? "chat-comments-title" : "comments-title"}
    >
      {chatMode ? (
        <h2 className="visually-hidden" id="chat-comments-title">Chat kelas</h2>
      ) : (
        <div className="section-head discussion-heading">
          <div>
            <span className="route-label">ruang kelas</span>
            <h2 id="comments-title">Ruang Diskusi</h2>
            <p>Berbagi kabar dan ide secara anonim. Admin utama tampil dengan nama akun. Jangan bagikan informasi pribadi.</p>
          </div>
        </div>
      )}
      <div className={`comments-layout comments-layout--home${chatMode ? " comments-layout--chat" : ""}`}>
        {chatMode ? messagePanel : composer}
        {chatMode ? composer : messagePanel}
      </div>
    </section>
  );
}

export function CommentsPage() {
  return (
    <>
      <section className="container page-hero">
        <span className="route-label">/komentar</span>
        <h1>Ruang Diskusi</h1>
      </section>
      <CommentsSection />
    </>
  );
}
