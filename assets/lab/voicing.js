// 遊戲二：voicing。學習模式看、聽、比較；練習模式自己按出來。

import {
  pcOf, mod12, chordSymbol, placeVoicing, voiceLead, checkVoicing,
  QUALITIES, QUALITY_ORDER, ROOT_CHOICES, pcName, pick, spell, midiName,
} from "./theory.js";
import { unlock, playChord, Player, now } from "./audio.js";
import { Keyboard } from "./keyboard.js";
import { NoteInput, bindInputPanel, bindModes } from "./input.js";

const DATA = JSON.parse(document.getElementById("lab-data").textContent);
const VOICINGS = DATA.voicings;
const $ = (sel) => document.querySelector(sel);

const player = new Player();
let mode = "learn";

const keyboard = new Keyboard($("[data-keyboard]"), { low: 36, high: 84, onDown: noteOn, onUp: noteOff });
const input = new NoteInput({
  onNoteOn: noteOn,
  onNoteOff: noteOff,
  onSustain: (down) => player.setSustain(down),
  base: 48,
});
bindInputPanel($("[data-input]"), input);

/* ---------- 表單 ---------- */

const typeSel = $("[data-v-type]");
const rootSel = $("[data-v-root]");
const qualSel = $("[data-v-quality]");
typeSel.replaceChildren(...Object.entries(VOICINGS).map(([id, v]) => new Option(v.name, id)));
rootSel.replaceChildren(...ROOT_CHOICES.map((r) => new Option(pcName(pcOf(r)), r)));
qualSel.replaceChildren(...QUALITY_ORDER.map((q) => new Option(QUALITIES[q].symbol, q)));
let variantIndex = 0;

function setMode(next) {
  stopExample();
  mode = next;
  rootSel.parentElement.hidden = qualSel.parentElement.hidden = mode === "practice";
  task.midiHeld.clear();
  keyboard.clearMarks();
  keyboard.setSelected(null);
  if (next === "learn") showLearn(false);
  else newTask();
}

/* ---------- 學習模式 ---------- */

function current() {
  return { voicing: VOICINGS[typeSel.value], rootPc: pcOf(rootSel.value), quality: qualSel.value };
}

function renderVariants() {
  const { voicing } = current();
  variantIndex = Math.min(variantIndex, voicing.variants.length - 1);
  $("[data-v-variants]").replaceChildren(
    ...voicing.variants.map((v, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "choice";
      b.textContent = v.label;
      b.setAttribute("aria-pressed", String(i === variantIndex));
      b.addEventListener("click", () => {
        stopExample();
        variantIndex = i;
        showLearn(true);
      });
      return b;
    }),
  );
}

function syncVariants(index) {
  document.querySelectorAll("[data-v-variants] button").forEach((button, i) => {
    button.setAttribute("aria-pressed", String(i === index));
  });
}

function describe(notes, rootPc) {
  const hand = (h) => notes.filter((n) => n.hand === h).map((n) => `${spell(rootPc, n.label, n.midi)} (${n.label})`).join("、");
  const L = hand("L");
  const R = hand("R");
  return R ? `左手：${L}　右手：${R}` : `左手：${L}`;
}

function displayChord(notes, rootPc, quality, index) {
  keyboard.markNotes(notes);
  keyboard.reveal(notes[0].midi, notes.at(-1).midi);
  syncVariants(index);
  $("[data-v-title]").textContent = chordSymbol(rootPc, quality);
  $("[data-v-notes]").textContent = describe(notes, rootPc);
}

function showLearn(play) {
  const { voicing, rootPc, quality } = current();
  const v = voicing.variants[variantIndex];
  const notes = placeVoicing(rootPc, quality, v, voicing.center, voicing.centerR ?? null);
  displayChord(notes, rootPc, quality, variantIndex);
  $("[data-v-desc]").textContent = voicing.desc;
  if (play) playExample(notes.map((n) => n.midi), { dur: 1.6, roll: 0.015 });
}

// 示範期間選單跟著目前和弦走。中止或播完後，回到原本選擇的和弦。
let sequence = null;
let cancelSound = null;
function stopExample() {
  cancelSound?.();
  cancelSound = null;
  if (!sequence) return;
  sequence.timers.forEach(clearTimeout);
  sequence.sounds.forEach((cancel) => cancel());
  rootSel.value = sequence.root;
  qualSel.value = sequence.quality;
  sequence = null;
  $("[data-v-progression]").textContent = "";
  $("[data-v-251]").textContent = "聽 ii–V–I";
  syncVariants(variantIndex);
}

function playExample(notes, options) {
  stopExample();
  cancelSound = playChord(notes, options);
}

for (const el of [typeSel, rootSel, qualSel]) {
  el.addEventListener("change", () => {
    const value = el.value;
    stopExample();
    el.value = value;
    renderVariants();
    if (mode === "practice") return newTask();
    showLearn(true);
  });
}

$("[data-v-play]").addEventListener("click", () => {
  stopExample();
  showLearn(true);
});

