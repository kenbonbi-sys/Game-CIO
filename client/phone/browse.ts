// Browse screens before entering the cinema:
// 1. Home (`v-home`): clean single-card featured movie landing screen
// 2. Detail (`v-detail`): full movie info, synopsis, toon cast & crew, stills/trailer, discussions & movie news, "Mua vé" CTA.
import { Pen, bodyFront } from "../engine/toon";
import { esc } from "../common/net";
import {
  MOVIE,
  CAST_AND_CREW,
  MEDIA_ITEMS,
  INITIAL_DISCUSSIONS,
  MOVIE_NEWS,
  type DiscussionPost,
  type MovieNewsItem,
  type CastMember,
} from "./movieData";

const PREFS_KEY = "f38cinema.browse.v1";
type BrowsePrefs = {
  wanted?: boolean;
  likedIds?: string[];
  userPosts?: DiscussionPost[];
  userReplies?: Record<string, { author: string; text: string; time: string }[]>;
};

const prefs: BrowsePrefs = (() => {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
  } catch {
    return {};
  }
})();
const savePrefs = () => {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch { /* ignore */ }
};

type TheaterInfo = {
  seatsTaken?: number;
  seatCount?: number;
  playersCount?: number;
  phase?: string;
};

let theaterInfo: TheaterInfo = { seatsTaken: 0, seatCount: 25, playersCount: 0, phase: "lobby" };
let filterTab: "all" | "discuss" | "news" = "all";
let showAllPosts = false;
let synopsisOpen = false;
let openReplyPostId: string | null = null;
let lightboxIdx = -1;
let initialized = false;
let onBuyCallback: () => void = () => {};
let onGoHomeCallback: () => void = () => {};
let onGoDetailCallback: () => void = () => {};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function todayLabel(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function fmtNum(n: number): string {
  return n.toLocaleString("vi-VN");
}

function allDiscussions(): DiscussionPost[] {
  const liked = new Set(prefs.likedIds ?? []);
  const extraReplies = prefs.userReplies ?? {};
  const list = [...(prefs.userPosts ?? []), ...INITIAL_DISCUSSIONS];
  return list.map((p) => {
    const isLiked = liked.has(p.id);
    return {
      ...p,
      liked: isLiked,
      likes: p.likes + (isLiked ? 1 : 0),
      replies: [...p.replies, ...(extraReplies[p.id] ?? [])],
    };
  });
}

function drawCastPortrait(cv: HTMLCanvasElement, member: CastMember) {
  const g = cv.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height);
  if (!member.outfit) return;
  // Close-up head & shoulders framing in toon design space (600x1000)
  const box = { x: 115, y: 120, w: 370, h: 455 };
  const k = Math.min(cv.width / box.w, cv.height / box.h);
  const ox = (cv.width - box.w * k) / 2 - box.x * k;
  const oy = (cv.height - box.h * k) / 2 - box.y * k;
  g.setTransform(k, 0, 0, k, ox, oy);
  bodyFront(new Pen(g), member.outfit, {
    mode: "stand",
    expr: member.expr,
    seed: member.seed,
    arms: member.id === "vy" ? "present" : "hang",
  });
  g.setTransform(1, 0, 0, 1, 0, 0);
}

function drawMiniAvatar(cv: HTMLCanvasElement, member: CastMember) {
  const g = cv.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height);
  if (!member.outfit) return;
  const box = { x: 145, y: 145, w: 310, h: 310 };
  const k = Math.min(cv.width / box.w, cv.height / box.h);
  const ox = (cv.width - box.w * k) / 2 - box.x * k;
  const oy = (cv.height - box.h * k) / 2 - box.y * k;
  g.setTransform(k, 0, 0, k, ox, oy);
  bodyFront(new Pen(g), member.outfit, { mode: "stand", expr: member.expr, seed: member.seed });
  g.setTransform(1, 0, 0, 1, 0, 0);
}

/** Refresh live seat count from /api/info without requiring auth */
export async function refreshTheaterInfo() {
  try {
    const r = await fetch("/api/info", { cache: "no-store" });
    if (!r.ok) return;
    const d = await r.json();
    if (typeof d.seatCount === "number") {
      theaterInfo = {
        seatsTaken: d.seatsTaken ?? 0,
        seatCount: d.seatCount ?? 25,
        playersCount: d.playersCount ?? 0,
        phase: d.phase ?? "lobby",
      };
      updateLiveCounts();
    }
  } catch { /* offline fallback keeps defaults */ }
}

