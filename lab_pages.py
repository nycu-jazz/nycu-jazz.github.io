"""Jazz Lab 各頁的內容。外框與資源版本由 build.py 處理。"""
from html import escape as e


def diagram(slug, lab):
    """第一個節奏的兩小節、C 大調音階或 Cmaj7 的 3、7 音。"""
    shapes = []
    if slug == "rhythm":
        lanes = lab["rhythms"][0]["presets"][0]["lanes"]
        for i in range(16):
            x = 12 + i * 20
            shapes.append(f'<path d="M{x} 4v78" stroke="var(--line-strong)"/>')
            for j, lane in enumerate(("hihat", "cross", "kick")):
                y = 17 + j * 26
                if i not in lanes[lane]:
                    shapes.append(f'<circle cx="{x}" cy="{y}" r="2" fill="var(--muted)"/>')
                elif j == 0:
                    shapes.append(f'<path d="M{x-4} 13l8 8m0-8l-8 8" stroke="var(--muted)" stroke-width="2"/>')
                elif j == 1:
                    shapes.append(f'<circle cx="{x}" cy="{y}" r="7"/>')
                else:
                    shapes.append(f'<rect x="{x-5}" y="{y-5}" width="10" height="10" fill="var(--muted)"/>')
        shapes.append('<path d="M162 0v86" stroke="currentColor"/>')
        width = 324
    else:
        for i in range(8):
            x = 18 * i
            color = "currentColor" if slug == "voicing" and i in (2, 6) else "var(--ivory)"
            shapes.append(f'<rect x="{x}" y="5" width="17" height="76" fill="{color}"/>')
            if i in (1, 2, 4, 5, 6):
                shapes.append(f'<rect x="{x-6}" y="5" width="11" height="45" fill="var(--ebony)"/>')
            if slug == "scales":
                fill = "var(--brass-deep)" if i in (0, 2, 4, 6, 7) else "none"
                shapes.append(f'<circle cx="{x+8}" cy="68" r="3" stroke="var(--brass-deep)" stroke-width="1.5" fill="{fill}"/>')
        width = 144
    return f'<svg class="lab-diagram" viewBox="0 0 {width} 86" fill="currentColor" aria-hidden="true">{"".join(shapes)}</svg>'


def preview(slug, lab):
    if slug == "rhythm":
        pattern = lab["rhythms"][0]
        counts = "".join(f"<span>{n}</span>" for n in (1, "+", 2, "+", 3, "+", 4, "+") * 2)
        return f"""<span class="beat-preview" aria-hidden="true">
          <span>{e(pattern["presets"][0]["name"])}</span>
          <span class="beat-counts">{counts}</span>
          <span class="beat-names"><span>Hi-hat</span><span>Cross-stick</span><span>大鼓</span></span>
          {diagram(slug, lab)}
        </span>"""
    caption = "C Ionian" if slug == "scales" else "E、B"
    return f'<span class="key-preview" aria-hidden="true"><span>Cmaj7 <span>{caption}</span></span>{diagram(slug, lab)}</span>'


def practice(card, lab, root=""):
    slug = card["slug"]
    state = e(card["status"])
    return f"""<a class="practice {slug}" href="{root}{e(slug)}/">
      {preview(slug, lab)}
      <span class="practice-copy"><span class="practice-state">{state}</span>
        <strong>{e(card["title"])}</strong>{e(card["desc"])}</span>
      <span class="practice-arrow" aria-hidden="true">→</span>
    </a>"""


# 施工頁與入口共用同一個推薦練習。
PLANNED = {
    "bass": ("rhythm", [
        "In one：每小節第一拍彈根音。",
        "In two：第一、三拍交替彈根音和五度音。",
        "In four：每拍走一個音，接到下一個和弦的根音。",
    ]),
    "major-ii-v-i": ("voicing", [
        "用兩個音彈 Dm7、G7、Cmaj7，聽三度和七度怎麼銜接。",
        "加上九度或十三度，比較三個音的配置。",
    ]),
    "minor-ii-v-i": ("voicing", [
        "用兩個音彈 Dm7♭5、G7alt、Cm6，讓每個聲部就近移動。",
        "練習三個音的配置，聽屬七和弦的變化音怎麼解決。",
    ]),
    "major-improv": ("scales", [
        "在大調 ii–V–I 裡，把短句落在和弦的三度或七度音。",
        "保留短句的節奏，換音接到下一個和弦。",
    ]),
    "minor-improv": ("scales", [
        "用 Locrian ♮2 配半減七和弦。",
        "在 V7alt 上用 Altered 音階，讓 ♭9 下行半音，落在小調主和弦的五度音。",
    ]),
}


