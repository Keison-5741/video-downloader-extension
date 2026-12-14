# PROJECT_STATUS — video_downloader 仿 Video Download Helper 的 Chrome 外掛

更新：2026-12-13

## 目前目標
仿「Video Download Helper」：偵測當頁媒體、暗色面板一鍵下載。**重點：YouTube 要能下出「完整檔」而非 133KB 碎片。**

## 本次關鍵發現（決定架構）
對 2026-12 的 YouTube 實測逆向了 player 機制，結論如下：
1. **MSE 攔截本質上只抓到「已緩衝窗口」**：YouTube 的 SourceBuffer 會隨時移除舊片段（滑動窗口），所以 `appendBuffer` 累積永遠不是完整影片 → 舊版下出 133KB 的根因。**MSE 路徑對 YouTube 已確認無效於完整下載。**
2. **簽名已改為 HMAC 計算**（player.js 內 `b.encrypt(m)` / `hmac` / `signatureTimestamp`），**不再是舊的 base64 字串擾動**。ytdl-core 4.11.5 的 markers（`a.set("alr","yes");c&&(c=`）在当前 player.js **已匹配不到** → 「解 signatureCipher」这条路断了。
3. **高畫質（1080p+）走 S-ABR / Umpire 協議**（`streamingData.serverAbrStreamingUrl`，`content-type: application/vnd.yt-ump`）：
   - 需要 `Referer: https://www.youtube.com/` 回傳 200（無 Referer 會 403）。
   - 回應是「巢狀 base64 包 protobuf」的 control message（96 bytes），**不是影片本體**；實際 format 資料另有後續步驟，屬私有二進位協議，盲做風險極高。
   - 因此「直連 signatureCipher / S-ABR manifest 解析」都不實作。

## 本次架構決策（改採網路攔截）
**不逆向 HMAC/S-ABR，改抓「瀏覽器自己正在用的、已簽名的 videoplayback 網址」再回放。**
- 頁面（MAIN world）在 `mse-inject.js` 內 hook `window.fetch` + `XMLHttpRequest.open`，攔截任何含 `videoplayback` 且**帶 `range=`** 的請求（帶 range 才是真正的媒體 chunk；S-ABR control endpoint 是無 range 請求，自動被過濾掉）。
- 去掉 `range=` 參數得到「該 format 的 base 網址」（已含簽名），`postMessage` → content。
- content 端 `addYtStreamUrl()` 建立 item（依 URL 的 `ms=`/`mm=` 參數分類 Video/Audio）。
- 下載時 `ytStreamDownloadUrl()` 對 base 補 `&range=0-999999999`，走 background `chrome.downloads`（串流落盤、含 cookies）→ **下完整檔**。
- 優點：**免疫混淆/協議改版**（不解析 player.js、不算 HMAC），只複用頁面已成功的簽名網址。
- 取影片標題/時長：content 端 `readYtPlayerResponse()` 從 `<script>` 內的 `ytInitialPlayerResponse` 解析（已實測可正確取出 title/lengthSeconds）。

## 已實測驗證（本環境、無 Chrome，純 HTTP + Node）
- ✅ 抓取真實 YouTube watch 頁（dQw4w9WgXcQ），`readYtPlayerResponse` 邏輯正確解析出 title、formats(1)+adaptive(26)、progressive itag18 含 signatureCipher。
- ✅ 取得 player.js（`/s/player/.../base.js`，~3MB）；**確認 ytdl-core markers 已失效**（`decipher marker present: false`）。
- ✅ S-ABR endpoint：無 Referer=403；加 `Referer` 回 200 + 96-byte Umpire manifest（解出巢狀 base64→protobuf，內含 videoId+40-byte token）。
- ⚠️ **未能在本環境完整下出可播放檔**：此環境無 Chrome、拿不到「頁面實際发出的 format chunk 簽名網址」來驗證 `range=0-999999999` 回放。此步**需 Edison 在 Chrome 實測 30 秒確認**（見下）。

