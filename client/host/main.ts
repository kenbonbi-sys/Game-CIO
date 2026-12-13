// Moderator dashboard: one big "go on" button for the whole show, plus every override (seats, script, votes, film).
import { connect, post, serverNow, fontsReady, esc } from "../common/net";
import { drawAvatar } from "../common/avatar";
import { SEGMENTS, ENDING_KEYS, CHOICES, ROWS, COLS, SEAT_COUNT, seatLabel, PHASES } from "../../shared/show.js";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
let KEY = new URLSearchParams(location.search).get("key") ?? localStorage.getItem("f38cinema.key") ?? "";
let S: any = null, H: any = null, roster: any[] = [];
let sel: string | null = null; // selected player id
let voiceOn = false;

const PHASE_LABEL: Record<string, string> = {
  lobby: "Sảnh chờ", curtain: "Mở màn", mc: "MC", mcExit: "MC ra", film: "Chiếu phim",
  vote: "Bình chọn", result: "Kết quả", lesson: "Bài học", flashback: "Flashback", end: "Kết thúc",
};

async function act(action: string, body: object = {}) {
  const r = await post(`/api/host/${action}?key=${encodeURIComponent(KEY)}`, body);
  if (r.status === 409) toast("Không làm được ở bước này");
  else if (r.error) toast(r.error);
  return r;
}
let toastT = 0;
function toast(t: string) { const el = $("toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toastT); toastT = window.setTimeout(() => el.classList.remove("on"), 2200); }

// ---------------------------------------------------------------- top pills
function renderPills() {
  if (!S || !H) return;
  const sc = H.screen, pre = sc.preload;
  const online = roster.filter((p) => p.online).length;
  const m = S.music;
  const pills: [string, string][] = [
    [sc.online ? "ok" : "bad", sc.online ? "Máy chiếu: đã nối" : "Máy chiếu: chưa mở"],
    [pre?.armed ? "ok" : "warn", pre?.armed ? "Âm thanh: bật" : "Máy chiếu chưa bấm “Bật”"],
    [pre && pre.done >= pre.total && pre.total ? "ok" : "warn", pre ? (pre.local ? `Phim: ${pre.done}/${pre.total} từ máy` : `Phim nạp sẵn: ${pre.done}/${pre.total} · ${(pre.bytes / 1e6).toFixed(0)} MB`) : "Phim: chưa nạp"],
    ["", `Điện thoại online: ${online}`],
    ...(m?.videoId ? [[`music ${m.muted ? "warn" : "ok"}`, m.muted ? "🔇 Nhạc sảnh: tắt tiếng" : m.playing ? "🔊 Nhạc sảnh: đang phát" : "⏸ Nhạc sảnh: tạm dừng"] as [string, string]] : []),
    ["link", `Link vào (QR): ${S.joinUrl?.replace(/^https?:\/\//, "") ?? ""} ✎`],
  ];
  $("pills").innerHTML = pills.map(([c, t]) => `<span class="pill ${c}"${c === "link" ? ' role="button" tabindex="0" title="Đổi địa chỉ trong mã QR"' : c.startsWith("music") ? ' role="button" tabindex="0" title="Bấm nhanh để tắt / bật tiếng nhạc sảnh chờ"' : ""}>${esc(t)}</span>`).join("");
}

// ---------------------------------------------------------------- phase + big button + controls
function nextLabel(): [string, boolean] {
  switch (S.phase) {
    case "lobby": return ["▶ Bắt đầu: mở màn", true];
    case "curtain": return ["⏭ Bỏ qua, gọi MC ra", true];
    case "mc": return S.mcLine >= S.mc.length - 1 ? ["⏭ MC rời sân khấu, chiếu phim", true] : [`⏭ Câu tiếp theo (${S.mcLine + 2}/${S.mc.length})`, true];
    case "mcExit": return ["⏭ Chiếu phim ngay", true];
    case "film": return [(SEGMENTS as any)[S.seg]?.choice ? "⏭ Dừng đoạn này, mở bình chọn" : "⏭ Hết đoạn, hiện bài học", true];
    case "vote": return ["✓ Chốt bình chọn ngay", true];
    case "result": {
      const c = (CHOICES as any)[S.result.choice], o = c.options.find((x: any) => x.key === S.result.winner);
      return [`▶ Chiếu nhánh ${o.key}`, true];
    }
    case "lesson": {
      const rec = S.recommendedFlashback;
      if (rec) {
        const idx = Object.keys(CHOICES).indexOf(rec) + 1;
        return [`⏪ Flashback: tua ngược về Lựa chọn ${idx}`, true];
      }
      return ["🏁 Kết thúc buổi chiếu", true];
    }
    case "flashback": return ["⏭ Bỏ qua tua ngược, mở bình chọn ngay", true];
    default: return ["Đã chiếu xong", false];
  }
}
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const tallyHtml = (cid: string, tally: Record<string, number>, winner?: string) => {
  const c = (CHOICES as any)[cid], tot = Object.values(tally).reduce((a, b) => a + b, 0) || 1;
  return `<div class="tally">${c.options.map((o: any) => `<div class="t"><span class="k${o.key === winner ? " win" : ""}" style="background:${o.color}">${o.key}</span><span class="bar"><i style="width:${(tally[o.key] / tot) * 100}%;background:${o.color}"></i></span><span>${tally[o.key]}</span><span class="txt">${esc(o.text)}</span></div>`).join("")}</div>`;
};
let ctrlKey = "";
function renderShow() {
  if (!S) return;
  const i = PHASES.indexOf(S.phase);
  $("steps").innerHTML = PHASES.map((p, k) => `<li class="${k < i ? "done" : k === i ? "on" : ""}">${PHASE_LABEL[p]}</li>`).join("");
  const [label, enabled] = nextLabel();
  const nb = $<HTMLButtonElement>("next");
  nb.textContent = label; nb.disabled = !enabled;
  let now = "";
  if (S.phase === "lobby") now = `Khán giả đang vào rạp: <b>${S.seatsTaken}/${SEAT_COUNT}</b> ghế có người.`;
  if (S.phase === "curtain") now = "Camera quay về sân khấu, đèn tắt, màn mở. MC tự ra sau vài giây.";
  if (S.phase === "mc") now = `MC đang nói câu <b>${S.mcLine + 1}/${S.mc.length}</b>${S.settings.autoMc ? " · tự chuyển câu" : " · bấm để chuyển câu"}.`;
  if (S.phase === "mcExit") now = "MC rời sân khấu, camera lao vào màn chiếu.";
  if (S.phase === "film") now = `Đang chiếu: <b>${esc((SEGMENTS as any)[S.seg].label)}</b>${S.paused ? " · <b>TẠM DỪNG</b>" : ""}`;
  if (S.phase === "vote") now = `Bình chọn: <b>${esc((CHOICES as any)[S.vote.id].question)}</b>`;
  if (S.phase === "result") now = `Kết quả: <b>${S.result.winner}</b>${S.result.tie ? " (hoà, bốc thăm)" : ""}${S.result.forced ? " (MC chốt)" : ""}${S.settings.autoResult ? " · tự chiếu tiếp sau vài giây" : ""}`;
  if (S.phase === "lesson") {
    const seg = (SEGMENTS as any)[S.ending];
    const vis = S.visitedEndings?.length ?? 0;
    now = `Bài học (<b>${esc(seg?.short ?? "")}</b>): “${esc(seg?.lesson ?? "")}” · Đã xem <b>${vis}/${ENDING_KEYS.length}</b> kết thúc.`;
  }
  if (S.phase === "flashback" && S.flashback) {
    const c = (CHOICES as any)[S.flashback.toChoice];
    now = `⏪ Đang tua ngược màn hình xám về: <b>${esc(c?.question ?? S.flashback.toChoice)}</b>`;
  }
  if (S.phase === "end") now = `Đã chiếu xong: <b>${esc((SEGMENTS as any)[S.ending]?.label ?? "")}</b> · Đã xem ${S.visitedEndings?.length ?? 1}/${ENDING_KEYS.length} kết thúc`;
  $("now").innerHTML = now;
  renderCtrl();
}
function renderCtrl() {
  const el = $("ctrl");
  let html = "";
  const ph = S.phase;
  if (ph === "mc") {
    html = `<div class="line">${esc(S.mc[S.mcLine]?.text ?? "")}</div>
      <div class="row wrap"><button class="btn alt small" data-act="prevLine">◀ Câu trước</button><button class="btn alt small" data-act="mcExit">MC rời sân khấu</button></div>`;
  } else if (ph === "film") {
    html = `<div class="prog"><span id="pt">0:00</span><span class="track"><i id="pbar"></i></span><span id="pd">0:00</span></div>
      <div class="row wrap">
        <button class="btn alt small" data-act="pause" data-on="${S.paused ? 0 : 1}">${S.paused ? "▶ Chạy tiếp" : "⏸ Tạm dừng"}</button>
        <button class="btn alt small" data-seek="-10">⟲ 10s</button><button class="btn alt small" data-seek="10">10s ⟳</button>
        <button class="btn alt small" data-seek="restart">⏮ Phát lại đoạn</button><button class="btn alt small" data-seek="end">⏭ Tua tới cuối</button>
      </div>`;
  } else if (ph === "vote") {
    const c = (CHOICES as any)[S.vote.id];
    html = `<div class="prog"><span>Còn</span><span class="track"><i id="vbar" style="background:var(--a)"></i></span><b id="vleft"></b></div>
      ${tallyHtml(S.vote.id, S.vote.tally)}
      <div class="row wrap"><span class="sub">${S.vote.count}/${Math.max(S.vote.online, S.vote.count)} đã chọn</span>
        <button class="btn alt small" data-act="extend" data-secs="15">+15 giây</button>
        ${c.options.map((o: any) => `<button class="btn alt small" data-win="${o.key}">Chốt ${o.key}</button>`).join("")}</div>`;
  } else if (ph === "result") {
    const c = (CHOICES as any)[S.result.choice];
    html = `${tallyHtml(S.result.choice, S.result.tally, S.result.winner)}
      <div class="row wrap"><span class="sub">Đổi kết quả:</span>${c.options.map((o: any) => `<button class="btn alt small" data-win="${o.key}" ${o.key === S.result.winner ? "disabled" : ""}>${o.key}</button>`).join("")}</div>`;
  } else if (ph === "lesson") {
    const vis: string[] = S.visitedEndings ?? [];
    const chips = ENDING_KEYS.map((k) => `<span class="echip${vis.includes(k) ? " seen" : ""}${k === S.ending ? " cur" : ""}">${vis.includes(k) ? "✓ " : ""}${k}</span>`).join("");
    html = `<div class="line"><b>${esc((SEGMENTS as any)[S.ending]?.label ?? "")}:</b> “${esc((SEGMENTS as any)[S.ending]?.lesson ?? "")}”</div>
      <div class="row wrap"><span class="sub">Đã xem (${vis.length}/${ENDING_KEYS.length}):</span>${chips}</div>
      <div class="row wrap"><span class="sub">Tua ngược về:</span>
        ${Object.entries(CHOICES).map(([id], k) => `<button class="btn alt small" data-flashback="${id}">⏪ Lựa chọn ${k + 1}</button>`).join("")}
        <button class="btn teal small" data-act="finish">🏁 Kết thúc buổi chiếu</button></div>`;
  } else if (ph === "flashback" && S.flashback) {
    html = `<div class="line">⏪ Hiệu ứng tua ngược màn hình xám đang chạy (${S.flashback.chain.join(" → ")} → ${S.flashback.toSeg})…</div>`;
  } else if (ph === "end") {
    html = `<div class="row wrap"><span class="sub">Flashback xem nhánh khác:</span>
      ${Object.entries(CHOICES).map(([id], k) => `<button class="btn alt small" data-flashback="${id}">⏪ Flashback lựa chọn ${k + 1}</button>`).join("")}
      <button class="btn alt small" data-act="resetShow" data-confirm="Đưa buổi chiếu về sảnh chờ? Phiếu bầu xoá, người chơi và ghế giữ nguyên.">⟲ Về sảnh chờ</button></div>`;
  }
  const key = `${ph}|${S.mcLine}|${S.paused}|${S.ending}|${(S.visitedEndings ?? []).join(",")}|${JSON.stringify(S.vote?.tally)}|${S.vote?.count}|${JSON.stringify(S.result)}|${S.mc[S.mcLine]?.text}`;
  if (key !== ctrlKey) { ctrlKey = key; el.innerHTML = html; }
  tick();
}
function tick() {
  if (!S) return;
  if (S.phase === "film" && H?.screen?.progress && $("pbar")) {
    const p = H.screen.progress;
    const t = Math.min(p.dur || 0, p.t + (p.paused ? 0 : (Date.now() - p.at) / 1000));
    $("pt").textContent = fmt(t); $("pd").textContent = fmt(p.dur || 0);
    $("pbar").style.width = `${p.dur ? (t / p.dur) * 100 : 0}%`;
  }
  if (S.phase === "vote" && $("vbar")) {
    const left = Math.max(0, (S.vote.endsAt - serverNow()) / 1000);
    $("vbar").style.width = `${(left / Math.max(1, S.vote.secs)) * 100}%`;
    $("vleft").textContent = `${Math.ceil(left)}s`;
  }
}
setInterval(tick, 250);

// ---------------------------------------------------------------- lobby YouTube music
let musicKey = "";
function renderMusic() {
  if (!S) return;
  const m = S.music;
  const box = $("musicbox");
  const input = $<HTMLInputElement>("musicurl");
  if (document.activeElement !== input && m?.url && input.value !== m.url) input.value = m.url;
  const key = JSON.stringify(m) + "|" + S.phase;
  if (key === musicKey || document.activeElement?.id === "mvol") return;
  musicKey = key;
  if (!m?.videoId) {
    box.innerHTML = `<p class="sub" style="margin:10px 0 0">Chưa có nhạc. Dán link YouTube bên trên để phát nền lúc khán giả vào sảnh chờ.</p>`;
    return;
  }
  const statCls = m.muted ? "mstat muted" : m.playing ? "mstat" : "mstat paused";
  const statTxt = m.muted ? "🔇 Đã tắt tiếng (Muted)" : !m.playing ? "⏸ Đang tạm dừng" : S.phase === "lobby" ? "🔊 Đang phát ở sảnh chờ" : "⏸ Đã tự tắt (ngoài sảnh chờ)";
  box.innerHTML = `<div class="mtrack">
    <div class="mhead">
      <div class="mthumb-wrap"><span>🎵</span><img class="mthumb" src="https://i.ytimg.com/vi/${esc(m.videoId)}/mqdefault.jpg" alt="" onload="if(this.naturalWidth<=120)this.remove()" onerror="this.remove()"></div>
      <div class="mmeta">
        <b>${esc(m.title || `YouTube · ${m.videoId}`)}</b>
        <span class="${statCls}">${statTxt}</span>
      </div>
    </div>
    ${m.error ? `<div class="merr">⚠️ ${esc(m.error)}</div>` : ""}
    <div class="row wrap" style="margin-top:0">
      <button class="btn ${m.muted ? "red" : "teal"} small" type="button" data-mact="mute">${m.muted ? "🔊 Bật tiếng (Unmute)" : "🔇 Tắt tiếng (Mute)"}</button>
      <button class="btn alt small" type="button" data-mact="play">${m.playing ? "⏸ Tạm dừng" : "▶ Phát tiếp"}</button>
      <button class="btn alt small" type="button" data-mact="clear">✕ Xoá</button>
      <label class="mvol">Âm lượng <input type="range" min="0" max="100" value="${m.volume}" id="mvol"> <span id="mvoln">${m.volume}%</span></label>
    </div>
  </div>`;
}
$<HTMLFormElement>("musicform").addEventListener("submit", async (e) => {
  e.preventDefault();
  const url = $<HTMLInputElement>("musicurl").value.trim();
  const r = await act("music", { url });
  if (r.ok) toast(url ? "Đã bật nhạc sảnh chờ" : "Đã xoá nhạc sảnh chờ");
});
$("musicbox").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-mact]");
  if (!b || !S?.music) return;
  if (b.dataset.mact === "mute") act("music", { muted: !S.music.muted });
  if (b.dataset.mact === "play") act("music", { playing: !S.music.playing });
  if (b.dataset.mact === "clear") { $<HTMLInputElement>("musicurl").value = ""; act("music", { clear: true }); }
});
let volT = 0;
$("musicbox").addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id !== "mvol") return;
  const n = $("mvoln"); if (n) n.textContent = `${t.value}%`;
  clearTimeout(volT);
  volT = window.setTimeout(() => act("music", { volume: Number(t.value) }), 160);
});