function updateLiveCounts() {
  const taken = theaterInfo.seatsTaken ?? 0;
  const total = theaterInfo.seatCount ?? 25;
  const free = Math.max(0, total - taken);

  const homeSeatEl = $("home-live-seats");
  if (homeSeatEl) {
    homeSeatEl.textContent =
      theaterInfo.phase && theaterInfo.phase !== "lobby"
        ? `Phòng 01 · Đang diễn ra (${taken}/${total} ghế)`
        : `Phòng 01 · Còn ${free}/${total} ghế trống`;
  }

  const statJoined = $("d-stat-joined");
  const statFree = $("d-stat-free");
  const statRoom = $("d-stat-room");
  if (statRoom) statRoom.textContent = "01";
  if (statJoined) statJoined.textContent = String(taken).padStart(2, "0");
  if (statFree) statFree.textContent = String(free).padStart(2, "0");
}

function updateWantUI() {
  const wanted = !!prefs.wanted;
  const count = MOVIE.baseWantCount + (wanted ? 1 : 0);
  const btn = $("d-want");
  if (btn) {
    btn.classList.toggle("on", wanted);
    btn.innerHTML = wanted
      ? `<span class="ico">♥</span><span>Đã thích</span>`
      : `<span class="ico">♡</span><span>Muốn xem</span>`;
  }
  const countEl = $("d-want-count");
  if (countEl) countEl.textContent = fmtNum(count);
}

function renderSynopsis() {
  const body = $("d-synopsis");
  if (!body) return;
  if (synopsisOpen) {
    body.innerHTML = `<p class="d-tagline">${esc(MOVIE.tagline)}</p>
      <p>${esc(MOVIE.synopsisShort)}</p>
      <p>${esc(MOVIE.synopsisMore)} <button type="button" class="d-more" id="d-more-btn">Thu gọn</button></p>`;
  } else {
    body.innerHTML = `<p class="d-tagline">${esc(MOVIE.tagline)}</p>
      <p>${esc(MOVIE.synopsisShort)} <button type="button" class="d-more" id="d-more-btn">Xem thêm</button></p>`;
  }
  $("d-more-btn")?.addEventListener("click", () => {
    synopsisOpen = !synopsisOpen;
    renderSynopsis();
  });
}

function renderCast() {
  const wrap = $("d-cast");
  if (!wrap) return;
  wrap.innerHTML = CAST_AND_CREW.map(
    (m) => `<div class="cast-card">
      <div class="cast-pic" style="background:${m.bg}">
        ${
          m.outfit
            ? `<canvas class="cast-cv" width="204" height="252" data-cast="${m.id}"></canvas>`
            : `<div class="cast-crew-icon"><span>${m.crewBadge ?? "🎬"}</span><small>CIO STUDIO</small></div>`
        }
      </div>
      <div class="cast-name">${esc(m.name)}</div>
      <div class="cast-role">${esc(m.actor)}</div>
    </div>`,
  ).join("");

  for (const cv of wrap.querySelectorAll<HTMLCanvasElement>("canvas.cast-cv")) {
    const member = CAST_AND_CREW.find((x) => x.id === cv.dataset.cast);
    if (member) drawCastPortrait(cv, member);
  }

  // Stacked mini-avatars inside the rating card
  const avWrap = $("d-want-avatars");
  if (avWrap) {
    const featured = CAST_AND_CREW.slice(0, 5);
    avWrap.innerHTML = featured
      .map((m) => `<span class="mini-av" style="background:${m.bg}"><canvas width="64" height="64" data-av="${m.id}"></canvas></span>`)
      .join("");
    for (const cv of avWrap.querySelectorAll<HTMLCanvasElement>("canvas[data-av]")) {
      const member = featured.find((x) => x.id === cv.dataset.av);
      if (member) drawMiniAvatar(cv, member);
    }
  }
}

