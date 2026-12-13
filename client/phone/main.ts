// Phone: Home (featured film) -> Movie Detail -> "Mua vé" -> wardrobe (customize character) -> ticket (enter name)
// -> slow ticket printing -> door check -> seat selection -> live reactions & voting.
import { connect, post, serverNow, fontsReady, esc } from "../common/net";
import { drawAvatar, type Look, type Crop } from "../common/avatar";
import { playGate, gateCaption } from "./cutscene";
import { initBrowse, refreshTheaterInfo, closeAllBrowseModals } from "./browse";
import { EQ_QUOTES } from "./movieData";
import { playTicketPrint } from "./printer";
import { initAlertAudio, triggerVoteAlert, keepScreenAwake } from "./alert";
import {
  cleanLook, randomLook, genderDefaults, GENDERS, SKIN_TONES, HAIR_STYLES, HAIR_COLORS, TOPS, TOP_COLORS, BOTTOMS, BOTTOM_COLORS, SHOE_COLORS,
  BUILDS, ACCESSORIES, GLASSES, FACES, HEAD_SHAPES, optionsFor,
} from "../../shared/looks.js";
import { SEGMENTS, ENDING_KEYS, CHOICES, ROWS, COLS, seatLabel, REACTIONS } from "../../shared/show.js";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const STORE = "f38cinema.v1";
type Saved = { id?: string; token?: string; name?: string; look?: Look; seat?: number | null };
const saved: Saved = (() => { try { return JSON.parse(localStorage.getItem(STORE) || "{}"); } catch { return {}; } })();
const save = () => localStorage.setItem(STORE, JSON.stringify(saved));

let S: any = null; // public show state
let roster: any[] = [];
let me: any = null;
let look: Look = saved.look ? cleanLook(saved.look) : randomLook();
let view = "";
let stream: { close(): void } | null = null;
let lastAlertedVoteAt = 0;

function maybeAlertVote() {
  if (!S || S.phase !== "vote" || !S.vote || S.vote.closed) return;
  const voteAt = Number(S.phaseAt) || 0;
  if (!voteAt || voteAt === lastAlertedVoteAt) return;
  lastAlertedVoteAt = voteAt;
  scrollTo(0, 0);
  triggerVoteAlert();
}

function show(v: string) {
  if (view === "printing" && v !== "printing" && printRun) {
    printRun.cancel();
    printRun = null;
  }
  closeAllBrowseModals();
  view = v;
  const isBrowse = v === "home" || v === "detail";
  document.body.dataset.mode = isBrowse ? "browse" : "cinema";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", isBrowse ? "#ffffff" : "#14121a");
  document.querySelectorAll(".view").forEach((e) => e.classList.toggle("on", e.id === `v-${v}`));
  if (isBrowse) refreshTheaterInfo();
  if (v === "wardrobe") {
    drawMirror(); buildTab(); buildGender();
    const joined = !!saved.id;
    $("wback").style.display = joined ? "none" : "";
    $("welcome").style.display = joined ? "none" : "";
    $("wdone").textContent = !joined ? "Xong →" : me?.seat == null ? "Xong · chọn ghế →" : "Xong ✓";
  }
  if (v === "ticket") renderTicket();
  if (v === "seats") renderSeats();
  if (v === "main") {
    renderMain();
    if (S?.phase === "vote" && S.vote && !S.vote.closed && !me?.ballots?.[S.vote.id]) maybeAlertVote();
  }
  keepScreenAwake(v === "main");
  scrollTo(0, 0);
}

// ---------------------------------------------------------------- join / reconnect
$("name").setAttribute("value", saved.name ?? "");
$<HTMLFormElement>("joinform").addEventListener("submit", async (e) => {
  e.preventDefault();
  const inp = $<HTMLInputElement>("name");
  const name = inp.value.trim();
  if (!name) return;
  inp.blur();
  $("joinerr").textContent = "";
  const btn = (e.target as HTMLFormElement).querySelector("button")!;
  btn.disabled = true;
  const r = await post("/api/join", { name, look });
  btn.disabled = false;
  if (r.error) { $("joinerr").textContent = r.error; return; }
  Object.assign(saved, { id: r.id, token: r.token, name, look, seat: null }); save();
  startStream();
  startTicketPrint(name, r.id);
});

