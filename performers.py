"""依節目表中的原始姓名彙整演出紀錄。"""
import re
from html import escape
from pathlib import Path
from urllib.parse import quote


def profile_id(name):
    return "p-" + name.replace(" ", "-")


def link(name, root="../"):
    return f'<a class="musician" href="{root}performers/#{quote(profile_id(name), safe="")}">{escape(name)}</a>'


def piece_id(program, number, piece):
    if program.get("details"):
        return Path(piece["album"]["cover"]).stem
    return f"piece-{number}"


def season(code):
    """'111B' -> '2023 年春季'。A 是上學期（秋），B 是下學期（春）。"""
    year = int(code[:3]) + 1911
    return f"{year} 年秋季" if code[3] == "A" else f"{year + 1} 年春季"


def piece_link(sem, number, piece):
    """回到當期節目表的那一首；有錄影的直接播放。"""
    program = sem["program"]
    playable = piece.get("url") or (piece.get("cue") and sem["videos"])
    return f"../{sem['code'].lower()}/{'?play=1' if playable else ''}#{piece_id(program, number, piece)}", bool(playable)




def collect_tunes(semesters):
    tunes = {}
    for sem in semesters:
        for number, piece in enumerate((sem.get("program") or {}).get("pieces", []), 1):
            if isinstance(piece, str):
                piece = {"title": piece}
            names = [entry if isinstance(entry, str) else entry["name"] for entry in piece.get("performers", [])]
            tune = tunes.setdefault(piece["title"], {"title": piece["title"], "listed": set(), "versions": []})
            tune["listed"].add(piece.get("listed_as", ""))
            tune["versions"].append((sem["code"], number, *piece_link(sem, number, piece), names))
    return sorted(tunes.values(), key=lambda tune: re.sub(r"^the ", "", tune["title"].lower()))


def tune_item(tune):
    versions = []
    codes = [version[0] for version in tune["versions"]]
    for code, number, url, playable, names in tune["versions"]:
        # 同一屆演了兩次時，標出是第幾首
        turn = f"<em>第 {number} 首</em>" if codes.count(code) > 1 else ""
        mark = '<span class="visually-hidden">播放</span>' if playable else ""
        recorded = ' class="has-video"' if playable else ""
        people = f"<span>{escape('、'.join(names))}</span>" if names else "<span>未註明演出者</span>"
        versions.append(f'<li data-term="{escape(code)}"><a href="{url}"{recorded}><b>{escape(code)}</b>{turn}{people}{mark}</a></li>')
    # 節目單上的寫法也找得到
    search = " ".join([tune["title"], *sorted(tune["listed"])]).strip().lower()
    return (f'<li data-title="{escape(search)}"><h3 class="latin">{escape(tune["title"])}</h3>'
            f'<ul>{"".join(versions)}</ul></li>')


def collect(semesters):
    index = {}
    for sem in semesters:
        code = sem["code"]
        program = sem.get("program") or {}
        for number, piece in enumerate(program.get("pieces", []), 1):
            if isinstance(piece, str):
                continue
            for entry in piece.get("performers", []):
                name = entry if isinstance(entry, str) else entry["name"]
                instrument = "" if isinstance(entry, str) else entry["instrument"]
                tracks = index.setdefault(name, {}).setdefault(code, [])
                tracks.append((*piece_link(sem, number, piece), piece["title"], instrument))
        # 整場名單不能用來推斷個別曲目的演出者。
        for role, names in sem.get("credits_by_role", {}).items():
            if role not in ("指導", "助教"):
                for name in names:
                    index.setdefault(name, {}).setdefault(code, [])
    return index


def name_item(name, terms, code):
    tracks = terms[code]
    instruments = list(dict.fromkeys(instrument for *_, instrument in tracks if instrument))
    detail = "、".join(instruments) or (f"{len(tracks)} 首" if tracks else "")
    others = [other for other in terms if other != code]
    if others:
        detail = "，".join(filter(None, [detail, "也在 " + "、".join(others)]))
    found = escape("|".join(f"{title}\t{instrument}" for *_, title, instrument in tracks))
    summary = "、".join(terms) + (f"・{count} 首" if (count := sum(map(len, terms.values()))) else "")
    return (f'<li data-name="{escape(name.lower())}" data-summary="{escape(summary)}" data-tracks="{found}"><a href="#{quote(profile_id(name), safe="")}">'
            f'<b>{escape(name)}</b><small>{escape(detail)}</small></a></li>')