function renderMedia() {
  const wrap = $("d-media");
  if (!wrap) return;
  wrap.innerHTML = MEDIA_ITEMS.map((item, idx) => {
    if (item.kind === "video") {
      return `<button type="button" class="media-card is-video" data-media-idx="${idx}">
        <img src="${item.thumb}" alt="${esc(item.title)}" loading="lazy">
        <span class="media-play" aria-hidden="true">▶</span>
        <span class="media-tag">Trailer</span>
        ${item.duration ? `<span class="media-dur">${esc(item.duration)}</span>` : ""}
      </button>`;
    }
    return `<button type="button" class="media-card" data-media-idx="${idx}">
      <img src="${item.thumb}" alt="${esc(item.title)}" loading="lazy">
      <span class="media-cap">${esc(item.title)}</span>
    </button>`;
  }).join("");
}

function renderCommunity() {
  const posts = allDiscussions();
  const totalCount = posts.length + MOVIE_NEWS.length;
  const countEl = $("d-comm-count");
  if (countEl) countEl.textContent = `(${totalCount})`;

  const seeAllBtn = $("d-see-all");
  if (seeAllBtn) seeAllBtn.textContent = showAllPosts ? "Thu gọn" : "Xem tất cả";

  // Update filter pills
  document.querySelectorAll<HTMLButtonElement>("[data-cfilter]").forEach((b) => {
    b.classList.toggle("on", b.dataset.cfilter === filterTab);
  });

  const postWrap = $("d-posts");
  const newsWrap = $("d-news");

  // Discussions
  if (filterTab === "news") {
    postWrap.innerHTML = "";
    postWrap.style.display = "none";
  } else {
    postWrap.style.display = "";
    postWrap.classList.toggle("expanded", showAllPosts || filterTab === "discuss");
    postWrap.innerHTML = posts
      .map((p) => {
        const replyCount = p.replies.length;
        const isRepOpen = openReplyPostId === p.id;
        return `<article class="post-card" data-pid="${p.id}">
          <div class="post-head">
            <span class="post-av" style="background:${p.avatarBg}">${esc(p.initials)}</span>
            <div class="post-meta">
              <div class="post-author"><b>${esc(p.author)}</b> <span class="post-arrow">▸</span> <span class="post-comm">${esc(p.community)}</span></div>
              <div class="post-time">${esc(p.time)} · 🌐</div>
            </div>
          </div>
          <p class="post-text">${esc(p.text)}</p>
          <div class="post-movie-pill">🎬 ${esc(MOVIE.title)} · ${esc(MOVIE.badge)}</div>
          <div class="post-stat">${p.likes > 0 ? `${p.likes} lượt thích` : "Trở thành người đầu tiên tương tác"}${replyCount > 0 ? ` · ${replyCount} bình luận` : ""}</div>
          <div class="post-actions">
            <button type="button" class="post-act${p.liked ? " on" : ""}" data-like="${p.id}">${p.liked ? "👍 Đã thích" : "👍 Thích"}</button>
            <button type="button" class="post-act${isRepOpen ? " on" : ""}" data-reply-toggle="${p.id}">💬 Bình luận</button>
          </div>
          ${
            isRepOpen
              ? `<div class="post-replies">
                  ${p.replies
                    .map((r) => `<div class="reply-row"><b>${esc(r.author)}</b> ${esc(r.text)} <span>${esc(r.time)}</span></div>`)
                    .join("")}
                  <form class="reply-form" data-reply-form="${p.id}">
                    <input type="text" maxlength="160" placeholder="Viết bình luận..." required>
                    <button type="submit">Gửi</button>
                  </form>
                </div>`
              : ""
          }
        </article>`;
      })
      .join("");
  }

  // Movie News
  if (filterTab === "discuss") {
    newsWrap.innerHTML = "";
    newsWrap.style.display = "none";
  } else {
    newsWrap.style.display = "";
    newsWrap.innerHTML = `<div class="news-subhead">Tin tức phim</div>` +
      MOVIE_NEWS.map(
        (n) => `<button type="button" class="news-card" data-news="${n.id}">
          <div class="news-body">
            <span class="news-badge">${esc(n.badge)}</span>
            <h4>${esc(n.title)}</h4>
            <p>${esc(n.summary)}</p>
            <div class="news-foot">${esc(n.date)} · ${esc(n.readTime)}</div>
          </div>
          <img class="news-thumb" src="${n.thumb}" alt="${esc(n.title)}" loading="lazy">
        </button>`,
      ).join("");
  }
}

// ---------------------------------------------------------------- modals (Trailer, Photo Lightbox, News Reader)
const TRAILER_END_SEC = 26.5;
let trailerEndingShown = false;

