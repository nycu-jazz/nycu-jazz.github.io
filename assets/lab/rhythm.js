// 遊戲三：常用節奏 Pattern。鼓譜往左捲，音符碰到判定線時按下去。
// 時間一律用音訊時鐘：鼓聲排在音訊時鐘上，按鍵的時間也換算成「耳朵聽到的」音訊時間再比對。

import { unlock, drum, heardTime, now, strum, bassNote } from "./audio.js";
import { bindCalibration, suggestedLatency } from "./calibration.js";
import { bindKeyHints, dimMidi, NO_MIDI } from "./input.js";
import { pcOf, mod12, chordSymbol, voiceLead } from "./theory.js";

const DATA = JSON.parse(document.getElementById("lab-data").textContent);
const $ = (sel, root = document) => root.querySelector(sel);
const SVG = "http://www.w3.org/2000/svg";

bindKeyHints();

const pattern = DATA.rhythms.find((r) => r.id === "bossa-clave");
const LANES = ["hihat", "cross", "kick"];
const LANE_NAME = { hihat: "Hi-hat", cross: "Cross-stick", kick: "大鼓" };
const DEFAULT_KEYS = { hihat: "KeyJ", cross: "KeyF", kick: "Space" };

const PERFECT = 0.045; // 秒
const GOOD = 0.1;
const COUNT_IN = 4; // 拍
let beatWidth; // 依螢幕寬度決定，和速度無關

// 鼓譜的垂直位置：五線在 50–90，hi-hat 在第五線上方，cross-stick 在小鼓的間，大鼓在最下面的間
const Y = { hihat: 45, cross: 65, kick: 85 };
const STAFF_TOP = 50;
const STAFF_GAP = 10;
const BEAM_Y = 16;
const KICK_STEM_END = 116;
const HEIGHT = 150;
const TOP = 16; // 譜上方留給和弦名稱

/* ---------- 設定 ---------- */

const STORE = "nycu-jazz-lab:rhythm";
const saved = (() => {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
})();

const ui = {
  error: $("[data-r-error]"),
  summary: $("[data-r-summary]"),
  tempo: $("[data-r-tempo]"),
  faster: $("[data-r-faster]"),
  slower: $("[data-r-slower]"),
  tempoOut: $("[data-r-tempo-out]"),
  length: $("[data-r-length]"),
  lanes: [...document.querySelectorAll("[data-r-lane]")],
  click: $("[data-r-click]"),
  latency: $("[data-r-latency]"),
  latencyOut: $("[data-r-latency-out]"),
  start: $("[data-r-start]"),
  demo: $("[data-r-demo]"),
  slow: $("[data-r-slow-restart]"),
  view: $("[data-r-view]"),
  svg: $("[data-r-svg]"),
  banner: $("[data-r-banner]"),
  combo: $("[data-r-combo]"),
  map: $("[data-r-map]"),
  live: $("[data-r-live]"),
  result: $("[data-r-result]"),
  backing: $("[data-r-backing]"),
  preset: $("[data-r-preset]"),
  edit: $("[data-r-edit]"),
  editor: $("[data-r-editor]"),
  grid: $("[data-r-grid]"),
  share: $("[data-r-share]"),
  clear: $("[data-r-clear]"),
  shareStatus: $("[data-r-share-status]"),
  pads: Object.fromEntries([...document.querySelectorAll("[data-pad]")].map((p) => [p.dataset.pad, p])),
};

ui.tempo.value = saved.tempo ?? pattern.tempo;
if (["8", "16", "32"].includes(saved.length)) ui.length.value = saved.length;
if (Array.isArray(saved.lanes)) ui.lanes.forEach((c) => (c.checked = saved.lanes.includes(c.dataset.rLane)));
ui.click.checked = !!saved.click;
for (const b of pattern.backings) ui.backing.add(new Option(b.name, b.id));
ui.backing.add(new Option("不要伴奏，只有鼓", ""));
ui.backing.value = saved.backing ?? pattern.backings[0].id;
const keymap = { ...DEFAULT_KEYS, ...saved.keys };
ui.latency.value = saved.latency ?? 0;

/* ---------- 節奏：預設的或自訂的 ---------- */

const CELLS = pattern.bars * pattern.grid; // 16 格
const emptyLanes = () => Object.fromEntries(LANES.map((l) => [l, []]));
const cloneLanes = (lanes) => Object.fromEntries(LANES.map((l) => [l, [...(lanes[l] || [])]]));

/** 只留合法的格子，壞掉的存檔或網址不會讓頁面掛掉 */
function cleanLanes(lanes) {
  if (!lanes || typeof lanes !== "object") return null;
  return Object.fromEntries(LANES.map((l) => [
    l,
    [...new Set((Array.isArray(lanes[l]) ? lanes[l] : []).filter((c) => Number.isInteger(c) && c >= 0 && c < CELLS))].sort((a, b) => a - b),
  ]));
}

/** 分享連結：每個聲部 16 格編成 4 位十六進位，例如 #p=ffff.2492.9999 */
function encodePattern(lanes) {
  return LANES.map((l) => lanes[l].reduce((bits, c) => bits | (1 << c), 0).toString(16).padStart(4, "0")).join(".");
}
function decodePattern(hash) {
  const m = /^#p=([0-9a-f]{4})\.([0-9a-f]{4})\.([0-9a-f]{4})$/i.exec(hash);
  if (!m) return null;
  return Object.fromEntries(LANES.map((l, i) => {
    const bits = parseInt(m[i + 1], 16);
    return [l, [...Array(CELLS).keys()].filter((c) => bits & (1 << c))];
  }));
}

let custom = cleanLanes(saved.custom) ?? cloneLanes(pattern.presets[0].lanes);
let presetId = saved.preset === "custom" || pattern.presets.some((x) => x.id === saved.preset) ? saved.preset : pattern.presets[0].id;
const shared = decodePattern(location.hash);
if (shared) {
  custom = shared;
  presetId = "custom";
}

for (const x of pattern.presets) ui.preset.add(new Option(x.name, x.id));
ui.preset.add(new Option("自訂節奏", "custom"));
ui.preset.value = presetId;

function activeLanes() {
  if (presetId === "custom") return custom;
  return pattern.presets.find((x) => x.id === presetId).lanes;
}

function describeLane(cells) {
  if (cells.length === pattern.bars * pattern.grid) return "兩小節的每一拍和後半拍都要打。";
  const bars = [];
  for (let bar = 0; bar < pattern.bars; bar++) {
    const beats = cells.filter((cell) => Math.floor(cell / pattern.grid) === bar)
      .map((cell) => `第 ${Math.floor(cell % pattern.grid / 2) + 1} 拍${cell % 2 ? "後半" : ""}`);
    bars.push(`第 ${bar + 1} 小節${beats.length ? beats.join("、") : "休息"}`);
  }
  return bars.join("；") + "。";
}

