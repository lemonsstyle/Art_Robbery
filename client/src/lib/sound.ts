export type SoundName =
  | "click"
  | "select"
  | "play"
  | "deal"
  | "take"
  | "steal"
  | "dog"
  | "dogGiven"
  | "dogKept"
  | "boss"
  | "bossKept"
  | "bossLost"
  | "roundStart"
  | "roundEnd"
  | "win"
  | "lose"
  | "error"
  | "prompt"
  | "tick"
  | "turn"
  | "copy"
  | "reconnect";

const MUTE_KEY = "art-robbery.muted.v1";
const MUSIC_URL = "/audio/lobby-covert-affair.mp3";
const MUSIC_VOLUME = 0.9;
const MUSIC_DUCKED_VOLUME = 0.22;
const SFX_GAIN = 0.42;
const GAME_OVER_OFFSETS = [0.2, 0.5, 0.78];

export type MusicScene = "off" | "lobby" | "game" | "gameover";

class SoundEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;
  private voiceBuffers = new Map<string, AudioBuffer>();
  private voiceLoads = new Map<string, Promise<AudioBuffer | null>>();
  private musicGain: GainNode | null = null;
  private musicElement: HTMLAudioElement | null = null;
  private musicMediaSource: MediaElementAudioSourceNode | null = null;
  private musicScene: MusicScene = "off";
  private musicStopTimer: number | null = null;
  private musicToken = 0;
  private musicStartToken = 0;
  private gameOverOffsetIndex = 0;
  private gameOverOffset = GAME_OVER_OFFSETS[0];

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
    } catch {
      // ignore storage failures
    }
    this.fadeMusicTo(this.musicTarget(), 0.25);
    if (
      !muted &&
      this.musicScene !== "off" &&
      (!this.musicElement || this.musicElement.paused)
    ) {
      this.playMusic(this.musicScene, false);
    }
    if (!muted) this.play("click");
  }

  toggle(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  unlock(): void {
    this.ensure();
    if (
      this.musicScene !== "off" &&
      (!this.musicElement || this.musicElement.paused)
    ) {
      this.playMusic(this.musicScene, false);
    }
  }

  setMusicScene(scene: MusicScene): void {
    if (this.musicScene === scene) {
      if (scene !== "off" && (!this.musicElement || this.musicElement.paused)) {
        this.playMusic(scene, false);
      }
      return;
    }
    const wasPlaying = Boolean(this.musicElement && !this.musicElement.paused);
    this.musicScene = scene;
    if (scene === "off") {
      this.fadeOutMusic();
      return;
    }
    if (scene === "gameover") {
      this.gameOverOffset =
        GAME_OVER_OFFSETS[this.gameOverOffsetIndex % GAME_OVER_OFFSETS.length];
      this.gameOverOffsetIndex += 1;
    }
    this.playMusic(scene, !wasPlaying);
  }

  preloadVoice(url: string): void {
    if (typeof window === "undefined") return;
    if (this.voiceBuffers.has(url) || this.voiceLoads.has(url)) return;
    const context = this.ensure();
    if (!context) return;
    const load = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error("voice unavailable");
        return response.arrayBuffer();
      })
      .then(
        (data) =>
          new Promise<AudioBuffer>((resolve, reject) => {
            context.decodeAudioData(data, resolve, reject);
          })
      )
      .then((buffer) => {
        this.voiceBuffers.set(url, buffer);
        return buffer;
      })
      .catch(() => null)
      .finally(() => {
        this.voiceLoads.delete(url);
      });
    this.voiceLoads.set(url, load);
  }

  playVoice(url: string | undefined): void {
    if (!url || this.muted) return;
    const context = this.ensure();
    if (!context) return;
    const start = (buffer: AudioBuffer) => {
      if (this.muted) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      const gain = context.createGain();
      gain.gain.value = 0.9;
      source.connect(gain);
      gain.connect(context.destination);
      source.start();
    };
    const play = (buffer: AudioBuffer) => {
      if (context.state === "running") start(buffer);
      else void context.resume().then(() => start(buffer)).catch(() => undefined);
    };
    const ready = this.voiceBuffers.get(url);
    if (ready) {
      play(ready);
      return;
    }
    const loading = this.voiceLoads.get(url);
    if (loading) {
      void loading.then((buffer) => {
        if (buffer) play(buffer);
      });
      return;
    }
    this.preloadVoice(url);
    void this.voiceLoads.get(url)?.then((buffer) => {
      if (buffer) play(buffer);
    });
  }

  play(name: SoundName): void {
    if (this.muted) return;
    const context = this.ensure();
    if (!context) return;
    if (context.state === "running") {
      this.render(context, name);
      return;
    }
    void context.resume().then(() => this.render(context, name)).catch(() => undefined);
  }

  private ensure(): AudioContext | null {
    if (typeof window === "undefined") return null;
    try {
      if (!this.context) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        this.context = new Ctor();
        this.master = this.context.createGain();
        this.master.gain.value = SFX_GAIN;
        this.master.connect(this.context.destination);
      }
      if (this.context.state === "suspended") void this.context.resume();
      return this.context;
    } catch {
      return null;
    }
  }

  private musicTarget(scene: MusicScene = this.musicScene): number {
    if (this.muted || scene === "off") return 0;
    return scene === "game" ? MUSIC_DUCKED_VOLUME : MUSIC_VOLUME;
  }

  private ensureMusicElement(): HTMLAudioElement | null {
    if (typeof window === "undefined") return null;
    if (!this.musicElement) {
      const audio = new Audio(MUSIC_URL);
      audio.preload = "auto";
      audio.loop = true;
      audio.volume = 0;
      this.musicElement = audio;
    }
    return this.musicElement;
  }

  private ensureMusicMediaSource(
    context: AudioContext
  ): MediaElementAudioSourceNode | null {
    const audio = this.ensureMusicElement();
    if (!audio) return null;
    if (!this.musicMediaSource) {
      const gain = this.ensureMusicGain();
      if (!gain) return null;
      try {
        this.musicMediaSource = context.createMediaElementSource(audio);
        this.musicMediaSource.connect(gain);
        audio.volume = 1;
      } catch {
        return null;
      }
    }
    return this.musicMediaSource;
  }

  private playMusic(scene: MusicScene, resetPosition: boolean): void {
    if (scene === "off") return;
    const context = this.ensure();
    const audio = this.ensureMusicElement();
    if (!context || !audio) return;
    this.cancelMusicStop();
    if (!this.ensureMusicMediaSource(context)) return;
    const token = ++this.musicStartToken;

    const start = () => {
      if (token !== this.musicStartToken || this.musicScene !== scene) return;
      if (resetPosition) {
        const target = scene === "gameover" ? audio.duration * this.gameOverOffset : 0;
        if (Number.isFinite(target)) {
          try {
            audio.currentTime = target;
          } catch {
            // metadata is not ready yet
          }
        }
      }
      const fade = scene === "game" ? 0.8 : scene === "gameover" ? 1 : 0.05;
      this.fadeMusicTo(this.musicTarget(scene), fade);
      void audio.play().catch(() => undefined);
    };

    if (resetPosition && scene === "gameover" && audio.readyState < 1) {
      audio.addEventListener("loadedmetadata", start, { once: true });
      audio.load();
      return;
    }
    start();
  }

  private ensureMusicGain(): GainNode | null {
    if (!this.context) return null;
    if (!this.musicGain) {
      this.musicGain = this.context.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.context.destination);
    }
    return this.musicGain;
  }

  private fadeMusicTo(value: number, duration: number): void {
    if (!this.musicGain || !this.context) return;
    const now = this.context.currentTime;
    const gain = this.musicGain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(value, now + Math.max(0.01, duration));
  }

  private fadeOutMusic(): void {
    this.musicStartToken += 1;
    this.fadeMusicTo(0, 0.8);
    const token = ++this.musicToken;
    if (this.musicStopTimer != null) window.clearTimeout(this.musicStopTimer);
    this.musicStopTimer = window.setTimeout(() => {
      this.musicStopTimer = null;
      if (token === this.musicToken) this.musicElement?.pause();
    }, 850);
  }

  private cancelMusicStop(): void {
    if (this.musicStopTimer != null) {
      window.clearTimeout(this.musicStopTimer);
      this.musicStopTimer = null;
    }
    this.musicToken += 1;
  }

  private render(context: AudioContext, name: SoundName): void {
    const t = context.currentTime;
    switch (name) {
      case "click":
        this.tone(context, t, { freq: 860, duration: 0.035, gain: 0.22, type: "sine" });
        break;
      case "copy":
        this.tone(context, t, { freq: 880, duration: 0.035, gain: 0.12, type: "sine" });
        this.tone(context, t + 0.05, { freq: 1174, duration: 0.05, gain: 0.1, type: "sine" });
        break;
      case "select":
        this.tone(context, t, { freq: 620, endFreq: 760, duration: 0.07, gain: 0.24, type: "triangle" });
        break;
      case "play":
        this.noise(context, t, { duration: 0.09, gain: 0.18, type: "highpass", freq: 900 });
        this.tone(context, t + 0.01, { freq: 190, endFreq: 150, duration: 0.1, gain: 0.2, type: "sine" });
        break;
      case "deal":
        this.noise(context, t, { duration: 0.05, gain: 0.1, type: "highpass", freq: 1200 });
        this.noise(context, t + 0.06, { duration: 0.05, gain: 0.09, type: "highpass", freq: 1600 });
        this.noise(context, t + 0.12, { duration: 0.07, gain: 0.08, type: "bandpass", freq: 900, endFreq: 1500 });
        this.tone(context, t + 0.02, { freq: 180, endFreq: 140, duration: 0.12, gain: 0.12, type: "sine" });
        break;
      case "take":
        this.tone(context, t, { freq: 680, endFreq: 920, duration: 0.08, gain: 0.22, type: "triangle" });
        this.tone(context, t + 0.055, { freq: 1080, duration: 0.05, gain: 0.12, type: "sine" });
        break;
      case "steal":
        this.noise(context, t, { duration: 0.16, gain: 0.24, type: "bandpass", freq: 1500, endFreq: 380 });
        this.tone(context, t + 0.03, { freq: 150, endFreq: 95, duration: 0.16, gain: 0.26, type: "sawtooth" });
        break;
      case "dog":
        this.tone(context, t, { freq: 210, endFreq: 180, duration: 0.08, gain: 0.22, type: "square" });
        this.tone(context, t + 0.11, { freq: 250, endFreq: 205, duration: 0.07, gain: 0.18, type: "square" });
        break;
      case "dogGiven":
        this.tone(context, t, { freq: 500, endFreq: 760, duration: 0.08, gain: 0.16, type: "triangle" });
        this.tone(context, t + 0.09, { freq: 760, endFreq: 980, duration: 0.07, gain: 0.12, type: "sine" });
        break;
      case "dogKept":
        this.tone(context, t, { freq: 300, endFreq: 230, duration: 0.12, gain: 0.16, type: "triangle" });
        this.tone(context, t + 0.08, { freq: 180, endFreq: 140, duration: 0.14, gain: 0.13, type: "sine" });
        break;
      case "boss":
        this.tone(context, t, { freq: 110, endFreq: 104, duration: 0.42, gain: 0.28, type: "sine" });
        this.tone(context, t, { freq: 165, endFreq: 160, duration: 0.3, gain: 0.16, type: "triangle" });
        break;
      case "bossKept":
        this.tone(context, t, { freq: 98, duration: 0.45, gain: 0.12, type: "sine" });
        this.arpeggio(context, t, [196, 247, 294], 0.09, 0.14);
        break;
      case "bossLost":
        this.tone(context, t, { freq: 180, endFreq: 90, duration: 0.35, gain: 0.18, type: "sawtooth" });
        this.tone(context, t + 0.1, { freq: 120, endFreq: 70, duration: 0.3, gain: 0.13, type: "sine" });
        break;
      case "roundStart":
        this.arpeggio(context, t, [392, 523], 0.08, 0.18);
        break;
      case "roundEnd":
        this.arpeggio(context, t, [523, 659, 784], 0.09, 0.18);
        break;
      case "win":
        this.arpeggio(context, t, [523, 659, 784, 1046], 0.1, 0.22);
        break;
      case "lose":
        this.arpeggio(context, t, [392, 349, 262], 0.13, 0.18);
        break;
      case "error":
        this.tone(context, t, { freq: 145, endFreq: 110, duration: 0.16, gain: 0.24, type: "square" });
        break;
      case "prompt":
        this.arpeggio(context, t, [880, 1174], 0.07, 0.16);
        break;
      case "tick":
        this.tone(context, t, { freq: 1320, duration: 0.025, gain: 0.09, type: "sine" });
        break;
      case "turn":
        this.tone(context, t, { freq: 660, duration: 0.05, gain: 0.14, type: "sine" });
        break;
      case "reconnect":
        this.arpeggio(context, t, [440, 660], 0.09, 0.14);
        break;
    }
  }

  private tone(
    context: AudioContext,
    start: number,
    options: {
      freq: number;
      endFreq?: number;
      duration: number;
      gain: number;
      type: OscillatorType;
    }
  ): void {
    if (!this.master) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = options.type;
    oscillator.frequency.setValueAtTime(options.freq, start);
    if (options.endFreq) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(20, options.endFreq),
        start + options.duration
      );
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(options.gain, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + options.duration + 0.02);
  }

  private noise(
    context: AudioContext,
    start: number,
    options: {
      duration: number;
      gain: number;
      type: BiquadFilterType;
      freq: number;
      endFreq?: number;
    }
  ): void {
    if (!this.master) return;
    const length = Math.max(1, Math.floor(context.sampleRate * options.duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) {
      data[index] = Math.random() * 2 - 1;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = options.type;
    filter.frequency.setValueAtTime(options.freq, start);
    if (options.endFreq) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, options.endFreq),
        start + options.duration
      );
    }
    const gain = context.createGain();
    gain.gain.setValueAtTime(options.gain, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + options.duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(start);
    source.stop(start + options.duration + 0.02);
  }

  private arpeggio(
    context: AudioContext,
    start: number,
    notes: number[],
    step: number,
    gain: number
  ): void {
    notes.forEach((freq, index) => {
      this.tone(context, start + index * step, {
        freq,
        duration: 0.16,
        gain,
        type: "sine"
      });
    });
  }
}

export const sound = new SoundEngine();
