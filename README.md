# Avia Feeding Center

Avia VTuber 互動餵食網站與跨平台桌面鼠兔桌寵。讓大家在三餐時間提醒 Avia 吃飯、摸摸 Avia，並即時收到 Avia 回覆「我去吃飯囉！」的雙向互動小工具。

---

## 📖 使用須知（新手教學）

以下只介紹大家最常用到的 **「網頁版」** 與 **「電腦桌寵版」**，照著步驟做就可以直接玩！

> **想看更完整的分角色圖文步驟？**
> - 👉 **[📘 觀眾（使用者）新手教學完整版](docs/USER_GUIDE.md)**
> - 👉 **[📗 Avia（管理員）新手教學完整版](docs/ADMIN_GUIDE.md)**

### 🌐 一、網頁版怎麼用？

#### 1. 觀眾（飼養員）怎麼玩？
1. **先註冊帳號**：點網頁右上角的 **「註冊」**，填寫帳號、密碼，以及你的**顯示暱稱**（暱稱註冊後會固定綁定帳號，之後餵食都會顯示這個名字）。
2. **餵食 Avia**：
   - 依台灣時間開放三餐：**早餐 `08:00–10:00`**、**午餐 `12:00–13:00`**、**晚餐 `17:00–19:00`**。
   - 選一種食物（`日常飼料` / `胡蘿蔔` / `小點心`，每天會有一樣是「今日最愛」，餵到會多加好感度 ⭐），想留話也可以順便打字，再按 **「🥣 餵食 Avia」** 就完成囉！
   - 每餐最多可以餵 **3 次**，每次間隔 **3 分鐘**（畫面上會直接顯示剩餘次數跟倒數）。
3. **摸摸 Avia**：
   - 把滑鼠或手指放在頁面中央的 Avia 鼠兔身上**左右來回撫摸**（只點一下不會算喔～），冒出愛心、進度條集滿就會摸摸成功並加好感度！每天最多 **20 次**，間隔 **10 秒**。
4. **收 Avia 的吃飯回覆通知**：
   - 點擊互動舞台右上角的 **「🔔 開啟 Avia 回覆通知」** 並按瀏覽器的「允許」。
   - 當 Avia 回報已經吃飯時，網頁最上方會跳出通知條、鼠兔會開心彈跳，瀏覽器右上角也會同步跳出提醒！

#### 2. Avia 本人（管理員）怎麼用？
> 管理員帳號會由架設伺服器的人手動開通。登入管理員帳號後，**只會看到專屬的回覆與通知頁面（`/avia/`）**，不會跳到一般觀眾首頁。

1. **登入管理員頁**：打開網站的 **`/avia/`**（或從 `/auth/?mode=login` 直接登入已開通的帳號），系統就會自動帶你進來。
2. **開啟吃飯提醒推播（手機／電腦都可以）**：
   - 點 **「開啟手機推播」** 並按「允許通知」，再點 **「發送測試通知」** 確認有跳出彈窗就代表成功了！
   - **iPhone / iPad 小提醒**：請先用 Safari 開啟網頁 → 點下方 **「分享 → 加入主畫面」** → 從桌面圖示打開後再點「開啟手機推播」。
3. **調整勿擾與提醒頻率**：
   - 忙線或不想被打擾時，把 **「勿擾模式」** 打開就會暫停所有提醒。
   - 可以自由選擇提醒間隔（每 `15` / `30` / `60` 分鐘彙整提醒一次，不會被洗版）。
4. **一鍵回覆大家**：
   - 吃飯時點上面的快速語句（例如「正在吃飯 🍽️」、「吃飽啦 💗」）或自己打一句話，再按 **「我吃早餐／午餐／晚餐了！」**，就會立刻停止提醒並通知所有觀眾和桌寵。

---

### 🐰 二、電腦桌寵版怎麼用（Windows / Linux）

**不用下載整個網站的程式碼！** `desktop/` 資料夾已經內建所有圖片與音效，**只要單獨下載 `desktop/` 資料夾就能直接啟動**。

#### 步驟 1：只下載 `desktop/` 資料夾

**方法 A（最推薦，用終端機只抓 `desktop`）：**
```bash
git clone --filter=blob:none --sparse https://github.com/siewilly/Avia.git
cd Avia
git sparse-checkout set desktop
cd desktop
```

**方法 B（不想用指令）：**
把這個資料夾網址貼到 GitHub 單資料夾下載工具（例如 Download Directory / DownGit）下載成 zip 解壓縮即可：
```text
https://github.com/siewilly/Avia/tree/main/desktop
```

#### 步驟 2：安裝並啟動桌寵（需要電腦有安裝 Node.js）

```bash
npm install
npm start
```

