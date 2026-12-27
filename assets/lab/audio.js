// 發聲：用瀏覽器內建的 Web Audio 合成鋼琴、貝斯、鼓，不需要任何音檔或套件。
// 瀏覽器規定要先有使用者的點擊或按鍵才能出聲，所以每個入口都先呼叫 unlock()。

import { mod12, QUALITIES } from "./theory.js";

let ctx = null;
let out = null;
let noise = null;

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    out = ctx.createGain();
    out.gain.value = 0.9;
    out.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

export const now = () => (ctx ? ctx.currentTime : 0);
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/* ---------- 鋼琴（給使用者彈的聲音） ---------- */

function pianoVoice(midi, vel, when) {
  const t = when ?? ctx.currentTime;
  const f = hz(midi);
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(Math.min(f * 8, 12000), t);
  lp.frequency.setTargetAtTime(Math.min(f * 3, 6000), t, 0.25);
  const peak = 0.22 * (0.35 + 0.65 * vel);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.006);
  g.gain.setTargetAtTime(peak * 0.25, t + 0.01, 0.6);
  const o1 = ctx.createOscillator();
  o1.type = "triangle";
  o1.frequency.value = f;
  const o2 = ctx.createOscillator();
  o2.type = "sine";
  o2.frequency.value = f * 2;
  const g2 = ctx.createGain();
  g2.gain.value = 0.25;
  o1.connect(lp);
  o2.connect(g2).connect(lp);
  lp.connect(g).connect(out);
  o1.start(t);
  o2.start(t);
  return {
    cancel() {
      // 已排程的示範音也要取消，包括還沒發聲的下一個和弦。
      const s = ctx.currentTime;
      g.gain.cancelScheduledValues(s);
      if (s <= t) g.gain.setValueAtTime(0, s);
      else g.gain.setTargetAtTime(0, s, 0.01);
      o1.stop(s + 0.05);
      o2.stop(s + 0.05);
    },
    stop(at) {
      const s = Math.max(at ?? ctx.currentTime, t + 0.02);
      g.gain.cancelScheduledValues(s);
      g.gain.setTargetAtTime(0, s, 0.07);
      o1.stop(s + 0.6);
      o2.stop(s + 0.6);
    },
  };
}

/** 播一個固定長度的音（示範用） */
export function playNote(midi, { when, dur = 0.5, vel = 0.7 } = {}) {
  unlock();
  const t = when ?? ctx.currentTime;
  const voice = pianoVoice(midi, vel, t);
  voice.stop(t + dur);
  return voice.cancel;
}

export function playChord(midis, { when, dur = 1.2, vel = 0.6, roll = 0 } = {}) {
  unlock();
  const t = when ?? ctx.currentTime;
  const cancels = midis.map((m, i) => playNote(m, { when: t + i * roll, dur, vel }));
  return () => cancels.forEach((cancel) => cancel());
}

/** 使用者即時彈奏，支援延音踏板 */
export class Player {
  constructor() {
    this.voices = new Map();
    this.held = new Set();
    this.sustain = false;
  }
  on(midi, vel = 0.75) {
    unlock();
    this.voices.get(midi)?.stop();
    this.voices.set(midi, pianoVoice(midi, vel));
    this.held.add(midi);
  }
  off(midi) {
    this.held.delete(midi);
    if (this.sustain) return;
    this.voices.get(midi)?.stop();
    this.voices.delete(midi);
  }
  setSustain(down) {
    this.sustain = down;
    if (down) return;
    for (const [m, v] of this.voices) {
      if (!this.held.has(m)) {
        v.stop();
        this.voices.delete(m);
      }
    }
  }
}

/* ---------- 伴奏樂器 ---------- */

function bass(midi, t, dur) {
  const f = hz(midi);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.5, t + 0.01);
  g.gain.setTargetAtTime(0.18, t + 0.02, 0.15);
  g.gain.setTargetAtTime(0, t + dur, 0.05);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 700;
  const o = ctx.createOscillator();
  o.type = "triangle";
  o.frequency.value = f;
  const s = ctx.createOscillator();
  s.type = "sine";
  s.frequency.value = f;
  o.connect(lp);
  s.connect(lp);
  lp.connect(g).connect(out);
  o.start(t);
  s.start(t);
  o.stop(t + dur + 0.3);
  s.stop(t + dur + 0.3);
}

