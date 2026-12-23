// 遊戲一：和弦配音階。問答模式練判斷，Jam 模式跟著伴奏即興。

import {
  pcOf, mod12, chordSymbol, chordPcs, scalePcs, intervalLabel, degreeLabel,
  QUALITIES, shuffle, pick, pcName,
} from "./theory.js";
import { unlock, playNote, playChord, Player, Band, now } from "./audio.js";
import { Keyboard } from "./keyboard.js";
import { NoteInput, bindInputPanel, bindModes } from "./input.js";

const DATA = JSON.parse(document.getElementById("lab-data").textContent);
const $ = (sel, root = document) => root.querySelector(sel);

const player = new Player();
const band = new Band();
let mode = "quiz";

const keyboard = new Keyboard($("[data-keyboard]"), {
  low: 48,
  high: 84,
  onDown: noteOn,
  onUp: noteOff,
});

const input = new NoteInput({
  onNoteOn: noteOn,
  onNoteOff: noteOff,
  onSustain: (down) => player.setSustain(down),
});
bindInputPanel($("[data-input]"), input);

/* ---------- 共用 ---------- */

function noteOn(midi, vel) {
  player.on(midi, vel);
  keyboard.setDown(midi, true);
  if (mode === "jam") judge(midi);
}

function noteOff(midi) {
  player.off(midi);
  keyboard.setDown(midi, false);
}

/** 和弦示範：低音根音＋3、7 音 */
function chordNotes(rootPc, quality) {
  const d = QUALITIES[quality].degrees;
  const bass = 36 + mod12(rootPc - 36);
  const shell = [3, 7].map((k) => 53 + mod12(rootPc + d[k][0] - 53)).sort((a, b) => a - b);
  return [bass, ...shell];
}

let examples = [];
function stopExample() {
  examples.forEach((cancel) => cancel());
  examples = [];
}

function playScaleOver(rootPc, quality, steps) {
  unlock();
  const t = now() + 0.05;
  stopExample();
  examples.push(playChord(chordNotes(rootPc, quality), { when: t, dur: 0.25 * (steps.length + 2) + 0.6, vel: 0.45 }));
  const start = 60 + mod12(rootPc - 60);
  examples.push(...[...steps, 12].map((s, i) => playNote(start + s, { when: t + 0.35 + i * 0.25, dur: 0.24, vel: 0.7 })));
}

/* ---------- 模式切換 ---------- */

function setMode(next) {
  mode = next;
  if (next === "quiz") {
    stopJam();
    showQuestion();
  } else {
    stopExample();
    keyboard.clearMarks();
    renderChart();
  }
}

/* ---------- 問答模式 ---------- */

const quiz = { q: null, answered: false, right: 0, total: 0, streak: 0 };

function newQuestion() {
  const rule = pick(DATA.rules);
  const rootPc = Math.floor(Math.random() * 12);
  const accepted = [rule.answer, ...(rule.also || [])];
  const pool = Object.keys(DATA.scales).filter((id) => !accepted.includes(id));
  const options = shuffle([rule.answer, ...shuffle(pool).slice(0, 3)]);
  return { rule, rootPc, options };
}

function showQuestion() {
  stopExample();
  $("[data-q-listen]").textContent = "聽和弦";
  quiz.q = quiz.q && !quiz.answered ? quiz.q : newQuestion();
  quiz.answered = false;
  const { rule, rootPc, options } = quiz.q;
  const symbol = chordSymbol(rootPc, rule.quality);
  $("[data-panel=quiz] h2").textContent = `${symbol} 適合配哪個音階？`;
  let chord = symbol;
  if (rule.target) chord += ` → ${chordSymbol(mod12(rootPc + rule.target.interval), rule.target.quality)}`;
  $("[data-q-chord]").textContent = chord;
  $("[data-q-context]").textContent = rule.context;
  $("[data-q-feedback]").textContent = "";
  $("[data-q-next]").hidden = true;

  const box = $("[data-q-options]");
  box.replaceChildren(
    ...options.map((id) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "choice";
      b.dataset.id = id;
      const [name, translation] = DATA.scales[id].name.split("（");
      b.textContent = `${pcName(rootPc)} ${name}`;
      if (translation) {
        const detail = document.createElement("span");
        detail.textContent = translation.replace("）", "");
        b.append(detail);
      }
      b.addEventListener("click", () => answer(id, b));
      return b;
    }),
  );

  const chord4 = chordPcs(rootPc, rule.quality);
  keyboard.mark({
    chord: chord4,
    root: rootPc,
    labels: Object.fromEntries(chord4.map((pc) => [pc, degreeLabel(rootPc, rule.quality, pc)])),
  });
  updateScore();
}

