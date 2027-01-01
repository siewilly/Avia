# Avia Feeding Center

Avia VTuber 互動餵食網站與跨平台桌面鼠兔桌寵。讓觀眾在三餐時間提醒 Avia 吃飯、撫摸 Avia 累積好感度，並在 Avia 回覆吃飯或發送廣播時即時收到網頁與背景推播通知。

---

## 📖 使用須知（新手教學）

以下介紹一般觀眾最常用的 **「網頁版」** 與 **「電腦桌寵版」**，照著步驟做就可以直接玩！

> 📘 **想看更完整的觀眾圖文教學？** 請查看 **[觀眾（使用者）新手使用說明](docs/USER_GUIDE.md)**。

### 🌐 一、網頁版怎麼玩？（觀眾／飼養員）

1. **註冊帳號並綁定暱稱**：點網頁右上角的 **「註冊」**，填寫帳號、密碼與顯示暱稱（註冊後暱稱固定綁定帳號）。
2. **三餐時段餵食 Avia**（台灣時間）：
   - 早餐 `08:00–10:00`｜午餐 `12:00–13:00`｜晚餐 `17:00–19:00`
   - 選擇食物（`日常飼料` / `胡蘿蔔` / `小點心`，每天有一樣是「今日最愛 ⭐」會額外加好感度），選填留言（**最多 20 字**），按下 **「🥣 餵食 Avia」**。
   - 每餐最多餵 **3 次**，每次冷卻 **3 分鐘**（畫面會即時顯示剩餘次數與倒數）。
3. **全天候摸摸 Avia**：
   - 將滑鼠或手指放在頁面中央的鼠兔身上**左右來回撫摸**（單點一下不會計算），進度條集滿即完成摸摸並加好感度。
   - 每天最多 **20 次**，每次冷卻 **10 秒**；額度用完仍可繼續互動撫摸。
4. **開啟背景回覆與廣播通知**：
   - 點擊互動舞台右上角的 **「🔔 開啟 Avia 回覆通知」** 並允許通知。
   - 當 Avia 回報吃飯或發送廣播時，網頁頂端會跳出提醒、鼠兔開心彈跳，支援 Web Push 的裝置即使關閉瀏覽器也能收到背景推播。
   - **iPhone / iPad**：請先用 Safari 開啟網頁 → 點底部 **「分享 → 加入主畫面」** → 從桌面圖示開啟後再點「開啟 Avia 回覆通知」。

---

### 🐰 二、電腦桌寵版怎麼用？（Windows / Linux）

**不需要下載整個網站程式碼！** `desktop/` 資料夾已內建所有圖片與音效，**只要單獨下載 `desktop/` 就能直接啟動**。

#### 步驟 1：只下載 `desktop/` 資料夾

**方法 A（終端機稀疏下載，推薦）：**
```bash
git clone --filter=blob:none --sparse https://github.com/siewilly/Avia.git
cd Avia
git sparse-checkout set desktop
cd desktop
```

**方法 B（免指令）：**
將以下網址貼到 GitHub 單資料夾下載工具（如 Download Directory / DownGit），下載 zip 解壓縮即可：
```text
https://github.com/siewilly/Avia/tree/main/desktop
```

#### 步驟 2：安裝並啟動（需安裝 Node.js）

```bash
npm install
npm start
```

> **Ubuntu 24.04+ Linux 提醒**：若出現 `chrome-sandbox` 權限錯誤，改執行：
> ```bash
> npm run start:nosandbox
> ```

#### 步驟 3：操作與餵食
- **左鍵拖曳**：將 Avia 搬到螢幕任意位置（自動記憶位置）。
- **單擊／滑鼠左右摸頭**：觸發開心彈跳與冒愛心。
- **右鍵點擊 Avia（或點右上角 `⚙`）**：打開設定，填寫要連線的伺服器網址（預設為「觀眾端」）。
- **點右上角「🥣 餵食」**：登入網頁版註冊的帳號，即可在桌面上直接選食物、留言、餵食與摸摸，並同步收到 Avia 回覆與廣播通知。
- **系統匣小圖示**：可隱藏／顯示桌寵、鎖定點擊穿透、測試通知或退出。

---

## 🛠️ 開發與伺服器架設說明

以下資訊供**自行架站與開發維護者**參考。

