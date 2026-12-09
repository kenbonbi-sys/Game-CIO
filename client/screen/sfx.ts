// Procedural Web Audio Foley SFX for the 3D theater:
// - Mahogany wing door latch click + warm wooden swing open
// - Door close wood thud + brass latch click
// - Wooden stage-board footsteps ("cộp cộp") synced to MC walk cycle
// - Soft comic card pop chime when MC presentation illustrations appear

function makeNoiseBuf(actx: AudioContext, dur: number): AudioBuffer {
  const len = Math.max(1, Math.floor(actx.sampleRate * dur));
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** Crisp brass latch click + gentle wooden theater-door creak & swing */
export function playDoorOpen(actx: AudioContext | null) {
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.01;

    // 1. Metallic brass latch click
    const latchN = actx.createBufferSource();
    latchN.buffer = makeNoiseBuf(actx, 0.06);
    const latchF = actx.createBiquadFilter();
    latchF.type = "bandpass"; latchF.frequency.value = 2600; latchF.Q.value = 3.5;
    const latchG = actx.createGain();
    latchG.gain.setValueAtTime(0.32, t0);
    latchG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.05);
    latchN.connect(latchF); latchF.connect(latchG); latchG.connect(actx.destination);
    latchN.start(t0); latchN.stop(t0 + 0.055);

    // Metallic latch body clink
    const clink = actx.createOscillator();
    const clinkG = actx.createGain();
    clink.type = "triangle";
    clink.frequency.setValueAtTime(1180, t0);
    clink.frequency.exponentialRampToValueAtTime(640, t0 + 0.045);
    clinkG.gain.setValueAtTime(0.14, t0);
    clinkG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.05);
    clink.connect(clinkG); clinkG.connect(actx.destination);
    clink.start(t0); clink.stop(t0 + 0.055);

    // 2. Warm wooden hinge creak (subtle, charming animated-film creak)
    const creak = actx.createOscillator();
    const creakF = actx.createBiquadFilter();
    const creakG = actx.createGain();
    creak.type = "sawtooth";
    creak.frequency.setValueAtTime(220, t0 + 0.07);
    creak.frequency.linearRampToValueAtTime(315, t0 + 0.24);
    creak.frequency.linearRampToValueAtTime(255, t0 + 0.42);
    creak.frequency.linearRampToValueAtTime(290, t0 + 0.56);
    creakF.type = "bandpass"; creakF.frequency.value = 620; creakF.Q.value = 6.0;
    creakG.gain.setValueAtTime(0.001, t0 + 0.06);
    creakG.gain.linearRampToValueAtTime(0.065, t0 + 0.14);
    creakG.gain.linearRampToValueAtTime(0.04, t0 + 0.36);
    creakG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.58);
    creak.connect(creakF); creakF.connect(creakG); creakG.connect(actx.destination);
    creak.start(t0 + 0.06); creak.stop(t0 + 0.6);

    // 3. Soft air swing whoosh of the heavy acoustic door
    const air = actx.createBufferSource();
    air.buffer = makeNoiseBuf(actx, 0.52);
    const airF = actx.createBiquadFilter();
    airF.type = "lowpass";
    airF.frequency.setValueAtTime(320, t0 + 0.06);
    airF.frequency.linearRampToValueAtTime(520, t0 + 0.28);
    airF.frequency.exponentialRampToValueAtTime(180, t0 + 0.55);
    const airG = actx.createGain();
    airG.gain.setValueAtTime(0.001, t0 + 0.05);
    airG.gain.linearRampToValueAtTime(0.14, t0 + 0.2);
    airG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
    air.connect(airF); airF.connect(airG); airG.connect(actx.destination);
    air.start(t0 + 0.05); air.stop(t0 + 0.56);
  } catch { /* audio optional */ }
}

