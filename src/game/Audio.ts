import { entrance } from "./Boss";
import { moodOf, play, stepsIn, stepTime, type Mood, type Note } from "./Score";
import { bossHP, type Effect, type Simulation } from "./Simulation";

const acts = { fall: 1, dark: 1, clash: 1, cut: 1, free: 1 };

export class ForestAudio {
  private context?: AudioContext;
  private master?: GainNode;
  // The music plays through a bus of its own, so it can be cut off in the middle of a chord.
  private score?: GainNode;
  private scoring = false;
  // Everything on the music's bus passes a veil that closes as she tires, and rings on in the trees.
  private veil?: BiquadFilterNode;
  private echo?: GainNode;
  private room?: DelayNode;
  private weary = 0;
  private mood: Mood = { area: -1, weary: 0, drive: 1, sky: false };
  private ahead = 0; // How early the notes of this step were called for.
  private noise?: AudioBuffer;
  private last = new Map<Effect, number>();
  private nextNote = 0;
  private beat = 0;
  private theme = "";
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
      this.veil = ctx.createBiquadFilter();
      this.veil.type = "lowpass";
      this.veil.frequency.value = 18000;
      this.veil.connect(output);
      const delay = ctx.createDelay(1),
        again = ctx.createGain(),
        soft = ctx.createBiquadFilter();
      this.echo = ctx.createGain();
      delay.delayTime.value = 0.36;
      again.gain.value = 0.36;
      soft.type = "lowpass";
      soft.frequency.value = 2400;
      this.echo.gain.value = 0;
      delay.connect(soft).connect(again).connect(delay);
      soft.connect(this.echo).connect(this.veil);
      this.room = delay;
      output.gain.value = this.muted ? 0 : 0.5;
    }
    void this.context.resume();
  }
  // Hold every note where it is while the game is paused.
  rest() {
    void this.context?.suspend();
  }
  // Sudden silence. The old notes fade with their bus and the next ones get a new one.
  private hush(fade = 0.09) {
    const ctx = this.context;
    if (!ctx || !this.master) return;
    if (this.score) {
      this.score.gain.setValueAtTime(1, ctx.currentTime);
      this.score.gain.linearRampToValueAtTime(0, ctx.currentTime + fade);
    }
    this.score = ctx.createGain();
    this.score.connect(this.veil!);
    this.score.connect(this.room!);
  }
  private get out() {
    return (this.scoring && this.score) || this.master!;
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
      time = ctx.currentTime + this.ahead + delay;
    source.type = type;
    source.frequency.setValueAtTime(hz, time);
    source.frequency.exponentialRampToValueAtTime(end, time + duration);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(level, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    source.connect(gain);
    gain.connect(this.out);
    source.start(time);
    source.stop(time + duration);
  }
  // A few syllables of nobody's language: a hum through a mouth that opens and closes.
  private mumble(base: number, tune: number[], level: number, mouth = 900, type: OscillatorType = "sawtooth", pace = 0.13) {
    const ctx = this.context;
    if (!ctx || !this.master || this.muted) return;
    let t = ctx.currentTime;
    for (const step of tune) {
      const length = pace * (0.8 + Math.random() * 0.5), hz = base * 2 ** ((step + Math.random() - 0.5) / 12);
      const voice = ctx.createOscillator(), vowel = ctx.createBiquadFilter(), gain = ctx.createGain();
      voice.type = type;
      voice.frequency.setValueAtTime(hz, t);
      voice.frequency.exponentialRampToValueAtTime(hz * 0.93, t + length);
      vowel.type = "bandpass";
      vowel.Q.value = 2.2;
      vowel.frequency.setValueAtTime(mouth * (0.55 + Math.random() * 0.25), t);
      vowel.frequency.linearRampToValueAtTime(mouth * (0.95 + Math.random() * 0.5), t + length * 0.5);
      vowel.frequency.linearRampToValueAtTime(mouth * 0.6, t + length);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(level, t + length * 0.3);
      gain.gain.linearRampToValueAtTime(0, t + length);
      voice.connect(vowel).connect(gain).connect(this.out);
      voice.start(t);
      voice.stop(t + length + 0.02);
      t += length * (1 + Math.random() * 0.25);
    }
  }
  // One laugh, and how fast it falls about.
  private giggle(base: number, times: number, level: number, delay = 0) {
    for (let i = 0; i < times; i++) {
      const hz = base * (1.12 - 0.035 * i);
      this.tone(hz, hz * 0.8, 0.1, level, "triangle", delay + i * 0.135, 0.012);
      this.tone(hz * 2, hz * 1.7, 0.07, level * 0.35, "sine", delay + i * 0.135, 0.01);
      this.rustle(1500, 900, 0.08, level * 0.8, delay + i * 0.135, 0.015);
    }
  }
  private whimper(delay: number, from: number, to: number, level = 0.07) {
    this.tone(from, to, 0.34, level, "triangle", delay, 0.06);
    this.tone(from * 2, to * 2, 0.3, level * 0.3, "sine", delay, 0.06);
  }
  // Everything that is heard and not said.
  private story(fx: Effect, pitch: number) {
    const { tone, rustle } = { tone: this.tone.bind(this), rustle: this.rustle.bind(this) };
    // The same few notes for both of them. They have always talked alike.
    const his = [[0, 3, 2, -1], [2, 0, 3, -2, 0], [0, 0, 4, 1], [3, 1, -1]][Math.floor(Math.random() * 4)];
    switch (fx) {
      case "sayGirl": this.mumble(262, [[0, 2, 4, 1], [3, 0, 2], [0, 4, 2, 0, 2]][Math.floor(Math.random() * 3)], 0.26, 1500, "sawtooth", 0.125); break;
      case "saySpirit":
        this.mumble(165, his, 0.26, 1050);
        this.mumble(330, his, 0.05, 1900, "triangle");
        break;
      case "sayBald":
        this.mumble(92, his, 0.42, 760, "sawtooth", 0.155);
        tone(62, 52, 0.5, 0.07, "triangle", 0, 0.06);
        break;
      case "sayBoy": this.mumble(165, his, 0.3, 980); break;
      case "toss":
        rustle(700, 2600, 0.3, 0.24, 0.3, 0.08);
        for (let i = 0; i < 4; i++) rustle(1300, 1900, 0.08, 0.1, 0.46 + i * 0.13, 0.03);
        tone(240, 130, 0.08, 0.16, "triangle", 1.02, 0.003);
        break;
      case "ferns":
        for (let i = 0; i < 9; i++) rustle(1500 + 420 * (i % 4), 900, 0.17, 0.19, i * 0.085 + Math.random() * 0.04, 0.03);
        break;
      case "sneeze":
        rustle(1400, 3000, 0.3, 0.12, 0, 0.26);
        rustle(3600, 700, 0.24, 0.42, 0.34, 0.004);
        tone(430, 170, 0.15, 0.13, "sawtooth", 0.34, 0.004);
        break;
      case "yelp":
        tone(360 * pitch, 760 * pitch, 0.13, 0.12, "triangle", 0, 0.01);
        tone(760 * pitch, 330 * pitch, 0.24, 0.11, "triangle", 0.12, 0.01);
        break;
      case "tug":
        for (const delay of [0, 0.34, 0.66]) rustle(520, 1500, 0.2, 0.2, delay, 0.07);
        tone(392, 784, 0.12, 0.1, "sine", 0.92, 0.004);
        break;
      case "fold": // Light, going along the grain from one end to the other.
        [523, 587, 659, 784, 880, 1047, 1175, 1319].forEach((hz, i) => tone(hz, hz, 1.3, 0.05, "sine", 0.35 + i * 0.12, 0.02));
        rustle(900, 5200, 1.7, 0.1, 0.2, 1);
        this.chime(1568, 0.4);
        break;
      case "wag": for (let i = 0; i < 9; i++) rustle(480, 260, 0.1, 0.2, i * 0.2, 0.01); break;
      case "stretch": for (let i = 0; i < 7; i++) tone(150 + 26 * i, 172 + 30 * i, 0.12, 0.05, "sawtooth", i * 0.12, 0.04); break;
      case "shove":
        for (let i = 0; i < 6; i++) rustle(260, 520, 0.2, 0.34, 0.18 + i * 0.1, 0.05);
        tone(70, 46, 0.75, 0.24, "triangle", 0.2, 0.1);
        tone(130, 62, 0.16, 0.24, "triangle", 0.86, 0.004);
        break;
      case "hm": this.mumble(118, [0, 4], 0.32, 520, "sawtooth", 0.2); break;
      case "plant":
        rustle(700, 240, 0.12, 0.3, 0.62, 0.004);
        tone(220, 120, 0.1, 0.16, "triangle", 0.62, 0.004);
        break;
      case "prick":
        tone(1760, 1740, 0.12, 0.08, "sine", 0, 0.002);
        this.mumble(210, [0, 9, 12, 7], 0.42, 1300, "sawtooth", 0.13);
        break;
      case "crumple": for (let i = 0; i < 11; i++) rustle(2600 + 700 * (i % 3), 1500, 0.07, 0.24, i * 0.075 + Math.random() * 0.03, 0.006); break;
      case "spark":
        for (const delay of [0, 0.12, 0.31]) rustle(4200, 1600, 0.09, 0.16, delay, 0.004);
        tone(196, 294, 0.5, 0.05, "triangle", 0.1, 0.2);
        break;
      case "stamp": for (const delay of [0, 0.18, 0.36]) { tone(120, 60, 0.12, 0.24, "triangle", delay, 0.004); rustle(900, 300, 0.12, 0.22, delay, 0.004); } break;
      case "pluck":
        tone(520, 940, 0.09, 0.1, "sine", 0, 0.005);
        rustle(3200, 5200, 0.1, 0.1);
        break;
      case "warm": [392, 494, 587, 740].forEach((hz, i) => tone(hz, hz, 1.8, 0.06, "sine", i * 0.11, 0.06)); break;
      case "slide":
        tone(620, 150, 1.45, 0.06, "triangle", 0.1, 0.2);
        tone(150, 240, 0.08, 0.1, "sine", 1.55, 0.004);
        break;
      case "pond":
        rustle(500, 1300, 1.6, 0.13, 0, 0.7);
        [587, 880, 1175].forEach((hz, i) => tone(hz, hz * 0.99, 1.5, 0.05, "sine", i * 0.16, 0.02));
        break;
      case "scrape": // Long. Another. And a very small one.
        rustle(2300, 4600, 0.85, 0.32, 0.12, 0.25);
        rustle(2100, 4900, 0.75, 0.32, 1.15, 0.2);
        rustle(3400, 5200, 0.16, 0.24, 2.25, 0.05);
        break;
      case "laugh":
        this.giggle(196, 6, 0.12, 0.55);
        this.giggle(330, 5, 0.06, 0.72);
        break;
      case "pat": for (const delay of [0, 0.2, 0.42, 0.58]) { tone(290, 200, 0.06, 0.16, "sine", delay, 0.003); rustle(1500, 700, 0.05, 0.16, delay, 0.003); } break;
      case "yank":
        tone(90, 760, 0.3, 0.12, "sawtooth", 0.02, 0.2);
        tone(620, 1250, 0.12, 0.2, "sine", 0.31, 0.004);
        rustle(700, 3600, 0.3, 0.32, 0.29, 0.02);
        break;
      case "sail":
        rustle(1100, 420, 2.3, 0.2, 0, 0.5);
        [1175, 988, 880, 784, 659].forEach((hz, i) => tone(hz, hz, 1, 0.045, "sine", 0.1 + i * 0.32, 0.03));
        break;
      case "grumble": this.mumble(88, [0, -1, 1, -2, 0, -1], 0.4, 460, "sawtooth", 0.15); break;
      case "lock":
        tone(98, 392, 0.7, 0.1, "sawtooth", 0, 0.5);
        tone(1319, 1319, 0.3, 0.09, "sine", 0.55, 0.003);
        break;
      case "sob":
        this.whimper(0.05, 392, 330, 0.06);
        this.whimper(0.5, 370, 277, 0.06);
        tone(1568, 1175, 0.4, 0.04, "sine", 0.95, 0.004);
        break;
      case "peek":
        tone(440, 660, 0.14, 0.07, "sine", 0, 0.02);
        tone(988, 988, 0.4, 0.035, "sine", 0.08, 0.01);
        break;
      case "whole":
        [196, 294, 392, 587, 784, 1175].forEach((hz, i) => tone(hz, hz, 2.6 - 0.2 * i, 0.075, "sine", i * 0.05, 0.05));
        rustle(700, 4600, 0.9, 0.16, 0, 0.3);
        break;
      case "whine":
        this.whimper(0.05, 520, 880);
        this.whimper(0.62, 560, 940);
        this.whimper(1.05, 830, 500);
        break;
      case "bolt":
        this.bark(0, 1.1);
        for (let i = 0; i < 12; i++) rustle(620, 280, 0.08, 0.2, 0.3 + i * 0.13, 0.006);
        break;
      case "chew": for (const delay of [0, 0.24, 0.45, 0.78, 1]) { rustle(1900, 700, 0.09, 0.24, delay, 0.004); tone(310, 160, 0.05, 0.08, "triangle", delay, 0.003); } break;
      case "skid":
        rustle(1300, 340, 0.75, 0.32, 0, 0.05);
        this.mumble(165, [5, 7, 3], 0.26, 1200, "sawtooth", 0.12);
        break;
      case "sigh":
        rustle(1100, 380, 0.95, 0.15, 0, 0.25);
        tone(247, 165, 0.8, 0.045, "triangle", 0, 0.2);
        break;
      case "call": this.mumble(196, [0, 5, 5], 0.24, 1200, "sawtooth", 0.24); break;
      case "cheer":
        this.mumble(110, [0, 5, 0, 7, 0, 5, 9], 0.28, 900, "sawtooth", 0.2);
        for (let i = 0; i < 6; i++) tone(120, 66, 0.1, 0.12, "triangle", i * 0.33, 0.004);
        break;
      default:
        return false;
    }
    return true;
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
    const t = ctx.currentTime + this.ahead + delay;
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    source.buffer = this.noise;
    source.loop = true;
    filter.type = "bandpass";
    filter.Q.value = 0.85;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + duration);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter).connect(gain).connect(this.out);
    source.start(t, Math.random() * 0.35);
    source.stop(t + duration);
  }
  // Something behind the trees says a few words with no vowels in them.
  private whisper(level: number, delay = 0) {
    const ctx = this.context;
    if (!ctx || !this.noise || !this.master || this.muted) return;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.8 - 0.9;
    pan.connect(this.out);
    let t = ctx.currentTime + delay;
    for (let i = 0, n = 3 + Math.floor(Math.random() * 4); i < n; i++) {
      const length = 0.09 + Math.random() * 0.17;
      for (const [hz, q, share] of [[1100 + Math.random() * 900, 5, 0.6], [2900 + Math.random() * 2600, 3, 1]]) {
        const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
        source.buffer = this.noise;
        source.loop = true;
        filter.type = "bandpass";
        filter.Q.value = q;
        filter.frequency.setValueAtTime(hz, t);
        filter.frequency.linearRampToValueAtTime(hz * (0.75 + Math.random() * 0.5), t + length);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(level * share, t + length * 0.35);
        gain.gain.linearRampToValueAtTime(0, t + length);
        source.connect(filter).connect(gain).connect(pan);
        source.start(t, Math.random() * 0.8);
        source.stop(t + length + 0.02);
      }
      t += length * (0.8 + Math.random() * 0.7);
    }
  }
  // Lub, dub.
  private heartbeat(level: number) {
    this.tone(64, 34, 0.24, level, "sine", 0, 0.008);
    this.tone(118, 48, 0.1, level * 0.4, "triangle", 0, 0.004);
    this.tone(56, 32, 0.2, level * 0.7, "sine", 0.24, 0.008);
  }
  // A bell flower: a clear fundamental under quick, slightly sharp partials.
  private chime(hz: number, level = 1) {
    this.tone(hz, hz, 1.9, 0.17 * level, "sine", 0, 0.004);
    this.tone(hz * 2.01, hz * 2, 1.1, 0.07 * level, "sine", 0, 0.003);
    this.tone(hz * 3.02, hz * 3, 0.55, 0.04 * level, "sine", 0, 0.002);
    this.rustle(hz * 5, hz * 4, 0.05, 0.08 * level, 0, 0.002);
  }
  // The score grows with the trail: more voices, wider chords and deeper drones in each forest.
  ambient(s: Simulation) {
    if (!this.context) return;
    this.scoring = true;
    // On the last heart even his theme sounds as if through water.
    if (s.weary !== this.weary) this.veil!.frequency.setTargetAtTime([18000, 3400, 1500][(this.weary = s.weary)], this.context.currentTime, 0.35);
    this.compose(s);
    this.scoring = false;
    this.ahead = 0;
  }
  private compose(s: Simulation) {
    const f = s.finale;
    const talking = s.story.scene === "confront" && s.boss.arrival >= entrance.name;
    const theme = s.won ? "dawn" : talking ? "trail" : f.act ?? (s.fighting ? (s.boss.action === "arrive" && s.boss.arrival < entrance.name ? "arrive" : "boss") : s.pieces.tide ? "tide" : s.pieces.voyage === "sailing" ? "whale" : "trail");
    if (theme !== this.theme) {
      // Every theme opens on its first chord. The big ones cut in at once.
      if (theme !== "dawn" && theme !== "trail") this.nextNote = 0;
      // The last act stops the music dead, twice. A new run never starts under the old one's notes.
      if (!this.score || theme === "arrive" || theme === "fall" || theme === "cut" || (this.theme && this.theme in acts && !(theme in acts) && theme !== "dawn")) this.hush();
      this.theme = theme;
      this.mood.area = -1;
      // The finale needs its silences, so only the journey rings on.
      this.echo!.gain.setTargetAtTime(["trail", "tide", "whale"].includes(theme) ? 0.42 : 0, this.context!.currentTime, 0.04);
      this.beat = 0;
    }
    const now = this.context!.currentTime;
    // Call for the journey's notes a little early and place them exactly, so a slow frame never trips the beat.
    const journey = theme === "trail" || theme === "tide" || theme === "whale";
    if (now < this.nextNote - (journey ? 0.06 : 0)) return;
    this.ahead = Math.max(0, this.nextNote - now);
    const beat = this.beat++;
    // Count from when the note was due, so a late frame never drags the tempo.
    const wait = (seconds: number) => (this.nextNote = (now - this.nextNote < 0.08 ? this.nextNote : now) + seconds);
    const step = (semitones: number, base = 146.83) => base * 2 ** (semitones / 12);
    // Longer chords share one budget, so a fuller voicing is richer but no louder.
    const chord = (root: number, ratios: number[], length: number, budget: number) => {
      ratios.forEach((r, i) => {
        const hz = root * r;
        this.tone(hz, hz * (1 + (i % 2 ? 0.002 : -0.002)), length, budget / ratios.length / (1 + i * 0.12), "sine", 0, length * 0.24);
      });
    };
    if (theme === "dawn") {
      // Morning: the same bell line, turned to the major and rising with the blossom.
      wait(beat < 32 ? 0.42 : 0.8);
      const at = beat % 8;
      const root = [98, 130.81, 146.83, 98][Math.floor(beat / 8) % 4];
      if (at === 0) chord(root, [0.5, 1, 1.498, 2.52, 2.997, 4, 5.04].slice(0, beat < 8 ? 5 : 7), 5.6, 0.27);
      const line = [0, 7, 12, 16, 19, 16, 24, 19][at];
      const hz = step(line, root * 2);
      this.tone(hz, hz, 2.4, 0.055, "sine", 0, 0.03);
      if (at % 2 === 0) this.tone(hz * 2, hz * 2, 1.8, 0.022, "sine", 0.2, 0.05);
      return;
    }
    if (theme === "arrive") {
      // The trail's music is snuffed out. Only a slow heart, until his own theme lands on his name.
      wait(0.62);
      if (!s.boss.brisk && beat > 0) this.heartbeat(0.16 + 0.05 * beat);
      return;
    }
    if (theme === "fall") {
      // Nothing at all, then his breath, then one long low note that shouldn't be there.
      wait(0.1);
      const on = (moment: number) => Math.abs(f.time - moment) < 0.051;
      if (f.time > 1.9 && beat % 12 === 0 && f.time < 9) {
        const deep = Math.min(1, (f.time - 1.5) / 4);
        for (const [hz, level] of [[41.2, 0.2], [43.65, 0.11], [58.27, 0.07]]) this.tone(hz, hz * 0.985, 2.6, level * deep, "sine", 0, 0.8);
        this.tone(82.4, 81, 2.4, 0.022 * deep, "sawtooth", 0, 1);
      }
      if (f.time > 5.7 && f.time < 9 && beat % 11 === 0) this.heartbeat(0.3);
      if (f.time > 5 && f.time < 8.6 && beat % 14 === 6) this.whisper(0.1);
      // The last bar before the fight counts itself in.
      if (f.time > 11.35 && on(11.4 + 0.4 * Math.round((f.time - 11.4) / 0.4))) this.tone(98, 52, 0.3, 0.12 + 0.05 * (f.time - 11.4), "triangle", 0, 0.004);
      return;
    }
    if (theme === "dark" || theme === "clash") {
      // The showdown: low and hunted at first, with one more voice of light for every round won.
      // Each heart she is short of takes one of those voices away again.
      const clash = theme === "clash", layer = clash ? 3 : Math.max(0, f.lit - s.weary);
      wait(clash ? 0.19 - 0.03 * f.push : 0.215 - 0.008 * layer);
      const at = beat % 16, bar = Math.floor(beat / 16) % 4;
      const root = [82.41, 65.41, 98, 73.42][bar];
      const lift = clash ? Math.floor(f.push * 2.99) : 0;
      if (at === 0) {
        chord(root, [[1, 1.498, 2], [1, 1.498, 2, 3], [1, 1.498, 2, 2.997, 4], [1, 1.498, 2, 2.52, 2.997, 4]][layer].map((r) => (bar === 0 && r === 2.52 ? 2.378 : r)), 4, 0.17 + 0.05 * layer);
        this.tone(root / 2, root / 2, 3.2, 0.15 + 0.03 * layer, "sine", 0, 0.05);
      }
      // A pulse that never quite stands still.
      if (at % 2 === 0) this.tone(root, root * 0.99, 0.24, at % 4 ? 0.06 + 0.02 * layer : 0.09 + 0.03 * layer, "triangle", 0, 0.006);
      if (layer < 2 && at % 8 === 0) this.heartbeat(0.2 - 0.05 * layer);
      if (layer < 3 && beat % 24 === 10) this.whisper(0.085 - 0.022 * layer);
      if (layer > 0) {
        const hz = step([0, 7, 12, 14, 19, 14, 12, 7][at % 8] + (lift > 0 && at >= 8 ? 12 : 0), root * 2);
        this.tone(hz, hz, 0.42, 0.036 + 0.012 * layer, "triangle", 0, 0.008);
      }
      if (layer > 1) {
        if ([0, 6, 8, 14].includes(at)) this.tone(at % 8 ? 104 : 132, 42, 0.26, at % 8 ? 0.1 + 0.03 * layer : 0.16 + 0.04 * layer, "triangle", 0, 0.004);
        if (at % 8 === 4) this.rustle(2300, 900, 0.16, 0.12, 0, 0.003);
        if (at % 2) this.rustle(5200, 3400, 0.05, 0.035, 0, 0.003);
      }
      if (layer > 2 && (at > 11 - 4 * lift || at % 4 === 2)) this.rustle(1500, 700, 0.07, 0.05 + 0.02 * lift, 0, 0.003);
      // The melody waits for the first flower. Before that there is only its first note, far away.
      const tune = [[19, 0, 0, 22, 0, 0, 24, 0, 26, 0, 0, 24, 0, 22, 0, 0], [24, 0, 0, 23, 0, 0, 19, 0, 16, 0, 0, 19, 0, 0, 0, 0], [16, 0, 0, 19, 0, 0, 21, 0, 23, 0, 0, 24, 0, 26, 0, 0], [21, 0, 0, 19, 0, 0, 18, 0, 14, 0, 0, 18, 0, 21, 0, 0]][bar][at];
      if (tune && (layer > 0 || at === 0)) {
        const hz = step(tune, [82.41, 65.41, 73.42, 73.42][bar] * 2 * (bar === 2 ? 98 / 73.42 : 1)), level = [0.025, 0.06, 0.075, 0.09][layer];
        this.tone(hz, hz, 1.3, level, "sine", 0, 0.012);
        this.tone(hz * 2, hz * 2, 0.8, level * 0.34, "sine", 0, 0.006);
        if (layer > 1) this.tone(hz / 2, hz / 2, 0.9, level * 0.7, "triangle", 0, 0.02);
      }
      return;
    }
    if (theme === "cut") return void wait(0.1); // Everything holds its breath. The blows have the whole silence.
    if (theme === "free") {
      // A music box, a little unsure of itself, finding the morning's tune one note at a time.
      wait(0.44);
      if (beat < 3) return;
      const at = (beat - 3) % 8, bar = Math.floor((beat - 3) / 8) % 3;
      const root = [98, 130.81, 146.83][bar];
      if (at === 0) chord(root, [1, 1.498, 2.52], 4.4, 0.1 + 0.03 * bar);
      const note = [[12, 0, 19, 16, 0, 12, 0, 0], [12, 0, 16, 19, 0, 24, 0, 0], [7, 0, 12, 16, 0, 19, 24, 0]][bar][at];
      if (note) {
        const hz = step(note, root * 2);
        this.tone(hz, hz, 1.6, 0.075, "sine", 0, 0.004);
        this.tone(hz * 3, hz * 3, 0.4, 0.014, "sine", 0, 0.003);
      }
      return;
    }
    if (theme === "boss") {
      // The summit: a slow heartbeat under open, minor harmony.
      // Voices join and the pulse quickens as the tree burns higher.
      const heat = 1 - s.boss.hp / bossHP;
      const fierce = heat >= 0.5;
      wait(0.375 - 0.075 * heat);
      const at = beat % 16;
      const root = [98, 77.78, 87.31, 73.42][Math.floor(beat / 16) % 4];
      if (at === 0) chord(root, [0.5, 1, 1.498, 2.378, 2.997, 4, 4.757, 5.993].slice(0, 5 + Math.round(3 * heat)), 7, 0.25 + 0.06 * heat);
      // Hurt, she hears less of the band and more of her own heart. The line drops an octave.
      if (s.weary && at === 0) this.heartbeat(0.08 + 0.05 * s.weary);
      if (s.weary < 2 ? [0, 3, 8, 11].includes(at) || (fierce && at === 14) : at === 8) this.tone(at % 8 ? 88 : 112, 41, 0.42, at % 8 ? 0.11 : 0.18, "triangle", 0, 0.005);
      if (at % 2 === 0) this.tone(root * 2, root * 2, 0.3, 0.04, "triangle");
      const line = [15, -1, -1, 14, -1, -1, 10, -1, 12, -1, -1, 7, -1, 8, 10, -1][at];
      const sung = step(line, s.weary ? root : root * 2);
      if (line >= 0) this.tone(sung, sung, 1.5, s.weary ? 0.07 : 0.055, "sine", 0, 0.03);
      if (at % 4 === 2) this.rustle(3200, 1500, 0.12, 0.035);
      if (heat > 0.25 && !s.weary) {
        // A figure that climbs out of the bass, one step higher each bar.
        const hz = step([0, 7, 12, 15, 19, 15, 12, 7][at % 8] + (heat > 0.75 && at >= 8 ? 12 : 0), root * 2);
        this.tone(hz, hz, 0.5, 0.02 + 0.03 * heat, "triangle", 0, 0.012);
      }
      if (heat > 0.7 && at % 8 === 4) this.tone(root * 3, root * 4, 1.4, 0.05, "sine", 0, 0.5);
      // Each power has its own voice in the orchestra.
      const { power } = s.boss;
      if (power === "Ember") {
        if (at % 8 === 6) this.rustle(300, 1700, 0.34, 0.09, 0, 0.05);
        if ([2, 5, 10, 13].includes(at)) this.tone(root * 1.5, root * 1.45, 0.2, 0.05, "sawtooth", 0, 0.01);
      } else if (power === "Frost") {
        const hz = step([24, 31, 36, 27, 34, 39, 31, 43][at >> 1], root * 2);
        if (at % 2 === 1) this.tone(hz, hz, 0.9, 0.02, "sine", 0, 0.003);
        if (at === 8) this.rustle(5200, 7600, 0.7, 0.035, 0, 0.3);
      } else if (power === "Volt") {
        this.tone(step([0, 12, 7, 15][at % 4], root * 4), step([0, 12, 7, 15][at % 4], root * 4), 0.07, 0.018, "sawtooth", 0, 0.002);
        if (at % 4 === 3) this.rustle(7000, 3200, 0.05, 0.06, 0, 0.002);
      } else {
        // The dark leans on the one note that doesn't belong.
        if (at === 0) for (const r of [0.5, 0.707, 1.414]) this.tone(root * r, root * r * 0.97, 5, 0.075 / r ** 0.6, "sine", 0, 1.4);
        if (at === 10) this.whisper(0.07);
        if (at % 8 === 7) this.tone(root * 1.414, root * 1.335, 0.5, 0.045, "triangle", 0, 0.06);
      }
      return;
    }
    // The chase and the voyage have hurt versions of their own: slower, sparser and sung low, over her heart.
    if (s.weary && beat % (theme === "whale" ? 4 : 8) === 0 && theme !== "trail") this.heartbeat(0.06 + 0.04 * s.weary);
    if (theme === "tide") {
      // Running feet: an uneven drum and a figure that keeps climbing.
      wait(0.2 * (1 + 0.06 * s.weary));
      const at = beat % 16;
      const bar = Math.floor(beat / 16) % 4;
      const root = [110, 116.54, 130.81, 146.83][bar];
      if (at === 0) chord(root, [0.5, 1, 1.498, 2.378], 3.8, 0.2);
      if ((s.weary ? [0, 6, 11] : [0, 3, 6, 8, 11, 14]).includes(at)) this.tone(at % 8 ? 94 : 118, 44, 0.24, at % 8 ? 0.1 : 0.17, "triangle", 0, 0.004);
      const figure = [0, 7, 12, 7, 3, 7, 12, 15][at % 8];
      if (!s.weary || at % 2 === 0) this.tone(step(figure, s.weary > 1 ? root : root * 2), step(figure, s.weary > 1 ? root : root * 2), s.weary ? 0.6 : 0.26, 0.038, "triangle");
      if (at % 2 && !s.weary) this.rustle(4200, 2400, 0.06, 0.03, 0, 0.004);
      return;
    }
    if (theme === "whale") {
      // The moonwhale's theme rises an inversion at a time and opens out as the giant wakes.
      wait(0.62 * (1 + 0.09 * s.weary));
      const at = beat % 8;
      const bar = Math.floor(beat / 8) % 4;
      const root = [73.42, 98, 82.41, 110][bar];
      const swell = Math.sin(Math.PI * s.pieces.sail);
      if (at === 0) chord(root, s.weary ? [1, 1.498, 2, 2.997] : [1, 1.498, 2, 2.52, 2.997, 3.775, 4.49].slice(0, 5 + Math.round(swell * 2)), 7.4, 0.27);
      const rise = [[0, 7, 9, 12, -1, 14, 16, -1], [5, 9, 12, 14, -1, 17, 16, -1], [2, 9, 14, 16, -1, 19, 21, -1], [7, 11, 14, 19, -1, 21, 23, 26]][bar][at];
      if (rise >= 0) {
        const hz = step(rise + (s.pieces.sail > 0.45 && s.pieces.sail < 0.8 ? 12 : 0) - (s.weary ? 12 : 0), 293.66);
        this.tone(hz, hz, 2.6, 0.06, "sine", 0, 0.05);
        this.tone(hz / 2, hz / 2, 1.9, 0.034, "triangle", 0, 0.06);
        this.tone(hz, hz, 2, 0.02, "sine", 0.41, 0.05);
      }
      return;
    }
    // Everything else is the trail. A new stretch waits for the bar line, then opens with its own first bar.
    const mood = moodOf(s);
    if (this.mood.area !== mood.area && (beat === 0 || beat % stepsIn(this.mood.area) === 0)) {
      if (beat > 0) this.rustle(700, 4200, 1.1, 0.05, 0, 0.7);
      this.beat = 1;
      this.mood = mood;
    }
    const at = this.beat - 1;
    // The band only changes its mind on a strong beat, and its key on a bar line, so no chord is left ringing against it.
    if (at % (stepsIn(this.mood.area) / 4) === 0) this.mood = { ...mood, area: this.mood.area, weary: at % stepsIn(this.mood.area) ? this.mood.weary : mood.weary };
    wait(stepTime(this.mood));
    for (const note of play(this.mood, at)) this.voice(note);
  }
  private voice({ voice, hz, level, length, delay }: Note) {
    if (voice === "pad") {
      // Two strings a hair apart, slow to speak.
      this.tone(hz, hz * 1.002, length, level * 0.72, "sine", delay, length * 0.2);
      this.tone(hz * 1.004, hz * 1.002, length, level * 0.3, "triangle", delay, length * 0.3);
    } else if (voice === "bass") {
      this.tone(hz, hz * 0.995, length, level, "triangle", delay, 0.008);
    } else if (voice === "bell") {
      this.tone(hz, hz, length, level, "sine", delay, 0.004);
      this.tone(hz * 2.01, hz * 2, length * 0.55, level * 0.3, "sine", delay, 0.003);
    } else if (voice === "mallet") {
      this.tone(hz, hz * 0.997, length * 0.6, level, "triangle", delay, 0.004);
      this.tone(hz * 3.9, hz * 3.8, 0.07, level * 0.35, "sine", delay, 0.002);
    } else if (voice === "lead") {
      this.tone(hz, hz, length, level, "sine", delay, 0.018);
      this.tone(hz * 2, hz * 2, length * 0.6, level * 0.24, "sine", delay, 0.012);
    } else if (voice === "kick") {
      this.tone(hz, 42, length, level, "triangle", delay, 0.004);
    } else if (voice === "heart") this.heartbeat(level);
    else this.rustle(hz, hz * 0.6, length, level, delay, 0.003);
  }
  // Cues for his powers and for the finale. Returns false for everything else.
  private finale(fx: Effect, pitch: number) {
    const { tone, rustle } = { tone: this.tone.bind(this), rustle: this.rustle.bind(this) };
    const rise = (notes: number[], gap: number, length: number, level: number, delay = 0, attack = 0.02) =>
      notes.forEach((hz, i) => tone(hz, hz, length, level, "sine", delay + i * gap, attack));
    switch (fx) {
      case "arrive": // The light goes out of the wood, one long breath in.
        rustle(2600, 180, 1.6, 0.26, 0, 0.5);
        rustle(160, 900, 2.6, 0.24, 0.3, 2);
        for (const [hz, delay] of [[49, 0], [51.9, 0.4], [73.4, 0.9]]) tone(hz, hz * 0.98, 2.9 - delay, 0.13, "sine", delay, 0.9);
        break;
      case "eyes":
        for (const r of [1, 1.06]) tone(622 * r, 622 * r, 1.5, 0.045, "sine", 0, 0.004);
        tone(72, 41, 0.6, 0.24, "triangle", 0, 0.004);
        this.whisper(0.14);
        break;
      case "assemble":
        tone(55, 110, 0.8, 0.2, "triangle", 0, 0.5);
        rustle(300, 2200, 0.8, 0.3, 0, 0.5);
        for (let i = 0; i < 7; i++) rustle(900 + 240 * i, 420, 0.1, 0.16, 0.06 + i * 0.075, 0.006);
        break;
      case "wakeFrost":
      case "wakeVolt":
      case "wakeDark":
      case "wakeEmber": {
        // One element after another, each a step higher.
        const [cue, hz] = ({ wakeFrost: ["chill", 146.8], wakeVolt: ["zap", 174.6], wakeDark: ["shroud", 207.7], wakeEmber: ["ignite", 246.9] } as const)[fx];
        this.effect(cue);
        for (const r of [0.5, 1, 1.498]) tone(hz * r, hz * r, 0.5, 0.075, "sawtooth", 0, 0.012);
        tone(hz / 2, hz / 4, 0.3, 0.26, "triangle", 0, 0.004);
        break;
      }
      case "reveal": // His name, on the first beat of his own theme.
        tone(49, 32.7, 2, 0.36, "triangle", 0, 0.004);
        rustle(3200, 150, 1.5, 0.42, 0, 0.004);
        for (const [i, hz] of [98, 116.5, 146.8, 196, 293.7].entries()) tone(hz, hz, 2.4, 0.07, i ? "sine" : "sawtooth", 0, 0.01);
        break;
      case "attune": // The ring takes on another power.
        tone(98, 196, 0.8, 0.14, "triangle", 0, 0.3);
        rise([392, 466, 622], 0.09, 0.9, 0.06, 0.24);
        rustle(400, 3800, 0.8, 0.14, 0, 0.5);
        break;
      case "cast":
        tone(147, 294, 0.75, 0.09, "sawtooth", 0, 0.4);
        rustle(700, 4200, 0.8, 0.16, 0, 0.55);
        break;
      case "icicle":
        rustle(6800, 2400, 0.16, 0.3, 0, 0.002);
        for (const [i, hz] of [2637, 3520, 1976].entries()) tone(hz * pitch, hz * pitch * 0.97, 0.26, 0.05, "sine", i * 0.03, 0.002);
        tone(170, 60, 0.14, 0.17, "triangle", 0, 0.003);
        break;
      case "sink":
        tone(130, 31, 0.9, 0.26, "sine", 0, 0.03);
        rustle(900, 120, 0.8, 0.3, 0, 0.06);
        break;
      case "stain":
        for (const delay of [0, 0.22]) tone(58, 49, 0.2, 0.22, "triangle", delay, 0.01);
        rustle(160, 420, 0.75, 0.28, 0, 0.5);
        break;
      case "erupt":
      case "thorns":
        tone(52, 124, 0.3, 0.3, "triangle", 0, 0.01);
        rustle(300, 3300, 0.32, 0.48, 0, 0.02);
        for (let i = 0; i < 4; i++) rustle(1900 + 500 * i, 600, 0.09, 0.22, 0.05 + i * 0.055, 0.003);
        break;
      case "shroud":
        rustle(2600, 180, 0.55, 0.3, 0, 0.05);
        tone(233, 82, 0.6, 0.12, "triangle", 0, 0.03);
        this.whisper(0.13, 0.1);
        break;
      case "falter":
        tone(196, 41, 1.3, 0.34, "triangle", 0, 0.005);
        rustle(3000, 160, 0.9, 0.42, 0, 0.004);
        break;
      case "inhale": // One breath that takes three seconds and the whole forest with it.
        rustle(3400, 240, 3, 0.34, 0, 2.4);
        rustle(900, 5200, 2.9, 0.12, 0.1, 2.6);
        tone(247, 41, 3, 0.15, "sine", 0, 1.8);
        tone(523, 98, 2.8, 0.035, "sawtooth", 0, 2);
        break;
      case "mane":
        tone(38, 98, 1.4, 0.38, "triangle", 0, 0.05);
        tone(104, 41, 1.9, 0.09, "sawtooth", 0.05, 0.3);
        rustle(240, 1900, 1.5, 0.45, 0, 0.35);
        for (let i = 0; i < 9; i++) rustle(700 + 260 * i, 300, 0.16, 0.13, 0.1 + i * 0.11, 0.02);
        break;
      case "knock":
        tone(120, 30, 0.8, 0.42, "triangle", 0, 0.004);
        rustle(1100, 130, 0.6, 0.5, 0, 0.004);
        break;
      case "growl":
        for (let i = 0; i < 11; i++) tone((74 + 7 * (i % 3)) * pitch, 58, 0.12, 0.13, "sawtooth", i * 0.085, 0.02);
        rustle(320, 210, 1, 0.24, 0, 0.2);
        break;
      case "gift": // The only clear sound left in the world.
        this.chime(1318.5, 0.8);
        tone(659, 659, 2.6, 0.05, "sine", 0.18, 0.05);
        tone(1976, 1976, 1.6, 0.03, "sine", 0.36, 0.01);
        break;
      case "radiance": // Two seconds of dawn, stacked from the ground up, into the first downbeat.
        [82.41, 123.47, 164.81, 246.94, 329.63, 493.88, 659.26, 987.77].forEach((hz, i) => tone(hz, hz, 3.3 - i * 0.24, 0.1 - i * 0.006, "sine", i * 0.24, 0.5));
        rustle(300, 6200, 2.6, 0.17, 0, 2.2);
        rise([659, 784, 988, 1319, 1568, 1976], 0.09, 1.2, 0.055, 2, 0.006);
        tone(82.41, 82.41, 1.4, 0.2, "triangle", 2.35, 0.01);
        break;
      case "ready":
        rise([330, 494, 659], 0.07, 0.8, 0.08, 0, 0.006);
        break;
      case "loom":
      case "stir":
        tone(fx === "loom" ? 62 : 82, fx === "loom" ? 92 : 65, 1, 0.24, "triangle", 0, 0.5);
        rustle(180, fx === "loom" ? 700 : 380, 1.1, 0.32, 0, 0.8);
        break;
      case "sweep":
        rustle(360, 1500, 0.7, 0.46, 0, 0.18);
        rustle(1500, 260, 1.1, 0.32, 0.6, 0.1);
        tone(88, 46, 1.5, 0.2, "triangle", 0, 0.1);
        break;
      case "orb":
        for (const r of [1, 1.414]) tone(65 * r, 98 * r, 1.15, 0.14, "sine", 0, 0.8);
        rustle(3000, 420, 1.05, 0.17, 0, 0.9);
        break;
      case "hurl":
        tone(147, 55, 0.7, 0.24, "triangle", 0, 0.01);
        rustle(420, 1300, 0.6, 0.3, 0, 0.1);
        break;
      case "splash":
        tone(110, 36, 0.5, 0.26, "triangle", 0, 0.004);
        rustle(1400, 190, 0.5, 0.34, 0, 0.004);
        break;
      case "parry": // Struck like a bell.
        rustle(4200, 1100, 0.16, 0.4, 0, 0.002);
        for (const r of [1, 1.498, 2.52, 4]) tone(659 * r, 659 * r, 1.4 / r ** 0.4, 0.13 / r ** 0.7, "sine", 0, 0.002);
        rustle(700, 4800, 0.7, 0.2, 0.05, 0.4);
        break;
      case "burst":
        tone(140, 34, 1, 0.4, "triangle", 0, 0.004);
        rustle(3800, 240, 0.8, 0.46, 0, 0.004);
        tone(330, 92, 0.9, 0.06, "sawtooth", 0.05, 0.03);
        break;
      case "blossom":
        rise([330, 494, 587, 740, 988, 1175, 1480], 0.17, 2.2, 0.08, 0.7, 0.05);
        rustle(420, 4600, 1.7, 0.13, 0.5, 1.2);
        break;
      case "rescue":
        this.bark(0, 1.05);
        rise([392, 494, 784], 0.08, 1.2, 0.1, 0.1);
        break;
      case "clash":
        tone(82, 41, 1.2, 0.36, "triangle", 0, 0.004);
        rustle(600, 5200, 1.1, 0.4, 0, 0.03);
        rise([659, 988, 1319], 0.02, 1.4, 0.07);
        break;
      case "push": {
        const hz = 330 * 2 ** (Math.floor(Math.random() * 3) / 4);
        tone(hz, hz * 1.5, 0.22, 0.07, "triangle", 0, 0.006);
        rustle(1300, 3600, 0.16, 0.13, 0, 0.02);
        break;
      }
      case "gather":
        rustle(5200, 500, 0.65, 0.13, 0, 0.5);
        tone(165, 330, 0.68, 0.1, "sine", 0, 0.5);
        break;
      case "leap":
        rustle(300, 2600, 1.5, 0.26, 0, 0.5);
        rise([330, 494, 659, 988, 1319], 0.2, 1.3, 0.05, 0.15, 0.1);
        break;
      case "sever": // One great stroke, and then nothing at all.
        rustle(7400, 1500, 0.4, 0.55, 0, 0.002);
        tone(1976, 1318, 0.5, 0.16, "sine", 0, 0.002);
        tone(110, 27, 1.5, 0.46, "triangle", 0.02, 0.003);
        for (const r of [1, 1.498, 2, 2.997]) tone(164.8 * r, 164.8 * r, 2, 0.08, "sine", 0.02, 0.004);
        break;
      case "moths":
        for (let i = 0; i < 16; i++) rustle(3400 + 240 * (i % 5), 5200, 0.07, 0.045, i * 0.1 + Math.random() * 0.05, 0.02);
        break;
      case "plop":
        tone(330, 110, 0.13, 0.2, "sine", 0, 0.004);
        tone(165, 294, 0.12, 0.09, "sine", 0.12, 0.01);
        break;
      case "sniff":
        for (const delay of [0, 0.19, 0.38, 0.8, 0.96]) rustle(1500, 2700, 0.1, 0.17, delay, 0.04);
        break;
      case "lick":
        for (const delay of [0, 0.62, 1.24, 1.8]) {
          rustle(700, 2100, 0.2, 0.2, delay, 0.09);
          tone(210, 520, 0.14, 0.05, "sine", delay + 0.06, 0.03);
        }
        break;
      case "sprout":
        tone(392, 1175, 0.16, 0.14, "sine", 0, 0.01);
        this.chime(1568, 0.55);
        break;
      case "beam":
        rise([784, 988, 1175, 1568], 0.1, 1.3, 0.07);
        break;
      default:
        return false;
    }
    return true;
  }
  effect(fx: Effect) {
    if (!this.context || this.muted) return;
    const now = this.context.currentTime;
    // Coalesce simultaneous hits from an area attack into a single accent.
    if (now - (this.last.get(fx) ?? -1) < (fx === "land" ? 0.12 : 0.054)) return;
    this.last.set(fx, now);
    const pitch = 0.96 + Math.random() * 0.08;
    if (fx.startsWith("note")) this.chime([392, 440, 587, 659, 784, 988][Number(fx[4])]);
    else if (fx === "discord") {
      // Two damped neighbours rubbing together: wrong, but never harsh.
      for (const [hz, delay] of [[277, 0.09], [294, 0.09], [196, 0.2]]) this.tone(hz, hz * 0.94, 0.7, 0.075, "triangle", delay, 0.02);
    } else if (fx === "solve") {
      [294, 440, 587, 740, 880, 1175].forEach((hz, i) => this.tone(hz, hz, 2.6 - i * 0.2, 0.105, "sine", 0.12 + i * 0.1, 0.02));
      this.rustle(500, 5200, 1.3, 0.13, 0.1, 0.7);
    } else if (fx === "turn") {
      this.rustle(900, 2600, 0.2, 0.26);
      this.tone(210 * pitch, 320, 0.16, 0.1, "triangle", 0, 0.008);
      this.tone(1568 * pitch, 1560, 0.5, 0.05, "sine", 0.1);
    } else if (fx === "melt" || fx === "boil") {
      this.rustle(fx === "boil" ? 1800 : 700, fx === "boil" ? 6400 : 1500, fx === "boil" ? 1.5 : 0.8, 0.27, 0, 0.12);
      for (let i = 0; i < 5; i++) this.tone(420 + i * 90, 760 + i * 130, 0.11, 0.06, "sine", 0.08 + i * 0.085);
    } else if (fx === "fade") {
      [784, 659, 494].forEach((hz, i) => this.tone(hz, hz * 0.97, 0.5, 0.055, "sine", i * 0.08));
    } else if (fx === "snip") {
      this.rustle(4200, 900, 0.12, 0.34, 0, 0.002);
      this.chime(880 * pitch, 0.6);
    } else if (fx === "press" || fx === "release") {
      const down = fx === "press";
      this.tone(down ? 132 : 98, down ? 74 : 120, 0.24, 0.24, "triangle", 0, 0.005);
      this.rustle(420, 190, 0.3, 0.25);
      if (down) this.tone(220, 392, 0.9, 0.07, "sine", 0.12, 0.2);
    } else if (fx === "petals") {
      this.rustle(5200, 700, 0.42, 0.42, 0, 0.003);
      [523, 784, 1047, 1319].forEach((hz, i) => this.tone(hz, hz * 0.8, 0.5, 0.1, "triangle", i * 0.024, 0.003));
    } else if (fx === "regrow") {
      [587, 740, 1175].forEach((hz, i) => this.tone(hz, hz, 0.7, 0.075, "sine", i * 0.075));
      this.rustle(900, 3000, 0.35, 0.1);
    } else if (fx === "wing") {
      for (const delay of [0, 0.1]) this.rustle(420, 1900, 0.2, 0.42, delay, 0.03);
      [784, 1175, 1568].forEach((hz, i) => this.tone(hz * 0.94, hz, 0.45, 0.075, "sine", i * 0.035));
    } else if (fx === "Frost") {
      this.rustle(900, 6000, 0.62, 0.24);
      [1175, 1760, 2349].forEach((hz, i) => this.tone(hz, hz, 0.72, 0.11, "sine", i * 0.062));
    } else if (fx === "Volt") {
      for (const delay of [0, 0.09, 0.14]) {
        this.rustle(6600, 470, 0.095, 0.23, delay);
        this.tone(920, 120, 0.115, 0.075, "sawtooth", delay);
      }
    } else if (fx === "Ember") {
      this.rustle(280, 2400, 0.53, 0.4);
      this.tone(188, 48, 0.46, 0.28, "triangle");
    } else if (fx === "ignite") {
      // Shorter cousins of the pickup chimes, for dashes, tells and afflictions.
      this.rustle(340, 1900, 0.3, 0.34, 0, 0.02);
      this.rustle(2600, 700, 0.16, 0.12, 0.09);
      this.tone(150 * pitch, 52, 0.24, 0.16, "triangle");
    } else if (fx === "chill") {
      this.rustle(5200, 7600, 0.19, 0.15, 0, 0.004);
      [2093, 2794, 3520].forEach((hz, i) => this.tone(hz * pitch, hz * pitch * 0.98, 0.2, 0.045, "sine", i * 0.028, 0.003));
    } else if (fx === "zap") {
      for (const delay of [0, 0.05]) {
        this.rustle(7200, 900, 0.07, 0.24, delay, 0.002);
        this.tone(1100 * pitch, 95, 0.085, 0.07, "sawtooth", delay, 0.002);
      }
    } else if (fx === "heartwood") {
      // Two slow beats in the wood, then a chord that climbs out of them.
      for (const [delay, level] of [[0, 0.3], [0.2, 0.2], [0.78, 0.34], [0.98, 0.22]]) this.tone(96, 44, 0.3, level, "triangle", delay, 0.006);
      for (const [i, delay] of [0.1, 0.36, 0.84].entries()) this.tone(148 + i * 26, 176 + i * 30, 0.22, 0.05, "sawtooth", delay, 0.06);
      [196, 294, 392, 494, 587, 880].forEach((hz, i) => this.tone(hz, hz, 2.4 - i * 0.15, 0.12, "sine", 0.3 + i * 0.13, 0.05));
      this.rustle(400, 2600, 1.1, 0.12, 0.3, 0.5);
    } else if (fx === "win") {
      // The music box runs up into the morning, and the whole wood breathes in.
      this.rustle(260, 3400, 2.4, 0.13, 0, 1.6);
      [392, 494, 587, 784, 988, 1175].forEach((hz, i) => this.tone(hz, hz, 2.6, 0.085, "sine", 0.1 + i * 0.13, 0.04));
      this.nextNote = now + 1.1;
    } else if (this.finale(fx, pitch) || this.story(fx, pitch)) {
      return;
    } else if (fx === "bloom" || fx === "save" || fx === "break") {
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
    } else if (fx === "vine") {
      // The stem creaks as it takes her weight, then the leaves rush past.
      for (const [i, delay] of [0, 0.05, 0.12].entries()) this.tone((174 - i * 21) * pitch, (131 + i * 18) * pitch, 0.13, 0.055, "triangle", delay, 0.02);
      this.rustle(520, 1900, 0.42, 0.26, 0.04, 0.16);
      this.rustle(2900, 1200, 0.2, 0.09);
    } else if (fx === "gust") {
      this.rustle(300, 1150, 0.62, 0.24, 0, 0.26);
      this.rustle(900, 2600, 0.6, 0.11, 0.2, 0.28);
      [440, 587].forEach((hz, i) => this.tone(hz, hz * 1.122, 0.9, 0.028, "sine", 0.08 + i * 0.12, 0.3));
    } else if (fx === "whale") {
      // Two long calls, each sliding between notes, and an answer from far away.
      const call = (from: number, to: number, length: number, delay: number, level: number) => {
        for (const h of [1, 2.01, 3.02]) this.tone(from * h, to * h, length, level / h ** 1.4, "sine", delay, length * 0.3);
      };
      call(98, 164, 1.9, 0, 0.17);
      call(174, 123, 2.3, 1.3, 0.14);
      call(329, 246, 1.8, 3.1, 0.035);
    } else if (fx === "tide") {
      this.tone(62, 38, 1.9, 0.25, "triangle", 0, 0.25);
      for (let i = 0; i < 6; i++) this.rustle(190 + i * 60, 620 + i * 90, 0.62, 0.3 - i * 0.03, i * 0.24, 0.2);
      for (let i = 0; i < 7; i++) this.rustle(2600 + 300 * (i % 3), 900, 0.06, 0.1, 0.15 + i * 0.19 * pitch, 0.003);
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