## 已完成內容（專案 `/data/projects/video_downloader/`）
- `manifest.json`：MV3，`downloads/storage/activeTab/tabs/scripting` + `<all_urls>`；content scripts：`mse-inject.js`(document_start) + `content.js`(document_idle)，皆 `all_frames`。
- `background.js`(SW)：`vdl:download-url`(chrome.downloads, 清洗檔名/saveAs/uniquify)、`vdl:fetch-url`(代抓回 base64, 繞 CORS)、`vdl:get/set-state`；`action.onClicked` toggle（含 script 補注入）。**已移除**失效的 `registerContentScripts`→`mse-hook.js` 註冊（該檔不存在，靜默失敗）。
- `content.js`：
  - 偵測：`<video>/<audio>` + `performance` 資源 + MutationObserver + 4s 輪詢；分類 blob/hls/mp4/webm/dash/ogg/m4s/ts。
  - **YouTube 網路攔截**：`isYouTubeWatchPage` / `readYtPlayerResponse` / `refreshYtMeta` / `addYtStreamUrl` / `ytStreamDownloadUrl`；`init` 監聽 `vdl:net-url`。
  - 下載分流：直連(mp4/webm/ogg)→chrome.downloads；HLS→抓 m3u8/AES-128 解密/併段→Blob；blob(MSE)→best-effort fMP4（僅緩衝窗口，toast 已明確告知非完整）。
  - **排版修正**：媒體卡改為「縮圖+標題」在上、「Download 列」置底整列（`.vdl-media-bar`）；移除多餘 select；解析度/流別以 badge 顯示（`.vdl-badge2/3`）；Rename 移入選單。
  - Shadow DOM 暗色 UI、CSS 內嵌(`VdlCSS`)、可拖曳、Toast、設定 modal。
- `mse-inject.js`(isolated, document_start)：注入 MAIN_HOOK（main world）→ patch `SourceBuffer.appendBuffer`(MSE 累積) ＋ **新增 fetch/XHR hook 攔截 videoplayback**（`__VDL_NET_HOOKED__`，只收帶 `range=` 的）。
- `icons/`：16/32/48/128。

## 已知限制
- **YouTube 完整下載需「先播放幾秒」**（讓 player 發出 chunk 請求，攔截到簽名網址後才出現可下 item）；開面板即下載可能還沒抓到。
- 若頁面 player 在 document_start 前就存了 `fetch` 引用（極罕見），可能漏抓 → 目前未見。
- 多畫質：抓到幾個 chunk base 就出幾個 item（Video/Audio 分類）；adaptive 音影分兩檔（未做 mux）。
- S-ABR control endpoint 若被誤當流（無 range 已過濾）→ 低風險；仍無「下載完成體積過小」自動警報（可後補 `chrome.downloads.onChanged` 體積檢查）。
- DASH `.mpd`、SAMPLE-AES 仍不支援；`SubtleCrypto` 需 secure context。

## 待 Edison 實測（回傳結果）
1. chrome://extensions → Reload 本外掛 → YouTube 影片頁 **F5**。
2. 點 extension icon 開面板，**播放影片 5~10 秒**。
3. 應出現標 `VID`(Video) / `AUD`(Audio) 的 item；點 `VID` 的 Download。
4. 確認：(a) 面板排版是否正常；(b) 下載檔是否為**完整、可播放**（體積應為數十 MB 級，非 133KB）。
5. 若仍是小檔/403 → 開 DevTools Console 貼回 `[VDL-NET]`/`[VDL]` log 與 Downloads 狀態，我再修。

## 失敗方案（記錄）
- **MSE 抓完整影片**：YouTube 滑動緩衝窗口，本質做不到 → 棄。
- **解 signatureCipher（ytdl-core 式）**：2026 簽名改 HMAC，markers 失效 → 棄（改網路攔截）。
- **S-ABR manifest 解析**：私有 Umpire 二進位協議，盲做風險高 → 棄（改網路攔截）。
- `content.css` fetch 取 CSS / `querySelector` 穿透 shadow / isolated-world patch SourceBuffer → 皆先前已修。