/** Heavy theater door closing: hollow wooden thud + crisp latch lock */
export function playDoorClose(actx: AudioContext | null) {
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.01;

    // Warm low wooden thud
    const thud = actx.createOscillator();
    const thudG = actx.createGain();
    thud.type = "sine";
    thud.frequency.setValueAtTime(128, t0);
    thud.frequency.exponentialRampToValueAtTime(42, t0 + 0.14);
    thudG.gain.setValueAtTime(0.38, t0);
    thudG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.17);
    thud.connect(thudG); thudG.connect(actx.destination);
    thud.start(t0); thud.stop(t0 + 0.19);

    // Wood impact body burst
    const impact = actx.createBufferSource();
    impact.buffer = makeNoiseBuf(actx, 0.1);
    const impF = actx.createBiquadFilter();
    impF.type = "bandpass"; impF.frequency.value = 380; impF.Q.value = 1.6;
    const impG = actx.createGain();
    impG.gain.setValueAtTime(0.28, t0);
    impG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09);
    impact.connect(impF); impF.connect(impG); impG.connect(actx.destination);
    impact.start(t0); impact.stop(t0 + 0.1);

    // Final latch click
    const click = actx.createBufferSource();
    click.buffer = makeNoiseBuf(actx, 0.04);
    const clickF = actx.createBiquadFilter();
    clickF.type = "bandpass"; clickF.frequency.value = 2800; clickF.Q.value = 3.2;
    const clickG = actx.createGain();
    clickG.gain.setValueAtTime(0.2, t0 + 0.045);
    clickG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.085);
    click.connect(clickF); clickF.connect(clickG); clickG.connect(actx.destination);
    click.start(t0 + 0.045); click.stop(t0 + 0.09);
  } catch { /* audio optional */ }
}

/** Wooden stage-board shoe footstep ("cộp cộp"), alternating subtle pitch/tone left vs right foot */
export function playFootstep(actx: AudioContext | null, stepIdx: number) {
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.005;
    const alt = stepIdx % 2 === 0 ? 1 : 0.91;
    const jit = 0.96 + Math.random() * 0.08;

    // 1. Hollow oak stage-board "cộp" knock
    const knock = actx.createOscillator();
    const knockG = actx.createGain();
    knock.type = "triangle";
    knock.frequency.setValueAtTime(215 * alt * jit, t0);
    knock.frequency.exponentialRampToValueAtTime(78 * alt, t0 + 0.055);
    knockG.gain.setValueAtTime(0.3, t0);
    knockG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.075);
    knock.connect(knockG); knockG.connect(actx.destination);
    knock.start(t0); knock.stop(t0 + 0.085);

    // 2. Crisp wooden shoe heel tap transient
    const tap = actx.createBufferSource();
    tap.buffer = makeNoiseBuf(actx, 0.05);
    const tapF = actx.createBiquadFilter();
    tapF.type = "bandpass";
    tapF.frequency.value = 980 * alt * jit;
    tapF.Q.value = 2.4;
    const tapG = actx.createGain();
    tapG.gain.setValueAtTime(0.28, t0);
    tapG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.045);
    tap.connect(tapF); tapF.connect(tapG); tapG.connect(actx.destination);
    tap.start(t0); tap.stop(t0 + 0.05);

    // 3. Tiny bright click of heel contact
    const heel = actx.createBufferSource();
    heel.buffer = makeNoiseBuf(actx, 0.025);
    const heelF = actx.createBiquadFilter();
    heelF.type = "highpass"; heelF.frequency.value = 1850;
    const heelG = actx.createGain();
    heelG.gain.setValueAtTime(0.11, t0);
    heelG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.022);
    heel.connect(heelF); heelF.connect(heelG); heelG.connect(actx.destination);
    heel.start(t0); heel.stop(t0 + 0.025);
  } catch { /* audio optional */ }
}

/** Gentle comic pop chime when an MC illustration pop-up appears */
export function playCardPop(actx: AudioContext | null) {
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.005;
    const osc = actx.createOscillator();
    const g = actx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(380, t0);
    osc.frequency.exponentialRampToValueAtTime(760, t0 + 0.09);
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.09, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
    osc.connect(g); g.connect(actx.destination);
    osc.start(t0); osc.stop(t0 + 0.15);
  } catch { /* audio optional */ }
}
