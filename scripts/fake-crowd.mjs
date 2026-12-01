// Fill the cinema with fake phones for rehearsals: node scripts/fake-crowd.mjs [count] [base]
// They join, pick random looks and seats, and keep an open connection (so they count as online).
import { randomLook } from "../shared/looks.js";
const N = Number(process.argv[2] ?? 18), BASE = process.argv[3] ?? "http://localhost:5180";
const NAMES = ["Mai", "Tuấn", "Linh", "Khoa", "Hà", "Minh", "Trang", "Phúc", "Ngọc", "Bảo", "Vy", "Quân", "Thảo", "Long", "My", "Nam", "Hân", "Duy", "Yến", "Sơn", "Thư", "Đức", "Châu", "Hưng", "Nhi"];
const post = (p, b) => fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
const seats = [...Array(25).keys()].sort(() => Math.random() - 0.5);
const people = [];
for (let i = 0; i < N; i++) {
  const look = randomLook();
  const me = await post("/api/join", { name: NAMES[i % NAMES.length], look });
  if (i < N - 3) await post("/api/me/seat", { ...me, seat: seats[i] });
  people.push(me);
  // hold an SSE stream open so the server sees this phone online
  fetch(`${BASE}/events?role=phone&id=${me.id}&token=${me.token}`).then((r) => r.body.getReader().read()).catch(() => {});
}
console.log(`${N} khán giả giả đã vào rạp. Ctrl+C để thoát (họ sẽ offline).`);
if (process.argv.includes("--vote")) setInterval(async () => {
  for (const p of people) await post("/api/me/vote", { ...p, key: ["A", "B", "C", "A1", "A2"][Math.floor(Math.random() * 5)] });
}, 3000);
setInterval(async () => {
  const p = people[Math.floor(Math.random() * people.length)];
  await post("/api/me/react", { ...p, emoji: ["👏", "😂", "😮", "❤️"][Math.floor(Math.random() * 4)] });
}, 1500);