function cymbal(t, { vol = 0.12, decay = 0.28, freq = 7000 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const bp = ctx.createBiquadFilter();
  bp.type = "highpass";
  bp.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  src.connect(bp).connect(g).connect(out);
  src.start(t);
  src.stop(t + decay + 0.05);
}

function kick(t, vol = 0.25) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.2);
}

/* ---------- 打鼓遊戲用的鼓組 ---------- */

/**
 * 「耳朵現在聽到的」是音訊時鐘上的哪個時間點。
 * perfMs 是 performance.now() 時基的毫秒（鍵盤事件的 e.timeStamp 也是），
 * 用 getOutputTimestamp 換算，喇叭和驅動的延遲也一併算進去。
 */
export function heardTime(perfMs = performance.now()) {
  if (!ctx) return 0;
  const ts = ctx.getOutputTimestamp?.();
  if (ts && ts.performanceTime > 0) return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
  const lag = ctx.outputLatency || ctx.baseLatency || 0;
  return ctx.currentTime - lag + (perfMs - performance.now()) / 1000;
}

function noiseHit(t, { type, freq, q = 1, vol, decay }) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + decay + 0.05);
}

const DRUMS = {
  /** 閉合 hi-hat：高頻雜訊，很短 */
  hihat(t, vel) {
    noiseHit(t, { type: "highpass", freq: 7500, vol: 0.16 * vel, decay: 0.045 });
    noiseHit(t, { type: "bandpass", freq: 10500, q: 1.5, vol: 0.1 * vel, decay: 0.03 });
  },
  /** Cross-stick：鼓棒敲鼓框，短促的木頭聲 */
  cross(t, vel) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(1900, t);
    o.frequency.exponentialRampToValueAtTime(900, t + 0.02);
    g.gain.setValueAtTime(0.35 * vel, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.06);
    noiseHit(t, { type: "bandpass", freq: 2400, q: 3, vol: 0.45 * vel, decay: 0.035 });
  },
  /** 大鼓：Bossa nova 踩得輕，低而圓 */
  kick(t, vel) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.75 * vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.3);
  },
  /** 節拍器 */
  click(t, vel) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = vel > 0.8 ? 1760 : 1320;
    g.gain.setValueAtTime(0.18 * vel, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 0.05);
  },
};

/** 尼龍弦吉他的一個音：亮的起音很快變暗、衰減 */
function pluck(midi, t, dur, vel) {
  const f = hz(midi);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.Q.value = 0.7;
  lp.frequency.setValueAtTime(Math.min(f * 10, 9000), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(f * 1.5, 400), t + 0.25);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12 * vel, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.035 * vel, t + 0.18);
  g.gain.setTargetAtTime(0.0001, t + dur, 0.06);
  const o1 = ctx.createOscillator();
  o1.type = "triangle";
  o1.frequency.value = f;
  const o2 = ctx.createOscillator();
  o2.type = "sawtooth";
  o2.frequency.value = f;
  o2.detune.value = 4;
  const g2 = ctx.createGain();
  g2.gain.value = 0.25;
  o1.connect(lp);
  o2.connect(g2).connect(lp);
  lp.connect(g).connect(out);
  o1.start(t);
  o2.start(t);
  o1.stop(t + dur + 0.4);
  o2.stop(t + dur + 0.4);
}

/** 吉他刷一個和弦：由低到高稍微錯開，像手指撥弦 */
export function strum(midis, { when, dur = 0.3, vel = 0.8 } = {}) {
  unlock();
  const t = when ?? ctx.currentTime;
  midis.forEach((m, i) => pluck(m, t + i * 0.008, dur, vel));
}

export function bassNote(midi, { when, dur = 0.5 } = {}) {
  unlock();
  bass(midi, when ?? ctx.currentTime, dur);
}

