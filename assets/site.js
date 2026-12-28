/* 沒有 JavaScript 時，影片卡片會直接開啟來源。 */
(function () {
  "use strict";

  var isFile = location.protocol === "file:";

  // 1. 直接用檔案總管開啟（file://）時，資料夾連結不會自動找 index.html，這裡補上。
  if (isFile) {
    var links = document.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i++) {
      var raw = links[i].getAttribute("href");
      if (/^([a-z]+:|\/\/|#)/i.test(raw)) continue;
      var end = raw.search(/[?#]/);
      var path = end === -1 ? raw : raw.slice(0, end);
      var rest = end === -1 ? "" : raw.slice(end);
      if (path === "" || path.charAt(path.length - 1) === "/") {
        links[i].setAttribute("href", path + "index.html" + rest);
      }
    }
    var find = document.querySelector(".find");
    if (find) find.setAttribute("action", find.getAttribute("action") + "index.html");
  }

  // file:// 缺少嵌入播放器需要的網站來源，保留原連結。
  if (isFile) return;

  function makePlayer({ youtube, list, facebook, start, title, width }) {
    let url;
    if (youtube) {
      url = new URL("https://www.youtube-nocookie.com/embed/" + encodeURIComponent(youtube));
      url.searchParams.set("autoplay", "1");
      url.searchParams.set("rel", "0");
      url.searchParams.set("playsinline", "1");
      url.searchParams.set("enablejsapi", "1"); // 讓播放器回報進度
      if (list) url.searchParams.set("list", list);
      if (start) url.searchParams.set("start", start);
    } else {
      url = new URL("https://www.facebook.com/plugins/video.php");
      url.searchParams.set("href", facebook);
      url.searchParams.set("autoplay", "true");
      url.searchParams.set("show_text", "false");
      url.searchParams.set("width", Math.round(width).toString());
      if (start) url.searchParams.set("t", start);
    }
    const player = document.createElement("iframe");
    player.src = url.href;
    player.title = title;
    player.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    player.referrerPolicy = "strict-origin-when-cross-origin";
    player.allowFullscreen = true;
    return player;
  }
  const plainClick = (event) => !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button);

  // 學期頁：錄影在曲目旁邊原地播放，點曲目就跳到那一段。
  const stage = document.querySelector("[data-stage]");
  if (stage) {
    const status = stage.querySelector(".stage-now");
    const cards = [...stage.querySelectorAll(".video-card")];
    const pieces = [...document.querySelectorAll("[data-piece]")];
    const main = cards[0];
    const screen = document.createElement("div");
    screen.className = "video-frame stage-screen";
    screen.hidden = true;
    main.before(screen);

    // YouTube 播放器會回報影片和秒數，全場錄影或清單播到下一首時，曲目跟著換。
    const YOUTUBE = "https://www.youtube-nocookie.com";
    let playing = null; // { video, start, piece, link }

    function showNow(text, link) {
      const original = document.createElement("a");
      original.href = link.href;
      original.target = "_blank";
      original.rel = "noopener";
      original.className = "ext";
      original.textContent = link.href.includes("facebook.com") ? "在 Facebook 開啟" : "在 YouTube 開啟";
      const now = document.createElement("span");
      now.textContent = text;
      status.replaceChildren(now, original);
    }
    function setCurrent(link) {
      for (const item of [...pieces, ...cards]) item.removeAttribute("aria-current");
      link.setAttribute("aria-current", "true");
    }
    function pieceAt(video, time) {
      const inVideo = pieces.filter((piece) => (piece.dataset.video || main.dataset.yt) === video);
      const timed = inVideo.filter((piece) => piece.dataset.start);
      return timed.length ? timed.findLast((piece) => +piece.dataset.start <= time) : inVideo[0];
    }
    addEventListener("message", (event) => {
      if (!playing || event.origin !== YOUTUBE || event.source !== screen.firstElementChild?.contentWindow) return;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (message.event === "onError") return showNow("這支錄影無法在這裡播放。", pieceAt(playing.video, 0) || playing.link);
      const { videoData, currentTime } = message.info ?? {};
      if (videoData?.video_id && videoData.video_id !== playing.video) {
        playing.video = videoData.video_id;
        playing.start = 0;
      }
      // 跳到指定秒數前，播放器會先回報 0 秒
      if (currentTime === undefined || currentTime < playing.start) return;
      playing.start = 0;
      const piece = pieceAt(playing.video, currentTime);
      if (!piece || piece === playing.piece) return;
      playing.piece = playing.link = piece;
      setCurrent(piece);
      showNow(`正在播放：${piece.querySelector(".piece-title").textContent}`, piece);
    });

    function play(source, link, piece) {
      screen.hidden = false;
      main.classList.add("is-replaced");
      screen.replaceChildren(makePlayer({ ...source, width: screen.clientWidth }));
      stage.classList.add("is-playing");
      stage.style.setProperty("--header", `${document.querySelector(".site-header").offsetHeight}px`);
      setCurrent(link);
      // Facebook 不回報進度，只說從哪一首開始
      showNow(source.youtube || !piece ? `正在播放：${source.title}` : `從 ${source.title} 開始播放`, link);
      playing = source.youtube ? { video: source.youtube, start: +(source.start || 0), piece, link } : null;
      const player = screen.firstElementChild;
      if (playing) player.addEventListener("load", () => {
        player.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YOUTUBE);
      });
      // 播放器不在畫面上時才捲動，不打斷正在看曲目的人。
      const box = screen.getBoundingClientRect();
      const top = document.querySelector(".site-header").offsetHeight;
      if (piece && getComputedStyle(stage).position === "sticky" && matchMedia("(max-width: 52rem)").matches) {
        // 影片固定在上方，正在播放的曲目接在它下面
        scrollBy({ top: piece.getBoundingClientRect().top - top - stage.offsetHeight - 8 });
      } else if (box.top < top - 1 || box.bottom > innerHeight) screen.scrollIntoView({ block: "start" });
    }
    const cardSource = (card) => ({ youtube: card.dataset.yt, list: card.dataset.list, facebook: card.href, title: card.dataset.title });
    for (const card of cards) {
      card.addEventListener("click", (event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        play(cardSource(card), card);
        screen.firstElementChild.focus({ preventScroll: true });
      });
    }
    for (const piece of pieces) {
      piece.addEventListener("click", (event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        const source = piece.dataset.video ? { youtube: piece.dataset.video, list: piece.dataset.list } : cardSource(main);
        source.title = piece.querySelector(".piece-title").textContent;
        source.start = piece.dataset.start;
        if (piece.dataset.start && !piece.dataset.video) delete source.list;
        play(source, piece, piece);
      });
    }
    // 從索引點「播放」過來
    if (new URLSearchParams(location.search).has("play")) {
      const wanted = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      history.replaceState(null, "", location.pathname + location.hash);
      wanted?.querySelector("[data-piece]")?.click();
    }
  }

  const cards = document.querySelectorAll(".video-card:is([data-yt], [data-fb]):not([data-stage] *)");
  if (!cards.length) return;

  const panel = document.createElement("section");
  panel.id = "video-player";
  panel.className = "video-panel";
  panel.setAttribute("aria-labelledby", "video-player-title");
  panel.inert = true;
  panel.innerHTML = `
    <div class="video-panel-content">
      <div class="video-panel-bar">
        <h2 id="video-player-title"></h2>
        <button class="video-panel-close" type="button">收起</button>
      </div>
      <div class="video-frame"></div>
      <div class="video-panel-bar">
        <a class="video-panel-original ext" target="_blank" rel="noopener">在新分頁開啟</a>
      </div>
    </div>`;

  const title = panel.querySelector("h2");
  const frame = panel.querySelector(".video-frame");
  const original = panel.querySelector(".video-panel-original");
  const close = panel.querySelector("button");
  let activeCard = null;

  function collapse() {
    const card = activeCard;
    card.setAttribute("aria-expanded", "false");
    card.removeAttribute("aria-controls");
    panel.classList.remove("is-expanded");
    panel.inert = true;
    frame.replaceChildren();
    activeCard = null;
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: "nearest" });
  }

  close.addEventListener("click", collapse);
  panel.addEventListener("keydown", function (event) {
    if (event.key === "Escape") collapse();
  });

  for (const card of cards) {
    card.setAttribute("aria-expanded", "false");
    card.addEventListener("click", function (event) {
      if (!plainClick(event)) return;
      event.preventDefault();
      if (activeCard === card) {
        collapse();
        return;
      }

      const group = card.closest(".videos");
      if (activeCard) {
        activeCard.setAttribute("aria-expanded", "false");
        activeCard.removeAttribute("aria-controls");
      }
      if (panel.previousElementSibling !== group) {
        panel.classList.remove("is-expanded");
        group.after(panel);
        // 先套用收合高度，讓移到其他場次的播放器也能展開。
        panel.getBoundingClientRect();
      }
      activeCard = card;
      card.setAttribute("aria-controls", panel.id);
      card.setAttribute("aria-expanded", "true");
      title.textContent = card.dataset.title;
      original.href = card.href;
      panel.inert = false;
      panel.classList.add("is-expanded");

      frame.replaceChildren(makePlayer({
        youtube: card.dataset.yt, list: card.dataset.list, facebook: card.href, title: card.dataset.title, width: frame.clientWidth,
      }));
      close.focus({ preventScroll: true });
      panel.scrollIntoView({ block: "start" });
    });
  }
})();

