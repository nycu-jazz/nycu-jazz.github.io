// 螢幕上的鋼琴鍵盤：畫鍵、標記音階／和弦音、顯示按下的鍵。
// 輸入（滑鼠、觸控）會轉成 onDown / onUp，跟電腦鍵盤、MIDI 走同一條路。

import { mod12, midiName } from "./theory.js";

const BLACK = new Set([1, 3, 6, 8, 10]);

export class Keyboard {
  constructor(el, { low = 48, high = 84, onDown, onUp } = {}) {
    this.el = el;
    this.low = low;
    this.high = high;
    this.onDown = onDown;
    this.onUp = onUp;
    this.keys = new Map();
    this.pointers = new Map();
    this.render();
  }

  render() {
    const whites = [];
    for (let m = this.low; m <= this.high; m++) if (!BLACK.has(mod12(m))) whites.push(m);
    const w = 100 / whites.length;
    const board = document.createElement("div");
    board.className = "kb";
    board.style.setProperty("--whites", whites.length);
    board.style.setProperty("--rows", (this.high - this.low) / 12);
    board.setAttribute("role", "group");
    board.setAttribute("aria-label", "鋼琴鍵盤");

    const nav = this.el.previousElementSibling;
    const mini = nav.querySelector(".mini-keys");
    const dots = new Map();
    let wi = 0;
    for (let m = this.low; m <= this.high; m++) {
      const black = BLACK.has(mod12(m));
      const key = document.createElement("button");
      key.type = "button";
      key.className = black ? "kb-key kb-black" : "kb-key kb-white";
      key.dataset.midi = m;
      key.setAttribute("aria-label", midiName(m));
      key.tabIndex = m === 60 ? 0 : -1;
      const octave = Math.floor((m - this.low) / 12);
      key.style.setProperty("--index", wi);
      key.style.setProperty("--octave", octave);
      key.style.setProperty("--column", wi % 7);
      if (octave >= (this.high - this.low) / 12 - 1) key.classList.add("last-octave");
      const mark = document.createElement("i");
      mark.className = black ? "mini-black" : "mini-white";
      mark.style.left = wi * w + "%";
      mark.style.width = (black ? w * .6 : w) + "%";
      mini.append(mark);
      dots.set(m, mark);
      if (!black) wi++;
      key.innerHTML = `<span class="kb-label"></span><span class="kb-dot"></span>`;
      if (mod12(m) === 0) key.insertAdjacentHTML("beforeend", `<span class="kb-c">${midiName(m)}</span>`);
      this.keys.set(m, key);
      board.appendChild(key);
    }

    const choose = (key) => {
      board.querySelector('[tabindex="0"]').tabIndex = -1;
      key.tabIndex = 0;
    };
    board.addEventListener("keydown", (e) => {
      const midi = Number(e.target.dataset.midi);
      const next = { ArrowLeft: midi - 1, ArrowRight: midi + 1, Home: this.low, End: this.high }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      const key = this.keys.get(next);
      if (!key) return;
      choose(key);
      key.focus({ preventScroll: true });
      const bounds = key.getBoundingClientRect();
      const view = this.el.getBoundingClientRect();
      if (bounds.left < view.left || bounds.right > view.right) this.reveal(next);
    });
    // 鍵盤與讀屏軟體觸發的 click 沒有先前的 pointerdown。
    board.addEventListener("click", (e) => {
      const key = e.target.closest(".kb-key");
      if (!key || e.detail) return;
      const m = Number(key.dataset.midi);
      this.onDown?.(m, 0.75, "screen");
      this.onUp?.(m, "screen");
    });
    board.addEventListener("pointerdown", (e) => {
      const key = e.target.closest(".kb-key");
      if (!key) return;
      const m = Number(key.dataset.midi);
      choose(key);
      key.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, m);
      this.onDown?.(m, 0.75, "screen");
    });
    const release = (e) => {
      const m = this.pointers.get(e.pointerId);
      if (m == null) return;
      this.pointers.delete(e.pointerId);
      this.onUp?.(m, "screen");
    };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) board.addEventListener(type, release);
    board.addEventListener("contextmenu", (e) => e.preventDefault());

    this.el.replaceChildren(board);
    this.board = board;
    // 縮圖跟琴鍵共用音位，不複製可聚焦的按鈕。
    const updateMap = new MutationObserver((records) => {
      for (const key of new Set(records.map((r) => r.target))) {
        const dot = dots.get(+key.dataset.midi);
        if (!dot) continue;
        const classes = key.classList;
        const kind = key.dataset.grade || ["hand-R", "hand-L", "is-sel", "is-chord", "is-scale", "is-root"]
          .find((name) => classes.contains(name));
        if (kind) dot.dataset.mark = kind;
        else delete dot.dataset.mark;
      }
    });
    updateMap.observe(board, { subtree: true, attributeFilter: ["class", "data-grade"] });
    this.bindView(nav, whites);
  }

  bindView(nav, whites) {
    const board = this.board;
    const range = nav.querySelector("[data-kb-range]");
    const zoom = nav.querySelector("[data-kb-zoom]");
    const arrows = nav.querySelectorAll("[data-shift]");
    const mini = nav.querySelector(".mini-keys");
    const count = whites.length;
    const sync = () => {
      const all = board.classList.contains("folded");
      const width = board.offsetWidth;
      if (!width) return;
      const visible = all ? 1 : Math.min(1, this.el.clientWidth / width);
      const left = Math.max(0, Math.min(1 - visible, this.el.scrollLeft / width));
      mini.style.setProperty("--left", 100 * left + "%");
      mini.style.setProperty("--visible", 100 * visible + "%");
      range.max = Math.ceil(count * (1 - visible));
      range.value = Math.round(count * left);
      const start = whites[Math.round(count * left)] ?? this.low;
      const end = whites[Math.min(count - 1, Math.round(count * (left + visible)) - 1)];
      range.setAttribute("aria-valuetext", `${midiName(start)} 到 ${midiName(end)}`);
    };

    let focusNote = 60;
    let fit = false;
    const layout = () => {
      const wasFolded = board.classList.contains("folded");
      if (!wasFolded && this.el.scrollWidth > this.el.clientWidth) {
        const mid = (this.el.scrollLeft + this.el.clientWidth / 2) / board.offsetWidth;
        focusNote = whites[Math.floor(mid * count)];
      }
      board.classList.remove("folded");
      nav.hidden = this.el.scrollWidth <= this.el.clientWidth + 1;
      const folded = fit && !nav.hidden;
      board.classList.toggle("folded", folded);
      zoom.textContent = folded ? "放大" : "看全部";
      zoom.setAttribute("aria-expanded", folded);
      for (const button of arrows) button.hidden = folded;
      if (!folded && wasFolded) this.reveal(focusNote);
      sync();
    };
    this.fit = (value) => {
      fit = value;
      layout();
    };
    zoom.addEventListener("click", () => {
      this.fit(!fit);
      this.showRows();
    });
    for (const button of arrows) {
      button.addEventListener("click", () => { this.el.scrollLeft += +button.dataset.shift * 7 * board.offsetWidth / count; });
    }
    range.addEventListener("input", () => { this.el.scrollLeft = +range.value * board.offsetWidth / count; });
    const pan = (e) => {
      const bounds = range.getBoundingClientRect();
      const ratio = (e.clientX - bounds.left) / bounds.width;
      if (fit) this.fit(false);
      this.el.scrollLeft = ratio * board.offsetWidth - this.el.clientWidth / 2;
    };
    range.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      range.setPointerCapture(e.pointerId);
      pan(e);
    });
    range.addEventListener("pointermove", (e) => {
      if (range.hasPointerCapture(e.pointerId)) pan(e);
    });
    this.el.addEventListener("scroll", sync);
    // 視窗或字級改變時重新判斷是否放得下，忽略分行本身造成的高度變化。
    let lastWidth;
    let lastBoard;
    const observer = new ResizeObserver(() => {
      if (lastWidth === this.el.clientWidth && lastBoard === board.offsetWidth) return;
      layout();
      lastWidth = this.el.clientWidth;
      lastBoard = board.offsetWidth;
    });
    observer.observe(this.el);
    observer.observe(board);
    layout();
  }

  showRows() {
    if (this.board.classList.contains("folded")) this.el.scrollIntoView({ block: "nearest", behavior: "instant" });
  }

  /** 標記音階與和弦：scale、chord 是 pitch class 陣列，labels 是 pc → 文字 */
  mark({ scale = [], chord = [], root = null, labels = {} } = {}) {
    for (const [m, key] of this.keys) {
      const pc = mod12(m);
      key.classList.toggle("is-scale", scale.includes(pc));
      key.classList.toggle("is-chord", chord.includes(pc));
      key.classList.toggle("is-root", pc === root);
      key.querySelector(".kb-label").textContent = labels[pc] ?? "";
      const kind = chord.includes(pc) ? "和弦音" : scale.includes(pc) ? "音階音" : "";
      key.setAttribute("aria-label", [midiName(m), kind, labels[pc]].filter(Boolean).join(" "));
    }
  }

  /** 標記確切的音（voicing 用）：notes = [{ midi, hand, label }] */
  markNotes(notes = []) {
    const byMidi = new Map(notes.map((n) => [n.midi, n]));
    for (const [m, key] of this.keys) {
      const n = byMidi.get(m);
      delete key.dataset.grade;
      key.classList.toggle("is-voice", !!n);
      key.classList.toggle("hand-L", n?.hand === "L");
      key.classList.toggle("hand-R", n?.hand === "R");
      key.querySelector(".kb-label").textContent = n?.label ?? "";
      key.setAttribute("aria-label", n ? `${midiName(m)} ${n.hand === "L" ? "左手" : "右手"} ${n.label}` : midiName(m));
    }
  }

  clearMarks() {
    this.mark();
    this.markNotes();
  }

  setDown(midi, down) {
    this.keys.get(midi)?.classList.toggle("is-down", down);
  }

  setSelected(midis) {
    const set = new Set(midis);
    for (const [m, key] of this.keys) {
      key.classList.toggle("is-sel", set.has(m));
      if (midis) key.setAttribute("aria-pressed", set.has(m));
      else key.removeAttribute("aria-pressed");
    }
  }

  /** 批改時只標一個可補上的位置，避免讓人以為每個八度都要彈。 */
  markAnswer(correct, extra, missing) {
    this.markNotes([]);
    const marked = [];
    const grade = (midi, kind, label, symbol) => {
      const key = this.keys.get(midi);
      if (!key) return; // 外接 MIDI 鍵盤可能超出畫面音域
      marked.push(key);
      key.dataset.grade = kind;
      key.querySelector(".kb-label").textContent = symbol;
      key.setAttribute("aria-label", `${midiName(midi)} ${label}`);
    };
    for (const m of correct) grade(m, "correct", "正確", "✓");
    for (const m of extra) grade(m, "extra", "多選", "×");

    const bounds = this.el.getBoundingClientRect();
    const center = (bounds.left + bounds.right) / 2;
    for (const note of missing) {
      let nearest = note.midi;
      let distance = Infinity;
      for (const [m, key] of this.keys) {
        if (mod12(m) !== mod12(note.midi)) continue;
        const rect = key.getBoundingClientRect();
        const visible = rect.left >= bounds.left && rect.right <= bounds.right;
        const offset = visible ? Math.abs(m - note.midi) : Math.abs((rect.left + rect.right) / 2 - center);
        if (offset < distance) {
          nearest = m;
          distance = offset;
        }
      }
      grade(nearest, "missing", "少選 " + note.label, note.label);
    }
    // 剛好點到邊緣的琴鍵也要看得見批改記號，放得下才移動鍵盤。
    if (marked.length) {
      const rects = marked.map((key) => key.getBoundingClientRect());
      const left = Math.min(...rects.map((r) => r.left));
      const right = Math.max(...rects.map((r) => r.right));
      if (right - left <= bounds.width) {
        this.el.scrollLeft += Math.min(0, left - bounds.left) + Math.max(0, right - bounds.right);
      }
    }
  }

  /** 短暫閃一下顏色，用來回饋彈得好不好 */
  flash(midi, cls) {
    const key = this.keys.get(midi);
    if (!key) return;
    key.classList.remove("hit-good", "hit-tense", "hit-out");
    void key.offsetWidth;
    key.classList.add(cls);
    setTimeout(() => key.classList.remove(cls), 450);
  }

  /** 以兩端琴鍵的實際位置置中，黑鍵和白鍵的寬度不同。 */
  reveal(first, last = first) {
    if (this.board.classList.contains("folded")) return;
    const left = this.keys.get(first)?.getBoundingClientRect().left;
    const right = this.keys.get(last)?.getBoundingClientRect().right;
    if (left == null || right == null || this.el.scrollWidth <= this.el.clientWidth) return;
    const view = this.el.getBoundingClientRect();
    const from = left - view.left + this.el.scrollLeft;
    const to = right - view.left + this.el.scrollLeft;
    const target = (from + to - view.width) / 2;
    // 左緣對齊白鍵，不留半個琴鍵和切掉的音名。對齊後放不下整段音才維持置中。
    const white = this.keys.get(60).getBoundingClientRect().width;
    const fits = [Math.round, Math.floor, Math.ceil].map((round) => round(target / white) * white)
      .find((x) => x <= from + 1 && x + view.width >= to - 1);
    this.el.scrollLeft = fits ?? target;
  }
}
