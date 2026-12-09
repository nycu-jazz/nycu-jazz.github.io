#!/usr/bin/env python3
"""把 data/site.json 產生成靜態頁面。

用法：python3 build.py
只用 Python 3 標準函式庫。產生的 index.html、各學期資料夾、404.html、sitemap.xml
都直接放在 repo 根目錄並一起 commit，GitHub Pages 不需要任何建置步驟。
"""

import json
import re
from datetime import date, datetime, timezone
from hashlib import sha256
from html import escape
from pathlib import Path
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

import program_viewer

ROOT = Path(__file__).resolve().parent
DATA = json.loads((ROOT / "data" / "site.json").read_text(encoding="utf-8"))
SITE = DATA["site"]
SEMESTERS = DATA["semesters"]  # 由新到舊
LAB = json.loads((ROOT / "data" / "lab.json").read_text(encoding="utf-8"))

WEEKDAYS = "一二三四五六日"
STATUSES = ("performed", "scheduled", "syllabus")
FONTS = (
    "https://fonts.googleapis.com/css2?family=Noticia+Text:ital@1"
    "&family=Noto+Sans+TC:wght@300;400;500&family=Raleway:wght@200;300&display=swap"
)

e = escape


# ---------- 小工具 ----------

def weekday_line(day):
    return f"{day.year} 年・星期{WEEKDAYS[day.weekday()]}"


def parse(iso):
    return date.fromisoformat(iso)


def fmt_date(iso):
    d = parse(iso)
    return f"{d.year}/{d.month}/{d.day}（{WEEKDAYS[d.weekday()]}）"


def term(sem):
    """'114A' -> (114, 1)"""
    m = re.fullmatch(r"(\d{3})([AB])", sem["code"])
    if not m:
        raise SystemExit(f"學期代碼格式錯誤：{sem['code']}")
    return int(m.group(1)), 1 if m.group(2) == "A" else 2


def term_name(sem):
    acy, n = term(sem)
    return f"{acy} 學年度第 {n} 學期"


def slug(sem):
    return sem["code"].lower()


def syllabus_url(sem):
    acy, n = term(sem)
    return (
        "https://timetable.nycu.edu.tw/?r=main/crsoutline"
        f"&Acy={acy}&Sem={n}&CrsNo={sem['crs_no']}&lang=zh-tw"
    )


def youtube_url(video):
    url = f"https://www.youtube.com/watch?v={video['id']}"
    return url + (f"&list={video['list']}" if video.get("list") else "")


def ext(url, text, cls=""):
    """外部連結：一律新分頁並標示。"""
    cls_attr = f' class="{cls}"' if cls else ""
    return (
        f'<a{cls_attr} href="{e(url)}" target="_blank" rel="noopener">'
        f'{text}<span class="visually-hidden">（另開新分頁）</span></a>'
    )


def map_url(query):
    return "https://www.google.com/maps/search/?" + urlencode({"api": 1, "query": query})


def by_code(code):
    return next(s for s in SEMESTERS if s["code"] == code)


# ---------- 共用版型 ----------

def program_asset(root, filename):
    path = f"assets/{filename}"
    # 換行統一成 LF 再算：Windows 取出的檔案是 CRLF，不統一的話每台電腦算出的版本號都不同
    version = sha256((ROOT / path).read_bytes().replace(b"\r\n", b"\n")).hexdigest()[:12]
    return f"{root}{path}?v={version}"


