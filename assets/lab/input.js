// 三種輸入走同一個出口：onNoteOn(midi, velocity, source)、onNoteOff(midi, source)。
// source 是 "qwerty"（電腦鍵盤）、"midi"（MIDI 鍵盤）或 "screen"（點螢幕）。

import { midiName } from "./theory.js";
import { unlock } from "./audio.js";

// 觸控裝置也能接實體鍵盤，第一次按鍵後顯示按鍵提示。
export function bindKeyHints() {
  if (!matchMedia("(hover: none), (pointer: coarse)").matches || matchMedia("(any-pointer: fine)").matches) return;
  const stage = document.querySelector(".lab-stage");
  stage.classList.add("touch-only");
  window.addEventListener("keydown", () => stage.classList.remove("touch-only"), { once: true });
}

// 用 e.code（實體按鍵位置），不受注音、英文輸入法影響
const QWERTY = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7,
  KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14,
  KeyP: 15, Semicolon: 16, Quote: 17,
};

export class NoteInput {
  constructor({ onNoteOn, onNoteOff, onSustain, onStatus, base = 60, minBase = 36, maxBase = 72 }) {
    this.onNoteOn = onNoteOn;
    this.onNoteOff = onNoteOff;
    this.onSustain = onSustain;
    this.onStatus = onStatus;
    this.base = base;
    this.minBase = minBase;
    this.maxBase = maxBase;
    this.pressed = new Map(); // e.code → midi，換八度時才放得掉原本的音
    this.midi = null;

    window.addEventListener("keydown", (e) => this.keydown(e));
    window.addEventListener("keyup", (e) => this.keyup(e));
    window.addEventListener("blur", () => this.releaseAll());
    this.status();
  }

  typing(e) {
    const t = e.target;
    return e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
      (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== "range"));
  }

  keydown(e) {
    if (this.typing(e)) return;
    if (e.code === "KeyZ" || e.code === "KeyX") {
      e.preventDefault();
      if (e.repeat) return;
      const step = e.code === "KeyZ" ? -12 : 12;
      this.base = Math.min(this.maxBase, Math.max(this.minBase, this.base + step));
      this.status();
      return;
    }
    if (!(e.code in QWERTY)) return;
    e.preventDefault(); // 避免 ' 觸發 Firefox 的快速搜尋
    if (e.repeat || this.pressed.has(e.code)) return;
    unlock();
    const m = this.base + QWERTY[e.code];
    this.pressed.set(e.code, m);
    this.onNoteOn?.(m, 0.75, "qwerty");
  }

  keyup(e) {
    const m = this.pressed.get(e.code);
    if (m == null) return;
    this.pressed.delete(e.code);
    this.onNoteOff?.(m, "qwerty");
  }

  releaseAll() {
    for (const m of this.pressed.values()) this.onNoteOff?.(m, "qwerty");
    this.pressed.clear();
  }

  async connectMidi() {
    unlock(); // 這個按鈕的點擊同時解鎖聲音，MIDI 訊息本身不算使用者手勢
    if (!navigator.requestMIDIAccess) {
      this.midiState = "unsupported";
      return this.status();
    }
    try {
      this.midi = await navigator.requestMIDIAccess();
    } catch {
      this.midiState = "denied";
      return this.status();
    }
    const bind = () => {
      const names = [];
      for (const input of this.midi.inputs.values()) {
        input.onmidimessage = (msg) => this.midiMessage(msg.data);
        names.push(input.name);
      }
      this.midiState = names.length ? "ok" : "none";
      this.midiNames = names;
      this.status();
    };
    this.midi.onstatechange = bind;
    bind();
  }

  midiMessage([status, d1, d2]) {
    const cmd = status & 0xf0;
    if (cmd === 0x90 && d2 > 0) this.onNoteOn?.(d1, d2 / 127, "midi");
    else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) this.onNoteOff?.(d1, "midi");
    else if (cmd === 0xb0 && d1 === 64) this.onSustain?.(d2 >= 64);
  }

  status() {
    const midiText = {
      undefined: "",
      ok: `已連接：${(this.midiNames || []).join("、")}。`,
      none: "沒有偵測到 MIDI 鍵盤，插上後會自動連接。",
      unsupported: NO_MIDI,
      denied: "沒有取得 MIDI 權限，請在網址列的網站設定裡允許。",
    }[this.midiState];
    this.onStatus?.({ octave: midiName(this.base), midi: midiText, midiState: this.midiState });
  }
}

/** iPhone 和 iPad 換瀏覽器也沒有 Web MIDI，不能建議改用 Chrome。 */
const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const NO_MIDI = apple
  ? "iPhone 和 iPad 不能連接 MIDI。可以直接點畫面練習，或改用電腦。"
  : "這個瀏覽器不支援 MIDI，請改用 Chrome 或 Edge。";
/** 不支援時按鈕仍可按、會說明原因，但不搶眼 */
export const dimMidi = (button) => button?.classList.toggle("quiet", !navigator.requestMIDIAccess);

/** 頁面上共用的輸入說明列：顯示目前八度、MIDI 狀態，並綁定「連接 MIDI」按鈕 */
export function bindInputPanel(panel, input) {
  bindKeyHints();
  const octave = panel.querySelector("[data-octave]");
  const midi = panel.querySelector("[data-midi-status]");
  const btn = panel.querySelector("[data-midi-connect]");
  input.onStatus = ({ octave: o, midi: text, midiState }) => {
    if (octave) octave.textContent = o;
    if (midi) {
      const changed = midi.textContent !== text;
      midi.classList.toggle("success", midiState === "ok");
      midi.textContent = text;
      if (changed && text && document.activeElement === btn) {
        midi.scrollIntoView({ block: "nearest", behavior: "instant" });
      }
    }
    if (btn) btn.hidden = midiState === "ok";
  };
  dimMidi(btn);
  btn?.addEventListener("click", () => input.connectMidi());
  input.status();
}

/** 分頁共用一個 Tab 停駐點，方向鍵切換並顯示對應面板。 */
export function bindModes(onChange) {
  const tabs = [...document.querySelectorAll("[data-mode]")];
  function select(tab) {
    for (const button of tabs) {
      const active = button === tab;
      button.tabIndex = active ? 0 : -1;
      button.setAttribute("aria-selected", active);
      document.getElementById(button.getAttribute("aria-controls")).hidden = !active;
    }
    onChange(tab.dataset.mode);
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => {
      if (tab.tabIndex !== 0) select(tab);
    });
    tab.addEventListener("keydown", (event) => {
      const index = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (index === undefined) return;
      event.preventDefault();
      const next = tabs[(index + tabs.length) % tabs.length];
      next.focus();
      if (next !== tab) select(next);
    });
  });
  select(tabs[0]);
}