// ---------------------------------------------------------------- jumps + settings
function renderJumps() {
  $("jumps").innerHTML = Object.entries(SEGMENTS).map(([k, s]: [string, any]) => `<button class="btn alt small" data-play="${k}">▶ ${esc(s.short)}</button>`).join("")
    + Object.entries(CHOICES).map(([id], k) => `<button class="btn alt small" data-flashback="${id}">⏪ Flashback ${k + 1}</button>`).join("")
    + Object.entries(CHOICES).map(([id], k) => `<button class="btn alt small" data-vote="${id}">🗳 Lựa chọn ${k + 1}</button>`).join("")
    + `<button class="btn alt small" data-line="0">🎤 MC từ câu 1</button>`;
}
let setKey = "";
function renderSettings() {
  if (!H) return;
  const st = H.settings;
  const key = JSON.stringify(st);
  if (key === setKey || $("settings").contains(document.activeElement)) return;
  setKey = key;
  const cb = (k: string, label: string) => `<label><input type="checkbox" data-set="${k}" ${st[k] ? "checked" : ""}> ${label}</label>`;
  $("settings").innerHTML =
    Object.entries(CHOICES).map(([id, c]: [string, any], k) => `<label>Lựa chọn ${k + 1} · <input type="number" min="5" max="600" data-secs="${id}" value="${st.voteSecs[id]}"> giây <span class="sub">${esc(c.question)}</span></label>`).join("")
    + cb("autoMc", "MC tự chuyển câu khi nói xong")
    + cb("autoResult", "Tự chiếu nhánh thắng sau khi hiện kết quả")
    + cb("autoFlashback", "Tự tua ngược Flashback sau khi hiện bài học (6 giây)")
    + cb("earlyClose", "Ai cũng chọn rồi thì rút đồng hồ còn vài giây")
    + cb("reactInFilm", "Cho thả cảm xúc bay lên cả khi đang chiếu phim");
}
$("settings").addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.dataset.set) act("setting", { key: t.dataset.set, value: t.checked });
  if (t.dataset.secs) act("setting", { key: "voteSecs", value: { [t.dataset.secs]: Number(t.value) } });
});

