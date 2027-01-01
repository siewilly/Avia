# Avia Desktop Pet（Windows / Linux 跨平台桌寵）

支援**雙模式**切換的透明桌面寵物，直接共用主專案 `../public/obs/assets/` 的 35 張動作圖與提示音效（不重複複製圖檔），並與網站後端透過 SSE 即時連線。

- **觀眾端（`viewer`）**：即時顯示餵食動畫、摸摸愛心、升級慶祝氣泡，以及 Avia 回報「我去吃飯囉！」時的開心回饋氣泡。
- **Avia 主播端（`owner`）**：除了上述互動外，於用餐時間收到聚合後的吃飯提醒（系統原生通知＋氣泡），可直接在桌面點擊 **「✅ 我去吃飯了！」** 一鍵回報並同步停止所有提醒，也可切換勿擾模式（DND）。

> **主網站伺服器仍保持零外部 npm 依賴**；Electron 相關套件只隔離安裝在本 `desktop/` 目錄下。

---

## 本機開發啟動

```bash
cd desktop
npm install
npm start
```

首次開啟後，右鍵點擊桌寵或點右上角 `⚙` 進入設定：
1. 填入**伺服器網址**（例如本機 `http://localhost:5000` 或正式網域／Tunnel 網址）。
2. 選擇 **觀眾端** 或 **Avia 主播端**。
3. 若選擇主播端，登入管理員帳號即可使用桌面一鍵確認吃飯與系統匣勿擾切換。

### 操作方式
- **左鍵拖曳**：移動桌寵位置（會自動記住視窗座標）
- **單擊或滑鼠來回撫摸**：觸發開心彈跳與愛心粒子
- **右鍵 / `⚙` / 系統匣圖示**：開啟設定、顯示／隱藏、鎖定點擊穿透、重新連線

---

## 打包安裝檔

### Linux（AppImage / `.deb`）

```bash
cd desktop
npm run build:linux
```

輸出檔案會位於 `desktop/dist/`。

### Windows（NSIS 安裝檔 / Portable 免安裝版）

建議在 **Windows 環境**執行打包以獲得最佳相容性：

```bash
cd desktop
npm install
npm run build:win
```

輸出 `.exe` 位於 `desktop/dist/`。
