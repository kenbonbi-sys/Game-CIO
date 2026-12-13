import { test } from "node:test";
import assert from "node:assert/strict";
import { Show } from "../lib/show.js";
import { TIMING, MC_LINES, parseYoutubeId } from "../shared/show.js";

/** a Show with a fake clock: tick(ms) fires due timers in order */
function rig() {
  let t = 1_000_000;
  const timers = [];
  const show = new Show({
    now: () => t,
    setTimer: (fn, ms) => { const h = { at: t + ms, fn }; timers.push(h); return h; },
    clearTimer: (h) => { const i = timers.indexOf(h); if (i >= 0) timers.splice(i, 1); },
  });
  const tick = (ms) => {
    const end = t + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const h = timers[0];
      if (!h || h.at > end) break;
      timers.shift();
      t = h.at;
      h.fn();
    }
    t = end;
  };
  return { show, tick };
}
const online = (show, n) => Array.from({ length: n }, (_, i) => {
  const { id } = show.join(`P${i}`);
  const p = show.players.get(id);
  p.conns = 1;
  return p;
});

test("join, look and seats", () => {
  const { show } = rig();
  const [a, b] = online(show, 2);
  assert.equal(show.join("   ").error, "Bạn chưa nhập tên");
  assert.ok(show.takeSeat(a, 12).ok);
  assert.equal(show.takeSeat(b, 12).error, "Ghế này vừa có người ngồi");
  assert.ok(show.takeSeat(a, 3).ok);
  assert.equal(show.seats[12], null);
  assert.ok(show.takeSeat(b, 12).ok);
  assert.ok(show.moveSeat(a.id, 12)); // swap
  assert.equal(a.seat, 12);
  assert.equal(b.seat, 3);
  show.setLook(a, { hair: "long", topColor: "#nothex", skin: 99 });
  assert.equal(a.look.hair, "long");
  assert.equal(a.look.skin, 0);
  assert.notEqual(a.look.topColor, "#nothex");
});

test("the whole show runs by itself once started", () => {
  const { show, tick } = rig();
  const players = online(show, 3);
  assert.ok(show.start());
  assert.equal(show.phase, "curtain");
  tick((TIMING.swing + TIMING.curtain) * 1000 + 10);
  assert.equal(show.phase, "mc");
  // the projector reports each line as spoken
  for (let i = 0; i < MC_LINES.length; i++) {
    assert.equal(show.mcLine, i);
    assert.ok(show.lineSpoken(i));
    tick(TIMING.lineGap * 1000 + 10);
  }
  assert.equal(show.phase, "mcExit");
  tick(TIMING.mcOut * 1000 + 10);
  assert.equal(show.phase, "film");
  assert.equal(show.seg, "common");
  assert.equal(show.segmentEnded(show.segToken - 1), false); // stale report
  assert.ok(show.segmentEnded(show.segToken));
  assert.equal(show.phase, "vote");
  show.castVote(players[0], "C");
  show.castVote(players[1], "C");
  show.castVote(players[2], "B");
  // everyone voted: countdown shrinks to the grace period
  tick(TIMING.allVotedGrace * 1000 + 10);
  assert.equal(show.phase, "result");
  assert.equal(show.result.winner, "C");
  assert.deepEqual(show.result.tally, { A: 0, B: 1, C: 2 });
  tick(TIMING.result * 1000 + 10);
  assert.equal(show.phase, "film");
  assert.equal(show.seg, "C");
  show.segmentEnded(show.segToken);
  assert.equal(show.phase, "lesson");
  assert.equal(show.ending, "C");
  assert.deepEqual(show.path, ["common", "C"]);
  assert.deepEqual(show.visitedEndings, ["C"]);
  assert.equal(show.recommendedFlashback(), "c1");
  // big button from lesson launches flashback rewind back to choice 1
  assert.ok(show.next());
  assert.equal(show.phase, "flashback");
  assert.equal(show.flashbackState.toChoice, "c1");
  assert.deepEqual(show.flashbackState.chain, ["C"]);
  tick(TIMING.flashback * 1000 + 10);
  assert.equal(show.phase, "vote");
  assert.equal(show.vote.id, "c1");
  assert.equal(show.optionStatus().c1.C, "done");
  assert.equal(show.optionStatus().c1.A, null);
  // finish wraps up the show
  assert.ok(show.finish());
  assert.equal(show.phase, "end");
});

