// Authentic metadata, cast (using the film's exact toon outfits), stills, discussions and news for "38%".
import type { Outfit, Expr } from "../engine/toon";

export type CastMember = {
  id: string;
  name: string;
  role: string;
  actor: string;
  bg: string;
  expr: Expr;
  seed: number;
  outfit?: Outfit;
  crewBadge?: string;
};

export type MediaItem = {
  id: string;
  kind: "video" | "image";
  src: string;
  thumb: string;
  title: string;
  duration?: string;
};

export type DiscussionPost = {
  id: string;
  author: string;
  initials: string;
  avatarBg: string;
  community: string;
  time: string;
  text: string;
  likes: number;
  liked?: boolean;
  replies: { author: string; text: string; time: string }[];
  isUser?: boolean;
};

export type MovieNewsItem = {
  id: string;
  badge: string;
  title: string;
  summary: string;
  body: string[];
  date: string;
  thumb: string;
  readTime: string;
};

export const MOVIE = {
  title: "38%",
  fullTitle: "38% · Phim Tình Huống Tương Tác",
  genre: "Tâm lý, Công sở, Tương tác",
  age: "13+",
  ageDesc: "Phim tình huống công sở · Tương tác trực tiếp dành cho khán giả CIO Team Day",
  badge: "SUẤT ĐẶC BIỆT",
  duration: "~10 phút · 4 kết",
  language: "Tiếng Việt · Phụ đề",
  roomLabel: "Phòng 01 · CIO Team Day",
  baseWantCount: 1240,
  tagline: "Một con số khảo sát bị lộ sai lúc, sai chỗ — và 10 phút đầu tiên quyết định tất cả.",
  synopsisShort:
    "Sáng thứ Hai, Đạt (Product Owner) hào hứng chia sẻ cả 5/5 người dùng phỏng vấn đều hết lời khen tính năng Nhắc hẹn thanh toán và tự tin hẹn sếp thứ Sáu báo cáo mở rộng. Cùng lúc ấy, Lan (Researcher) chạy khảo sát trên 1.240 người dùng và bất ngờ khi điểm hài lòng CSAT chỉ đạt đúng 38%…",
  synopsisMore:
    "Trong lúc vội đi họp, Lan nhờ thực tập sinh Tú lưu bản nháp vào nhóm chung, nhưng một cú bấm nhầm đã đưa thẳng con số 38% vào nhóm có BU. Giữa buổi họp thứ Năm, anh Hưng bất ngờ đặt câu hỏi ngay trước mặt mọi người. Đạt sẽ phản ứng ra sao? Tại Phòng Chiếu 01, chính bạn và cả rạp sẽ cùng bình chọn trực tiếp trên điện thoại để mở khóa 4 kết thúc khác nhau của câu chuyện!",
};