// ---------------------------------------------------------------- seats
const bustCache = new Map<string, HTMLCanvasElement>();
function bust(look: any) {
  const k = JSON.stringify(look);
  let c = bustCache.get(k);
  if (!c) { c = document.createElement("canvas"); c.width = 96; c.height = 104; drawAvatar(c, look, {}, "bust"); bustCache.set(k, c); }
  return c;
}
function renderSeats() {
  if (!S) return;
  const bySeat = new Map(roster.filter((p) => p.seat != null).map((p) => [p.seat, p]));
  const ballots = H?.ballots ?? {};
  const vid = S.vote?.id ?? S.result?.choice;
  const map = $("map");
  map.innerHTML = "";
  ROWS.forEach((row, r) => {
    const l = document.createElement("div"); l.className = "rl"; l.textContent = row; map.appendChild(l);
    for (let c = 0; c < COLS; c++) {
      const id = r * COLS + c, p = bySeat.get(id);
      const b = document.createElement("button");
      b.type = "button"; b.dataset.seat = String(id);
      b.className = "hs" + (p && !p.online ? " off" : "") + (p && p.id === sel ? " sel" : "");
      if (p) {
        b.appendChild(bust(p.look).cloneNode() as HTMLCanvasElement);
        (b.lastChild as HTMLCanvasElement).getContext("2d")!.drawImage(bust(p.look), 0, 0);
        const nm = document.createElement("span"); nm.className = "nm"; nm.textContent = p.name; b.appendChild(nm);
        const v = vid && ballots[p.id]?.[vid];
        if (v && (S.phase === "vote" || S.phase === "result")) { b.classList.add("voted"); b.dataset.v = v; }
        b.title = `${p.name} · ${seatLabel(id)}${p.online ? "" : " · offline"}`;
      } else {
        const no = document.createElement("span"); no.className = "no"; no.textContent = seatLabel(id); b.appendChild(no);
      }
      map.appendChild(b);
    }
  });
  $("seatcount").textContent = `${bySeat.size}/${SEAT_COUNT} ghế · ${roster.length} người`;
  const loose = roster.filter((p) => p.seat == null);
  $("loose").innerHTML = loose.length ? loose.map((p) => `<button type="button" data-pid="${p.id}" class="${p.online ? "" : "off"} ${p.id === sel ? "sel" : ""}">${esc(p.name)}</button>`).join("") : `<span class="sub">Không có ai</span>`;
  renderWho();
}
function renderWho() {
  const p = roster.find((x) => x.id === sel);
  if (!p) { $("who").innerHTML = ""; return; }
  if ($("who").contains(document.activeElement)) return;
  $("who").innerHTML = `<div class="box"><b>${esc(p.name)}</b><span class="sub">${p.seat != null ? `Ghế ${seatLabel(p.seat)}` : "Chưa có ghế"} · ${p.online ? "online" : "offline"}</span>
    <input id="rename" value="${esc(p.name)}" maxlength="18" aria-label="Đổi tên"><button class="btn alt small" type="button" data-pact="rename">Đổi tên</button>
    <button class="btn alt small" type="button" data-pact="unseat">Bỏ ghế</button>
    <button class="btn red small" type="button" data-pact="kick">Mời ra</button>
    <span class="sub">Bấm một ghế khác để chuyển (ghế có người thì đổi chỗ cho nhau).</span></div>`;
}
$("map").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>(".hs");
  if (!b) return;
  const seat = Number(b.dataset.seat), occupant = roster.find((p) => p.seat === seat);
  if (sel && (!occupant || occupant.id !== sel)) { act("move", { id: sel, seat }); return; }
  sel = occupant ? (sel === occupant.id ? null : occupant.id) : null;
  renderSeats();
});
$("loose").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-pid]");
  if (b) { sel = sel === b.dataset.pid ? null : b.dataset.pid!; renderSeats(); }
});
$("who").addEventListener("click", async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-pact]");
  if (!b || !sel) return;
  const p = roster.find((x) => x.id === sel);
  if (b.dataset.pact === "rename") act("rename", { id: sel, name: $<HTMLInputElement>("rename").value });
  if (b.dataset.pact === "unseat") act("move", { id: sel, seat: null });
  if (b.dataset.pact === "kick" && confirm(`Mời ${p?.name} ra khỏi rạp?`)) { await act("kick", { id: sel }); sel = null; }
});

