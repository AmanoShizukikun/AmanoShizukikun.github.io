# AmanoShizukikun.github.io

天野靜樹的個人網站：**https://amanoshizukikun.github.io/**

純靜態網站，沒有打包工具也沒有相依套件，整個倉庫就是 GitHub Pages 發布的內容。全站共用一個 WebGL 世界，換頁不重新載入，支援深色與淺色主題。

## 頁面

| 網址 | 頁面 |
|---|---|
| `/` | 首頁：由捲動控制的 3D 分鏡，七個章節 |
| `/profile/` | 個人檔案 |
| `/works/` | 作品清單 |
| `/apps/nagato-sakura/` | 長門櫻計畫：AI 助理專案的介紹與互動示意 |
| `/apps/sakura-chat/` | 和長門櫻聊天：NSLM-2 語言模型直接在瀏覽器裡執行（WebGPU）；本體在 `app/`，由 NSLM-2 的 `apps/nslm-web` 建置產生 |
| `/apps/game-center/` | 遊戲中心：Cyber Race、Neon Snake、Cyber Piano、Wall Climber、FH6 調教計算器 |
| `/apps/webos/` | WebOS：在瀏覽器分頁裡執行的桌面環境 |
| `/apps/music/` | 音樂播放器 |
| `/apps/models/` | 3D 作品蒐藏庫，每件作品有自己的檢視頁 |
| `/apps/ns-room/` | 長門櫻的日常：她在房間裡的生活模擬 |
| `/apps/live2d/` | Live2D 作品：模型在頁面上即時運算 |
| `/apps/nijigen/` | 世界觀：常夜界 |

## 本機預覽

需要 [Node.js](https://nodejs.org/)。

```bash
node tools/serve.mjs
```

打開 http://localhost:4173 。這個伺服器的行為和 GitHub Pages 相同（目錄的 `index.html`、找不到時回傳 `404.html`）。不能直接雙擊 `index.html` 開啟，網站用的是 ES 模組與絕對路徑。

## 修改內容

每一頁有「來源」和「成品」兩份：來源在 `src/pages/`，成品（`index.html`、`profile/`、`works/`、`apps/<id>/` 等）由建置產生，**不要手改成品**。

```bash
node tools/build.mjs
```

改了來源、`assets/js/` 或 `assets/css/` 之後都要執行一次。建置會更新版本戳記，開著的分頁在下一次換頁時就會載入新版。

| 要改的東西 | 改哪裡 |
|---|---|
| 導覽、聯絡方式、作品清單 | `assets/js/data/site.js` |
| 首頁、個人檔案、404 的文字 | `src/pages/home.html`、`profile.html`、`notfound.html` |
| 其他頁面的文字 | `assets/js/data/`（`sakura.js`、`live2d.js`、`music.js`、`models.js`、`room.js`、`lore.js`…） |
| 其他頁面的版面 | `src/pages/<頁面>.mjs` |

新增作品的步驟（3D 模型、Live2D 模型、歌曲、房間裡的活動）在 [docs/PAGES.md](docs/PAGES.md) 各頁的段落裡。

## 專案結構

```
index.html, 404.html, profile/, works/, apps/   建置產生的頁面（不要手改）
src/pages/            頁面來源
assets/
  js/
    app.js            進入點
    core/             換頁、設定、身分層
    shell/            頁首、選單、設定面板、看板娘、遊戲中心側欄
    home/             全站共用的 WebGL 世界
    pages/            各頁的程式
    data/             各頁的內容
    live2d/ models/ room/ os/   Live2D 執行層、3D 檢視器、生活模擬、WebOS
  css/                樣式
  img/ fonts/ music/ models/ live2d/   素材
  vendor/             three.js、lucide（隨專案提供，不走 CDN）
  data/               加密後的真實身分
legacy/               舊站還在使用的遊戲與工具，由新外殼內嵌
tools/                建置、預覽與素材處理工具
docs/                 開發文件
```

`private/`（真實身分的明文與存取碼）、`notes/` 與 Live2D 原尺寸貼圖只留在本機，已列在 `.gitignore`。

## 工具

| 指令 | 用途 | 需要 |
|---|---|---|
| `node tools/build.mjs` | 從 `src/pages/` 產生所有頁面 | — |
| `node tools/serve.mjs` | 本機預覽伺服器 | — |
| `node tools/seal.mjs` | 把 `private/identity.json` 加密成 `assets/data/identity.sealed.json` | — |
| `node tools/models-scan.mjs` | 讀 3D 模型，算出面數、骨架等資訊 | — |
| `python tools/glb-optimize.py` | 縮小太大的 .glb（貼圖轉 WebP、壓縮頂點資料） | Pillow |
| `blender -b … --python tools/blend-to-glb.py` | 把 .blend 匯出成網頁用的 .glb | Blender |
| `node tools/music-scan.mjs` | 分析音檔，產生播放器用的頻譜 | ffmpeg |
| `node tools/live2d-textures.mjs` | 從 Live2D 原尺寸貼圖產生網頁用的 WebP | sharp |
| `python tools/lore-art.py` | 把世界觀的插畫原檔轉成網頁用的圖 | Pillow |
| `node tools/make-contour.mjs` | 產生 WebOS 背景的等高線圖 | — |
| `node tools/patch-legacy.mjs` | 讓舊站的作品能被新外殼內嵌 | — |
| `node tools/reskin-games.mjs` | 把舊遊戲的配色與字型換成全站風格 | — |

## 文件

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)：頁面怎麼產生、外殼、換頁、3D 世界、畫質、主題、身分層、作品清單、版本戳記、舊作品、首頁分鏡
- [docs/PAGES.md](docs/PAGES.md)：各頁面的內容、互動與新增內容的步驟

## 授權

程式碼採用 Apache-2.0（見 [LICENSE](LICENSE)）。three.js、lucide（各自的授權檔在 `assets/vendor/` 底下）與字型（SIL Open Font License，授權檔在 `assets/fonts/`）依各自的條款散布。`assets/live2d/live2dcubismcore.min.js` 是 Live2D Inc. 的 Cubism Core，依 Live2D 的授權條款散布。角色、插畫、模型、音樂等創作內容的著作權屬於作者。