/** 打一下鼓。when 省略就是馬上。 */
export function drum(name, { when, vel = 1 } = {}) {
  unlock();
  DRUMS[name](when ?? ctx.currentTime, vel);
}

/* ---------- 伴奏樂隊 ---------- */

/** 3 音和 7 音放在 F3–E4 附近，當作鋼琴的 comping */
function compVoicing(chord) {
  const d = QUALITIES[chord.quality].degrees;
  const notes = [3, 7].map((k) => mod12(chord.rootPc + d[k][0]));
  return notes.map((pc) => 53 + mod12(pc - 53)).sort((a, b) => a - b);
}

function bassRoot(pc) {
  return 31 + mod12(pc - 31); // G1–F#2
}

/**
 * 循環播放和弦進行。bars = [{ rootPc, quality, ... }]，每小節 4 拍。
 * onBeat({ bar, beat, chord, countIn }) 會在那一拍真正響起時被呼叫。
 */
export class Band {
  constructor() {
    this.timer = null;
    this.playing = false;
  }

  get spb() {
    return 60 / this.bpm;
  }

  start({ bars, bpm = 120, swing = 0.66, onBeat }) {
    unlock();
    this.stop();
    this.bars = bars;
    this.bpm = bpm;
    this.swing = swing;
    this.onBeat = onBeat;
    this.beat = -4; // 先數四拍
    this.startTime = ctx.currentTime + 0.12;
    this.next = this.startTime;
    this.playing = true;
    this.timer = setInterval(() => this.tick(), 25);
    this.tick();
  }

  setTempo(bpm) {
    this.bpm = bpm;
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.playing = false;
  }

  /** 現在距離最近的拍點幾秒，用來判斷有沒有彈在拍子上 */
  offBeat() {
    if (!this.playing) return Infinity;
    const since = ctx.currentTime - (this.next - this.spb);
    return Math.min(Math.abs(since), Math.abs(this.spb - since));
  }

  tick() {
    while (this.next < ctx.currentTime + 0.12) {
      this.schedule(this.beat, this.next);
      this.next += this.spb;
      this.beat++;
    }
  }

  schedule(i, t) {
    const spb = this.spb;
    const swung = t + spb * this.swing;
    if (i < 0) {
      cymbal(t, { vol: 0.2, decay: 0.05, freq: 9000 });
      this.notify(t, { countIn: true, beat: i + 4 });
      return;
    }
    const n = this.bars.length;
    const bar = Math.floor(i / 4) % n;
    const beat = i % 4;
    const chord = this.bars[bar];
    const nextChord = this.bars[(bar + 1) % n];

    // 鼓：ride 的 swing 圖形，hi-hat 踩在 2、4 拍
    cymbal(t, { vol: beat % 2 ? 0.1 : 0.13 });
    if (beat % 2) {
      cymbal(swung, { vol: 0.07 });
      cymbal(t, { vol: 0.08, decay: 0.05, freq: 9000 });
    }
    if (beat === 0) kick(t, 0.18);

    // 貝斯：根音、和弦音、五音、半音趨近下一個根音
    const root = bassRoot(chord.rootPc);
    const d = QUALITIES[chord.quality].degrees;
    let note;
    if (beat === 0) note = root;
    else if (beat === 1) note = root + d[3][0];
    else if (beat === 2) note = root + d[5][0];
    else {
      const target = bassRoot(nextChord.rootPc);
      note = target + (target > root + d[5][0] ? -1 : 1);
    }
    bass(note, t, spb * 0.9);

    // 鋼琴：Charleston 節奏（第 1 拍、第 2 拍的後半拍）
    const comp = compVoicing(chord);
    if (beat === 0) comp.forEach((m) => playNote(m, { when: t, dur: spb * 0.5, vel: 0.35 }));
    if (beat === 1) comp.forEach((m) => playNote(m, { when: swung, dur: spb * 0.4, vel: 0.3 }));

    this.notify(t, { bar, beat, chord, countIn: false });
  }

  notify(t, info) {
    const delay = Math.max(0, (t - ctx.currentTime) * 1000);
    const timer = this.timer;
    setTimeout(() => this.timer === timer && this.onBeat?.(info), delay);
  }
}

