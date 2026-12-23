"""Jazz Lab 各頁的內容。外框與資源版本由 build.py 處理。"""
from html import escape as e

LAB_INPUT = """<div class="lab-input" data-input>
      <span class="qwerty-help">電腦鍵盤：<kbd>A</kbd>–<kbd>'</kbd> 彈白鍵，<kbd>W</kbd> <kbd>E</kbd> <kbd>T</kbd> <kbd>Y</kbd> <kbd>U</kbd> <kbd>O</kbd> <kbd>P</kbd> 彈黑鍵，<kbd>Z</kbd> / <kbd>X</kbd> 換八度（<kbd>A</kbd> 目前是 <span data-octave>C4</span>）</span>
      <button class="btn" type="button" data-midi-connect>連接 MIDI 鍵盤</button>
      <span data-midi-status aria-live="polite"></span>
    </div>"""


def home(lab, ext):
    intro = (
        '這裡收藏了<a href="https://www.mitchlinmusic.com/">林明學</a>老師在'
        f'{ext("https://timetable.nycu.edu.tw/?r=main/crsoutline&Acy=115&Sem=1&CrsNo=514025&lang=zh-tw", "課堂上")}'
        "傳授的寶貴知識：<br>從基本的觀念與練習，一路到老師私藏的即興絕招。快來試試看，解鎖你的新技能！"
    )
    cards = "\n".join(
        f'      <li><a href="{e(c["slug"])}/"><b>{e(c["title"])}</b><span>{e(c["desc"])}</span><em>開始練習</em></a></li>'
        for c in lab["cards"]
    )
    body = f"""<section class="lab-hero">
  <div class="wrap">
    <h1>Jazz Lab</h1>
    <p>{intro}</p>
  </div>
</section>
<section class="lab-stage">
  <div class="wrap">
    <ul class="lab-list">
{cards}
    </ul>
  </div>
</section>"""
    return body


def wip(card, lab):
    ready = "".join(
        f'<a class="btn" href="../{e(c["slug"])}/">{e(c["title"])}</a>'
        for c in lab["cards"] if not c.get("wip")
    )
    body = f"""<section class="lab-hero">
  <div class="wrap">
    <h1>{e(card["title"])}</h1>
    <p>{e(card["desc"])}</p>
  </div>
</section>
<section class="lab-stage">
  <div class="wrap">
    <div class="lab-wip">
      <p class="lab-wip-badge">施工中</p>
      <p>這個練習還在製作中，完成後就會出現在這裡。先玩玩看已經做好的：</p>
      <div class="actions">{ready}</div>
      <p><a href="../">← 回 Jazz Lab</a></p>
    </div>
  </div>
</section>"""
    return body


