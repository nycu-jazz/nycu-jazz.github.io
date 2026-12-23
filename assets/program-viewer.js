const viewer = document.querySelector('#score-dialog');
const scoreScroll = viewer.querySelector('.score-scroll');
const scorePages = viewer.querySelector('.score-pages');
const albumScroll = viewer.querySelector('.album-scroll');
const zoomControls = viewer.querySelector('.score-zoom');
const zoomOut = zoomControls.querySelector('[data-zoom="out"]');
const zoomReset = zoomControls.querySelector('[data-zoom="reset"]');
const zoomIn = zoomControls.querySelector('[data-zoom="in"]');
const minZoom = .5;
const maxZoom = 4;
let zoom = 1;
let openedBy;
let pinch;

const clamp = (value, lower, upper) => Math.min(upper, Math.max(lower, value));

function layoutScore() {
  const viewportWidth = scoreScroll.clientWidth;
  const viewportHeight = scoreScroll.clientHeight;
  // 上下各留半個可視高度，第一頁和最後一頁才能置中
  scorePages.style.paddingBlock = `${viewportHeight / 2}px`;
  for (const page of scorePages.children) {
    const image = page.firstElementChild;
    const ratio = Number(image.getAttribute('width')) / Number(image.getAttribute('height'));
    const width = Math.min(viewportWidth, viewportHeight * ratio) * zoom;
    page.style.width = `${width}px`;
  }
  zoomOut.disabled = zoom <= minZoom;
  zoomIn.disabled = zoom >= maxZoom;
  zoomReset.textContent = `${Math.round(zoom * 100)}%`;
}

function zoomTo(next, point) {
  next = clamp(next, minZoom, maxZoom);
  if (next === zoom || !scorePages.firstElementChild) return;
  const viewport = scoreScroll.getBoundingClientRect();
  const center = point || { x: viewport.left + viewport.width / 2, y: viewport.top + viewport.height / 2 };
  const anchor = [...scorePages.children].find(page => page.getBoundingClientRect().bottom >= center.y) || scorePages.lastElementChild;
  const before = anchor.getBoundingClientRect();
  const relativeX = clamp((center.x - before.left) / before.width, 0, 1);
  const isPageCentered = !point && Math.abs(center.y - (before.top + before.height / 2)) <= 1;
  const relativeY = isPageCentered ? .5 : clamp((center.y - before.top) / before.height, 0, 1);
  zoom = next;
  layoutScore();
  const after = anchor.getBoundingClientRect();
  scoreScroll.scrollLeft += after.left + after.width * relativeX - center.x;
  scoreScroll.scrollTop += after.top + after.height * relativeY - center.y;
}

function pinchPoint(touches) {
  const [first, second] = touches;
  return {
    x: (first.clientX + second.clientX) / 2,
    y: (first.clientY + second.clientY) / 2,
    distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY),
  };
}

new ResizeObserver(() => { if (viewer.open && viewer.dataset.mode === 'score') layoutScore(); }).observe(scoreScroll);
zoomOut.addEventListener('click', () => zoomTo(zoom / 1.25));
zoomReset.addEventListener('click', () => zoomTo(1));
zoomIn.addEventListener('click', () => zoomTo(zoom * 1.25));
scoreScroll.addEventListener('wheel', (event) => {
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
  zoomTo(zoom * Math.exp(-delta * .008), { x: event.clientX, y: event.clientY });
}, { passive: false });
scoreScroll.addEventListener('touchstart', (event) => {
  if (event.touches.length !== 2) return;
  const { distance } = pinchPoint(event.touches);
  pinch = distance > 0 ? { distance, zoom } : undefined;
}, { passive: true });
scoreScroll.addEventListener('touchmove', (event) => {
  if (!pinch || event.touches.length !== 2) return;
  if (event.cancelable) event.preventDefault();
  const point = pinchPoint(event.touches);
  zoomTo(pinch.zoom * point.distance / pinch.distance, point);
}, { passive: false });
scoreScroll.addEventListener('touchend', () => { pinch = undefined; });
scoreScroll.addEventListener('touchcancel', () => { pinch = undefined; });
viewer.addEventListener('keydown', (event) => {
  if (viewer.dataset.mode !== 'score' || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === '+' || event.key === '=') zoomTo(zoom * 1.25);
  else if (event.key === '-') zoomTo(zoom / 1.25);
  else if (event.key === '0') zoomTo(1);
  else return;
  event.preventDefault();
});
const tunes = [...document.querySelectorAll('.pieces > li')].map((item) => ({ slug: item.id, title: item.querySelector('.piece-title').textContent }));
let shown;

/** view 是 'score'（曲譜）或 'cover'（專輯）。 */
function show(view, slug) {
  const index = tunes.findIndex((tune) => tune.slug === slug);
  const template = document.getElementById(`${view}-${slug}`);
  const isAlbum = view === 'cover';
  shown = { view, index };
  const scrollArea = isAlbum ? albumScroll : scoreScroll;
  viewer.dataset.mode = isAlbum ? 'album' : 'score';
  albumScroll.hidden = !isAlbum;
  (isAlbum ? albumScroll : scorePages).replaceChildren(template.content.cloneNode(true));
  viewer.setAttribute('aria-label', `${tunes[index].title} · ${isAlbum ? '專輯' : '曲譜'}`);
  viewer.querySelector('.viewer-title').textContent = tunes[index].title;
  for (const tab of viewer.querySelectorAll('[data-view]')) tab.setAttribute('aria-pressed', String(tab.dataset.view === view));
  viewer.querySelector('[data-step="-1"]').disabled = index === 0;
  viewer.querySelector('[data-step="1"]').disabled = index === tunes.length - 1;
  pinch = undefined;
  zoom = 1;
  if (!viewer.open) viewer.showModal();
  if (!isAlbum) layoutScore();
  const firstPageCenter = isAlbum ? 0 : scorePages.firstElementChild.getBoundingClientRect().height / 2;
  scrollArea.scrollTo(0, firstPageCenter);
  return scrollArea;
}

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('.viewer-trigger');
  if (!trigger || viewer.open) return;
  openedBy = trigger;
  const [view, slug] = trigger.dataset.image.split(/-(.*)/);
  show(view, slug).focus({ preventScroll: true });
});
for (const tab of viewer.querySelectorAll('[data-view]')) tab.addEventListener('click', () => show(tab.dataset.view, tunes[shown.index].slug));
for (const step of viewer.querySelectorAll('[data-step]')) {
  step.addEventListener('click', () => {
    show(shown.view, tunes[shown.index + Number(step.dataset.step)].slug);
    // 到頭尾時按鈕會停用，把焦點交給另一個方向
    if (step.disabled) viewer.querySelector('[data-step]:not(:disabled)').focus();
  });
}
viewer.addEventListener('close', () => {
  scorePages.replaceChildren();
  albumScroll.replaceChildren();
  pinch = undefined;
  openedBy?.focus({ preventScroll: true });
});
albumScroll.addEventListener('click', (event) => {
  const trigger = event.target.closest('.album-video button');
  if (!trigger) return;
  const player = document.createElement('iframe');
  player.title = trigger.dataset.playerTitle;
  player.allow = 'autoplay; encrypted-media; picture-in-picture';
  player.referrerPolicy = 'strict-origin-when-cross-origin';
  player.allowFullscreen = true;
  player.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(trigger.dataset.videoId)}?autoplay=1&playsinline=1`;
  trigger.replaceWith(player);
  player.focus({ preventScroll: true });
});