def home(lab, ext):
    course = ext("https://timetable.nycu.edu.tw/?r=main/crsoutline&Acy=115&Sem=1&CrsNo=514025&lang=zh-tw", "課程大綱")
    ready = "".join(practice(c, lab) for c in lab["cards"] if not c.get("wip"))
    names = {c["slug"]: c["title"].split("（")[0] for c in lab["cards"]}
    planned = []
    for c in lab["cards"]:
        if not c.get("wip"):
            continue
        target, _ = PLANNED[c["slug"]]
        planned.append(
            f'<li><a href="{e(c["slug"])}/">{e(c["title"])}</a>'
            f'<a href="{target}/">現在可以先練<span>{e(names[target])}</span></a></li>'
        )
    return f"""<div class="wrap lab-stage lab-home">
  <header class="lab-intro">
    <h1>Jazz <span>Lab</span></h1>
    <p>爵士和聲、即興與合奏的課後練習<br>
      <a href="https://www.mitchlinmusic.com/">授課老師</a> · {course}</p>
  </header>
  <nav class="practices" aria-label="可用的練習">{ready}</nav>
  <section class="planned"><h2>之後會做</h2><ul>{"".join(planned)}</ul></section>
</div>"""


def wip(card, lab):
    target, topics = PLANNED[card["slug"]]
    items = "".join(f"<li>{e(text)}</li>" for text in topics)
    related = next(c for c in lab["cards"] if c["slug"] == target)
    return f"""<div class="wrap lab-stage lab-wip">
  <a class="lab-back" href="../">← Jazz Lab</a>
  <div class="wip-layout">
    <div>
      <p class="practice-state">施工中</p>
      <h1>{e(card["title"])}</h1>
      <p>{e(card["desc"])}</p>
      <ul class="practice-topics">{items}</ul>
    </div>
    <section>
      <h2>可以先練</h2>
      {practice(related, lab, "../")}
    </section>
  </div>
</div>"""


TERMS = {
    "rhythm": [
        ("Hi-hat", "腳踏鈸。這裡用右手打出穩定的八分音符。"),
        ("Cross-stick", "鼓棒一端抵住鼓皮，另一端敲小鼓的鼓框。"),
        ("Clave", "兩小節的節奏骨架。2-3 表示先打兩下，再打三下。"),
    ],
    "scales": [
        ("Altered", "變化音階。在屬七和弦上用升降過的 5 音和 9 音增加張力。"),
        ("Jam", "跟著伴奏即興，試著用音階裡的音接成樂句。"),
    ],
    "voicing": [
        ("Voicing", "和弦配置。決定和弦要彈哪些音，怎麼從低到高排列。"),
        ("Guide tones", "導引音。七和弦的 3 音和 7 音，換和弦時常就近移動。"),
        ("Altered", "變化屬和弦，記作 7alt。用升降過的 5 音或 9 音增加張力。"),
    ],
}


def header(slug, title, modes=()):
    terms = "".join(f"<dt>{e(term)}</dt><dd>{e(desc)}</dd>" for term, desc in TERMS[slug])
    tabs = ""
    if modes:
        buttons = "".join(
            f'<button type="button" role="tab" id="tab-{key}" aria-controls="panel-{key}" '
            f'data-mode="{key}" aria-selected="{str(i == 0).lower()}" tabindex="{0 if i == 0 else -1}">{name}</button>'
            for i, (key, name) in enumerate(modes)
        )
        tabs = f'<div class="lab-tabs" role="tablist" aria-label="練習模式">{buttons}</div>'
    return f"""<header class="lab-heading">
    <div><a class="lab-back" href="../">Jazz Lab</a><h1>{title}</h1></div>
    {tabs}
    <details class="lab-terms">
      <summary>名詞</summary>
      <dl>{terms}</dl>
    </details>
  </header>
  <noscript>請開啟 JavaScript 並重新整理，才能播放聲音、操作樂器及查看練習結果。<a href="../">回 Jazz Lab</a></noscript>"""


