import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../lib/api.js";

const EMOJIS = ["👍", "❤️", "😂", "🥰", "😮", "😢", "🎉", "🔥", "🙏", "👏", "🤔", "✅"];
const THEME_KEY = "xirpl-chat-theme";
const LOCAL_IDENTITY_KEY = "xirpl-chat-identity";

function readTheme() {
  try {
    return window.localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function dateLabel(value) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(date, today)) return "Hari ini";
  if (sameDay(date, yesterday)) return "Kemarin";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function timeLabel(value) {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value));
}

function motionBehavior() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

function initials(name = "") {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || "").join("").toUpperCase();
}

function avatarColor(id = "") {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return `hsl(${Math.abs(hash) % 360} 42% 42%)`;
}

function ChatAvatar({ message, small = false }) {
  return (
    <span
      className={`chat-avatar${small ? " is-small" : ""}${message.is_admin ? " is-admin" : ""}`}
      style={{ "--chat-avatar-color": message.is_admin ? "#a35a00" : avatarColor(message.anon_id) }}
      aria-hidden="true"
    >
      {initials(message.display_name)}
    </span>
  );
}

function MessageSkeleton() {
  return (
    <div className="chat-skeleton-list" aria-label="Memuat pesan" aria-busy="true">
      {[0, 1, 2, 3].map(index => (
        <div className="chat-skeleton-row" key={index}>
          <span className="chat-skeleton-avatar" />
          <span className="chat-skeleton-copy">
            <i />
            <i />
          </span>
        </div>
      ))}
    </div>
  );
}