function updatePatternText() {
  const lanes = activeLanes();
  const lines = LANES.map((lane) => {
    const line = document.createElement("p");
    const name = document.createElement("b");
    name.textContent = LANE_NAME[lane];
    line.append(name, " ", describeLane(lanes[lane]));
    return line;
  });
  $("[data-r-text]").replaceChildren(...lines);
  // 收合的 details 在部分瀏覽器不會提供 aria-describedby 的內容。
  $("#pattern-transcript").textContent = lines.map((line) => line.textContent).join(" ");
  const preset = pattern.presets.find((x) => x.id === presetId);
  $("[data-r-name]").textContent = preset?.name ?? "自訂節奏";
  $("[data-r-desc]").textContent = preset
    ? preset.desc
    : "按「編輯節奏」修改音符，或複製連結分享這兩小節。";
}

function save() {
  syncOutputs();
  try {
    localStorage.setItem(STORE, JSON.stringify({
      tempo: +ui.tempo.value,
      length: ui.length.value,
      lanes: playerLanes(),
      click: ui.click.checked,
      latency: +ui.latency.value,
      backing: ui.backing.value,
      keys: keymap,
      preset: presetId,
      custom,
    }));
  } catch {
    // 私密瀏覽可能不允許寫入，仍可使用目前的設定。
  }
}

const playerLanes = () => ui.lanes.filter((c) => c.checked).map((c) => c.dataset.rLane);
const latency = () => +ui.latency.value / 1000;

function applyLatency(ms) {
  ui.latency.value = ms;
  save();
}
const calibration = bindCalibration($(".latency"), applyLatency);

function syncOutputs() {
  ui.slower.disabled = !!run || +ui.tempo.value <= +ui.tempo.min;
  ui.faster.disabled = !!run || +ui.tempo.value >= +ui.tempo.max;
  ui.summary.textContent = `${ui.length.value} 小節 · ${ui.backing.value ? "有伴奏" : "只有鼓"}${ui.click.checked ? " · 節拍器" : ""}`;
  ui.tempoOut.textContent = ui.tempo.value;
  ui.latencyOut.textContent = ui.latency.value;
}

/* ---------- 譜面資料 ---------- */

/** 把 pattern 展開成 bars 小節的音符。beat 從第一小節第一拍算起，數拍不算在內。 */
function expand(bars) {
  const per = pattern.grid; // 每小節幾格（8 = 八分音符）
  const notes = [];
  const lanes = activeLanes();
  for (let bar = 0; bar < bars; bar++) {
    const pBar = bar % pattern.bars;
    for (const lane of LANES) {
      for (const pos of lanes[lane]) {
        if (Math.floor(pos / per) !== pBar) continue;
        const cell = pos % per;
        notes.push({ lane, bar, cell, beat: bar * 4 + (cell * 4) / per, vel: velocity(lane, cell) });
      }
    }
  }
  return notes.sort((a, b) => a.beat - b.beat);
}

function velocity(lane, cell) {
  if (lane === "hihat") return cell % 2 ? 0.55 : 0.85;
  if (lane === "kick") return cell % 4 === 0 ? 1 : 0.8;
  return 1;
}

/* ---------- 畫譜 ---------- */

const el = (name, attrs = {}, parent) => {
  const node = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  parent?.appendChild(node);
  return node;
};

const xOf = (beat) => (beat + COUNT_IN) * beatWidth;
const COUNT_WORDS = ["1", "+", "2", "+", "3", "+", "4", "+"];

let layout = { width: 800, hitX: 200 };
let scroller = null; // 會捲動的 <g>
let fixedLayer = null;
let cueMarks = {};

