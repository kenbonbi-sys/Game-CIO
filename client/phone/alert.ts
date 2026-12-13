// Multi-sensory alert when voting becomes enabled on the user's phone:
// 1. Hardware vibration burst (Android / devices supporting Vibration API)
// 2. Crisp visual screen shake + bright golden edge-glow flash (works on 100% of phones including iPhone/iOS Safari)
// 3. Subtle two-tone cinema ping + tactile low buzz via Web Audio API (unlocked on earlier user taps)
// 4. Optional Screen Wake Lock while seated in the cinema so phones stay awake for voting.

let audioCtx: AudioContext | null = null;
let wakeLock: any = null;

function ensureAudio(): AudioContext | null {
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch {
    return null;
  }
}

/** Call once at boot so the first tap unlocks Web Audio for later asynchronous SSE vote alerts. */
export function initAlertAudio() {
  const unlock = () => {
    const ctx = ensureAudio();
    if (ctx && ctx.state === "running") {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    }
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock, { passive: true });
}

function playVoteTone() {
  const ctx = ensureAudio();
  if (!ctx || ctx.state !== "running") return;
  try {
    const now = ctx.currentTime;
    // Soft double-buzz low rumble synced with haptic feel
    for (const offset of [0, 0.25]) {
      const buzz = ctx.createOscillator();
      const bg = ctx.createGain();
      buzz.type = "triangle";
      buzz.frequency.setValueAtTime(128, now + offset);
      bg.gain.setValueAtTime(0.0001, now + offset);
      bg.gain.linearRampToValueAtTime(0.055, now + offset + 0.015);
      bg.gain.exponentialRampToValueAtTime(0.0008, now + offset + 0.16);
      buzz.connect(bg).connect(ctx.destination);
      buzz.start(now + offset);
      buzz.stop(now + offset + 0.17);
    }
    // Crisp friendly two-note cinema alert ping (E5 -> B5)
    const notes = [659.25, 987.77];
    notes.forEach((freq, i) => {
      const t = now + i * 0.12;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  } catch { /* ignore audio errors */ }
}

/** Fire the full "rung lên 1 cái" alert when the phone is enabled to choose an answer. */
export function triggerVoteAlert() {
  // 1. Hardware vibration (unmistakable double-pulse buzz on Android)
  try {
    navigator.vibrate?.([180, 80, 240]);
  } catch { /* ignore */ }

  // 2. Visual screen shake on #v-main
  const mainEl = document.getElementById("v-main");
  if (mainEl) {
    mainEl.classList.remove("vote-buzz");
    void mainEl.offsetWidth;
    mainEl.classList.add("vote-buzz");
    window.setTimeout(() => mainEl.classList.remove("vote-buzz"), 650);
  }

  // 3. Peripheral-vision golden screen-edge flash pulse
  const flashEl = document.getElementById("voteflash");
  if (flashEl) {
    flashEl.classList.remove("on");
    void flashEl.offsetWidth;
    flashEl.classList.add("on");
    window.setTimeout(() => flashEl.classList.remove("on"), 820);
  }

  // 4. Subtle alert sound (especially valuable on iOS Safari where navigator.vibrate is unsupported)
  playVoteTone();
}

/** Keep the screen awake while the viewer is seated watching the film so they don't miss vote alerts. */
export async function keepScreenAwake(active: boolean) {
  try {
    const wl = (navigator as any).wakeLock;
    if (!wl) return;
    if (active) {
      if (!wakeLock) {
        wakeLock = await wl.request("screen");
        wakeLock.addEventListener?.("release", () => { wakeLock = null; });
      }
    } else if (wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { /* unsupported or blocked */ }
}