function ChatMessage({
  message,
  previous,
  me,
  onReply,
  onReact,
  onEdit,
  onDelete,
  onReport,
  onJump,
  onCopy,
  highlighted,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [reportText, setReportText] = useState("");
  const [reporting, setReporting] = useState(false);
  const isContinuation =
    previous &&
    previous.anon_id === message.anon_id &&
    previous.is_admin === message.is_admin &&
    new Date(message.created_at) - new Date(previous.created_at) < 5 * 60 * 1000;
  const owns = !me?.isAdmin && !message.deleted_at && !message.is_admin && message.anon_id === me?.anonId;
  const canDelete = owns || Boolean(me?.isAdmin);

  async function submitReport(event) {
    event.preventDefault();
    await onReport(message.id, reportText.trim());
    setReportText("");
    setReporting(false);
    setMenuOpen(false);
  }

  return (
    <article
      className={`chat-message${isContinuation ? " is-continuation" : ""}${highlighted ? " is-highlighted" : ""}`}
      id={`chat-message-${message.id}`}
      data-message-id={message.id}
    >
      <div className="chat-message-avatar">
        {!isContinuation && <ChatAvatar message={message} />}
      </div>
      <div className="chat-message-body">
        {!isContinuation && (
          <div className="chat-message-meta">
            <strong>{message.display_name}</strong>
            {message.is_admin && <span className="chat-admin-badge">Admin utama</span>}
            <time dateTime={message.created_at}>{timeLabel(message.created_at)}</time>
          </div>
        )}
        {message.reply_to && (
          <button className="chat-reply-quote" type="button" onClick={() => onJump(message.reply_to.id)}>
            <ChatAvatar message={message.reply_to} small />
            <strong>{message.reply_to.display_name}</strong>
            <span>{message.reply_to.deleted_at ? "Pesan dihapus" : message.reply_to.text}</span>
          </button>
        )}
        <div className={`chat-message-text${message.deleted_at ? " is-deleted" : ""}`}>
          {message.deleted_at ? "Pesan ini telah dihapus." : message.text}
          {message.edited_at && !message.deleted_at && <span className="chat-edited"> (diedit)</span>}
        </div>
        {!message.deleted_at && (
          <>
            {message.reactions?.length > 0 && (
              <div className="chat-reactions" aria-label="Reaksi">
                {message.reactions.map(reaction => (
                  <button
                    className={`chat-reaction${reaction.reacted ? " is-reacted" : ""}`}
                    type="button"
                    key={reaction.emoji}
                    aria-label={`${reaction.emoji}, ${reaction.count} reaksi${reaction.reacted ? ", hapus reaksi" : ", beri reaksi"}`}
                    aria-pressed={reaction.reacted}
                    onClick={() => onReact(message.id, reaction.emoji)}
                  >
                    <span aria-hidden="true">{reaction.emoji}</span> {reaction.count}
                  </button>
                ))}
              </div>
            )}
            <div className={`chat-message-actions${menuOpen ? " is-open" : ""}`}>
              <button type="button" aria-label="Buka aksi pesan" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>⋯</button>
              {menuOpen && (
                <div className="chat-action-menu">
                  <button type="button" onClick={() => { onReply(message); setMenuOpen(false); }}>Balas</button>
                  <button type="button" onClick={() => setEmojiOpen(value => !value)}>Reaksi</button>
                  <button type="button" onClick={() => { onCopy(message.text); setMenuOpen(false); }}>Salin teks</button>
                  {!me?.isAdmin && <button type="button" onClick={() => { setMenuOpen(false); setReportText(""); setReporting(true); }}>Laporkan</button>}
                  {owns && <button type="button" onClick={() => { onEdit(message); setMenuOpen(false); }}>Edit</button>}
                  {canDelete && <button type="button" onClick={() => { onDelete(message); setMenuOpen(false); }}>Hapus</button>}
                </div>
              )}
              {emojiOpen && (
                <div className="chat-emoji-picker chat-emoji-picker--message" aria-label="Pilih reaksi">
                  {EMOJIS.map(emoji => (
                    <button type="button" key={emoji} aria-label={`Beri reaksi ${emoji}`} onClick={() => { onReact(message.id, emoji); setEmojiOpen(false); }}>
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {reporting && (
              <form className="chat-report-form" onSubmit={submitReport}>
                <label htmlFor={`report-${message.id}`}>Alasan laporan</label>
                <input id={`report-${message.id}`} maxLength={280} required value={reportText} onChange={event => setReportText(event.target.value)} />
                <button type="submit">Kirim laporan</button>
                <button type="button" onClick={() => setReporting(false)}>Batal</button>
              </form>
            )}
          </>
        )}
      </div>
    </article>
  );
}

export function ChatPage() {
  const [theme, setTheme] = useState(readTheme);
  const [identity, setIdentity] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [connection, setConnection] = useState("Menghubungkan…");
  const [onlineCount, setOnlineCount] = useState(0);
  const [typingNames, setTypingNames] = useState([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const [slowRemaining, setSlowRemaining] = useState(0);
  const [newMessages, setNewMessages] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [highlighted, setHighlighted] = useState("");
  const [nameDialog, setNameDialog] = useState(false);
  const [newName, setNewName] = useState("");
  const [nameError, setNameError] = useState("");
  const [oldestCursor, setOldestCursor] = useState(null);
  const [adminPanel, setAdminPanel] = useState(false);
  const [adminSettings, setAdminSettings] = useState(null);
  const [adminReports, setAdminReports] = useState([]);
  const [chatEnabled, setChatEnabled] = useState(true);
  const [slowModeSeconds, setSlowModeSeconds] = useState(10);
  const [adminWords, setAdminWords] = useState("");
  const [adminError, setAdminError] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);
  const messagesRef = useRef([]);
  const scrollRef = useRef(null);
  const channelRef = useRef(null);
  const typingTimers = useRef(new Map());
  const textareaRef = useRef(null);
  const nameInputRef = useRef(null);
  const wasAtBottom = useRef(true);
  const slowUntil = useRef(0);

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Theme remains active for this page view if storage is unavailable.
    }
  }, [theme]);

  const setMessageRows = useCallback(rows => {
    messagesRef.current = rows;
    setMessages(rows);
  }, []);

  const fetchMessages = useCallback(async (before = null) => {
    const query = before ? `?before=${encodeURIComponent(before)}` : "";
    const result = await apiRequest(`/api/chat/messages${query}`);
    return result;
  }, []);

  const loadLatest = useCallback(async ({ initial = false } = {}) => {
    try {
      const result = await fetchMessages();
      const priorIds = new Set(messagesRef.current.map(message => message.id));
      const added = result.messages.filter(message => !priorIds.has(message.id));
      setMessageRows(result.messages);
      setHasMore(result.hasMore);
      setOldestCursor(result.nextCursor || result.messages[0]?.created_at || null);
      setChatEnabled(result.settings.enabled);
      setSlowModeSeconds(result.settings.slowModeSeconds);
      if (!initial && added.length && !wasAtBottom.current) setNewMessages(true);
      return added.length > 0;
    } catch (error) {
      setOffline(true);
      setConnection("Terputus");
      setNotice(error.message);
      return false;
    } finally {
      if (initial) setLoading(false);
    }
  }, [fetchMessages, setMessageRows]);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const result = await apiRequest("/api/chat/session");
        if (!active) return;
        const current = result.session;
        setIdentity(current);
        try {
          localStorage.setItem(LOCAL_IDENTITY_KEY, JSON.stringify({
            anonId: current.anonId,
            displayName: current.displayName,
          }));
        } catch {
          // The server-issued HttpOnly session remains authoritative.
        }
        await loadLatest({ initial: true });
        if (current.isAdmin) {
          const settings = await apiRequest("/api/chat/admin/settings");
          if (active) {
            setAdminSettings(settings.settings);
            setAdminWords(settings.settings.bannedWords.join(", "));
          }
        }
      } catch (error) {
        if (!active) return;
        setOffline(true);
        setLoading(false);
        setNotice(error.message);
      }
    }
    initialize();
    return () => { active = false; };
  }, [loadLatest]);

  useEffect(() => {
    if (!offline || identity) return undefined;
    const timer = window.setInterval(async () => {
      try {
        const result = await apiRequest("/api/chat/session");
        setIdentity(result.session);
        await loadLatest({ initial: true });
        if (result.session.isAdmin) {
          const settings = await apiRequest("/api/chat/admin/settings");
          setAdminSettings(settings.settings);
          setAdminWords(settings.settings.bannedWords.join(", "));
        }
      } catch {
        // Keep the offline banner visible and retry on the next interval.
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [identity, loadLatest, offline]);

  useEffect(() => {
    if (!identity) return undefined;
    if (!window.supabase?.createClient || !window.SUPABASE_CONFIG?.url) {
      setOffline(true);
      setConnection("Terputus");
      return undefined;
    }
    const client = window.supabase.createClient(
      window.SUPABASE_CONFIG.url,
      window.SUPABASE_CONFIG.anonKey,
    );
    const channel = client.channel("chat-umum", {
      config: { presence: { key: identity.anonId }, broadcast: { self: false } },
    });
    channel
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages" }, async () => {
        const wasBottom = wasAtBottom.current;
        const added = await loadLatest();
        if (added && wasBottom) {
          requestAnimationFrame(() => {
            const area = scrollRef.current;
            if (area) area.scrollTop = area.scrollHeight;
          });
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_reactions" }, () => loadLatest())
      .on("presence", { event: "sync" }, () => {
        setOnlineCount(Object.keys(channel.presenceState()).length);
      })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!payload?.anonId || payload.anonId === identity.anonId) return;
        const { anonId, displayName, typing } = payload;
        const timers = typingTimers.current;
        if (timers.has(anonId)) clearTimeout(timers.get(anonId));
        if (!typing) {
          timers.delete(anonId);
          setTypingNames(current => current.filter(person => person.id !== anonId));
          return;
        }
        setTypingNames(current => {
          const without = current.filter(person => person.id !== anonId);
          return [...without, { id: anonId, name: displayName }].slice(-3);
        });
        timers.set(anonId, setTimeout(() => {
          timers.delete(anonId);
          setTypingNames(current => current.filter(person => person.id !== anonId));
        }, 4500));
      })
      .on("broadcast", { event: "settings" }, ({ payload }) => {
        if (typeof payload?.enabled === "boolean") setChatEnabled(payload.enabled);
        if (Number.isInteger(payload?.slowModeSeconds)) setSlowModeSeconds(payload.slowModeSeconds);
      })
      .subscribe(async status => {
        if (status === "SUBSCRIBED") {
          try {
            await channel.track({ anonId: identity.anonId, displayName: identity.displayName });
            setOffline(false);
            setConnection("Terhubung · chat anonim");
          } catch {
            setOffline(true);
            setConnection("Terputus");
          }
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setOffline(true);
          setConnection("Terputus");
        }
      });
    channelRef.current = channel;
    return () => {
      for (const timer of typingTimers.current.values()) clearTimeout(timer);
      typingTimers.current.clear();
      channelRef.current = null;
      client.removeChannel(channel);
    };
  }, [identity, loadLatest]);

  useEffect(() => {
    if (!slowRemaining) return undefined;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((slowUntil.current - Date.now()) / 1000));
      setSlowRemaining(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [slowRemaining > 0]);

  useEffect(() => {
    if (!nameDialog) return undefined;
    const previousFocus = document.activeElement;
    nameInputRef.current?.focus();
    function trapDialogFocus(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        setNameDialog(false);
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = event.currentTarget;
      const controls = [...dialog.querySelectorAll("button, input")].filter(control => !control.disabled);
      if (!controls.length) return;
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
    const dialog = document.querySelector(".chat-name-dialog");
    dialog?.addEventListener("keydown", trapDialogFocus);
    return () => {
      dialog?.removeEventListener("keydown", trapDialogFocus);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [nameDialog]);

  function scrollToBottom() {
    const area = scrollRef.current;
    if (area) area.scrollTo({ top: area.scrollHeight, behavior: motionBehavior() });
    setNewMessages(false);
    wasAtBottom.current = true;
  }

  useEffect(() => {
    if (!loading) scrollToBottom();
  }, [loading]);

  function handleScroll() {
    const area = scrollRef.current;
    if (!area) return;
    const atBottom = area.scrollHeight - area.scrollTop - area.clientHeight < 90;
    wasAtBottom.current = atBottom;
    if (atBottom) setNewMessages(false);
  }

  async function loadPrevious() {
    if (!oldestCursor || !hasMore) return;
    const area = scrollRef.current;
    const oldHeight = area?.scrollHeight || 0;
    try {
      const result = await fetchMessages(oldestCursor);
      const merged = [...result.messages, ...messagesRef.current];
      const unique = [...new Map(merged.map(message => [message.id, message])).values()];
      setMessageRows(unique);
      setHasMore(result.hasMore);
      setOldestCursor(result.nextCursor || result.messages[0]?.created_at || oldestCursor);
      requestAnimationFrame(() => {
        if (area) area.scrollTop += area.scrollHeight - oldHeight;
      });
    } catch (error) {
      setNotice(error.message);
    }
  }

  function broadcastTyping(value) {
    if (!identity || !channelRef.current) return;
    channelRef.current.send({
      type: "broadcast",
      event: "typing",
      payload: { anonId: identity.anonId, displayName: identity.displayName, typing: value },
    });
  }

  function onTextChange(event) {
    const next = event.target.value.slice(0, 500);
    setText(next);
    event.target.style.height = "auto";
    event.target.style.height = `${Math.min(event.target.scrollHeight, 96)}px`;
    broadcastTyping(Boolean(next.trim()));
  }

  async function submitMessage(event) {
    event.preventDefault();
    const content = text.trim();
    if (!content || sending || slowRemaining > 0) return;
    setSending(true);
    setNotice("");
    try {
      if (editing) {
        await apiRequest(`/api/chat/messages/${encodeURIComponent(editing.id)}`, {
          method: "PATCH",
          body: { text: content },
        });
      } else {
        await apiRequest("/api/chat/messages", {
          method: "POST",
          body: { text: content, reply_to_id: replyTo?.id || null },
        });
        slowUntil.current = Date.now() + slowModeSeconds * 1000;
        setSlowRemaining(slowModeSeconds);
      }
      setText("");
      setReplyTo(null);
      setEditing(null);
      setEmojiOpen(false);
      if (textareaRef.current) textareaRef.current.style.height = "auto";
      broadcastTyping(false);
      await loadLatest();
      requestAnimationFrame(scrollToBottom);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setSending(false);
    }
  }

  function handleComposerKeyDown(event) {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.nativeEvent?.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  async function react(messageId, emoji) {
    try {
      await apiRequest("/api/chat/reactions", { method: "POST", body: { message_id: messageId, emoji } });
      await loadLatest();
    } catch (error) {
      setNotice(error.message);
    }
  }

  function chooseReply(message) {
    setReplyTo(message);
    setEditing(null);
    textareaRef.current?.focus();
  }

  function chooseEdit(message) {
    setEditing(message);
    setReplyTo(null);
    setText(message.text);
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  async function deleteMessage(message) {
    if (!window.confirm("Hapus pesan ini?")) return;
    try {
      await apiRequest(`/api/chat/messages/${encodeURIComponent(message.id)}`, { method: "DELETE" });
      await loadLatest();
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function reportMessage(messageId, reason) {
    if (!reason) {
      setNotice("Isi alasan laporan terlebih dahulu.");
      return;
    }
    try {
      await apiRequest("/api/chat/reports", { method: "POST", body: { message_id: messageId, reason } });
      setNotice("Laporan terkirim. Terima kasih sudah membantu menjaga chat.");
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function copyText(value) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice("Teks pesan disalin.");
    } catch {
      setNotice("Teks tidak dapat disalin di perangkat ini.");
    }
  }

  async function jumpToMessage(id) {
    let rows = messagesRef.current;
    let more = hasMore;
    let cursor = oldestCursor;
    try {
      while (!rows.some(message => message.id === id) && more && cursor) {
        const result = await fetchMessages(cursor);
        rows = [...result.messages, ...rows];
        more = result.hasMore;
        cursor = result.nextCursor;
      }
      if (!rows.some(message => message.id === id)) {
        setNotice("Pesan asli tidak ditemukan di riwayat chat.");
        return;
      }
      setMessageRows(rows);
      setHasMore(more);
      setOldestCursor(cursor || null);
      requestAnimationFrame(() => {
        document.getElementById(`chat-message-${id}`)?.scrollIntoView({ behavior: motionBehavior(), block: "center" });
        setHighlighted(id);
        window.setTimeout(() => setHighlighted(""), 1500);
      });
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function changeName(event) {
    event.preventDefault();
    setNameError("");
    try {
      const result = await apiRequest("/api/chat/session", { method: "PATCH", body: { display_name: newName.trim() } });
      setIdentity(result.session);
      setNameDialog(false);
      setNewName("");
      try {
        localStorage.setItem(LOCAL_IDENTITY_KEY, JSON.stringify({
          anonId: result.session.anonId,
          displayName: result.session.displayName,
        }));
      } catch {
        // The server remains the source of truth for the display name.
      }
      setNotice("Nama samaran berhasil diganti.");
    } catch (error) {
      setNameError(error.message);
    }
  }

  async function saveAdminSettings(event) {
    event.preventDefault();
    setAdminBusy(true);
    setAdminError("");
    try {
      const result = await apiRequest("/api/chat/admin/settings", {
        method: "PATCH",
        body: {
          enabled: adminSettings.enabled,
          slow_mode_seconds: adminSettings.slowModeSeconds,
          banned_words: adminWords.split(",").map(word => word.trim()).filter(Boolean),
        },
      });
      setAdminSettings(result.settings);
      setAdminWords(result.settings.bannedWords.join(", "));
      setChatEnabled(result.settings.enabled);
      setSlowModeSeconds(result.settings.slowModeSeconds);
      channelRef.current?.send({
        type: "broadcast",
        event: "settings",
        payload: {
          enabled: result.settings.enabled,
          slowModeSeconds: result.settings.slowModeSeconds,
        },
      });
      setNotice("Pengaturan chat tersimpan.");
    } catch (error) {
      setAdminError(error.message);
    } finally {
      setAdminBusy(false);
    }

    async function loadAdminReports() {
      try {
        const result = await apiRequest("/api/chat/admin/reports");
        setAdminReports(result.reports);
        setAdminError("");
      } catch (error) {
        setAdminError(error.message);
      }
    }

    async function banReportedUser(reportId) {
      try {
        await apiRequest("/api/chat/admin/ban", {
          method: "POST",
          body: { report_id: reportId, seconds: 24 * 60 * 60 },
        });
        setNotice("Pengguna terkait laporan diblokir selama 24 jam.");
      } catch (error) {
        setAdminError(error.message);
      }
    }
  }

  const groupedMessages = useMemo(() => {
    const groups = [];
    let lastDate = "";
    messages.forEach((message, index) => {
      const label = dateLabel(message.created_at);
      if (label !== lastDate) {
        groups.push({ type: "date", id: `date-${message.id}`, label });
        lastDate = label;
      }
      groups.push({
        type: "message",
        message,
        previous: messages[index - 1],
      });
    });
    return groups;
  }, [messages]);

  return (
    <section className="chat-page" data-chat-theme={theme}>
      <div className="chat-shell">
        <header className="chat-header">
          <div className="chat-heading">
            <span className="chat-channel-mark" aria-hidden="true">#</span>
            <div>
              <h1>umum</h1>
              <p><span className={`chat-connection-dot${offline ? " is-offline" : ""}`} />{connection} <span aria-hidden="true">·</span> {onlineCount} online</p>
            </div>
          </div>
          <div className="chat-header-actions">
            {identity && !identity.isAdmin && (
              <button className="chat-utility-button" type="button" onClick={() => { setNameError(""); setNewName(identity.displayName); setNameDialog(true); }}>Ganti nama samaran</button>
            )}
            {identity?.isAdmin && (
              <button className="chat-utility-button" type="button" onClick={() => {
                setAdminPanel(value => !value);
                if (!adminPanel) loadAdminReports();
              }} aria-expanded={adminPanel}>Moderasi</button>
            )}
            <button
              className="chat-theme-toggle"
              type="button"
              aria-label={theme === "light" ? "Ganti ke tema gelap" : "Ganti ke tema terang"}
              aria-pressed={theme === "dark"}
              onClick={() => setTheme(value => value === "light" ? "dark" : "light")}
            >
              <span aria-hidden="true">{theme === "light" ? "☾" : "☀"}</span>
              <span className="chat-theme-label">{theme === "light" ? "Gelap" : "Terang"}</span>
            </button>
          </div>
        </header>

        {offline && <div className="chat-offline-banner" role="status">Terputus, mencoba menyambung ulang…</div>}
        {adminPanel && adminSettings && (
          <form className="chat-admin-panel" onSubmit={saveAdminSettings}>
            <div className="chat-admin-panel-title">
              <div><strong>Moderasi chat</strong><span>Pengaturan berlaku untuk semua pengunjung.</span></div>
              <button type="button" className="chat-icon-button" aria-label="Tutup moderasi" onClick={() => setAdminPanel(false)}>×</button>
            </div>
            <label className="chat-admin-toggle">
              <input type="checkbox" checked={adminSettings.enabled} onChange={event => setAdminSettings(current => ({ ...current, enabled: event.target.checked }))} />
              Chat aktif
            </label>
            <label htmlFor="chat-slow-mode">Mode lambat (detik)</label>
            <input id="chat-slow-mode" type="number" min="0" max="3600" value={adminSettings.slowModeSeconds} onChange={event => setAdminSettings(current => ({ ...current, slowModeSeconds: Number(event.target.value) }))} />
            <label htmlFor="chat-banned-words">Kata terlarang, pisahkan dengan koma</label>
            <textarea id="chat-banned-words" rows="2" value={adminWords} onChange={event => setAdminWords(event.target.value)} />
            {adminError && <p className="chat-error" role="alert">{adminError}</p>}
            <button className="chat-send-button" type="submit" disabled={adminBusy}>{adminBusy ? "Menyimpan…" : "Simpan pengaturan"}</button>
            <div className="chat-admin-reports">
              <strong>Laporan terbaru</strong>
              {adminReports.length === 0 ? <p>Tidak ada laporan baru.</p> : adminReports.map(report => (
                <article className="chat-admin-report" key={report.id}>
                  <div>
                    <strong>{report.message?.display_name || "Pesan sudah tidak tersedia"}</strong>
                    <p>{report.reason}</p>
                    <blockquote>{report.message?.deleted_at ? "Pesan telah dihapus." : report.message?.text || "Pesan tidak tersedia."}</blockquote>
                  </div>
                  <button className="chat-utility-button" type="button" onClick={() => banReportedUser(report.id)}>Blokir 24 jam</button>
                </article>
              ))}
            </div>
          </form>
        )}

        <div className="chat-main">
          <div className="chat-messages-wrap">
            {hasMore && (
              <button className="chat-load-older" type="button" onClick={loadPrevious}>Muat pesan sebelumnya</button>
            )}
            <div className="chat-message-list" ref={scrollRef} onScroll={handleScroll} role="log" aria-live="polite" aria-relevant="additions text" aria-label="Pesan di channel umum">
              {loading ? <MessageSkeleton /> : messages.length === 0 ? (
                <div className="chat-empty-state">
                  <span aria-hidden="true">#</span>
                  <strong>Belum ada pesan, jadilah yang pertama</strong>
                  <p>Mulai obrolan di channel umum kelas.</p>
                </div>
              ) : groupedMessages.map(item => item.type === "date" ? (
                <div className="chat-date-divider" key={item.id}><span>{item.label}</span></div>
              ) : (
                <ChatMessage
                  key={item.message.id}
                  message={item.message}
                  previous={item.previous}
                  me={identity}
                  onReply={chooseReply}
                  onReact={react}
                  onEdit={chooseEdit}
                  onDelete={deleteMessage}
                  onReport={reportMessage}
                  onJump={jumpToMessage}
                  onCopy={copyText}
                  highlighted={highlighted === item.message.id}
                />
              ))}
            </div>
            {newMessages && <button className="chat-new-messages" type="button" onClick={scrollToBottom}>Pesan baru ↓</button>}
          </div>
          <div className="chat-composer-area">
            <div className="chat-typing" aria-live="polite">
              {typingNames.length > 0 && `${typingNames.map(person => person.name).join(", ")}${typingNames.length === 1 ? " sedang" : " sedang"} mengetik…`}
            </div>
            {replyTo && (
              <div className="chat-compose-context">
                <span>Membalas <strong>{replyTo.display_name}</strong>: {replyTo.text}</span>
                <button type="button" aria-label="Batalkan balasan" onClick={() => setReplyTo(null)}>×</button>
              </div>
            )}
            {editing && (
              <div className="chat-compose-context">
                <span>Mengedit pesan</span>
                <button type="button" aria-label="Batalkan edit" onClick={() => { setEditing(null); setText(""); }}>×</button>
              </div>
            )}
            {emojiOpen && (
              <div className="chat-emoji-picker chat-emoji-picker--composer" aria-label="Pilih emoji">
                {EMOJIS.map(emoji => <button type="button" key={emoji} aria-label={`Masukkan ${emoji}`} onClick={() => { setText(current => `${current}${emoji}`.slice(0, 500)); setEmojiOpen(false); textareaRef.current?.focus(); }}>{emoji}</button>)}
              </div>
            )}
            <form className="chat-composer" onSubmit={submitMessage}>
              <button className="chat-emoji-trigger" type="button" aria-label="Pilih emoji" aria-expanded={emojiOpen} onClick={() => setEmojiOpen(value => !value)}>☺</button>
              <label className="visually-hidden" htmlFor="chat-message-input">Tulis pesan ke #umum</label>
              <textarea
                id="chat-message-input"
                ref={textareaRef}
                rows="1"
                maxLength={500}
                placeholder="Kirim pesan ke #umum"
                value={text}
                onChange={onTextChange}
                onKeyDown={handleComposerKeyDown}
                disabled={!identity || !chatEnabled}
              />
              <div className="chat-composer-footer">
                <span className="chat-char-count">{text.length}/500</span>
                <button className="chat-send-button" type="submit" disabled={!identity || sending || !text.trim() || slowRemaining > 0 || !chatEnabled}>
                  {sending ? "Mengirim…" : editing ? "Simpan" : "Kirim"}
                </button>
              </div>
            </form>
            <div className="chat-status-row">
              <span>{!chatEnabled ? "Chat sedang dinonaktifkan admin" : slowRemaining > 0 ? `Mode lambat · kirim lagi dalam ${slowRemaining} detik` : `Mode lambat · ${slowModeSeconds} detik`}</span>
              {notice && <span className={/gagal|tidak|terputus|isi |maksimal/i.test(notice) ? "chat-notice is-error" : "chat-notice"} role="status" aria-live="polite">{notice}</span>}
            </div>
          </div>
        </div>
      </div>

      {nameDialog && (
        <div className="chat-dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setNameDialog(false); }}>
          <form className="chat-name-dialog" role="dialog" aria-modal="true" aria-labelledby="chat-name-title" onSubmit={changeName}>
            <h2 id="chat-name-title">Ganti nama samaran</h2>
            <p>Nama terlihat oleh semua orang. Gunakan 2–20 karakter dan jangan meniru nama admin.</p>
            <label htmlFor="chat-new-name">Nama samaran</label>
            <input id="chat-new-name" ref={nameInputRef} minLength={2} maxLength={20} required aria-invalid={Boolean(nameError)} aria-describedby={nameError ? "chat-name-error" : undefined} value={newName} onChange={event => setNewName(event.target.value)} />
            {nameError && <p id="chat-name-error" className="chat-error" role="alert">{nameError}</p>}
            <div className="chat-dialog-actions">
              <button className="chat-utility-button" type="button" onClick={() => setNameDialog(false)}>Batal</button>
              <button className="chat-send-button" type="submit">Simpan nama</button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