test("flashback smart recommendation walks A1 -> c2 -> A2 -> c1 -> end", () => {
  const { show, tick } = rig();
  show.playSegment("A");
  show.playSegment("A1");
  show.segmentEnded(show.segToken);
  assert.equal(show.phase, "lesson");
  assert.equal(show.recommendedFlashback(), "c2");
  assert.equal(show.optionStatus().c1.A, "partial");
  assert.equal(show.optionStatus().c2.A1, "done");
  assert.equal(show.optionStatus().c2.A2, null);

  // flashback to c2 rewinds A1
  assert.ok(show.next());
  assert.equal(show.phase, "flashback");
  assert.equal(show.flashbackState.toChoice, "c2");
  assert.deepEqual(show.flashbackState.chain, ["A1"]);
  tick(TIMING.flashback * 1000 + 10);
  assert.equal(show.phase, "vote");
  assert.equal(show.vote.id, "c2");

  // finish A2: now both A1 and A2 are done, so recommended flashback jumps back to c1 through [A2, A]
  show.playSegment("A2");
  show.segmentEnded(show.segToken);
  assert.equal(show.phase, "lesson");
  assert.equal(show.optionStatus().c1.A, "done");
  assert.equal(show.recommendedFlashback(), "c1");
  assert.ok(show.next());
  assert.equal(show.phase, "flashback");
  assert.equal(show.flashbackState.toChoice, "c1");
  assert.deepEqual(show.flashbackState.chain, ["A2", "A"]);

  // after watching B and C as well, all 4 endings are visited so next() ends the show
  show.playSegment("B");
  show.segmentEnded(show.segToken);
  show.playSegment("C");
  show.segmentEnded(show.segToken);
  assert.equal(show.recommendedFlashback(), null);
  assert.ok(show.next());
  assert.equal(show.phase, "end");
});

test("autoFlashback automatically rewinds after lessonHold", () => {
  const { show, tick } = rig();
  show.setSetting("autoFlashback", true);
  show.playSegment("B");
  show.segmentEnded(show.segToken);
  assert.equal(show.phase, "lesson");
  tick(TIMING.lessonHold * 1000 + 10);
  assert.equal(show.phase, "flashback");
  assert.equal(show.flashbackState.toChoice, "c1");
  tick(TIMING.flashback * 1000 + 10);
  assert.equal(show.phase, "vote");
});

test("a line nobody reports still moves on", () => {
  const { show, tick } = rig();
  show.start();
  tick(60_000);
  assert.notEqual(show.phase, "curtain");
  assert.ok(["mc", "mcExit", "film"].includes(show.phase));
});

test("votes can change until the close; moderator can override", () => {
  const { show, tick } = rig();
  const [a, b] = online(show, 2);
  show.openVote("c2");
  assert.deepEqual(show.path, ["common", "A"]);
  show.castVote(a, "A1");
  show.castVote(a, "A2");
  assert.deepEqual(show.vote.tally, { A1: 0, A2: 1 });
  assert.equal(show.castVote(a, "Z").error, "Lựa chọn không hợp lệ");
  show.closeVote();
  assert.equal(show.result.winner, "A2");
  assert.equal(show.castVote(b, "A1").error, "Bình chọn đã đóng");
  show.setWinner("A1");
  assert.equal(show.result.winner, "A1");
  assert.ok(show.result.forced);
  tick(TIMING.result * 1000 + 10);
  assert.equal(show.seg, "A1");
});

test("tie and empty votes pick among the leaders", () => {
  const { show } = rig();
  const [a, b] = online(show, 2);
  show.openVote("c1");
  show.castVote(a, "A");
  show.castVote(b, "B");
  show.closeVote();
  assert.ok(show.result.tie);
  assert.ok(["A", "B"].includes(show.result.winner));
  show.openVote("c1");
  show.closeVote();
  assert.ok(show.result.noVotes);
});

test("editing an MC line drops its recording", () => {
  const { show } = rig();
  show.audioFor = () => true;
  assert.equal(show.lineAudio(0), "/audio/mc-l1.mp3");
  show.setLineText(0, "Chào cả nhà!");
  assert.equal(show.lineAudio(0), null);
  show.setLineText(0, MC_LINES[0].text);
  assert.equal(show.lineAudio(0), "/audio/mc-l1.mp3");
});

test("reactions are rate limited and muted during the film by default", () => {
  const { show, tick } = rig();
  const got = [];
  show.onReact = (r) => got.push(r);
  const [a] = online(show, 1);
  show.react(a, "👏");
  show.react(a, "👏");
  tick(1000);
  show.react(a, "😂");
  assert.equal(got.length, 2);
  show.playSegment("common");
  tick(1000);
  show.react(a, "😂");
  assert.equal(got.length, 2);
});