// ---------------------------------------------------------------- ticket + slow printing + the door
function ticketNo(id?: string) { return id ? `Nº ${String(parseInt(id.slice(0, 6), 16) % 100000).padStart(5, "0")}` : "Nº ——"; }
function renderTicket() {
  const v = $<HTMLInputElement>("name").value.trim();
  const el = $("tname");
  el.textContent = v || "Tên của bạn";
  el.classList.toggle("empty", !v);
  $("tno").textContent = ticketNo(saved.id);
  drawAvatar($<HTMLCanvasElement>("tface"), look, {}, "portrait");
}
$("name").addEventListener("input", () => {
  renderTicket();
  const el = $("tname"); el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop");
});
$("tback").addEventListener("click", () => show("wardrobe"));
$("wback").addEventListener("click", () => show("detail"));

let printRun: ReturnType<typeof playTicketPrint> | null = null;
let printedName = "";

async function startTicketPrint(name: string, id?: string) {
  printedName = name;
  $("pname").textContent = name;
  $("pno").textContent = ticketNo(id ?? saved.id);
  drawAvatar($<HTMLCanvasElement>("pface"), look, {}, "portrait");

  const cap = $("pcap");
  cap.textContent = "Giữ nguyên màn hình, máy đang in vé của bạn…";
  cap.classList.remove("ready");
  $("pskip").classList.remove("hidden");
  $("pnext").classList.add("hidden");

  show("printing");

  printRun = playTicketPrint({
    machine: $("pmachine"),
    ticket: $("pticket"),
    status: $("pstatus"),
    pct: $("ppct"),
    bar: $("pbar"),
    led: $("pled"),
    cutFlash: $("pcut"),
    chute: $("pchute"),
  });
  await printRun.finished;
  printRun = null;
  if (view !== "printing") return;

  cap.textContent = "Vé của bạn đã in xong!";
  cap.classList.add("ready");
  $("pskip").classList.add("hidden");
  $("pnext").classList.remove("hidden");
}

$("pskip").addEventListener("click", () => {
  if (printRun) printRun.skip();
  else gate(printedName || saved.name || "Khán giả");
});
$("pnext").addEventListener("click", () => {
  gate(printedName || saved.name || "Khán giả");
});

let gateRun: ReturnType<typeof playGate> | null = null;
async function gate(name: string) {
  show("gate");
  const cap = $("gatecap");
  gateRun = playGate($<HTMLCanvasElement>("gatecv"), look, name);
  const capT = setInterval(() => { if (gateRun) cap.textContent = gateCaption(gateRun.elapsed()); }, 150);
  await gateRun.finished;
  clearInterval(capT);
  gateRun = null;
  show(me?.seat != null ? "main" : "seats");
}
$("gateskip").addEventListener("click", () => gateRun?.skip());

/** the server forgot us (it restarted / slept): join again with the same name, clothes and seat */
async function rejoin() {
  if (!saved.name) { saved.id = saved.token = undefined; save(); show("home"); return; }
  const r = await post("/api/join", { name: saved.name, look, seat: saved.seat ?? undefined });
  if (r.error) { show("ticket"); return; }
  saved.id = r.id; saved.token = r.token; save();
  startStream();
}

function startStream() {
  stream?.close();
  stream = connect({ role: "phone", id: saved.id!, token: saved.token! }, {
    state: (s) => {
      const voteOpened =
        s.phase === "vote" &&
        !!s.vote &&
        !s.vote.closed &&
        (!S || S.phase !== "vote" || S.vote?.id !== s.vote?.id || S.phaseAt !== s.phaseAt);
      const fbOpened = s.phase === "flashback" && (!S || S.phase !== "flashback");
      S = s;
      if (fbOpened) navigator.vibrate?.([30, 45, 30, 45, 65]);
      if (voteOpened && me?.seat != null && (view === "wardrobe" || view === "seats")) {
        show("main");
      } else if (view === "main") {
        renderMain();
      }
      if (voteOpened && (view === "main" || me?.seat != null)) {
        maybeAlertVote();
      }
    },
    roster: (r) => { roster = r; if (view === "seats") renderSeats(); if (view === "main") renderHeader(); },
    me: (m) => {
      const first = !me;
      me = m;
      saved.seat = m.seat; saved.name = m.name; save();
      if (first && !["home", "detail", "wardrobe", "seats", "gate", "ticket", "printing"].includes(view)) show(m.seat == null ? "seats" : "main");
      if (view === "seats") renderSeats();
      if (view === "main") renderMain();
    },
    kicked: (d: { wipe?: boolean }) => {
      stream?.close();
      if (d?.wipe) { for (const k of Object.keys(saved) as (keyof Saved)[]) delete saved[k]; } else saved.id = saved.token = undefined;
      save();
      show("gone");
    },
    __denied: () => { stream?.close(); rejoin(); },
  }, (up) => $("net").classList.toggle("on", !up));
}
$("rejoin").addEventListener("click", () => rejoin());

