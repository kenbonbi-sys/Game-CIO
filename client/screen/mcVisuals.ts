// Animated comic-book illustration pop-ups shown beside the MC while explaining the rules of "38%".
// Styled in the film's exact design system (cream paper, thick plum ink strokes, hard offset shadow, A/B/C colors).

export type McIllustration = {
  kind: string;
  compact?: boolean;
  html: string;
};

/** Pick the right visual illustration for an MC line (by default id l1..l7, or keyword match for edited/custom lines). */
export function mcIllustrationFor(line: { id?: string; text?: string } | null | undefined): McIllustration | null {
  if (!line) return null;
  const id = line.id ?? "";
  const txt = (line.text ?? "").toLowerCase();

  if (id === "l1") return ILLUST.welcome;
  if (id === "l2" || /viết tiếp|câu chuyện|rẽ nhánh/.test(txt)) return ILLUST.branching;
  if (id === "l3" || /dừng lại|khoảnh khắc|lựa chọn/.test(txt) && !/nhiều phiếu|điện thoại|hoà/.test(txt)) return ILLUST.freeze;
  if (id === "l4" || /điện thoại|mỗi người một phiếu|đếm ngược/.test(txt)) return ILLUST.phone;
  if (id === "l5" || /nhiều phiếu nhất|đúng hay sai|hệ quả/.test(txt)) return ILLUST.majority;
  if (id === "l6" || /hoà phiếu|số phận/.test(txt)) return ILLUST.tie;
  if (id === "l7" || /đèn sắp tắt|xem phim vui vẻ/.test(txt)) return ILLUST.lightsOut;
  return null;
}

