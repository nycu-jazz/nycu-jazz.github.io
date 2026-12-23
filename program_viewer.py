import re
from html import escape
from urllib.parse import parse_qs, urlsplit

from performers import piece_id


def cover_button(slug, caption, image):
    return f'<button type="button" class="viewer-trigger cover-trigger" data-image="cover-{slug}" aria-haspopup="dialog" aria-controls="score-dialog" aria-label="{escape(caption)} · 專輯封面與延伸閱讀">{image}</button>'


def album_template(slug, piece, info, root):
    title = escape(piece['title'])
    album = piece['album']
    album_title = escape(album['title'])
    artist = escape(album['artist'])
    cover = escape(root + album['cover'])
    source = info['source']
    source_url = escape(source['url'])
    publication = source['publication']
    quote = escape(info['quote'])
    video_url = urlsplit(album['url'])
    video_id = parse_qs(video_url.query).get('v', [''])[0]
    if video_url.hostname != 'www.youtube.com' or not re.fullmatch(r'[A-Za-z0-9_-]{11}', video_id):
        raise ValueError(f'Invalid YouTube video URL for {slug}')
    return f'''<template id="cover-{slug}"><article class="album-view">
  <img src="{cover}" width="480" height="480" alt="{album_title} 專輯封面">
  <div><h2>{album_title}</h2><p class="album-credit">{artist}</p>
    <figure class="tune-reference"><blockquote cite="{source_url}">{quote}</blockquote>
      <figcaption><cite><a href="{source_url}" title="{escape(source['title'])}" target="_blank" rel="noopener noreferrer">{escape(publication)} ↗</a></cite></figcaption>
    </figure>
    <div class="album-video"><button type="button" aria-label="播放影片 · {title}" data-video-id="{video_id}" data-player-title="YouTube · {title}"><img src="https://i.ytimg.com/vi/{video_id}/hqdefault.jpg" alt="" width="480" height="360" loading="lazy" decoding="async"></button></div>
  </div>
</article></template>'''


def score_template(slug, title, sheets, sheet_root):
    figures = []
    for number, sheet in enumerate(sheets, 1):
        alt = f'{title} 曲譜第 {number} 頁'
        lazy = ' loading="lazy"' if number > 1 else ''
        path = escape(sheet_root + sheet['file'])
        figures.append(f'<figure class="score-page"><img src="{path}" width="{sheet["width"]}" height="{sheet["height"]}" alt="{escape(alt)}"{lazy}></figure>')
    return f'<template id="score-{slug}">{"".join(figures)}</template>'


def dialog():
    return '''<dialog class="score-dialog" id="score-dialog" aria-label="圖片預覽">
  <div class="viewer-bar">
    <h2 class="viewer-title latin" aria-live="polite"></h2>
    <div class="viewer-tabs" role="group" aria-label="檢視內容">
      <button type="button" data-view="score">曲譜</button>
      <button type="button" data-view="cover">專輯</button>
    </div>
    <form method="dialog"><button class="score-close" aria-label="關閉預覽">×</button></form>
  </div>
  <div class="viewer-steps" role="group" aria-label="切換曲目">
    <button type="button" data-step="-1">← 上一首</button>
    <button type="button" data-step="1">下一首 →</button>
  </div>
  <div class="score-scroll" tabindex="0" aria-label="檢視圖片"><div class="score-pages"></div></div>
  <div class="album-scroll" tabindex="0" hidden></div>
  <div class="score-zoom" role="group" aria-label="曲譜縮放">
    <button type="button" data-zoom="out" aria-label="縮小">−</button>
    <button type="button" data-zoom="reset" aria-label="重設為整頁大小">100%</button>
    <button type="button" data-zoom="in" aria-label="放大">+</button>
  </div>
</dialog>'''


def sheet_buttons(slug, title):
    title = escape(title)
    return (f'<span class="piece-sheets">'
            f'<button type="button" class="viewer-trigger score-trigger" data-image="score-{slug}" aria-haspopup="dialog" aria-label="{title} · 曲譜">曲譜</button>'
            f'<button type="button" class="viewer-trigger album-trigger" data-image="cover-{slug}" aria-haspopup="dialog" aria-label="{title} · 專輯">專輯</button></span>')


def render(program, details, root, semester):
    """每首曲子的曲譜與專輯內容，以及共用的檢視視窗。"""
    sheet_root = f'{root}assets/sheets/{semester.lower()}/'
    templates = []
    for number, piece in enumerate(program['pieces'], 1):
        slug = piece_id(program, number, piece)
        info = details[slug]
        templates.append(score_template(slug, piece['title'], info['sheets'], sheet_root))
        templates.append(album_template(slug, piece, info, root))
    return f'{chr(10).join(templates)}\n{dialog()}'