// ---------------------------------------------------------------- MC script
let scriptKey = "";
function renderScript() {
  if (!S) return;
  const list = $("script");
  const key = JSON.stringify(S.mc.map((l: any) => [l.id, l.text, !!l.audio]));
  const editing = list.contains(document.activeElement);
  if (key !== scriptKey && !editing) {
    scriptKey = key;
    list.innerHTML = S.mc.map((l: any, i: number) => `<li data-i="${i}">
      <textarea data-i="${i}" aria-label="Câu ${i + 1}">${esc(l.text)}</textarea>
      <div class="tools"><button type="button" data-goto="${i}">▶ Nói</button><button type="button" data-add="${i}">＋ Sau</button><button type="button" data-del="${i}">✕ Xoá</button>
        ${l.audio ? `<span class="aud">🔊 có giọng</span>` : voiceOn ? `<button type="button" data-rec="${i}">🎙 Thu giọng</button>` : `<span class="aud no">chỉ chữ</span>`}</div></li>`).join("");
  }
  list.querySelectorAll<HTMLElement>("li").forEach((li) => {
    const i = Number(li.dataset.i);
    li.classList.toggle("cur", S.phase === "mc" && i === S.mcLine);
    li.classList.toggle("past", S.phase === "mc" && i < S.mcLine);
  });
  $("voiceinfo").textContent = voiceOn ? "Sửa câu xong bấm 🎙 để thu giọng mới" : "Câu đã sửa sẽ hiện chữ, không có giọng";
}
const saveLine = (ta: HTMLTextAreaElement) => {
  const i = Number(ta.dataset.i);
  if (S.mc[i] && ta.value.trim() !== S.mc[i].text) act("setLine", { i, text: ta.value }).then(() => ta.classList.remove("dirty"));
};
$("script").addEventListener("input", (e) => (e.target as HTMLElement).classList.add("dirty"));
$("script").addEventListener("focusout", (e) => { const t = e.target as HTMLTextAreaElement; if (t.tagName === "TEXTAREA") { saveLine(t); setTimeout(renderScript, 50); } });
$("script").addEventListener("keydown", (e) => { const t = e.target as HTMLTextAreaElement; if (t.tagName === "TEXTAREA" && e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); t.blur(); } });
$("script").addEventListener("click", async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("button");
  if (!b) return;
  if (b.dataset.goto) act("line", { i: Number(b.dataset.goto) });
  if (b.dataset.add) act("addLine", { after: Number(b.dataset.add), text: "…" });
  if (b.dataset.del && confirm("Xoá câu này?")) act("removeLine", { i: Number(b.dataset.del) });
  if (b.dataset.rec) {
    b.textContent = "Đang thu…"; (b as HTMLButtonElement).disabled = true;
    const r = await act("record", { text: S.mc[Number(b.dataset.rec)].text });
    if (!r.error) toast("Đã thu giọng mới");
    scriptKey = ""; renderScript();
  }
});
$("addline").addEventListener("click", () => act("addLine", { text: "…" }));
$("resetlines").addEventListener("click", () => { if (confirm("Khôi phục toàn bộ lời MC về kịch bản gốc?")) act("resetLines"); });