### 環境需求
- **Node.js ≥ 22.5**（主伺服器使用內建 `node:sqlite`，**零外部 npm 依賴**；建議 Node 24 LTS）

### 常用指令

```bash
npm start              # 正式模式（預設 http://localhost:5000）
npm run start:preview  # 預覽模式（提供非用餐時段無限餵食測試開關）
npm test               # 執行 19 組自動化整合測試
```

若需調整連接埠、資料庫路徑、反向代理（`TRUST_PROXY=true`）或選用外部整合，請複製 `.env.example` 為 `.env`。

### 手動授予／管理管理員權限（僅限伺服器端）

先讓帳號於 `/auth/?mode=register` 完成註冊，再由伺服器端手動授權（首頁不顯示管理員入口，授權帳號登入後會自動導向 `/avia/`）：

```bash
npm run grant-admin -- <已註冊帳號>
npm run revoke-admin -- <已註冊帳號>
npm run list-admins
```

> 📖 **管理員操作教學已內建在管理控制台頁面**：登入 `/avia/` 後，切換至 **「📖 新手教學」** 分頁即可查看完整的新手教學與常見問題。

### 頁面入口

| 用途 | 路徑 |
|---|---|
| 觀眾互動首頁 | `http://localhost:5000/` |
| 註冊頁面（暱稱綁定帳號） | `http://localhost:5000/auth/?mode=register` |
| 登入頁面 | `http://localhost:5000/auth/?mode=login` |
| 管理員專屬控制台（手機／電腦共用） | `http://localhost:5000/avia/` |
| OBS 透明鼠兔桌寵 | `http://localhost:5000/obs/` |
| 首頁嵌入預覽模式（無音效、無提醒） | `http://localhost:5000/obs/?embed=home` |

---

## 🏗️ 專案架構

```text
.
├── .env.example                       # 環境變數範本
├── package.json                       # 啟動、預覽、權限管理 CLI 與測試指令
├── scripts/
│   └── set-admin.mjs                  # 手動授予／移除／查詢管理員帳號
├── server/                            # 零依賴 Node.js + SQLite + SSE + Web Push 後端
│   ├── index.js                       # 伺服器啟動入口
│   ├── app.js                         # 應用組裝與路由掛載
│   ├── config/                        # app / domain / affection / env 設定
│   ├── db/
│   │   ├── connection.js              # node:sqlite WAL 連線
│   │   └── schema.js                  # 資料表建立與安全遷移
│   ├── http/                          # router / request / response / static-files
│   ├── push/                          # vapid.js / web-push.js（RFC 8291 加密推播）
│   ├── realtime/                      # event-bus.js（SSE 多頻道即時廣播）
│   ├── security/
│   │   ├── admin-guard.js             # 共用管理員驗證守衛
│   │   ├── cookies.js                 # Cookie 解析與建構
│   │   ├── crypto.js                  # scrypt 雜湊與 HMAC
│   │   └── user-session.js            # Session 讀取
│   ├── repositories/
│   │   ├── user.repo.js               # 註冊、登入防護、Session、管理員角色
│   │   ├── moderation.repo.js         # 封禁、扣點、三振永久封禁、封禁名單
│   │   ├── feed.repo.js               # 餵食配額與歷史紀錄
│   │   ├── pet.repo.js                # 摸摸配額
│   │   ├── affection.repo.js          # 好感度等級、加分與排行榜
│   │   ├── meal-confirmation.repo.js  # 每日用餐確認與回覆
│   │   ├── broadcast.repo.js          # 管理員廣播紀錄
│   │   └── reminder.repo.js           # 提醒偏好與 Web Push 訂閱
│   ├── services/
│   │   └── reminder-scheduler.js      # 節流彙整提醒與雙向推播排程
│   ├── integrations/                  # 選用：Firebase RTDB / Webhook 轉接器
│   ├── routes/
│   │   ├── health.routes.js           # /api/health
│   │   ├── user-auth.routes.js        # /api/auth/*
│   │   ├── feed.routes.js             # /api/quota, /api/feeds
│   │   ├── pet.routes.js              # /api/pets
│   │   ├── affection.routes.js        # /api/affection/leaderboard
│   │   ├── confirmation.routes.js     # /api/confirmations/today
│   │   ├── admin.routes.js            # /api/admin/{me,login,logout,confirmations,broadcast,affection,feeds,reminder-settings}
│   │   ├── moderation.routes.js       # /api/admin/bans, /api/admin/users/{ban,unban}
│   │   ├── push.routes.js             # /api/push/*, /api/admin/push/*
│   │   ├── events.routes.js           # /api/events/stream
│   │   ├── integration.routes.js      # /api/integrations/*（選用）
│   │   └── preview.routes.js          # /api/preview/anytime（預覽模式）
│   └── utils/time.js                  # 台灣時區時間工具
├── public/                            # 觀眾首頁、/auth/、/avia/、/obs/、PWA
│   ├── sw.js                          # Service Worker（背景推播接收與自動續訂）
│   ├── manifest.webmanifest           # PWA 設定檔
│   ├── css/                           # tokens / layout / components / auth / affection / pet-stage / avia-mobile / avia-moderation-guide
│   ├── js/
│   │   ├── main.js                    # 觀眾首頁組裝入口
│   │   ├── config/                    # foods / meals / runtime 設定
│   │   ├── core/                      # api-client / dom / time / storage / sse-client / analytics / web-push
│   │   ├── services/                  # API 呼叫封裝
│   │   └── features/                  # food-selector / feed-form / feed-list / pet-action / quota-banner / affection-card / leaderboard / user-auth / viewer-push / feedback-banner / meal-schedule / preview-bridge
│   ├── auth/                          # 獨立註冊／登入頁（含永久封禁提示）
│   ├── avia/                          # 管理員控制台（分頁式）
│   │   ├── index.html
│   │   └── js/
│   │       ├── main.js                # 控制台入口與分頁切換
│   │       └── features/              # actions / affection / history / moderation / push
│   └── obs/                           # OBS 透明鼠兔桌寵與互動撫摸舞台
├── desktop/                           # 獨立跨平台 Electron 桌面桌寵（內含 assets/）
├── docs/
│   └── USER_GUIDE.md                  # 觀眾新手使用說明
└── tests/
    └── smoke.test.mjs                 # 19 組自動化整合測試
```

