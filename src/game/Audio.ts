import type { Effect } from "./Simulation";

export class ForestAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
  private last = new Map<Effect, number>();
  private nextNote = 0;
  private beat = 0;
  muted = false;
  start() {
    if (!this.context) {
      const ctx = (this.context = new AudioContext());
      const output = (this.master = ctx.createGain());
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -16;
      limiter.ratio.value = 5;
      limiter.knee.value = 8;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.14;
      output.connect(limiter).connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      output.gain.value = this.muted ? 0 : 0.5;
    }
    void this.context.resume();
  }
  toggle() {
    this.muted = !this.muted;
    if (this.context && this.master)
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.context.currentTime, 0.02);
  }
  private tone(
    hz: number,
    end: number,
    duration: number,
    level: number,
    type: OscillatorType = "sine",
    delay = 0,
    attack = 0.01,
  ) {
    const ctx = this.context;
    if (!ctx || !this.master || this.muted) return;
    const source = ctx.createOscillator(),
      gain = ctx.createGain(),
      time = ctx.currentTime + delay;
    source.type = type;
    source.frequency.setValueAtTime(hz, time);
    source.frequency.exponentialRampToValueAtTime(end, time + duration);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(level, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    source.connect(gain);
    gain.connect(this.master);
    source.start(time);
    source.stop(time + duration);
  }
  private bark(delay: number, pitch: number) {
    this.tone(430 * pitch, 175 * pitch, 0.17, 0.13, "sawtooth", delay, 0.004);
    this.tone(880 * pitch, 350 * pitch, 0.12, 0.045, "triangle", delay, 0.004);
    this.rustle(1500, 420, 0.13, 0.2, delay, 0.004);
  }
  // A short band of filtered air gives each cue a softer, physical onset.
  private rustle(from: number, to: number, duration: number, level: number, delay = 0, attack = 0.008) {
    const ctx = this.context;
    if (!ctx || !this.noise || !this.master) return;
    const t = ctx.currentTime + delay;
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    source.buffer = this.noise;
    filter.type = "bandpass";
    filter.Q.value = 0.85;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + duration);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(t, Math.random() * 0.35);
    source.stop(t + duration);
  }
  ambient(boss: boolean) {
    if (!this.context || this.context.currentTime < this.nextNote) return;
    this.nextNote = this.context.currentTime + (boss ? 0.75 : 1.7);
    const root = [146.83, 110, 130.81, 98][Math.floor(this.beat / 4) % 4];
    const note = [2, 3, 4, 6, 4, 3, 4, 2][this.beat % 8] * root;
    if (this.beat % 2 === 0)
      for (const ratio of [1, 1.498, 2.005])
        this.tone(root * ratio, root * ratio, 7, 0.068, "sine", 0, 1.6);
    this.tone(note, note, 2.8, 0.048);
    if (boss) this.tone(115, 49, 0.52, 0.19, "triangle");
    this.beat++;
  }
  effect(fx: Effect) {
    if (!this.context || this.muted) return;
    const now = this.context.currentTime;
    // Coalesce simultaneous hits from an area attack into a single accent.
    if (now - (this.last.get(fx) ?? -1) < (fx === "land" ? 0.12 : 0.054)) return;
    this.last.set(fx, now);
    const pitch = 0.96 + Math.random() * 0.08;
    if (fx === "bloom" || fx === "save" || fx === "win" || fx === "break") {
      if (fx === "break") {
        this.rustle(3600, 580, 0.22, 0.39);
        this.tone(179, 53, 0.26, 0.32, "triangle", 0, 0.003);
      }
      [392, 494, 587, 784, 988]
        .slice(0, fx === "break" ? 2 : 5)
        .forEach((f, i) => this.tone(f, f, fx === "break" ? 0.56 : 1.6, 0.145, "sine", 0.11 * i));
    } else if (fx === "block") {
      this.rustle(3500, 870, 0.13, 0.29);
      for (const r of [1, 1.54, 2.57]) this.tone(640 * r, 580 * r, 0.33, 0.128 / r, "sine", 0, 0.003);
    } else if (fx === "slam") {
      this.tone(148, 38, 0.38, 0.38, "triangle", 0, 0.004);
      this.tone(79, 34, 0.57, 0.31, "sine", 0.033);
      this.rustle(2350, 140, 0.37, 0.65, 0, 0.004);
      for (let i = 0; i < 6; i++) this.rustle(740 + i * 170, 135, 0.17, 0.27 - i * 0.029, 0.075 * i + 0.06);
    } else if (fx === "approach") {
      this.tone(587, 587, 0.32, 0.105, "sine", 0, 0.021);
      this.tone(1174, 1174, 0.18, 0.036);
    } else if (fx === "catch") {
      this.tone(784, 784, 0.48, 0.145);
      this.tone(1175, 1175, 0.42, 0.088, "sine", 0.043);
      this.rustle(1450, 390, 0.18, 0.16);
    } else if (fx === "charge") {
      this.tone(164, 87, 0.152, 0.24, "triangle", 0, 0.006);
      this.rustle(890, 3800, 0.235, 0.32, 0, 0.09);
      this.tone(294, 880, 0.238, 0.12, "sine", 0, 0.068);
    } else if (fx === "land" || fx === "crack") {
      const crack = fx === "crack";
      this.tone((crack ? 195 : 126) * pitch, 54, 0.18, crack ? 0.28 : 0.185, "triangle", 0, 0.004);
      this.rustle(crack ? 3700 : 1360, 310, 0.21, crack ? 0.49 : 0.26);
      if (crack) this.rustle(2100, 440, 0.26, 0.32, 0.055);
    } else if (fx === "jump" || fx === "boost" || fx === "spring" || fx === "launch") {
      this.rustle(500, 2300, 0.28, 0.23);
      this.tone(149 * pitch, 67, 0.13, 0.16, "triangle", 0, 0.004);
      if (fx === "boost") {
        this.tone(246, 493, 0.25, 0.2, "triangle", 0.01);
        this.tone(659, 740, 0.41, 0.104, "sine", 0.074);
        this.tone(988, 988, 0.46, 0.059, "sine", 0.108);
      } else if (fx === "spring" || fx === "launch") {
        this.tone(fx === "spring" ? 162 : 296, 702, 0.32, 0.21, "triangle");
        this.tone(887, 988, 0.43, 0.077, "sine", 0.09);
      } else this.tone(206 * pitch, 403, 0.18, 0.112);
    } else if (fx === "hurt" || fx === "drop" || fx === "hit") {
      const hit = fx === "hit";
      this.rustle(hit ? 3100 : 1330, 290, 0.19, 0.42, 0, 0.003);
      this.tone((hit ? 243 : 146) * pitch, 42, hit ? 0.22 : 0.4, 0.38, "triangle", 0, 0.003);
      this.tone(hit ? 114 : 81, 41, 0.27, 0.17);
      if (fx === "hurt") this.tone(337, 166, 0.29, 0.11, "triangle", 0.032);
    } else if (fx === "spit") {
      this.tone(610, 199, 0.23, 0.139, "triangle");
      this.rustle(960, 2100, 0.13, 0.13);
    } else if (fx === "bite") {
      this.rustle(1370, 285, 0.115, 0.44);
      for (const ratio of [1, 2, 3])
        this.tone(212 * pitch * ratio, 82 * ratio, 0.164, 0.19 / ratio, "triangle", 0.009);
    } else if (fx === "howl") {
      for (const h of [1, 2, 3.06]) {
        this.tone(187 * h, 347 * h, 0.86, 0.174 / h, "triangle", 0.026, 0.076);
        this.tone(316 * h, 265 * h, 0.51, 0.071 / h, "sine", 0.41, 0.068);
      }
      // Three barks over the growl, each a dropping voiced pitch with breath on top.
      this.bark(0.02, 1);
      this.bark(0.24, 0.92);
      this.bark(0.46, 0.84);
    } else {
      const heavy = fx === "cleave" || fx === "dash";
      this.rustle(heavy ? 2700 : 1660, 210, heavy ? 0.42 : 0.28, heavy ? 0.62 : 0.36, 0, 0.048);
      this.tone(heavy ? 316 : 187, 62, 0.21, heavy ? 0.17 : 0.091, "triangle", 0.021);
      if (fx === "cleave") {
        this.tone(117, 48, 0.34, 0.27, "triangle", 0, 0.005);
        this.tone(880, 440, 0.49, 0.115, "sine", 0.046);
        this.tone(1319, 659, 0.59, 0.059, "sine", 0.081);
      }
    }
  }
}