// 搜尋結果要靠 JavaScript 篩選，沒有時不顯示首頁的搜尋框
for (const form of document.querySelectorAll(".find")) form.hidden = false;

const nameTools = document.querySelector(".roster-tools");
if (nameTools) {
  const form = document.querySelector(".roster-search");
  const search = form.querySelector("input");
  const status = nameTools.querySelector('[role="status"]');
  const buttons = [...nameTools.querySelectorAll("[data-term]")];
  const termSelect = nameTools.querySelector("select");
  const views = [...nameTools.querySelectorAll("[data-view]")];
  const sections = { tunes: document.querySelector("#tunes"), people: document.querySelector("#people") };
  const tunes = [...sections.tunes.querySelectorAll(".tune-list > li")].map((item) => ({ item, versions: [...item.querySelectorAll("li")] }));
  const groups = [...document.querySelectorAll(".term-group")].map((group) => ({
    group,
    term: group.dataset.term,
    items: [...group.querySelectorAll("li")].map((item) => {
      const detail = item.querySelector("small");
      return { item, detail, text: detail.textContent, name: item.dataset.name, summary: item.dataset.summary, person: item.querySelector("a").hash,
        tracks: item.dataset.tracks.split("|").filter(Boolean).map((track) => track.split("\t")) };
    }),
  }));
  const params = new URLSearchParams(location.search);
  let term = buttons.some((button) => button.dataset.term === params.get("term")) ? params.get("term") : "";
  let showPeople = location.hash.startsWith("#p-") || location.hash === "#names";
  let view = params.get("view") === "people" || showPeople ? "people" : "tunes";
  search.value = params.get("q") || "";
  nameTools.hidden = false;
  // 曲目先只列哪幾屆演過，要比較陣容時再列出姓名。搜尋結果一律列出。
  const tuneKey = sections.tunes.querySelector(".tune-key");
  const listPlayers = tuneKey.querySelector("button");
  tuneKey.hidden = false;
  listPlayers.addEventListener("click", () => {
    listPlayers.textContent = nameTools.classList.toggle("with-players") ? "收起演出者" : "列出演出者";
  });
  form.hidden = false;

  // 直引號也找得到彎引號的曲名，é 打成 e 也可以
  const plain = (text) => text.toLowerCase().replaceAll("’", "'").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  // 手動展開曲目下的演出者不會改網址，仍需讓前進和返回記得此狀態。
  const rememberPeople = () => {
    if (history.state?.showPeople !== showPeople) history.replaceState({ ...history.state, showPeople }, "");
  };
  const filter = () => {
    rememberPeople();
    const query = plain(search.value.trim());
    let tuneCount = 0;
    for (const { item, versions } of tunes) {
      let shown = 0;
      for (const version of versions) {
        version.hidden = Boolean(term) && version.dataset.term !== term;
        if (!version.hidden) shown += 1;
      }
      item.hidden = !shown || !plain(item.dataset.title).includes(query);
      if (!item.hidden) tuneCount += 1;
    }
    const people = new Set();
    let byInstrument = false;
    let onlyByTune = true;
    for (const { group, term: code, items } of groups) {
      let shown = 0;
      for (const { item, detail, text, name, summary, person, tracks } of items) {
        // 不是靠姓名找到的，就列出符合的曲子，看得出為什麼出現
        const byName = plain(name).includes(query);
        const hits = byName ? [] : tracks.filter((track) => track.some((part) => plain(part).includes(query)));
        const match = (!term || term === code) && (byName || hits.length > 0);
        // 搜尋結果每人只列一次，曲數和學期合在一起
        item.hidden = !match || Boolean(query && people.has(person));
        detail.textContent = match && hits.length ? hits.map(([title, instrument]) => title + (instrument ? `・${instrument}` : "")).join("、") : query ? summary : text;
        if (item.hidden) continue;
        shown += 1;
        people.add(person);
        if (byName || hits.some(([, instrument]) => plain(instrument).includes(query))) onlyByTune = false;
        if (hits.some(([, instrument]) => plain(instrument).includes(query))) byInstrument = true;
      }
      group.hidden = !shown;
      group.querySelector("h3 span").textContent = `${shown} 位`;
    }
    // 搜尋時兩種結果都列出來，沒搜尋時一次看一種
    sections.tunes.hidden = query ? !tuneCount : view !== "tunes";
    // 只因為曲名符合的人，曲目結果裡已經列出，先收起來
    const folded = Boolean(query) && tuneCount > 0 && onlyByTune && !showPeople;
    sections.people.hidden = query ? !people.size || folded : view !== "people";
    nameTools.classList.toggle("is-searching", Boolean(query));
    sections.tunes.classList.toggle("is-single", Boolean(query) && tuneCount === 1);
    // 只有一個人符合時直接列出演出紀錄
    for (const profile of document.querySelectorAll(".profile.is-open")) profile.classList.remove("is-open");
    if (query && people.size === 1 && !folded) document.getElementById(decodeURIComponent([...people][0].slice(1))).classList.add("is-open");
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.term === term));
    termSelect.value = term;
    for (const button of views) button.setAttribute("aria-pressed", String(button.dataset.view === view));
    const counts = [tuneCount && `${tuneCount} 首曲目`, people.size && !folded && `${people.size} 位演出者`].filter(Boolean);
    if (!query) status.textContent = "";
    else if (counts.length) status.textContent = `找到 ${counts.join("、")}${byInstrument ? `。只有 ${nameTools.dataset.instrumentTerms} 的節目單記了每首的樂器。` : ""}`;
    if (folded && people.size) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "btn";
      more.textContent = `看演過的 ${people.size} 人`;
      more.addEventListener("click", () => {
        showPeople = true;
        filter();
        sections.people.scrollIntoView({ block: "start" });
        sections.people.querySelector(".name-list li:not([hidden]) a")?.focus({ preventScroll: true });
      });
      status.append(more);
    }
    if (query && !counts.length) {
      const reset = document.createElement("button");
      reset.type = "button";
      reset.className = "btn";
      reset.textContent = "清除條件";
      reset.addEventListener("click", () => {
        search.value = "";
        term = "";
        update();
        search.focus();
      });
      status.replaceChildren(`找不到「${search.value.trim()}」${term ? `，目前只看 ${term}` : ""}。試試曲名的一個字，或只輸入姓氏。`, reset);
    }
  };
  // 網址跟著條件變，搜尋結果可以分享，也能用上一頁回來
  let filteredSearch = location.search;
  const update = () => {
    filter();
    const next = new URLSearchParams();
    if (search.value.trim()) next.set("q", search.value.trim());
    if (view === "people") next.set("view", view);
    if (term) next.set("term", term);
    const text = next.toString();
    // 看曲目時不留著某個人的錨點，重新整理才不會跳回演出者
    const hash = view === "tunes" && !search.value.trim() ? "" : location.hash;
    history.replaceState({ showPeople }, "", location.pathname + (text ? `?${text}` : "") + hash);
    filteredSearch = location.search;
  };
  search.addEventListener("input", () => { showPeople = false; update(); });
  form.addEventListener("submit", (event) => { event.preventDefault(); search.blur(); });
  termSelect.addEventListener("change", () => { term = termSelect.value; update(); });
  for (const button of buttons) button.addEventListener("click", () => { term = button.dataset.term; update(); });
  for (const button of views) button.addEventListener("click", () => { view = button.dataset.view; update(); });
  // 跨頁返回時沿用當時的展開或收合狀態，新連結才用預設值。
  showPeople = history.state?.showPeople ?? showPeople;
  filter();

  const mark = () => {
    for (const link of document.querySelectorAll(".name-list a")) {
      if (location.hash && link.hash === location.hash) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
  };
  // 在另一個錨點修改條件後，上一頁／下一頁要先還原清單，瀏覽器才能回到閱讀位置。
  addEventListener("popstate", (event) => {
    // 同一組查詢也可能有收合和展開兩筆紀錄。新錨點交給 hashchange。
    if (location.search === filteredSearch) {
      // 同頁的人名連結也可能來自曲目分頁，保留使用者當時的分頁。
      if (event.state?.showPeople != null && event.state.showPeople !== showPeople) {
        showPeople = event.state.showPeople;
        filter();
      }
      return;
    }
    filteredSearch = location.search;
    const saved = new URLSearchParams(filteredSearch);
    const code = saved.get("term");
    term = buttons.some((button) => button.dataset.term === code) ? code : "";
    const peopleTarget = location.hash.startsWith("#p-") || location.hash === "#names";
    showPeople = event.state?.showPeople ?? peopleTarget;
    view = saved.get("view") === "people" || peopleTarget ? "people" : "tunes";
    search.value = saved.get("q") || "";
    filter();
    mark();
  });
  addEventListener("hashchange", (event) => {
    mark();
    // 舊錨點不應覆蓋剛還原的條件或收合狀態。
    if (new URL(event.oldURL).search !== location.search || history.state?.showPeople != null) return;
    // 點已可見的姓名不會再篩選，也要記下新錨點的展開狀態。
    rememberPeople();
    // 在這一頁直接換成某個人的連結時，切到演出者並清掉擋住他的條件
    const links = location.hash === "#names" ? [document.querySelector("#names")] : [...document.querySelectorAll(".name-list a[aria-current]")];
    const visible = () => links.some((link) => link.getClientRects().length);
    if (!links.length || visible()) return;
    view = "people";
    showPeople = true;
    update();
    if (!visible()) {
      search.value = term = "";
      update();
    }
    document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  });
  mark();
  if (location.hash && view === "people") document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  // 開啟紀錄後列表會讓出右欄，被點的名字留在原來的高度。
  const wide = matchMedia("(min-width: 60rem)");
  const roster = document.querySelector("#people");
  let lastLink;
  roster.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="#p-"]');
    const back = event.target.closest(".back-to-names");
    if ((!link && !back) || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (back) {
      // 回到剛才點的名字，不必從頭找
      event.preventDefault();
      const target = lastLink?.isConnected && !lastLink.closest("[hidden]") ? lastLink : document.querySelector(".name-list li:not([hidden]) a[aria-current]");
      location.hash = "#names";
      target?.scrollIntoView({ block: "center", behavior: "instant" });
      target?.focus({ preventScroll: true });
      return;
    }
    lastLink = link;
    if (!wide.matches) return;
    event.preventDefault();
    const top = link.getBoundingClientRect().top;
    location.hash = link.hash;
    scrollBy({ top: link.getBoundingClientRect().top - top, behavior: "instant" });
  });
}