def page(*, root, path, title, description, body, current="", has_program_viewer=False, extra_head="", extra_scripts=""):
    base = SITE["url"].rstrip("/") + "/"
    canonical = base + path.lstrip("/")
    home = root or "./"
    home_name = "NYCU Jazz 首頁"
    repository = SITE["repository"].rstrip("/")
    program_css = f'\n<link rel="stylesheet" href="{program_asset(root, "program-viewer.css")}">' if has_program_viewer else ''
    program_js = f'\n<script src="{program_asset(root, "program-viewer.js")}" defer></script>' if has_program_viewer else ''

    def nav(href, label, key):
        cur = ' aria-current="page"' if key == current else ""
        return f'<a href="{href}"{cur}>{label}</a>'

    return f"""<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(description)}">
<link rel="canonical" href="{e(canonical)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="zh_TW">
<meta property="og:site_name" content="{e(SITE['name'])}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(description)}">
<meta property="og:url" content="{e(canonical)}">
<meta name="theme-color" content="#060606">
<meta name="color-scheme" content="dark">
<link rel="icon" href="{root}assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="{FONTS}">
<link rel="stylesheet" href="{root}assets/site.css">{program_css}{extra_head}
</head>
<body>
<a class="skip" href="#main">跳到主要內容</a>
<header class="site-header">
  <div class="wrap">
    <a class="brand" href="{home}" aria-label="{home_name}">NYCU <b>Jazz</b></a>
    <nav class="nav" aria-label="主要導覽">
      {nav(f"{home}{slug(by_code(SITE['current']))}/", "本學期", "current")}
      {nav(f"{home}#archive", "歷屆演出", "archive")}
      {nav(f"{home}lab/", "Jazz Lab", "lab")}
    </nav>
  </div>
</header>
<main id="main">
{body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <a class="brand" href="{home}" aria-label="{home_name}">NYCU <b>Jazz</b></a>
    <nav class="footer-links" aria-label="頁尾導覽">
      {ext(repository, "GitHub")}
    </nav>
  </div>
</footer>
<script src="{root}assets/site.js" defer></script>{program_js}{extra_scripts}
</body>
</html>
"""


# ---------- 影片 ----------

def video_poster(video, root):
    if thumbnail := video.get("thumbnail"):
        return root + thumbnail
    if video["type"] == "youtube":
        return f"https://i.ytimg.com/vi/{video['id']}/hqdefault.jpg"
    return ""


def video_block(video, root):
    title = e(video.get("title"))
    poster = video_poster(video, root)
    if video["type"] == "youtube":
        url = youtube_url(video)
        player = f' data-yt="{e(video["id"])}"'
        if playlist := video.get("list"):
            player += f' data-list="{e(playlist)}"'
    else:
        url = video["url"]
        player = " data-fb"
    preview = ""
    if poster:
        width, height = (480, 360) if video["type"] == "youtube" and not video.get("thumbnail") else (1120, 630)
        preview = f"""
    <span class="video-frame">
      <img src="{e(poster)}" alt="" width="{width}" height="{height}" loading="lazy" decoding="async">
      <span class="play" aria-hidden="true"></span>
    </span>"""
    return f"""<a class="video-card" href="{e(url)}" target="_blank" rel="noopener"{player} data-title="{title}" aria-label="播放：{title}">{preview}
    <span class="video-title">{title}</span>
  </a>"""


def videos_block(videos, root):
    two = " two" if len(videos) > 1 else ""
    return f'<div class="videos{two}">\n' + "\n".join(video_block(v, root) for v in videos) + "\n</div>"


def has_event_details(sem):
    return bool(
        sem.get("show")
        or (sem.get("program") or {}).get("pieces")
        or sem["videos"]
        or sem.get("credits_by_role")
    )


# ---------- 首頁 ----------

