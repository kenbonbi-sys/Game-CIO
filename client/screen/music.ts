// Lobby background music powered by the official YouTube IFrame Player API.
// Plays & loops smoothly in the lobby, supports instant mute/unmute + volume control from /host,
// and gracefully fades out when the show leaves the lobby so it never clashes with the MC or film.
export type MusicState = {
  url: string;
  videoId: string;
  title: string;
  playing: boolean;
  muted: boolean;
  volume: number;
  error: string;
};

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<any> | null = null;
function loadYtApi(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT); };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    document.head.appendChild(s);
  });
  return apiPromise;
}

const YT_ERR: Record<number, string> = {
  2: "Mã video YouTube không hợp lệ",
  5: "Trình duyệt không phát được video này",
  100: "Video không tồn tại hoặc đang ở chế độ riêng tư",
  101: "Chủ video tắt phát nhúng (error 101) — hãy thử link khác",
  150: "Chủ video tắt phát nhúng (error 150) — hãy thử link khác",
};

export class LobbyMusicPlayer {
  private mountEl: HTMLElement;
  private preview: boolean;
  private onError: (msg: string) => void;
  private onTitle: (videoId: string, title: string) => void;
  private player: any = null;
  private ready = false;
  private creating = false;
  private loadedId = "";
  private reportedTitleId = "";
  private lastDesiredPlay = false;
  private lastMuted: boolean | null = null;
  private curVol = 0;
  private lastTick = performance.now();
  private state: MusicState | null = null;
  private inLobby = true;
  private armed = false;

  constructor(mountEl: HTMLElement, preview: boolean, onError: (msg: string) => void, onTitle: (videoId: string, title: string) => void = () => {}) {
    this.mountEl = mountEl;
    this.preview = preview;
    this.onError = onError;
    this.onTitle = onTitle;
  }

  /** Called when the user clicks "Bật máy chiếu" (user gesture unlocks unmuted audio). */
  setArmed(on: boolean) {
    this.armed = on;
    this.applyImmediate();
  }

  /** Update desired state from server SSE snapshot. */
  sync(music: MusicState | null | undefined, phase: string) {
    this.state = music ?? null;
    this.inLobby = phase === "lobby";
    if (this.preview || !this.state?.videoId) {
      if (this.ready && this.player && !this.state?.videoId) {
        try { this.player.stopVideo(); } catch { /* ok */ }
        this.loadedId = "";
      }
      return;
    }
    this.ensurePlayer(this.state.videoId);
    this.applyImmediate();
  }

  private async ensurePlayer(videoId: string) {
    if (this.player || this.creating) return;
    this.creating = true;
    try {
      const YT = await loadYtApi();
      const target = document.createElement("div");
      this.mountEl.innerHTML = "";
      this.mountEl.appendChild(target);
      this.loadedId = videoId;
      this.player = new YT.Player(target, {
        width: "240",
        height: "135",
        videoId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          loop: 1,
          modestbranding: 1,
          playsinline: 1,
          playlist: videoId,
          rel: 0,
          origin: location.origin,
        },
        events: {
          onReady: () => {
            this.ready = true;
            this.creating = false;
            this.applyImmediate(true);
          },
          onStateChange: (e: any) => {
            // Grab real video title from the YouTube player if server oEmbed didn't provide one
            if (this.state?.videoId && !this.state.title && this.reportedTitleId !== this.state.videoId) {
              try {
                const vd = this.player.getVideoData?.();
                if (vd?.title) {
                  this.reportedTitleId = this.state.videoId;
                  this.onTitle(this.state.videoId, vd.author ? `${vd.title} · ${vd.author}` : vd.title);
                }
              } catch { /* ok */ }
            }
            // Loop cleanly when finished (0 = ENDED)
            if (e.data === 0 && this.inLobby && this.state?.playing && this.state.videoId) {
              try { this.player.seekTo(0, true); this.player.playVideo(); } catch { /* ok */ }
            }
          },
          onError: (e: any) => {
            const msg = YT_ERR[Number(e.data)] ?? `Lỗi phát YouTube (${e.data})`;
            this.onError(msg);
          },
        },
      });
    } catch {
      this.creating = false;
    }
  }

  private applyImmediate(force = false) {
    if (this.preview || !this.ready || !this.player || !this.state) return;
    const m = this.state;
    if (!m.videoId) {
      try { this.player.stopVideo(); } catch { /* ok */ }
      this.loadedId = "";
      return;
    }
    try {
      if (m.videoId !== this.loadedId) {
        this.loadedId = m.videoId;
        this.player.loadVideoById({ videoId: m.videoId, startSeconds: 0 });
        this.curVol = 0;
        force = true;
      }
      const wantMuted = m.muted || !this.armed;
      if (force || wantMuted !== this.lastMuted) {
        this.lastMuted = wantMuted;
        if (wantMuted) this.player.mute();
        else {
          this.player.unMute();
          const v = this.inLobby && m.playing ? m.volume : 0;
          this.curVol = v;
          this.player.setVolume(Math.round(v));
        }
      }
      const wantPlay = this.inLobby && m.playing;
      if (force || wantPlay !== this.lastDesiredPlay) {
        this.lastDesiredPlay = wantPlay;
        if (wantPlay) {
          this.player.playVideo();
        } else if (!this.inLobby) {
          // Leaving lobby: let tick() smoothly fade volume down before pausing
        } else {
          this.player.pauseVideo();
        }
      }
    } catch { /* ignore transient YT iframe readiness races */ }
  }

  /** Called every animation frame to smoothly fade lobby music out when curtain starts (or back in on lobby return). */
  tick() {
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - this.lastTick) / 1000));
    this.lastTick = now;
    if (this.preview || !this.ready || !this.player || !this.state?.videoId) return;
    const m = this.state;
    const audible = this.inLobby && m.playing && !m.muted && this.armed;
    const target = audible ? m.volume : 0;
    if (Math.abs(this.curVol - target) > 0.4) {
      const rate = target > this.curVol ? 55 : 42; // ~1.5s smooth fade-out into curtain
      this.curVol = target > this.curVol ? Math.min(target, this.curVol + dt * rate) : Math.max(target, this.curVol - dt * rate);
      try {
        this.player.setVolume(Math.round(this.curVol));
        if (this.curVol <= 0.5 && !this.inLobby) this.player.pauseVideo();
      } catch { /* ok */ }
    }
  }
}
