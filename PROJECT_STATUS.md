# PROJECT_STATUS — video_downloader 仿 Video Download Helper 的 Chrome 外掛

[繁體中文](#繁體中文) | [English](#english)

更新：2026-12-15

---

<a id="繁體中文"></a>

## 目前目標
仿「Video Download Helper」：偵測當頁媒體、暗色面板一鍵下載。**重點：YouTube 要能下出「完整檔」而非 133KB 碎片。**

## 本次關鍵發現（決定架構）
對 2026-12 的 YouTube 實測逆向了 player 機制，結論如下：
1. **MSE 攔截單靠目前緩衝內容只抓得到「已緩衝窗口」**：YouTube 的 SourceBuffer 會隨時移除舊片段（滑動窗口），所以只讀已累積 chunk 永遠不完整 → 舊版下出 133KB 的根因。現在改為主動把影片整段播放完，讓每個片段至少被 `appendBuffer` 過一次，再以去重累積成完整檔。
2. **簽名已改為 HMAC 計算**（player.js 內 `b.encrypt(m)` / `hmac` / `signatureTimestamp`），**不再是舊的 base64 字串擾動**。ytdl-core 4.11.5 的 markers（`a.set("alr","yes");c&&(c=`）在當前 player.js **已匹配不到** → 「解 signatureCipher」這條路斷了。
3. **高畫質（1080p+）走 S-ABR / Umpire 協議**（`streamingData.serverAbrStreamingUrl`，`content-type: application/vnd.yt-ump`）：
   - 需要 `Referer: https://www.youtube.com/` 回傳 200（無 Referer 會 403）。
   - 回應是「巢狀 base64 包 protobuf」的 control message（96 bytes），**不是影片本體**；實際 format 資料另有後續步驟，屬私有二進位協議，盲做風險極高。
   - 因此「直連 signatureCipher / S-ABR manifest 解析」都不實作。

## 本次架構決策（改採網路攔截）
**不逆向 HMAC/S-ABR，改抓「瀏覽器自己正在用的、已簽名的 videoplayback 網址」再回放。**
- 頁面（MAIN world）在 `mse-inject.js` 內 hook `window.fetch` + `XMLHttpRequest.open`，攔截任何含 `videoplayback` 的請求（range 為選填；S-ABR control endpoint 不含 videoplayback，自動被過濾掉）。
- 去掉 `range=` 參數得到「該 format 的 base 網址」（已含簽名），`postMessage` → content。
- content 端 `addYtStreamUrl()` 建立 item（依 URL 的 `ms=`/`mm=` 參數分類 Video/Audio）。
- 下載時 `ytStreamDownloadUrl()` 對 base 去除 `sq=` 與舊 `range=`，background 以 Range 分塊抓取（2 MB），組裝後以 data URL 交回 `chrome.downloads`（背景下載中）→ **下完整檔**。
- 優點：**免疫混淆/協議改版**（不解析 player.js、不算 HMAC），只複用頁面已成功的簽名網址。
- 取影片標題/時長：content 端 `readYtPlayerResponse()` 從 `<script>` 內的 `ytInitialPlayerResponse` 解析（已實測可正確取出 title/lengthSeconds）。

## 已實測驗證（本環境、無 Chrome，純 HTTP + Node）
- ✅ 抓取真實 YouTube watch 頁（dQw4w9WgXcQ），`readYtPlayerResponse` 邏輯正確解析出 title、formats(1)+adaptive(26)、progressive itag18 含 signatureCipher。
- ✅ 取得 player.js（`/s/player/.../base.js`，~3MB）；**確認 ytdl-core markers 已失效**（`decipher marker present: false`）。
- ✅ S-ABR endpoint：無 Referer=403；加 `Referer` 回 200 + 96-byte Umpire manifest（解出巢狀 base64→protobuf，內含 videoId+40-byte token）。
- ⚠️ **未能在本環境完整下出可播放檔**：此環境無 Chrome、拿不到「頁面實際發出的 format chunk 簽名網址」來驗證 Range 分塊抓取（`vdl:fetch-range`）的完整檔案。此步**需 Keison-5741 在 Chrome 實測 30 秒確認**（見下）。

## 已完成內容（專案 `/data/projects/video_downloader/`，GitHub：`Keison-5741/video_downloader`）
- `manifest.json`：MV3，`downloads/storage/activeTab/tabs/scripting` + `<all_urls>`；content scripts：`main-hook.js`(MAIN world, document_start) + `content.js`(document_idle)，皆 `all_frames`；並宣告 `web_accessible_resources: ["main-hook.js"]` 讓 `mse-inject.js` 注入在嚴格 CSP 下也能載入。
- `background.js`(SW)：`vdl:download-url`(chrome.downloads, 清洗檔名/saveAs/uniquify)、`vdl:fetch-url`(代抓回 base64, 繞 CORS)、`vdl:fetch-range`(Range 分塊抓取)、`vdl:get/set-state`、`vdl:ensure-mse`(重註冊 MAIN-world hook)；`action.onClicked` toggle（含 script 補注入）；`onInstalled`/`onStartup` 呼叫 `ensureMainHook()`。**已移除**失效的 `registerContentScripts`→`mse-hook.js` 註冊（該檔不存在，靜默失敗）。
- `content.js`：
  - 偵測：`<video>/<audio>` + `performance` 資源 + MutationObserver + 4s 輪詢；分類 blob/hls/mp4/webm/dash/ogg/m4s/ts。
  - **YouTube 網路攔截**：`isYouTubeWatchPage` / `readYtPlayerResponse` / `refreshYtMeta` / `addYtStreamUrl` / `ytStreamDownloadUrl`；`init` 監聽 `vdl:net-url`（YouTube 走 `addYtStreamUrl`，其餘交 `addCapturedUrl`）。
  - **整片下載（不管緩衝）**：`addCapturedUrl()` 將攔截到的 `.m3u8` 建 HLS 項目、直連 mp4/webm/ogg 建 FULL 項目、`.ts`/`.m4s` 同目錄自動成群（`segGroup`）；`downloadSegmentsFull()` 由起始編號以模板遞增補抓至片尾（連續 3 次失敗停止），HLS 以完整播放清單下載。
  - 下載分流：直連(mp4/webm/ogg)→chrome.downloads；HLS→抓 m3u8/AES-128 解密/併段→Blob（片段依 index 排序後再拼接，避免並發亂序）；blob(MSE)→**被動 MSE 導出**（不再驅動 `<video>` 播放；直接將 hook 已累積、去重後的 chunk 合併輸出，若無緩衝則提示改用 VID/AUD 直連卡）；YouTube S-ABR 控制端點（`sabr=1`）不建卡、不下載，失敗時改走被動 MSE 導出路徑。
  - **取消下載**：進度列右側「✕ 取消」按鈕（`AbortController`）；HLS 逐段寫入中 abort writer、段群組逐段補抓中 abort 迴圈、MSE/播放清單載入以 abort race 中斷；點取消（任何卡片）立即中止並還原進度/按鈕狀態，toast「已取消下載」；鏡像卡（如 MSE 卡轉走 HLS 整片）與實際下載卡的取消都能觸發同一個 controller（`activeAbort` 與反向查找）。
  - **排版修正**：媒體卡改為「縮圖+標題」在上、「Download 列」置底整列（`.vdl-media-bar`）；移除多餘 select；解析度/流別以 badge 顯示（`.vdl-badge2/3`）；Rename 移入選單。
  - Shadow DOM 暗色 UI、CSS 內嵌(`VdlCSS`)、可拖曳、Toast、設定 modal。**右下角懸浮鈕（`.vdl-handle` FAB）已移除**，面板改由工具列圖示開啟。
- `main-hook.js`(MAIN world)：hook `window.fetch` + `XMLHttpRequest.open` 攔截 `videoplayback`（range 為選填）與一般 `.m3u8/.mpd/.ts/.m4s/.mp4/.webm/.mov` 請求；**過濾 `sabr=1` S-ABR 控制端點**；hook `SourceBuffer.appendBuffer` 累積 MSE 並回應 `vdl:mse-get`/`vdl:mse-ping`（去重：同一 chunk 指紋只保留第一份，stats 增加 `dup`；`bufferedEnd` 由 content 在完整收集後補上）。
- `mse-inject.js`(isolated, document_start)：注入 `main-hook.js` 至 MAIN world（fallback，與 manifest 宣告之 MAIN script 互補，共用 `__VDL_MAIN_HOOK__` guard）。
- `icons/`：16/32/48/128。
- `README.md`：繁體中文 / English 雙語版（功能、限制、安裝、使用、架構）。

## 已知限制
- **YouTube 完整下載（⚠️ 目前未通）**：`signatureCipher` 自動解簽路（`content.js` → MAIN world boot → yt-dlp/ejs solver）離線已驗證（`curl --range` 回 206），但**在瀏覽器實測仍走不到**：trace diag 顯示 `resp:true, n:1`（有 parse 到一個 `ytInitial_playerResponse`）但 `fmt:false`（該 response 沒有含 `signatureCipher` 的 format），故 `yt-sig-solve-start` / `yt-solver-loaded` 從未出現。能下到 VID 卡的 URL 是未簽名的 videoplayback 擷取，Range 抓取 `Failed to fetch`（SW 與頁面直連皆然）；失敗時 fallback 至被動 MSE 導出。詳見〈失敗方案〉新增記錄。
- **仍可用**：先播放幾秒讓 player 發 chunk 請求攔截到已簽名網址（網路攔截路）→ VID/AUD 卡下載；或 blob 卡被動 MSE 導出（只出已緩衝片段，非完整檔）。
- 若頁面 player 在 document_start 前就存了 `fetch` 引用（極罕見），可能漏抓 → 目前未見。
- 多畫質：抓到幾個 chunk base 就出幾個 item（Video/Audio 分類）；adaptive 音影分兩檔（未做 mux）。
- 純 MSE 無播放清單時，請改用 MSE 項目下載：下載前會主動播放 `<video>` 到結尾，合併所有唯一 chunk（不再只依賴已緩衝視窗）。
- S-ABR control endpoint 若被誤當流（無 range 已過濾）→ 低風險；仍無「下載完成體積過小」自動警報（可後補 `chrome.downloads.onChanged` 體積檢查）。
- DASH `.mpd`、SAMPLE-AES 仍不支援；`SubtleCrypto` 需 secure context。

## 待 Keison-5741 實測（回傳結果）
1. chrome://extensions → Reload 本外掛 → YouTube 影片頁 **F5**。
2. 點 extension icon 開面板，**播放影片 5~10 秒**。
3. 應出現標 `VID`(Video) / `AUD`(Audio) 的 item；點 `VID` 的 Download。
4. 確認：(a) 面板排版是否正常；(b) 下載檔是否為**完整、可播放**（體積應為數十 MB 級，非 133KB）。
5. 若仍是小檔/403 → 開 DevTools Console 貼回 `[VDL-NET]`/`[VDL]` log 與 Downloads 狀態，我再修。

## 失敗方案（記錄）
- **【2026-12-15 修復歷程】signatureCipher 解簽在瀏覽器未跑通**：
  - `tools/yt-sig.mjs` 離線實測 OK（itag=18 解簽、`curl --range 0-1023` → 206；spec 長 104 < `s` 長 105）。MAIN-world boot（`vdl-yt-solver-boot.js` + gl bundles）離線 vm 往返亦 OK。
  - 實機 diag 三輪定位：①無 `yt-sig-solve-start`（沒叫到 solve）；②加 trace 後 `resp:true, fmt:false`；③改多-response 掃描 + fallback 後仍 `resp:true, n:1, fmt:false, fmt2:false`，即**瀏覽器 parse 到的那一份 `ytInitialPlayerResponse` 本身不含 `signatureCipher`**（疑似 consent/stub 或不同上下文的 response，而非含 formats 的那份）；`respInfo` diag（`sd/fmtN/cipherN/keys`）已埋（`5cf76a9`）待下一輪確認。
  - 即便解簽，VID 卡改用網路攔截的未簽名 URL，背景 `fetch-range` 與頁面直連 fetch 皆 `Failed to fetch`（已加 SW `credentials:omit` 優先 + 頁面直連 fallback + host diag；仍失敗）。疑因：該 URL 未經簽名，googlevideo 直接拒絕/無 CORS。
  - 結論：**未通**。攸關卡點是〈readYtPlayerResponse 如何取得「含 streamingData 的那份 response」〉與〈未簽名 URL 不可下〉兩點；`refresh-yt-meta` trace 與 `respInfo` diag 保留待續查。
- **MSE 抓完整影片**：YouTube 滑動緩衝窗口，本質做不到 → 棄。
- **解 signatureCipher（ytdl-core 式）**：2026 簽名改 HMAC，markers 失效 → 棄（改網路攔截）。
- **S-ABR manifest 解析**：私有 Umpire 二進位協議，盲做風險高 → 棄（改網路攔截）。
- `content.css` fetch 取 CSS / `querySelector` 穿透 shadow / isolated-world patch SourceBuffer → 皆先前已修。

---

<a id="english"></a>

# PROJECT_STATUS — video_downloader: a Chrome extension modeled on Video Download Helper

Last updated: 2026-12-15

## Current goal
Model it on "Video Download Helper": detect the page's media and download from a dark panel in one click. **Key requirement: YouTube must download as a complete file, not a 133KB fragment.**

## Key findings (decision-driving)
Reverse-engineering the December 2026 YouTube player led to these conclusions:
1. **Passive MSE interception only captures the already-buffered window**: YouTube's SourceBuffer continually removes old segments (sliding window), so just reading whatever has accumulated can never mean the full video → the root cause of the old 133KB downloads. The current approach instead actively plays the video through to the end so every segment is appended at least once, then dedupes and merges the accumulated chunks into a complete file.
2. **Signatures are now computed with HMAC** (`b.encrypt(m)` / `hmac` / `signatureTimestamp` inside player.js), **no longer the old base64 string shuffling**. The ytdl-core 4.11.5 markers (`a.set("alr","yes");c&&(c=`) **no longer match** in the current player.js → "deciphering signatureCipher" is a dead end.
3. **High resolutions (1080p+) use the S-ABR / Umpire protocol** (`streamingData.serverAbrStreamingUrl`, `content-type: application/vnd.yt-ump`):
   - Requires `Referer: https://www.youtube.com/` to return 200 (403 without it).
   - The response is a control message (96 bytes, "nested base64-wrapped protobuf"), **not the video itself**; actual format data needs further steps. It is a private binary protocol — blind implementation is very high risk.
   - Therefore "direct signatureCipher / S-ABR manifest parsing" is not implemented.

## Architecture decision (switch to network interception)
**Instead of reversing HMAC/S-ABR, capture the signed `videoplayback` URLs the browser itself is already using, then replay them.**
- In the MAIN world (`mse-inject.js`), hook `window.fetch` + `XMLHttpRequest.open` and intercept any request containing `videoplayback` (range is optional; the S-ABR control endpoint is filtered out automatically).
- Strip `range=` to get that format's base URL (already signed), then `postMessage` → content script.
- The content script's `addYtStreamUrl()` creates an item (classifying Video/Audio from the URL's `ms=`/`mm=` parameters).
- On download, `ytStreamDownloadUrl()` strips `sq=`/old `range=`; the background fetches the file in 2 MB Range chunks, assembles the bytes, then hands a data URL to `chrome.downloads` (download starts in the background) → **complete file**.
- Advantage: **immune to obfuscation/protocol changes** (no player.js parsing, no HMAC computation) — it only reuses signed URLs the page already succeeded with.
- Title/duration: the content script's `readYtPlayerResponse()` parses `ytInitialPlayerResponse` inside `<script>` tags (verified to correctly extract title/lengthSeconds).

## Verified so far (this environment, no Chrome, pure HTTP + Node)
- ✅ Fetched a real YouTube watch page (dQw4w9WgXcQ); `readYtPlayerResponse` logic correctly parsed title, formats(1)+adaptive(26), and progressive itag18 containing signatureCipher.
- ✅ Retrieved player.js (`/s/player/.../base.js`, ~3MB); **confirmed ytdl-core markers are dead** (`decipher marker present: false`).
- ✅ S-ABR endpoint: 403 without Referer; 200 + 96-byte Umpire manifest with `Referer` (decoded nested base64→protobuf containing videoId + 40-byte token).
- ⚠️ **Could not produce a playable file in this environment**: no Chrome here, so no real "format chunk signed URLs issued by the page" to verify the Range-chunked fetch (`vdl:fetch-range`). **Keison-5741 needs to confirm in Chrome for ~30 seconds** (see below).

