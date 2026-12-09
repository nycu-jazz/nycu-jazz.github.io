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
    board.setAttribute("role", "group");
    board.setAttribute("aria-label", "鋼琴鍵盤");

    let wi = 0;
    for (let m = this.low; m <= this.high; m++) {
      const black = BLACK.has(mod12(m));
      const key = document.createElement("button");
      key.type = "button";
      key.className = black ? "kb-key kb-black" : "kb-key kb-white";
      key.dataset.midi = m;
      key.setAttribute("aria-label", midiName(m));
      key.tabIndex = -1;
      if (black) {
        key.style.left = `calc(${wi * w}% - ${w * 0.3}%)`;
        key.style.width = `${w * 0.6}%`;
      } else {
        key.style.left = `${wi * w}%`;
        key.style.width = `${w}%`;
        wi++;
      }
      key.innerHTML = `<span class="kb-label"></span><span class="kb-dot"></span>`;
      if (mod12(m) === 0) key.insertAdjacentHTML("beforeend", `<span class="kb-c">${midiName(m)}</span>`);
      this.keys.set(m, key);
      board.appendChild(key);
    }

    board.addEventListener("pointerdown", (e) => {
      const key = e.target.closest(".kb-key");
      if (!key) return;
      const m = Number(key.dataset.midi);
      this.pointers.set(e.pointerId, m);
      this.onDown?.(m, 0.75, "screen");
    });
    const release = (e) => {
      const m = this.pointers.get(e.pointerId);
      if (m == null) return;
      this.pointers.delete(e.pointerId);
      this.onUp?.(m, "screen");
    };
    for (const type of ["pointerup", "pointercancel", "pointerleave"]) board.addEventListener(type, release);
    board.addEventListener("contextmenu", (e) => e.preventDefault());

    this.el.replaceChildren(board);
    this.board = board;
  }

  /** 標記音階與和弦：scale、chord 是 pitch class 陣列，labels 是 pc → 文字 */
  mark({ scale = [], chord = [], root = null, labels = {} } = {}) {
    for (const [m, key] of this.keys) {
      const pc = mod12(m);
      key.classList.toggle("is-scale", scale.includes(pc));
      key.classList.toggle("is-chord", chord.includes(pc));
      key.classList.toggle("is-root", pc === root);
      key.querySelector(".kb-label").textContent = labels[pc] ?? "";
    }
  }

  /** 標記確切的音（voicing 用）：notes = [{ midi, hand, label }] */
  markNotes(notes = []) {
    const byMidi = new Map(notes.map((n) => [n.midi, n]));
    for (const [m, key] of this.keys) {
      const n = byMidi.get(m);
      key.classList.toggle("is-voice", !!n);
      key.classList.toggle("hand-L", n?.hand === "L");
      key.classList.toggle("hand-R", n?.hand === "R");
      key.querySelector(".kb-label").textContent = n?.label ?? "";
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
    for (const [m, key] of this.keys) key.classList.toggle("is-sel", set.has(m));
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

  /** 把某個音捲到可視範圍（手機上鍵盤會橫向捲動） */
  reveal(midi) {
    const key = this.keys.get(midi);
    const scroller = this.el;
    if (!key || scroller.scrollWidth <= scroller.clientWidth) return;
    const x = key.offsetLeft - scroller.clientWidth / 2 + key.offsetWidth / 2;
    scroller.scrollTo({ left: x, behavior: "smooth" });
  }
}
