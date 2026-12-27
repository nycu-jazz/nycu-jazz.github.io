// 樂理運算：音名、和弦、音階、voicing 擺位。不碰 DOM，也不發聲。

export const NOTE_NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
export const ROOT_CHOICES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export const mod12 = (n) => ((n % 12) + 12) % 12;

/** "Bb"、"F#" → 0–11 */
export function pcOf(name) {
  const m = /^([A-G])([#b♯♭]*)$/.exec(name);
  if (!m) throw new Error(`看不懂的音名：${name}`);
  let v = LETTERS[m[1]];
  for (const c of m[2]) v += c === "#" || c === "♯" ? 1 : -1;
  return mod12(v);
}

export const pcName = (pc) => NOTE_NAMES[mod12(pc)];

/** 依級數拼音名：Em7 的 9 音是 F♯ 而不是 G♭。label 例如 "♭7"、"♯9"、"R" */
const LETTER_ORDER = ["C", "D", "E", "F", "G", "A", "B"];
export function spell(rootPc, label, midi) {
  const rootLetter = NOTE_NAMES[mod12(rootPc)][0];
  const num = label === "R" ? 1 : Number(label.replace(/[^0-9]/g, ""));
  const letter = LETTER_ORDER[(LETTER_ORDER.indexOf(rootLetter) + num - 1) % 7];
  let diff = mod12(midi - LETTERS[letter]);
  if (diff > 6) diff -= 12;
  // 例如 D♭m7 的三度要拼成 F♭，G♭m7♭5 的五度則是 D♭♭。
  return letter + (diff < 0 ? "♭" : "♯").repeat(Math.abs(diff));
}
export const midiName = (midi) => `${pcName(midi)}${Math.floor(midi / 12) - 1}`;

/**
 * 每種和弦：顯示用的符號、和弦音，以及 voicing 會用到的級數。
 * 級數用「通用名稱」（3、5、7、9、13），實際的半音和標籤依和弦而定，
 * 所以同一份 voicing 定義（例如 3–5–7–9）套在 m7 或 7alt 上都成立。
 */
export const QUALITIES = {
  maj7: {
    symbol: "maj7",
    degrees: { 1: [0, "R"], 3: [4, "3"], 5: [7, "5"], 7: [11, "7"], 9: [14, "9"], 11: [18, "♯11"], 13: [21, "13"] },
  },
  m7: {
    symbol: "m7",
    degrees: { 1: [0, "R"], 3: [3, "♭3"], 5: [7, "5"], 7: [10, "♭7"], 9: [14, "9"], 11: [17, "11"], 13: [21, "13"] },
  },
  7: {
    symbol: "7",
    degrees: { 1: [0, "R"], 3: [4, "3"], 5: [7, "5"], 7: [10, "♭7"], 9: [14, "9"], 11: [18, "♯11"], 13: [21, "13"] },
  },
  "7alt": {
    symbol: "7alt",
    // altered 和弦裡 5 音換成 ♭13、9 音換成 ♯9，voicing 疊起來才是 altered 的聲響
    degrees: { 1: [0, "R"], 3: [4, "3"], 5: [8, "♭13"], 7: [10, "♭7"], 9: [15, "♯9"], 11: [13, "♭9"], 13: [20, "♭13"] },
  },
  m7b5: {
    symbol: "m7♭5",
    degrees: { 1: [0, "R"], 3: [3, "♭3"], 5: [6, "♭5"], 7: [10, "♭7"], 9: [14, "9"], 11: [17, "11"], 13: [20, "♭13"] },
  },
  m6: {
    symbol: "m6",
    // 小調主和弦以 6 音代替 7 音
    degrees: { 1: [0, "R"], 3: [3, "♭3"], 5: [7, "5"], 7: [9, "6"], 9: [14, "9"], 11: [17, "11"], 13: [11, "7"] },
  },
};

export const QUALITY_ORDER = ["maj7", "m7", "7", "7alt", "m7b5", "m6"];

export function chordSymbol(rootPc, quality) {
  return pcName(rootPc) + QUALITIES[quality].symbol;
}

/** 和弦內音（1、3、5、7）的 pitch class */
export function chordPcs(rootPc, quality) {
  const d = QUALITIES[quality].degrees;
  return [1, 3, 5, 7].map((k) => mod12(rootPc + d[k][0]));
}

export function scalePcs(rootPc, steps) {
  return steps.map((s) => mod12(rootPc + s));
}

/**
 * 先比較和弦音。若都在，改說明課堂建議音階的特色音。
 * 用相對級數拼出實際音名，不能直接把黑鍵都叫降記號。
 */
export function scaleMismatch(root, rule, scales, choice) {
  if (choice === rule.answer || rule.also?.includes(choice)) return "";
  const selected = scales[choice];
  const preferred = scales[rule.answer];
  const name = `${pcName(root)} ${selected.name.split("（")[0]}`;
  const chord = chordSymbol(root, rule.quality);
  const tone = (step, degree) => `${degree}（${spell(root, degree, root + step)}）`;
  const degrees = QUALITIES[rule.quality].degrees;

  // 以三、七度為先。若建議的音階本身也省略五度，不用五度判斷。
  for (const n of [3, 7, 5]) {
    const [step, degree] = degrees[n];
    if (selected.steps.includes(step) || !preferred.steps.includes(step)) continue;
    const wanted = tone(step, degree);
    const other = { 3: [4, "♮3"], 4: [3, "♭3"], 6: [7, "♮5"], 9: [8, "♭6"], 10: [11, "♮7"], 11: [10, "♭7"] }[step];
    if (other && selected.steps.includes(other[0])) {
      const direction = other[0] > step ? "高" : "低";
      return `${name} 的 ${tone(...other)}比 ${chord} 的 ${wanted}${direction}半音。`;
    }
    return `${name} 沒有 ${chord} 的 ${wanted}。`;
  }

  // 這些音階也能彈出和弦，說明在這個和聲情境下聲響的差異。
  const colors = {
    altered: [8, "♭13", "加強屬和弦解決前的張力"],
    dorian: [9, "♮6", "讓小七和弦聽起來更明亮"],
    "locrian-nat2": [2, "♮2", "讓旋律從根音上行全音，避開降二度的摩擦"],
    "melodic-minor": [11, "♮7", "讓旋律上行半音回到根音"],
    mixolydian: [5, "♮4", "保留藍調裡四度往三度下行的聲響"],
  };
  const color = rule.answer === "dorian" && selected.steps.includes(9)
    ? [2, "♮2", "讓旋律從根音經過大二度走到小三度"]
    : colors[rule.answer];
  const [step, degree, effect] = color && preferred.steps.includes(color[0]) && !selected.steps.includes(color[0])
    ? color : [preferred.steps.find((s) => !selected.steps.includes(s))];
  if (step === undefined) return `${name} 也有和弦音，這裡先練 ${preferred.name}。`;
  const note = tone(step, degree ?? intervalLabel(root, root + step, rule.quality));
  return `${name} 也有和弦音，但少了 ${preferred.name.split("（")[0]} 的 ${note}。${effect ? "這個音能" + effect + "。" : ""}`;
}

/** 某個 pitch class 在和弦上的級數標籤（找不到就回傳空字串） */
export function degreeLabel(rootPc, quality, pc) {
  const d = QUALITIES[quality].degrees;
  for (const k of [1, 3, 5, 7, 9, 11, 13]) if (mod12(rootPc + d[k][0]) === mod12(pc)) return d[k][1];
  return "";
}

/** 相對根音的級數標籤，給音階用（♭2、♯4…） */
const INTERVAL_LABELS = ["R", "♭9", "9", "♭3", "3", "11", "♯11", "5", "♭13", "13", "♭7", "7"];
export function intervalLabel(rootPc, pc, quality) {
  const i = mod12(pc - rootPc);
  const dominant = quality === "7" || quality === "7alt";
  if (dominant && i === 3) return "♯9";   // 屬七和弦上的小三度是 ♯9
  if (quality === "m6" && i === 9) return "6";
  if (quality === "m7b5" && i === 6) return "♭5";
  return INTERVAL_LABELS[i];
}

/**
 * 把 voicing 定義擺到鍵盤上。
 * variant = { L: ["3","7"], R: [...] }，每個音從前一個音往上找最近的同名音，
 * 最後整組移八度，讓左手的平均音高最接近 center（右手另外貼近 centerR）。
 * 回傳 [{ midi, hand, degree, label }]，由低到高。
 */
export function placeVoicing(rootPc, quality, variant, center = 57, centerR = null) {
  const d = QUALITIES[quality].degrees;
  const stack = (degrees, start) => {
    const out = [];
    let prev = start - 1;
    for (const deg of degrees) {
      const [st, label] = d[deg];
      const pc = mod12(rootPc + st);
      let m = prev + 1;
      while (mod12(m) !== pc) m++;
      out.push({ midi: m, degree: deg, label });
      prev = m;
    }
    return out;
  };
  const shiftToCenter = (notes, target) => {
    if (!notes.length) return notes;
    const mean = notes.reduce((s, n) => s + n.midi, 0) / notes.length;
    const k = Math.round((target - mean) / 12);
    return notes.map((n) => ({ ...n, midi: n.midi + 12 * k }));
  };

  let left = shiftToCenter(stack(variant.L, 0), center).map((n) => ({ ...n, hand: "L" }));
  let right = [];
  if (variant.R && variant.R.length) {
    if (centerR == null) {
      // 右手直接接在左手上面
      const top = left.length ? left[left.length - 1].midi : center;
      right = stack(variant.R, top + 1);
    } else {
      right = shiftToCenter(stack(variant.R, 0), centerR);
      const top = left.length ? left[left.length - 1].midi : -1;
      while (right[0].midi <= top) right = right.map((n) => ({ ...n, midi: n.midi + 12 }));
    }
    right = right.map((n) => ({ ...n, hand: "R" }));
  }
  return [...left, ...right];
}

/** 兩個 voicing 之間的移動量（音數相同時逐聲部比較） */
export function movement(a, b) {
  if (!a || a.length !== b.length) return Infinity;
  const x = a.map((n) => n.midi).sort((p, q) => p - q);
  const y = b.map((n) => n.midi).sort((p, q) => p - q);
  return x.reduce((s, m, i) => s + Math.abs(m - y[i]), 0);
}

/**
 * 一串和弦依序挑出移動最少的 voicing：每個和弦試所有變體和上下八度，
 * 平均音高離 center 太遠的不要。
 */
export function voiceLead(chords, voicing) {
  const result = [];
  let prev = null;
  for (const { rootPc, quality } of chords) {
    const options = [];
    for (const v of voicing.variants) {
      const base = placeVoicing(rootPc, quality, v, voicing.center, voicing.centerR ?? null);
      for (const k of [-1, 0, 1]) {
        const notes = base.map((n) => ({ ...n, midi: n.midi + 12 * k }));
        const mean = notes.reduce((s, n) => s + n.midi, 0) / notes.length;
        if (Math.abs(mean - (voicing.centerR ? (voicing.center + voicing.centerR) / 2 : voicing.center)) > 7) continue;
        options.push({ notes, variant: v, k });
      }
    }
    options.sort((a, b) => movement(prev, a.notes) - movement(prev, b.notes));
    const chosen = prev ? options[0] : options.find((o) => o.variant === voicing.variants[0] && o.k === 0) || options[0];
    result.push({ rootPc, quality, notes: chosen.notes, variant: chosen.variant });
    prev = chosen.notes;
  }
  return result;
}

/** 檢查使用者彈的音是否符合某個 voicing 類型（任一變體都算），只比 pitch class 與音數 */
export function checkVoicing(rootPc, quality, voicing, midis) {
  const played = [...new Set(midis.map(mod12))];
  const d = QUALITIES[quality].degrees;
  let best = null;
  for (const v of voicing.variants) {
    const want = [...v.L, ...v.R].map((deg) => ({ pc: mod12(rootPc + d[deg][0]), label: d[deg][1] }));
    const wantPcs = want.map((w) => w.pc);
    const missing = want.filter((w) => !played.includes(w.pc)).map((w) => w.label);
    const extra = played.filter((pc) => !wantPcs.includes(pc));
    const ok = !missing.length && !extra.length && midis.length === want.length;
    const score = missing.length + extra.length;
    if (!best || ok || score < best.score) best = { ok, missing, extra, variant: v, score };
    if (ok) {
      // 2 hand 的版本另外要求最低音是根音
      if (v.L[0] === "1" && mod12(Math.min(...midis)) !== mod12(rootPc)) {
        best = { ...best, ok: false, bassWrong: true };
        continue;
      }
      return best;
    }
  }
  return best;
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
