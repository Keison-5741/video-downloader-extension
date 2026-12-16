# Video Downloader Extension

> **Chrome 瀏覽器擴充功能（Manifest V3）**・A Chrome Browser Extension (Manifest V3)

[繁體中文](#繁體中文) | [English](#english)

檢查頁面正在使用的影片與音訊串流（本地檔案、HLS、MP4/WebM 直連、YouTube 完整下載、MSE 直播串流），點一次即可下載完整檔案。可在下載選單改名、複製下載連結，或選擇每次下載先詢問儲存位置。

A Chrome extension that checks what the page is playing and downloads it in one click so you can watch it anytime, even offline. Supports local files, HLS streams, direct MP4/WebM links, complete YouTube downloads, and MSE streams. Rename downloads, copy links, or choose to be asked where to save each file.

> **注意 / Note:** 本工具僅供個人使用。請勿下載你不具權限的受版權保護內容。/ For personal use only. Please don't download copyrighted material you don't have rights to.

---

<a id="繁體中文"></a>

## 功能特色

- 🔍 **自動偵測頁面媒體** — 掃描當前頁面（及子框架）的 `<video>`/`<audio>`、Performance 資源與播放器實際請求的網路串流，列出可下載項目。
- ⬇️ **HLS 串流整片下載** — 抓完整 `.m3u8` 播放清單、依序下載所有 segment 後合成為單一檔案（支援 AES-128 解密、CORS 由背景服務代抓）。也可只存 `.m3u8` 清單本身。
- ⏹️ **進度與取消** — 下載時顯示進度條 / 百分比 / 段數，旁邊有「✕ 取消」按鈕，點下立即中止並還原面板狀態。
- 🎬 **YouTube 完整下載** — 攔截播放器已請求的簽名 `videoplayback` 網址（range 為選填），去掉 `range`，以背景服務的 Range 分塊抓取完整檔案（2 MB 一批，含 Referer/cookies），再以瀏覽器下載功能下載（背景下載中）。若只有 `sabr=1` S-ABR 控制端點（舊版主路無法用），擴充會忽略該 URL，改走「被動 MSE 導出」：不再驅動影片播放，只輸出頁面已緩衝的內容（目前為音影分檔）。需讓頁面自然發出請求（如已開始播放）才攔截得到簽名網址或已有緩衝內容。
- 🧩 **MSE / 串流片段補抓** — 播放器請求過的 `.ts` / `.m4s` segment 會同目錄自動成群，下載時由起始編號往後自動補抓至片尾（連續失敗 3 次停止），不依賴緩衝量。純 MSE blob 則會主動播放 `<video>` 到結尾，合併全部唯一 chunk 後匯出 MP4。
- 📦 **直連媒體檔下載** — MP4 / WebM / OGG 等直連，經背景服務以 `chrome.downloads` 落盤。
- 🛠️ **面板操作** — 暗色面板與工具列圖示開關（無懸浮鈕）、拖曳移動、畫質選擇（Auto / 指定畫質）、Rename 改名、複製 URL、儲存前詢問、檔名依頁面標題或 URL、設定儲存於 `chrome.storage.sync`。
- 🔒 **繞過 CORS** — 網路請求交由背景 Service Worker 代為抓取，設定與偵測結果同步儲存。

### 限制

- YouTube 完整下載：會自動解 `signatureCipher`（如 itag=18 progressive），重組可下載的簽名 URL；也可**先播放幾秒**（讓播放器發出 chunk 請求，攔截到簽名網址後才產生可下項目）。
- 複合式音訊＋視訊（adaptive 分檔）音影分兩檔，尚未自動合併（未做 mux）。
- YouTube S-ABR 控制端點（`sabr=1`）不是媒體 URL，本擴充不會將其建卡或下載；若完整 MSE 收集被觸發，收集期間頁面會播放。
- 純 MSE 無播放清單時，請改用 MSE 項目下載：下載前會主動播放 `<video>` 到結尾，合併所有唯一 chunk（不再只依賴已緩衝視窗）。
- DASH（`.mpd`）、SAMPLE-AES 加密串流不支援。
- 下載完整性取決於播放器已請求的片段與網路可達性；S-ABR / Umpire 私有協議不解析（採網路攔截方式取得完整檔，不逆向簽名／HMAC）。

## 安裝

1. 下載此專案整份資料夾。
2. 開啟 `chrome://extensions`，開啟右上角「開發人員模式」。
3. 點「載入未封裝項目」，選取本專案資料夾。
4. 工具列會出現圖示；播放影片後點圖示開啟面板即可下載。

## 使用方式

1. 在任何頁面播放影片（HLS / MSE / MP4 / YouTube 皆可），讓播放器至少請求過幾段串流。
2. 點工具列的 Video Downloader 圖示開啟面板，等待項目出現（HLS / MP4 / MSE / VID・AUD）。
3. 選擇畫質（若為 HLS）後點該卡片的 **Download**；點右側小箭頭可選「下載時詢問位置」、Rename 改名、複製 URL。
4. 等待下載完成，檔案依設定存入瀏覽器下載資料夾。

如點擊只看到空白清單：請先播放影片數秒再開啟面板，或點面板下方「Force detection」重新掃描。

---

<a id="english"></a>

## Features

- 🔍 **Auto-detect page media** — Scans the current page (and all frames) for `<video>`/`<audio>`, Performance resources, and the stream requests the player actually makes.
- ⬇️ **Complete HLS download** — Fetches the full `.m3u8` playlist, downloads every segment in order, and merges them into a single file (supports AES-128 decryption; CORS handled by the background worker). You can also save just the `.m3u8` playlist.
- ⏹️ **Progress and cancel** — Progress bar / percentage / segment count while downloading, plus a "✕ Cancel" button that aborts immediately and restores the panel state.
- 🎬 **Complete YouTube download** — Resolves the `signatureCipher` (e.g. itag=18 progressive) via the yt-dlp/ejs solver (MAIN world vendor bundles + `vdl-yt-solver-boot.js` bridge), then captures the signed `videoplayback` URLs the player requested (range optional) and strips `range`, then fetches the whole file in 2 MB chunks via the background Range proxy (with cookies), and hands it to `chrome.downloads` (download starts in the background). If only the `sabr=1` S-ABR control endpoint is available (the main path can't use it), the extension ignores that URL and falls back to passive MSE export: it no longer drives the `<video>`; it only outputs what the page has already buffered (currently separate audio/video files). Let the page naturally issue its requests (e.g. after you start playback) so a signed URL is captured or buffering has occurred.
- 🧩 **MSE / segment completion** — Requested `.ts` / `.m4s` segments are grouped by directory; on download it fills missing segments by incrementing the numeric index until the end (stops after 3 consecutive failures), independent of how much is buffered. Pure MSE blobs are collected by playing the `<video>` to the end and merging all unique deduped chunks into MP4.
- 📦 **Direct media files** — MP4 / WebM / OGG direct links downloaded via the background worker with `chrome.downloads`.
- 🛠️ **Panel controls** — Dark panel toggled from the toolbar (no floating button), drag to move, quality picker (Auto/manual), rename, copy URL, ask-where-to-save, filename from page title or URL — settings stored in `chrome.storage.sync`.
- 🔒 **CORS bypass** — Network fetches are proxied through the background Service Worker.

### Limitations

- Complete YouTube download: the `signatureCipher` (e.g. itag=18 progressive) is solved automatically via the yt-dlp/ejs solver (MAIN world vendor bundles + boot bridge); alternatively it requires **playing for a few seconds** first, so the player issues chunk requests and a signed URL can be captured.
- Adaptive separate audio/video tracks are downloaded as separate files (no automatic muxing yet).
- YouTube S-ABR control endpoints (`sabr=1`) are not media URLs: the extension will not create cards or downloads for them; if full MSE collection is triggered, the page will play during collection.
- Pure MSE without a playlist can still be downloaded fully: the extension plays the `<video>` to the end and merges all unique chunks.
- DASH (`.mpd`) and SAMPLE-AES encrypted streams are not supported.
- Completeness depends on segments the player has requested and network reachability. The private S-ABR / Umpire protocol is not parsed (this extension uses network interception rather than reversing signatures/HMAC).

## Installation

1. Download this whole project folder.
2. Open `chrome://extensions` and enable "Developer mode" (top right).
3. Click "Load unpacked" and select this project folder.
4. The toolbar icon will appear. Play a video, then click the icon to open the panel and download.

## Usage

1. Play a video on any page (HLS / MSE / MP4 / YouTube) so the player requests at least a few segments.
2. Click the Video Downloader toolbar icon to open the panel and wait for items to appear (HLS / MP4 / MSE / VID・AUD).
3. Pick a quality (for HLS), then click **Download** on a card. Use the small arrow menu for "ask where to save", Rename, or Copy URL.
4. Wait for the download to finish — files land in your browser's download folder per your settings.

If the list is empty, play the video for a few seconds, then open the panel — or click "Force detection" at the bottom of the panel to rescan.

---

## 技術架構 / Architecture

Manifest V3 Chrome 擴充功能：`manifest.json`（宣告 MAIN world `main-hook.js` 與 `web_accessible_resources`）→ `mse-inject.js`（isolated world 注入主世界 hook）→ `main-hook.js`（MAIN world：hook `fetch`/`XHR` 攔截媒體請求、hook `SourceBuffer.appendBuffer` 攔截 MSE）→ `content.js`（偵測、解析 m3u8、AES-128 解密、Shadow DOM 暗色面板 UI）→ `background.js`（Service Worker：`chrome.downloads` 下載、代抓回 base64 繞 CORS、狀態儲存）。

A Manifest V3 Chrome extension: `manifest.json` (declares the MAIN-world `main-hook.js` + `web_accessible_resources`) → `mse-inject.js` (injects the main-world hook from the isolated world) → `main-hook.js` (MAIN world: hooks `fetch`/`XHR` for media requests and `SourceBuffer.appendBuffer` for MSE) → `content.js` (detection, m3u8 parsing, AES-128 decrypt, dark Shadow-DOM panel) → `background.js` (Service Worker: `chrome.downloads`, CORS-proxy fetch as base64, state storage).

## 工具 / Tools

- `tools/yt-sig.mjs` — 依賴 yt-dlp/ejs solver，從 watch page 的 `signatureCipher`（如 itag=18）解出 `sig` 與 `n`，重組可下載的 URL。可驗證 `curl --range 0-1023` 回 206。
- `tools/yt-sig.mjs` — Uses the yt-dlp/ejs solver to resolve a `signatureCipher` (e.g. itag=18) into a downloadable URL (verified with `curl --range 0-1023` returning 206).

`yt-sig.mjs` usage: `node tools/yt-sig.mjs --html <watch.html> --player <base.js> --solver <yt.solver.core.js> --out tools/yt-sig-result.json`