> **Ubuntu 24.04+ Linux 小提醒**：如果執行 `npm start` 時出現 `chrome-sandbox` 權限錯誤，改執行下面這行就能直接打開：
> ```bash
> npm run start:nosandbox
> ```

#### 步驟 3：基本操作與設定
- **左鍵拖曳**：把 Avia 拖到螢幕任何你喜歡的位置（下次打開會自動記住）。
- **單擊／滑鼠左右摸頭**：觸發開心彈跳與冒愛心。
- **右鍵點擊 Avia（或點右上角 `⚙`）**：打開設定視窗，把 **「伺服器網址」** 改成你要連線的網站網址，並選擇 **「觀眾端」** 或 **「Avia 主播端」**。
- **右下角系統匣小圖示**：可以隱藏／顯示桌寵、鎖定點擊穿透（滑鼠直接點到後面視窗）、測試桌面通知或退出。

#### 步驟 4：直接在桌寵「餵食」或「回覆」

- **觀眾端（預設）**：
  1. 點桌寵右上角 **「🥣 餵食」**（或在系統匣點「開啟餵食欄位」）。
  2. 用你在網頁版註冊好的帳號登入（還沒註冊可以點「註冊帳號」直接開啟網頁）。
  3. 選食物（`⭐` 代表今日最愛）、寫留言、按 **「🥣 送出餵食」** 或 **「💗 摸摸」** 就可以直接在桌面上互動囉！
  4. Avia 回覆吃飯時，桌寵會冒出氣泡並跳系統通知告訴你。

- **Avia 主播端（管理員）**：
  1. 在 **⚙ 設定** 切換成 **「Avia 主播端」**。
  2. 點桌寵右上角 **「🍚 回覆」**，登入已被開通權限的管理員帳號。
  3. 觀眾餵食（60 秒節流）或用餐時間到時，電腦會直接跳系統通知與桌寵氣泡。
  4. 打開 **「🍚 回覆」** 欄位，點快速語句或自己打一句話，再按 **「早餐／午餐／晚餐」** 就能一鍵回覆所有人並停止提醒！

---

## 🛠️ 開發與伺服器架設說明

以下資訊供**自行架站與開發維護者**參考（一般使用者看到上面即可）。

### 環境需求
- **Node.js ≥ 22.5**（主伺服器使用內建 `node:sqlite`，零外部 npm 依賴；建議 Node 24 LTS）

### 啟動伺服器
```bash
npm start            # 正式模式（預設 http://localhost:5000）
npm run start:preview # 預覽模式（提供非用餐時段無限餵食測試開關）
npm test             # 執行 17 組自動化整合測試
```

若需調整連接埠、資料庫路徑或反向代理設定（`TRUST_PROXY=true`），可複製 `.env.example` 為 `.env`。

### 手動授予／管理管理員權限（僅限伺服器端）

先讓該帳號於 `/auth/?mode=register` 完成註冊，再由伺服器端手動授權（首頁不提供管理員入口，授權帳號登入後只會進入 `/avia/`）：

```bash
npm run grant-admin -- <已註冊帳號>
npm run revoke-admin -- <已註冊帳號>
npm run list-admins
```

### 頁面與功能入口

| 用途 | 路徑 |
|---|---|
| 觀眾互動首頁 | `http://localhost:5000/` |
| 註冊頁面（暱稱綁定帳號） | `http://localhost:5000/auth/?mode=register` |
| 登入頁面 | `http://localhost:5000/auth/?mode=login` |
| 管理員專屬回覆與推播頁（手機／電腦共用） | `http://localhost:5000/avia/` |
| OBS 透明鼠兔桌寵 | `http://localhost:5000/obs/` |
| 首頁嵌入預覽模式（無音效、無提醒） | `http://localhost:5000/obs/?embed=home` |

### 帳號與點擊次數規則（正式模式）

| 項目 | 每帳號限制 | 同 IP 防分身上限 | 冷卻時間 |
|---|---|---|---|
| **餵食**（早/午/晚餐時段） | 每餐 **3 次** | 每餐 **6 次** | **3 分鐘**（依帳號獨立倒數） |
| **摸摸**（全天候開放） | 每天 **20 次** | 每天 **40 次** | **10 秒**（依帳號獨立倒數） |
| **註冊** | 帳號 3–20 碼英數底線、暱稱必填 1–20 字、密碼 6–72 字 | 每小時最多 **3 個**帳號 | — |
| **登入保護** | — | 同 IP + 帳號 10 分鐘內最多失敗 **10 次** | 超過暫鎖 10 分鐘 |

### 目錄結構

