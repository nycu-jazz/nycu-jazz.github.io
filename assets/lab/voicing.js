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
const rangeSel = $("[data-p-range]");
const typeNames = { "2-note": "兩個音", "3-note": "三個音", "4-note": "四個音（省略根音）", "2-hand-4-note": "雙手四個音" };
typeSel.replaceChildren(...Object.entries(VOICINGS).map(([id, v]) => new Option(typeNames[id] ?? v.name, id)));
rootSel.replaceChildren(...ROOT_CHOICES.map((r) => new Option(pcName(pcOf(r)), r)));
qualSel.replaceChildren(...QUALITY_ORDER.map((q) => new Option(QUALITIES[q].symbol, q)));
let variantIndex = 0;

function setMode(next) {
  stopExample();
  mode = next;
  rootSel.parentElement.hidden = qualSel.parentElement.hidden = mode === "practice";
  rangeSel.parentElement.hidden = mode !== "practice";
  task.midiHeld.clear();
  keyboard.clearMarks();
  keyboard.setSelected(null);
  if (next === "learn") showLearn(false);
  else newTask();
  keyboard.showRows();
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

function legend(...items) {
  for (const kind of ["left", "right", "correct", "extra", "missing", "selected"]) {
    $(`[data-v-${kind}]`).hidden = !items.includes(kind);
  }
}

function markHands(notes) {
  keyboard.markNotes(notes);
  const other = $("[data-keyboard] .is-sel:not(.is-voice)");
  legend("left", notes.some((n) => n.hand === "R") && "right", other && "selected");
  keyboard.reveal(notes[0].midi, notes.at(-1).midi);
}

function displayChord(notes, rootPc, quality, index) {
  markHands(notes);
  syncVariants(index);
  $("[data-v-title]").textContent = chordSymbol(rootPc, quality);
  $("[data-v-notes]").textContent = describe(notes, rootPc);
}

function isMajor(quality) {
  return quality === "maj7" || quality === "7";
}

function showLearn(play) {
  const { voicing, rootPc, quality } = current();
  const v = voicing.variants[variantIndex];
  const notes = placeVoicing(rootPc, quality, v, voicing.center, voicing.centerR ?? null);
  displayChord(notes, rootPc, quality, variantIndex);
  $("[data-v-desc]").textContent = voicing.desc;
  $("[data-v-251]").textContent = isMajor(quality) ? "聽 ii–V–I" : "聽 ii–V–i";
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
    if (el === typeSel) keyboard.fit(typeSel.value === "2-hand-4-note");
    renderVariants();
    if (mode === "practice") newTask();
    else showLearn(true);
    if (el === typeSel) keyboard.showRows();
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
  const major = isMajor(quality);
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

// 先從常用的三個根音練起，熟了再換全部
const RANGES = {
  basic: { roots: [0, 5, 7], qualities: ["maj7", "m7", "7"] },
  all: { roots: [...Array(12).keys()], qualities: ["maj7", "m7", "7", "m7b5"] },
};
rangeSel.addEventListener("change", newTask);

// 依題目的和弦拼出實際級數，例如半減七的 5 音要標成 ♭5。
function taskGuide() {
  const { variants } = VOICINGS[task.type];
  const degree = (n) => n === "1" ? "根音" : QUALITIES[task.quality].degrees[n][1];
  const hand = (notes) => notes.map(degree).join("、");
  if (variants[0].R.length) {
    return variants.map((v) => `左手彈${hand(v.L)}，右手彈 ${hand(v.R)}`).join("，或\n") + "。";
  }
  if (task.type === "2-note") {
    const [low, high] = variants[0].L.map(degree);
    return `左手彈 ${low} 音和 ${high} 音，根音不用彈。`;
  }
  return `左手彈 ${variants.map((v) => hand(v.L)).join(" 或 ")}。`;
}

function newTask() {
  stopExample();
  task.mistakes = 0;
  task.midiHeld.clear();
  task.type = typeSel.value; // 練習的 voicing 類型跟學習模式選的一樣
  const { roots, qualities } = RANGES[rangeSel.value];
  const last = chordSymbol(task.rootPc, task.quality);
  do {
    task.rootPc = pick(roots);
    task.quality = pick(qualities);
  } while (chordSymbol(task.rootPc, task.quality) === last); // 不連續出同一題
  task.selected.clear();
  updateSelection();
  keyboard.reveal(input.base, input.base + 10);
  $("[data-p-prompt]").textContent = chordSymbol(task.rootPc, task.quality);
  $("[data-p-task]").textContent = taskGuide();
  updateTaskScore();
}

function toggle(midi) {
  if (task.selected.has(midi)) task.selected.delete(midi);
  else task.selected.add(midi);
  updateSelection();
}

function updateSelection() {
  setPrimary(false);
  const notes = [...task.selected].sort((a, b) => a - b);
  keyboard.markNotes([]);
  keyboard.setSelected(notes);
  legend(notes.length && "selected");
  $("[data-p-selected]").textContent = notes.length ? "已選 " + notes.map(midiName).join(" · ") : "點琴鍵選音，再點一次取消。";
  $("[data-p-feedback]").textContent = "";
}

function setPrimary(solved) {
  $("[data-p-check]").classList.toggle("primary", !solved);
  $("[data-p-next]").classList.toggle("primary", solved);
  if (solved) $("[data-p-next]").focus({ preventScroll: true });
}

function check() {
  $("[data-p-feedback]").classList.add("error");
  const notes = [...task.selected].sort((a, b) => a - b);
  if (!notes.length) {
    setPrimary(false);
    $("[data-p-feedback]").textContent = "還沒有選任何音。點琴鍵、用電腦鍵盤，或直接在 MIDI 鍵盤上按和弦。";
    return;
  }
  const voicing = VOICINGS[task.type];
  const r = checkVoicing(task.rootPc, task.quality, voicing, notes);
  // 和計分一樣，以音高類別比對；同一個音多彈一個八度也算多選。
  const missing = placeVoicing(task.rootPc, task.quality, r.variant, voicing.center, voicing.centerR ?? null);
  const correct = [];
  const extra = [];
  for (const midi of notes) {
    const index = missing.findIndex((n) => mod12(n.midi) === mod12(midi));
    if (index === -1) extra.push(midi);
    else {
      missing.splice(index, 1);
      correct.push(midi);
    }
  }
  if (!r.ok) task.mistakes++;
  const reveal = task.mistakes >= 2;
  keyboard.markAnswer(correct, extra, reveal ? missing : []);
  legend(correct.length && "correct", extra.length && "extra", reveal && missing.length && "missing");
  setPrimary(r.ok);
  task.total++;
  let msg;
  if (r.ok) {
    task.right++;
    $("[data-p-feedback]").classList.remove("error");
    // 兩音配置的兩種排法有相同的音高類別，依實際低音辨識。
    const ordered = voicing.variants.find((v) => [...v.L, ...v.R].every((deg, i) =>
      mod12(notes[i] - task.rootPc) === mod12(QUALITIES[task.quality].degrees[deg][0])));
    msg = ordered ? `正確，這是「${ordered.label}」的排法。` : `正確，音和「${r.variant.label}」相同，順序不同。`;
    playExample(notes, { dur: 1.4, roll: 0.015 });
  } else {
    const parts = [];
    if (missing.length) parts.push(reveal
      ? `少了 ${missing.map((n) => spell(task.rootPc, n.label, n.midi) + " (" + n.label + ")").join("、")}`
      : `還少 ${missing.length} 個音`);
    if (extra.length) parts.push(`多了 ${extra.map(midiName).join("、")}`);
    if (r.bassWrong) parts.push("最低音要是根音");
    msg = `選對 ${correct.length} 個音，${parts.join("，")}。`;
    if (!reveal && missing.length) msg += "再檢查一次會標出少選的音。";
  }
  $("[data-p-feedback]").textContent = msg;
  updateTaskScore();
  $("[data-p-feedback]").scrollIntoView({ block: "nearest", behavior: "instant" });
}

function showAnswer() {
  const voicing = VOICINGS[task.type];
  // 例如三音配置可以加 9 或 13，參考答案要沿用檢查時最接近的排法。
  const result = checkVoicing(task.rootPc, task.quality, voicing, [...task.selected]);
  const notes = placeVoicing(task.rootPc, task.quality, result.variant, voicing.center, voicing.centerR ?? null);
  const missing = notes.filter((n) => result.missing.includes(n.label)).map((n) => spell(task.rootPc, n.label, n.midi));
  const hint = task.selected.size && missing.length ? `少了 ${missing.join("、")}。` : "";
  markHands(notes);
  $("[data-p-feedback]").classList.remove("error");
  $("[data-p-feedback]").textContent = hint + "參考答案　" + describe(notes, task.rootPc);
  if (!task.selected.size) $("[data-p-selected]").textContent = "答案標在琴鍵上。";
  setPrimary(true);
  keyboard.showRows();
  $("[data-p-feedback]").scrollIntoView({ block: "nearest", behavior: "instant" });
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
$("[data-p-next]").addEventListener("click", () => {
  newTask();
  $("[data-p-check]").focus({ preventScroll: true });
});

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