export const CAST_AND_CREW: CastMember[] = [
  {
    id: "dat",
    name: "Đạt",
    actor: "Product Owner",
    role: "Nhân vật chính",
    bg: "linear-gradient(160deg, #dbeafe 0%, #93c5fd 100%)",
    expr: "grin",
    seed: 5,
    outfit: { jacket: "#86b6e6", collar: "#b7d6f4", lanyard: "#e0533d", pants: "#3a3f4c", boots: "#2b2b30", hat: "hair", hair: "#241d1d", skin: "#f5c9a0" },
  },
  {
    id: "lan",
    name: "Lan",
    actor: "Researcher",
    role: "Nhân vật chính",
    bg: "linear-gradient(160deg, #fef3c7 0%, #fcd34d 100%)",
    expr: "calm",
    seed: 3,
    outfit: { jacket: "#e0a43a", under: "#fbf5e8", pants: "#34405e", boots: "#5b3b2e", hat: "long", hair: "#3a2722", build: "slim", skin: "#ffe2c2" },
  },
  {
    id: "vy",
    name: "Vy",
    actor: "Team Lead",
    role: "Dẫn dắt nhóm",
    bg: "linear-gradient(160deg, #ccfbf1 0%, #5eead4 100%)",
    expr: "smile",
    seed: 8,
    outfit: { jacket: "#2f6f73", under: "#f3ead8", pants: "#2f3342", boots: "#3a2a26", hat: "bun", hair: "#4a2f28", build: "slim", skin: "#ecd0b6" },
  },
  {
    id: "tu",
    name: "Tú",
    actor: "Thực tập sinh",
    role: "Người giữ sổ tay",
    bg: "linear-gradient(160deg, #dcfce7 0%, #86efac 100%)",
    expr: "grin",
    seed: 2,
    outfit: { jacket: "#5cb87a", collar: "#86d3a1", buttons: "none", pants: "#4a4f63", boots: "#f2efe8", hat: "hair", hair: "#2b2b30", glasses: "#241726", skin: "#ffe2c2" },
  },
  {
    id: "hung",
    name: "Anh Hưng",
    actor: "Đại diện BU",
    role: "Khách mời cuộc họp",
    bg: "linear-gradient(160deg, #f3e8ff 0%, #d8b4fe 100%)",
    expr: "neutral",
    seed: 6,
    outfit: { jacket: "#5d6372", under: "#f4f4f2", tie: "#9b2f3a", pants: "#4a4f5c", boots: "#1f1f24", hat: "hair", hair: "#6a6a70", build: "stout", skin: "#e8bf98" },
  },
  {
    id: "sep",
    name: "Sếp",
    actor: "Giám đốc",
    role: "Nhân vật bí ẩn",
    bg: "linear-gradient(160deg, #e2e8f0 0%, #94a3b8 100%)",
    expr: "cold",
    seed: 4,
    outfit: { jacket: "#2f3442", pants: "#2f3442", boots: "#1f1f24", hat: "hair", hair: "#2a2628", build: "stout", skin: "#ecd0b6" },
  },
  {
    id: "mc",
    name: "MC Rạp 38%",
    actor: "Dẫn chương trình",
    role: "Phòng Chiếu 01",
    bg: "linear-gradient(160deg, #ffe4e6 0%, #fda4af 100%)",
    expr: "grin",
    seed: 11,
    outfit: { jacket: "#b3243a", under: "#fbf5e8", tie: "#f2c14e", pants: "#1f1f24", boots: "#1f1f24", hat: "cap", cap: "#b3243a", hair: "#241d1d", skin: "#f5c9a0" },
  },
  {
    id: "crew",
    name: "CIO Studio",
    actor: "Đạo diễn & Kịch bản",
    role: "Đoàn làm phim",
    bg: "linear-gradient(160deg, #3b1d2e 0%, #1c1420 100%)",
    expr: "smile",
    seed: 1,
    crewBadge: "🎬",
  },
];

export const MEDIA_ITEMS: MediaItem[] = [
  {
    id: "trailer",
    kind: "video",
    src: "/film/F38-Trailer.mp4",
    thumb: "/img/poster.jpg",
    title: "Trailer chính thức · 38%",
    duration: "0:11",
  },
  {
    id: "s1",
    kind: "image",
    src: "/img/still-1.jpg",
    thumb: "/img/still-1.jpg",
    title: "Thứ Hai 9:30 · Cuộc họp Weekly Sync đầy hào hứng",
  },
  {
    id: "s2",
    kind: "image",
    src: "/img/still-2.jpg",
    thumb: "/img/still-2.jpg",
    title: "Thứ Năm 16:00 · Góc làm việc của Lan và thực tập sinh Tú",
  },
  {
    id: "s3",
    kind: "image",
    src: "/img/still-3.jpg",
    thumb: "/img/still-3.jpg",
    title: "Con số 38% từ 1.240 phản hồi người dùng",
  },
  {
    id: "s4",
    kind: "image",
    src: "/img/still-4.jpg",
    thumb: "/img/still-4.jpg",
    title: "Thứ Năm 16:45 · Buổi báo cáo cùng đại diện BU",
  },
  {
    id: "s5",
    kind: "image",
    src: "/img/still-5.jpg",
    thumb: "/img/still-5.jpg",
    title: "Khoảnh khắc chững lại ngoài hành lang kính",
  },
];

