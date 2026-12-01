// Record the MC's default lines with ElevenLabs into public/audio/mc-<id>.mp3.
//   node --env-file=../.env scripts/make-mc-voice.mjs [--force] [--voice=<id>]
// Voice: --voice, else MC_VOICE_ID, else "MC The Hao". Model: ELEVENLABS_MODEL or eleven_v4 (same as the film).
import { writeFileSync, existsSync, mkdirSync } from "node:fs";
import { MC_LINES } from "../shared/show.js";

const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) { console.error("✗ Thiếu ELEVENLABS_API_KEY (chạy với --env-file=...)"); process.exit(1); }
const VOICE = process.argv.find((a) => a.startsWith("--voice="))?.slice(8) || process.env.MC_VOICE_ID || "M0rVwr32hdQ5UXpkI3ni";
const MODEL = process.env.ELEVENLABS_MODEL || "eleven_v4";
const FORCE = process.argv.includes("--force");
const out = new URL("../public/audio/", import.meta.url);
mkdirSync(out, { recursive: true });
for (const l of MC_LINES) {
  const file = new URL(`mc-${l.id}.mp3`, out);
  if (existsSync(file) && !FORCE) { console.log(`· ${l.id} có rồi`); continue; }
  const text = `${l.tag ? l.tag + " " : ""}${l.say ?? l.text}`;
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: MODEL, language_code: "vi", voice_settings: { stability: 0.45, similarity_boost: 0.75, style: 0.45, use_speaker_boost: true } }),
  });
  if (!r.ok) { console.error(`✗ ${l.id}: ${r.status} ${(await r.text()).slice(0, 200)}`); process.exit(1); }
  writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  console.log(`✓ ${l.id}  ${text}`);
}