```text
.
├── .env.example              # 環境變數範例
├── package.json              # start / start:preview / tunnel / grant-admin / revoke-admin / list-admins / test
├── scripts/
│   └── set-admin.mjs         # 手動授予／移除／查詢管理員帳號 CLI
├── server/                   # 零依賴 Node.js + SQLite + SSE + Web Push 後端
├── public/                   # 觀眾首頁、/auth/、/avia/、/obs/、PWA manifest & sw.js
├── docs/                     # 觀眾與管理員的新手使用說明（USER_GUIDE.md / ADMIN_GUIDE.md）
├── desktop/                  # 完全獨立的跨平台 Electron 桌面桌寵（內含 assets/，可單獨下載）
└── tests/
    └── smoke.test.mjs        # 自動化整合測試（17 項）
```

### SQLite 資料表

預設存放於 `data/avia.db`（WAL 模式，啟動時自動建立，已加入 `.gitignore`）：
`users`（含 `is_admin`）、`user_sessions`、`login_attempts`、`feed_usage`、`pet_usage`、`feed_events`、`pet_events`、`meal_confirmations`（含 `note`）、`owner_preferences`、`push_subscriptions`、`meal_reminder_logs`、`user_affection`。

### 好感度系統規則

設定於 `server/config/affection.config.js`，總分只增不減：
- **等級**：`Lv.1 (0)` 初來乍到 → `Lv.2 (150)` 眼熟小夥伴 → `Lv.3 (350)` 專屬餵食官 → `Lv.4 (1,500)` 貼心好朋友 → `Lv.5 (9,000)` Avia 的心頭肉 → `Lv.6 (18,000)` 傳說級鼠兔守護者。
- **計分**：每日首餵 `+20`、每次餵食 `+8`、命中今日最愛食物 `+4`、有留言 `+2`、連續餵食第 2–6 天 `+3`／第 7 天起 `+8`、摸摸每次 `+1`（每日上限 `+10`）；每日總上限 `60 點`。

### API 一覽

| Method & Path | 權限 | 說明 |
|---|---|---|
| `GET /api/health` | 公開 | 健康檢查 |
| `GET /api/auth/me` | 公開 | 查詢目前登入狀態（含 `isAdmin`） |
| `POST /api/auth/register` | 公開（IP 3/hr） | 註冊帳號並綁定暱稱，自動登入 |
| `POST /api/auth/login` | 公開（防爆破） | 帳號登入 |
| `POST /api/auth/logout` | 公開 | 登出 |
| `GET /api/quota` | 公開 | 查詢餐次、今日最愛食物與餵食／摸摸配額 |
| `GET /api/feeds?limit=20` | 公開 | 取得最新餵食紀錄 |
| `GET /api/affection/leaderboard?limit=5` | 公開 | 取得好感度排行榜 Top 5 |
| `POST /api/feeds` | 需登入 | 送出餵食 |
| `POST /api/pets` | 需登入 | 送出摸摸 |
| `GET /api/confirmations/today` | 公開 | 取得今日用餐確認狀態與最新回覆 |
| `GET /api/admin/me` | 公開 | 查詢管理員登入狀態 |
| `POST /api/admin/login` | 公開（需 `is_admin`） | 管理員登入 |
| `POST /api/admin/logout` | 公開 | 管理員登出 |
| `POST /api/admin/confirmations` | 需管理員 | 回覆吃飯狀態並同步推播 |
| `GET / POST /api/admin/reminder-settings` | 需管理員 | 讀取／更新勿擾模式與提醒間隔 |
| `GET /api/push/vapid-public-key` | 公開 | 取得 VAPID 公鑰 |
| `POST /api/admin/push/{subscribe,unsubscribe,test}` | 需管理員 | 管理 Web Push 訂閱與測試通知 |
| `GET /api/events/stream?channel=public\|obs\|desktop` | 公開 | SSE 即時事件串流 |
| `POST /api/integrations/{feed,pet,confirmations}` | `X-API-Key` | （選用）外部系統串接端點 |

### 選用：對接原有外部服務（預設皆關閉）

本倉庫**不包含任何真實 API Key 或金鑰**；需要接回原本的外部服務時，填入對應設定即可自動啟用：
- **Firebase RTDB 鏡像**：`.env` 填入 `FIREBASE_DATABASE_URL`、`FIREBASE_AUTH_TOKEN`
- **Google Analytics**：`public/js/config/runtime.config.js` 填入 `GA_MEASUREMENT_ID`
- **前後端分離**：`runtime.config.js` 填入 `API_BASE_URL` ＋ `.env` 填入 `CORS_ORIGIN`
- **外部 Bot Webhook**：`.env` 填入 `INTEGRATION_API_KEY`、`WEBHOOK_URL`、`WEBHOOK_SECRET`