---

## ⚙️ 核心規則與資料設計

### 帳號與互動限制（正式模式）

| 項目 | 每帳號限制 | 同 IP 上限 | 冷卻時間 |
|---|---|---|---|
| **餵食**（早／午／晚餐時段） | 每餐 **3 次** | 每餐 **6 次** | **3 分鐘** |
| **餵食留言** | 最多 **20 字** | — | — |
| **摸摸**（全天候） | 每天 **20 次** | 每天 **40 次** | **10 秒** |
| **註冊** | 帳號 3–20 碼英數底線、暱稱 1–20 字、密碼 6–72 字 | 每小時 **3 個**帳號 | — |
| **登入保護** | — | 同 IP + 帳號 10 分鐘內失敗 **10 次** | 暫鎖 10 分鐘 |

### 好感度與違規封禁規則
- **等級**（`server/config/affection.config.js`）：`Lv.1 (0)` 初來乍到 → `Lv.2 (150)` 眼熟小夥伴 → `Lv.3 (350)` 專屬餵食官 → `Lv.4 (1,500)` 貼心好朋友 → `Lv.5 (9,000)` Avia 的心頭肉 → `Lv.6 (18,000)` 傳說級鼠兔守護者。
- **計分**：每日首餵 `+20`、每次餵食 `+8`、命中今日最愛食物 `+4`、有留言 `+2`、連續餵食第 2–6 天 `+3`／第 7 天起 `+8`、摸摸每次 `+1`（每日上限 `+10`）；每日總上限 `60 點`。
- **封禁與三振永久封禁**：
  - 第 1–2 次封禁：暫停互動 `1–3` 天、扣除 `100` 點好感度（允許負數，並正確維持 `Lv.1` / `0%` 進度）、畫面與 API 直接顯示**封禁理由**並暫時移出公開排行榜。
  - 第 3 次封禁：**永久封禁**、強制清除所有 session 並禁止登入，登入頁顯示「因為你多次違反規定，所以我們決定封禁你」。
  - 管理員可於封禁名單將帳號移出（暫時封禁解除後保留違規次數；永久封禁解除後歸零以利重新登入，已扣點數不自動補回）。

### SQLite 資料表（預設 `data/avia.db`，WAL 模式）