// ---------------------------------------------------------------- wardrobe
type Field = keyof Look;
const TABS: { id: string; label: string; build: () => string }[] = [
  { id: "hair", label: "Tóc", build: () => chips("Kiểu tóc", "hair", HAIR_STYLES) + swatches(look.hair === "cap" ? "Màu mũ" : "Màu tóc", "hairColor", HAIR_COLORS) },
  { id: "top", label: "Áo", build: () => chips("Kiểu áo", "top", TOPS) + swatches("Màu áo", "topColor", TOP_COLORS) },
  { id: "bottom", label: "Quần · Váy", build: () => chips("Kiểu", "bottom", BOTTOMS) + swatches("Màu", "bottomColor", BOTTOM_COLORS) + swatches("Giày", "shoes", SHOE_COLORS) },
  { id: "acc", label: "Phụ kiện", build: () => chips("Đeo thêm", "acc", ACCESSORIES) + chips("Kính", "glasses", GLASSES) },
  { id: "face", label: "Mặt · Dáng", build: () => chips("Biểu cảm", "face", FACES) + chips("Khuôn mặt", "head", Array.from({ length: HEAD_SHAPES }, (_, i) => ({ id: i + 1, label: String(i + 1) }))) + chips("Dáng người", "build", BUILDS) },
  { id: "skin", label: "Màu da", build: () => swatches("Màu da", "skin", SKIN_TONES.map((_, i) => i), SKIN_TONES) },
];
let tab = "hair";
// Which part of the body a choice changes: its chip shows the player's own character wearing it, framed there.
const THUMB: Partial<Record<Field, Crop>> = { hair: "head", glasses: "head", head: "head", face: "face", top: "torso", acc: "torso", bottom: "legs", build: "full" };
function chips(title: string, field: Field, all: { id: any; label: string }[]) {
  const list: { id: any; label: string }[] = optionsFor(look.gender, field, all); // only what this gender can wear
  const crop = THUMB[field];
  return `<div><h3>${title}</h3><div class="chips${crop ? " pics" : ""}">${list.map((o) => {
    const v = JSON.stringify(o.id);
    const pic = crop ? `<canvas class="thumb" width="128" height="128" data-crop="${crop}"></canvas>` : "";
    return `<button type="button" class="chip${look[field] === o.id ? " on" : ""}" data-f="${field}" data-v='${v}'>${pic}<span>${esc(o.label)}</span></button>`;
  }).join("")}</div></div>`;
}
function drawThumbs() {
  for (const cv of $("opts").querySelectorAll<HTMLCanvasElement>("canvas.thumb")) {
    const b = cv.closest<HTMLElement>("[data-f]")!;
    drawAvatar(cv, { ...look, [b.dataset.f!]: JSON.parse(b.dataset.v!) }, {}, cv.dataset.crop as Crop);
  }
}
function swatches(title: string, field: Field, values: any[], colors: string[] = values) {
  return `<div><h3>${title}</h3><div class="chips">${values.map((v, i) => `<button type="button" aria-label="${title} ${i + 1}" class="sw${look[field] === v ? " on" : ""}" style="background:${colors[i]}" data-f="${field}" data-v='${JSON.stringify(v)}'></button>`).join("")}</div></div>`;
}
function buildTab() {
  $("tabs").innerHTML = TABS.map((t) => `<button type="button" class="${t.id === tab ? "on" : ""}" data-tab="${t.id}">${t.label}</button>`).join("");
  $("opts").innerHTML = TABS.find((t) => t.id === tab)!.build();
  drawThumbs();
}
$("tabs").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-tab]");
  if (b) { tab = b.dataset.tab!; buildTab(); }
});
$("opts").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-f]");
  if (!b) return;
  setLook({ ...look, [b.dataset.f!]: JSON.parse(b.dataset.v!) });
});
$("dice").addEventListener("click", () => setLook(randomLook(Math.random, look.gender)));
$("wdone").addEventListener("click", () => show(!saved.id ? "ticket" : me?.seat == null ? "seats" : "main"));
function buildGender() {
  $("gender").innerHTML = GENDERS.map((g) => `<button type="button" role="radio" aria-checked="${look.gender === g.id}" class="${look.gender === g.id ? "on" : ""}" data-g="${g.id}">${g.label}</button>`).join("");
}
$("gender").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-g]");
  if (b && b.dataset.g !== look.gender) setLook(genderDefaults(look, b.dataset.g));
});

