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

import lab_pages
import performers
import program_viewer

ROOT = Path(__file__).resolve().parent
DATA = json.loads((ROOT / "data" / "site.json").read_text(encoding="utf-8"))
SITE = DATA["site"]
SEMESTERS = DATA["semesters"]  # 由新到舊
LAB = json.loads((ROOT / "data" / "lab.json").read_text(encoding="utf-8"))

WEEKDAYS = "一二三四五六日"
STATUSES = ("performed", "scheduled", "syllabus")
FONTS = (
    "https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;500;600&family=Noto+Sans+TC:wght@300;400;500&family=Raleway:wght@200;300;400&display=swap"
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


def show_value(show, key):
    value = show.get(key) or ""
    if value and key in show.get("tentative", []):
        return value + "（暫定）"
    return value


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


def course_info(sem):
    meeting = sem.get("class_meeting")
    if not meeting:
        return ""
    link = ext(syllabus_url(sem), e(sem["code"]) + " 官方課綱", "ext")
    return f"""
      <div class="course-info">
        <p>{link} <span>課號 {e(sem["crs_no"])}</span> <span>{sem["credits"]} 學分</span></p>
        <p><span>上課時間　{e(meeting["time"])}</span> <span>{e(meeting["room"])}</span></p>
      </div>"""


def youtube_url(video):
    if not video.get("id"):
        return "https://www.youtube.com/playlist?" + urlencode({"list": video["list"]})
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


def featured_term():
    # 下學期的演出可能在本學期結束前就已排定。
    return min(
        (s for s in SEMESTERS if s["status"] == "scheduled" and s.get("show")),
        key=lambda s: s["show"]["date"],
        default=by_code(SITE["current"]),
    )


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
      {nav(f"{home}{slug(featured_term())}/", "課程", "current")}
      {nav(f"{home}#archive", "歷屆演出", "archive")}
      {nav(f"{home}performers/", "索引", "performers")}
      {nav(f"{home}lab/", "Jazz Lab", "lab")}
    </nav>
  </div>
</header>
<main id="main">
{body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <p><a class="brand" href="{home}" aria-label="{home_name}">NYCU <b>Jazz</b></a><span>由修課學生開發與維護</span></p>
    <nav class="footer-links" aria-label="頁尾導覽">
      <a href="{home}{slug(featured_term())}/">課程</a>
      <a href="{home}#archive">歷屆演出</a>
      <a href="{home}performers/">索引</a>
      <a href="{home}lab/">Jazz Lab</a>
      {ext(repository, "GitHub", "ext")}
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
    if video["type"] == "youtube" and (video_id := video.get("id") or video.get("poster_id")):
        return f"https://i.ytimg.com/vi/{video_id}/maxresdefault.jpg"
    return ""


def video_title(sem, video):
    """來源標題寫法不一，畫面上統一成「全場錄影」或「單曲錄影：曲名」。"""
    if tune := video.get("tune"):
        return f"單曲錄影：{tune}"
    if video.get("list") and not video.get("id"):
        return f"{sem['code']} {video['kind']}（播放清單）"
    return f"{sem['code']} {video['kind']}"


def video_block(sem, video, root):
    title = e(video_title(sem, video))
    poster = video_poster(video, root)
    if video["type"] == "youtube":
        url = youtube_url(video)
        # YouTube 的 videoseries 入口由清單決定起始影片。
        player = f' data-yt="{e(video.get("id") or "videoseries")}"'
        if playlist := video.get("list"):
            player += f' data-list="{e(playlist)}"'
    else:
        url = video["url"]
        player = " data-fb"
    preview = ""
    if poster:
        width, height = (1280, 720) if video["type"] == "youtube" and not video.get("thumbnail") else (1120, 630)
        preview = f"""
    <span class="video-frame">
      <img src="{e(poster)}" alt="" width="{width}" height="{height}" loading="lazy" decoding="async">
      <span class="play" aria-hidden="true"></span>
    </span>"""
    return f"""<a class="video-card" href="{e(url)}" target="_blank" rel="noopener"{player} data-title="{title}" aria-label="播放：{title}">{preview}
    <span class="video-title">{title}</span>
  </a>"""


def videos_block(sem, root):
    videos = sem["videos"]
    two = " two" if len(videos) > 1 else ""
    return f'<div class="videos{two}">\n' + "\n".join(video_block(sem, v, root) for v in videos) + "\n</div>"


def cue_seconds(cue):
    """'約 5:50' -> 350"""
    m = re.search(r"(?:(\d+):)?(\d+):(\d{2})", cue or "")
    return int(m.group(1) or 0) * 3600 + int(m.group(2)) * 60 + int(m.group(3)) if m else None


def term_performers(sem):
    return [name for name, terms in performers.collect(SEMESTERS).items() if sem["code"] in terms]


def has_event_details(sem):
    return bool(
        sem.get("show")
        or (sem.get("program") or {}).get("pieces")
        or sem["videos"]
        or sem.get("credits_by_role")
    )


# ---------- 首頁 ----------

def show_line(sem):
    show = sem.get("show")
    if not show:
        return '<span class="show-venue">確切日期未記錄</span>'
    time = f' <span>{e(show_value(show, "time"))}</span>' if show.get("time") else ""
    venue = f'<span class="show-venue">{e(show_value(show, "venue"))}</span>' if show.get("venue") else ""
    return (f'<span class="show-date"><time datetime="{e(show["date"])}">{fmt_date(show["date"])}</time>{time}</span>{venue}')


def archive_row(sem, root):
    pieces = (sem.get("program") or {}).get("pieces", [])
    count = f"・{len(pieces)} 首曲目" if pieces else ""
    return f"""    <li class="show-row">
      {videos_block(sem, root) if sem["videos"] else '<div class="videos"></div>'}
      <a class="show-info" href="{slug(sem)}/">
        <strong>{performers.season(sem["code"]).replace(" 年", " ")}<small>{e(sem["code"])}{count}</small></strong>
        <span class="show-when">{show_line(sem)}</span>
        <span class="show-more"><span class="visually-hidden">{e(sem["code"])} 場次資訊</span><span aria-hidden="true">→</span></span>
      </a>
    </li>"""


def latest_show(sem, root):
    show = sem["show"]
    photo = sem.get("photo")
    image = root + photo["share"] if photo else (video_poster(sem["videos"][0], root) if sem["videos"] else "")
    picture = ""
    if image:
        picture = (f'<a class="latest-photo" href="{slug(sem)}/"><img src="{e(image)}" width="1200" height="630" '
                   f'alt="{e(photo["alt"] if photo else sem["code"] + " 演出畫面")}"></a>')
    pieces = (sem.get("program") or {}).get("pieces", [])
    counts = [f"{len(pieces)} 首曲目"] if pieces else []
    if people := term_performers(sem):
        counts.append(f"{len(people)} 位演出者")
    watch = f'<a class="btn" href="{slug(sem)}/#video-h">看演出錄影</a>' if sem["videos"] else ""
    program = f'<a class="btn primary" href="{slug(sem)}/#program-h">看曲目與演出者 <span aria-hidden="true">→</span></a>' if pieces else ""
    return f"""<article class="latest" id="latest" aria-labelledby="latest-h">
  <div class="latest-layout">
    {picture}
    <div class="latest-copy">
      <p class="label">最近一場</p>
      <h3 id="latest-h"><span>{e(sem["code"])}</span> 期末成果發表</h3>
      <p class="latest-when">{show_line(sem)}</p>
      <p class="latest-counts">{"・".join(counts)}</p>
      <div class="actions">{program}{watch}</div>
    </div>
  </div>
</article>"""


def build_home():
    root = ""
    event = featured_term()
    show = event.get("show") or {}
    event_date = ""
    if show:
        day = parse(show["date"])
        event_date = f"""
      <time class="event-date" datetime="{day.isoformat()}">
        <span class="event-day">{day.month:02d}<span>/</span>{day.day:02d}</span>
        <span class="event-weekday">{weekday_line(day)}</span>
      </time>"""
    time = e(show_value(show, "time") or "時間待公布")
    venue = e(show_value(show, "venue") or "地點待公布")
    if query := show.get("map_query"):
        venue = ext(map_url(query), venue, "ext event-map")
    admission = ""
    if event["status"] == "scheduled":
        admission = f'<span>入場：{e(show["admission"])}</span>' if show.get("admission") else "<span>入場方式待公布</span>"
    event_label = "下一場演出" if event["status"] == "scheduled" else "本學期演出"
    program = event.get("program", {}).get("pieces", [])
    primary_url = f"{slug(event)}/"
    primary_label = "看演出資訊"
    if program:
        primary_url += "#program-h"
        has_credits = event.get("credits_by_role") or any(isinstance(piece, dict) and piece.get("performers") for piece in program)
        primary_label = "看曲目與演出者" if has_credits else "看曲目"
    elif event.get("course"):
        primary_label = f"看 {event['code']} 課程"
    calendar = calendar_url(event, "陽明交大爵士期末成果發表") if event["status"] == "scheduled" else ""
    calendar = ext(calendar, "加入日曆", "btn ext") if calendar else ""
    latest_term = by_code(SITE["latest_show"])
    past = [s for s in SEMESTERS if s["status"] != "scheduled"]
    archive = "\n".join(archive_row(s, root) for s in past if has_event_details(s) and s is not latest_term)
    bare = "".join(f'<li><a href="{slug(s)}/">{performers.season(s["code"]).replace(" 年", " ")}<small>{e(s["code"])}</small></a></li>' for s in past if not has_event_details(s))
    bare = f"""
    <div class="bare-terms">
      <p>這幾個學期只找到課綱，沒有公開的曲目或錄影。</p>
      <ul>{bare}</ul>
    </div>""" if bare else ""

    teacher_link = ext(SITE["teacher_url"], e(SITE["teacher"]))
    intro = (
        f"2020 年春季，音樂研究所的{teacher_link}老師開了《{e(SITE['course_zh'])}》。"
        "在工程五館 EE115，同學從搖擺節奏和爵士和聲入手，學著用自己的樂器跟別人一起即興。"
        "到了學期後段，大家分組挑自己想演的爵士標準曲，準備期末上台。"
    )
    labs = "\n".join(
        f'<li><a href="lab/{e(c["slug"])}/"><b>{e(c["title"])}<small>{e(c.get("status", ""))}</small></b></a></li>'
        for c in LAB["cards"] if not c.get("wip")
    )
    latest = latest_show(latest_term, root)

    body = f"""<section class="hero" id="now" aria-labelledby="now-h">
  <div class="wrap hero-layout">
    <div class="hero-copy">
      <h1 id="now-h" lang="en">NYCU <span>Jazz</span></h1>
      <p class="tagline">誰說陽明交大<span>沒有爵士樂？</span></p>
      <p class="lede">《{e(SITE["course_zh"])}》的課程資訊與歷屆期末演出。</p>
    </div>
    <div class="hero-event">
      <p class="label">{event_label}</p>
      <h2 class="event-title">{e(event["code"])} 爵士期末成果發表</h2>{event_date}
      <p class="event-details"><strong>{time}</strong>{venue}{admission}</p>
      <div class="event-actions"><a class="btn primary" href="{primary_url}">{primary_label} <span aria-hidden="true">→</span></a>{calendar}</div>
    </div>
  </div>
</section>

<section class="section" id="archive" aria-labelledby="archive-h">
  <div class="wrap">
    <div class="section-head archive-head">
      <h2 id="archive-h">歷屆演出</h2>
      <form class="find" action="performers/" role="search" hidden>
        <input type="search" name="q" aria-label="搜尋曲名、姓名或樂器" placeholder="曲名、姓名或樂器" autocomplete="off">
        <button class="btn" type="submit">搜尋</button>
      </form>
    </div>
    {latest}
    <ul class="archive">
{archive}
    </ul>{bare}
  </div>
</section>

<section class="section about" aria-labelledby="intro-h">
  <div class="wrap about-layout">
    <div>
      <h2 id="intro-h">這門課在做什麼</h2>
      <p>{intro}</p>
      {course_info(event)}
      <div class="actions"><a class="btn" href="{slug(event)}/">{e(event["code"])} 課程頁 <span aria-hidden="true">→</span></a></div>
    </div>
    <div>
      <h2><a href="lab/">Jazz Lab</a></h2>
      <p>把課堂上的節奏、和聲與音階做成可以直接彈、直接打的練習。</p>
      <ul class="lab-links">
{labs}
      </ul>
    </div>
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

def photo_meta(photo):
    if not photo:
        return ""
    url = SITE["url"].rstrip("/") + "/" + photo["share"]
    return f"""
<meta property="og:image" content="{e(url)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{e(photo['alt'])}">"""


def fact(label, value):
    return f'<div class="fact"><dt>{e(label)}</dt><dd>{e(value)}</dd></div>'


def split(heading, inner, hid):
    return f"""<section class="section tight" aria-labelledby="{hid}">
  <div class="wrap split">
    <h2 id="{hid}">{heading}</h2>
    <div>
{inner}
    </div>
  </div>
</section>"""


def performer_credit(performer):
    if isinstance(performer, str):
        return performers.link(performer)
    instrument = performer["instrument"]
    return performers.link(performer["name"]) + f" <small>{e(instrument)}</small>"


def program_list(sem, root, details=None):
    """曲目表。能對應到錄影的曲目可以在同一頁播放，沒有 JavaScript 時照常開啟來源。"""
    program = sem["program"]
    ordered = program.get("ordered", False)
    recording = sem["videos"][0] if sem["videos"] else {}
    rows = []
    for number, piece in enumerate(program["pieces"], start=1):
        if isinstance(piece, str):
            piece = {"title": piece}
        cue = piece.get("cue", "")
        start = cue_seconds(cue)
        url = piece.get("url") or (recording.get("url") if start is not None else None)
        slug = performers.piece_id(program, number, piece)
        info = details[slug] if details else {}
        title = f'<span class="piece-title latin">{e(piece["title"])}</span>'
        if composer := info.get("composer"):
            title = f'<span class="piece-name">{title}<small class="latin">{e(composer)}</small></span>'
        number_html = f'<span class="piece-number" aria-hidden="true">{number:02d}</span>' if ordered else ""
        if url:
            data = f' data-start="{start}"' if start is not None else ""
            if (video := re.search(r"[?&]v=([\w-]{11})", url)) and video.group(1) != recording.get("id"):
                data += f' data-video="{video.group(1)}"'
                if not recording.get("id") and recording.get("list"):
                    data += f' data-list="{e(recording["list"])}"'  # 播完接著播下一首
            content = f'<span class="visually-hidden">{title} · 播放</span>' if details else (
                f'{number_html}{title}<span class="visually-hidden">播放</span>'
            )
            head = (f'<a class="piece-head" href="{e(url)}" target="_blank" rel="noopener" data-piece{data}>'
                    f'{content}</a>')
        else:
            head = "" if details else f'<div class="piece-head">{number_html}{title}</div>'
        if details:
            head = program_viewer.card_heading(slug, piece, root, number_html, title, head)
        lineup = ""
        if names := piece.get("performers"):
            instruments = "、".join(dict.fromkeys(entry["instrument"] for entry in names if isinstance(entry, dict)))
            summary = f' data-summary="{e(instruments)}"' if instruments else ""
            lineup = f'<p class="piece-performers"{summary}>{"".join(f"<span>{performer_credit(name)}</span>" for name in names)}'
            lineup += '<span class="piece-note">＋輪流即興</span></p>' if info.get("rotating_improvisers") else "</p>"
        rows.append(f'        <li id="{slug}">{head}{lineup}</li>')
    tag = "ol" if ordered else "ul"
    html = f'<{tag} class="pieces{" ordered" if ordered else ""}" role="list">\n' + "\n".join(rows) + f"\n      </{tag}>"
    if source := program.get("source"):
        html += f'\n      <p class="footnote">曲目來源：{ext(source["url"], e(source.get("label")), "ext")}</p>'
    return html


def credit_list(sem):
    rows = "\n".join(
        f'<div class="credit-row"><dt>{e(role)}</dt><dd>'
        + "".join(f'<span>{e(name) if role in ("指導", "助教") else performers.link(name)}</span>' for name in names)
        + "</dd></div>"
        for role, names in sem["credits_by_role"].items()
    )
    return f'<dl class="credit-list">\n{rows}\n      </dl>'


def photo_figure(sem, root):
    photo = sem["photo"]
    return f"""<figure class="group-photo concert-visual" id="group-photo">
        <a href="{root}{e(photo['src'])}"><img src="{root}{e(photo['src'])}" width="2000" height="1500" alt="{e(photo['alt'])}" decoding="async"></a>
        <figcaption>{e(sem["code"])} 演出合照，點圖看原尺寸</figcaption>
      </figure>"""


def stage(sem, root, details=None):
    """一場演出的錄影、曲目和名單。寬螢幕左欄放錄影與名單，右欄放曲目。"""
    videos = sem["videos"]
    pieces = (sem.get("program") or {}).get("pieces") or []
    player = ""
    if videos:
        notes = []
        if pieces and all(isinstance(piece, dict) and "watch?v=" in piece.get("url", "") and "&t=" not in piece["url"] for piece in pieces):
            if not details:
                notes.append("每首各有一段錄影，點曲目播放。")
        elif any(isinstance(piece, dict) and piece.get("cue") for piece in pieces):
            notes.append("點曲目，從那一首開始播放。")
        if publisher := videos[0].get("publisher"):
            notes.append(f"錄影：{e(publisher)}")
        player = f"""<div class="stage-player" id="video-h" data-stage>
      {videos_block(sem, root)}
      <p class="stage-now" role="status"></p>
      <p class="stage-source">{" ".join(notes)}</p>
    </div>"""
    setlist = f"""<div class="stage-set">
      <h2 id="program-h">演出曲目</h2>
      {program_list(sem, root, details)}
    </div>""" if pieces else ""
    if details:
        # 有曲譜的場次沿用專輯卡片。曲目、名單和錄影各自獨立成區。
        blocks = [f"""<section class="concert-program program-preview" id="stage" aria-labelledby="program-h">
  <div class="wrap">{setlist}</div>
</section>"""]
        if sem.get("credits_by_role"):
            blocks.append(split("演出名單", credit_list(sem), "credits-h"))
        if player:
            blocks.append(f"""<section class="section tight concert-recording" aria-labelledby="recording-h">
  <div class="wrap">
    <h2 id="recording-h">演出錄影</h2>
    {player}
  </div>
</section>""")
        return "\n".join(blocks)
    aside = ""
    if sem.get("credits_by_role"):
        aside = f"""<section class="stage-aside" aria-labelledby="credits-h">
      <h2 id="credits-h">演出名單</h2>
      {credit_list(sem)}
    </section>"""
    aside += album_wall(sem.get("program") or {}, root)
    label = 'aria-labelledby="program-h"' if pieces else 'aria-label="演出錄影"'
    return f"""<section class="concert-program" id="stage" {label}>
  <div class="wrap stage">
    <div class="stage-side">
    {player}
    {aside}
    </div>
    {setlist}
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
    details = f"{SITE['url'].rstrip('/')}/{slug(sem)}/"
    if show.get("tentative"):
        title += "（暫定）"
        details = f"演出時間：{show_value(show, 'time')}\n地點：{show_value(show, 'venue')}\n{details}"
    return "https://calendar.google.com/calendar/render?" + urlencode({
        "action": "TEMPLATE",
        "text": title,
        "dates": dates,
        "ctz": "Asia/Taipei",
        "location": show.get("venue") or "",
        "details": details,
    })


def album_wall(program, root, interactive=False):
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
    if interactive:
        layout = "album-grid album-grid--ten" if len(covers) == 10 else "album-grid"
        return f"""<figure class="concert-visual" aria-label="曲目專輯封面">
        <ul class="{layout}" role="list">
{chr(10).join(covers)}
        </ul>
      </figure>"""
    return f"""
      <section class="stage-aside" aria-labelledby="albums-h">
        <h2 id="albums-h">這些曲子的經典錄音</h2>
        <ul class="album-grid" role="list">
{chr(10).join(covers)}
        </ul>
      </section>"""


def course_sections(sem, root):
    course = json.loads((ROOT / "data" / sem["course"]).read_text(encoding="utf-8"))
    preparation = "\n".join(fact(label, text) for label, text in course["preparation"])
    grading = "\n".join(
        f'<div class="fact" style="--weight:{weight}%"><dt>{e(label)}</dt><dd>{weight}%</dd></div>' for label, weight in course["grading"]
    )
    labs = {c["slug"] for c in LAB["cards"] if not c.get("wip")}
    rows = []
    for step in course["schedule"]:
        practice = ""
        if lab := step.get("lab"):
            if lab not in labs:
                raise ValueError(f"找不到練習：{lab}")
            practice = f'<a href="{root}lab/{lab}/">Jazz Lab · {e(step["practice"])} →</a>'
        text = f'<p>{e(step["text"])}</p>' if step.get("text") else ""
        rows.append(f"""<li><span>第 {e(step['weeks'])} 週</span>
          <div><h3>{e(step['title'])}</h3>{text}{practice}</div></li>""")
    sections = [f"""<section class="section tight course-basics" id="prepare" aria-labelledby="prepare-h">
  <div class="wrap">
    <div><h2 id="prepare-h">選課前的準備</h2><dl>{preparation}</dl></div>
    <div><h2>評分方式</h2><dl class="grading">{grading}</dl></div>
  </div>
</section>""", f"""<section class="section tight" aria-labelledby="schedule-h">
  <div class="wrap">
    <h2 class="block-title" id="schedule-h">課程進度</h2>
    <ol class="course-plan">{chr(10).join(rows)}</ol>
  </div>
</section>"""]
    if previous := course.get("previous"):
        past = by_code(previous)
        photo = past["photo"]
        sections.append(f"""<section class="section tight" aria-labelledby="previous-h">
  <div class="wrap">
    <div class="section-head archive-head">
      <h2 id="previous-h">上屆演出 · {e(previous)}</h2>
      <a href="{root}{slug(past)}/#program-h">看曲目與演出者 →</a>
    </div>
    <a href="{root}{slug(past)}/"><img src="{root}{e(photo['share'])}" width="1200" height="630" loading="lazy" alt="{e(photo['alt'])}"></a>
  </div>
</section>""")
    return "\n".join(sections)


def build_semester(index):
    sem = SEMESTERS[index]
    root = "../"
    show = sem.get("show") or {}
    program = sem.get("program") or {}
    details_file = program.get("details")
    videos = sem["videos"]
    roles = sem.get("credits_by_role")
    title = "陽明交大爵士期末成果發表"

    date_html = f'\n        <p class="concert-season">{performers.season(sem["code"])}<small>確切日期未記錄</small></p>' if has_event_details(sem) else ""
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
        fact(heading, show_value(show, key))
        for key, heading in (("time", "演出時間"), ("venue", "地點"), ("admission", "入場"))
        if show.get(key)
    ]
    if sem["status"] == "scheduled" and not show.get("admission"):
        facts.append(fact("入場", "方式待公布"))
    facts_html = f'\n      <dl class="concert-facts">{"".join(facts)}</dl>' if facts else ""
    actions = []
    sections = []
    pieces = program.get("pieces")
    details = json.loads((ROOT / "data" / details_file).read_text(encoding="utf-8")) if details_file else None
    if details:
        actions.append('<a class="btn primary" href="#program-h">看曲目 <span aria-hidden="true">↓</span></a>')
        if videos:
            actions.append('<a class="btn" href="#video-h">看錄影 <span aria-hidden="true">↓</span></a>')
        if sem.get("photo"):
            actions.append('<a class="btn" href="#group-photo">看合照 <span aria-hidden="true">↓</span></a>')
    elif pieces:
        actions.append(f'<a class="btn primary" href="#{"stage" if videos else "program-h"}">{"看曲目與錄影" if videos else "看曲目"} <span aria-hidden="true">↓</span></a>')
    if pieces or videos:
        sections.append(stage(sem, root, details))
    if details:
        sections.append(program_viewer.render(program, details, root, sem["code"]))
    photo = sem.get("photo")
    if roles and not details:
        actions.append('<a class="btn" href="#credits-h">看演出名單 <span aria-hidden="true">↓</span></a>')
    if sem["status"] == "scheduled" and (query := show.get("map_query")):
        actions.append(ext(map_url(query), "地圖導航", "btn ext"))
    if sem["status"] == "scheduled" and (calendar := calendar_url(sem, title)):
        actions.append(ext(calendar, "加入 Google 日曆", "btn ext"))
    recorded = has_event_details(sem)
    if not recorded:
        actions.append(ext(syllabus_url(sem), f"{e(sem['code'])} 官方課綱", "btn primary ext"))
    actions_html = f'\n      <nav class="concert-actions" aria-label="本頁導覽">{"".join(actions)}</nav>' if actions else ""
    visual = photo_figure(sem, root) if photo else ""
    if details and photo:
        sections.append(f'<div class="wrap concert-photo">{visual}</div>')

    if sources := sem.get("sources"):
        src_html = "\n".join(
            f'        <li><div>{ext(source["url"], e(source.get("label")))}<small>{e(source.get("publisher"))}</small></div></li>'
            for source in sources
        )
        sections.append(split("資料來源", f'      <ol class="sources">\n{src_html}\n      </ol>', "sources-h"))

    # 演出頁只在有演出紀錄的學期之間切換，只有課綱的學期依序走。
    def listed(term):
        return not recorded or has_event_details(term)
    newer = next((term for term in reversed(SEMESTERS[:index]) if listed(term)), None)
    older = next((term for term in SEMESTERS[index + 1:] if listed(term)), None)
    unit = "的演出" if recorded else "一學期"
    pager_newer = (
        f'<a class="newer" href="{root}{slug(newer)}/" rel="next"><small>← 較新{unit}</small><b>{e(newer["code"])}</b></a>' if newer else ""
    )
    pager_older = (
        f'<a class="older" href="{root}{slug(older)}/" rel="prev"><small>較早{unit} →</small><b>{e(older["code"])}</b></a>' if older else ""
    )

    info = course_info(sem)
    course_page = sem.get("course") and sem["status"] == "scheduled" and not program.get("pieces")
    if course_page:
        hero = f"""<section class="concert-hero" aria-labelledby="concert-title">
  <div class="wrap course-hero">
    <div>
      <p class="course-term">{e(sem['code'])}　{term_name(sem)}　·　{e(SITE["teacher"])}教授</p>
      <h1 id="concert-title">{e(SITE["course_zh"]).replace("、", "、<br>")}</h1>{info}
      <nav class="course-links" aria-label="課程導覽"><a class="btn" href="#prepare">選課與評分 <span aria-hidden="true">↓</span></a><a class="btn" href="#schedule-h">課程進度 <span aria-hidden="true">↓</span></a></nav>
    </div>
    <div class="course-show">
      <h2>爵士期末成果發表</h2>{date_html}{facts_html}{actions_html}
    </div>
  </div>
</section>"""
        sections.insert(0, course_sections(sem, root))
    elif details:
        hero = f"""<section class="concert-hero album-hero" aria-labelledby="concert-title">
  <div class="wrap concert-layout">
    <div class="concert-copy">
      <div class="concert-kicker">
        <p>{e(SITE['course_zh'])} <span>{e(SITE['teacher'])}教授</span></p>
        {ext(syllabus_url(sem), "課程綱要", "ext")}
      </div>
      <h1 id="concert-title">爵士期末<br>成果發表</h1>
      <p class="concert-term">{term_name(sem)}</p>{date_html}{facts_html}{actions_html}
    </div>
    {album_wall(program, root, interactive=True)}
  </div>
</section>"""
    else:
        syllabus_link = ext(syllabus_url(sem), "官方課綱", "ext") if recorded and not info else ""
        note = "" if recorded else '<p class="concert-note">這學期沒有找到公開的曲目、名單或錄影，目前只留下課綱。</p>'
        heading = "期末成果發表" if recorded else "課程紀錄"
        hero = f"""<section class="concert-hero{'' if visual else ' compact'}" aria-labelledby="concert-title">
  <div class="wrap concert-layout">
    <div class="concert-copy">
      <h1 id="concert-title"><span>{e(sem['code'])}</span> {heading}</h1>
      <p class="concert-kicker">{term_name(sem)}<span>{e(SITE['course_zh'])}</span><span>{e(SITE['teacher'])}教授</span>{syllabus_link}</p>{info}{note}
    </div>
    <div class="concert-when">{date_html}{facts_html}{actions_html}
    </div>{visual}
  </div>
</section>"""

    body = f"""{hero}

{chr(10).join(sections)}

<nav class="pager" aria-label="前後學期">
  <div class="wrap">
    {pager_newer}
    <a class="all" href="{root}#archive">所有歷屆演出</a>
    {pager_older}
  </div>
</nav>"""

    return page(
        root=root,
        path=f"/{slug(sem)}/",
        title=f"{sem['code']} {SITE['course_zh']}｜{SITE['name']}" if course_page else f"{sem['code']} {'期末演出' if recorded else '課程紀錄'}｜{SITE['name']}",
        description=f"陽明交大「{SITE['course_zh']}」{term_name(sem)}（{sem['code']}）" + (
            "選課準備、評分方式、課程進度與期末成果發表。" if course_page
            else "期末成果發表。" if recorded else "的課程紀錄，目前只留下課綱。"
        ),
        body=body,
        current="current" if sem["code"] == featured_term()["code"] else "archive",
        has_program_viewer=bool(details_file),
        extra_head=photo_meta(sem.get("photo")),
    )


def build_404():
    body = """<section class="lost">
  <div class="wrap">
    <p class="lost-code" aria-hidden="true">404</p>
    <h1>找不到這個頁面</h1>
    <p>網址可能打錯了，或頁面已經搬走。從這裡繼續：</p>
    <div class="actions"><a class="btn primary" href="/">回首頁</a><a class="btn" href="/#archive">歷屆演出</a><a class="btn" href="/performers/">找曲目或演出者</a><a class="btn" href="/lab/">Jazz Lab</a></div>
  </div>
</section>"""
    return page(root="/", path="/404.html", title="找不到頁面｜NYCU Jazz", description="找不到這個頁面。", body=body)


# ---------- Jazz Lab ----------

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


def build_sitemap():
    base = SITE["url"].rstrip("/")
    lab_paths = ["lab/"] + [f"lab/{c['slug']}/" for c in LAB["cards"] if not c.get("wip")]
    paths = ["", "performers/"] + [f"{slug(s)}/" for s in SEMESTERS] + lab_paths
    urls = [f"{base}/{path}" for path in paths]
    items = "\n".join(f"  <url><loc>{u}</loc></url>" for u in urls)
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{items}\n</urlset>\n'


def main():
    codes = [s["code"] for s in SEMESTERS]
    if len(set(codes)) != len(codes):
        raise SystemExit("學期代碼重複")
    for s in SEMESTERS:
        if photo := s.get("photo"):
            if s["status"] != "performed" or not photo.get("alt"):
                raise SystemExit(f"{s['code']}：合照需要已演出的場次和替代文字")
            for key in ("src", "share"):
                if not (ROOT / photo[key]).is_file():
                    raise SystemExit(f"{s['code']}：找不到 {photo[key]}")
        if s["status"] not in STATUSES:
            raise SystemExit(f"{s['code']}：status 必須是 {list(STATUSES)}")
        if s["status"] == "performed" and not s.get("show"):
            raise SystemExit(f"{s['code']}：performed 必須填 show")

    out = {"sitemap.xml": build_sitemap(), "index.html": build_home(), "404.html": build_404()}
    for i, semester in enumerate(SEMESTERS):
        out[f"{slug(semester)}/index.html"] = build_semester(i)
    out["performers/index.html"] = page(
        root="../", path="/performers/", title=f"曲目與演出者｜{SITE['name']}",
        description="依曲名、姓名或樂器查詢陽明交大爵士課程歷屆演出。", body=performers.render(SEMESTERS), current="performers",
    )
    out["lab/index.html"] = lab_page(
        path="/lab/", title="Jazz Lab", body=lab_pages.home(LAB, ext),
        description="用互動練習打 Bossa Nova 節奏、選和弦音階、彈 voicing。",
    )
    for name, title, body, description in (
        ("scales", "和弦配音階", lab_pages.scales(), "練習爵士即興時每個和弦該用哪個音階，並跟著伴奏即興。"),
        ("voicing", "和弦配置（voicing）", lab_pages.voicing(), "互動學習爵士鋼琴的 2 note、3 note、4 note 與 2 hand 4 note voicing。"),
        ("rhythm", "Bossa Nova 節奏", lab_pages.rhythm(), "像音樂遊戲一樣，跟著鼓譜練 Bossa nova 的 2-3 clave。"),
    ):
        out[f"lab/{name}/index.html"] = lab_page(
            path=f"/lab/{name}/", title=title, body=body, description=description, script=f"{name}.js",
        )
    for card in LAB["cards"]:
        if card.get("wip"):
            out[f"lab/{card['slug']}/index.html"] = lab_page(
                path=f"/lab/{card['slug']}/", title=card["title"], body=lab_pages.wip(card, LAB),
                description=f"{card['title']}：施工中。",
            )
    for rel, text in out.items():
        target = ROOT / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
    (ROOT / ".nojekyll").touch()
    print(f"已產生 {len(out)} 個檔案：{'、'.join(sorted(out))}")


if __name__ == "__main__":
    main()
