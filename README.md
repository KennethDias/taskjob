# TaskPilot v5.1

跨組協作・每週進度報告・iOS Scriptable 整合任務追蹤工具（單頁靜態 PWA）。

## 隱私與開源說明
- **公開前端不含任何個人資料**：預設開啟為完全空白畫面，需透過「同步中心」連線至自己的 **GitHub Private Repo**（支援 AES-256-GCM 端到端加密），或自行匯入本機 JSON 備份才會顯示資料。
- **雙檔同步架構**：
  - `taskpilot-data.json`：完整主檔（AES-256-GCM 端到端加密）。
  - `widget-summary.json`：極簡摘要檔（不含敏感內文與附件，僅供 iPhone Scriptable 小工具背景讀取）。
- **可自由 Fork 客製**：適合個人或朋友／同事 Fork 部署到自己的 GitHub Pages，並搭配各自的私有資料倉庫使用。

## 快速開始
1. Fork 或上傳本倉庫檔案至自己的 GitHub Pages（`main` 根目錄）。
2. 另建一個 **Private Repo** 存放資料，並建立僅具該倉庫 `Contents: Read & Write` 權限的 Fine-grained Token。
3. 開啟網頁 → 點擊「同步中心」填入倉庫名稱（`owner/repo`）、路徑（如 `taskpilot-data.json`）、Token 與解密密碼。
4. （選用）將 `taskpilot_widget.scriptable.js` 複製至 iPhone Scriptable App，首次執行依提示填入 Token／倉庫／`widget-summary.json` 即可。

## 倉庫檔案清單（共 10 檔）
- `index.html`
- `manifest.webmanifest`
- `sw.js`
- `icon-180.png`
- `icon-192.png`
- `icon-512.png`
- `favicon.ico`
- `taskpilot_widget.scriptable.js`
- `.nojekyll`
- `README.md`