def panel(key, hidden=False):
    return (f'<section role="tabpanel" id="panel-{key}" data-panel="{key}" '
            f'aria-labelledby="tab-{key}"{" hidden" if hidden else ""}>')


def rhythm():
    pads = ""
    key_rows = ""
    choices = ""
    for lane, name, key, hand, icon in (
        ("hihat", "Hi-hat", "J", "右手", "M20 2v28M2 15l15-6h6l15 6zM2 19q18 4 36 0zM14 30h12"),
        ("cross", "Cross-stick", "F", "左手", "M3 16q17-7 34 0v10q-17 7-34 0z M3 16q17 7 34 0 M7 3l23 13M33 3L10 16"),
        ("kick", "大鼓", "空白鍵", "腳", "M7 15a13 13 0 1 0 26 0a13 13 0 1 0-26 0M9 23l-4 7m26-7 4 7M20 30V17m-2 0h4v-4h-4z"),
    ):
        choices += f'<label class="check"><input type="checkbox" data-r-lane="{lane}"{" checked" if lane == "cross" else ""}>{name}</label>'
        pads += f"""<button type="button" class="pad" data-pad="{lane}">
          <svg width="40" height="32" viewBox="0 0 40 32" aria-hidden="true" stroke="currentColor" stroke-width="1.5" fill="none"><path d="{icon}"/></svg>
          <b>{name}</b><small>{hand} <kbd data-key-label="{lane}">{key}</kbd></small>
        </button>"""
        key_rows += f"""<div><span>{name}</span><kbd data-key-label="{lane}">{key}</kbd>
          <button class="btn" type="button" data-rebind="{lane}">更改</button></div>"""
    return f"""<div class="wrap lab-stage drums">
  {header("rhythm", "Bossa Nova")}
  <div class="lab-controls pattern-bar">
    <select data-r-preset aria-label="節奏"></select>
    <button class="btn" type="button" data-r-edit aria-expanded="false" aria-controls="pattern-editor">編輯節奏</button>
    <div class="lanes-pick" role="group" aria-label="我要打的聲部">
      <span>我打</span>{choices}
    </div>
    <div class="pattern-map" data-r-map aria-hidden="true"></div>
  </div>
  <section class="pattern-editor" id="pattern-editor" data-r-editor hidden aria-label="節奏編輯器">
    <p>點一下加音，再點一下取消。每格是半拍。</p>
    <div class="step-grid" data-r-grid></div>
    <div class="lab-actions">
      <button class="btn" type="button" data-r-share>複製分享連結</button>
      <button class="btn" type="button" data-r-clear>全部清空</button>
    </div>
    <p class="notice" data-r-share-status role="status"></p>
  </section>
  <div class="instrument">
    <div class="transport">
      <div class="lab-actions">
        <button class="btn primary" type="button" data-r-start>開始</button>
        <button class="btn" type="button" data-r-demo>聽示範</button>
        <button class="btn" type="button" data-r-slow-restart hidden>降速重來</button>
        <div class="tempo-stepper" role="group" aria-label="速度">
          <input type="range" min="50" max="160" step="2" value="80" data-r-tempo aria-label="速度 BPM">
          <button class="btn" type="button" data-r-slower aria-label="減慢 2 BPM">−</button>
          <span><output data-r-tempo-out></output> BPM</span>
          <button class="btn" type="button" data-r-faster aria-label="加快 2 BPM">+</button>
        </div>
      </div>
      <p class="drum-banner" data-r-banner>預備四拍，音符碰到金線時<span class="key-help">按鍵或點鼓墊</span><span class="tap-help">點鼓墊</span>。</p>
    </div>
    <p class="notice" data-r-error role="alert"></p>
    <div class="drum-view" data-r-view role="group" aria-label="兩小節鼓譜" aria-describedby="pattern-transcript">
      <p id="pattern-transcript" hidden></p>
      <svg class="drum-score" data-r-svg aria-hidden="true"></svg>
      <div class="drum-status">
        <p data-r-live></p><p class="drum-combo" data-r-combo></p>
      </div>
    </div>
    <div class="pads" data-r-pads>{pads}</div>
  </div>
  <section class="drum-result" data-r-result hidden tabindex="-1"></section>
  <details class="play-settings">
    <summary>播放設定 <span data-r-summary></span></summary>
    <div class="lab-controls rhythm-controls">
      <label>長度<select data-r-length>
        <option value="8">8 小節</option>
        <option value="16">16 小節</option>
        <option value="32">32 小節</option>
      </select></label>
      <label>伴奏<select data-r-backing></select></label>
      <label class="check"><input type="checkbox" data-r-click>節拍器</label>
    </div>
  </details>
  <div class="rhythm-info">
    <div><h2 data-r-name></h2><p data-r-desc></p>
      <details class="pattern-text"><summary>看文字鼓譜</summary><div data-r-text></div></details>
    </div>
    <section class="lab-input">
      <h2>裝置設定</h2>
      <details class="keymap">
        <summary>自訂按鍵</summary>
        <p>按「更改」後按新鍵。重複的按鍵會互換。按 Esc 取消或停止播放。</p>
        <div class="keymap-rows">{key_rows}</div>
        <button class="btn" type="button" data-rebind-reset>恢復預設</button>
      </details>
      <details class="latency">
        <summary>聲音延遲校正</summary>
        <p>先聽幾拍，再跟著節拍點下方的鼓墊<span class="key-help">或按打鼓的鍵</span>。測到的時間也包含你打拍子的習慣。</p>
        <div class="lab-actions">
          <button class="btn" type="button" data-cal-start>跟著點 8 下</button>
          <button class="btn primary" type="button" data-cal-apply hidden>套用</button>
        </div>
        <button class="pad" type="button" data-cal-pad hidden>跟著點 0 / 8</button>
        <p class="notice" data-cal-report role="status"></p>
        <label><span>手動調整延遲　<output data-r-latency-out></output> ms</span>
          <input type="range" min="0" max="300" step="5" value="0" data-r-latency></label>
      </details>
      <button class="btn" type="button" data-r-midi>連接 MIDI 鼓或鍵盤</button>
      <p class="notice" data-r-midi-status role="status"></p>
    </section>
  </div>
</div>"""