function drawScore(notes, bars, lanesForPlayer, preview = false) {
  const chords = currentChords();
  ui.svg.replaceChildren();
  // 寬螢幕把譜放大；座標仍用 150 高的邏輯單位
  const px = ui.view.clientWidth || 800;
  const scale = px >= 700 ? 1.32 : 1.08;
  const width = px / scale;
  // 手機的聲部欄只放圖示，名稱看下面的鼓墊，空間留給音符
  const wide = px >= 500;
  const gutter = wide ? 130 : 30;
  layout = { width, hitX: Math.max(gutter + 18, Math.round(width * 0.18)) };
  // 手機開始前把兩小節排進一個畫面，開始後放大間距方便跟
  beatWidth = px >= 700 ? 80 : wide ? 56 : preview ? (width - layout.hitX) / 8 : 50;
  // 讓 SVG 左上角對齊外框，避免取整高度後置中產生半個像素的空隙。
  ui.svg.setAttribute("preserveAspectRatio", "xMinYMin meet");
  ui.svg.setAttribute("viewBox", `0 ${-TOP} ${width} ${HEIGHT + TOP}`);
  ui.svg.setAttribute("height", Math.round((HEIGHT + TOP) * scale));

  // 五線（固定不動）
  const staff = el("g", { class: "staff" }, ui.svg);
  for (let i = 0; i < 5; i++) {
    const y = STAFF_TOP + i * STAFF_GAP;
    el("line", { x1: 0, x2: width, y1: y, y2: y }, staff);
  }

  // 會捲動的部分。標籤欄底下直接裁掉，任何縮放比例都不會從邊緣透出音符。
  const clip = el("clipPath", { id: "score-clip" }, ui.svg);
  el("rect", { x: gutter / 2, y: -TOP, width, height: HEIGHT + TOP }, clip);
  scroller = el("g", { class: "scroller" }, el("g", { "clip-path": "url(#score-clip)" }, ui.svg));

  for (let b = 0; !preview && b < COUNT_IN; b++) {
    const t = el("text", { x: xOf(b - COUNT_IN), y: 78, class: "count-in" }, scroller);
    t.textContent = b + 1;
  }

  for (let bar = 0; bar <= bars; bar++) {
    const x = xOf(bar * 4) - beatWidth * 0.35;
    el("line", { x1: x, x2: x, y1: STAFF_TOP, y2: STAFF_TOP + 4 * STAFF_GAP, class: bar === bars ? "barline end" : "barline" }, scroller);
    if (bar < bars) {
      const n = el("text", { x: x + 4, y: 36, class: "bar-no" }, scroller);
      n.textContent = bar + 1;
      const chord = chords?.[bar % chords.length];
      if (chord) {
        const c = el("text", { x: x + 4, y: 4, class: "chord-name" }, scroller);
        c.textContent = chordSymbol(chord.rootPc, chord.quality);
      }
      for (let c = 0; c < 8; c++) {
        const w = el("text", { x: xOf(bar * 4 + c / 2), y: 142, class: c % 2 ? "counting off" : "counting" }, scroller);
        w.textContent = COUNT_WORDS[c];
      }
    }
  }

  // 同一人打的 Hi-hat 和 Cross-stick 可共用符桿。分工時各自計算時值、符槓與休止符。
  const split = lanesForPlayer.includes("hihat") !== lanesForPlayer.includes("cross");
  const voices = split ? [["hihat"], ["cross"], ["kick"]] : [["hihat", "cross"], ["kick"]];
  for (const lanes of voices) {
    const lane = lanes[0];
    const owner = lanesForPlayer.includes(lane) ? "is-player" : "is-auto";
    const stems = el("g", { class: `stems lane-${lane} ${owner}` }, scroller);
    for (let bar = 0; bar < bars; bar++) {
      const inBar = notes.filter((n) => n.bar === bar && lanes.includes(n.lane));
      const events = voiceEvents(inBar.map((n) => n.cell));
      drawVoice(stems, bar, lane, events, inBar);
      for (const note of inBar) note.len = events.find((ev) => ev.cell === note.cell).len;
    }
  }

  for (const n of notes) {
    const x = xOf(n.beat);
    const len = n.len;
    const g = el("g", { class: `note lane-${n.lane}${lanesForPlayer.includes(n.lane) ? " is-player" : " is-auto"}` }, scroller);
    const y = Y[n.lane];
    if (n.lane === "hihat") {
      el("path", { d: `M${x - 4.5} ${y - 4.5} L${x + 4.5} ${y + 4.5} M${x - 4.5} ${y + 4.5} L${x + 4.5} ${y - 4.5}`, class: "x-head" }, g);
    } else {
      el("ellipse", { cx: x, cy: y, rx: 5.6, ry: 4, transform: `rotate(-20 ${x} ${y})`, class: len >= 4 ? "head hollow" : "head" }, g);
      if (n.lane === "cross") el("circle", { cx: x, cy: y, r: 8.5, class: "ring" }, g);
    }
    if (len === 3) el("circle", { cx: x + (n.lane === "cross" ? 12 : 9), cy: y - 1, r: 1.8, class: "dot" }, g);
    if (lanesForPlayer.includes(n.lane)) {
      el("circle", { cx: x, cy: y, r: 10, class: "next-outline" }, g);
    }
    n.el = g;
  }

  // 左側的聲部欄和判定線（固定不動，蓋在捲動的譜上）
  fixedLayer = el("g", { class: "fixed" }, ui.svg);
  el("rect", { x: 0, y: -TOP, width: gutter, height: HEIGHT + TOP, class: "gutter" }, fixedLayer);
  cueMarks = {};
  for (const lane of LANES) {
    const row = el("g", { class: lanesForPlayer.includes(lane) ? "lane is-player" : "lane" }, fixedLayer);
    const path = $("path", ui.pads[lane]).getAttribute("d");
    el("path", { d: path, transform: `translate(3 ${Y[lane] - 8}) scale(.5)` }, row);
    if (wide) {
      const name = el("text", { x: 26, y: Y[lane] + 4, class: "lane-name" }, row);
      name.textContent = LANE_NAME[lane];
      const key = el("text", { x: gutter - 5, y: Y[lane] + 4, class: "lane-key" }, row);
      key.textContent = shortLabel(keymap[lane]);
    }
    cueMarks[lane] = el("circle", { cx: layout.hitX, cy: Y[lane], r: 11, class: "cue" }, fixedLayer);
  }
  el("line", { x1: layout.hitX, x2: layout.hitX, y1: 28, y2: 102, class: "hit-line" }, fixedLayer);

  place(preview ? -0.35 : -COUNT_IN);
}

/**
 * 一個聲部在一小節（8 格）裡怎麼記：音符各多長、哪裡放休止符。
 * 以半小節（兩拍）為單位，音符不跨第 3 拍；休止符不跨拍。
 */
function voiceEvents(cells) {
  const on = [...new Set(cells)].sort((a, b) => a - b);
  if (!on.length) return [{ type: "rest", cell: 0, len: 8 }];
  const events = [];
  for (const half of [0, 4]) {
    const inHalf = on.filter((c) => c >= half && c < half + 4);
    if (!inHalf.length) {
      events.push({ type: "rest", cell: half, len: 4 });
      continue;
    }
    restsBetween(events, half, inHalf[0]);
    inHalf.forEach((c, i) => {
      const next = inHalf[i + 1] ?? half + 4;
      // 鼓聲不會延長：反拍上的音一律記成八分音符，後面補休止符，拍點才看得清楚
      const len = c % 2 ? 1 : next - c;
      events.push({ type: "note", cell: c, len });
      restsBetween(events, c + len, next);
    });
  }
  return events;
}

/** from 到 to 之間補休止符：整拍用四分休止符，半拍用八分休止符，不跨拍 */
function restsBetween(events, from, to) {
  for (let c = from; c < to;) {
    const len = c % 2 === 0 && c + 2 <= to ? 2 : 1;
    events.push({ type: "rest", cell: c, len });
    c += len;
  }
}

function drawVoice(parent, bar, voice, events, inBar) {
  // 分開記譜時，Cross-stick 的符桿接在外圈，符槓比 Hi-hat 低。
  const up = voice !== "kick";
  const dx = voice === "cross" ? 8.5 : up ? 5 : -5;
  const end = voice === "cross" ? 29 : up ? BEAM_Y : KICK_STEM_END;
  const xAt = (cell) => xOf(bar * 4 + cell / 2);
  for (const ev of events) if (ev.type === "rest") drawRest(parent, bar, ev, voice);

  const noteEvents = events.filter((ev) => ev.type === "note");
  for (const ev of noteEvents) {
    const x = xAt(ev.cell);
    const ys = inBar.filter((n) => n.cell === ev.cell).map((n) => Y[n.lane]);
    const y = voice === "cross" ? Y.cross : up ? Math.max(...ys) - 2 : Y.kick + 2;
    el("line", { x1: x + dx, x2: x + dx, y1: y, y2: end }, parent);
  }

  // 八分音符：同一個半小節裡相鄰的用符槓連起來，單獨一個就加符尾
  const runs = [];
  for (const ev of noteEvents) {
    if (ev.len !== 1) continue;
    const prev = runs.at(-1)?.at(-1);
    if (prev && prev.cell === ev.cell - 1 && Math.floor(prev.cell / 4) === Math.floor(ev.cell / 4)) runs.at(-1).push(ev);
    else runs.push([ev]);
  }
  for (const r of runs) {
    const x0 = xAt(r[0].cell);
    const x1 = xAt(r.at(-1).cell);
    if (r.length > 1) {
      el("rect", { x: x0 + dx - .75, y: up ? end : end - 4.5, width: x1 - x0 + 1.5, height: 4.5, class: "beam" }, parent);
    } else {
      el("path", { d: `M${x0 + dx} ${end} q 3 ${up ? 8 : -8} 10 ${up ? 13 : -13}`, class: "flag" }, parent);
    }
  }
}