def archive_row(sem, root, latest=False):
    date_display = ""
    if show := sem.get("show"):
        date_iso = show["date"]
        time = f'<span>{e(show["time"])}</span>' if show.get("time") else ""
        venue_name = show.get("venue")
        venue = f'\n          <small>{e(venue_name)}</small>' if venue_name else ""
        date_display = f"""
        <span class="archive-date">
          <span><time datetime="{e(date_iso)}">{fmt_date(date_iso)}</time>{time}</span>{venue}
        </span>"""
    section_id = ' id="latest"' if latest else ""
    videos = sem["videos"]
    recordings = ""
    if videos:
        recordings = f'\n      <div class="archive-recordings">{videos_block(videos, root)}</div>'
    term_label = f'<span class="archive-term"><strong>{e(sem["code"])}</strong></span>'
    if has_event_details(sem):
        row = f"""<a class="archive-row" href="{slug(sem)}/">
        {term_label}{date_display}
        <span class="archive-more">場次資訊 <span aria-hidden="true">→</span></span>
      </a>"""
    else:
        row = f'<div class="archive-row">{term_label}</div>'
    return f"""    <li{section_id}>
      {row}{recordings}
    </li>"""


def build_home():
    root = ""
    cur = by_code(SITE["current"])
    cur_show = cur.get("show") or {}
    event_date = ""
    if cur_show:
        cur_final = parse(cur_show["date"])
        event_date = f"""
      <time class="event-date" datetime="{cur_final.isoformat()}">
        <span class="event-day">{cur_final.month:02d}<span>/</span>{cur_final.day:02d}</span>
        <span class="event-weekday">{weekday_line(cur_final)}</span>
      </time>"""
    time = e(cur_show.get("time") or "時間待公布")
    venue = e(cur_show.get("venue") or "地點待公布")
    if query := cur_show.get("map_query"):
        venue = ext(map_url(query), venue, "ext event-map")
    event_label = "下一場演出" if cur["status"] == "scheduled" else "本學期演出"
    program = cur.get("program", {}).get("pieces", [])
    primary_url = f"{slug(cur)}/"
    primary_label = "查看演出資訊"
    if program:
        primary_url += "#program-h"
        has_credits = cur.get("credits_by_role") or any(isinstance(piece, dict) and piece.get("performers") for piece in program)
        primary_label = "查看曲目與演出者" if has_credits else "查看曲目"
    archive = "\n".join(archive_row(s, root, latest=s["code"] == SITE["latest_show"]) for s in SEMESTERS)

    teacher_link = ext(SITE["teacher_url"], e(SITE["teacher"]))
    intro = (
        f"2020 年春季，音樂研究所的{teacher_link}老師開了《{e(SITE['course_zh'])}》。"
        "在工程五館 EE115，同學從搖擺節奏和爵士和聲入手，學著用自己的樂器跟別人一起即興。"
        "到了學期後段，大家分組挑自己想演的爵士標準曲，準備期末上台。"
    )

    body = f"""<section class="hero" id="now" aria-labelledby="now-h">
  <div class="wrap hero-layout">
    <div class="hero-copy">
      <h1 id="now-h" lang="en">NYCU <span>Jazz</span></h1>
      <p class="lede">{e(SITE["course_zh"])}</p>
    </div>
    <div class="hero-event">
      <p class="eyebrow event-label">{event_label}</p>
      <h2 class="event-title">爵士期末成果發表</h2>{event_date}
      <p class="event-details"><strong>{time}</strong>{venue}</p>
      <a class="btn primary event-cta" href="{primary_url}">{primary_label}<span aria-hidden="true">→</span></a>
    </div>
    <section class="course-intro" aria-labelledby="intro-h">
      <h2 id="intro-h">誰說陽明交大沒有爵士樂？</h2>
      <p>{intro}</p>
      <p>本網頁為修課學生自行開發部署。更多課程資訊請見{ext(syllabus_url(cur), "課程網頁")}。</p>
    </section>
  </div>
</section>

<section class="section" id="archive" aria-labelledby="archive-h">
  <div class="wrap">
    <div class="section-head">
      <h2 id="archive-h">歷屆演出</h2>
    </div>
    <ul class="archive">
{archive}
    </ul>
  </div>
</section>"""

    return page(
        root=root,
        path="/",
        title=f"{SITE['name']}｜陽明交大「{SITE['course_zh']}」期末演出紀錄",
        description=f"陽明交大「{SITE['course_zh']}」歷屆期末成果發表的日期、曲目與影片。",
        body=body,
    )