// ---------------------------------------------------------------- log + preview
function renderLog() {
  if (!H) return;
  $("log").innerHTML = H.log.map((l: any) => `<li><time>${new Date(l.at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>${esc(l.text)}</li>`).join("");
}
$<HTMLInputElement>("pv").addEventListener("change", (e) => {
  const on = (e.target as HTMLInputElement).checked;
  $("preview").innerHTML = on ? `<iframe src="/screen?key=${encodeURIComponent(KEY)}&preview=1" title="Xem trước máy chiếu"></iframe>` : `<div class="pvoff">Bật “Xem trước” để thấy đúng hình máy chiếu (tốn thêm GPU của máy này).</div>`;
});

// ---------------------------------------------------------------- one click handler for every data-* button
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("button");
  if (!b || b.closest("#script") || b.closest("#who") || b.closest("#musicbox") || b.closest("#musicform")) return;
  const d = b.dataset;
  if (d.confirm && !confirm(d.confirm)) return;
  if (d.act === "pause") return act("pause", { on: d.on === "1" });
  if (d.act === "extend") return act("extend", { secs: Number(d.secs) });
  if (d.act === "wipeAll") $<HTMLInputElement>("musicurl").value = "";
  if (d.act) return act(d.act);
  if (d.seek) return act("seek", { to: d.seek === "restart" || d.seek === "end" ? d.seek : Number(d.seek) });
  if (d.win) return act("winner", { key: d.win });
  if (d.play) { if (S.phase === "film" && !confirm(`Bỏ đoạn đang chiếu, chiếu “${(SEGMENTS as any)[d.play].label}”?`)) return; return act("play", { seg: d.play }); }
  if (d.flashback) return act("flashback", { choice: d.flashback });
  if (d.vote) return act("openVote", { choice: d.vote });
  if (d.line) return act("line", { i: Number(d.line) });
});
$("next").addEventListener("click", () => act("next"));
$("pills").addEventListener("click", (e) => {
  const el = e.target as HTMLElement;
  if (el.closest(".pill.music") && S?.music?.videoId) { act("music", { muted: !S.music.muted }); return; }
  if (!el.closest(".pill.link")) return;
  const url = prompt("Địa chỉ điện thoại sẽ mở khi quét QR (vd http://192.168.1.20:5180):", S?.joinUrl ?? "");
  if (url) act("joinUrl", { url });
});
document.addEventListener("keydown", (e) => {
  // Space / → = the big button, unless typing
  const t = e.target as HTMLElement;
  if (t.tagName === "TEXTAREA" || t.tagName === "INPUT") return;
  if (e.key === " " || e.key === "ArrowRight") { e.preventDefault(); if (!$<HTMLButtonElement>("next").disabled) act("next"); }
});