/** 以選的根音當 I：大和弦走大調 ii–V–I，其他走小調 ii–V–i */
$("[data-v-251]").addEventListener("click", () => {
  if (sequence) {
    stopExample();
    return showLearn(false);
  }
  stopExample();
  unlock();
  const { voicing, rootPc, quality } = current();
  const major = quality === "maj7" || quality === "7";
  const chords = major
    ? [{ rootPc: mod12(rootPc + 2), quality: "m7" }, { rootPc: mod12(rootPc + 7), quality: "7" }, { rootPc, quality: "maj7" }]
    : [{ rootPc: mod12(rootPc + 2), quality: "m7b5" }, { rootPc: mod12(rootPc + 7), quality: "7alt" }, { rootPc, quality: "m6" }];
  const path = voiceLead(chords, voicing);
  const dur = 1.4;
  const t0 = now() + 0.1;
  sequence = { timers: [], sounds: [], root: rootSel.value, quality };
  $("[data-v-251]").textContent = "停止示範";
  const progression = $("[data-v-progression]");
  const steps = path.map((c) => {
    const step = document.createElement("span");
    const name = document.createElement("b");
    name.textContent = chordSymbol(c.rootPc, c.quality);
    step.append(name, c.variant.label);
    return step;
  });
  progression.replaceChildren(...steps);
  path.forEach((c, i) => {
    sequence.sounds.push(playChord(c.notes.map((n) => n.midi), { when: t0 + i * dur, dur: dur * 0.95 }));
    sequence.timers.push(setTimeout(() => {
      rootSel.value = ROOT_CHOICES[c.rootPc];
      qualSel.value = c.quality;
      steps.forEach((step, j) => step.classList.toggle("current", i === j));
      displayChord(c.notes, c.rootPc, c.quality, voicing.variants.indexOf(c.variant));
    }, 100 + i * dur * 1000));
  });
  sequence.timers.push(setTimeout(() => {
    stopExample();
    showLearn(false);
  }, 100 + path.length * dur * 1000));
});

/* ---------- 練習模式 ---------- */

const task = { rootPc: 0, quality: "maj7", type: "2-note", selected: new Set(), midiHeld: new Set(), right: 0, total: 0 };

function newTask() {
  stopExample();
  task.midiHeld.clear();
  task.type = typeSel.value; // 練習的 voicing 類型跟學習模式選的一樣
  task.rootPc = Math.floor(Math.random() * 12);
  task.quality = pick(["maj7", "m7", "7", "m7b5"]);
  task.selected.clear();
  updateSelection();
  keyboard.reveal(input.base, input.base + 9);
  $("[data-p-prompt]").textContent = chordSymbol(task.rootPc, task.quality);
  updateTaskScore();
}

function toggle(midi) {
  if (task.selected.has(midi)) task.selected.delete(midi);
  else task.selected.add(midi);
  updateSelection();
}

function updateSelection() {
  const notes = [...task.selected].sort((a, b) => a - b);
  keyboard.markNotes([]);
  keyboard.setSelected(notes);
  $("[data-p-selected]").textContent = notes.length ? "已選 " + notes.map(midiName).join(" · ") : "尚未選音";
  $("[data-p-feedback]").textContent = "";
}

function check() {
  $("[data-p-feedback]").classList.add("error");
  const notes = [...task.selected].sort((a, b) => a - b);
  if (!notes.length) {
    $("[data-p-feedback]").textContent = "還沒有選任何音。點琴鍵、用電腦鍵盤，或直接在 MIDI 鍵盤上按和弦。";
    return;
  }
  const voicing = VOICINGS[task.type];
  const r = checkVoicing(task.rootPc, task.quality, voicing, notes);
  task.total++;
  let msg;
  if (r.ok) {
    task.right++;
    $("[data-p-feedback]").classList.remove("error");
    msg = `正確，這是「${r.variant.label}」的排法。`;
    playExample(notes, { dur: 1.4, roll: 0.015 });
  } else {
    const parts = [];
    if (r.missing.length) parts.push(`少了 ${r.missing.join("、")}`);
    if (r.extra.length) parts.push(`多了 ${r.extra.map(pcName).join("、")}`);
    if (r.bassWrong) parts.push("最低音要是根音");
    if (!parts.length) parts.push(`這個 voicing 要剛好 ${[...r.variant.L, ...r.variant.R].length} 個音`);
    const matched = notes.some((m) => !r.extra.includes(mod12(m)));
    msg = `${matched ? "部分答對" : "答錯了"}，${parts.join("，")}。`;
  }
  $("[data-p-feedback]").textContent = msg;
  updateTaskScore();
}

function showAnswer() {
  const voicing = VOICINGS[task.type];
  const notes = placeVoicing(task.rootPc, task.quality, voicing.variants[0], voicing.center, voicing.centerR ?? null);
  keyboard.markNotes(notes);
  keyboard.reveal(notes[0].midi, notes.at(-1).midi);
  $("[data-p-feedback]").classList.remove("error");
  $("[data-p-feedback]").textContent = "參考答案　" + describe(notes, task.rootPc);
  playExample(notes.map((n) => n.midi), { dur: 1.6, roll: 0.015 });
}

function updateTaskScore() {
  $("[data-p-score]").textContent = task.total ? `答對 ${task.right} / ${task.total} 次` : "";
}

$("[data-p-check]").addEventListener("click", check);
$("[data-p-clear]").addEventListener("click", () => {
  task.selected.clear();
  updateSelection();
});
$("[data-p-answer]").addEventListener("click", showAnswer);
$("[data-p-next]").addEventListener("click", newTask);

/* ---------- 輸入 ---------- */

function noteOn(midi, vel, source) {
  player.on(midi, vel);
  keyboard.setDown(midi, true);
  if (mode !== "practice") return;
  if (source === "midi") {
    // MIDI 可以真的同時按住四個音：手一按下就是新的一組，全部放開時自動檢查
    if (!task.midiHeld.size) task.selected.clear();
    task.midiHeld.add(midi);
    task.selected.add(midi);
    updateSelection();
  } else {
    // 電腦鍵盤通常沒辦法同時按住四個鍵，所以改成「按一下選、再按一下取消」
    toggle(midi);
  }
}

function noteOff(midi, source) {
  player.off(midi);
  keyboard.setDown(midi, false);
  if (mode === "practice" && source === "midi" && task.midiHeld.delete(midi) && !task.midiHeld.size) check();
}

/* ---------- 開始 ---------- */

renderVariants();
bindModes(setMode);