def piano(legend, feedback, jam=False):
    tip = '<p class="lab-note jam-only" data-jam-tip></p>' if jam else ""
    midi_tip = "" if jam else '<p class="lab-note midi-tip">用 MIDI 鍵盤彈和弦，放開就會自動檢查。</p>'
    return f"""<div class="piano">
    <div class="kb-nav" hidden>
      <button class="btn" data-shift="-1" aria-label="往低音移一個八度">←</button>
      <div class="kb-map">
        <div class="mini-keys" aria-hidden="true"></div>
        <input type="range" min="0" value="0" step="1" aria-label="移動鍵盤顯示範圍" data-kb-range>
      </div>
      <button class="btn" data-shift="1" aria-label="往高音移一個八度">→</button>
      <button class="btn" data-kb-zoom>看全部</button>
    </div>
    <div class="lab-kb" data-keyboard></div>
    <p class="kb-legend">{legend}</p>
    <p class="lab-feedback" {feedback} role="status"></p>
    {tip}
  </div>
  <div class="lab-input piano-input" data-input>
    <details class="key-help">
      <summary>電腦鍵盤 <span>A = <span data-octave></span></span></summary>
      <p>用 A 到 ' 彈白鍵，W E T Y U O P 彈黑鍵。按 Z 降低八度，X 升高八度。也可以用方向鍵選音，按 Enter 彈奏。</p>
    </details>
    <button class="btn" type="button" data-midi-connect>連接 MIDI 鍵盤</button>
    {midi_tip}
    <p class="notice" data-midi-status role="status"></p>
  </div>"""