let lookTimer = 0;
function setLook(l: Partial<Look>) {
  look = cleanLook(l);
  saved.look = look; save();
  drawMirror(); buildTab(); buildGender();
  clearTimeout(lookTimer);
  lookTimer = window.setTimeout(() => { if (saved.id) post("/api/me/look", { id: saved.id, token: saved.token, look }); }, 250);
}
let blinkT = 0;
function drawMirror(blink = 0) { drawAvatar($<HTMLCanvasElement>("me"), look, { blink }, "full"); }
setInterval(() => { if (view !== "wardrobe") return; drawMirror(1); clearTimeout(blinkT); blinkT = window.setTimeout(() => drawMirror(0), 130); }, 3400);

// ---------------------------------------------------------------- seats
const bustCache = new Map<string, HTMLCanvasElement>();
function bust(l: Look) {
  const k = JSON.stringify(l);
  let c = bustCache.get(k);
  if (!c) { c = document.createElement("canvas"); c.width = 120; c.height = 130; drawAvatar(c, l, {}, "bust"); bustCache.set(k, c); }
  return c;
}
let pendingSeat = false;
function renderSeats() {
  const map = $("seatmap");
  const bySeat = new Map(roster.filter((p) => p.seat != null).map((p) => [p.seat, p]));
  const mySeat = me?.seat ?? null;
  map.innerHTML = "";
  ROWS.forEach((row, r) => {
    const l = document.createElement("div"); l.className = "rl"; l.textContent = row; map.appendChild(l);
    for (let c = 0; c < COLS; c++) {
      const id = r * COLS + c, p = bySeat.get(id);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "seat" + (p ? " taken" : "") + (id === mySeat ? " mine" : "");
      b.dataset.seat = String(id);
      b.setAttribute("aria-label", p ? `Ghế ${seatLabel(id)}: ${p.name}` : `Ghế trống ${seatLabel(id)}`);
      if (p) {
        const cv = document.createElement("canvas"); cv.width = 120; cv.height = 130;
        cv.getContext("2d")!.drawImage(bust(p.look), 0, 0);
        b.appendChild(cv);
        const nm = document.createElement("span"); nm.className = "nm"; nm.textContent = id === mySeat ? "Bạn" : p.name; b.appendChild(nm);
      } else {
        const no = document.createElement("span"); no.className = "no"; no.textContent = seatLabel(id); b.appendChild(no);
      }
      map.appendChild(b);
    }
  });
  $<HTMLButtonElement>("sdone").disabled = mySeat == null;
  $("seathint").textContent = mySeat == null ? "Chạm vào một ghế trống." : `Bạn đang ngồi ghế ${seatLabel(mySeat)}. Chạm ghế khác để đổi.`;
}
$("seatmap").addEventListener("click", async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>(".seat");
  if (!b || b.classList.contains("taken") || pendingSeat) return;
  pendingSeat = true;
  const r = await post("/api/me/seat", { id: saved.id, token: saved.token, seat: Number(b.dataset.seat) });
  pendingSeat = false;
  if (r.error) $("seathint").textContent = r.error;
  else navigator.vibrate?.(30);
});
$("sback").addEventListener("click", () => show("wardrobe"));
$("sdone").addEventListener("click", () => show("main"));

// ---------------------------------------------------------------- in the seat
$("medit").addEventListener("click", () => show("wardrobe"));
function renderHeader() {
  if (!me) return;
  $("mname").textContent = me.name;
  $("mseat").textContent = me.seat != null ? `Ghế ${seatLabel(me.seat)}` : "Chưa có ghế";
  const c = $<HTMLCanvasElement>("mini");
  c.getContext("2d")!.clearRect(0, 0, 120, 120);
  c.getContext("2d")!.drawImage(bust(look), 0, -6);
}
$("reacts").innerHTML = REACTIONS.map((r) => `<button type="button" data-e="${r.emoji}">${r.emoji}</button>`).join("");
$("reacts").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-e]");
  if (!b || !saved.id) return;
  post("/api/me/react", { id: saved.id, token: saved.token, emoji: b.dataset.e });
  b.animate([{ transform: "scale(1.25) rotate(-8deg)" }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(.3,1.6,.5,1)" });
});

