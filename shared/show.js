// The show itself: the film's story graph, the seat plan, the MC's default script and the timing of every
// staged moment. Plain JS with no imports, so the server (Node) and all three browser screens read the same file.

/** One MP4 per segment (public/film). `choice` = the vote shown when the segment ends; no choice = an ending. */
export const SEGMENTS = {
  common: { file: "F38-Common.mp4", label: "Phần chung", short: "Phần chung", choice: "c1", timeline: ["THỨ HAI, 9:30", "THỨ NĂM, 16:00", "THỨ NĂM, 16:45"] },
  A: { file: "F38-A.mp4", label: "Nhánh A", short: "A", choice: "c2", parentChoice: "c1", timeline: ["THỨ NĂM, 16:45", "LỰA CHỌN A"] },
  A1: {
    file: "F38-A1.mp4", label: "Kết thúc A1 – Chiến tranh lạnh", short: "A1", parentChoice: "c2",
    lesson: "Ai cũng có lý của riêng mình, nhưng chẳng ai chịu dừng lại để lắng nghe.",
    timeline: ["LỰA CHỌN A1", "THỨ SÁU, 10:00", "1 THÁNG SAU"],
  },
  A2: {
    file: "F38-A2.mp4", label: "Kết thúc A2 – Hạ nhiệt đúng lúc", short: "A2", parentChoice: "c2",
    lesson: "Họ ném lửa sang thì mình không cản được, nhưng có đổ thêm dầu hay không là do mình.",
    timeline: ["LỰA CHỌN A2", "THỨ SÁU, 10:00"],
  },
  B: {
    file: "F38-B.mp4", label: "Kết thúc B – Lời nói sau lưng", short: "B", parentChoice: "c1",
    lesson: "Im lặng để né va chạm không tạo ra bình yên, mà chỉ tạo ra khoảng cách.",
    timeline: ["LỰA CHỌN B", "THỨ SÁU, 10:00", "1 THÁNG SAU"],
  },
  C: {
    file: "F38-C.mp4", label: "Kết thúc C – Mở lòng trước khi mở lời", short: "C", parentChoice: "c1",
    lesson: "Nói chuyện để hiểu nhau chứ không để hơn thua.",
    timeline: ["LỰA CHỌN C", "THỨ SÁU, 10:00", "1 THÁNG SAU"],
  },
};
export const FIRST_SEGMENT = "common";
export const ENDING_KEYS = Object.keys(SEGMENTS).filter((k) => !SEGMENTS[k].choice);

/**
 * The two choice screens, word for word as they are drawn into the last frame of the video (overlays.tsx in the
 * film). `cards` = where each option card sits in that frame, in 1920 x 1080 units, so the projector can lay the
 * live vote count exactly under each card.
 */
export const CHOICES = {
  c1: {
    seg: "common",
    question: "ĐẠT SẼ LÀM GÌ?",
    prompt: "Mỗi đội 1 câu: Đạt đang ở ô nào trên Tứ đồ cảm xúc, và anh đang cần gì?",
    secs: 60,
    options: [
      { key: "A", next: "A", color: "#E0533D", text: "Lao tới bàn Lan chất vấn trước mặt mọi người" },
      { key: "B", next: "B", color: "#F2C14E", text: "Không nói gì, nhắn riêng cho Vy than phiền" },
      { key: "C", next: "C", color: "#2B8A8F", text: "Dừng lại, hít thở, rồi rủ Lan nói chuyện riêng" },
    ],
    cards: [[194, 378], [720, 378], [1246, 378]],
  },
  c2: {
    seg: "A",
    question: "LAN SẼ PHẢN ỨNG THẾ NÀO?",
    prompt: "Lan đang cảm thấy gì, và lời nói của Đạt đã chạm đúng nỗi sợ nào của cô?",
    secs: 45,
    options: [
      { key: "A1", next: "A1", color: "#E0533D", text: "Đứng dậy cãi lại, bảo vệ con số" },
      { key: "A2", next: "A2", color: "#2B8A8F", text: "Im lặng một nhịp, hít thở, rồi hỏi lại Đạt" },
    ],
    cards: [[457, 378], [983, 378]],
  },
};
export const CARD_W = 480, CARD_H = 340;

