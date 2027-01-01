# Avia Desktop Pet（獨立桌寵，Windows / Linux）

這個 **`desktop/` 資料夾是完全獨立的**（已經內含 `assets/` 所有動作圖檔與音效），**不需要下載整個網站的原始碼**，只要單獨下載本資料夾就可以直接啟動使用！

---

## 只下載 `desktop/` 資料夾

### 方法 A：用指令只抓 `desktop`（推薦）

```bash
git clone --filter=blob:none --sparse https://github.com/siewilly/Avia.git
cd Avia
git sparse-checkout set desktop
cd desktop
```

### 方法 B：免指令下載
將資料夾網址貼到 GitHub 單資料夾下載工具（例如 Download Directory / DownGit）下載成 zip 解壓縮即可：
`https://github.com/siewilly/Avia/tree/main/desktop`

---

## 啟動方式（需安裝 Node.js）

```bash
npm install
npm start
```

### Linux（Ubuntu 24.04+）出現 `chrome-sandbox` 權限錯誤

1. **免 sudo 快速啟動**：
   ```bash
   npm run start:nosandbox
   ```
2. **保留 Chromium sandbox（只需設定一次）**：
   ```bash
   sudo chown root:root node_modules/electron/dist/chrome-sandbox
   sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
   npm start
   ```

---

## 使用方式

首次啟動後，右鍵點擊桌寵（或點右上角 `⚙`）打開設定：
1. 填入**伺服器網址**（例如正式網域或 `http://localhost:5000`）。
2. 選擇 **觀眾端** 或 **Avia 主播端**（切換會立刻自動儲存）。

### 雙模式互動面板
- **觀眾端（點右上角 `🥣 餵食`）**：登入註冊帳號後，直接從桌面選食物（`⭐` 為今日最愛）、寫留言投餵、按摸摸，並即時收到 Avia 吃飯回覆的氣泡與系統通知。
- **Avia 主播端（點右上角 `🍚 回覆`）**：登入已授權的管理員帳號後，用餐時間與觀眾餵食（60 秒節流）會跳系統通知；打開回覆欄位點快速語句或自訂留言，按 **「早餐／午餐／晚餐」** 即可一鍵回覆所有觀眾與桌寵！

### 其他操作
- **左鍵拖曳**：移動桌寵位置（會自動記住座標）
- **單擊或滑鼠來回撫摸**：觸發開心彈跳與愛心粒子
- **系統匣圖示**：顯示／隱藏、開啟餵食／回覆欄位、鎖定點擊穿透、勿擾模式切換、測試桌面通知、重新連線

---

## 打包安裝檔

```bash
npm run build:linux   # Linux：AppImage / .deb（輸出於 dist/）
npm run build:win     # Windows：NSIS / Portable .exe（建議在 Windows 下執行）
```