test("parseYoutubeId handles watch, youtu.be, shorts, embed, music and rejects bad links", () => {
  assert.equal(parseYoutubeId("https://www.youtube.com/watch?v=jfKfPfyJRdk"), "jfKfPfyJRdk");
  assert.equal(parseYoutubeId("https://youtu.be/jfKfPfyJRdk?t=30"), "jfKfPfyJRdk");
  assert.equal(parseYoutubeId("https://music.youtube.com/watch?v=jfKfPfyJRdk&si=abc"), "jfKfPfyJRdk");
  assert.equal(parseYoutubeId("https://www.youtube.com/shorts/jfKfPfyJRdk"), "jfKfPfyJRdk");
  assert.equal(parseYoutubeId("https://www.youtube.com/embed/jfKfPfyJRdk"), "jfKfPfyJRdk");
  assert.equal(parseYoutubeId("jfKfPfyJRdk"), "jfKfPfyJRdk");
  assert.equal(parseYoutubeId("https://example.com/video"), null);
  assert.equal(parseYoutubeId("not-a-valid-id"), null);
});

test("lobby music supports YouTube link, mute/unmute, pause, volume and clear", () => {
  const { show } = rig();
  assert.equal(show.setMusic({ url: "https://example.com/nope" }).error, "Link YouTube không hợp lệ");
  const r = show.setMusic({ url: "https://youtu.be/jfKfPfyJRdk" });
  assert.ok(r.ok);
  assert.equal(show.music.videoId, "jfKfPfyJRdk");
  assert.equal(show.music.playing, true);
  assert.equal(show.music.muted, false);
  show.setMusic({ muted: true });
  assert.equal(show.music.muted, true);
  show.setMusic({ muted: false });
  assert.equal(show.music.muted, false);
  show.setMusic({ playing: false, volume: 120 });
  assert.equal(show.music.playing, false);
  assert.equal(show.music.volume, 100);
  // resetShow preserves configured lobby music
  show.resetShow();
  assert.equal(show.music.videoId, "jfKfPfyJRdk");
  show.setMusic({ clear: true });
  assert.equal(show.music.videoId, "");
  assert.equal(show.music.playing, false);
});

test("wipeAll forgets everything, like a fresh server", () => {
  const kicked = [];
  const show = new Show({ setTimer: () => null, clearTimer: () => {}, onKick: (id, wipe) => kicked.push([id, wipe]) });
  const [a, b] = online(show, 2);
  show.takeSeat(a, 3);
  show.setSetting("autoMc", false);
  show.setLineText(0, "Câu đã sửa");
  show.liveAudio.set("Câu đã sửa", "/live-audio/x.mp3");
  show.setMusic({ url: "https://youtu.be/dQw4w9WgXcQ" });
  show.start();

  show.wipeAll();
  assert.deepEqual(kicked, [[a.id, true], [b.id, true]]);
  assert.equal(show.players.size, 0);
  assert.ok(show.seats.every((s) => s === null));
  assert.equal(show.phase, "lobby");
  assert.equal(show.settings.autoMc, true);
  assert.deepEqual(show.mc, MC_LINES.map((l) => ({ ...l })));
  assert.equal(show.liveAudio.size, 0);
  assert.equal(show.music.url, "");
  assert.equal(show.log.length, 1);
});

test("each gender only wears its own options, and switching gender re-dresses", async () => {
  const { cleanLook, genderDefaults, randomLook, optionsFor, HAIR_STYLES, BY_GENDER } = await import("../shared/looks.js");
  assert.deepEqual(optionsFor("male", "hair", HAIR_STYLES).map((o) => o.id), ["hair", "cap"]);
  assert.deepEqual(optionsFor("female", "hair", HAIR_STYLES).map((o) => o.id), ["long", "bun"]);
  // a look a modified phone sends is cleaned to the gender's options
  const m = cleanLook({ gender: "male", hair: "bun", bottom: "skirt", build: "slim", acc: "tie" });
  assert.deepEqual([m.hair, m.bottom, m.build, m.acc], ["hair", "pants", "adult", "tie"]);
  const f = genderDefaults(m, "female");
  assert.deepEqual([f.gender, f.hair, f.bottom, f.build, f.acc], ["female", "long", "pants", "adult", "none"]);
  assert.equal(cleanLook({ glasses: "3d" }).glasses, "3d");
  assert.equal(cleanLook({ glasses: true }).glasses, "round");
  assert.equal(cleanLook({ glasses: false }).glasses, "none");
  let seed = 1;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 300; i++) {
    const l = randomLook(rand);
    for (const [field, ok] of Object.entries(BY_GENDER[l.gender])) assert.ok(ok.includes(l[field]), `${l.gender} ${field}=${l[field]}`);
  }
});