// ---------------------------------------------------------------- boot
function renderAll() { renderPills(); renderShow(); renderMusic(); renderSeats(); renderScript(); renderSettings(); renderLog(); }
function start() {
  localStorage.setItem("f38cinema.key", KEY);
  $<HTMLAnchorElement>("openscreen").href = `/screen?key=${encodeURIComponent(KEY)}`;
  renderJumps();
  connect({ role: "host", key: KEY }, {
    state: (s) => { S = s; renderPills(); renderShow(); renderMusic(); renderScript(); renderSeats(); },
    roster: (r) => { roster = r; if (sel && !r.some((p: any) => p.id === sel)) sel = null; renderSeats(); renderPills(); },
    host: (h) => { H = h; renderPills(); renderSettings(); renderLog(); if (S) { renderSeats(); renderCtrl(); } },
    __denied: () => { $("gate").classList.remove("hidden"); },
  }, (up) => { if (!up) $("pills").insertAdjacentHTML("afterbegin", `<span class="pill bad">Mất kết nối server</span>`); });
  fetch("/api/info").then((r) => r.json()).then((i) => { voiceOn = !!i.voice; scriptKey = ""; renderScript(); }).catch(() => {});
}
$<HTMLFormElement>("keyform").addEventListener("submit", (e) => {
  e.preventDefault();
  KEY = $<HTMLInputElement>("keyin").value.trim();
  history.replaceState(null, "", `/host?key=${encodeURIComponent(KEY)}`);
  location.reload();
});
(async () => {
  await fontsReady();
  if (!KEY) { $("gate").classList.remove("hidden"); return; }
  start();
  void renderAll;
})();