const PHASE_TEXT: Record<string, [string, string]> = {
  lobby: ["Bạn đã vào chỗ 🎬", "Chờ MC mở màn nhé. Thả cảm xúc bên dưới, cả rạp sẽ thấy trên màn hình lớn!"],
  curtain: ["Màn đang mở!", "Nhìn lên màn hình lớn nào."],
  mc: ["MC đang phổ biến luật chơi", "Nhìn lên sân khấu 👀"],
  mcExit: ["Đèn tắt… phim sắp chiếu!", "Giữ điện thoại bên mình, lát nữa cần bạn chọn."],
  film: ["Đang chiếu", ""],
};

let voteBuilt = "";
let endQuoteFor = "";
let endQuoteIdx = 0;
function renderMain() {
  if (!me || !S) return;
  renderHeader();
  const card = $("stagecard"), vb = $("votebox");
  const ph = S.phase;
  const reactOk = !(["film", "vote", "result"].includes(ph) && !S.settings.reactInFilm);
  $("reacts").classList.toggle("off", !reactOk);
  if (ph === "vote" && S.vote) {
    card.style.display = "none";
    buildVote();
    return;
  }
  voteBuilt = ""; vb.innerHTML = "";
  card.style.display = "";
  if (ph === "result" && S.result) {
    const c = (CHOICES as any)[S.result.choice], r = S.result;
    const mine = me.ballots?.[r.choice];
    const total = Object.values(r.tally as Record<string, number>).reduce((a, b) => a + b, 0) || 1;
    card.innerHTML = `<h2>${r.forced ? "MC chốt" : r.tie ? "Hoà phiếu! Số phận chọn" : "Cả rạp chọn"}</h2>
      <div class="big">${optBadge(c, r.winner)}</div>
      <p>${esc(c.options.find((o: any) => o.key === r.winner)?.text ?? "")}</p>
      ${c.options.map((o: any) => `<div class="tbar"><span class="k" style="background:${o.color}">${o.key}</span><span class="track"><i style="width:${(r.tally[o.key] / total) * 100}%;background:${o.color}"></i></span><span class="n">${r.tally[o.key]}</span></div>`).join("")}
      <p>${mine ? (mine === r.winner ? `Bạn chọn <b>${mine}</b> · cùng số đông 🎯` : `Bạn chọn <b>${mine}</b> · lần này bạn thuộc phe thiểu số`) : "Bạn chưa kịp chọn lần này."}</p>`;
    return;
  }
  if (ph === "lesson" && S.ending) {
    const seg = (SEGMENTS as any)[S.ending];
    const vis: string[] = S.visitedEndings ?? [];
    const chips = ENDING_KEYS.map((k) => `<span class="echip${vis.includes(k) ? " on" : ""}${k === S.ending ? " cur" : ""}">${vis.includes(k) ? "✓ " : ""}${esc(k)}</span>`).join("");
    card.innerHTML = `<blockquote class="lquote">“${esc(seg?.lesson ?? "")}”</blockquote>
      <div class="echips">${chips}</div>`;
    return;
  }
  if (ph === "flashback" && S.flashback) {
    const c = (CHOICES as any)[S.flashback.toChoice];
    card.innerHTML = `<div class="fbcard">
      <div class="fb-rew">◀◀ REW · FLASHBACK</div>
      <h2>Đang tua ngược thời gian…</h2>
      <p>Quay về: <b>${esc(c?.question ?? "Khoảnh khắc quyết định")}</b></p>
      <p class="fb-note">Chuẩn bị bình chọn lựa chọn khác ngay trên điện thoại nhé!</p>
    </div>`;
    return;
  }
  if (ph === "end") {
    const endKey = String(S.phaseAt ?? "end");
    if (endQuoteFor !== endKey) {
      endQuoteFor = endKey;
      endQuoteIdx = Math.floor(Math.random() * EQ_QUOTES.length);
    }
    const q = EQ_QUOTES[endQuoteIdx];
    card.innerHTML = `<div class="eq-card">
      <div class="eq-kicker">THÔNG ĐIỆP EQ DÀNH RIÊNG CHO BẠN</div>
      <div class="eq-to">Gửi <b>${esc(me.name)}</b></div>
      <div class="eq-box">
        <span class="eq-mark" aria-hidden="true">“</span>
        <blockquote class="eq-text">“${esc(q.text)}”</blockquote>
        <div class="eq-author">— ${esc(q.author)}</div>
      </div>
      <p class="eq-thanks">Cảm ơn bạn đã cùng xem “38%”! ❤️</p>
    </div>`;
    return;
  }
  const [h, p] = PHASE_TEXT[ph] ?? ["", ""];
  let body = `<h2>${h}</h2><p>${p}</p>`;
  if (ph === "film") body = `<h2>Đang chiếu</h2><p>Tới lúc chọn, điện thoại sẽ rung. Cứ xem phim đã!</p>`;
  if (ph === "mc" && S.mc[S.mcLine]) body += `<div class="mcline"><b>MC</b>${esc(S.mc[S.mcLine].text)}</div>`;
  if (ph === "lobby") body += `<div class="row"><button class="btn alt small" type="button" data-go="seats">Đổi ghế</button><button class="btn alt small" type="button" data-go="wardrobe">Đổi đồ</button></div>`;
  card.innerHTML = body;
}
$("stagecard").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-go]");
  if (b) show(b.dataset.go!);
});
const optBadge = (c: any, key: string) => {
  const o = c.options.find((x: any) => x.key === key);
  return `<span class="opt-badge" style="display:inline-grid;place-items:center;min-width:76px;height:76px;padding:0 12px;border-radius:40px;border:5px solid var(--ink);background:${o?.color};color:var(--paper);-webkit-text-stroke:5px var(--ink);paint-order:stroke fill;font-family:var(--title)">${key}</span>`;
};