export const INITIAL_DISCUSSIONS: DiscussionPost[] = [
  {
    id: "d1",
    author: "Minh Quân",
    initials: "MQ",
    avatarBg: "#fce7f3",
    community: "Cộng Đồng CIO Team Day",
    time: "5 phút trước",
    text: "Nghe đồn phim có tận 4 kết thúc khác nhau lận! Mọi người chuẩn bị tạo nhân vật rồi vào hàng A ngồi gần sân khấu để bình chọn cho đã nha 🎬🔥",
    likes: 18,
    replies: [
      { author: "Thảo Nguyên", text: "Mình đặt gạch ghế A3 rồi nha, đừng ai giành 😆", time: "3 phút trước" },
    ],
  },
  {
    id: "d2",
    author: "Hải Yến",
    initials: "HY",
    avatarBg: "#e0f2fe",
    community: "Cộng Đồng CIO Team Day",
    time: "16 phút trước",
    text: "Đọc nội dung thấy quen ngang luôn á trời 😂 PO phỏng vấn 5 user ai cũng khen, Research khảo sát 1.240 mẫu ra 38%. Đúng chuẩn drama công sở chân thực!",
    likes: 34,
    replies: [
      { author: "Khánh Duy", text: "Còn thực tập sinh gửi nhầm group nữa, hồi hộp giùm bạn Tú luôn 😅", time: "11 phút trước" },
    ],
  },
  {
    id: "d3",
    author: "Tuấn Kiệt",
    initials: "TK",
    avatarBg: "#fef3c7",
    community: "Cộng Đồng CIO Team Day",
    time: "29 phút trước",
    text: "Tips cho mọi người: nhớ phối đồ nhân vật cho giống ngoài đời với in tên rõ ràng lên vé nha, lát soát vé vào rạp 3D thấy mình ngồi trên màn chiếu lớn xịn lắm!",
    likes: 22,
    replies: [],
  },
];

export const MOVIE_NEWS: MovieNewsItem[] = [
  {
    id: "n1",
    badge: "TIN TỨC PHIM",
    title: "“38%” chính thức mở cửa Phòng Chiếu 01: Cả rạp tự quyết định số phận nhân vật",
    summary: "Lần đầu tiên tại CIO Team Day, khán giả vừa là người xem vừa là biên kịch cho 4 ngã rẽ của câu chuyện công sở đầy kịch tính.",
    date: "Hôm nay",
    readTime: "1 phút đọc",
    thumb: "/img/poster.jpg",
    body: [
      "Khác với những buổi chiếu phim thông thường, “38%” được xây dựng như một bộ phim tình huống tương tác thời gian thực. Ngay khi cốt truyện đi tới điểm cao trào, màn hình sẽ dừng lại để toàn bộ khán giả trong Phòng Chiếu 01 bình chọn hướng xử lý trực tiếp trên điện thoại.",
      "Mỗi lựa chọn — dù là đối chất thẳng mặt, im lặng nhắn tin than phiền, hay dừng lại hít thở để trò chuyện riêng — đều mở ra những diễn biến và hệ quả hoàn toàn khác biệt.",
      "Đừng quên mua vé, tùy chỉnh nhân vật đại diện của riêng bạn và nhận vé in kỷ niệm trước khi bước qua cửa soát vé để chọn ghế ngồi đẹp nhất nhé!",
    ],
  },
  {
    id: "n2",
    badge: "HẬU TRƯỜNG",
    title: "Bật mí 4 kết thúc và hệ thống “Tua ngược thời gian” độc đáo của rạp 38%",
    summary: "Không có đáp án đúng hay sai, chỉ có hệ quả — và khán giả có thể cùng nhau tua ngược (Flashback) để khám phá các nhánh còn lại.",
    date: "Hôm nay",
    readTime: "2 phút đọc",
    thumb: "/img/still-4.jpg",
    body: [
      "Đội ngũ sản xuất đã thiết kế 6 phân đoạn hoạt hình 2D toon trong không gian văn phòng 3D sống động, tạo nên 4 kết thúc độc lập: Chiến tranh lạnh, Hạ nhiệt đúng lúc, Lời nói sau lưng và Mở lòng trước khi mở lời.",
      "Toàn bộ nhân vật từ Đạt, Lan, Vy, Tú đến Anh Hưng đều được dựng cùng hệ thống đồ họa với chính nhân vật khán giả tự tạo trong Phòng thay đồ — giúp khán phòng và bộ phim hòa làm một thế giới thống nhất.",
    ],
  },
];