`users`（含 `is_admin`、`banned_until`、`ban_reason`、`banned_by`、`banned_at`、`ban_count`、`is_permanently_banned`）、`user_sessions`、`login_attempts`、`feed_usage`、`pet_usage`、`feed_events`、`pet_events`、`meal_confirmations`（含 `note`）、`user_affection`、`push_subscriptions`（含 `role` `'admin'|'viewer'`）、`admin_broadcasts`、`owner_preferences`（含 `notify_on_feed`）、`meal_reminder_logs`。

---

## 🔌 API 一覽

| Method & Path | 權限 | 說明 |
|---|---|---|
| `GET /api/health` | 公開 | 健康檢查 |
| `GET /api/auth/me` | 公開 | 查詢目前登入狀態 |
| `POST /api/auth/register` | 公開（IP 3/hr） | 註冊並綁定暱稱，自動登入 |
| `POST /api/auth/login` | 公開（防爆破） | 帳號登入（永久封禁回傳 `403 ACCOUNT_PERMANENTLY_BANNED`） |
| `POST /api/auth/logout` | 公開 | 登出 |
| `GET /api/quota` | 公開 | 查詢餐次、今日最愛食物、配額、好感度與封禁狀態 |
| `GET /api/feeds?limit=20` | 公開 | 取得最新餵食紀錄 |
| `GET /api/affection/leaderboard?limit=5` | 公開 | 取得好感度排行榜（排除負分） |
| `POST /api/feeds` | 需登入 | 送出餵食（留言上限 20 字，封禁回傳 `403 USER_BANNED`） |
| `POST /api/pets` | 需登入 | 送出摸摸（封禁回傳 `403 USER_BANNED`） |
| `GET /api/confirmations/today` | 公開 | 取得今日用餐確認、最新回覆與最新廣播 |
| `GET /api/push/vapid-public-key` | 公開 | 取得 Web Push VAPID 公鑰 |
| `POST /api/push/{subscribe,unsubscribe}` | 公開 | 管理觀眾背景 Web Push 訂閱 |
| `GET /api/admin/me` | 公開 | 查詢管理員登入狀態 |
| `POST /api/admin/{login,logout}` | 公開／需管理員 | 管理員登入與登出 |
| `POST /api/admin/confirmations` | 需管理員 | 回覆吃飯狀態並推播通知 |
| `POST /api/admin/confirmations/reset` | 需管理員 | 重設今日用餐確認狀態 |
| `POST /api/admin/broadcast` | 需管理員 | 發送獨立廣播（不影響用餐狀態） |
| `GET /api/admin/affection` | 需管理員 | 取得 Top 10 排行榜、所有帳號好感度與封禁名單 |
| `GET /api/admin/feeds` | 需管理員 | 分頁搜尋歷史餵食與留言（支援 `q`、`onlyWithMessage`） |
| `GET /api/admin/bans` | 需管理員 | 取得目前暫時／永久封禁名單 |
| `POST /api/admin/users/{ban,unban}` | 需管理員 | 封禁（1–3 天或第 3 次永久封禁、扣 100 點）與移出名單 |
| `GET / POST /api/admin/reminder-settings` | 需管理員 | 讀取／更新勿擾模式、餵食推播開關與提醒間隔 |
| `POST /api/admin/push/{subscribe,unsubscribe,test}` | 需管理員 | 管理員 Web Push 訂閱與測試推播 |
| `GET /api/events/stream?channel=public\|obs\|desktop` | 公開 | SSE 即時事件串流 |
| `POST /api/integrations/{feed,pet,confirmations}` | `X-API-Key` | （選用）外部系統串接端點 |
| `POST /api/preview/anytime` | 預覽模式限定 | 切換非用餐時段無限餵食測試開關 |

### 選用：對接外部服務（預設皆關閉）

本倉庫**不包含任何真實 API Key 或金鑰**；需要接回外部服務時填入對應設定即可啟用：
- **Firebase RTDB 鏡像**：`.env` 填入 `FIREBASE_DATABASE_URL`、`FIREBASE_AUTH_TOKEN`
- **Google Analytics**：`public/js/config/runtime.config.js` 填入 `GA_MEASUREMENT_ID`
- **前後端分離**：`runtime.config.js` 填入 `API_BASE_URL` ＋ `.env` 填入 `CORS_ORIGIN`
- **外部 Bot Webhook**：`.env` 填入 `INTEGRATION_API_KEY`、`WEBHOOK_URL`、`WEBHOOK_SECRET`