/** 休止符：上聲部畫在譜的上半，大鼓的畫在下半 */
function drawRest(parent, bar, ev, voice) {
  const up = voice !== "kick";
  if (ev.len >= 4) {
    // 全休止符掛在線下，二分休止符坐在線上
    const cx = xOf(bar * 4 + (ev.cell + ev.len / 2) / 2);
    const y = voice === "cross" ? 64 : ev.len === 8
      ? (up ? STAFF_TOP : STAFF_TOP + 3 * STAFF_GAP)
      : (up ? STAFF_TOP + STAFF_GAP - 5 : STAFF_TOP + 4 * STAFF_GAP - 5);
    el("rect", { x: cx - 5.5, y, width: 11, height: 5, class: "rest" }, parent);
    return;
  }
  const x = xOf(bar * 4 + ev.cell / 2);
  const yc = Y[voice];
  if (ev.len === 2) {
    el("path", { d: `M${x - 1} ${yc - 11} L${x + 4} ${yc - 5} L${x - 1} ${yc + 1} L${x + 4} ${yc + 6} Q${x - 4} ${yc + 4} ${x + 1} ${yc + 12}`, class: "rest-line" }, parent);
  } else {
    el("circle", { cx: x - 2, cy: yc - 4, r: 2.3, class: "rest" }, parent);
    el("path", { d: `M${x - 2} ${yc - 2.5} Q${x + 1} ${yc - 1} ${x + 4} ${yc - 6} L${x} ${yc + 8}`, class: "rest-line" }, parent);
  }
}

/** 手機練習時的兩小節總覽，目前打到的那一格會亮起來 */
function drawMap(lanesForPlayer) {
  const lanes = activeLanes();
  ui.map.replaceChildren(...LANES.flatMap((lane) => Array.from({ length: pattern.bars * pattern.grid }, (_, cell) => {
    const dot = document.createElement("i");
    if (lanes[lane].includes(cell)) dot.className = lanesForPlayer.includes(lane) ? "is-player" : "is-auto";
    return dot;
  })));
}

/** 讓 beatPos 這一拍對準判定線 */
function place(beatPos) {
  scroller?.setAttribute("transform", `translate(${layout.hitX - xOf(beatPos)} 0)`);
}

function pop(lane, text, kind) {
  const t = el("text", { x: layout.hitX + 14, y: Y[lane] - 8, class: `pop pop-${kind}` }, fixedLayer);
  t.textContent = text;
  setTimeout(() => t.remove(), 650);
}

/* ---------- 遊戲進行 ---------- */

let run = null;

function newScore() {
  const stats = Object.fromEntries(LANES.map((lane) => [lane, { perfect: 0, good: 0, early: 0, miss: 0, offsets: [] }]));
  return { stats, stray: 0, combo: 0, best: 0 };
}

// 即時與中途結算用同一套計分。多打會中斷連續命中，但不算譜上的一個音。
function scoreHit(score, { note, grade, offset }) {
  if (!note) {
    score.stray++;
    score.combo = 0;
    return;
  }
  const s = score.stats[note.lane];
  s[grade]++;
  if (grade === "miss") {
    score.combo = 0;
    return;
  }
  if (grade === "good" && offset < 0) s.early++;
  s.offsets.push(offset);
  score.combo++;
  score.best = Math.max(score.best, score.combo);
}

function judge(note, grade, offset) {
  const entry = { note, grade, offset };
  run.judgments.push(entry);
  scoreHit(run, entry);
  if (note) mark(note, grade);
  const label = grade === "good" ? (offset < 0 ? "稍早" : "稍晚") : grade === "miss" ? "漏拍" : "準";
  if (note) pop(note.lane, label, grade);
  updateLive();
}

function start({ demo = false } = {}) {
  calibration.stop();
  const ctx = unlock();
  stop({ quiet: true });
  const lanes = demo ? [] : playerLanes();
  ui.error.textContent = "";
  const bars = demo ? pattern.bars * 2 : +ui.length.value;
  const spb = 60 / +ui.tempo.value;
  const notes = expand(bars);
  if (!demo && !lanes.length) {
    ui.error.textContent = "請先勾選至少一個要打的聲部。";
  } else if (!notes.length) {
    ui.error.textContent = "節奏是空的。請在編輯器加上音符，或選其他節奏。";
  } else if (!demo && !notes.some((n) => lanes.includes(n.lane))) {
    ui.error.textContent = "勾選的聲部沒有音符。請改選其他聲部或編輯節奏。";
  }
  if (ui.error.textContent) {
    ui.error.scrollIntoView({ block: "nearest", behavior: "instant" });
    return;
  }
  ui.result.hidden = true;
  openEditor(false);
  drawScore(notes, bars, lanes);

  const t0 = ctx.currentTime + 0.25; // 數拍第一拍
  const timeOf = (beat) => t0 + (beat + COUNT_IN) * spb;
  for (const n of notes) {
    n.time = timeOf(n.beat);
    n.player = lanes.includes(n.lane);
  }

  // 排程表：電腦打的鼓、數拍、節拍器
  const sched = [];
  for (const n of notes) if (!n.player) sched.push({ time: n.time, name: n.lane, vel: n.vel });
  for (let b = -COUNT_IN; b < bars * 4; b++) {
    if (b < 0 || ui.click.checked) sched.push({ time: timeOf(b), name: "click", vel: b % 4 === 0 ? 1 : 0.6 });
  }
  scheduleBand(sched, bars, timeOf, spb);
  sched.sort((a, b) => a.time - b.time);

  run = {
    demo, bars, spb, t0, notes, sched, si: 0, lanes,
    settings: {
      tempo: +ui.tempo.value, latency: +ui.latency.value, backing: ui.backing.value, click: ui.click.checked,
      pattern: cloneLanes(activeLanes()),
    },
    byLane: Object.fromEntries(LANES.map((l) => [l, notes.filter((n) => n.lane === l && n.player)])),
    ptr: Object.fromEntries(LANES.map((l) => [l, 0])),
    endTime: timeOf(bars * 4),
    judgments: [],
    ...newScore(),
  };
  run.timer = setInterval(tick, 25);
  tick();
  run.raf = requestAnimationFrame(frame);
  setRunning(true);
  ui.start.focus({ preventScroll: true });
  ui.banner.textContent = "預備四拍 · 停止後可改節奏、按鍵與播放設定";
  if (demo) Object.values(ui.pads).forEach((pad) => pad.classList.remove("active"));
  updateLive();
  $(".instrument").scrollIntoView({ block: "nearest", behavior: "instant" });
}