def render(semesters):
    index = collect(semesters)
    if len({profile_id(name) for name in index}) != len(index):
        raise ValueError("演出者索引的連結重複")
    dates = {sem["code"]: (sem.get("show") or {}).get("date") for sem in semesters}
    profiles = []
    for name, terms in sorted(index.items()):
        groups = []
        for code, tracks in terms.items():
            url = f"../{code.lower()}/"
            songs = []
            for link_url, playable, title, instrument in tracks:
                mark = '<span class="visually-hidden">播放</span>' if playable else ""
                recorded = ' class="has-video"' if playable else ""
                part = f"<small>{escape(instrument)}</small>" if instrument else ""
                songs.append(f'<li><a href="{link_url}"{recorded}><span class="latin">{escape(title)}</span>{part}{mark}</a></li>')
            if not songs:
                songs.append(f'<li><a href="{url}#credits-h">列在整場名單，未註明曲目</a></li>')
            day = f'<time datetime="{dates[code]}">{dates[code].replace("-", "/")}</time>' if dates[code] else ""
            groups.append(f'<div><h3><a href="{url}">{escape(code)}</a>{day}</h3><ul>{"".join(songs)}</ul></div>')
        profiles.append(f"""<section id="{escape(profile_id(name))}" tabindex="-1" class="profile" aria-label="{escape(name)}的演出紀錄">
  <h2>{escape(name)}</h2>
  {"".join(groups)}
  <a class="back-to-names" href="#names">← 回到姓名列表</a>
</section>""")
    again = "".join(
        f'<li><a href="#{quote(profile_id(name), safe="")}">{escape(name)}<small>{escape("、".join(terms))}</small></a></li>'
        for name, terms in sorted(index.items(), key=lambda item: -len(item[1])) if len(terms) > 1
    )
    again = f"<p>演過兩屆以上</p><ul>{again}</ul>" if again else ""
    with_instruments = [sem["code"] for sem in semesters
                        if any(t[-1] for terms in index.values() for t in terms.get(sem["code"], []))]
    groups = []
    filters = []
    choices = []
    for code in [sem["code"] for sem in semesters]:
        members = [(name, terms) for name, terms in index.items() if code in terms]
        if not members:
            continue
        filters.append(f'<button type="button" data-term="{escape(code)}" aria-pressed="false">{escape(code)}<small>{season(code)}</small></button>')
        choices.append(f'<option value="{escape(code)}">{escape(code)}　{season(code)}</option>')
        items = "".join(name_item(name, terms, code) for name, terms in members)
        groups.append(f'''<section class="term-group" data-term="{escape(code)}" aria-labelledby="term-{escape(code)}">
        <h3 id="term-{escape(code)}">{escape(code)} <small><span>{len(members)} 位</span>・{season(code)}</small></h3>
        <ul class="name-list">{items}</ul>
      </section>''')
    tunes = collect_tunes(semesters)
    return f"""<div class="wrap roster">
  <h1>曲目與演出者</h1>
  <form class="roster-search" role="search" hidden>
    <input type="search" name="q" aria-label="搜尋曲名、姓名或樂器" placeholder="曲名、姓名或樂器" autocomplete="off">
  </form>
  <div class="roster-tools" data-instrument-terms="{escape("、".join(with_instruments))}" hidden>
    <div class="view-switch" role="group" aria-label="索引">
      <button type="button" data-view="tunes" aria-pressed="true">曲目 <small>{len(tunes)}</small></button>
      <button type="button" data-view="people" aria-pressed="false">演出者 <small>{len(index)}</small></button>
    </div>
    <div class="term-filter" role="group" aria-label="依學期篩選"><button type="button" data-term="" aria-pressed="true">全部</button>{"".join(filters)}</div>
    <label class="term-select">學期<select><option value="">全部</option>{"".join(choices)}</select></label>
    <p role="status"></p>
  </div>
  <section id="tunes" aria-labelledby="tunes-h">
    <h2 id="tunes-h">曲目</h2>
    <div class="tune-key" hidden>
      <p>有底線的學期有錄影，點了直接播放</p>
      <button type="button">列出演出者</button>
    </div>
    <ul class="tune-list">
{chr(10).join(tune_item(tune) for tune in tunes)}
    </ul>
  </section>
  <section id="people" aria-labelledby="names-h">
    <h2 id="names-h">演出者</h2>
    <div class="roster-layout">
      <div id="names">
      <div class="roster-hint">{again}</div>
      {chr(10).join(groups)}
      </div>
      <div class="roster-detail">
        {chr(10).join(profiles)}
      </div>
    </div>
  </section>
</div>"""