function answer(id, button) {
  if (quiz.answered) return;
  quiz.answered = true;
  const { rule, rootPc } = quiz.q;
  const exact = id === rule.answer;
  const okay = exact || (rule.also || []).includes(id);
  quiz.total++;
  if (okay) quiz.right++;
  quiz.streak = exact ? quiz.streak + 1 : okay ? quiz.streak : 0;

  for (const b of document.querySelectorAll("[data-q-options] .choice")) {
    b.setAttribute("aria-disabled", "true");
    b.tabIndex = -1;
    if (b.dataset.id === rule.answer) {
      b.classList.add("is-correct");
      b.prepend("✓ ");
    }
  }
  if (!okay) {
    button.classList.add("is-wrong");
    button.prepend("× ");
  }

  const verdict = exact ? "答對了。" : okay ? "這個也可以。" : "答錯了。";
  $("[data-q-feedback]").classList.toggle("error", !okay);
  $("[data-q-feedback]").textContent = `${verdict}${rule.tip}`;
  $("[data-q-next]").hidden = false;
  $("[data-q-listen]").textContent = "再聽音階";

  showScale(rootPc, rule.quality, rule.answer);
  playScaleOver(rootPc, rule.quality, DATA.scales[rule.answer].steps);
  updateScore();
}

function showScale(rootPc, quality, scaleId) {
  const scale = scalePcs(rootPc, DATA.scales[scaleId].steps);
  keyboard.mark({
    scale,
    // 只標音階裡有的和弦音（altered 沒有 ♮5，就不標）
    chord: chordPcs(rootPc, quality).filter((pc) => scale.includes(pc)),
    root: rootPc,
    labels: Object.fromEntries(scale.map((pc) => [pc, intervalLabel(rootPc, pc, quality)])),
  });
}

function updateScore() {
  $("[data-q-score]").textContent = quiz.total
    ? `答對 ${quiz.right} / ${quiz.total} 題，目前連對 ${quiz.streak} 題`
    : "";
}

$("[data-q-next]").addEventListener("click", () => {
  quiz.q = null;
  showQuestion();
  $("[data-q-listen]").focus({ preventScroll: true });
});

$("[data-q-listen]").addEventListener("click", () => {
  const { rule, rootPc } = quiz.q;
  if (quiz.answered) playScaleOver(rootPc, rule.quality, DATA.scales[rule.answer].steps);
  else {
    stopExample();
    examples.push(playChord(chordNotes(rootPc, rule.quality), { dur: 1.4 }));
  }
});

/* ---------- Jam 模式 ---------- */

const jam = { bars: [], current: null, stats: { notes: 0, inScale: 0, onBeat: 0 } };
const progSelect = $("[data-jam-prog]");
const tempo = $("[data-jam-tempo]");
const hints = $("[data-jam-hints]");
const startBtn = $("[data-jam-start]");

progSelect.replaceChildren(
  ...DATA.progressions.map((p) => new Option(p.name, p.id)),
);

function loadProgression() {
  const p = DATA.progressions.find((x) => x.id === progSelect.value);
  jam.bars = p.bars.map((b) => ({ ...b, rootPc: pcOf(b.root) }));
}