// 手機上每首的編制先收成一行，曲目才看得完。桌機與沒有 JavaScript 時直接列出全部。
const lineups = document.querySelectorAll(".piece-row + .piece-performers");
if (lineups.length && matchMedia("(max-width: 43rem)").matches) {
  const all = document.createElement("button");
  const label = () => { all.textContent = [...lineups].some((lineup) => lineup.hidden) ? "展開全部演出者" : "收起全部演出者"; };
  for (const lineup of lineups) {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "lineup-toggle";
    toggle.textContent = `演出者 ${lineup.querySelectorAll(".musician").length} 人`;
    toggle.setAttribute("aria-expanded", "false");
    lineup.hidden = true;
    toggle.addEventListener("click", () => {
      lineup.hidden = !lineup.hidden;
      toggle.setAttribute("aria-expanded", String(!lineup.hidden));
      label();
    });
    lineup.before(toggle);
  }
  all.type = "button";
  all.className = "lineup-all";
  label();
  all.addEventListener("click", () => {
    const open = [...lineups].some((lineup) => lineup.hidden);
    for (const toggle of document.querySelectorAll(".lineup-toggle")) if ((toggle.getAttribute("aria-expanded") === "true") !== open) toggle.click();
  });
  document.querySelector("#program-h").after(all);
}