export type EqQuote = { text: string; author: string };

export const EQ_QUOTES: EqQuote[] = [
  {
    text: "Đối diện với cảm xúc của mình và thể hiện chúng một cách phù hợp luôn cần sức mạnh, chứ không phải sự yếu đuối.",
    author: "Fred Rogers",
  },
  {
    text: "Tôi nhận ra rằng người ta sẽ quên những gì bạn nói, người ta sẽ quên những gì bạn làm, nhưng người ta sẽ không bao giờ quên cảm giác mà bạn mang lại cho họ.",
    author: "Maya Angelou",
  },
  {
    text: "Hãy chăm sóc tâm hồn mình… hãy hiểu rõ bản thân, bởi một khi hiểu rõ chính mình, ta mới có thể học được cách chăm sóc bản thân.",
    author: "Socrates",
  },
  {
    text: "Cảm xúc có thể là kẻ thù, nếu bạn để cảm xúc chi phối, bạn sẽ đánh mất chính mình. Bạn phải hòa hợp với cảm xúc của mình, bởi vì cơ thể luôn tuân theo tâm trí.",
    author: "Bruce Lee",
  },
  {
    text: "Khi giận dữ nổi lên, hãy nghĩ đến hậu quả.",
    author: "Khổng Tử",
  },
  {
    text: "Cảm xúc là thứ bạn có, chứ không phải là bản chất của bạn.",
    author: "Shannon L. Alder",
  },
  {
    text: "Để hành động một cách thông minh, cần nhiều hơn cả trí thông minh.",
    author: "Fyodor Dostoyevsky",
  },
  {
    text: "Bạn là người kiến tạo nên trải nghiệm của chính mình.",
    author: "Lisa Feldman Barrett",
  },
  {
    text: "Thay vì chống lại bất kỳ cảm xúc nào, cách tốt nhất để xua tan nó là đón nhận nó trọn vẹn, chấp nhận nó và vượt qua sự kháng cự của bạn.",
    author: "Deepak Chopra",
  },
  {
    text: "Cảm xúc, vốn là sự đau khổ, sẽ không còn là đau khổ nữa ngay khi ta hình thành được một hình ảnh rõ ràng và chính xác về nó.",
    author: "Baruch Spinoza",
  },
  {
    text: "Cảm nhận sâu sắc không phải là dấu hiệu của sự yếu đuối, mà là đặc trưng của người thực sự sống động và giàu lòng trắc ẩn.",
    author: "Anthon St. Maarten",
  },
  {
    text: "Ngay từ khi những cậu bé được dạy rằng chúng không được khóc hay thể hiện sự tổn thương, cảm giác cô đơn hoặc đau đớn, rằng chúng phải mạnh mẽ, chúng đã học cách che giấu cảm xúc thật của mình.",
    author: "bell hooks",
  },
  {
    text: "Không thể diễn tả cảm xúc bằng lời nói có nghĩa là không biến những cảm xúc đó thành của chính mình.",
    author: "Daniel Goleman",
  },
];