# ---------- 學期頁 ----------

def fact(label, value):
    return f'<div class="fact"><dt>{e(label)}</dt><dd>{e(value)}</dd></div>'


def split(heading, inner, hid, layout="split"):
    return f"""<section class="section tight" aria-labelledby="{hid}">
  <div class="wrap {layout}">
    <h2 id="{hid}">{heading}</h2>
    <div>
{inner}
    </div>
  </div>
</section>"""


def performer_credit(performer):
    if isinstance(performer, str):
        return e(performer)
    instrument = performer["instrument"]
    return e(performer["name"] + f"（{instrument}）")


def program_block(program):
    rows = []
    ordered = program.get("ordered", False)
    for number, piece in enumerate(program["pieces"], start=1):
        if isinstance(piece, str):
            piece = {"title": piece}
        title = f'<span class="piece-title">{e(piece.get("title"))}</span>'
        number_html = f'<span class="piece-number" aria-hidden="true">{number:02d}</span>' if ordered else ""
        cue = piece.get("cue", "")
        timestamp = f'<span class="piece-time">{e(cue)}</span>' if cue else ""
        if piece.get("url"):
            entry = ext(
                piece["url"],
                f'{title}{timestamp}<span class="piece-watch">觀看</span>',
                "piece-content",
            )
        else:
            entry = f'<div class="piece-content">{title}{timestamp}</div>'
        captions = []
        if performers := piece.get("performers"):
            names = "、".join(performer_credit(performer) for performer in performers)
            captions.append(f'<p class="piece-performers">{names}</p>')
        if captions:
            entry = f'<div>{entry}{"".join(captions)}</div>'
        rows.append(f"        <li>{number_html}{entry}</li>")
    list_html = ""
    if rows:
        tag = "ol" if ordered else "ul"
        style = "pieces lineup ordered" if ordered else "pieces lineup"
        list_html = f'      <{tag} class="{style}" role="list">\n' + "\n".join(rows) + f"\n      </{tag}>\n"
    if source := program.get("source"):
        list_html += f'      <p class="footnote">{ext(source["url"], e(source.get("label")))}</p>'
    return split("演出曲目", list_html, "program-h", "split lineup-layout")


def credits_block(roles):
    separator = "、"
    rows = "\n".join(
        f'<div class="credit-row"><dt>{e(role)}</dt><dd>{separator.join(e(name) for name in names)}</dd></div>'
        for role, names in roles.items()
    )
    return f"""
  <section class="section credits" aria-labelledby="credits-h">
    <div class="wrap split">
      <h2 id="credits-h">演出名單</h2>
      <dl class="credit-list">
        {rows}
      </dl>
    </div>
  </section>"""