function buildVote() {
  const v = S.vote, c = (CHOICES as any)[v.id], vb = $("votebox");
  const mine = me.ballots?.[v.id];
  const optSt = S.optionStatus?.[v.id] ?? {};
  const tag = `${v.id}|${mine ?? ""}|${v.closed}|${JSON.stringify(optSt)}`;
  if (voteBuilt !== tag) {
    voteBuilt = tag;
    vb.innerHTML = `${!mine ? `<div class="vote-alert-wrap"><span class="vote-alert-pill">⚡ TỚI LÚC CHỌN ĐÁP ÁN!</span></div>` : ""}
      <div class="vq">${esc(c.question)}</div>
      <div class="vtime"><span class="track"><i id="vt"></i></span><b id="vs"></b></div>
      ${c.options.map((o: any) => {
        const st = optSt[o.key];
        const seen = st === "done" ? `<span class="seen">✓ Đã xem</span>` : st === "partial" ? `<span class="seen part">◐ 1/2</span>` : "";
        return `<button type="button" class="opt${mine === o.key ? " on" : mine ? " dim" : ""}${st === "done" ? " watched" : ""}" data-k="${o.key}"><span class="k" style="background:${o.color}">${o.key}</span><span class="t">${esc(o.text)}${seen}</span></button>`;
      }).join("")}
      <p class="vnote">${mine ? `Đã chọn <b>${mine}</b>. Đổi ý thì chạm lựa chọn khác trước khi hết giờ.` : "Chạm để chọn. Mỗi người một phiếu."}</p>`;
  }
  tickVote();
}
function tickVote() {
  if (!S || S.phase !== "vote" || !S.vote || !$("vt")) return;
  const left = Math.max(0, (S.vote.endsAt - serverNow()) / 1000);
  $("vt").style.width = `${(left / Math.max(1, S.vote.secs)) * 100}%`;
  $("vs").textContent = left > 0 ? `${Math.ceil(left)}s` : "0s";
}
setInterval(tickVote, 250);
$("votebox").addEventListener("click", async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>(".opt");
  if (!b || !S?.vote) return;
  const key = b.dataset.k!;
  me.ballots = { ...(me.ballots ?? {}), [S.vote.id]: key }; // optimistic
  buildVote();
  navigator.vibrate?.(25);
  const r = await post("/api/me/vote", { id: saved.id, token: saved.token, key });
  if (r.error) { $("votebox").querySelector(".vnote")!.textContent = r.error; }
});

// ---------------------------------------------------------------- boot
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && view === "main") keepScreenAwake(true);
});

(async () => {
  await fontsReady();
  initAlertAudio();
  initBrowse({
    onOpenDetail: () => show("detail"),
    onBackHome: () => show("home"),
    onBuyTicket: () => show("wardrobe"),
  });
  // a fresh QR scan opens Home -> Movie Detail -> "Mua vé" -> Wardrobe; someone already in the hall goes back to their seat
  if (saved.id && saved.token) { startStream(); show(saved.seat != null ? "main" : "seats"); }
  else show("home");
})();