function renderChart() {
  loadProgression();
  const first = jam.bars[0];
  $("[data-jam-chord]").textContent = chordSymbol(first.rootPc, first.quality);
  $("[data-jam-scale]").textContent = "預備四拍，從第一小節開始。";
  $("[data-jam-tip]").textContent = "跟著伴奏彈，試著在拍點落到和弦音。";
  $("[data-jam-chart]").replaceChildren(
    ...jam.bars.map((b, i) => {
      const li = document.createElement("li");
      li.dataset.bar = i;
      const scale = DATA.scales[b.scale].name.split("（")[0];
      li.innerHTML = `<b>${chordSymbol(b.rootPc, b.quality)}</b><small>${scale}</small>`;
      return li;
    }),
  );
}

progSelect.addEventListener("change", () => {
  const was = band.playing;
  stopJam();
  if (was) startJam();
});

tempo.addEventListener("input", () => {
  $("[data-jam-tempo-out]").textContent = tempo.value;
  band.setTempo(Number(tempo.value));
});

hints.addEventListener("change", () => jam.current && showChord(jam.current));

startBtn.addEventListener("click", () => (band.playing ? stopJam() : startJam()));

function startJam() {
  loadProgression();
  jam.stats = { notes: 0, inScale: 0, onBeat: 0 };
  updateStats();
  $("[data-jam-tip]").textContent = "";
  $("[data-jam-scale]").textContent = "預備";
  band.start({ bars: jam.bars, bpm: Number(tempo.value), onBeat });
  startBtn.textContent = "停止";
  startBtn.classList.remove("primary");
}

function stopJam() {
  band.stop();
  jam.current = null;
  startBtn.textContent = "開始伴奏";
  startBtn.classList.add("primary");
  keyboard.clearMarks();
  renderChart();
}

function onBeat({ countIn, beat, bar, chord }) {
  if (countIn) {
    $("[data-jam-scale]").textContent = `預備　${beat + 1} / 4`;
    return;
  }
  if (beat !== 0) return;
  for (const li of document.querySelectorAll("[data-jam-chart] li")) {
    li.classList.toggle("is-now", Number(li.dataset.bar) === bar);
  }
  showChord(chord);
}

function showChord(chord) {
  jam.current = chord;
  const scale = DATA.scales[chord.scale];
  $("[data-jam-chord]").textContent = chordSymbol(chord.rootPc, chord.quality);
  const bar = jam.bars.indexOf(chord) + 1;
  $("[data-jam-scale]").textContent = `${pcName(chord.rootPc)} ${scale.name.split("（")[0]} · ${bar} / ${jam.bars.length}`;
  const rule = DATA.rules.find((r) => r.quality === chord.quality && r.answer === chord.scale);
  $("[data-jam-tip]").textContent = rule ? rule.tip : "";
  if (hints.checked) showScale(chord.rootPc, chord.quality, chord.scale);
  else keyboard.mark({ root: chord.rootPc });
}

function judge(midi) {
  const c = jam.current;
  if (!c) return;
  const pc = mod12(midi);
  const inChord = chordPcs(c.rootPc, c.quality).includes(pc);
  const inScale = scalePcs(c.rootPc, DATA.scales[c.scale].steps).includes(pc);
  jam.stats.notes++;
  if (inScale || inChord) jam.stats.inScale++;
  if (inChord && band.offBeat() < 0.09) jam.stats.onBeat++;
  keyboard.flash(midi, inChord ? "hit-good" : inScale ? "hit-tense" : "hit-out");
  updateStats(inChord ? "和弦音" : inScale ? "延伸音" : "音階外");
}

function updateStats(last = "") {
  const s = jam.stats;
  $("[data-jam-stats]").textContent = s.notes
    ? `${last} · 共 ${s.notes} 音，音階內 ${Math.round((s.inScale / s.notes) * 100)}%，和弦音對拍 ${s.onBeat} 次`
    : "";
}

/* ---------- 開始 ---------- */

$("[data-jam-tempo-out]").textContent = tempo.value;
bindModes(setMode);
keyboard.reveal(60, 71);