## Completed work (project `/data/projects/video_downloader/`, GitHub: `Keison-5741/video_downloader`)
- `manifest.json`: MV3, `downloads/storage/activeTab/tabs/scripting` + `<all_urls>`; content scripts: `main-hook.js` (MAIN world, document_start) + `content.js` (document_idle), both `all_frames`; also declares `web_accessible_resources: ["main-hook.js"]` so `mse-inject.js` injection works under strict CSP.
- `background.js` (SW): `vdl:download-url` (chrome.downloads, sanitized filename/saveAs/uniquify), `vdl:fetch-url` (fetch proxied as base64, bypassing CORS), `vdl:fetch-range` (Range-based chunk fetch), `vdl:get/set-state`, `vdl:ensure-mse` (re-registers the MAIN-world hook); `action.onClicked` toggle (with script re-injection fallback); `ensureMainHook()` on `onInstalled`/`onStartup`. **Removed** the dead `registerContentScripts`→`mse-hook.js` registration (file doesn't exist, failed silently).
- `content.js`:
  - Detection: `<video>/<audio>` + `performance` resources + MutationObserver + 4s polling; classification blob/hls/mp4/webm/dash/ogg/m4s/ts.
  - **YouTube network interception**: `isYouTubeWatchPage` / `readYtPlayerResponse` / `refreshYtMeta` / `addYtStreamUrl` / `ytStreamDownloadUrl`; `init` listens for `vdl:net-url` (YouTube → `addYtStreamUrl`, everything else → `addCapturedUrl`).
  - **Full-file download (buffer-independent)**: `addCapturedUrl()` builds HLS items from captured `.m3u8`, FULL items from direct mp4/webm/ogg, and auto-groups `.ts`/`.m4s` by directory (`segGroup`); `downloadSegmentsFull()` fills from the first index by incrementing a template until the end (stops after 3 consecutive failures); HLS downloads via the complete playlist.
  - Download routing: direct (mp4/webm/ogg)→chrome.downloads; HLS→fetch m3u8/AES-128 decrypt/merge segments→Blob (segments concatenated in index order to avoid concurrency races); blob(MSE)→**passive MSE export** (the content script no longer drives the `<video>`; it simply merges whatever deduped chunks the hook has already accumulated, or shows a hint to use the VID/AUD direct cards); YouTube S-ABR control endpoints (`sabr=1`) create no card and no download; on YT stream failure the code goes through the passive MSE export path.
  - **Cancel download**: the "✕ 取消" button in the progress row (`AbortController`); aborts the writer mid-HLS-write, the segment-fill loop, and playlist/MSE loads via an abort race; any card's cancel aborts immediately and restores progress/button state; mirrored cards (e.g. an MSE card routed to HLS) share one controller via `activeAbort` and a reverse lookup.
  - **Layout fix**: media cards now show "thumbnail + title" on top and the Download row full-width at the bottom (`.vdl-media-bar`); redundant select removed; resolution/stream type shown as badges (`.vdl-badge2/3`); Rename moved into the menu.
  - Shadow-DOM dark UI, inline CSS (`VdlCSS`), draggable, Toast, settings modal. **The bottom-right floating button (`.vdl-handle` FAB) has been removed** — the panel now opens from the toolbar icon.
- `main-hook.js` (MAIN world): hooks `window.fetch` + `XMLHttpRequest.open` to intercept `videoplayback` (range optional) and generic `.m3u8/.mpd/.ts/.m4s/.mp4/.webm/.mov` requests; **filters `sabr=1` S-ABR control endpoints**; hooks `SourceBuffer.appendBuffer` to accumulate MSE and answers `vdl:mse-get`/`vdl:mse-ping` (dedupe: repeated identical chunks keep only the first copy; stats include `dup`; `bufferedEnd` is set by content after full collection).
- `mse-inject.js` (isolated, document_start): injects `main-hook.js` into the MAIN world (fallback complementing the manifest-declared MAIN script, sharing the `__VDL_MAIN_HOOK__` guard).
- `icons/`: 16/32/48/128.
- `README.md`: bilingual Traditional Chinese / English (features, limitations, installation, usage, architecture).

## Known limitations
- **Complete YouTube download (⚠️ still broken)**: the `signatureCipher` auto-solve path (`content.js` → MAIN-world boot → yt-dlp/ejs solver) is verified offline (`curl --range` → 206), but in a real browser it never runs: trace diag shows `resp:true, n:1` (one `ytInitialPlayerResponse` parsed) with `fmt:false` (its formats carry no `signatureCipher`), so `yt-sig-solve-start` / `yt-solver-loaded` never appear. The VID card's URL is an unsigned captured `videoplayback`; its Range fetch fails with `Failed to fetch` (both SW and direct page fetch); the extension then falls back to passive MSE export. See the new entry under Dead ends.
- **Still usable**: play a few seconds so the player issues chunk requests and a signed URL is captured (network-interception path) → VID/AUD download; or the blob card's passive MSE export (buffered fragments only, not the full file).
- If the page player saved a `fetch` reference before document_start (rare), capture may be missed → not seen so far.
- Multiple qualities: one item per captured chunk base (Video/Audio classification); adaptive audio/video are separate files (no mux yet).
- Pure MSE without a playlist can still be downloaded fully: the extension plays the `<video>` to the end and merges all unique chunks.
- The S-ABR control endpoint being mistaken for a stream is low risk (no-`range` filtered out); still no automatic "downloaded file too small" alert (could add a `chrome.downloads.onChanged` size check).
- DASH `.mpd` and SAMPLE-AES are still unsupported; `SubtleCrypto` requires a secure context.

## Pending: Keison-5741 to test (report back results)
1. chrome://extensions → Reload the extension → **F5** on a YouTube watch page.
2. Click the extension icon to open the panel, **play the video for 5–10 seconds**.
3. Items tagged `VID` (Video) / `AUD` (Audio) should appear; click Download on `VID`.
4. Confirm: (a) panel layout looks normal; (b) the downloaded file is **complete and playable** (tens of MB, not 133KB).
5. If still a tiny file/403 → open DevTools Console and paste back the `[VDL-NET]`/`[VDL]` logs and Downloads status, and I'll fix it.

## Dead ends (recorded)
- **[2026-12-15 debugging round] signatureCipher solving never runs in-browser**:
  - `tools/yt-sig.mjs` works offline (itag=18 solved, `curl --range 0-1023` → 206; spec len 104 < `s` len 105). The MAIN-world boot (`vdl-yt-solver-boot.js` + `.gl` bundles) round-trips fine in an offline vm.
  - Three diag rounds: ① no `yt-sig-solve-start` (solve never invoked); ② with tracing `resp:true, fmt:false`; ③ after collecting all parsed responses + fallback, still `resp:true, n:1, fmt:false, fmt2:false` — i.e. **the `ytInitialPlayerResponse` the extension parses in-browser itself lacks a `signatureCipher` format** (likely a consent/stub or different-context response, not the one carrying `streamingData`). A `respInfo` diag (`sd/fmtN/cipherN/keys`, commit `5cf76a9`) is in place to confirm next round.
  - Even so, the VID card uses an unsigned captured URL; background `fetch-range` and direct page fetch both fail with `Failed to fetch` (mitigations added: SW `credentials:"omit"` first, direct page-fetch fallback, host diag; still failing). Likely cause: unsigned googlevideo URLs are rejected / have no CORS.
  - Bottom line: **not there yet**. Blockers are (a) reading the response that actually contains `streamingData`, and (b) unsigned URLs being undownloadable. The `refresh-yt-meta` trace and `respInfo` diag stay for the next attempt.
- **MSE capture of the full video**: the naive "save the current buffered window" path only yields a fragment because YouTube uses a sliding buffer window; this is now worked around by: (a) driving the video through its entire timeline so every segment is appended once, and (b) deduping repeated chunks. Do not revive the buffered-window-only MSE path for YouTube.
- **Deciphering signatureCipher (ytdl-core style)**: 2026 signatures use HMAC, markers are dead → abandoned (switched to network interception).
- **S-ABR manifest parsing**: private Umpire binary protocol, high blind-implementation risk → abandoned (switched to network interception).
- `content.css` fetched via fetch / `querySelector` through shadow DOM / isolated-world `SourceBuffer` patching → all fixed previously.

## Tooling
- `tools/yt-sig.mjs`: uses the yt-dlp/ejs solver to resolve a `signatureCipher` (e.g. itag=18) into a downloadable URL (curl Range verified 206). Requires `--player`, `--solver`, and the `meriyah`/`astring` deps in the environment.


---

# 第二輪（2026-12-15）：根因定位 + 修復落地（v1.1.0）

> 本節優先於上方「待 Keison-5741 實測」— 兩個卡點都已定位並修復，待實機驗證。

## 根因（Node 離線探測，非猜測）

對 `dQw4w9WgXcQ` 的真實簽名 URL 做完整 range/CORS 行為矩陣（7 組合 + preflight + EOF + 組檔）：

1. **卡點②「Failed to fetch」的真因是 CORS，不是簽名**：未簽名/過期 URL 被 googlevideo 拒為 **403，而 403 回應沒有 ACAO 標頭** → 瀏覽器只報 `Failed to fetch`。舊程式碼把 `range=` 去掉當 base URL 再擷，簽名就死了。
2. **`range` 不在 sparams 內** → 對已簽名 URL 任意覆蓋 range 不會破壞簽名（query 與 header 兩種寫法都實測位元組一致）。
3. **OPTIONS preflight**：`Access-Control-Allow-Headers` 含 `Range`（**不含 Referer** — Referer 非必填）；但 `Access-Control-Expose-Headers` **不含 `Content-Range`** → 頁面 context 的跨源 fetch 讀不到 total。
4. **EOF 行為**：query `range=` 起點 ≥ total → **HTTP 400**；Range header → **416**（`bytes */TOTAL`）。query range 回 200 + 精確 slice。
5. **innertube 側門**：`/youtubei/v1/player` 用頁面 INNERTUBE_CONTEXT（WEB/MWEB/clean/+client headers）一律 `UNPLAYABLE: "The page needs to be reloaded."`；ANDROID/IOS 直接 400 →  dependence on session cookies，只能當 best-effort 後備。

## 修復內容

### main-hook.js
- **NET hook 改發完整 URL + meta**（`{type:"vdl:net-url", url, yt:true, meta:{itag,ms,mm,mime,sq,range,hasSig}}`），不再只發去 range 的 base — content 端建 per-card **URL pool**，每個簽名 chunk URL 都是重播候選。
- **新增 ytcfg/ipr relay**：content 發 `vdl:yt-cfg-get` → MAIN world 回 `window.ytInitialPlayerResponse`（live）+ `ytcfg.get()` 的 `INNERTUBE_CONTEXT`/`INNERTUBE_API_KEY`/client version。

### content.js
- **`fetchYtPlayerResponse()` 三層梯子**：① relay 的 live window property → ② script-tag 掃描 → ③ innertube same-origin POST（10s 節流）。修掉「parse 到 consent/stub 版本、fmt:false」的卡點①。每次來源結果記 `yt-player-response` diag（via/sd/fmtN/cipherN）。
- **`addYtStreamUrl()` → pool 版**：`ytStreamSeen` 改 full-URL Map；卡片帶 `pool[]` + `itag`；`ytSeedScore()` 排序（signed +6、range 從 0 起 +3、sq 空 +1）。
- **`fetchYtStreamBytes(item, signal, onProgress)` → 策略梯子**：seed pool × 3 策略（`sw` Range header / `page` Range header / `page` query-range）。4MB chunks、3 並行、magic-byte 驗證（ftyp/moov/webm/TS/OggS，擋掉「133KB 小檔案」類假成功）、total 未知時 **400-walk** 結尾、AbortController 全程支援。實測兩策略組出 **byte-identical** 的 11,829,048B。
- **`refreshYtMeta()` async 化**：per-video cache（不再每 4s 掃 script）；sig-solve 路 15s 重試保留；`findCipherFormat`/`trySolveSignatureCipher` 抽離。
- **效能**：`render()` 加簽名比對（內容沒變不重建 innerHTML — 修掉每 4s 重建導致選單關閉/進度列閃爍）；MutationObserver 1.5s 節流（leading+trailing）；player.js（~3MB）快取；`fetchRangeDirect` 改 `credentials:"omit"`（googlevideo 不吃 cookie，PII 衛生）+ 416 抓 total。
- **>200MB 檔案**改走 `showSaveFilePicker` 寫盤（避開巨型 base64 message），失敗回退 data URL。

### background.js
- `fetchRangeAsBase64`：416 回應也從 `content-range: bytes */TOTAL` 回收 total。

### manifest.json
- **solver 三件套（~660KB MAIN world）只在 `*.youtube.com` / `*.youtube-nocookie.com` 載入** — 其他網站不再白白注入。版本 1.0.0 → **1.1.0**。

### tools/yt-sig.mjs
- `ytInitialPlayerResponse` 解析改 **brace-matching**（lazy regex 在 2026-12 watch 頁多抓 80,153 vs 正確 71,153 字元 → JSON.parse 爆）。
- `--deps` 相對路徑改 `path.resolve(cwd)`。離線實跑：exit 0、curl 206 verified。

## 驗證（Node + 真實 googlevideo）

- Range 行為矩陣、preflight、EOF、6-chunk 組檔 — 全記錄於本輪探測（見 git log 前文）。
- **ladder 演演算法移植測試**（`test-ladder.mjs`）：query walk → 11,829,048B；page 並行（2 chunks/199ms）→ 11,829,048B；**byte-identical**；seed 排序 `[10:range=0-, 10:no-range, 7:mid-file, 4:unsigned]` 正確。
- `node --check` 全過（content/main-hook/background/mse-inject/boot/yt-sig）。

## 待實機驗證（Chrome）

1. chrome://extensions → Reload → YouTube watch 頁 F5 → 開啟面板 → **播放 5–10 秒**。
2. 看 VID/AUD 卡出現（console 應有 `[VDL-NET]` capture + `yt-player-response` diag 顯示 `via:"window"` 或 `"script"`、`fmtN>0`）。
3. 點 VID 卡 Download → 進度顯示 MB/total → 完成後檔案應為**數十 MB 完整可播**（非 133KB）。
4. 失敗 → 匯出 diag（🔬 按鈕）：看 `yt-stream-probe-failed` 的 strat/error 組合、`yt-player-response` 的 via/fmtN。

## 已考慮但未做（記錄）

- **VID+AUD mux 成單檔**：目前兩卡各下一檔（itag 18 單檔路徑存在時優先）。
- **>200MB picker 路徑**：showSaveFilePicker 在 fetch 完成後呼叫，transient activation 可能已失效 → best-effort，失敗回退 data URL。
- **innertube ANDROID/IOS client 組合**：離實測 400，未深挖完整 client 引數；頁面內 same-origin + cookie 的版本理論上更穩，留待實機 diag 驗證。

---

# Round 2 (2026-12-15): root causes found, fixes landed (v1.1.0)

> This section supersedes "Pending: Keison-5741 to test" above — both blockers are located and fixed; awaiting on-device verification.

## Root causes (Node probes, not guesses)

Full range/CORS behavior matrix against a real signed URL for `dQw4w9WgXcQ` (7 combinations + preflight + EOF + reassembly):

1. **Blocker ② "Failed to fetch" was CORS, not signatures**: an unsigned/expired URL gets a **403 from googlevideo with no ACAO header** → the browser only reports `Failed to fetch`. The old code stripped `range=` into a base URL, killing the signature.
2. **`range` is not part of sparams** → overriding it on a signed URL never breaks the sig (query and header forms produce byte-identical slices).
3. **OPTIONS preflight**: `Access-Control-Allow-Headers` includes `Range` (**not** `Referer` — Referer is optional); but `Access-Control-Expose-Headers` lacks `Content-Range` → page-context cross-origin fetches cannot read the total.
4. **EOF behavior**: query `range=` with start ≥ total → **HTTP 400**; Range header → **416** (`bytes */TOTAL`). Query range returns 200 + exact slice.
5. **Innertube side-channel**: `/youtubei/v1/player` with the page's INNERTUBE_CONTEXT (WEB/MWEB/clean/+client headers) → always `UNPLAYABLE: "The page needs to be reloaded."`; ANDROID/IOS → 400. Session-cookie dependent → best-effort fallback only.

## Fixes

### main-hook.js
- **NET hook now emits the FULL url + meta** (`{type:"vdl:net-url", url, yt:true, meta:{itag,ms,mm,mime,sq,range,hasSig}}`) instead of only the range-stripped base — the content side builds a per-card **URL pool**; every signed chunk URL is a replay candidate.
- **New ytcfg/ipr relay**: content posts `vdl:yt-cfg-get` → MAIN world replies with the live `window.ytInitialPlayerResponse` + `ytcfg.get()` values (`INNERTUBE_CONTEXT`, `INNERTUBE_API_KEY`, client version).

### content.js
- **`fetchYtPlayerResponse()` 3-tier ladder**: ① relayed live window property → ② script-tag scan → ③ innertube same-origin POST (10s throttle). Fixes blocker ① (parsing a consent/stub response with `fmt:false`). Every outcome recorded as a `yt-player-response` diag (via/sd/fmtN/cipherN).
- **`addYtStreamUrl()` → pool version**: `ytStreamSeen` is now a full-URL Map; cards carry `pool[]` + `itag`; `ytSeedScore()` ranks seeds (signed +6, range-from-0 +3, empty sq +1).
- **`fetchYtStreamBytes(item, signal, onProgress)` → strategy ladder**: seed pool × 3 strategies (`sw` Range header / `page` Range header / `page` query-range). 4MB chunks, 3-way parallelism, magic-byte validation (ftyp/moov/webm/TS/OggS — kills the "133KB tiny file" class of fake successes), **400-walk** when total is unknown, full AbortController support. Both strategies reassembled a **byte-identical** 11,829,048B file in testing.
- **`refreshYtMeta()` made async**: per-video caching (no more 4s script scans); 15s sig-solve retry kept; `findCipherFormat`/`trySolveSignatureCipher` extracted.
- **Performance**: `render()` signature diffing (no innerHTML rebuild when nothing changed — fixes menus closing / progress flicker every 4s); MutationObserver throttled to 1.5s (leading+trailing); player.js (~3MB) cached; `fetchRangeDirect` switched to `credentials:"omit"` (googlevideo needs no cookies — PII hygiene) + recovers total from 416.
- **Files > 200MB** stream to disk via `showSaveFilePicker` (avoids one giant base64 message), falling back to the data URL.

### background.js
- `fetchRangeAsBase64`: 416 responses also recover the total from `content-range: bytes */TOTAL`.

### manifest.json
- **Solver trio (~660KB MAIN world) now loads only on `*.youtube.com` / `*.youtube-nocookie.com`** — no more injecting it on every page. Version 1.0.0 → **1.1.0**.

### tools/yt-sig.mjs
- `ytInitialPlayerResponse` parsing switched to **brace matching** (the lazy regex over-grabbed 80,153 chars vs the correct 71,153 on the 2026-12 watch page → JSON.parse blew up).
- `--deps` relative paths resolved against cwd. Offline run: exit 0, curl 206 verified.

## Verification (Node + real googlevideo)

- Range matrix, preflight, EOF, 6-chunk reassembly — all recorded this round.
- **Ladder algorithm port test** (`test-ladder.mjs`): query walk → 11,829,048B; page parallel (2 chunks/199ms) → 11,829,048B; **byte-identical**; seed order `[10:range=0-, 10:no-range, 7:mid-file, 4:unsigned]` correct.
- `node --check` passes on all six JS files.

## Pending on-device verification (Chrome)

1. chrome://extensions → Reload → F5 a YouTube watch page → open panel → **play 5–10 seconds**.
2. VID/AUD cards should appear (console: `[VDL-NET]` capture + a `yt-player-response` diag showing `via:"window"` or `"script"`, `fmtN>0`).
3. Click Download on VID → progress shows MB/total → the file should be **tens of MB, complete and playable** (not 133KB).
4. On failure → export diag (🔬): check `yt-stream-probe-failed` strat/error combos and `yt-player-response` via/fmtN.

## Considered but not done (recorded)

- **VID+AUD mux into one file**: the two cards still download separately (itag 18 progressive path remains the single-file option).
- **>200MB picker path**: `showSaveFilePicker` is called after the fetch completes, so transient activation may have lapsed → best-effort, falls back to the data URL.
- **Innertube ANDROID/IOS client combos**: 400 in offline probes, full client-argument sets not exhausted; the in-page same-origin + cookie variant should be more reliable — pending on-device diag.

---

## 第三輪（2026-12-15）：diag 實機回報 → 離線重現 → session binding 假說（v1.1.2）

### Keison 實機 diag（12:27，macOS Chrome/159）

三層階梯全接通：`yt-player-response via:"window"`（fmtN:31、cipherN:0、title ✓）——卡點①確認修復。
但 NET hook 捕到 `itag=18, hasSig:true` 後，replay **2 seeds × 3 策略全死**：

- `sw` → **HTTP 403**（SW 無 CORS，看到的是伺服器真拒绝）
- `page` / `query` → Failed to fetch（= 無 ACAO 的 403）
- fallback → MSE blob 2,840,378 B / bufferedEnd 13.26s（又是一個「碎片檔」）

### 離線重現（同一支片 j0CJeGZMO34「臺灣的海底電纜」）

1. **watch 頁的 `ytInitialPlayerResponse` 是 URL-stripped response**：fmtN=30、**urlN=0、cipherN=0** —— 30 個 format 一個 URL 都沒有，只剩 `serverAbrStreamingUrl`。這解釋了舊 diag 的 `fmt:false`/`fmt2:false`（不是 response 壞，是**這種片本來就沒有 per-format URL**）。
2. itag 清單 137…399（含 AV1）**沒有 itag 18** → 實機捕到的 itag=18 是 **player runtime 發出的簽名 URL**，頁面靜態 response 裡不存在。
3. innertube（帶完整 cookies）→ `UNPLAYABLE「必須重新載入頁面」`。
4. **yt-dlp 2026.12.12 對同一支片 → 47 formats 全部有 URL**（https + m3u8_native + mhtml），http_headers 只有 UA/Accept/Accept-Language/Sec-Fetch-Mode（無 Referer/Cookie/Session）。

### 矩陣測試（yt-dlp 發出的真實 URL，10 種組合）

as-is+Range / rebuild+Range / rebuild+query / string-strip+query / ±Referer / mid-file → **全部 206/200、byte-identical**。
`rebuild changed url? false` —— URL 無 range/sq，URLSearchParams round-trip 無損 → **「外掛重組弄壞 URL」理論死亡**。

### 剩下的唯一系統性差異 → issuance-time session binding 假說

同一類 URL，Node replay 全過、瀏覽器 replay 全 403。差別在**發行上下文**：

- yt-dlp 的 URL：發行時**沒有** session header → replay 免 header 也過。
- player 的 runtime URL：發行時在**播放 session 內**（googlevideo 的 ACARH 白名單特別收了 `X-Playback-Session-Id`，就是預期它會出現在 cross-origin 請求裡）→ 離開 header replay → **403**。

此假說同時解釋 Rick Astley 那一輪的 cipher-era URL（頁面 render 時發行、無 session 綁定 → Node replay 過）。

### v1.1.2 變更

1. **main-hook**：fetch `init`/`Request` + XHR `setRequestHeader` 攔獲 `X-Playback-Session-Id` → `meta.session`（XHR 的 emitNet 從 open 移到 send，才看得到 headers）。
2. **content**：`item.session` + 全域 `ytLastSession`；sw/page/query 三條 replay 路徑全部帶 session header。
3. **ytRangeHeaderUrl / ytRangeQueryUrl → 字串級 strip**：byte 級保留其餘參數的原始編碼（URLSearchParams 會整條 query 重序列化）。實測：clean seed 剝完與原版 byte-identical；帶 range+sq 的 seed 也剝得乾淨。
4. **background**：`!ok` 時取 response body 前 400 字（`errorBody`）→ googlevideo 的 403 拒絕原因直接進 diag。
5. **capture diag 富參數**：expire/sq/range/pot/otf/gir/keepalive/clen/**sparams**/lsparams/c/met/mv/session —— `sparams` 會列出所有被簽名的參數名。
6. **ytPlainUrlFormats**：live window response 若帶 URL 直接收編成卡（不必等 NET capture）。
7. **render blob 去重**：有 ytStream 卡時隱藏 blob 碎片卡（修「為什麼兩個檔」）；blob item 留在 `items` 裡當 fallback。

### 「為什麼下載拆成 2 個檔」

blob 卡（MSE 被動攔截的滑動視窗碎片，2.8MB/13s）＋ VID 卡（完整串流）是**兩張獨立的卡、各按各的下載**；VID 卡 ladder 全死時又自動 fallback 再下一次 blob → 一次操作最多吐兩個檔。v1.1.2 之後面板只顯示 VID/AUD 卡。已知殘餘：DASH 片 VID+AUD 兩張卡仍是兩檔 —— 未來 mux（ffmpeg 合成）列為 TODO。

### 實機測試步驟

Reload 外掛 → 播 10–30 秒 → 按 VID 卡 Download → 匯出 diag。檢查點：

- `yt-stream-capture` 的 `session:Y/N`、`sparams`、`pot`
- `yt-stream-probe-failed` 的 `body=`（403 拒絕原因）與 `sess:Y/N`
- `yt-stream-fetched` 的 `via`（哪條策略打通）
- `yt-plain-urls`（live response 有沒有自帶 URL）

---

## 第三點五輪（2026-12-15）：diag #2 → visionos 突破（v1.1.3）

### diag #2（12:47，僅 18 條）

- v1.1.2 有載入（錯誤字串帶 `session:N`），但 **`sess:"N"`** — hook 沒捕到 `X-Playback-Session-Id`：player 的 videoplayback 請求沒帶它（或走 hook 看不到的路徑）。
- 兩族 seed 死法不同：`sn-t0a7lnee`×2 → SW **TypeError**（網路層）＋ page/query Failed to fetch；`sn-q5q5uf-un5l`×1 → 三策略乾淨 **HTTP 403**。
- 403 **body 是空的**（errorBody 沒內容）→ 下一輪靠別線索。
- 截圖兩檔：`_1.mp4` 1.6MB ＋ `_2.mp4` 715KB ≈ 2.3MB ＝ MSE 總 bytes。

### Code 考古

- **兩檔之謎**：`downloadMse` — `tracks.length===2` → `muxIntoSingle()` → **靜默回 null**（diag 無 `mse-mux-failed`）→ else 分支逐軌存 `_1/_2`。null 路徑：trackKind 認不出／**找不到 moov**（hook 在播放後才安裝 → 緩衝只有 moof/mdat、沒有 init segment 的 moov）／找不到 trak。
- **diag ring** 在 background storage.local（跨 reload 持久）→ 18 條＝按過 reset；capture 條目在 reset 前。

### yt-dlp verbose → **visionos client**

- `Downloading visionos player API JSON`：無 JS runtime → `_DEFAULT_JSLESS_CLIENTS = ('visionos',)`。
- `_base.py` 配方：clientName `VISIONOS`／clientVersion `1.02`／client_name `101`／deviceModel `RealityDevice17,1`／**無 GVS_PO_TOKEN_POLICY**／`REQUIRE_JS_PLAYER: False`。
- `generate_api_headers`：`X-YouTube-Client-Name/Version` ＋ `X-Goog-Visitor-Id` ＋ Origin ＋ client UA。

### Node 重現（innertube-visionos2.mjs）

GET watch 頁（收 cookies）→ visitorData（452 字元）→ POST visionos innertube：

- **play: OK｜fmtN=28｜urlN=28｜cipherN=0**（137…399 完整 DASH 梯＋`hlsManifestUrl`）
- **REPLAY as-is+Range → 206** `bytes 0-1023/33292101` `ct=video/mp4` magic `ftyp dash`
- **REPLAY bare（零自訂標頭）→ 206** ← 無 session 繫結、無 PO token、無 Referer
- host `rr2---sn-q5q5uf-un5l` — **與 Keison diag 403 seed 同族**：同一台主機，差別只在發行上下文（player session vs innertube visionos）。
- HLS manifest（15 條）非 muxed（各為單品質串流）→ 單檔仍走 mux。

### v1.1.3 變更

1. main-hook relay ＋ `visitorData`（ytcfg VISITOR_DATA）。
2. `fetchYtVisionosResponse()` — content script 同源 POST innertube（VISIONOS context、credentials include、X-YouTube-Client-Name/Version/Visitor-Id）。
3. `trySolveSignatureCipher` 新順序：page plain-url harvest → **visionos POST**（15s 節流；失敗 15s 重試）→ cipher solver。
4. `harvestYtPlainUrls()` — best video＋best audio 各一卡（pruneYtStreams 同 tag 會刪舊卡），runner-up 各 2 條進 pool 當種子。
5. `manifest.googlevideo.com` 守衛（ytPlainUrlFormats ＋ addYtStreamUrl）。
6. muxIntoSingle 三個 null 路徑加 diag `mse-mux-null`（why: kind/moov/trak）。
7. fallback 命名 `_video.mp4`／`_audio.mp4`（取代 `_1/_2`）。
8. `ytMeta.hls` 存 hlsManifestUrl（未來單檔用）。

### 實機測試

Reload 外掛 → F5 → 播 10–30 秒 → VID/AUD 卡應直接出現（diag `yt-visionos`: play OK, urlN 28）→ 按 Download → 看 `yt-stream-fetched` 的 via＋bytes。VID＋AUD 仍是兩檔（DASH 本質）；合一靠 mux 或未來 HLS 單流。

---

## 第三輪半之二（2026-12-15）：diag #3 → visionos 被 itag-18 截胡（v1.1.4）

### diag #3（13:29，13 條）

- `yt-player-response via:window urlN:1` — 這輪 window response 帶了 **1 條 URL：itag 18**（WEB 發行、`gir:Y`、`clen:18393740`、sparams 含 xpc/pcm2/spc/vprv）。
- `yt-plain-urls {src:"page", n:1, itags:"18"}` → harvest **early return + done=true** → **visionos 分支沒執行到**（v1.1.3 把 harvest 放在 visionos 前面）。
- 那條 itag-18 是 **player session-bound URL** → 三策略全 **403** → fallback MSE（6.07s、2.2MB、71 appends）。
- `mse-mux-null {why:"kind", kinds:"/"}` — 兩個 buffer 的 trackKind 都回 null，且 **沒有 `mse-track-kind` diag** → 死在 `!moov` 第一道關 → **緩衝裡沒有 init segment**（hook 是 document_start 應該捕到 — 待 forensics 確認）。
- 只有一筆 bg-download-changed（id 1324）— 第二筆應該在 export 之後。

### HLS manifest 查驗（Node curl）

- 229/233/234 的 manifest 都是 **media playlist（非 master）**：229=video（avc1）、233/234=audio（`goi/133` 引用 init itag）— **無 EXT-X-MEDIA、非 muxed**。
- → HLS 也是兩軌；單檔只能靠 mux。

### v1.1.4 變更

1. **C17 visionos-first**：trySolveSignatureCipher 順序改為 visionos POST → page harvest → cipher solver。window response 帶 player-issued URL（會 403 的那類）不再截胡。
2. **C18 self-heal**：`yt-stream-failed-fallback` 時重置 `ytSigState.done=false`＋`ytVisState.lastTry=0` → 下一輪自動重發 visionos 拿新 URL。
3. **H2/H3 hook mime＋forensics**：entryFor 記錄 `SourceBuffer.mimeType`；mse-get 回傳 `mimes`＋每 buffer 的 `{mime, chunks, total, head(16B hex), ftyp, moov}`（掃前 1MB）。
4. **C13 `mse-forensics` diag**：init 到底在不在緩衝裡，下一輪直接看。
5. **C14/C15 kind hints**：downloadMse 用 mime 對齊 tracks/hints；muxIntoSingle 收 kindHints（trackKind null 時用 mime 判）；fallback 命名 `_video.mp4`/`_audio.mp4`。
6. **C16 trackKind no-moov diag**：`{moov:false, moof:?, bytes:?}`。
7. manifest 1.1.4。

### 待解（v1.1.5 候選）

- **init segment 為什麼不在緩衝裡**（document_start hook 應該捕到第一顆 init append）→ 看 `mse-forensics` 的 head/ftyp/moov。
- **單檔 mux**：若 init 真缺 → 從 seed URL fetch init（range 0-128KB，parse ftyp+moov）補進 mux；codec 匹配靠 mime hint＋visionos formats 對照。
- VID＋AUD 兩卡＝兩檔（DASH 本質）；單檔要嘛 mux 成功、嘛 future HLS。

---

## 第三輪半之三（2026-12-15）：diag #4 → `ms=aub` 萬有引力（v1.1.5）

### 好消息：visionos 實機打通

- AUD 卡 `yt-stream-fetched {bytes:12072337, via:"sw"}` — **完整檔、不用先播**、進度條正常。
- 12,072,337 B＝itag 251（opus ~11.4min）**完整音軌**，不是碎片。

### Bug #1：VID 卡蒸發（本輪主菜）

visionos URL 的 query 全帶 **`ms=aub,rdu`**（音訊、影片、全部格式都嘛）：

```js
const isAudio = /au/.test(ms) && !/vi/.test(ms) && itag !== "18";
//              "aub,rdu" 含 "au" → TRUE → 全部標 AUD
```

後果鏈：
1. harvest 加 VID 卡（137）→ **標成 AUD** → 卡 A（id hash 用 mime=video/mp4）
2. 再加 AUD 卡（251）→ 也是 AUD → `pruneYtStreams(keepTag="AUD")` → **卡 A 被剪掉**
3. `pushSeed(vids[1..2], "VID")` → `items.find(tag==="VID")` 找不到 → 種子全丟
4. items = **[AUD(251), blob]** — 與 diag 100% 吻合；使用者按唯一的卡 → 12MB 音訊＝「只有下載一點點」

舊 `/au/` 啟發式只吃過 player-issued URL（itag 18 有 `itag !== "18"` 護衛擋著），visionos 是第一次大量餵進「每條 URL 都 ms=aub」的世界 → 第一次踩爆。

### Bug #2：16MB diag

`bg-download-ok` 記 `redactUrlText(msg.url)` — 該函式只遮 query 值，**data: URL 沒有 query** → 整條 base64（12MB→16M chars）進 ring＋匯出檔。Discord 收到的文件又被截到 5KB。

### Bug #3：附檔名誤標

- `ext = tag==="AUD" ? "m4a"` 硬編碼 → webm/opus 存成 .m4a
- data URL mime 硬編碼 `data:video/` → 音訊標 video/mp4
- video/webm（248/399）→ kind mp4 → .mp4 誤標（潛在）

### v1.1.5 變更

1. **T1 mime-first tag**：`?mime=` 優先（visionos URL 都有），無 mime 才退 ms/mm 啟發式；itag 18 恆 VID；AUD kind 依 mime 分 webm/ogg。
2. **T3** 卡物件存 `mime`；data URL mime 改用 `item.mime`（fallback ext 對映）。
3. **T4** `redactUrlText`：data: → `data:<mime>;base64,…(N chars)`。
4. **T5** harvest 直接傳 `mimeType`（不靠 query 解析）。
5. **T6** `yt-stream-capture` diag 加 `mime/kind/ext`。
6. 離線重跑模擬：137→**VID/mp4**、251-drc→**AUD/webm**、248→VID/webm、399→VID/mp4 ✓。
7. manifest 1.1.5。

### 待解（v1.1.6 候選）

- **mux init segment**：本輪全走串流下載、沒觸發 MSE → `mse-forensics` 還沒拿到資料。
- **單檔**：VID+AUD 兩卡兩檔（DASH 本質）→ mux 或 future。
- `sess:"N"` 未解（不阻塞了 — visionos URL 免 session）。

---

## 第三輪半之四（2026-12-15）：diag #5 → 混合容器＋findBox 自我擊破（v1.1.6）

### diag #5（13:58、12 條、按 blob 卡走 MSE）

`mse-forensics` 首次出機：

```
?|49|715455|-|-|1a 45 df a3 9f 42 86 81 01 42 f7        ← buffer 0：EBML/WebM
?|78|1606254|ftyp|moov|00 00 00 1c 66 74 79 70 64 61 73  ← buffer 1：MP4 ftyp-dash
```

curl 真 URL 對照（ytdlp-v.json）：

| itag | codec | head |
|---|---|---|
| 137 | avc1 | `ftyp dash…iso6 avc1 mp41` ＋ moov@28 |
| 399 | av01 | `ftyp dash…iso6 av01 mp41` ＋ moov@28 |
| 140 | mp4a | `ftyp dash…iso6 mp41` ＋ moov@28 |
| 248 | vp9 | EBML `1a 45 df a3…webm` |
| 251 | opus | EBML（`clen=12072337`＝使用者 13:42 下載檔 ✓ 完整） |

→ **MSE 兩軌＝MP4＋WebM 混合容器**（一條 ftyp-dash、一條 EBML）。

### 三個 Bug

1. **findBox 自我擊破**：forensics（無腦 pattern、不驗 size）看到 moov✓；findBox 同一 pattern **第一次命中驗證 size 失敗就 `break` 整個迴圈** → 樣本資料裡的假 "moov" 字樣擊殺掃描 → `moov:false`×4。
2. **`sb.mimeType` 空**（SABR/managed）→ forensics 首欄 `?`、kindHints 全死。
3. **trackKind 只認 MP4 box** → EBML 軌必然 null → `kinds:"/"` → mux-null → fallback **兩軌硬編碼 `.mp4`＋`video/mp4`**（WebM 軌也誤標）→ id 1333/1334 → USER_CANCELED×2。

### items=[blob]：VID/AUD 卡又不見

13:58 測試時 v1.1.5 是否已載入無法確認（push→pull→reload→F5 時間軸很緊）→ 加 `yt-harvest` diag（src/vids/auds/itags/vid）下輪揭曉。

### v1.1.6 變更

1. **P1 findBox chain-walker**：先從 offset 0 走 box 鏈（size/type 逐箱驗證，假陽性直接跳過），斷鏈才退 unanchored pattern scan（**continue 不 break**）。
2. **P2 trackKind EBML-aware**：`1A 45 DF A3` 頭 → CodecID pattern scan（V_VP8/V_VP9/V_AV1→video；A_OPUS/A_VORBIS/…→audio；Tracks 在 clusters 之前，首命中即本軌）；無 moov 時 **ftyp brands fallback**（avc1/av01→video）；diag 加 `container/brands/bytes`。
3. **P3 fallback 副檔名**：per-track 容器探測 → `.webm`/`.mp4`＋Blob type 對齊。
4. **P4 `yt-harvest` diag**：harvest 結果（含 plain:0 路徑）＋ currentVideoKey。
5. 單測 T1-T5 全過（假 moov 擊殺場景、webm audio/video、brands、真 137 head）。

### v1.1.7 路線圖：opus EBML→MP4 remux（單檔）

ffmpeg 實測模板（probe251.webm → probe251.mp4）：

- **dOps box 19B**：`00 00 00 13 64 4f 70 73 | 00 02 01 38 00 00 bb 80 00 00 00 00 00 00`
  ＝ Version 0 / Channels 2 / PreSkip 312 / SampleRate 48000(BE) / Gain 0 / Mapping 0
- **stsd sample entry fourcc＝`opus`**（75B，含 dOps 子箱）
- 需做：EBML cluster  walked → SimpleBlock → Opus packets＋timestamps → stts/stsz/stco；trak 組裝；video 軌 moov/fragments 沿用现有 muxIntoSingle 骨幹。
- 前置：下輪 diag 確認 buffer 0/1 誰影誰音（`mse-track-kind {container:"webm", kind:…}`）。

---

## 第三輪半之五（2026-12-15）：diag #6 → ArrayBuffer type bug（v1.1.7）

### diag #6（14:15、12 條、v1.1.6 已載入）

`mse-track-kind` 四連 **`{moov:false, moof:false, brands:""}`** — brands 欄位是 v1.1.6 新加的（證已載入），但：

- buffer 0 頭部 `1a 45 df a3`＝EBML，**EBML 分支沒觸發**（沒有 `container:"webm"` diag）
- buffer 1 頭部 ftyp-dash，**ftypBrands 回 ""**
- chain-walker 連迴圈都沒進

### 根因：main-hook.js:92 送裸 ArrayBuffer

```js
out.push(merged.buffer); transfer.push(merged.buffer);
```

content 端 `requestMse` handler 原樣收進 `ev.data.buffers` → **trackKind/findBox/ftypBrands/mux 收到的全是 ArrayBuffer**：`bytes[0]`＝undefined、`bytes.length`＝undefined → 所有比較 false → 四次 diag 一模一樣。**trackKind 從第三輪開始從來沒見過位元組 — 五輪 mux-null 全是同一個 type bug**（moov/break 是第二層；forensics 在 main-world 端讀的是真 Uint8Array 所以看得到）。

離線重現：裸 AB → `{moov:false,moof:false,brands:""}` ×2（＝diag #6 位元組級吻合）；wrap 後 → `{container:"webm",kind:"audio"}`＋moov✓→video。

### v1.1.7 變更

1. **T1** `requestMse` handler：`buffers.map(b => b instanceof Uint8Array ? b : new Uint8Array(b))` — 收信邊界 wrap（view 不拷貝）。下游 trackKind/findBox/mux/Blob 命名全部復活。
2. **T2** `yt-solve` entry diag：vid/resp/fmtN — items=[blob] 之謎下輪揭曉。refreshYtMeta 每 4s poll → 第一次就 solve（746），所以 13:42/14:15 的 ring 零 yt-* ＝ ring 被 reset 過，不是 solve 沒跑。

### 下輪（diag #7）預期

- `mse-track-kind {container:"webm", kind:"audio"/"video"}` ← 誰影誰音
- `mse-track-kind {moof:…, video:…, audio:…, brands:"iso6 avc1 mp41"}` ← MP4 軌 codec
- `yt-solve {vid, resp:true, fmtN:47}`＋`yt-harvest {src:"visionos", vidItag, audItag}` ← 卡建沒建
- mux：kinds 判出 → vMoov✓ → aMoov（WebM 軌）null → `why:"moov"` → fallback `_video.mp4`＋`_audio.webm`（副檔名終於對）

### v1.1.8 路線：opus EBML→MP4 remux（單檔）

ffmpeg 模板已驗證（probe251）：dOps 19B `00 00 00 13 64 4f 70 73|00 02 01 38 00 00 bb 80 00 00 00 00 00 00`（ch=2/preskip=312/sr=48000 BE/gain=0/mapping=0）、stsd entry fourcc=`opus`（75B）。要做：EBML cluster walk → SimpleBlock → Opus packets＋timestamps → 組 audio trak（tkhd/mdhd/minf/stbl:stsd/stts/stsz/stco）→ 掛進 video moov → mdat。constant 960 samples/packet（opus 20ms@48k）起步。

---

## 第三輪半之六（2026-12-15）：diag #7 → 雙 WebM → WebM Mux（v1.1.8）

### diag #7（14:24、12 條、v1.1.7 已載入）

兩軌 head 皆 `1a 45 df a3`（EBML）→ trackKind 判對（v1.1.6 P2 生效）：
`{container:"webm", kind:"audio", 567860}`／`{container:"webm", kind:"video", 6686533}` →
mux 走過 kind 關 → **`mse-mux-null {why:"moov"}`**（muxIntoSingle 是 MP4-only，WebM 無 moov）→
fallback 存兩顆 `.webm`（1339/1340 complete，副檔名終於對）。

→ **最後一關＝WebM＋WebM → WebM mux**。

### 容器解剖（ref.webm 649B 模板＋ref4.webm 64k 對照＋ffprobe packet dump）

**SimpleBlock framing 定讞**（本輪最大突破）：

```
[a3]         element ID（0xA3 = SimpleBlock）
[size vint]  content size = data + 4（track 1B + tc 2B + flags 1B）
[track vint] 軌道號（0x81 → 1）
[tc i16 BE]  相對 timecode
[flags u8]   0x80
[data]       幀位元組（長度由 size 欄位界定）
```

- 5/5 實測吻合：7=3+4、314=310+4、203=199+4、211=207+4（ref 靜音 3B 幀、ref4 64k 199–310B 幀）
- pos 序列驗證：ref4 delta 317/206/214 ＝ 1+2+content
- Cluster：`1f 43 b6 75`＋size＋Timecode `e7 81`（absolute ms、**uint BE**）＋block 序列
- TrackEntry：CodecPrivate＝**OpusHead 19B 原樣** → mux 免 dOps 轉換、免算 CodecDelay
- BlockGroup `a0 93`：ffmpeg 只用在最後一幀（Skip Samples side data）— mux 用不到，全 SimpleBlock 即可
- EBML header 兩軌位元組級相同（36B）→ 直接沿用；Segment 改 unknown-size（`01 FF×7`）省總長計算
- **element data（TrackNumber/TrackType/Timecode）是 uint BE、只有 ID 和 size 是 vint** — 原型階段把 `01` 當 vint 讀（找不到 marker → w=8 垃圾值 32586809261931185）踩過這個坑

### 原型（Python → JS）

- probe251（audio 400KB 字首）＋probe248（video 400KB 字首）→ parse → TrackEntry 重編（1/2）→ Cluster 按 tc 排序交錯 → block track vint 就地改寫（同寬 vint）→ Segment unknown-size
- ffprobe：`opus,audio,48000,2`＋`vp9,video,1920,1080`、**零錯誤**（修正 uint/vint 前會報 Invalid track number）
- ffmpeg 完整解碼 rc=0、stderr clean；packets audio 1000／video 152
- **JS 版＝Python 版 byte-identical**（cmp 通過）＋parse-back 驗證（hdr 36、clusters 3、TEs 2、info ✓）
- 248 Info 實測：TimecodeScale=1,000,000（1ms）、Duration=683,841ms（與 251 同一片）、MuxingApp/WritingApp=`google/video-file`

### v1.1.8 變更

1. **webmMux**（content.js，271 行函式群）：
   - `webmVid`/`webmVint`/`webmIsUnk`/`webmWriteVint`/`webmMinWidth`/`webmConcat` — EBML 原語
   - `webmParse` — top-level Segment＋**bare Cluster**（MSE chunk 串接任何佈局都吞）；truncated cluster 標記
   - `webmTeKind` — TrackType(2=audio/1=video)＋CodecID(A_/V_) 分類，失敗退 trackKind
   - `webmPatchTe` — TrackNumber uint BE 同寬改寫
   - `webmRewriteBlocks` — A3 SimpleBlock／A0 BlockGroup 內 A1 Block 的 track vint 就地改寫
   - `webmMux` — EBML header(copy)＋Segment(unknown)＋Info(copy)＋Tracks(合併)＋Clusters(tc 排序)
2. **downloadMse 接線**：兩軌皆 EBML → webmMux 優先 → 單檔 `.webm`（toast「已存合併 WebM」）；失敗掉回 muxIntoSingle（MP4 路徑保留）；新 diag `mse-webm-mux-null {why:kind/info/te}`、`mse-webm-mux-failed {error}`、`mse-webm-mux-ok {bytes,clusters}`。
3. **tools/webm-mux-test.mjs** — 離線 harness（同函式群＋probe 輸入＋cmp 比對）。
4. manifest 1.1.8。

### 實機測試

Reload 外掛 → F5 → 播 10–30 秒 → 按 blob 卡 → Expect 單一檔 `標題.webm`：

- diag `mse-webm-mux-ok {bytes, clusters}`
- 失敗路徑：`mse-webm-mux-null {why}`／`mse-webm-mux-failed {error}` → 掉回兩檔
- 混合容器（WebM＋MP4）仍是兩檔（webmMux 只吃雙 WebM；MP4 mux 路徑不動）

---

## 第三輪半之七（2026-12-15）：diag #8 → webmMux 實機首航＋TDZ 大蟲（v1.1.9）

### diag #8（15:20、24 條、v1.1.8 已載入）— 兩次下載

**Attempt 1（15:20:25）— 4 buffers**：

- 41MB、appends 1629、forensics 四軌全 EBML：audio 1,086,589＋video 16,892,958＋audio 871,215＋video 22,278,233
- `tracks.length === 2` 不成立 → **mux 區塊整個跳過（零 diag）** → fallback 存 4 檔 → id 1345-1348 全 USER_CANCELED

**Attempt 2（15:20:46）— 🎉 webmMux 實機首航成功**：

- 2 buffers（audio 567,860＋video 11,774,840）→ **`mse-webm-mux-ok {bytes:11,741,045, clusters:7}`** → 單一檔 `.webm`
- id 1349（使用者砍掉是要寄 diag）

**中間（15:20:43）— yt 全鏈觸發但斷尾**：

`yt-player-response {fmtN:19, urlN:1}` → `yt-solve {resp:true}` → `yt-visionos {200, fmtN:17, urlN:17, hls:Y}` → `yt-plain-urls {n:17, itags:299,303,298,...}` → **然後沒有然後** — `yt-harvest` 沒 fires、items 仍 [blob]。

### 🐛 大蟲：addYtStreamUrl TDZ（v1.1.5 引入，殺光所有 ytStream 卡）

```js
842:  diag("yt-stream-capture", { ..., kind, ext });   // v1.1.5 T6 把 ext 加進 diag
851:  const ext = kind === "webm" ? ... ;               // 定義在 diag 下面 9 行
```

`const` TDZ → **每次 addYtStreamUrl 必拋 `ReferenceError: Cannot access 'ext' before initialization`**：

- git blame：842 行＝`31629f6`（v1.1.5，21:56:21）；851 行＝`a36f32f`（原始碼，ext 本來就在 diag 下面）
- v1.1.5 commit 後 **2 分鐘** diag #5 匯出（21:58:37）→ **items=[blob] 首次出現＝v1.1.5 拉下那一刻**，此後每輪都是 [blob]
- 佐證一：`yt-stream-capture` 在 diag #4 之後任何一輪都没出現過（object literal 在 diag() 呼叫前求值 → 炸在函式裡 → 永遠記錄不到）
- 佐證二：`yt-plain-urls` fires 但 `yt-harvest` 永遠跟著死（炸點在兩者之間）
- 影響鏈：harvestYtPlainUrls @602/606 拋穿（無 try/catch）→ VID/AUD 卡全死 → ytBlobHidden 失效 → 使用者只看得到 blob 卡 → 全部下載走 MSE 被動路徑
- node -e 實錘 TDZ 規則

### v1.1.9 變更

1. **TDZ 修**：`const ext` 移到 capture diag 之前（附 blame 註解）。
2. **harvest try/catch**：addYtStreamUrl×2＋pushSeed 包 try/catch → 新 diag `yt-harvest-failed {src, error}`（同類炸點直接現形）。
3. **webmMux N-track**：`length !== 2` 靜默 null → 分組架構：aG/vG 依 kind 收集所有 buffers、clusters 跨 buffer 合併＋tc 全域排序、block track vint 1/2；`why:"tracks"` diag；ok diag 加 `bufs`。**2-track 輸出位元組級不變**（cmp 迴歸通過）。
4. **downloadMse**：`=== 2` → `>= 2`＋`tracks.every(isWebmBuf)`（N 軌全 WebM 也走 webmMux）；MP4 path 維持 `=== 2`。
5. Harness N-track 測試：[a,a,v] → 907,005 B、clusters 5、ffprobe 雙軌、ffmpeg rc=0（dts warning＝合成輸入重複 timecode 屬預期）。
6. manifest 1.1.9。

### 實機測試（diag #9）

Reload → F5 → 播 10–30 秒：

- **VID/AUD 卡應該回來**：`yt-stream-capture` 首次開火＋`yt-harvest {vids, auds, vidItag, audItag}` 揭曉 visionos 17 個 url 的組成（前 12 個 itag 全 video-only — 剩 5 個有沒有 audio 是diag #9 第一個答案）
- blob 卡被 ytBlobHidden 收起（有 ytStream 卡時）→ 點 VID 卡走串流路徑、點 blob 卡走 MSE 路徑都通
- 4 buffers 情境 → 單一 `.webm`（N-track webmMux）
- 若 harvest 還有炸點 → `yt-harvest-failed {error}` 直接給解答

---

## 第三輪半之八（2026-12-15）：diag #9 → 卡回來了＋64MiB 大蟲（v1.1.10）

### diag #9（15:30、54 條）— v1.1.9 三線全開花

**items: AUD｜VID｜blob — 卡片迴歸** 🎉

- `yt-stream-capture` **首次開火** ×2：VID itag 299（avc1.64002A 1080p60 mp4、clen 105,456,567）＋AUD itag 251（opus webm、clen 2,701,576）
- `yt-harvest` **首次開火**：`{plain:17, vids:12, auds:5}` — 17＝12 影像＋5 音訊（「前 12 個 itag 全 video-only」之謎揭曉）
- TDZ 修確認（git blame：diag 行 31629f6/v1.1.5 vs const 行 a36f32f）

**AUD 卡實測全通**：339ms fetch 2.7MB（via sw）→ `bg-download-ok id=1351`（3.6M chars data URL）→ complete ✅

**VID 卡**：9.7 秒 fetch 完 105MB → 💥 `yt-stream-bg-result {ok:false, error:"Message exceeded maximum allowed size of 64MiB"}` → `yt-stream-failed-fallback` → self-heal → 重新 harvest（卡片去重 ✓）→ MSE → **`mse-webm-mux-ok {bytes:34,731,135, clusters:20, bufs:2}`**（`bufs` 欄位＝v1.1.9 執行證據）→ id=1352 complete（34.7MB、只有 29.4 秒 buffered）

### 🐛 64MiB 大蟲解剖

- 唯一爆點＝最後一段 handoff：content `btoa(105MB)` → 140MB data URL → 單條 `vdl:download-url` message
- chunk fetch 段沒事（`YT_STREAM_CHUNK=4MB`，每段 message ~5.3MB base64）
- **FSA >200MB 路徑救不了**：`showSaveFilePicker` 要 transient user activation（~5s），fetch 跑了 9.7s → activation 過期 → SecurityError → 掉回 data URL → 炸。**48–200MB 是未探帶**
- `saveBlob`（MSE 路徑）＝content realm blob＋anchor click → 不經 runtime.sendMessage → **無上限**（id 1349/1350/1352 三度實證，含 34.7MB）

### v1.1.10 修法：handoff ladder（content.js only，background 零改動）

```
<= 45MB raw  -> data URL 單條 message（45MiB→60MiB base64，留 4MiB 餘量；saveAs/ext 語義保留）
>  45MB      -> showSaveFilePicker（gesture 還活著時）
              -> 否則 saveBlob（anchor click，MSE 路徑實證機制，任意大小）
```

- 新 diag `yt-stream-anchor-saved {bytes, file, mime}`；`bg-download-changed` 照常給 id
- 離線驗證：ladder 模擬 9/9、Blob([105MB u8]) size OK、45MiB base64 邊界 60MiB < 64MiB
- 已知取捨：>45MB 忽略 saveAs 設定（anchor 靜默存 Downloads）；picker 成功時才有檔案選位
- Future：>300MB 想零記憶體雙持＝pre-picked FSA handle 串流寫盤（未做）

### 實機測試（diag #10）

點 VID 卡（105MB）：expect `yt-stream-anchor-saved {bytes:105456567}`（或 picker）→ `bg-download-changed id=NNNN complete` → Downloads 裡完整 105MB mp4（ffprobe 應見 683.8 秒、avc1 high）

---

## 第三輪半之九（2026-12-16）：diag #10 →「105MB 沒聲音」→ 四蟲連修（v1.1.11）

### diag #10（15:39、68 條）— anchor 路徑首航成功，但檔案無聲

- **ladder 實證** ✅：VID 卡（itag 299）click → `yt-stream-fetched {bytes:105456567, via:"sw"}`（3.0 秒）→ **`yt-stream-anchor-saved`（38ms）** → `id=1354 complete` — 64MiB message cap 蟲正式封頂
- **USER 回報**：「點了 VID 卡確實 105MB 的 mp4 但沒聲音」→ 根因單純：**299 是 DASH video-only**，聲音在 251（opus webm）→ 跨容器 VID＋AUD 單檔化＝v1.2.0 正題
- 中段 9,979 字元被 compressor 截（實檔在 native-inputs）；`mse-webm-mux-ok` id 1350/1352/1353 三發正常

### 離線重現（harness-first）

yt-dlp `-J xOVGbs5bniI` → curl 真 googlevideo 對：**t134.mp4**（h264 360p、7,475,081 B、fMP4）＋ **t140.m4a**（aac 128k、2,497,845 B）→ `tools/mp4-mux-test.mjs`（程式化抽取 content.js 的 muxIntoSingle 區段，改檔立刻反映）

### 🐛 四蟲（依發現順序）

| # | 蟲 | 證據 | 修法 |
|---|---|---|---|
| F1 | `trackKind` 的 `/\b(mp4a\|opus\|…)\b/` 對 t140 永不匹配 | stsd 前三欄 size 低位元組常落在 `[a-z]`，吃掉 word boundary → t140 回傳 null →「why:kind」 | 去 `\b`（`/(mp4a\|opus\|ac-3\|ec-3)/`） |
| F2 | payload 起點沒對齊 | vPay 7,474,341（多 404 B 前導 box）→ NAL 地獄 `Invalid NAL unit size` ×14、duration 567.6 | 丟棄 payload 開頭 box（vPayStart/aPayStart 錨點）→ 154.22/154.30 乾淨 |
| F3 | **traf 內部佈局假設** | googlevideo 的 traf 資料欄**直接以 tfhd 起頭**（無 ver/flags、無自有 track_ID）；盲寫 `wr32(j+8)` 把 tfhd size 28 寫成 2 → 16 個音訊 fragment 全滅：`volumedetect n_samples: 0`、`audio:0KiB`、packets N/A | 讀 `region[j+8..11]` 偵測佈局；只在標準佈局寫 j+8；tfhd 內一律寫 +12 |
| F4 | **fragment track_ID 改寫沒同步 trex** | F3 修好後 FFmpeg 整檔拒收：`mov.c:5278 trun track id unknown, no tfhd was found` → `Invalid data found when processing input`（RC=183）。根因：`mov_read_tfhd` 查無對應 trex → `found_tfhd=0` → 第一個 trun 就殺掉全檔 | **`rebuildMvex()`**：mvex 內掃 trex ids，缺 nid 就 clone template trex 改 ID 後 appended（+32 B；mvex 40→72、moov +32）；無 template 時合成 32B trex（stsd_id=1） |

### 驗收Gate（五項全綠才算數）

```
ffprobe streams     h264,video,154.220888 / aac,audio,154.296599（零 warning）
volumedetect        n_samples 13,608,960、mean -14.1 dB、max -0.2 dB  ← 有聲
count_packets       video 4,622 / audio 6,645（154.3s × 43.07 aac fps ✓）
ffmpeg null decode  RC=0 零輸出
boxwalk             ftyp1 moov1 moof47 mdat47、moov kids mvhd/mvex(2 trex)/trak×2
```

- **harness 產出 9,972,150 B ＝ 手工 v_trex 變體 `cmp` IDENTICAL**（byte-for-byte）
- 教訓：**ffprobe 通過 ≠ mux 正確**（第一輪「全綠」其實 audio 0 packets）→ 驗收清單永久加入 volumedetect＋count_packets
- 新 diag：`mse-mux-trackid`、`mse-mux-trex {nid, added}`、`mse-mux-ok`

### tools/ 進 repo

`boxwalk.js`（box 解剖）、`mp4-mux-test.mjs`（FFmpeg 驗收 harness）、`fragchk.js`（moof seq/traf/tfhd 掃描）— 之後任何 mux 改動先跑這三件

### Companion wiring（同批落地 —「沒聲音」的正題修法）

- **harvest 同容器配對**：`famOf()` 依 mimeType 家族比對 — VID 299（mp4）→ AUD 挑 140（m4a aac）而非 251（webm opus）；無同容器對時 fallback 任選音訊
- **VID 卡 click 流程**：VID fetch 成功 → 找 AUD 卡 → `fetchYtStreamBytes(audItem, signal, null)`（onProgress 三處呼叫點皆有 guard）→ **byte-level EBML 偵測**（`1a 45 df a3`，不信 mime — pool fallback 可能換過 webm 冒充 m4a）→ 同容器閘 `aWebm === vWebm` → 派遣：webm → `webmMux([b, ab2])`、mp4 → `muxIntoSingle([b, ab2], signal, kindHints)` → `muxed.raw`（兩個 muxer 都回傳 `{blob, bytes, raw}`）走 v1.1.10 ladder 存檔＋toast 加「VID＋AUD 合併」後綴
- **失敗隔離**：companion fetch/mux 任何例外 → diag＋**fallback 存 VID 單檔**（AbortError 除外，往上拋）；新 diag `yt-stream-companion {bytes, vWebm, aWebm}` / `yt-stream-mux-ok` / `yt-stream-mux-null` / `yt-stream-mux-failed`

### 實機測試（diag #11）

點 VID 卡（299＋companion 140）：expect `yt-stream-companion {bytes:~2.5MB, vWebm:false, aWebm:false}` → `mse-mux-trackid {vid:1,aid:1,nid:2}` → `mse-mux-trex {nid:2,added:32}` → `mse-mux-ok` → `yt-stream-mux-ok {bytes:~108MB}` → `yt-stream-anchor-saved` → Downloads 單檔 **~108MB 有聲**（ffprobe：h264＋aac、683.8 秒）

## 第三輪半之十（2026-12-16）：diag #11 實機驗收 ＋ diag #12 kantv 自我死鎖（v1.1.12）

### diag #11（22 條）— v1.1.11 實機驗收 ✅

- expect 鏈 100%：`yt-stream-companion` → `mse-mux-trackid` → `mse-mux-trex {nid:2,added:32}` → `mse-mux-ok` → `yt-stream-mux-ok {bytes:107953636}` → `yt-stream-anchor-saved` → id 1356 complete
- **107.95 MB 單檔有聲** — 自 diag #1「為什麼下載都要拆成 2 個檔」以降的連續劇正式收官（v1.1.2 → v1.1.11，十個版本）
- 表面瑕疵：一條 `kind:"ogg"`（cosmetic — pool 標籤，不影響下載）
- 本章 originally 被 execute_code consent gate 擋下（`Silence is not consent.` — 不重試、不換工具繞路）；USER 明示「這個你做掉」後才補齊

### diag #12（kantv.app「我們的藍調時光 第07集」，4 條）— 0% 卡死＋取消失效

- USER 原話：「卡在 下載中 完全沒進度 按了取消 只顯示正在取消下載 進度條還是卡在那 沒立刻取消」
- **根因鏈**（code 回讀＋curl 對照）：
  1. 點 blob 卡 → via-HLS 路由：建 `ac`、設 `activeAbort`、`hls._btn.click()`
  2. HLS 卡 handler＝`maybeLoadVariants(it).then(() => startDownload(it))` — ~1.056 s 的 fetch
  3. 遞回 `startDownload(hls)` → **撞自己的 busy guard**（owner=blob ≠ item=hls）→ `download-blocked-busy` → operation 永遠沒起跑
  4. `cancelDownload` 的 `abort()` 打在沒 attachment 的 controller＝no-op → 無 `finally()` → 進度條永不回收
- curl 實證：master `index.m3u8` 200/97 B 單 variant 1080p；media `3000k/hls/mixed.m3u8` 200/42,251 B/**778 段** ≈103 分鐘、無 `#EXT-X-KEY`

### v1.1.12 `c1c8487` — route ticket 三刀

| 刀 | 位置 | 修法 |
|---|---|---|
| 1 | busy guard | `reentry = item._routeAc === activeAbort` — 放行路由自己的遞回（不是放寬成多工） |
| 2 | 路由＋hls 分支 | `hls._routeAc = ac` 一次性票；hls 分支消費（`=== activeAbort || signal.aborted` 判定控制權，否則開新的） |
| 3 | cancelDownload | route-window force-clear：`_alsoDownloading` 認 origin 卡、partner `!_downloading`（operation 未起跑）才清 UI＋釋放 `activeAbort`；實際在下載時交給 `finally()` idempotent 收尾 |

## 第三輪半之十一（2026-12-16）：diag #13 kantv 整集驗收 ＋ mux.js TS→MP4（v1.1.13）

### diag #13（21 條）— v1.1.12 實機驗收 ✅ ＋ 三項新需求

```
01:10:28.069 download-via-hls {from:"blob"}
01:10:28.929 download-click {kind:"hls"}      ← 遞回放行（0.86s＝maybeLoadVariants）
01:10:29.169 hls-loaded {segments:778}         ← 與 curl 預測完全一致
     hls-progress ×7（100→700）
01:11:16.903 hls-blob-ready {778, 683683620}
01:11:16.904 hls-saved {我們的藍調時光 第07集線上看.ts}
01:11:21.835 id=1359 complete                  ← 49 秒整集
```

- **683.7 MB .ts 單檔** ✅ 死鎖結案；兩項 observation：`hls-file-writer` 完全缺席 → `window.showSaveFilePicker` 在 content(ISOLATED) world 為 falsy → blob fallback（`streamed:false`）；id 1358（死鎖輪後 73 s complete）身分未辨
- USER 三項需求：① 介面只留一個最佳下載卡 ② 下載後直接轉 mp4 ③ toolbar 圖示＋順序重排

### mux.js spike（harness-first，五關全綠）

- `vendor/mux.min.js`＝mux.js **7.1.1**（Apache-2.0、117,877 B）— UMD node 分支要 `global/window`（harness 用 `Module._resolveFilename` shim 補）；瀏覽器 global 分支掛 `globalThis.muxjs`，零依賴
- 6 段真 kantv segments（9,538,744 B）→ `muxjs.mp4.Transmuxer` push×6 → flush → **9,255,687 B fMP4**
- 🐛 首跑爆雷：mux.js 7 的 "combined" event 把 `initSegment` 和 `data` 分開帶 — 只收 data → `trun track id unknown, no tfhd was found`（F4 老相親）→ **init 在前、fragment 在後**
- 五關：25.500 s＝EXTINF 總和（5.17+3.71+4.21+4.08+3.33+5.0）／h264＋aac／`n_samples 2,443,264`、−26.8 dB／packets 612+1193／null-decode RC=0／boxwalk 正常
- 表面瑕疵：`creation time before 1970` warning（mux.js 寫 creation_time=0）

### v1.1.13 `32d0c6b` — 三項需求落地

1. **卡片 dedup r1**：`makeItem` 同標題 HLS 跳過重複 capture（留第一張＝master — 有品質下拉、`loadHls` 自動解析最佳 variant）；`ytBlobHidden()` → `blobHidden()`（HLS 也蓋過 blob 卡）
2. **Toolbar**：🕐→↻（history 按鈕的函式本來就是 `rescan()`，圖示終與功能一致）、💥→🗑、🔬→📋；右群順序：清空 log→診斷→圖釘→說明；title 雙語
3. **TS→MP4**：`downloadHls` blob 路徑把 ts-shift 過的 ordered segments 推進 Transmuxer（init 在前）→ 存 fMP4；新 diag `hls-remux` / `hls-remux-empty` / `hls-remux-fail`；失敗 fallback 回 .ts；manifest isolated entry 在 content.js 前加 `vendor/mux.min.js`

## 第三輪半之十二（2026-12-16）：實機回報「兩張卡還在」→ one-best-card 規則（v1.1.14）

### USER 實機截圖（v1.1.13 重載後）

- **kantv**：還是兩張 — **TS 片段群組(自動補齊) 51:52** ＋ HLS 片單清單。漏網原因：MSE 片段累積時 `addCapturedUrl` 建的是 **segGroup 卡**（`tag:"SEG"`、`segGroup:gk`、`kind:"ts"`）— v1.1.13 的 hiding 只認 `kind==="blob"`，SEG 卡不在範圍
- **YouTube**：還是兩張 — **AUD ＋ VID**（同片 8:02）。VID 卡存在時 AUD 多餘：companion mux 已在 VID 卡把聲音打包成單檔（diag #11 驗收過）
- **Toolbar**：左邊 clear-list 🗑 與右邊 clear-log 🗑 同一隻 — 要差異性又不失功能指示

### v1.1.14 — `isHiddenCard(i)` 三規則 ＋ 🧹

```
AUD 卡   → 有 VID 卡時隱藏（companion mux 已含聲音）
blob 卡  → 有任一 ytStream/HLS 卡時隱藏
SEG 群組 → 有 HLS 或 VID 卡時隱藏
```

- `blobHidden()` → `isHiddenCard(i)`；**隱藏≠移除** — item 留在 `items`（companion 配對、diag export、fallback 下載路徑全都還看得到）
- `itemsSignature` 的 hide bit → hidden-count（render gate 繼續有效）
- diag-reset 🗑 → **🧹**（掃 log vs 丟清單 — 輪廓相異、雙語 title 不變）
- 不受影響：diag items 行 @148、companion wiring、SEG 下載路徑（`segments-full-start`）

### 實機測試（diag #14）

- kantv：只剩 **1 張 HLS 卡** → 點 → `download-click {kind:"hls"}` → `hls-loaded {778}` → `hls-remux {mp4Bytes, ms}` → `hls-saved {….mp4}` → toast「已下載整片 ….mp4」
- YouTube：只剩 **1 張 VID 卡** → 點 → companion mux 單檔（同 diag #11 鏈）
- Toolbar：左 ⚙ ↻ 🗑｜右 🧹 📋 📌 ?

## 第三輪半之十三（2026-12-16）：diag #14 → one-best-card 雙頁驗收 ＋ kantv remux「只有聲音」雙殺（v1.1.15）

### diag #14（44 條）— v1.1.14 實機驗收 ✅ ＋ 一條新蟲

- **one-best-card 兩頁同時**：YT `download-click {tag:"VID"}`（AUD 已藏）、kantv `download-click {tag:"HLS"}`（SEG＋blob 已藏）— items 線仍三張全在（隱藏≠移除 ✓）
- **YT 全鏈**：299＋companion 140 → `mse-mux-ok {107,953,636}` → anchor-saved → id 1361，**使用者實播透過** ✓（`yt-stream-downloaded` @2609 是 pre-mux diag，非雙存檔）
- **kantv remux 首航**：778 段、**3.96 秒**（比預估快一個數量級）、659,130,653 B mp4、id 1362
- 🐛 **USER：「yt 的 mp4 可以看，kantv 只有聲音沒影像」** — 659 MB vs TS 683 MB → video 資料在檔裡 → 時序/NAL 問題，不是缺軌
- 觀察：YT 頁 itag 18 capture 兩次（WEB、sparams 微差）→ 可能三張 VID 卡 — 用戶沒回報，future 可收斂「最高品質一張」

### 離線重現（repro-shift.cjs — content.js 逐字抽取、6 段真 kantv segments）

| 實驗 | 結果 |
|---|---|
| 逐段 firstPesPts | 1.483→6.650→10.358→14.567→18.650→21.983 s — **差值==EXTINF 完全吻合** → kantv PTS 是連續的 |
| FP 掃描（`00 00 01`@payload、PUSI=0） | seg4=1、其餘=0 |
| Transmux raw | h264 **25.500 s** ＋ aac 25.513 s ✓ |
| Transmux shifted | h264 **46.000 s** ❗ — video 時序 2 倍 |

**雙殺機制**

1. **雙重 offset**：kantv PTS 本來就連續；cumulative shift 再疊一層 Σ EXTINF → seg6 delta 20.5 s → 25.5 s 變 46 s；778 段 ≈ 2 倍 103 分鐘 → video 幀間距 2 倍 → 播放器渲染成「沒影像」；音軌較短勉強正常
2. **PUSI 漏網誤判**：mid-PES 套件 payload 開頭恰好是 NAL 邊界 `00 00 01` → 被當 PES header → flags 從 NAL 字節讀 → 5–10 bytes video payload 被改寫成 PTS/DTS → NAL 破壞（seg4 實證 FP=1；AAC 無 start code → 存活）— 之前 shifted 的 aac `decode_pce` 錯誤就是 seg4 FP 打在音軌 PES 上
3. **spike 為什麼全綠**：spike 餵的是 **raw**（沒 shift）、production 餵的是 **shifted** — 兩條輸入

### v1.1.15 — 兩刀

| 刀 | 位置 | 修法 |
|---|---|---|
| 1 | `shiftTsTimestamps` | **PUSI 門**（`out[p+1] & 0x40`）＋strict bounds（header＋PTS＋DTS 須落包內）— 誤判歸零；seg4 diff 1031→1022、shifted 音軌 25.491→25.513 s |
| 2 | `downloadHls` blob 路徑 | **連續性門**：`firstPesPts(seg0/seg1)` 差值 vs EXTINF₀（±25%）→ 連續（kantv）跳過整個 shift → remux/fallback 吃 raw（spike 實證輸入）；reset 型 origin（差值≈0）照常 shift |

- 新 `firstPesPts()` helper：段內第一個 PES 時戳
- 驗證：kantv → `continuous=true` → raw → **25.500/25.513 s** ✓
- FSA 路徑（`applyTsShift`）維持無條件 shift — ISOLATED world 死路（showSaveFilePicker falsy，diag #13 實證）

### 實機測試（diag #15）

kantv 重下：expect `hls-remux {segments:778, mp4Bytes:~659 MB}` → `.mp4` → **影像＋聲音俱在**（ffprobe：h264＋aac、時長 ≈52 分鐘（EXTINF 總和 3,112s）非 2 倍）

## 第三輪半之十四（2026-12-16）：diag #15 → 全量重現捉真兇 — kantv 多源拼接 rip ＋ mux.js 零 discontinuity 處理（v1.1.16）

### diag #15（81 條）— v1.1.15 上場還是「只有聲音」

- **時間線**：commit `60a5c96` @ 02:43:45Z → 用戶 kantv click @ 02:45:17Z — **92 秒**
- **mp4Bytes 差 5,399 B**（659,136,052 vs #14 的 659,130,653，tsBytes 同 683,683,620）→ mux.js deterministic → 輸入不同 → **連續性門有開火、raw 有進 transmuxer**
- 結果：`hls-remux {778, 659,136,052, ms:5147}` → id 1364 → **USER：還是只有聲音**
- ⇒ double-offset 是真 bug 但不是唯一兇 — **6 段 spike 掩護了 scale 問題**

### 全量離線重現（778 段全數 curl 落地、683,683,620 B ≡ tsBytes；full.cjs 串流 transmux）

| 輸入 | Video duration | Audio | 判定 |
|---|---|---|---|
| raw（=用戶 #15 檔案，位元組數精確相符） | **143,182s（46×!）** | 3,112.6s ✓ | ❌ DTS plateau 1,145,328 |
| shifted（v1.1.14 模擬） | 146,292s（47×） | 3,112.6s ✓ | ❌ |
| **rebase** | **3,112.325s ≡ audio** | 3,112.574s ✓ | ✅ 24.1fps、frames@10/1500/3000s、RC=0 |

- Packets 全在：**74,999 video 幀**（3,112s×24fps≈74,695 ✓）／145,899 audio — **資料完好、時序炸裂**
- **pts-scan 連續性地圖**：**654/778 段 mismatch**（=seg 124 之後全部）— DISC@124：**−499.93s**（≈window A 的 Σ EXTINF — 編碼器在切點重啟、PTS re-base 回原點）、DISC@128：−16.47s、然後 503/508/774 各有
- **kantv＝多源拼接 rip**：每個 DISC window 各自 re-base PTS；**mux.js Transmuxer 零 discontinuity 處理** → backward tfdt → video 時序炸裂 → 播放器對齊健康的音軌、video 幀全落在錯時戳 → 「沒影像」
- **6 段 spike 為什麼全綠**：六段全在第一條內部 DISC（seg 124）之前
- 殘餘 304 個 `dts X >= X` 等值 warning＝0.4% B-frame 同值 DTS（播放器原生處理；ffmpeg null muxer 比較嚴）— 非壞軌

### v1.1.16 — per-segment REBASE

- `off_k = expected_k − firstPesPts_k`、`expected_k = pts_0 + Σ EXTINF[0..k-1]`、seg0 錨點
- 連續 window → off≈0（不雙移）；DISC re-base → 推回播放清單時序
- **收編舊兩種策略**：cumulative shift（reset 型）與連續性門（連續型）都是 rebase 的特例
- downloadHls blob 路徑 rebase 迴圈＋新 `hls-rebase {segments, rebased, anchorS}` diag；applyTsShift（FSA 死路）同步
- 驗證：`rebased=654`（≡地圖）→ **3,112.325s** ✅；抽幀 t=10/1500/3000s → 乾淨 濟州 海岸場景（vision 確認）

### 實機測試（diag #16）

kantv 重下：`hls-rebase {segments:778, rebased:654}` → `hls-remux {mp4Bytes:~659MB}` → **影像＋聲音俱在**（時長 ≈52 分鐘）

## 第三輪半之十五（2026-12-16）：diag #16 — v1.1.16 production 首航 ✅ ＋ 兩個 diag 可讀性修正（v1.1.17）

### diag #16（44 條、kantv 頁）— rebase production 驗收

- `hls-rebase {segments:778, rebased:654, anchorS:1.483}` — **rebased ≡ 離線地圖 654、anchorS ≡ seg₀ PTS 1.483s**
- `hls-remux {778, 683,683,620, 659,136,052, ms:3414}` — **mp4Bytes ≡ full_rebase.mp4 byte-identical** → production＝離線驗證環境，三重確認
- id 1369 complete；YT 鏈第四連過（299＋140 → 107,953,636 → id 1368）＋ blob WebM 測試（緩衝 15.28s → 17.49MB → id 1367）

### 使用者兩個優化點 → 都是 diag 可讀性問題，不是行為問題

**① items 行仍列三張卡（blob｜SEGx28｜HLS）**
- UI 其實已 hide：`isHiddenCard` @2856 三規則（blob 遇 ytStream/HLS 藏；SEG 遇 HLS/VID 藏）＋ render @2897 `filter(!isHiddenCard)` → kantv 頁實際只顯示 1 張 HLS 卡
- **diag items 行 @148 沒 filter** — `items.map(...)` 全列（hidden≠removed 設計）→ 使用者把 diag 行讀成 UI 狀態
- 修法：每項加 `hidden` 標記＋行尾 `(1/3 shown)`

**② yt-stream-downloaded 看起來像第二次下載**
- Code 真相 @2667：VID stream bytes 進記憶體後、companion mux 前 — 純標記線，非存檔
- 實際存檔 log 必為其一：`>45MB → yt-stream-anchor-saved`／`≤45MB → yt-stream-bg-result`（@2712-2743）
- id 證據：1367（blob 測試）／1368（VID muxed）／1369（kantv）— **一點一檔**
- 資訊完全重疊（`yt-stream-fetched` 早 2ms＋anchor-saved 有 file/ext）→ **刪線**

### v1.1.17
- diag items 行：hidden 標記＋(N/M shown)
- 刪 `yt-stream-downloaded` 冗餘線
- manifest 1.1.17

---

## 之十六 — diag #17：YT 五連 ✅／kantv 雙趟／只有聲音第二根因調查／tag:null 閉環（2026-12-16）

### diag #17 總覽
- Export 03:51:29.556Z／41 條／kantv 頁（我們的藍調時光 第07集）／items 行 `hls | blob`（無 hidden 標記 → **user 跑的是 v1.1.16、還沒 reload**）
- YT：03:48:42 click VID → 105,456,567＋companion 2,497,845 → mux 107,953,636 → anchor-saved → **id 1374 complete** — 五連 ✅（`yt-stream-downloaded` 線還在＝v1.1.16 _proof_）
- kantv pass 1：03:49:00 click（tag:HLS，index.m3u8）→ 778 段 → rebase {654, 1.483} → remux {683,683,620→659,136,052, 4153ms} → id 1375 complete 03:50:02
- kantv pass 2：03:50:31 click（**tag:null**）→ 同值 → id 1376 complete 03:51:23
- **659,136,052 ×2（production）＋離線 full_rebase／full_rebase2 ＝四重 byte-identical** — mux.js 確定性釘死

### tag:null 閉環（🗑 clear → poll 重建）
- `.tag` 寫入點全掃描：僅 898（yt-stream）／939（addCapturedUrl HLS）／946（FULL）— 無其他 mutator（splice 僅 ytStream、clear 僅清空、Object.assign 僅 settings）
- **@2837 `clear`：`items = []; render()` — 清的是列表、不是 log** → 4 秒 poll 的 scanNetwork 用 makeItem 重建 → **出生即無 tag**（addCapturedUrl 不再 fired）
- user 兩趟之間按了 🗑 → tagless 卡出生 → 第二點 tag:null ✓
- **同一刀解釋 #17 無 SEG 卡**：SEG 靠 pass 1 的即時 .ts capture 出生 → 被清 → poll 重建不會生 SEG
- mixed.m3u8 從未獨立成卡：title dedup @307（同 h1 title）折進 index 卡 → **「index＋mixed 雙清單」之說是誤讀** — 兩次點的同一支 index.m3u8

### 只有聲音・第二根因調查（根因一＝DISC×mux.js 已於 v1.1.16 修；此根因在「檔案→播放器」之間）
- **離線第四跑**：kall/ 重抓 778 段（683,683,620）→ full.cjs rebase → 659,136,052 ✓
- **ffprobe**：video 3,112.325s／audio 3,112.574s／High@L4.0 1920×1080 yuv420p／24fps
- **box audit**：ftyp@24＋moov@1113（mvhd＋2 traks＋mvex；mvhd/tkhd/mdhd dur 全 0xFFFFFFFF）＋MOOF#1 audio（track 257、145,899×du1024、tfdt 2976）＋mdat 50MB＋MOOF#2 video（track 256、74,999、tfdt 0）＋mdat 606MB
  - **stbl 全空殼**：stts/stsc/stsz/stco 全 ne=0（mux.js 風格 — 樣本表只在 trun）
  - trun video：du 3750×73,478／3000×1,516／5250×3／1500×2 — **Σ=280,109,250 ticks=3,112.325s 與 ffprobe 分毫不差**（混幀率：24＋30fps 多源 rip 痕跡）
  - **du=0 零個** → trun 推導 DTS 嚴格單調；cts_offset×58,607（B-frame）；avcC 50B 合法（High@L4.0、SPS 27B）
  - 首輪 audit 讀錯偏移教訓：stts ne 在 +12 非 +16／trun ver/flags 在 +8/+9 非 +12（off-by-4 家族）
- **h264_mp4toannexb roundtrip**：606,171,499 B annexb、ffprobe ✓；304 條等值 dts warning（源在 ffmpeg 端、容器時序乾淨）
- **⭐Chrome headless（與 user Mac Chrome 同解碼器家族）**：canPlayType "maybe"／rs=4／duration 3112.574／1920×1080／seek 60→62.87 playing／seek 1500→1502.93 playing
- **⭐截圖 vision**：t≈1503 真實畫面（海邊崖坡、兩人坐草地、海面陽光反射柱）≡ 離線 fr1500 同景 — **檔案在 Chrome 可播**
- **⭐結構對比（決定性線索）**：同一播放器、兩顆檔、一顆會放一顆只有聲音 —
  - YT mp4（107MB ✓）：`muxIntoSingle` @1743 合併 googlevideo 原始 moov＋**stco/stbl patch**（@1914/1930）→ **stbl 完整**
  - kantv mp4（659MB ✗）：mux.js Transmuxer → **stbl 空殼、純 trun fMP4**（stsd compressor="js-contrib-hls"）
- **主假說：user 的播放器信 stbl（QuickTime 系）→ video 軌看似空 → 只剩聲音**
- **假說破洞**：audio 軌 stbl 同樣空卻有聲音 → 播放器有讀 trun → **待 user 回報**：① 用什麼播放器？② 把 mp4 拖進 Chrome 分頁測試 ③ `ls -l` 確認 659,136,052
- **修法預演**：播放器確認為真 → content.js 後處理：從 trun 填 stbl（stsz/stts/stsc/stco、two-pass layout）＋真實 durations → 檔案形態＝一般 mp4 → 全播放器相容（muxIntoSingle 的 patch 程式碼即現成模板）

### v1.1.17  Field 狀態
- user 還沒 reload（yt-stream-downloaded 存在＋items 行無 hidden 標記）→ **第三方兩點最佳化建議其實都已實作**：
  - blob 隱藏：v1.1.14 isHiddenCard 規則 2 已有 — diag items 行全列是設計（hidden≠移除）→ 把 diag 行讀成 UI 狀態（與 #16 同誤讀）→ v1.1.17 hidden 標記＋(N/M shown) 即解
  - 雙清單：非 index＋mixed 雙卡 — mixed 被 title dedup 折掉；第二張卡＝🗑 重建的 tagless 卡

---

## 之十七 — diag #18：kantv 只有聲音・根因三定讞／VLC source 級證據鏈／X2′ 閉環（2026-12-16）

### diag #18 ＋ message.txt 總覽
- Export 05:09:52.590Z／93 條／items 行 `blob hidden | SEG SEGx27 hidden | HLS (1/3 shown)` — **v1.1.17 hidden 標記實機生效** ✅
- YT 六連：03:48:42 click VID → 105,456,567＋companion 2,497,845 → 107,953,636 → **id 1374**
- kantv 第三趟：03:49:00.513 tag:HLS → hls-loaded 778 段 → rebase {654, 1.483} → remux {683,683,620 → 659,136,052} → **id 1381**
- message.txt 尾段＝X.com fMP4 HLS 三問題（見章末「X.com 待解」）

### 使用者答案：VLC（之十六 @988「待回報①什麼播放器」閉環）
- 659,136,052 B 在 VLC：**只有聲音** → hms-nuc 裝 vlc 3.0.20-3build6 重現
- stbl walk：TRAK0/1 stbl 五件套空殼（stsd 188/91＋stts/stsc/stsz/stco 全 ne=0）＋trex (256,1,0,0,0x10001)／(257,1,0,0,0x10000)

### VLC 三模式對照（demux log＝判準）
- **A choked（full_rebase2 原檔）**：adding track ×2 → probing → Fragmented → codec (h264) started → faad zero sample → **buffer deadlock prevented** → killing h264/mp4a ×2
- **B ignored（stblfill 第一版重建）**：全樹讀到（stsd/stts/ctts/stsc/stsz/stco）→ **ignoring track ×2** → no track selected → EOF
- **C good（ctrl_frag ffmpeg 單 moof 交錯控制組）**：adding ×2 → Fragmented → started → 乾淨 6s，killing＝例行關檔

### 根因三定讞：flat moof ＋ DemuxFrag flood
- **VLC mp4.c @1098-1137**：mvex 存在 → 無 mehd/sidx → **ProbeFragments** 往 moov 後探到 moof → b_fragmented=true → **pf_demux = DemuxFrag（trun 驅動，stbl 只用於 TrackSetup）**
- **moof_a 裝整條音軌**（145,899 samples／3,112s）→ es flood → deadlock → h264 餓死 → killing ×2 → **只有聲音**
- ctrl_frag（單 moof 含雙軌交錯）→ 無 deadlock ✓ — **唯一結構差異＝交錯性**
- **YT 為什麼有影**：muxIntoSingle @1743 "interleave by moof order"＋雙 trak 克隆＋mvex/trex 克隆（@1961 註解直接引用 mov.c:5278！！！）
- 之十六主假說（播放器信 stbl）修正：VLC 兩顆檔都讀 trun — 差異在**模式選擇**（mvex → DemuxFrag → flood）；stbl 填補是讓 VLC 走正常模式的手段

### Source 級三連刀（stblfill.py 13,556 → 13,780 B）
1. **TrackSetup @3378 early-return**：`case ATOM_vide: 需要 mdia/minf/vmhd`／`soun: 需要 smhd`（否則 b_ok 留 false，@3653 才設 true）→ 第一版重建 `minf = dinf + stbl` 吞掉 vmhd(20)／smhd(16) → **pre_stbl 修法：非 stbl children 全數原序保留** → 660,604,140（+36B 回魂）→ adding ×2 ✅ — **deadlock 仍在 → 證明根因三在 DemuxFrag 內部、與 stbl 無關**
2. **拔 mvex** → 660,604,068 → VLC 正常模式 ✅ 無 deadlock ✅ — **ffprobe 炸**：mov_read_tfhd @5140-5149 `if (!trex) return 0`（trex 住在 mvex；warning 被 `-v error` 吞掉）→ found_tfhd=0 → **mov_read_trun @5278 拒收** → header invalid
3. **⭐X2′ 終態：mvex＋moof 全拔、只留 mdat** → **658,161,673 B** ＝ 24＋1,469,129（moov）＋50,446,010（mdat_a）＋606,246,510（mdat_v）
   - pay_a=1,469,161／pay_v=51,915,171（stco 直指 mdat payload）
   - **ffprobe**：h264 3112.325s／74,999 frames＋aac 3112.512s／145,899 samples — 僅 creation-time cosmetic ×1（overread stsc 消失）
   - **VLC（xvfb＋NVIDIA VDPAU 硬體解碼）**：adding ×2 → **"Received first picture"** → 8s 播放 → EOF → killing → **rc=0** 🎉
- 音訊時長 3112.574 → 3112.512：stbl 版去掉 tfdt 2976（＝62ms priming 偏移）— 更正確

### trun bit 值定讞（三方 source 對帳）
- **ffmpeg reader**（mov.c 5442-5445）：DURATION → SIZE → FLAGS → CTS（duration-first、flags-driven）
- **mux.js writer**：(dur, size, flags, cts)＋flags 0x301（audio 8B）／0xf01（video 16B）— **ISO 標準序、五 bit 全對** → ffmpeg/Chrome/VLC 都讀對（ffprobe duration＝Σfield0/timescale 分毫不差）
- **ffmpeg writer**（ctrl_frag 0xa05）＝{doff 0x1, fsf 0x4, SIZE 0x200, CTS 0x800} — duration 走 trex default（1024@25600＝25fps）、cts 帶 x264 B-frame jitter
- **Bit 定讞：0x100=DUR、0x200=SIZE、0x400=FLAGS、0x800=CTS**

### Gate ⑦ 新標準（探針演化）
- scene filter 四組 control（ctrl ×2、ctrl_frag ×2）全零 PNG → **正式死亡**
- headless 無 X：vout 鏈 gl→gles2→xcb→fb→terminal `Error opening terminal: unknown` → rc=1 假死（非檔案問題）
- **新標準：`xvfb-run cvlc --play-and-exit --run-time=8 --verbose=2` → grep "Received first picture"／deadlock／killing ＋ rc=0**

### Production 修法 — 兩條路
- **A. 交錯路**：kantv 雙軌 → muxIntoSingle（content.js @1743 現成、YT 實證）→ 交錯 moof＋mdat → DemuxFrag 不 flood — 最小 diff／659MB 級＋雙 mux.js instance 未驗
- **⭐B. X2′ port 路（傾向）**：stblfill 移植 JS 做 remux 後 patch — trun 解析 → stbl 回填 → minf 保留 → 拔 mvex/moof → 拷 mdat — ~200 行／離線全證／plain mp4 通用＋stco index seek 穩
- 七項 Gate 複驗：①ffprobe 零 warning ②volumedetect ③count_packets ④null rc=0 ⑤boxwalk ⑥duration 對帳 ⑦xvfb first picture

### X.com 待解（message.txt 三問題）
- ① 雙軌 master 未配對混流：hls-loaded 20 段直接 hls-blob-ready（.m4s＋#EXT-X-MAP 需 master 配對；3.04MB 零片段檔）
- ② SEG 群組誤判：動態區間路徑被當獨立群組＋48.5KB 孤段（video.twimg.com／.m4s 應完全依賴 master）
- ③ 標題＝無障礙字串（"To view keyboard shortcuts, press question mark…"）→ mediaTitle @237 需 tweet selector＋fallback
- 待讀錨點：addCapturedUrl SEG group @950-969／segments-full-start 分支／mediaTitle @237

### Scratch 檔案（~3.3GB 待清）
- **full_stbl.mp4 658,161,673（X2′ 驗證產物）**／full_rebase2.mp4 659,136,052／kall/ 778 段 683,683,620
- stblfill.py（294 行）／debug_trun.py／ctrl_frag.mp4／ctrl.mp4／boxwalk.js／full.cjs／pts-scan.cjs
- /tmp：vlc_mp4.c（VLC 3.0.x demuxer 5,239 行）／mov.c（ffmpeg demuxer）／vlc1-13.log

---

## 之十八 — 修復任務規格・Task 1 程式碼盤點（2026-12-16）

### 規格與 diag #19 總覽
- **diag #19**（06:36:06Z／32 條）：YT 七連 107,953,636 → id 1396 ✅／kantv 第四趟 rebase {778,654,1.483} → remux {683,683,620 → 659,136,052, 5618ms} → id 1397（第六重）／⭐**X 現形**：06:33:46 x.com/home `mse-track-kind {moof:true, video:false, audio:true, bytes:101102}` ＋ ids 1392-1395 四連 complete（click 行已不在 log 內）
- **規格五 Task**：T1 盤點（不改）／T2 KanTV 修復（8 項）／T3 X 修復（9 項）／T4 輸出驗證器（8 項）／T5 回歸（三站）
- **八條工作規則**：一次一 Task・T1 只盤點・不憑 log 猜・改前根因＋範圍・保留 originals・每階段測試・**complete≠影音完整**・legality
- ⭐ 與之十七對映：T2 根因已定讞（根因三＋X2′ 658,161,673 雙播放器全綠）／T4＝七項 Gate 產品化／rule #7＝vlc11（headless vout 假死）與 ffprobe（trex 假炸）教訓成文

### M1. HLS Playlist Parser（content.js）
- `parseAttrs` @1203／`parseM3U8` @1211-1240 — 線掃描 → `{isMaster, variants[{attrs,uri}], segments[{uri,duration,key}], inits[], key, mediaSeq}`；STREAM-INF→variants（下一行 URI）／MEDIA-SEQUENCE／KEY（AES-128、NONE 重置）／**MAP→inits[]**／EXTINF+uri→segments
- `loadHls` @1266-1277：master→`bestVariantIndex` @1279（BANDWIDTH 最大）→variant 重抓＋重解析；`variantLabel` @1257／qualOpts @2940（UI）
- 相關：`guessKind` @217（URL→kind）／`mediaTitle` @237（標題 — ⭐T3③ 無障礙字串錨點）
- ⭐ 缺口：① **`#EXT-X-MEDIA` 未解析** — master 的 AUDIO= 獨立音訊清單全數遺失（X.com 雙軌配對）② inits[] 無段關聯（`downloadHls` @1423 全塞最前）③ 無 TYPE= 判別 ④ 無 fMP4 track 資訊

### M2. HLS Segment Downloader（content.js）
- `downloadHls` @1411-1565 雙分支：**FSA writer**（sequential @1468-1484、ISOLATED world 死路 — showSaveFilePicker falsy）／**mapPool(4)** 並行 @1486-1495＋有序 rebase
- `fetchBytes` @1251／`fetchUrl` @980／`aesDecrypt` @1242（WebCrypto AES-128-CBC）／`getKey` @1426（keyCache）／`mapPool` @1567（併發 4）
- 時間軸：`firstPesPts` @1313／`shiftTsTimestamps` @1332／`applyTsShift` @1454（FSA 分支）／blob 分支 **per-segment REBASE** @1507-1524（v1.1.16：expected_k = pts_0 + Σ EXTINF）
- 段類型：只看第一段附檔名（.ts/.m4s）@1417-1418
- ⭐ 缺口：① 無 PMT/PID 解析（串流辨識全權交給 mux.js）② 無片段連續性驗證（CC/PUSI — v1.1.15 gate 被 rebase 取代）③ fMP4＝init＋段純二進位拼接（無軌辨識）

### M3. HLS Remuxer（content.js @1536-1557）
- mux.js `Transmuxer`（vendor/mux.min.js 7.1.1）：push×n → flush → on("data") 收 initSegment（僅首）＋data → Blob(video/mp4)；失敗 fallback→.ts 拼接 @1558-1564
- ⭐⭐⭐ **根因三落點**（之十七）：mux.js 輸出＝flat moof（moof_a 裝整條音軌 145,899 samples）＋mvex → VLC ProbeFragments→DemuxFrag→es flood→deadlock→只有聲音
- 修法落點：**remux 後 X2′ patch**（路 B：trun 解析→stbl 回填→minf 保留→拔 mvex/moof→拷 mdat、~200 行 JS）或交錯化（路 A：muxIntoSingle 化）
- ⭐ 缺口：① 成功準則＝`initDone && chunks.length>1` — **零軌/時長驗證** ② 無 mp4 後處理步驟

### M4. MSE Capture（main-hook.js MAIN＋content.js ISOLATED）
- main-hook @9-112：`SourceBuffer.prototype.appendBuffer` patch（install @38 立即＋30ms×5s 重試）→ per-SB `entryFor` {chunks,total,seen,dup,mime} — fingerprint 去重（長度＋頭尾／中三點 hash＋sameBytes）— CAP=1GB — `vdl:mse-get`→`vdl:mse-data` {buffers（merged、transfer）, mimes, forensics（head 16B＋ftyp/moov）, stats}
- content：`requestMse` @1605-1638（id 匹配＋2500ms timeout＋diag #6 邊界 wrap）／`collectFullMse` @1640-1656／`downloadMse` @2307-2374
- downloadMse：collect→stats null→ensure-mse 重試→**tracks＝有 bytes 的 buffers**（@2325）→≥2：全 WebM→webmMux／==2→muxIntoSingle／**≠2→per-track saveBlob**（@2356-2368）
- ⭐ 缺口（T3）：① hook install 前的 appends 會漏（X autoplay 時序未驗）② sb.mimeType 僅 entryFor 讀一次（空→"?"問題）③ tracks≠2→分檔（⭐X 四 ids 1392-1395 候選解釋）④ **diag #19 X 序列不完整**（缺 mse-download-start／collect-done／forensics／result／download-click；僅 1 條 trackKind 行）→ T3 需受控重現

### M5. MP4 Muxer（content.js）
- `trackKind` @1712-1742：WebM head（1A 45 DF A3）→webmCodecKind；**無 moov→ftypBrands regex**（avc1|avc3|hev1|hvc1|vp09|vp9|av01→video、否則 null）；**有 moov→前 200KB latin1 fourcc 掃描**（video：avc1/avc3/hev1/hvc1/vp09/vp9/av01；audio：mp4a/opus/ac-3/ec-3；v1.1.11 無 \b）
- ⭐⭐⭐ **X.com 解碼**：`{moof:true, video:false, audio:true, 101102}`＝捕到的 buffer moov fourcc 掃描只見 mp4a → **只有音軌**（init＋fragments 全音訊）— video SB 零 bytes 或缺席
- `findBox` @1658-1690（box 樹 chain walk＋unanchored fallback；size 0/1 大 box）／`ftypBrands` @1691／`webmCodecKind` @1701
- `muxIntoSingle` @1743-2028：kind 辨識（trackKind＋hints fallback @1756-1763）→vIdx/aIdx（缺→`mse-mux-null why:kind`）→moov/trak 抽取（trakOf @1773）→**combined moov＝單 moov 雙 trak**（@1752-1754）→headerBytes @1802→rewriteFragRun @1861（track id 改寫）→fixChunkOffsets @1907→tkhdIdPos @1938→**rebuildMvex @1969（trex 克隆；@1961 註解引用 mov.c:5278）**→moof 順序交錯
- `webmMux` @2253-2306（webmParse @2084／webmPatchTe @2194／webmRewriteBlocks @2220）
- ⭐ 缺口：① trackKind 只看**首個 moov** ② mux 輸出未驗證 ③ 交錯依賴 source fragment 順序

### M6. Background Download（background.js 296 行）
- `onMessage` @125-239：vdl:diag @128→diagAdd／diag-get @135／diag-reset @140／ensure-mse @147→ensureMainHook @268／get-state @153／set-state @158／**vdl:download-url @168-189→chrome.downloads.download @175**（sanitizeFilename @23）／vdl:hls-download @191（⭐heartbeat sink — 註解自認 content merge）／vdl:fetch-url @211／vdl:fetch-range @224（fetchRangeAsBase64 @62 — YT SW range replay）
- diag ring：diagLoad @98／diagAdd @107（DIAG_MAX=300）／redactUrlText @113（data: redaction＋query param redaction）
- content 端：`saveBlob` @1594-1603（anchor click＋30s revoke）／sendBg @169
- ⭐ 缺口：① download-url 只收 data: URL（64MiB cap → BIG=45MB 分流）② 無完成狀態回 content

### M7. 下載完成狀態判斷（background.js＋content.js）
- background `chrome.downloads.onChanged` @241-249：complete/interrupted/error→**diagAdd "bg-download-changed" 僅此 — ⭐⭐⭐ 零消費者**
- content 成功判斷＝`startDownload` @2515-2789 五分支各自 save＋toast：
  - **segGroup** @2562-2578：`downloadSegmentsFull` @2377-2421（數字編號補抓、連 3 失敗＝片尾、上限 5000；無數字→已捕順序）→segments-saved→saveBlob
  - **blob** @2580-2598：downloadMse（內部 save）
  - **hls** @2604-2640：downloadHls→**hls-saved @2631（bytes>0＝成功）**→saveBlob；format=m3u8→存清單 @2605
  - **ytStream** @2643-2776：fetchYtStreamBytes→VID＋AUD companion mux @2683-2703（isWebmB EBML 辨識；mux 失敗→video-only）→**>45MB：FSA picker @2719／anchor @2732（yt-stream-anchor-saved）**；≤45MB：data URL→vdl:download-url @2743（bg-download-ok @181）／失敗→blob self-heal fallback @2758-2767
  - **direct** @2778-2788：vdl:download-url 直連
- via-HLS route @2537-2558：任何卡→findHlsItem→_routeAc ticket→hls._btn.click() 重入（v1.1.12）
- ⭐⭐⭐ **T4 驗證器落點＝各分支 save 前**（saveBlob／chrome.downloads.download 之前）— 現況「mux 輸出 bytes>0＝成功」零影音驗證；building blocks 現成（findBox／trackKind）→ `verifyMp4(bytes)` ~100 行

### Call Graph

```
[UI] wireCard @2999（btn→maybeLoadVariants @3069→startDownload）／render @2890／init @3162（MutationObserver 1.5s＋poll 4s＋postMsg vdl:net-url）
[main-hook MAIN]
  SB.appendBuffer patch @38 ─去重擷取─▶ __VDL_MSE__{map,order}
  net hook @122（videoplayback 全 URL）／cfg hook @230
  vdl:mse-get ─▶ vdl:mse-data{buffers,mimes,forensics,stats}
[content ISOLATED]
  scanNetwork @329 ← vdl:net-url：googlevideo→addYtStreamUrl @818／else→addCapturedUrl @929
  startDownload @2515
    ├─ via-HLS @2537（findHlsItem @2508＋_routeAc 重入）
    ├─ segGroup ─▶ downloadSegmentsFull @2377 ─▶ saveBlob
    ├─ blob ──▶ downloadMse @2307 ─▶ collectFullMse @1640 ─▶ requestMse @1605 ─postMsg─▶ main-hook
    │                      └─ trackKind @1712 → muxIntoSingle @1743／webmMux @2253／per-track saveBlob
    ├─ hls ────▶ downloadHls @1411
    │             ├─ loadHls @1266 ─▶ parseM3U8 @1211
    │             ├─ mapPool(4) fetchBytes＋aesDecrypt
    │             ├─ per-segment REBASE @1507
    │             ├─ mux.js Transmuxer @1536 ⭐根因三落點（X2′ patch 落點）
    │             └─ hls-saved @2631 ⭐bytes>0＝成功 → saveBlob
    └─ ytStream ─▶ fetchYtStreamBytes @1126（SW range：ytProbe @1085／ytChunk @1108）
                 └─ VID＋AUD mux @2683 → >45MB anchor／≤45MB data URL → bg download-url @168
[background SW]
  chrome.downloads.download @175／fetch-range @224／diag ring @107（300）
  onChanged @241 ─▶ diagAdd 僅此 ⭐零消費者
```

### T2-T5 對映（缺口→落點）
- **T2-1** master/media 辨識 ✓ loadHls／**T2-2** 影音獨立清單 ✗（M1① #EXT-X-MEDIA）／**T2-3** TS vs fMP4 半（M2 首段附檔名）／**T2-4** video PID/軌驗證 ✗（M2①→T4）／**T2-5** 時間戳連續 ✓ rebase／**T2-6** 影音分離 ✗（M1①＋M3 配對）／**T2-7** remux 前驗證 ✗（T4 前置）／**T2-8** 非 audio-only 成功 ✗（M7→T4 gate）
- **T3-1..9** X：hook 時序／MIME／init 保存／frag 收集／動態 trackid／box 處理／數量＋時間戳驗證／防 audio-only／不支援回報 — 落點 M4＋M5＋M1①
- **T4** 驗證器：verifyMp4 ~100 行（mvhd dur>0／trak hdlr vide＋soun／tkhd w,h>0／stsd fourcc 有效／影音時間軸）— 落點＝M7 各分支 save 前
- **T5** 回歸：離線 harness（full.cjs／stblfill／Gate ①-⑦）＋Keison 實機三站

### 盤點結論
1. 七模組呼叫鏈完整、無孤兒；`vdl:hls-download` @191＝heartbeat sink（dead）
2. **T4 為關鍵路徑** — T2-7／T2-8／T3-8 全依賴驗證器；building blocks 現成
3. **T2 根因已定讞**（之十七）— 修法＝M3 remux 後 X2′ patch（B）或交錯（A）
4. **T3 證據不完整** — diag #19 X 序列僅 1 條 trackKind 行＋4 個未解釋 ids；需受控重現
5. 建議順序：**T1✓→T2（X2′ port）→T4（驗證器）→T3（X）→T5（回歸）** — T2 唯一根因鏈完整＋離線全證；T4 接著做可直接拿 T2 當首個驗收對象；T3 最需調查放後

---

## 之十九 — Task 2 修復 KanTV：X2′ JS port 上線（2026-12-16）

### 範圍（work rule #4）

路 B 定案（ㄚ爺拍板「開工」）：mux.js remux 輸出後接 X2′ post-patch —
flat-moof fMP4 → progressive MP4（stbl 從 trun 回填、moof/mvex 全剝、mdat 原顆保留）。
新增 `x2patch.js`（292 行、IIFE、root.X2Patch＋module.exports 雙通道匯出）
＋ `tools/x2-test.cjs`（離線 byte-identity 驗證器）。

### 離線驗證（rule #6）

- 輸入 `full_rebase2.mp4` 659,136,052 B → X2Patch → **658,161,673 B、2.3 s**
- **cmp BYTE-IDENTICAL** ＋ sha256 `f47f5e05…6c77` 與 stblfill.py 權威產物全等
- Blob 路整合測試（x2Post 精確形狀）：659,136,052 → 658,161,673、7.5 s
- ffprobe：h264 1920×1080・74,999 frames・3112.325 s／aac 48 kHz 2ch・145,899 frames・3112.512 s

### 除錯三案（解剖 full_rebase2 抓出，非 log 猜測）

1. **trun flags 陷阱**：kantv 音軌 trun flags=0x301（ISO 無 size bit）但 entry 第二欄
   就是 AAC frame size（Σ=50,446,002＝mdat payload）— mux.js 的 0x100 行為＝size 非 flags。
   修法：flags-driven 解析改 stblfill 經驗式（stride solve 8/12/16、sz always @+4、cts @+12 iff stride16）。
2. **A.mts 未指派** → mvhd dur NaN→0（DataView.setUint32(NaN)=0）：mvhd 迴圈改用 T.mdhd 的 timescale。
3. **stco 交錯**：firstIsVide ternary 兩顆 trak 吃同值 → 音軌 stco=payV。
   修法：payOf(A) — 每顆 trak 依自己的 mdat 取 offset。

### 附帶定讞

- tfdt 兩顆皆 ver=1（u64）：audio base=2976（＝0.062 s×48000 aac lead）、video=0；
  dur=tfdt+Σ 自然復現 stblfill 硬編碼 2976+Σ，零 hardcode
- tid：256=vide、257=soun（tkhd）— 無交錯，mux.js 把 257 配給音軌
- 原檔所有 dur=0xFFFFFFFF（mux.js 寫 unknown）→ port 全部重算
- moov 順序 mvhd+trakV+trakA；輸出順序 ftyp+moov+mdat_a+mdat_v（音先，同 stblfill）

### 接線（content.js 3,202→3,223 行）

- `x2Post(blob, tag)` helper（downloadHls 前）：arrayBuffer→X2Patch→Blob；throw→diag
  `x2-post-fail`＋回傳原 blob（rule #5：never worse than no patch）
- remux 路：`await x2Post(new Blob(chunks), "remux")` — mp4Bytes 記 patch 後尺寸
- raw 路：`ext==="mp4"` 才套（fMP4 拼接→progressive；TS fallback 跳過免 683 MB 白讀）
- manifest：content_scripts ② 插 x2patch.js（mux.min.js 與 content.js 之間）＋ version **1.1.18**
- node --check ×2 ＋ json load 全過

### 驗收（2026-12-16 diag #20 ✅）

ㄚ爺 kantv 實測：**有影有聲**、658,161,673 B、id=1400 complete，
diag `x2-post {in:659136052, out:658161673, ms:973}` 與離線預測逐字元相同。（詳之二十）

---

## 之二十 — diag #20：Task 2 驗收＋X.com 卡片層法證鏈（2026-12-16）

### Kantv 驗收（Task 2 ✅）

diag #20 live 序列（08:46）：hls-loaded 778 段 → progress×7 → rebase {778,654,1.483} →
**x2-post {tag:remux, in:659,136,052, out:658,161,673, ms:973}** → hls-remux {ts:683,683,620,
mp4:658,161,673, ms:4976} → hls-saved「我們的藍調時光 第07集線上看.mp4」→ id=1400 complete。
ㄚ爺實證：**有影有聲**。in/out 與離線預測逐字元相同。Task 5 三站基準之一到位。

### X.com 法證鏈（diag #20 net-capture 爆量 08:48:04-05・25 URL）

X player 真實結構（code×log 互證）：
- master `pl/*.m3u8`×8＋分離 renditions `pl/avc1/{320x436,720x982,1280x720,2304x1296}`＋
  `pl/mp4a/{32000,128000}`＋progressive `vid/avc1/*`、`aud/mp4a/*`＋直接段 `aud/.../*.m4s`
- Task 3 規格點 #2（獨立影音清單）、#6（影音分離來源）正在此

卡片層六 bug（各有 code 錨點）：
1. **SEG 卡增殖** @917/@951：segmentGroupKey＝目錄前綴；X 每支影片從 N 個目錄抓段
   （rendition 切換）→ 不同 gk → N 張卡（items 22 張 SEG、截圖六列全同片）
2. **el＝頁面第一顆 video** @954：`document.querySelector("video")` → 所有 SEG 卡共用同一
   el → 同縮圖、同 1:12 時長（非該段來源影片）
3. **標題落空** @237：el 無 title/aria-label → 無 figure/article 標題 →
   `document.querySelector("h1,h2")` → X 首頁「To view keyboard shortcuts…」
4. **HLS 標題去重 collapse** @308：v1.1.13 去重以標題為鍵 → X 八張 master 同（破）標題 →
   收斂成一張 HLS 卡
5. **SEG 潮擠出 HLS 卡** @311/@964：皆 unshift＋MAX_ITEMS=30 尾端截斷 → 最老的 HLS 卡
   被擠出（items 30＝SEG22＋blob8・零 HLS）
6. **uuid 分支偽成功** @2408：段名無數字編號 → 只下已攔截段 → segCount:1 →
   48,844 B 純音訊存成 .mp4＋toast「已下載整片」— **rule #7 現行犯**
   （download-click 08:48:43 → segments-saved 48,844 → id=1401 USER_CANCELED）

### 沒縮圖（kantv）

makeItem net-capture 路 el=null → thumb=null（HLS 卡從來沒有縮圖）；X 的 SEG 卡有
el=vid → captureThumb 有圖；YT 走 captureYtThumb。UI 層小修。

### blob×8 卡

X player 的 MSE capture 路（main-hook SourceBuffer）— diag #19 的 `{moof:true, video:false,
audio:true, 101,102}` 即此路 → T3 主查對象。

### 對 T3/T4 的影響

- T4 驗證器直接閘住 bug 6（48KB audio-only 不得回報成功）
- T3 範圍修正：X 主要走 SEG/segGroup 卡層＋HLS master（影音分離 renditions）；
  MSE blob 路為第二線
- ㄚ爺三觀察：kantv 有影有聲 ✅（沒縮圖＝UI）、x＝卡片層法證鏈、yt 沒問題 ✅

---
## 之二十一 — Task 4 輸出驗證器：verify.js＋五道存檔閘門（v1.1.19・2026-12-16）

### 動機（rule #7 現行犯）

diag #20：X segGroup uuid 分支只抓 Object.values(segs)（segCount:1）→ 48,844 B 純音訊
fragment（styp+moof・無 ftyp 無 moov）存成 .mp4＋toast「已下載整片」＋id=1401 complete。
下載 complete ≠ 影音完整 — Task 4 規格八項：MP4 可解析／Video Track／Video Codec／影像
尺寸／Duration>0／Audio（若存在）有效／影音時間軸合理／檔案完整性 → 驗證失敗不得標記成功。

### verify.js（228 行・純 DataView box walker・無 DOM）

- `verifyMp4(bytes, opts)` → `{ tier: "ok"|"warn"|"fail", reasons: [...], info: {...} }`
- 八道檢查：ftyp 存在／moov＋trak＋hdlr 齊全／stsd codec 白名單（VIDEO 14・AUDIO 8）／
  tkhd 寬高有效／mvhd＋mdhd duration>0／stsz＋stco Σsizes 對帳／A/V duration delta／
  Σsizes vs 檔案大小
- `opts.expectVideo === false` → audio-only 合法交付（第二道變「至少一軌」、時間軸比較跳過）
- 出口：`root.verifyMp4`＋module.exports — content-script 同 world bare reference、node 可測
- tools/v4-test.cjs corpus harness

### corpus 5/5（3.83s・node --max-old-space-size=4096）

| 標本 | 大小 | 結果 |
|---|---|---|
| full_stbl.mp4（kantv golden）| 658,161,673 | **OK** — avc1 1920×1080／mp4a 48k・avDelta 0.249s・Σsizes 656,692,504 == mdat |
| full_rebase2.mp4 | 659,136,052 | FAIL×3 — stsz 空／duration unknown／fragment-driven |
| x_aud.m4s（X 偽成功標本・curl 實取）| 48,844 | FAIL — no ftyp／no moov (fragment-only) ← **rule #7 現行犯被閘死** |
| v4_trunc.mp4（1MB 切首）| 1,048,576 | FAIL — box chain 24/1,048,576 |
| v4_zero.mp4 | 0 | FAIL — too small |

### 接線兩跌・零寫入對帳 ×2

1. **第一跌**：`AssertionError: ('G1', 0)` — G1 錨點取自舊地圖註記的幽靈事件名
   `mse-mux-saved`（全檔 0 命中；實際 mse-mux 系列只有 null/trackid/trex/ok/failed）。
   non-ASCII dash 全檔掃描排除藏字元（EM DASH×41＋MINUS×3 全在註解）。write 在 assert 後 → 零寫入。
2. **第二跌**：`StopIteration` — G4 探索條件假設 `let w;` 存在，實際 picker 路是
   `const fh = await window.showSaveFilePicker(...)`（YT 區巢深 8 空格、非記憶中的 2 空格）。
   全部 edits 留在記憶體、apply 前炸 → 再次零寫入（git diff 空證實）。
3. **教訓**：錨點一律由檔案自身 slice（行號＋內容雙斷言）；repr 先行；YT 區全貌
   2660-2810 dump 後才定案。

### 五道閘門（v1.1.19・saveBlob 全圖 9 呼叫點 → 5 閘＋2 豁免）

- **W0** @1614 前插 `verifyGate(blob, filename, tag, expectVideo)` helper：非 MP4 系檔名
  （`/\.(mp4|m4v|m4a)$/i` 白名單）→ tier "skip" 放行＋diag verify-skip；verifier crash →
  catch → tier "warn" 永不擋（rule #5：never worse than no gate）
- **G1** mse-mux（downloadMse 合併檔・expectVideo true — mux 必要 v+a・.webm 自動 skip）
- **G2** per-track（forEach→for 迴圈・expectVideo＝`suffix !== "_audio"`・blocked 逐軌
  toast・summary toast 改 savedN／tracks.length）
- **G3** seg-group（.then→async・strict true・blocked 另記 diag segments-blocked）
- **G5** hls（.then→async・`!r.streamed && r.blob` 分支才閘）
- **GY** yt-stream **三合一 hoisted**：picker／anchor／base64 handoff 三路由共用一道閘
  （@2738 BIG 定義後）— body 只驗一次；blocked → toast+return（finally 清 progress）；
  閘的 await 若吃掉 picker transient activation → 既有 catch 降級錨點路（注釋 @2727-2735
  白紙黑字：activation 在多秒 fetch 間就會過期）
- 豁免：@163 diag 文字匯出／@2628 m3u8 匯出（非 MP4 系檔名）
- **v1 gap**：①@2798 direct URL → background chrome.downloads（檔案化・content 閘不到）
  ②@1457 downloadHls streamed picker 路（邊串邊寫・v1 不閘）

### 新發現：downloadSegmentsFull 無 x2Post

x2Post 只存在 downloadHls（@1568 remux／@1582 raw）；downloadSegmentsFull（@2397-2441）
兩個 return 都是裸串接 → X segGroup m4s 補齊產出恆 fragment-only（無 moov）→ G3 必擋。
**這正是 rule #7 要行為**：偽成功不再靜默落盤、附原因擋下；真修法屬 Task 3（X 卡層／
MSE 路）。Kantv 走 downloadHls→remux→x2Post 產出合法 progressive mp4 → G5 過。

### 驗證

- node --check content.js／verify.js rc=0・manifest JSON parse OK
- grep verifyGate=6（1 def＋5 calls）・await verifyGate=5
- git diff：+81/−15・content.js 3,222→3,287 行（wc -l）
- manifest：v1.1.19・content_scripts ② `["vendor/mux.min.js","x2patch.js","verify.js","content.js"]`
- trap scan：五檔（trap_scan.py 只吃 md/json 附檔名；js/cjs 用同一 TRAP class inline 掃）
- 待 live：YT／KanTV／X 三站回歸（Task 5 前哨）— X segGroup 應見「驗證未過・未存檔」

---

## 之二十二 — Task 5 YT 回歸：via-ytStream route＋fMP4 verifyGate 放行（v1.1.20→v1.1.23・2026-12-16）

### 根因鏈（七層・法證定讞）

| # | 根因 | 證據 |
|---|------|------|
| 1 | Blob 卡走 MSE mux 出 WebM | diag `mse-forensics` magic `1a 45 df a3`（EBML）；`verify-skip why=non-mp4` |
| 2 | Harvest 挑 DASH 最高畫質而非 progressive itag 18 | `ytPlainUrlFormats` 無 `_prog` 標記・sort 只比 height |
| 3 | 早退 guard：已有 VID 卡就不 harvest | `items.some(...)` return 讓 pool 永遠只有 VISIONOS DASH |
| 4 | Route 只認 `kind==="blob"`・VID 卡是 `kind==="ytStream"` | `tryRoute()` 早退跳過 harvest |
| 5 | `ytSeedOrder` 無 progressive 優先 | pool 內 DASH seed 分數較高搶在前 |
| 6 | Window IPR itag 18 URL 全滅 HTTP 403 | 四種 header 組合實測全 403・`bui`/`spc` token 綁 session |
| 7 | verifyGate 擋 fMP4（無 stbl/stsz） | diag `verify tier:"fail" reasons:["audio track has no samples (stsz empty)","stbl empty ..."]` |

### 修法

**content.js（v1.1.20→v1.1.22・七刀）**
- `ytPlainUrlFormats` ＠591：`_prog` 標記 progressive/adaptive
- `harvestYtPlainUrls` ＠609：sort 前置 `_prog` 優先
- `harvestYtStreamForDownload` ＠655：全文重寫 — always-harvest＋merge 進 VID 卡 pool
- route ＠2700：移除 `if (tryRoute()) return;` 捷徑
- ytStream 分支 ＠2837：harvest 包 `.then()` 再 fetch
- `ytSeedOrder` ＠864：`item.url` +10 bonus
- `fetchYtPlayerResponse` ＠485：`force=true` 時 innertube POST 優先

**verify.js（v1.1.23・四刀・228→258 行）**
- header：fMP4 支援註解
- moov 解析後：偵測 `mvex`/`moof` → walked moof/traf/trun 數 sample count
- 音軌檢查：`nSamples===0 && !isFragmented` 才 fail
- integrity check：`isFragmented && fragSamples>0` → `info.sampleTotal = fragSamples`（放行）

### 測試（Launch #22・Me at the zoo・jNQXAC9IVRw）

- **Toast**：`已開始下載 Me at the zoo.mp4（0.7 MB，VID＋AUD 合併）`
- **Verify diag**：`tier:"ok" reasons:[]`
- **dl/**：742,006 B・`ftyp` magic（`dash` brand）
- **Box 結構**：`ftyp` + `moov`(mvhd+mvex+2trak) + 5×(`moof`+`mdat`)・1,105 samples
- **ffprobe**：H.264 320×240 15fps + AAC 44100Hz stereo・video 18.93s / audio 18.06s
- **node --check**：SYNTAX OK 258 行・test harness "(no fails)" 5/5

### 法證過程

- chrome.log `grep itag` → 21 條 VISIONOS 怪 URL（`expire=4210460167`≈2103・`dur=62078655`≈718天）
- Python `urllib.request` 直抓 itag 18 URL → 四種 header 全 403・body 空
- CDP `Runtime.evaluate` `awaitPromise:true` → window IPR ALL FORMATS dump：prog itag 18 `url:"Y"`・14 adaptive 全 `url:"N"`
- SW target attach → `diagLoad()` → 261 條 diag → 完整根因鏈定讞

### 遗留

- itag 18 progressive URL 仍 403（innertube 回的新 token 也綁 session）→ DASH fallback 接手・不影響結果
- KanTV/dramasq 縮圖（修法已設計未落碼）
- X T3 修法待定案
- `fetchYtStreamBytes` 進度不回報（mapPool 只在全部完成後 call onProgress）