/** 進行中的即時分數 */
function updateLive() {
  if (!run) return;
  if (run.demo) {
    ui.live.textContent = "示範中 · 電腦演奏全部聲部";
    ui.combo.textContent = "";
    return;
  }
  const t = { perfect: 0, good: 0, early: 0, miss: 0 };
  for (const lane of run.lanes) for (const k in t) t[k] += run.stats[lane][k];
  const judged = t.perfect + t.good + t.miss;
  const acc = judged ? Math.round(((t.perfect + t.good * 0.5) / judged) * 100) : 100;
  ui.live.innerHTML = `<span>準確率 <b>${judged ? acc + "%" : "待判定"}</b></span><span>準 ${t.perfect} · 稍早 ${t.early} · 稍晚 ${t.good - t.early} · 漏拍 ${t.miss}${run.stray ? ` · 多打 ${run.stray}` : ""}</span>`;
  ui.combo.textContent = `連續 ${run.combo} 下`;
}

function tick() {
  if (!run) return;
  const horizon = now() + 0.15;
  while (run.si < run.sched.length && run.sched[run.si].time < horizon) {
    const s = run.sched[run.si++];
    if (s.play) s.play();
    else drum(s.name, { when: s.time, vel: s.vel });
  }
}

function frame() {
  if (!run) return;
  const h = heardTime();
  const beatPos = (h - run.t0) / run.spb - COUNT_IN;
  place(beatPos);

  const cells = pattern.bars * pattern.grid;
  ui.map.style.setProperty("--cell", beatPos < 0 ? -1 : Math.floor((beatPos / 4) * pattern.grid) % cells);

  const beat = Math.max(-COUNT_IN, Math.floor(beatPos));
  if (run.lastBeat !== beat) {
    run.lastBeat = beat;
    const phase = beat < 0 ? `預備 ${beat + COUNT_IN + 1} / 4`
      : `${run.demo ? "示範" : "練習"}　${Math.min(run.bars, Math.floor(beat / 4) + 1)} / ${run.bars} 小節`;
    ui.banner.textContent = `${phase} · ${run.settings.tempo} BPM · 停止後可改設定`;
  }

  const judgeNow = h - latency();
  for (const lane of run.lanes) {
    const list = run.byLane[lane];
    // 錯過的音符
    while (run.ptr[lane] < list.length) {
      const n = list[run.ptr[lane]];
      if (n.judged) { run.ptr[lane]++; continue; }
      if (judgeNow > n.time + GOOD) {
        judge(n, "miss");
        run.ptr[lane]++;
        continue;
      }
      break;
    }
    // 提示：下一個要打的音符
    const next = list[run.ptr[lane]];
    const dt = next ? next.time - judgeNow : Infinity;
    cueMarks[lane]?.classList.toggle("is-on", dt < run.spb * 0.5 && dt > -GOOD);
    cueMarks[lane]?.style.setProperty("--k", next ? Math.max(0, 1 - Math.abs(dt) / (run.spb * 0.5)) : 0);
    if (next && !next.el.classList.contains("is-next")) next.el.classList.add("is-next");
  }

  if (h > run.endTime + GOOD + 0.2) return finish();
  run.raf = requestAnimationFrame(frame);
}

function mark(n, grade) {
  n.judged = grade;
  n.el.classList.remove("is-next");
  n.el.classList.add(`is-${grade}`);
  const x = xOf(n.beat);
  const y = Y[n.lane];
  el("circle", { cx: x, cy: y, r: 9, class: "verdict" }, n.el);
  const symbol = el("text", { x, y: y + 5, class: "verdict-symbol" }, n.el);
  symbol.textContent = { perfect: "✓", good: "○", miss: "×" }[grade];
}

/** 玩家打了一下。ts 是事件的 performance.now() 時間。 */
function hit(lane, ts = performance.now(), vel = 1) {
  if (calibration.tap(ts)) return;
  unlock();
  drum(lane, { vel: lane === "hihat" ? 0.8 * vel : vel });
  flashPad(lane);
  if (!run || run.demo || !run.lanes.includes(lane)) return;

  const th = heardTime(ts) - latency();
  const list = run.byLane[lane];
  let best = null;
  for (let i = run.ptr[lane]; i < list.length; i++) {
    const n = list[i];
    if (n.time - th > GOOD) break;
    if (n.judged) continue;
    if (Math.abs(n.time - th) <= GOOD && (!best || Math.abs(n.time - th) < Math.abs(best.time - th))) best = n;
  }
  if (!best) {
    judge(null, "stray");
    pop(lane, "多打", "miss");
    return;
  }
  const dt = th - best.time;
  const grade = Math.abs(dt) <= PERFECT ? "perfect" : "good";
  judge(best, grade, dt);
}

function flashPad(lane) {
  const p = ui.pads[lane];
  if (!p) return;
  p.classList.remove("is-hit");
  void p.offsetWidth;
  p.classList.add("is-hit");
}

function partialResult(r) {
  const cutoff = heardTime() - latency();
  // 判定窗允許提早敲擊，停止當下還沒到拍點的音不能提前算進成績。
  const due = r.judgments.filter(({ note }) => !note || note.time <= cutoff);
  if (!due.some(({ note }) => note)) return null;
  const beat = (cutoff - r.t0) / r.spb - COUNT_IN;
  const stoppedAt = Math.min(r.bars, Math.floor(beat / 4) + 1);
  const result = { ...r, ...newScore(), stoppedAt };
  for (const entry of due) scoreHit(result, entry);
  return result;
}

function stop({ quiet = false } = {}) {
  if (!run) return;
  const partial = !quiet && !run.demo && partialResult(run);
  clearInterval(run.timer);
  cancelAnimationFrame(run.raf);
  run = null;
  setRunning(false);
  Object.values(cueMarks).forEach((c) => c.classList.remove("is-on"));
  idle();
  if (partial) return showResult(partial);
  if (!quiet) {
    ui.banner.textContent = "已停止。按「開始」再來一次";
    ui.combo.textContent = "";
  }
}

function finish() {
  const r = run;
  stop({ quiet: true });
  ui.combo.textContent = "";
  if (r.demo) {
    ui.banner.textContent = "示範結束。按「開始」換你打。";
    return;
  }
  ui.banner.textContent = "";
  showResult(r);
}

