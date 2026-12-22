"""依節目表中的原始姓名彙整演出紀錄。"""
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
                tracks.append((piece_id(program, number, piece), piece["title"], instrument))
        # 整場名單不能用來推斷個別曲目的演出者。
        for role, names in sem.get("credits_by_role", {}).items():
            if role not in ("指導", "助教"):
                for name in names:
                    index.setdefault(name, {}).setdefault(code, [])
    return index


def render(semesters):
    names = []
    profiles = []
    index = collect(semesters)
    if len({profile_id(name) for name in index}) != len(index):
        raise ValueError("演出者索引的連結重複")
    for name, terms in sorted(index.items()):
        names.append(f'<li><a href="#{quote(profile_id(name), safe="")}">{escape(name)}</a></li>')
        groups = []
        for code, tracks in terms.items():
            url = f"../{code.lower()}/"
            songs = []
            for anchor, title, instrument in tracks:
                part = f"<small>{escape(instrument)}</small>" if instrument else ""
                songs.append(f'<li><a href="{url}#{escape(anchor)}">{escape(title)}{part}</a></li>')
            if not songs:
                songs.append(f'<li><a href="{url}#credits-h">查看整場名單</a> <small>未列個別曲目</small></li>')
            groups.append(f'<div><h3><a href="{url}">{escape(code)}</a></h3><ul>{"".join(songs)}</ul></div>')
        profiles.append(f"""<section id="{escape(profile_id(name))}" tabindex="-1" class="profile">
  <h2>{escape(name)}</h2>
  {''.join(groups)}
  <a class="back-to-names" href="#names">回到索引 ↓</a>
</section>""")
    return f"""<div class="wrap roster">
  <h1>演出者索引</h1>
  <p>點姓名看歷屆演出，點曲名回到當期節目表。紀錄依節目表上的姓名彙整。</p>
  {chr(10).join(profiles)}
  <div id="names">
    <input hidden type="search" aria-label="搜尋演出者姓名" placeholder="搜尋演出者姓名" autocomplete="off">
    <p role="status" hidden>找不到這個名字，試試只輸入姓氏。</p>
    <ul class="name-list">{''.join(names)}</ul>
  </div>
</div>"""