def scales():
    legend = """<span class="hint-legend"><b class="jam-only">提示</b>
        <span><i></i>和弦音</span><span data-scale-hint><i class="scale"></i>音階音</span></span>
      <span class="jam-only played-legend"><b>你彈的音</b>
        <span><i></i>和弦音</span><span><i class="scale"></i>音階音</span><span><i class="out">×</i>音階外</span></span>"""
    return f"""<div class="wrap lab-stage scales">
  {header("scales", "和弦配音階", (("quiz", "問答"), ("jam", "即興 Jam")))}
  {panel("quiz")}
    <div class="workbench">
      <div>
        <p class="lab-context" data-q-context></p>
        <p class="big-chord" data-q-chord></p>
        <button class="btn" type="button" data-q-listen>聽和弦</button>
      </div>
      <div>
        <h2>第一個和弦適合配哪個音階？</h2>
        <div class="choices" data-q-options></div>
      </div>
    </div>
    <div class="lab-actions quiz-bar">
      <span class="lab-score" data-q-score></span>
      <button class="btn primary" type="button" data-q-next hidden>下一題 →</button>
    </div>
  </section>
  {panel("jam", True)}
    <div class="lab-controls jam-controls">
      <label>和弦進行<select data-jam-prog></select></label>
      <label><span>速度 <output data-jam-tempo-out></output> BPM</span><input type="range" min="60" max="220" value="120" data-jam-tempo></label>
      <label class="check"><input type="checkbox" checked data-jam-hints>標出音階</label>
      <button class="btn primary" type="button" data-jam-start>開始伴奏</button>
    </div>
    <ol class="jam-chart" data-jam-chart aria-label="和弦進行，每格一小節"></ol>
    <div class="jam-now">
      <p class="big-chord" data-jam-chord></p>
      <div><p class="lab-context" data-jam-scale></p>
        <p class="lab-score" data-jam-stats></p></div>
    </div>
  </section>
  {piano(legend, "data-q-feedback", jam=True)}
</div>"""


def voicing():
    legend = """<span data-v-left><i></i>左手</span><span data-v-right><i class="right"></i>右手</span>
      <span data-v-selected hidden>● 已選</span><span data-v-correct hidden>✓ 正確</span>
      <span data-v-extra hidden>× 多選</span><span data-v-missing hidden><i class="missing"></i>少選</span>"""
    return f"""<div class="wrap lab-stage voicing">
  {header("voicing", "和弦配置", (("learn", "學習"), ("practice", "練習")))}
  <div class="lab-controls voice-controls">
    <label>配置方式<select data-v-type></select></label>
    <label>根音<select data-v-root></select></label>
    <label>和弦<select data-v-quality></select></label>
    <label>出題範圍<select data-p-range>
      <option value="basic">入門：C、F、G</option>
      <option value="all">全部根音</option>
    </select></label>
  </div>
  {panel("learn")}
    <div class="workbench">
      <div>
        <p class="big-chord" data-v-title></p>
        <div class="lab-actions">
          <button class="btn primary" type="button" data-v-play>聽和弦</button>
          <button class="btn" type="button" data-v-251>聽 ii–V–I</button>
        </div>
      </div>
      <div>
        <div class="choices" data-v-variants></div>
        <p class="lab-note" data-v-desc></p>
        <p class="lab-context" data-v-notes></p>
      </div>
    </div>
    <p data-v-progression></p>
  </section>
  {panel("practice", True)}
    <div class="workbench">
      <div>
        <p class="big-chord" data-p-prompt></p>
        <p class="lab-score" data-p-score></p>
        <p class="lab-context" data-p-task></p>
      </div>
      <div>
        <p data-p-selected></p>
        <div class="lab-actions">
          <button class="btn primary" type="button" data-p-check>檢查</button>
          <button class="btn" type="button" data-p-clear>清除</button>
          <button class="btn" type="button" data-p-answer>看答案</button>
          <button class="btn" type="button" data-p-next>下一題 →</button>
        </div>
      </div>
    </div>
  </section>
  {piano(legend, "data-p-feedback")}
</div>"""