/** 建議只調整下一輪的設定，不改判定或成績。 */
function recommendation(score, r) {
  const { tempo, pattern: parts } = r.settings;
  if (score >= 90) {
    const add = LANES.find((lane) => parts[lane].length && !r.lanes.includes(lane));
    if (add) return { add, text: "保持速度，試著多打一個聲部。", action: `加入 ${LANE_NAME[add]}` };
    if (tempo < 160) {
      const faster = Math.min(160, tempo + 10);
      return { tempo: faster, text: "每個聲部都練過了，試著加快一點。", action: `挑戰 ${faster} BPM` };
    }
    return { demo: true, text: "已達最快速度。聽聽示範，比較輕重音。", action: "聽示範" };
  }

  const slower = score < 40 ? Math.min(80, tempo)
    : Math.max(50, Math.round(tempo * (score < 70 ? 0.8 : 0.95) / 2) * 2);
  if (slower === tempo) return { demo: true, text: "先跟著示範數拍，聽熟再打。", action: "先聽示範" };
  return { tempo: slower, text: "放慢速度，等音符碰到金線再打。", action: `用 ${slower} BPM 再試` };
}

function replay(r, advice = {}) {
  const settings = r.settings;
  ui.tempo.value = advice.tempo ?? settings.tempo;
  ui.length.value = r.bars;
  ui.click.checked = settings.click;
  ui.backing.value = settings.backing;
  for (const input of ui.lanes) {
    input.checked = r.lanes.includes(input.dataset.rLane) || input.dataset.rLane === advice.add;
  }
  save();
  idle();
  start({ demo: advice.demo });
}

function showResult(r) {
  const rows = r.lanes.map((lane) => {
    const s = r.stats[lane];
    const total = s.perfect + s.good + s.miss;
    const acc = total ? Math.round(((s.perfect + s.good * 0.5) / total) * 100) : 0;
    return { lane, ...s, total, acc, late: s.good - s.early };
  });
  const total = rows.reduce((a, x) => a + x.total, 0);
  const score = total ? Math.round((rows.reduce((a, x) => a + x.perfect + x.good * 0.5, 0) / total) * 100) : 0;
  const offsets = rows.flatMap((x) => x.offsets);
  const mean = offsets.length ? (offsets.reduce((a, x) => a + x, 0) / offsets.length) * 1000 : 0;

  const suggestion = suggestedLatency(offsets, r.settings.latency);
  let feel;
  if (!offsets.length) feel = "這一輪沒有打中音符，無法判斷早晚拍。";
  else {
    const ms = Math.round(Math.abs(mean));
    const direction = ms === 0 ? "落在拍點上" : `${mean < 0 ? "早" : "晚"}了 ${ms} ms`;
    feel = `打中的 ${offsets.length} 下平均${direction}。`;
    if (suggestion != null) feel += "拍點穩定偏晚，可能是裝置延遲，也可能是你習慣晚一點打。";
  }

  const next = recommendation(score, r);

  ui.result.innerHTML = `
    <div class="result-summary">
      <h2>${r.stoppedAt ? `練到第 ${r.stoppedAt} 小節` : "練習結果"} <span>${r.settings.tempo} BPM · 共 ${r.bars} 小節</span></h2>
      <p class="result-score"><b>${score}%</b> 準確率 <small>最長連續 ${r.best} 下${r.stray ? `・多打 ${r.stray} 下` : ""}</small></p>
      ${r.stoppedAt ? `<p class="lab-note">只計算停止前已判定的 ${total} 個音。</p>` : ""}
    </div>
    <div class="result-detail">
    <table>
      <thead><tr><th>聲部</th><th>準</th><th>稍早</th><th>稍晚</th><th>漏拍</th><th>準確率</th></tr></thead>
      <tbody>${rows.map((x) => `<tr><th>${LANE_NAME[x.lane]}</th><td>${x.perfect}</td><td>${x.early}</td><td>${x.late}</td><td>${x.miss}</td><td>${x.total ? x.acc + "%" : "未判定"}</td></tr>`).join("")}</tbody>
    </table>
    <p>${feel}</p>
    ${suggestion == null ? "" : `<button class="btn" type="button" data-r-apply>套用延遲 ${suggestion} ms</button>`}
    <p class="lab-context">${next.text}</p>
    <div class="lab-actions">
      <button class="btn primary" type="button" data-r-again>${next.action}</button>
      <button class="btn" type="button" data-r-repeat>原設定再打</button>
      <button class="btn" type="button" data-r-adjust>調整設定</button>
    </div>
    </div>`;
  ui.result.hidden = false;
  ui.banner.textContent = "這一輪結束，結果在下面";
  ui.result.focus({ preventScroll: true });
  ui.result.scrollIntoView({ behavior: "instant", block: "start" });
  $("[data-r-apply]", ui.result)?.addEventListener("click", (event) => {
    calibration.stop();
    calibration.clearReport();
    applyLatency(suggestion);
    event.currentTarget.textContent = `已套用延遲 ${suggestion} ms`;
    event.currentTarget.disabled = true;
  });
  $("[data-r-adjust]").addEventListener("click", () => {
    $(".play-settings").open = true;
    ui.tempo.focus({ preventScroll: true });
    $(".instrument").scrollIntoView({ block: "start", behavior: "instant" });
  });
  $("[data-r-again]", ui.result).addEventListener("click", () => replay(r, next));
  $("[data-r-repeat]", ui.result).addEventListener("click", () => replay(r));
}

function setRunning(on) {
  // 手機練習時總覽直接取代停用的設定列，高度不變，按鈕才不會移位
  if (on) {
    drawMap(run?.lanes ?? playerLanes());
    ui.map.style.minHeight = `${ui.map.parentElement.offsetHeight}px`;
  }
  $(".drums").classList.toggle("running", on);
  ui.start.textContent = on ? "停止" : "開始";
  ui.start.classList.toggle("primary", !on);
  ui.demo.hidden = on;
  ui.slow.hidden = !on;
  ui.slow.disabled = +ui.tempo.value <= +ui.tempo.min;
  ui.slow.textContent = ui.slow.disabled ? "已是最低速" : "降速重來";
  const keyButtons = document.querySelectorAll("[data-rebind], [data-rebind-reset]");
  const editorButtons = ui.editor.querySelectorAll("button");
  syncOutputs();
  const calibrationButtons = document.querySelectorAll(".latency button");
  for (const c of [ui.edit, ui.tempo, ui.latency, ...calibrationButtons, ui.length, ui.click, ui.backing, ui.preset, ...ui.lanes, ...keyButtons, ...editorButtons]) c.disabled = on;
  if (on && rebinding) {
    rebinding = null;
    refreshKeyLabels();
  }
}

function idle() {
  if (run) return;
  const lanes = playerLanes();
  drawScore(expand(+ui.length.value), +ui.length.value, lanes, true);
  ui.error.textContent = "";
  ui.combo.textContent = "";
  ui.live.textContent = !lanes.length ? "先在「我打」勾選要練的聲部。"
    : lanes.length === LANES.length ? "三個聲部都由你打。"
    : "你打金色音符，電腦打灰色音符。";
  for (const lane of LANES) ui.pads[lane].classList.toggle("active", lanes.includes(lane));
}