function openTrailerModal() {
  const modal = $("m-trailer");
  const vid = $<HTMLVideoElement>("trailer-vid");
  const endOverlay = $("trailer-end");
  trailerEndingShown = false;
  endOverlay.classList.add("hidden");
  modal.classList.add("on");
  document.body.style.overflow = "hidden";
  if (!vid.src) vid.src = MEDIA_ITEMS[0].src;
  vid.currentTime = 0;
  vid.play().catch(() => {});
}

function closeTrailerModal() {
  const modal = $("m-trailer");
  const vid = $<HTMLVideoElement>("trailer-vid");
  vid.pause();
  modal.classList.remove("on");
  document.body.style.overflow = "";
}

function openLightbox(idx: number) {
  const images = MEDIA_ITEMS.filter((m) => m.kind === "image");
  if (!images.length) return;
  lightboxIdx = ((idx % images.length) + images.length) % images.length;
  const cur = images[lightboxIdx];
  $<HTMLImageElement>("lb-img").src = cur.src;
  $("lb-cap").textContent = cur.title;
  $("lb-pos").textContent = `${lightboxIdx + 1} / ${images.length}`;
  $("m-lightbox").classList.add("on");
  document.body.style.overflow = "hidden";
}

function closeLightbox() {
  $("m-lightbox").classList.remove("on");
  document.body.style.overflow = "";
}

function openNewsModal(news: MovieNewsItem) {
  $("news-modal-badge").textContent = news.badge;
  $("news-modal-title").textContent = news.title;
  $("news-modal-meta").textContent = `${news.date} · ${news.readTime}`;
  $<HTMLImageElement>("news-modal-img").src = news.thumb;
  $("news-modal-body").innerHTML = news.body.map((p) => `<p>${esc(p)}</p>`).join("");
  $("m-news").classList.add("on");
  document.body.style.overflow = "hidden";
}

function closeNewsModal() {
  $("m-news").classList.remove("on");
  document.body.style.overflow = "";
}

export function closeAllBrowseModals() {
  if ($("m-trailer")?.classList.contains("on")) closeTrailerModal();
  if ($("m-lightbox")?.classList.contains("on")) closeLightbox();
  if ($("m-news")?.classList.contains("on")) closeNewsModal();
}