def rhythm():
    body = """<section class="lab-hero">
  <div class="wrap">
    <h1>常用節奏 Pattern</h1>
    <p>當一次鼓手：照著捲過來的鼓譜，在音符碰到金色判定線時按下去。可以先只打一個聲部，其他交給電腦，熟了再全部自己來。</p>
  </div>
</section>
<section class="lab-stage">
  <div class="wrap">
    <div class="lab-tabs" role="tablist" aria-label="節奏">
      <button type="button" role="tab" aria-selected="true">Bossa nova</button>
      <button type="button" role="tab" aria-selected="false" disabled>Swing（施工中）</button>
      <button type="button" role="tab" aria-selected="false" disabled>Jazz Waltz（施工中）</button>
    </div>

    <div class="lab-controls pattern-bar">
      <label>節奏<select data-r-preset></select></label>
      <button class="btn" type="button" data-r-edit aria-expanded="false" aria-controls="pattern-editor">編輯節奏</button>
    </div>
    <p class="lab-context" data-r-name></p>
    <p class="lab-note" data-r-desc></p>

    <section class="pattern-editor" id="pattern-editor" data-r-editor hidden aria-label="節奏編輯器">
      <p class="lab-note">點格子加上或拿掉音符，下面的鼓譜會跟著變。一格是一個八分音符，共兩小節。改完直接按「開始」就是練這個節奏。</p>
      <div class="step-grid" data-r-grid></div>
      <div class="actions editor-actions">
        <button class="btn" type="button" data-r-share>複製分享連結</button>
        <button class="btn" type="button" data-r-clear>全部清空</button>
        <span class="share-status" data-r-share-status aria-live="polite"></span>
      </div>
    </section>

    <div class="lab-controls rhythm-controls">
      <label><span>速度 <output data-r-tempo-out></output> BPM</span><input type="range" min="50" max="160" step="2" value="80" data-r-tempo></label>
      <label>長度<select data-r-length>
        <option value="8">8 小節</option>
        <option value="16">16 小節</option>
        <option value="32">32 小節</option>
      </select></label>
      <fieldset class="lanes-pick">
        <legend>我要打的聲部（沒勾的由電腦打）</legend>
        <label class="check"><input type="checkbox" data-r-lane="hihat">Hi-hat</label>
        <label class="check"><input type="checkbox" data-r-lane="cross" checked>Cross-stick</label>
        <label class="check"><input type="checkbox" data-r-lane="kick">大鼓</label>
      </fieldset>
      <label>伴奏<select data-r-backing></select></label>
      <label class="check"><input type="checkbox" data-r-click>節拍器</label>
    </div>

    <div class="actions rhythm-actions">
      <button class="btn primary" type="button" data-r-start>開始</button>
      <button class="btn" type="button" data-r-demo>先聽示範</button>
    </div>

    <div class="drum-view" data-r-view>
      <svg class="drum-score" data-r-svg aria-hidden="true"></svg>
      <div class="drum-status">
        <p class="drum-banner" data-r-banner aria-live="polite">按「開始」，數四拍後進來</p>
        <p class="drum-live" data-r-live></p>
      </div>
      <p class="drum-combo" data-r-combo></p>
    </div>

    <div class="pads" data-r-pads>
      <button type="button" class="pad" data-pad="cross"><b>Cross-stick</b><kbd data-key-label="cross">F</kbd><small>左手</small></button>
      <button type="button" class="pad" data-pad="hihat"><b>Hi-hat</b><kbd data-key-label="hihat">J</kbd><small>右手</small></button>
      <button type="button" class="pad" data-pad="kick"><b>大鼓</b><kbd data-key-label="kick">空白鍵</kbd><small>腳</small></button>
    </div>

    <section class="drum-result" data-r-result hidden aria-live="polite"></section>

    <div class="lab-input">
      <span class="qwerty-help">電腦鍵盤：<kbd data-key-label="cross">F</kbd> Cross-stick，<kbd data-key-label="hihat">J</kbd> Hi-hat，<kbd data-key-label="kick">空白鍵</kbd> 大鼓，<kbd>Esc</kbd> 停止</span>
      <button class="btn" type="button" data-r-midi>連接 MIDI 鼓／鍵盤</button>
      <span data-r-midi-status aria-live="polite"></span>
      <details class="keymap">
        <summary>自訂按鍵</summary>
        <p>按下「更改」，再按你想用的鍵。和其他聲部撞鍵時會互換。</p>
        <div class="keymap-rows">
          <span>Cross-stick</span><kbd data-key-label="cross">F</kbd><button class="btn" type="button" data-rebind="cross">更改</button>
          <span>Hi-hat</span><kbd data-key-label="hihat">J</kbd><button class="btn" type="button" data-rebind="hihat">更改</button>
          <span>大鼓</span><kbd data-key-label="kick">空白鍵</kbd><button class="btn" type="button" data-rebind="kick">更改</button>
        </div>
        <button class="btn" type="button" data-rebind-reset>恢復預設</button>
      </details>
      <details class="latency">
        <summary>聲音延遲校正</summary>
        <label><span>按得剛好卻一直被判「晚」？用藍牙耳機時通常要調到 150 以上。<output data-r-latency-out></output> ms</span>
          <input type="range" min="0" max="300" step="5" value="0" data-r-latency></label>
      </details>
    </div>
  </div>
</section>"""
    return body