def calendar_url(sem, title):
    show = sem.get("show") or {}
    times = re.fullmatch(r"(\d{2}:\d{2})\s*[–-]\s*(\d{2}:\d{2})", show.get("time") or "")
    if not times or not show.get("date"):
        return ""
    try:
        start, end = [
            datetime.fromisoformat(f"{show['date']}T{value}").replace(tzinfo=ZoneInfo("Asia/Taipei"))
            for value in times.groups()
        ]
    except ValueError:
        return ""
    if end <= start:
        return ""
    dates = "/".join(value.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ") for value in (start, end))
    return "https://calendar.google.com/calendar/render?" + urlencode({
        "action": "TEMPLATE",
        "text": title,
        "dates": dates,
        "ctz": "Asia/Taipei",
        "location": show.get("venue") or "",
        "details": f"{SITE['url'].rstrip('/')}/{slug(sem)}/",
    })


def album_collage(program, root, interactive=False):
    covers = []
    for piece in program.get("pieces", []):
        if not isinstance(piece, dict) or not (album := piece.get("album")):
            continue
        caption = f"〈{piece['title']}〉・{album['artist']}《{album['title']}》"
        image = f'<img src="{e(root + album["cover"])}" width="480" height="480" alt="" decoding="async">'
        if interactive:
            control = program_viewer.cover_button(Path(album['cover']).stem, caption, image)
            covers.append(f'        <li>{control}</li>')
            continue
        covers.append(
            f'        <li><a href="{e(album["url"])}" target="_blank" rel="noopener" '
            f'title="{e(caption)}" aria-label="{e(caption)}（另開新分頁）">{image}</a></li>'
        )
    if not covers:
        return ""
    layout = "album-grid album-grid--ten" if len(covers) == 10 else "album-grid"
    return f"""
      <figure class="concert-visual" aria-label="曲目專輯封面">
        <ul class="{layout}" role="list">
{chr(10).join(covers)}
        </ul>
      </figure>"""


def build_semester(index):
    sem = SEMESTERS[index]
    root = "../"
    show = sem.get("show") or {}
    program = sem.get("program") or {}
    details_file = program.get("details")
    videos = sem["videos"]
    roles = sem.get("credits_by_role")
    title = "陽明交大爵士期末成果發表"

    date_html = ""
    if date_iso := show.get("date"):
        day = parse(date_iso)
        month_day = f'{day.month:02d}<span>/</span>{day.day:02d}'
        weekday = weekday_line(day)
        date_html = f"""
        <time class="concert-date" datetime="{day.isoformat()}">
          <span class="concert-day">{month_day}</span>
          <span class="concert-weekday">{weekday}</span>
        </time>"""

    facts = [
        fact(heading, show[key])
        for key, heading in (("time", "演出時間"), ("venue", "地點"), ("admission", "入場"))
        if show.get(key)
    ]
    facts_html = f'\n      <dl class="concert-facts">{"".join(facts)}</dl>' if facts else ""
    actions = []
    sections = []
    if program.get("pieces"):
        if details_file:
            details = json.loads((ROOT / "data" / details_file).read_text(encoding="utf-8"))
            sections.append(program_viewer.render(program, details, root, sem["code"]))
        else:
            sections.append(f'<div class="concert-program">{program_block(program)}</div>')
            actions.append('<a class="btn primary" href="#program-h">看曲目 <span aria-hidden="true">↓</span></a>')
    if roles:
        sections.append(credits_block(roles))
        if not details_file:
            actions.append('<a class="btn" href="#credits-h">看演出名單</a>')
    if videos:
        sections.append(f"""<section class="section tight" id="video-h" aria-label="影片">
  <div class="wrap">
    {videos_block(videos, root)}
  </div>
</section>""")
    if query := show.get("map_query"):
        actions.append(ext(map_url(query), "地圖導航", "btn ext"))
    if sem["status"] == "scheduled" and (calendar := calendar_url(sem, title)):
        actions.append(ext(calendar, "加入 Google 日曆", "btn ext"))
    actions_html = f'\n      <nav class="concert-actions" aria-label="演出導覽">{"".join(actions)}</nav>' if actions else ""

    visual = album_collage(program, root, interactive=bool(details_file))
    if not visual and videos and (poster := video_poster(videos[0], root)):
        visual = f"""
      <a class="concert-visual video-frame" href="#video-h" aria-label="前往播放器">
        <img src="{e(poster)}" alt="" decoding="async">
        <span class="play" aria-hidden="true"></span>
      </a>"""

    if sources := sem.get("sources"):
        src_html = "\n".join(
            f'        <li><div>{ext(source["url"], e(source.get("label")))}<small>{e(source.get("publisher"))}</small></div></li>'
            for source in sources
        )
        sections.append(split("資料來源", f'      <ol class="sources">\n{src_html}\n      </ol>', "sources-h"))

    newer = next((term for term in reversed(SEMESTERS[:index]) if has_event_details(term)), None)
    older = next((term for term in SEMESTERS[index + 1:] if has_event_details(term)), None)
    pager_newer = (
        f'<a href="{root}{slug(newer)}/" rel="next"><small>← 較新的學期</small><b>{e(newer["code"])}</b></a>'
        if newer
        else '<span class="empty"></span>'
    )
    pager_older = (
        f'<a href="{root}{slug(older)}/" rel="prev"><small>較早的學期 →</small><b>{e(older["code"])}</b></a>'
        if older
        else f'<a href="{root}#archive"><small>回到列表 →</small><b>歷屆演出</b></a>'
    )

    body = f"""<section class="concert-hero" aria-labelledby="concert-title">
  <div class="wrap concert-layout">
    <div class="concert-copy">
      <div class="concert-kicker">
        <p>{e(SITE['course_zh'])} <span>{e(SITE['teacher'])}教授</span></p>
        {ext(syllabus_url(sem), "課程綱要", "ext")}
      </div>
      <h1 id="concert-title">爵士期末<br>成果發表</h1>
      <p class="concert-term">{term_name(sem)}</p>{date_html}{facts_html}{actions_html}
    </div>{visual}
  </div>
</section>

{chr(10).join(sections)}

<nav class="pager wrap" aria-label="前後學期">
  {pager_newer}
  {pager_older}
</nav>"""

    return page(
        root=root,
        path=f"/{slug(sem)}/",
        title=f"{sem['code']} 期末演出｜{SITE['name']}",
        description=f"陽明交大「{SITE['course_zh']}」{term_name(sem)}（{sem['code']}）期末成果發表。",
        body=body,
        current="current" if sem["code"] == SITE["current"] else "",
        has_program_viewer=bool(details_file),
    )


def build_404():
    body = """<section class="lost">
  <div class="wrap">
    <h1>404</h1>
    <p>找不到這個頁面。</p>
    <div class="actions"><a class="btn primary" href="/#archive">看歷屆演出</a><a class="btn" href="/">回首頁</a></div>
  </div>
</section>"""
    return page(root="/", path="/404.html", title="找不到頁面｜NYCU Jazz", description="找不到這個頁面。", body=body)


# ---------- Jazz Lab ----------

LAB_INPUT = """<div class="lab-input" data-input>
      <span class="qwerty-help">電腦鍵盤：<kbd>A</kbd>–<kbd>'</kbd> 彈白鍵，<kbd>W</kbd> <kbd>E</kbd> <kbd>T</kbd> <kbd>Y</kbd> <kbd>U</kbd> <kbd>O</kbd> <kbd>P</kbd> 彈黑鍵，<kbd>Z</kbd> / <kbd>X</kbd> 換八度（<kbd>A</kbd> 目前是 <span data-octave>C4</span>）</span>
      <button class="btn" type="button" data-midi-connect>連接 MIDI 鍵盤</button>
      <span data-midi-status aria-live="polite"></span>
    </div>"""


def lab_page(*, path, title, description, body, script=None):
    depth = path.strip("/").count("/") + 1
    root = "../" * depth
    data = json.dumps(LAB, ensure_ascii=False).replace("</", "<\\/")
    head = f'\n<link rel="stylesheet" href="{program_asset(root, "lab/lab.css")}">'
    scripts = ""
    if script:
        # 模組之間的 import（例如 "./audio.js"）沒有版本號，瀏覽器會沿用舊快取而載入失敗。
        # 用 import map 把每個模組都對應到帶版本號的網址。
        modules = {
            f"{root}assets/lab/{p.name}": program_asset(root, f"lab/{p.name}")
            for p in sorted((ROOT / "assets" / "lab").glob("*.js"))
        }
        import_map = json.dumps({"imports": modules}, ensure_ascii=False)
        scripts = (
            f'\n<script type="importmap">{import_map}</script>'
            f'\n<script type="application/json" id="lab-data">{data}</script>'
            f'\n<script type="module" src="{program_asset(root, "lab/" + script)}"></script>'
        )
    return page(root=root, path=path, title=f"{title}｜NYCU Jazz Lab", description=description,
                body=body, current="lab", extra_head=head, extra_scripts=scripts)


def build_lab_home():
    intro = (
        '這裡收藏了<a href="https://www.mitchlinmusic.com/">林明學</a>老師在'
        f'{ext("https://timetable.nycu.edu.tw/?r=main/crsoutline&Acy=115&Sem=1&CrsNo=514025&lang=zh-tw", "課堂上")}'
        "傳授的寶貴知識：<br>從基本的觀念與練習，一路到老師私藏的即興絕招。快來試試看，解鎖你的新技能！"
    )
    cards = "\n".join(
        f'      <li><a href="{e(c["slug"])}/"><b>{e(c["title"])}</b><span>{e(c["desc"])}</span><em>開始練習</em></a></li>'
        for c in LAB["cards"]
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
    return lab_page(path="/lab/", title="Jazz Lab", body=body,
                    description="用互動小遊戲練習爵士即興的和弦音階對應與 voicing。")


def build_lab_wip(card):
    ready = "".join(
        f'<a class="btn" href="../{e(c["slug"])}/">{e(c["title"])}</a>'
        for c in LAB["cards"] if not c.get("wip")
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
    return lab_page(path=f"/lab/{card['slug']}/", title=card["title"], body=body,
                    description=f"{card['title']}：施工中。")


def build_lab_rhythm():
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
    return lab_page(path="/lab/rhythm/", title="常用節奏 Pattern", body=body, script="rhythm.js",
                    description="像音樂遊戲一樣，跟著鼓譜練 Bossa nova 的 2-3 clave。")


def build_lab_scales():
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
    return lab_page(path="/lab/scales/", title="和弦配音階", body=body, script="scales.js",
                    description="練習爵士即興時每個和弦該用哪個音階，並跟著伴奏即興。")


def build_lab_voicing():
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
    return lab_page(path="/lab/voicing/", title="Voicing", body=body, script="voicing.js",
                    description="互動學習爵士鋼琴的 2 note、3 note、4 note 與 2 hand 4 note voicing。")


def build_sitemap():
    base = SITE["url"].rstrip("/")
    lab_paths = ["lab/"] + [f"lab/{c['slug']}/" for c in LAB["cards"] if not c.get("wip")]
    paths = [""] + [f"{slug(s)}/" for s in SEMESTERS] + lab_paths
    urls = [f"{base}/{path}" for path in paths]
    items = "\n".join(f"  <url><loc>{u}</loc></url>" for u in urls)
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{items}\n</urlset>\n'


def main():
    codes = [s["code"] for s in SEMESTERS]
    if len(set(codes)) != len(codes):
        raise SystemExit("學期代碼重複")
    for s in SEMESTERS:
        if s["status"] not in STATUSES:
            raise SystemExit(f"{s['code']}：status 必須是 {list(STATUSES)}")
        if s["status"] == "performed" and not s.get("show"):
            raise SystemExit(f"{s['code']}：performed 必須填 show")

    out = {"sitemap.xml": build_sitemap(), "index.html": build_home(), "404.html": build_404()}
    for i, semester in enumerate(SEMESTERS):
        out[f"{slug(semester)}/index.html"] = build_semester(i)
    out["lab/index.html"] = build_lab_home()
    out["lab/scales/index.html"] = build_lab_scales()
    out["lab/voicing/index.html"] = build_lab_voicing()
    out["lab/rhythm/index.html"] = build_lab_rhythm()
    for card in LAB["cards"]:
        if card.get("wip"):
            out[f"lab/{card['slug']}/index.html"] = build_lab_wip(card)
    for rel, text in out.items():
        target = ROOT / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
    (ROOT / ".nojekyll").touch()
    print(f"已產生 {len(out)} 個檔案：{'、'.join(sorted(out))}")


if __name__ == "__main__":
    main()