/* ---------- 輸入 ---------- */

const INTERACTIVE = /^(BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY|A)$/;

window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if (e.code === "Escape" && calibration.active) return calibration.stop();
  if (e.code === "Escape" && run) return stop();
  if (rebinding && !calibration.active) return rebind(e);
  const lane = LANES.find((l) => keymap[l] === e.code);
  if (!lane) return;
  const t = e.target;
  // 沒在玩的時候，空白鍵照常拿來按按鈕、勾選項目
  if (!run && !calibration.active && t && INTERACTIVE.test(t.tagName)) return;
  if (t && /^(SELECT|TEXTAREA)$/.test(t.tagName)) return;
  e.preventDefault();
  if (e.repeat) return;
  hit(lane, e.timeStamp);
});

for (const [lane, pad] of Object.entries(ui.pads)) {
  pad.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    hit(lane, e.timeStamp);
  });
  pad.addEventListener("click", (e) => {
    if (!e.detail) hit(lane, e.timeStamp);
  });
}

// MIDI：電子鼓照 General MIDI 鼓組對應，一般鍵盤則依音域分三區
function midiLane(note) {
  if (note === 35 || note === 36) return "kick";
  if (note >= 37 && note <= 40) return "cross";
  if (note === 42 || note === 44 || note === 46) return "hihat";
  if (note < 48) return "kick";
  if (note < 60) return "cross";
  return "hihat";
}

