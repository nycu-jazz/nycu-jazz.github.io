// 校正與遊戲共用「聽到聲音」的時鐘，偏移量一律用毫秒。
import { unlock, drum, now, heardTime } from "./audio.js";

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return (sorted[mid] + sorted[sorted.length - 1 - mid]) / 2;
}

// 中位數不受單次誤觸拉動。至少八成落在中心前後 40 ms 內，且典型誤差夠小才採用。
function steadyOffset(values) {
  if (values.length < 6) return null;
  const center = median(values);
  const inliers = values.filter((x) => Math.abs(x - center) <= 40);
  if (inliers.length < values.length * 0.8 || median(values.map((x) => Math.abs(x - center))) > 20) return null;
  return median(inliers);
}

const sliderValue = (ms) => Math.min(300, Math.max(0, Math.round(ms / 5) * 5));

export function estimateLatency(taps) {
  const offset = steadyOffset(taps.slice(2)); // 前兩下先找拍子
  return offset == null ? null : sliderValue(offset);
}

export function suggestedLatency(offsets, applied) {
  const ms = offsets.map((dt) => dt * 1000);
  const residual = steadyOffset(ms);
  if (residual == null || residual <= 20 || ms.filter((x) => x > 0).length < ms.length * 0.8) return null;
  // 成績中的偏移已扣過當時的延遲，這裡要加回去。
  const suggestion = sliderValue(applied + residual);
  return suggestion > applied ? suggestion : null;
}

export function bindCalibration(root, apply) {
  const start = root.querySelector("[data-cal-start]");
  const pad = root.querySelector("[data-cal-pad]");
  const report = root.querySelector("[data-cal-report]");
  const accept = root.querySelector("[data-cal-apply]");
  const interval = 0.75;
  const beats = 16; // 先聽幾拍再加入也可以
  let test = null;
  let estimate = null;

  function stop() {
    if (!test) return;
    clearInterval(test.timer);
    test = null;
    if (document.activeElement === pad) start.focus({ preventScroll: true });
    pad.hidden = true;
    start.textContent = "再測一次";
  }

  function tick() {
    while (test.next < beats && test.first + test.next * interval < now() + 0.1) {
      drum("click", { when: test.first + test.next++ * interval });
    }
    if (heardTime() > test.first + (beats - 0.5) * interval) {
      stop();
      report.textContent = "還沒點滿 8 下。聽到節拍後，每拍點一下。";
    }
  }

  function tap(ts) {
    if (!test) return false;
    const elapsed = heardTime(ts) - test.first;
    const beat = Math.round(elapsed / interval);
    if (beat <= test.last || beat >= beats) return true;
    test.last = beat;
    test.taps.push((elapsed - beat * interval) * 1000);
    pad.textContent = `跟著點 ${test.taps.length} / 8`;
    if (test.taps.length === 8) {
      estimate = estimateLatency(test.taps);
      stop();
      if (estimate == null) {
        report.textContent = "這次拍點不夠穩，無法估算。請每拍點一下，再測一次。";
      } else {
        report.classList.add("success");
        report.textContent = `建議延遲 ${estimate} ms。套用後從下一輪生效。`;
        accept.hidden = false;
      }
    }
    return true;
  }

  function clearReport() {
    accept.hidden = true;
    report.textContent = "";
    report.classList.remove("success");
  }

  start.addEventListener("click", () => {
    if (test) return stop();
    const first = unlock().currentTime + 0.25;
    test = { first, next: 0, last: -1, taps: [], timer: setInterval(tick, 25) };
    start.textContent = "停止測試";
    clearReport();
    pad.textContent = "跟著點 0 / 8";
    pad.hidden = false;
    pad.focus({ preventScroll: true });
    root.scrollIntoView({ block: "nearest", behavior: "instant" });
  });
  pad.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    tap(e.timeStamp);
  });
  pad.addEventListener("click", (e) => {
    if (!e.detail) tap(e.timeStamp);
  });
  accept.addEventListener("click", () => {
    apply(estimate);
    accept.hidden = true;
    report.textContent = `已套用延遲 ${estimate} ms。`;
    start.focus({ preventScroll: true });
  });
  root.addEventListener("toggle", () => { if (!root.open) stop(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
  return { tap, stop, clearReport, get active() { return !!test; } };
}
