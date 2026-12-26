# NYCU Jazz

陽明交大《爵士和聲、即興與合奏》的演出紀錄。網站由修課學生開發與維護，首頁有近期場次，歷屆頁面收錄曲目、演出者和公開錄影。

[首頁](https://nycu-jazz.github.io/)・[歷屆演出](https://nycu-jazz.github.io/#archive)・[115A 演出頁](https://nycu-jazz.github.io/115a/)

網站以繁體中文呈現，曲名與演出者姓名沿用原文。需要其他語言時，可使用瀏覽器的翻譯功能。

## 維護網站

使用 Python 3.9 以上，建置只用標準函式庫。修改 [`data/site.json`](data/site.json) 後，在 repo 根目錄產生頁面並啟動本機預覽。

```sh
python3 build.py
python3 -m http.server 8000
```

開啟[本機預覽](http://localhost:8000/)。[`build.py`](build.py) 會產生首頁、各學期頁、404 和 sitemap。調整介面時可編輯 [`assets/site.css`](assets/site.css) 和 [`assets/site.js`](assets/site.js)。

### 新增或更新一場演出

在 `semesters` 裡填寫學期代碼 `code`、課號 `crs_no`、學分 `credits`、狀態 `status`、演出資訊 `show`、錄影 `videos` 和來源 `sources`。新學期放在陣列最前面。首頁與「課程」會優先顯示日期最早的 `scheduled` 場次，沒有預告時使用 `site.current`。換學期時更新 `site.current`。演出結束後改為 `performed`，並將 `site.latest_show` 指向最近已演出的學期，首頁「最近一場」會顯示它。

| 欄位 | 填寫方式 |
| --- | --- |
| `status` | `scheduled` 是即將演出，`performed` 是有場次資訊的過去演出，`syllabus` 是僅有課綱或錄影等資料的歷屆學期。 |
| `course` | 參照 [115B 課程資料](data/115b-course.json) 填寫選課資訊、評分、進度和上屆學期代碼。演出預告尚無曲目時顯示課程介紹，加入曲目後使用演出版面。 |
| `class_meeting` | 填入每週上課時間 `time` 和教室 `room`，學期頁會顯示上課資訊及官方課綱連結。首頁介紹這場演出時也會顯示。演出時間與場地另填在 `show`。 |
| `photo` | 演出後可參照 115A 填入完整合照 `src`、1200 × 630 分享圖 `share` 和替代文字 `alt`。圖片路徑從專案根目錄起算。完整合照顯示於該學期演出頁，分享圖用於該頁的連結預覽。 |
| `show` | 有日期時填 `date`（`YYYY-MM-DD`）。可加 `time`（`HH:MM–HH:MM`、台灣時間）、`venue`、`admission` 和供地圖搜尋的 `map_query`。缺少場次日期時可填 `null`。 |
| `show.tentative` | 時間與地點尚未確認時填 `["time", "venue"]`，網站會在對應欄位及日曆活動標示「暫定」。確認後移除相應欄位，保留原始時間和地點格式。 |
| `program.pieces` | 可直接填曲名，也可用物件填 `title`、該曲的 `performers`、演出錄影連結 `url` 和時間戳 `cue`（例如 `約 5:50`）。有 `url` 或 `cue` 的曲目可以在學期頁直接播放，錄影會從 `cue` 的時間開始，時間本身不顯示在頁面上。`performers` 的每筆可填姓名，或用 `{"name": "姓名", "instrument": "口風琴"}` 標註該曲使用的樂器。有確定曲序時，在 `program` 設定 `ordered: true`。「曲目與演出者」頁會自動彙整各學期的同一首曲子；`title` 請用標準曲名；節目單寫法不同時（例如少了 On）把原文填在 `listed_as`，搜尋時兩種寫法都找得到。 |
| `credits_by_role` | 整場名單以角色分組，例如 `{"鋼琴": ["姓名"], "鼓": ["姓名"]}`。只有人名時可用「演出者」作為欄名。 |
| `videos` | YouTube 用 `type: "youtube"` 和 `id`，Facebook 用 `type: "facebook"` 和 `url`。每支影片填 `title` 和 `kind`，畫面上顯示「學期＋`kind`」；單曲影片加 `tune` 顯示曲名。可另外指定 `thumbnail`，播放清單可用 `poster_id` 指定封面取自哪支影片。整場播放清單以第一首的影片 ID 作為 `id`，並填入清單 ID `list` 和上傳者 `publisher`。 |
| `sources` | 來源以 `label`、`url`、`publisher` 記錄。曲目表的來源可填在 `program.source`。 |

115A 的 `program.details` 指向 [`data/115a-program.json`](data/115a-program.json)，保存作曲家、中文引文、原始出處與曲譜頁面尺寸；曲譜 WebP 放在 `assets/sheets/115a/`。封面、錄音連結與演出名單仍從 `data/site.json` 讀取。

[演出者索引](performers/index.html) 由 `performers.py` 依曲目與整場名單自動產生。姓名相同即彙整在一起，不自動合併異體字或別名。只有整場名單的學期會連到名單，沒有個別曲目的指導老師和助教不列入索引。

### Jazz Lab

`lab/` 是互動練習區，頁面內容在 [`lab_pages.py`](lab_pages.py)，同樣由 `build.py` 產生。課堂規則都在 [`data/lab.json`](data/lab.json)，改這裡就好，不必動程式。`cards` 裡可以練的項目用 `status` 標示「完成」或「試用版」，首頁和 Lab 首頁會一起更新；`wip` 設為 `true` 的是施工中項目。

目前只有 Bossa Nova 節奏是完成的。和弦配音階與 Voicing 標示為試用版，功能還不健全；其他項目仍在施工中。

## 發布

更新內容後，將資料、資源及重新產生的頁面一起提交並推送到 `main`。GitHub Pages 會從根目錄自動發布，不需另外觸發建置。