dimMidi($("[data-r-midi]"));
$("[data-r-midi]").addEventListener("click", async () => {
  unlock();
  const status = $("[data-r-midi-status]");
  const report = (message) => {
    status.textContent = message;
    const bounds = $("[data-r-midi]").getBoundingClientRect();
    if (bounds.top < innerHeight && bounds.bottom > 0) {
      status.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  };
  status.classList.remove("success");
  if (!navigator.requestMIDIAccess) {
    report(NO_MIDI);
    return;
  }
  try {
    const access = await navigator.requestMIDIAccess();
    const bind = () => {
      const names = [];
      for (const input of access.inputs.values()) {
        names.push(input.name);
        input.onmidimessage = (m) => {
          const [st, note, vel] = m.data;
          if ((st & 0xf0) === 0x90 && vel > 0) hit(midiLane(note), m.timeStamp, Math.max(0.4, vel / 127));
        };
      }
      status.classList.toggle("success", !!names.length);
      report(names.length ? `已連接：${names.join("、")}（低音區大鼓、中音區 cross-stick、高音區 hi-hat）。` : "找不到 MIDI 裝置，插上後會自動連接。");
    };
    bind();
    access.onstatechange = bind;
  } catch {
    report("請在瀏覽器的網站設定中允許 MIDI，再試一次。");
  }
});

/* ---------- 自訂按鍵 ---------- */

const KEY_NAMES = {
  Space: "空白鍵", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", Backslash: "\\",
  BracketLeft: "[", BracketRight: "]", Minus: "-", Equal: "=", Backquote: "`",
  ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓",
  ShiftLeft: "左 Shift", ShiftRight: "右 Shift", Enter: "Enter", Backspace: "Backspace",
};

/** e.code → 給人看的名稱（用實體按鍵位置，不受注音輸入法影響） */
function keyLabel(code) {
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  let m;
  if ((m = /^Key([A-Z])$/.exec(code))) return m[1];
  if ((m = /^Digit(\d)$/.exec(code))) return m[1];
  if ((m = /^Numpad(.+)$/.exec(code))) return `數字鍵盤 ${m[1]}`;
  return code;
}

/** 譜左側欄位放得下的短名稱 */
function shortLabel(code) {
  if (code === "Space") return "SP";
  const label = keyLabel(code);
  return label.length <= 2 ? label : label.replace(/^數字鍵盤 /, "N").slice(0, 3);
}

let rebinding = null;

function refreshKeyLabels() {
  for (const k of document.querySelectorAll("[data-key-label]")) k.textContent = keyLabel(keymap[k.dataset.keyLabel]);
  for (const b of document.querySelectorAll("[data-rebind]")) {
    b.textContent = rebinding === b.dataset.rebind ? "請按新鍵" : "更改";
    b.setAttribute("aria-label", b.textContent + " " + LANE_NAME[b.dataset.rebind]);
    b.classList.toggle("primary", rebinding === b.dataset.rebind);
  }
}

function rebind(e) {
  e.preventDefault();
  if (e.repeat) return;
  const lane = rebinding;
  rebinding = null;
  if (e.code !== "Escape" && e.code !== "Tab") {
    const other = LANES.find((l) => l !== lane && keymap[l] === e.code);
    if (other) keymap[other] = keymap[lane]; // 撞鍵就互換
    keymap[lane] = e.code;
    save();
    idle();
  }
  refreshKeyLabels();
}

for (const b of document.querySelectorAll("[data-rebind]")) {
  b.addEventListener("click", () => {
    if (run) return;
    rebinding = rebinding === b.dataset.rebind ? null : b.dataset.rebind;
    refreshKeyLabels();
  });
}
$("[data-rebind-reset]").addEventListener("click", () => {
  Object.assign(keymap, DEFAULT_KEYS);
  rebinding = null;
  save();
  idle();
  refreshKeyLabels();
});

/* ---------- 伴奏：尼龍弦吉他 + 貝斯 ---------- */

const GUITAR = {
  center: 60,
  variants: [
    { label: "A", L: ["3", "5", "7", "9"], R: [] },
    { label: "B", L: ["7", "9", "3", "5"], R: [] },
  ],
};

/** 目前選的伴奏和弦進行，已經排好吉他 voicing；沒選就是 null */
function currentChords() {
  const b = pattern.backings.find((x) => x.id === ui.backing.value);
  if (!b) return null;
  const chords = b.bars.map((c) => ({ rootPc: pcOf(c.root), quality: c.quality }));
  // 多排一輪再取第二輪，循環回到開頭時聲部也接得順
  const led = voiceLead([...chords, ...chords], GUITAR).slice(chords.length);
  return led.map((c) => ({ ...c, midis: c.notes.map((n) => n.midi) }));
}

function scheduleBand(sched, bars, timeOf, spb) {
  const chords = currentChords();
  if (!chords) return;
  const per = pattern.grid;
  const beatOf = (bar, cell) => bar * 4 + (cell * 4) / per;
  for (let bar = 0; bar < bars; bar++) {
    const chord = chords[bar % chords.length];
    const next = chords[(bar + 1) % chords.length];
    const half = bar % 2;

    for (const pos of pattern.band.comp) {
      if (Math.floor(pos / per) !== half) continue;
      const cell = pos % per;
      // 小節最後半拍先彈下一個和弦（bossa nova 常見的提前進入）
      const c = cell === per - 1 ? next : chord;
      const time = timeOf(beatOf(bar, cell));
      sched.push({ time, play: () => strum(c.midis, { when: time, dur: spb * 0.45, vel: cell % 2 ? 0.75 : 0.9 }) });
    }

    const root = 36 + mod12(chord.rootPc - 36); // C2–B2
    const fifthUp = chord.quality === "m7b5" ? 6 : 7;
    const fifth = root + fifthUp <= 50 ? root + fifthUp : root + fifthUp - 12;
    const list = pattern.band.bass.filter(([pos]) => Math.floor(pos / per) === half);
    list.forEach(([pos, deg], i) => {
      const cell = pos % per;
      const end = list[i + 1] ? list[i + 1][0] % per : per;
      const time = timeOf(beatOf(bar, cell));
      const midi = deg === "R" ? root : fifth;
      sched.push({ time, play: () => bassNote(midi, { when: time, dur: (end - cell) * (spb / 2) * 0.9 }) });
    });
  }
}

/* ---------- 節奏編輯器 ---------- */

function stepLabel(lane, pos) {
  const bar = Math.floor(pos / pattern.grid) + 1;
  const cell = pos % pattern.grid;
  const beat = Math.floor(cell / 2) + 1;
  return `${LANE_NAME[lane]}，第 ${bar} 小節第 ${beat} 拍${cell % 2 ? "後半" : ""}`;
}

function buildGrid() {
  ui.grid.replaceChildren();
  for (let bar = 0; bar < pattern.bars; bar++) {
    const group = document.createElement("div");
    group.className = "step-bar";
    const heading = document.createElement("h3");
    heading.textContent = `第 ${bar + 1} 小節`;
    group.append(heading);
    for (const lane of LANES) {
      const name = document.createElement("span");
      name.textContent = LANE_NAME[lane];
      group.append(name);
      for (let i = 0; i < pattern.grid; i++) {
        const pos = bar * pattern.grid + i;
        const b = document.createElement("button");
        b.className = "step";
        b.type = "button";
        b.dataset.lane = lane;
        b.dataset.pos = pos;
        b.textContent = COUNT_WORDS[i];
        b.setAttribute("aria-label", stepLabel(lane, pos));
        group.append(b);
      }
    }
    ui.grid.append(group);
  }
  refreshGrid();
}

function refreshGrid() {
  const lanes = activeLanes();
  for (const b of ui.grid.querySelectorAll(".step")) {
    b.setAttribute("aria-pressed", lanes[b.dataset.lane].includes(+b.dataset.pos));
  }
}

/** 節奏改了：更新說明、格子、譜，並存檔 */
function patternChanged() {
  // 改過節奏後，舊的重試按鈕不應把新編的節奏覆蓋掉。
  if (!ui.result.hidden) {
    ui.result.hidden = true;
    ui.banner.textContent = "預備四拍，音符碰到金線時敲擊。";
  }
  updatePatternText();
  refreshGrid();
  save();
  idle();
}

/** 開始編輯預設節奏時，先複製一份成自訂節奏 */
function toCustom() {
  if (presetId === "custom") return;
  custom = cloneLanes(activeLanes());
  presetId = "custom";
  ui.preset.value = "custom";
}

/** 網址上的分享碼和目前的節奏不一樣了，就拿掉 */
function clearShareHash() {
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  ui.shareStatus.textContent = "";
}

ui.grid.addEventListener("click", (e) => {
  const b = e.target.closest(".step");
  if (!b || run) return;
  toCustom();
  const lane = b.dataset.lane;
  const pos = +b.dataset.pos;
  const list = custom[lane];
  const i = list.indexOf(pos);
  if (i >= 0) list.splice(i, 1);
  else {
    list.push(pos);
    list.sort((a, c) => a - c);
    drum(lane, { vel: velocity(lane, pos % pattern.grid) });
  }
  clearShareHash();
  patternChanged();
});

// 分頁已經開著時貼上分享連結，只有 # 後面變了，頁面不會重新載入
window.addEventListener("hashchange", () => {
  const lanes = decodePattern(location.hash);
  if (!lanes || run) return;
  custom = lanes;
  presetId = "custom";
  ui.preset.value = "custom";
  openEditor(true);
  patternChanged();
});

function openEditor(open) {
  ui.editor.hidden = !open;
  ui.edit.setAttribute("aria-expanded", open);
  ui.edit.textContent = open ? "收起編輯器" : "編輯節奏";
}

ui.preset.addEventListener("change", () => {
  presetId = ui.preset.value;
  clearShareHash();
  patternChanged();
});

ui.edit.addEventListener("click", () => openEditor(ui.editor.hidden));

ui.clear.addEventListener("click", () => {
  toCustom();
  custom = emptyLanes();
  clearShareHash();
  patternChanged();
});

ui.share.addEventListener("click", async () => {
  const url = `${location.origin}${location.pathname}#p=${encodePattern(activeLanes())}`;
  history.replaceState(null, "", url);
  try {
    await navigator.clipboard.writeText(url);
    ui.shareStatus.classList.add("success");
    ui.shareStatus.textContent = "已複製這兩小節的分享連結。";
  } catch {
    ui.shareStatus.classList.remove("success");
    ui.shareStatus.textContent = `無法自動複製。請複製網址列或這個連結　${url}`;
  }
  ui.shareStatus.scrollIntoView({ block: "nearest", behavior: "instant" });
});

/* ---------- 控制項 ---------- */

ui.start.addEventListener("click", () => (run ? stop() : start()));
ui.demo.addEventListener("click", () => start({ demo: true }));
ui.slow.addEventListener("click", () => {
  if (!run) return;
  const demo = run.demo;
  ui.tempo.value = Math.max(+ui.tempo.min, +ui.tempo.value - 10);
  save();
  start({ demo });
});
ui.slower.addEventListener("click", () => { ui.tempo.stepDown(); save(); });
ui.faster.addEventListener("click", () => { ui.tempo.stepUp(); save(); });
ui.tempo.addEventListener("input", save);
ui.latency.addEventListener("input", () => {
  calibration.clearReport();
  save();
});
ui.length.addEventListener("change", () => { save(); idle(); });
ui.click.addEventListener("change", save);
ui.backing.addEventListener("change", () => { save(); idle(); });
ui.lanes.forEach((c) => c.addEventListener("change", () => { save(); idle(); }));

new ResizeObserver(() => {
  if (!run) idle();
}).observe(ui.view);

syncOutputs();
refreshKeyLabels();
updatePatternText();
buildGrid();
if (shared) openEditor(true);
idle();