/** 5 rows x 5 seats. Row A is nearest the stage, seat 1 is on the audience's left. Seat id = row * 5 + col. */
export const ROWS = ["A", "B", "C", "D", "E"];
export const COLS = 5;
export const SEAT_COUNT = ROWS.length * COLS;
export const seatLabel = (id) => (id == null || id < 0 ? "" : `${ROWS[Math.floor(id / COLS)]}${(id % COLS) + 1}`);

/** Order of the show. The moderator moves it forward; some steps also end by themselves (see TIMING). */
export const PHASES = ["lobby", "curtain", "mc", "mcExit", "film", "vote", "result", "lesson", "flashback", "end"];

/** Seconds. The server uses these to move on by itself; the projector uses the same numbers to animate. */
export const TIMING = {
  swing: 3.6, // lobby camera (looking at the audience) swings round behind the seats to face the stage
  curtain: 4.2, // the house lights dim and the curtain opens
  mcIn: 4.0, // the MC opens the left wing door (exit sign), steps out and walks to their mark; the door closes behind
  lineGap: 0.45, // pause between two MC lines when they run by themselves
  mcOut: 3.4, // the MC walks back through the same door, which closes after them
  push: 2.5, // camera pushes into the screen, the film fades in
  result: 5.0, // the winning card is held this long before the next segment starts
  lessonHold: 6.0, // when autoFlashback is enabled, hold the lesson card this long before rewinding
  flashback: 4.2, // grayscale time-rewind animation before landing back on the choice screen
  allVotedGrace: 4, // when every seated person has voted, the countdown drops to this many seconds
};

/** The MC's default script. `tag` = eleven_v4 delivery tag, `say` = what TTS reads when the written line would be read
 *  badly ("38%"). The moderator can rewrite any line live; a rewritten line is shown without the recording. */
export const MC_LINES = [
  { id: "l1", expr: "grin", arms: "present", tag: "[excited]", text: "Xin chào cả nhà! Chào mừng mọi người đến với buổi công chiếu phim “38%”.", say: "Xin chào cả nhà! Chào mừng mọi người đến với buổi công chiếu phim, ba mươi tám phần trăm." },
  { id: "l2", expr: "smile", arms: "hang", tag: "[warm]", text: "Đây không phải phim để ngồi xem. Hôm nay, chính các bạn là người viết tiếp câu chuyện." },
  { id: "l3", expr: "calm", arms: "point", tag: "", text: "Luật chơi rất đơn giản. Phim sẽ dừng lại đúng những khoảnh khắc quan trọng, và màn hình hiện ra các lựa chọn." },
  { id: "l4", expr: "focused", arms: "phone", tag: "", text: "Lúc đó, mọi người nhìn xuống điện thoại và bấm chọn điều nhân vật nên làm. Mỗi người một phiếu, có đồng hồ đếm ngược." },
  { id: "l5", expr: "grin", arms: "present", tag: "[confident]", text: "Lựa chọn nhiều phiếu nhất sẽ quyết định phim đi tiếp theo hướng nào. Không có đáp án đúng hay sai, chỉ có hệ quả." },
  { id: "l6", expr: "smile_closed", arms: "hips", tag: "[playful]", text: "Nếu hoà phiếu, thì để số phận quyết định!" },
  { id: "l7", expr: "relief_open", arms: "present", tag: "[excited]", text: "Đèn sắp tắt rồi. Chúc cả nhà xem phim vui vẻ!" },
];

/** Reactions a phone can send; the projector floats the emoji over that person's seat and changes their face. */
export const REACTIONS = [
  { emoji: "👏", expr: "grin" },
  { emoji: "😂", expr: "laugh" },
  { emoji: "😮", expr: "shock" },
  { emoji: "😢", expr: "sad" },
  { emoji: "😡", expr: "angry" },
  { emoji: "❤️", expr: "smile_closed" },
];

export const NAME_MAX = 18;

/** Extract an 11-character YouTube video ID from any standard URL (watch, youtu.be, shorts, embed, live, music) or raw ID. */
export function parseYoutubeId(input) {
  const s = String(input ?? "").trim();
  if (!s) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.split("/").filter(Boolean)[0] ?? "";
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com" || host === "youtube-nocookie.com") {
      const v = u.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split("/").filter(Boolean);
      if (["embed", "shorts", "live", "v"].includes(parts[0]) && parts[1] && /^[A-Za-z0-9_-]{11}$/.test(parts[1])) return parts[1];
    }
  } catch { /* fall through */ }
  return null;
}