const ILLUST: Record<string, McIllustration> = {
  // l1: Compact celebratory clapperboard badge (keeps the full "38%" poster behind MC unobstructed)
  welcome: {
    kind: "welcome",
    compact: true,
    html: `<div class="mc-card compact">
      <div class="clap" aria-hidden="true">
        <div class="clap-top"></div>
        <div class="clap-body">38%</div>
      </div>
      <div class="clap-txt"><b>CÔNG CHIẾU</b><span>Phim tương tác</span></div>
    </div>`,
  },

  // l2: Interactive branching story tree diagram
  branching: {
    kind: "branching",
    html: `<div class="mc-card">
      <div class="mc-head">CHÍNH BẠN CHỌN HƯỚNG ĐI</div>
      <svg class="mc-svg" viewBox="0 0 540 260" aria-hidden="true">
        <!-- animated dashed connectors -->
        <path class="flow" d="M 118 130 C 175 130, 185 52, 244 52" stroke="#E0533D" stroke-width="7" fill="none" stroke-linecap="round"/>
        <path class="flow d2" d="M 118 130 L 244 130" stroke="#F2C14E" stroke-width="7" fill="none" stroke-linecap="round"/>
        <path class="flow d3" d="M 118 130 C 175 130, 185 208, 244 208" stroke="#2B8A8F" stroke-width="7" fill="none" stroke-linecap="round"/>
        <path class="flow d2" d="M 332 52 C 370 52, 375 30, 412 30" stroke="#E0533D" stroke-width="6" fill="none" stroke-linecap="round"/>
        <path class="flow d3" d="M 332 52 C 370 52, 375 82, 412 82" stroke="#2B8A8F" stroke-width="6" fill="none" stroke-linecap="round"/>

        <!-- root node -->
        <rect x="14" y="96" width="108" height="68" rx="18" fill="#241726" stroke="#241726" stroke-width="5"/>
        <text x="68" y="138" text-anchor="middle" fill="#fff8ea" font-family="Baloo 2, sans-serif" font-weight="800" font-size="30">38%</text>

        <!-- branch A -->
        <g class="node n1">
          <rect x="242" y="24" width="92" height="56" rx="16" fill="#E0533D" stroke="#241726" stroke-width="5"/>
          <text x="288" y="61" text-anchor="middle" fill="#fff8ea" font-family="Baloo 2, sans-serif" font-weight="800" font-size="30">A</text>
        </g>
        <!-- A1 & A2 -->
        <g class="node n2">
          <rect x="410" y="6" width="110" height="46" rx="14" fill="#fff8ea" stroke="#241726" stroke-width="5"/>
          <text x="465" y="37" text-anchor="middle" fill="#E0533D" font-family="Baloo 2, sans-serif" font-weight="800" font-size="24">A1</text>
        </g>
        <g class="node n3">
          <rect x="410" y="60" width="110" height="46" rx="14" fill="#fff8ea" stroke="#241726" stroke-width="5"/>
          <text x="465" y="91" text-anchor="middle" fill="#2B8A8F" font-family="Baloo 2, sans-serif" font-weight="800" font-size="24">A2</text>
        </g>

        <!-- branch B -->
        <g class="node n2">
          <rect x="242" y="102" width="170" height="56" rx="16" fill="#F2C14E" stroke="#241726" stroke-width="5"/>
          <text x="327" y="139" text-anchor="middle" fill="#241726" font-family="Baloo 2, sans-serif" font-weight="800" font-size="26">Nhánh B</text>
        </g>

        <!-- branch C -->
        <g class="node n3">
          <rect x="242" y="180" width="170" height="56" rx="16" fill="#2B8A8F" stroke="#241726" stroke-width="5"/>
          <text x="327" y="217" text-anchor="middle" fill="#fff8ea" font-family="Baloo 2, sans-serif" font-weight="800" font-size="26">Nhánh C</text>
        </g>
      </svg>
      <div class="mc-foot">Mỗi lựa chọn mở ra một kết cục khác nhau</div>
    </div>`,
  },

  // l3: Film freezes in B&W -> 3 choice cards pop up
  freeze: {
    kind: "freeze",
    html: `<div class="mc-card">
      <div class="mc-head">PHIM DỪNG ĐÚNG KHOẢNH KHẮC QUAN TRỌNG</div>
      <div class="mini-screen">
        <div class="mini-pause"><span>⏸</span> DỪNG PHIM</div>
        <div class="mini-cards">
          <div class="mcard ca"><b>A</b><i></i><i></i></div>
          <div class="mcard cb"><b>B</b><i></i><i></i></div>
          <div class="mcard cc"><b>C</b><i></i><i></i></div>
        </div>
      </div>
      <div class="mc-foot">Màn hình lớn hiện các lựa chọn A · B · C</div>
    </div>`,
  },

  // l4: Phone vibrates, finger taps choice, countdown ring ticks, 1 person = 1 vote
  phone: {
    kind: "phone",
    html: `<div class="mc-card">
      <div class="mc-head">BẤM CHỌN TRÊN ĐIỆN THOẠI</div>
      <div class="phone-demo">
        <div class="mock-phone">
          <div class="mp-notch"></div>
          <div class="mp-opt ma"><span>A</span><i></i></div>
          <div class="mp-opt mb"><span>B</span><i></i></div>
          <div class="mp-opt mc-tap"><span>C</span><i></i><em class="check">✓</em></div>
          <div class="tap-ring"></div>
          <div class="tap-hand">👆</div>
        </div>
        <div class="phone-side">
          <div class="mini-clock">
            <svg viewBox="0 0 86 86">
              <circle cx="43" cy="43" r="34" fill="#fff8ea" stroke="#241726" stroke-width="7"/>
              <circle class="clk-ring" cx="43" cy="43" r="22" fill="none" stroke="#E0533D" stroke-width="14" pathLength="1" stroke-dasharray="1" stroke-dashoffset="0.25" transform="rotate(-90 43 43)"/>
            </svg>
            <span>60s</span>
          </div>
          <div class="rule-pill">1 người = 1 phiếu</div>
          <div class="rule-sub">Đổi ý được trước khi hết giờ</div>
        </div>
      </div>
    </div>`,
  },

  // l5: Live vote tally bars with winning option highlighted + "no right or wrong"
  majority: {
    kind: "majority",
    html: `<div class="mc-card">
      <div class="mc-head">NHIỀU PHIẾU NHẤT SẼ QUYẾT ĐỊNH</div>
      <div class="demo-bars">
        <div class="dbar"><span class="dk da">A</span><div class="dtrack"><i class="fa"></i></div><b>4</b></div>
        <div class="dbar"><span class="dk db">B</span><div class="dtrack"><i class="fb"></i></div><b>5</b></div>
        <div class="dbar win"><span class="dk dc">C</span><div class="dtrack"><i class="fc"></i></div><b>12 👑</b></div>
      </div>
      <div class="mc-foot accent">Không đúng hay sai · Chỉ có hệ quả</div>
    </div>`,
  },

  // l6: Tie vote -> Wheel / Fate spinner alternates between tied options
  tie: {
    kind: "tie",
    html: `<div class="mc-card">
      <div class="mc-head">HOÀ PHIẾU? ĐỂ SỐ PHẬN CHỌN!</div>
      <div class="tie-demo">
        <div class="tie-opt t1"><span>A</span><b>8 phiếu</b></div>
        <div class="tie-dice" aria-hidden="true">🎲</div>
        <div class="tie-opt t2"><span>B</span><b>8 phiếu</b></div>
      </div>
      <div class="mc-foot">Hệ thống tự động quay ngẫu nhiên giữa các lựa chọn hoà</div>
    </div>`,
  },

  // l7: Lights dimming -> Enjoy the movie!
  lightsOut: {
    kind: "lightsOut",
    compact: true,
    html: `<div class="mc-card compact showtime">
      <div class="popcorn" aria-hidden="true">🍿</div>
      <div class="clap-txt"><b>ĐÈN SẮP TẮT</b><span>Chúc cả nhà xem phim vui vẻ!</span></div>
    </div>`,
  },
};