export function initBrowse(cbs: { onOpenDetail: () => void; onBackHome: () => void; onBuyTicket: () => void }) {
  onGoDetailCallback = cbs.onOpenDetail;
  onGoHomeCallback = cbs.onBackHome;
  onBuyCallback = cbs.onBuyTicket;

  if (initialized) {
    refreshTheaterInfo();
    return;
  }
  initialized = true;

  // Populate static dates & initial content
  const relEl = $("d-release");
  if (relEl) relEl.textContent = todayLabel();

  updateWantUI();
  renderSynopsis();
  renderCast();
  renderMedia();
  renderCommunity();
  updateLiveCounts();
  refreshTheaterInfo();

  // Home -> Detail (tap movie card)
  $("home-movie-card")?.addEventListener("click", () => onGoDetailCallback());

  // Detail top nav -> Back to Home
  $("d-back")?.addEventListener("click", () => onGoHomeCallback());
  $("d-home-btn")?.addEventListener("click", () => onGoHomeCallback());

  // Detail -> Buy Ticket (goes to character customization!)
  $("d-buy")?.addEventListener("click", () => {
    closeAllBrowseModals();
    onBuyCallback();
  });

  // Want to watch toggle
  $("d-want")?.addEventListener("click", () => {
    prefs.wanted = !prefs.wanted;
    savePrefs();
    updateWantUI();
    navigator.vibrate?.(18);
  });

  // Trailer button & modal
  $("d-trailer")?.addEventListener("click", () => openTrailerModal());
  $("d-poster-thumb")?.addEventListener("click", () => openTrailerModal());
  $("trailer-close")?.addEventListener("click", () => closeTrailerModal());
  $("m-trailer")?.addEventListener("click", (e) => {
    if (e.target === $("m-trailer")) closeTrailerModal();
  });
  $("trailer-buy")?.addEventListener("click", () => {
    closeTrailerModal();
    onBuyCallback();
  });
  $("trailer-replay")?.addEventListener("click", () => {
    const vid = $<HTMLVideoElement>("trailer-vid");
    trailerEndingShown = false;
    $("trailer-end").classList.add("hidden");
    vid.currentTime = 0;
    vid.play().catch(() => {});
  });
  $<HTMLVideoElement>("trailer-vid")?.addEventListener("timeupdate", (e) => {
    const vid = e.currentTarget as HTMLVideoElement;
    if (vid.currentTime >= TRAILER_END_SEC && !trailerEndingShown) {
      trailerEndingShown = true;
      vid.pause();
      $("trailer-end").classList.remove("hidden");
    }
  });

  // Media gallery clicks (Trailer or Stills)
  $("d-media")?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-media-idx]");
    if (!btn) return;
    const idx = Number(btn.dataset.mediaIdx);
    const item = MEDIA_ITEMS[idx];
    if (!item) return;
    if (item.kind === "video") openTrailerModal();
    else {
      const imgIdx = MEDIA_ITEMS.filter((m) => m.kind === "image").findIndex((m) => m.id === item.id);
      openLightbox(imgIdx);
    }
  });

  // Lightbox controls
  $("lb-close")?.addEventListener("click", () => closeLightbox());
  $("lb-prev")?.addEventListener("click", () => openLightbox(lightboxIdx - 1));
  $("lb-next")?.addEventListener("click", () => openLightbox(lightboxIdx + 1));
  $("m-lightbox")?.addEventListener("click", (e) => {
    if (e.target === $("m-lightbox")) closeLightbox();
  });

  // Discussion filter & see all
  $("d-see-all")?.addEventListener("click", () => {
    showAllPosts = !showAllPosts;
    renderCommunity();
  });
  document.querySelectorAll<HTMLButtonElement>("[data-cfilter]").forEach((b) => {
    b.addEventListener("click", () => {
      filterTab = b.dataset.cfilter as any;
      renderCommunity();
    });
  });

  // Post composer
  $<HTMLFormElement>("d-compose")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const inp = $<HTMLInputElement>("d-compose-input");
    const text = inp.value.trim();
    if (!text) return;
    const post: DiscussionPost = {
      id: "u_" + Date.now(),
      author: "Bạn",
      initials: "BẠN",
      avatarBg: "#fce7f3",
      community: "Cộng Đồng CIO Team Day",
      time: "Vừa xong",
      text,
      likes: 0,
      replies: [],
      isUser: true,
    };
    prefs.userPosts = [post, ...(prefs.userPosts ?? [])].slice(0, 15);
    savePrefs();
    inp.value = "";
    inp.blur();
    if (filterTab === "news") filterTab = "all";
    renderCommunity();
  });

  // Post like & reply interactions
  $("d-posts")?.addEventListener("click", (e) => {
    const likeBtn = (e.target as HTMLElement).closest<HTMLElement>("[data-like]");
    if (likeBtn) {
      const pid = likeBtn.dataset.like!;
      const list = new Set(prefs.likedIds ?? []);
      if (list.has(pid)) list.delete(pid);
      else list.add(pid);
      prefs.likedIds = [...list];
      savePrefs();
      renderCommunity();
      return;
    }
    const repBtn = (e.target as HTMLElement).closest<HTMLElement>("[data-reply-toggle]");
    if (repBtn) {
      const pid = repBtn.dataset.replyToggle!;
      openReplyPostId = openReplyPostId === pid ? null : pid;
      renderCommunity();
    }
  });
  $("d-posts")?.addEventListener("submit", (e) => {
    const form = (e.target as HTMLElement).closest<HTMLFormElement>("[data-reply-form]");
    if (!form) return;
    e.preventDefault();
    const pid = form.dataset.replyForm!;
    const inp = form.querySelector("input")!;
    const text = inp.value.trim();
    if (!text) return;
    prefs.userReplies = prefs.userReplies ?? {};
    prefs.userReplies[pid] = [...(prefs.userReplies[pid] ?? []), { author: "Bạn", text, time: "Vừa xong" }];
    savePrefs();
    renderCommunity();
  });

  // Movie news reader modal
  $("d-news")?.addEventListener("click", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>("[data-news]");
    if (!card) return;
    const item = MOVIE_NEWS.find((n) => n.id === card.dataset.news);
    if (item) openNewsModal(item);
  });
  $("news-close")?.addEventListener("click", () => closeNewsModal());
  $("news-buy")?.addEventListener("click", () => {
    closeNewsModal();
    onBuyCallback();
  });
  $("m-news")?.addEventListener("click", (e) => {
    if (e.target === $("m-news")) closeNewsModal();
  });
}