def scales():
    body = f"""<section class="lab-hero">
  <div class="wrap">
    <h1>和弦配音階</h1>
    <p>看到一個和弦，要知道該用哪個音階即興。先在問答裡練判斷，再到 Jam 跟著伴奏彈，鍵盤會標出當下和弦的音階。</p>
  </div>
</section>
<section class="lab-stage">
  <div class="wrap">
    <div class="lab-tabs" role="tablist" aria-label="模式">
      <button type="button" role="tab" data-mode="quiz" aria-selected="true">問答</button>
      <button type="button" role="tab" data-mode="jam" aria-selected="false">即興 Jam</button>
    </div>

    <div data-panel="quiz">
      <p class="lab-context" data-q-context></p>
      <p class="big-chord" data-q-chord></p>
      <p class="lab-note">這個和弦配哪個音階？鍵盤上亮的是和弦音。</p>
      <div class="choices" data-q-options></div>
      <p class="lab-feedback" data-q-feedback aria-live="polite"></p>
      <div class="actions">
        <button class="btn" type="button" data-q-listen>再聽一次</button>
        <button class="btn primary" type="button" data-q-next hidden>下一題</button>
      </div>
      <p class="lab-score" data-q-score></p>
    </div>

    <div data-panel="jam" hidden>
      <div class="lab-controls">
        <label>和弦進行<select data-jam-prog></select></label>
        <label><span>速度 <output data-jam-tempo-out></output> BPM</span><input type="range" min="60" max="220" value="120" data-jam-tempo></label>
        <label class="check"><input type="checkbox" checked data-jam-hints>顯示音階</label>
        <button class="btn primary" type="button" data-jam-start>開始伴奏</button>
      </div>
      <ol class="jam-chart" data-jam-chart></ol>
      <p class="big-chord" data-jam-chord>按「開始伴奏」，數四拍後進來</p>
      <p class="lab-context" data-jam-scale></p>
      <p class="lab-note" data-jam-tip></p>
      <p class="lab-score" data-jam-stats aria-live="polite"></p>
    </div>

    <div class="lab-kb" data-keyboard></div>
    <p class="kb-legend">
      <span><i style="background:var(--brass)"></i>和弦音</span>
      <span><i style="border:2px solid var(--brass-deep)"></i>音階音</span>
      <span><i style="background:var(--tense)"></i>彈到延伸音</span>
      <span><i style="background:var(--out)"></i>彈到音階外</span>
    </p>
    {LAB_INPUT}
  </div>
</section>"""
    return body


def voicing():
    body = f"""<section class="lab-hero">
  <div class="wrap">
    <h1>Voicing</h1>
    <p>同一個和弦有很多種按法。在學習模式比較不同 voicing 的聲響，再到練習模式自己按出來。</p>
  </div>
</section>
<section class="lab-stage">
  <div class="wrap">
    <div class="lab-tabs" role="tablist" aria-label="模式">
      <button type="button" role="tab" data-mode="learn" aria-selected="true">學習</button>
      <button type="button" role="tab" data-mode="practice" aria-selected="false">練習</button>
    </div>

    <div class="lab-controls">
      <label>Voicing<select data-v-type></select></label>
      <label>根音<select data-v-root></select></label>
      <label>和弦<select data-v-quality></select></label>
    </div>

    <div data-panel="learn">
      <div class="choices" data-v-variants></div>
      <p class="big-chord" data-v-title></p>
      <p class="lab-context" data-v-name></p>
      <p class="lab-note" data-v-desc></p>
      <p class="lab-feedback" data-v-notes></p>
      <p class="lab-context" data-v-progression></p>
      <div class="actions">
        <button class="btn primary" type="button" data-v-play>播放</button>
        <button class="btn" type="button" data-v-251>聽 ii–V–I 的聲部進行</button>
      </div>
    </div>

    <div data-panel="practice" hidden>
      <p class="big-chord" data-p-prompt></p>
      <p class="lab-note">點琴鍵或用電腦鍵盤選音，再按「檢查」。用 MIDI 鍵盤時直接把和弦按下去，放開就會檢查。</p>
      <div class="actions">
        <button class="btn primary" type="button" data-p-check>檢查</button>
        <button class="btn" type="button" data-p-clear>清除</button>
        <button class="btn" type="button" data-p-answer>看答案</button>
        <button class="btn" type="button" data-p-next>下一題</button>
      </div>
      <p class="lab-feedback" data-p-feedback aria-live="polite"></p>
      <p class="lab-score" data-p-score></p>
    </div>

    <div class="lab-kb" data-keyboard></div>
    <p class="kb-legend">
      <span><i style="background:var(--brass)"></i>左手</span>
      <span><i style="background:var(--steel)"></i>右手</span>
    </p>
    {LAB_INPUT}
  </div>
</section>"""
    return body
