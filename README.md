# Avia Feeding Center

Avia VTuber 互動餵食網站 & OBS 透明鼠兔桌寵。

本專案保留原版粉嫩介面、三餐互動規則與 OBS 桌寵動畫，重構為模組化的 **Node.js + 內建 SQLite + SSE 即時推播** 架構（零外部 npm 依賴），並加入**會員註冊（暱稱綁定帳號）**與**資料庫層級的點擊次數／冷卻管控**。

---

## 核心功能

- **會員註冊與暱稱綁定**：獨立 `/auth/` 註冊與登入頁面，註冊時必填顯示暱稱並與帳號強制綁定；送出餵食時由後端直接帶入 Session 帳號的綁定暱稱，防止竄改或偽造。
- **三餐互動餵食**：支援 `日常飼料`、`胡蘿蔔`、`小點心` 與選填留言；依台灣時間（`Asia/Taipei`）開放早餐 `08:00–10:00`、午餐 `12:00–13:00`、晚餐 `17:00–19:00`，即時顯示剩餘次數與冷卻倒數。
- **直接撫摸 Avia**：首頁中央放大互動舞台，支援滑鼠／手指在鼠兔身上**來回撫摸**（冒出愛心粒子與撫摸進度條），集滿進度即觸發開心彈跳並同步實況 OBS；由後端管控每日次數與冷卻。
- **OBS 透明桌寵**：5 狀態幀動畫（`idle` / `walk` / `sleep` / `eat` / `happy`）、餵食提示音、餵食動畫佇列與三餐未確認提醒橫幅。
- **跨平台桌面桌寵（`desktop/`，Windows / Linux）**：支援**觀眾端**與 **Avia 主播端**雙模式；透明置頂可拖曳、滑鼠來回撫摸冒愛心、系統匣常駐，主播端可收聚合吃飯提醒並一鍵回報，觀眾端即時同步看到「我去吃飯囉！」回饋氣泡。
- **手機端 PWA 回報與 Web Push（`/avia/`）**：零外部套件實作 VAPID + RFC 8291（`aes128gcm`）推播，含聚合節流、勿擾模式（DND）、回報頻率設定與快速語句按鈕；確認後即時回饋給首頁、OBS 與桌寵。
- **管理員控制台**：內建於首頁右上角，帳號密碼雜湊存於 SQLite；登入後可一鍵確認今日早／午／晚餐並透過 SSE 即時停止 OBS 提醒。
- **好感度羈絆系統**：個人等級只增不減（Lv.1 剛註冊 → Lv.2 約 3 天 → Lv.3 約 1 週 → Lv.4 約 1 個月 → Lv.5 半年 → Lv.6 一年），含「今日最愛食物」輪換加分、連續餵食加成、餵食紀錄稱號徽章、Top 5 排行榜，以及升級時 OBS 額外彈跳慶祝動畫。
- **即時代理與安全性**：`HttpOnly; SameSite=Lax` Session Cookie、`crypto.scrypt` 加鹽密碼雜湊、Token SHA-256 雜湊儲存、SQLite 原子交易限流、同源 `Origin` 檢查與 IP 防分身機制。

---

## 環境需求

- **Node.js ≥ 22.5**（使用內建 `node:sqlite`；建議 Node 24 LTS）
- 無需執行 `npm install`（零外部相依套件）

---

## 快速開始

### 1. 啟動伺服器

```bash
npm start
```

預設監聽 `http://localhost:5000`。若要修改埠號、資料庫路徑或啟用反向代理真實 IP（例如 Nginx / Cloudflare），可參考 `.env.example` 建立 `.env`：

```bash
cp .env.example .env
```

### 2. 建立管理員帳號

```bash
npm run create-admin -- admin@example.com your-password
```

也可在 `.env` 設定 `ADMIN_EMAIL` 與 `ADMIN_PASSWORD`，伺服器啟動時若該帳號不存在會自動建立。

### 3. 執行自動化測試

```bash
npm test
```

### 4. 預覽模式（選用）

若要在非三餐時段臨時測試餵食流程，可使用預覽模式啟動：

```bash
npm run start:preview
```

> 正式環境請使用 `npm start`。預覽模式開關僅在 `PREVIEW_MODE=true` 時顯示。

---

## 頁面入口

| 用途 | 路徑 |
|---|---|
| 觀眾互動首頁 + 管理員控制台 | `http://localhost:5000/` |
| 註冊頁面（暱稱綁定帳號） | `http://localhost:5000/auth/?mode=register` |
| 登入頁面 | `http://localhost:5000/auth/?mode=login` |
| OBS 透明鼠兔桌寵 | `http://localhost:5000/obs/` |
| 首頁嵌入預覽模式（無音效、無提醒） | `http://localhost:5000/obs/?embed=home` |
| Avia 手機端 PWA 回報與推播頁 | `http://localhost:5000/avia/` |

### 跨平台桌寵（Windows / Linux，選用）

主網站伺服器維持零外部依賴；桌寵 App 獨立位於 [`desktop/`](desktop/README.md)：

```bash
cd desktop
npm install
npm start
```

詳情與打包指令（`build:win` / `build:linux`）請參閱 `desktop/README.md`。

### OBS Browser Source 設定建議

- **URL**：`http://localhost:5000/obs/`（部署後替換為正式網域，**請勿**加上 `?embed=home`）
- **寬度 / 高度**：建議與實況畫布比例一致（例如 `1920 × 1080`）
- **音訊**：勾選「透過 OBS 控制音訊」即可調整餵食提示音音量
- **本地測試快捷鍵**：點擊鼠兔觸發 `happy`；按 `F` 測試餵食與音效、`H` 測試開心動畫、`N` 單獨測試音效

---

## 帳號與點擊次數規則

未登入仍可瀏覽首頁、預覽桌寵與查看最近餵食紀錄；**餵食與摸摸須先登入帳號**（未登入呼叫 `POST /api/feeds` 或 `POST /api/pets` 會回傳 `401 AUTH_REQUIRED`）。

| 項目 | 每帳號限制 | 同 IP 防分身上限 | 冷卻時間 |
|---|---|---|---|
| **餵食**（早/午/晚餐時段） | 每餐 **3 次** | 每餐 **6 次** | **3 分鐘**（依帳號獨立倒數） |
| **摸摸**（全天候開放） | 每天 **20 次** | 每天 **40 次** | **10 秒**（依帳號獨立倒數） |
| **註冊** | 帳號 3–20 碼英數底線、暱稱必填 1–20 字、密碼 6–72 字 | 每小時最多 **3 個**帳號 | — |
| **登入保護** | — | 同 IP + 帳號 10 分鐘內最多失敗 **10 次** | 超過暫鎖 10 分鐘 |

---

## 目錄結構

```text
.
├── .env.example              # 環境變數範例
├── .gitignore
├── package.json              # start / start:preview / tunnel / create-admin / test
├── scripts/
│   └── create-admin.mjs      # 建立或更新管理員帳號 CLI
├── server/
│   ├── index.js              # 啟動入口與優雅關閉
│   ├── app.js                # 組裝資料庫、SSE、路由與 HTTP server
│   ├── config/               # 環境、應用程式與業務規則常數
│   ├── db/                   # SQLite 連線與 Schema
│   ├── security/             # 密碼雜湊、Cookie、Session 驗證
│   ├── repositories/         # 資料庫原子交易與查詢層
│   ├── realtime/             # SSE 廣播與心跳
│   ├── push/                 # 零依賴 VAPID 與 RFC 8291 Web Push 加密
│   ├── services/             # 聚合吃飯提醒排程服務
│   ├── http/                 # JSON 解析、IP 取得、靜態檔與路由分派
│   ├── routes/               # REST API 與 SSE 端點
│   └── utils/                # 台北時區計算
├── public/
│   ├── index.html            # 觀眾互動首頁 + 管理員控制台 + 回饋橫幅
│   ├── manifest.webmanifest  # PWA 設定檔
│   ├── sw.js                 # Web Push Service Worker
│   ├── auth/                 # 獨立註冊／登入頁面
│   ├── avia/                 # 手機端 PWA 回報與推播設定頁
│   ├── css/                  # 設計變數、版面、元件、登入與管理員樣式
│   ├── js/                   # 前端設定、API/SSE 核心、服務層與功能模組
│   └── obs/                  # 唯一一份 OBS 桌寵頁面、樣式、動畫引擎與素材
├── desktop/                  # 跨平台 Electron 桌面桌寵（Windows / Linux）
└── tests/
    └── smoke.test.mjs        # 靜態資源、權限、限流、SSE、推播與狀態機整合測試
```

---

## SQLite 資料表

預設存放於 `data/avia.db`（WAL 模式，啟動時自動建立，已加入 `.gitignore`）：

| 資料表 | 說明 |
|---|---|
| `users` | 註冊帳號、綁定暱稱、`scrypt` 密碼雜湊、註冊 IP 雜湊 |
| `user_sessions` | 觀眾 Session（僅存 Token 的 SHA-256 雜湊與到期時間） |
| `login_attempts` | 登入失敗紀錄（防暴力破解） |
| `feed_usage` | 依 `user` / `ip`、日期與餐次追蹤餵食次數與冷卻 |
| `pet_usage` | 依 `user` / `ip`、日期追蹤摸摸次數與冷卻 |
| `feed_events` | 餵食紀錄主表（公開 API 不暴露 `user_id` / `ip_hash`） |
| `pet_events` | 摸摸紀錄 |
| `meal_confirmations` | 實況主每日用餐確認狀態與回報小語 |
| `owner_preferences` | 主播端勿擾模式（DND）與聚合提醒間隔 |
| `push_subscriptions` | 手機 PWA Web Push 訂閱資訊 |
| `meal_reminder_logs` | 每餐提醒節流紀錄 |
| `user_affection` | 個人好感度總分、等級、連續餵食天數與當日上限紀錄 |
| `admins` / `admin_sessions` | 管理員帳號與 Session |

---

## 好感度系統規則

設定集中於 `server/config/affection.config.js`，與餵食／摸摸在同一筆 SQLite 原子交易內更新，**總分只增不減**：

- **等級門檻**：`Lv.1 (0)` 🌱 初來乍到 → `Lv.2 (150)` 🐾 眼熟小夥伴 → `Lv.3 (350)` 🥕 專屬餵食官 → `Lv.4 (1,500)` 🍓 貼心好朋友 → `Lv.5 (9,000)` 💗 Avia 的心頭肉 → `Lv.6 (18,000)` 👑 傳說級鼠兔守護者。
- **計分規則**：每日首餵保底 `+20`、每次餵食 `+8`、命中當日輪換最愛食物 `+4`、有寫留言 `+2`、連續餵食第 2–6 天首餵 `+3`／第 7 天起 `+8`、摸摸每次 `+1`（每日摸摸上限 `+10`）。
- **每日總上限**：`60 點 / 天`（達上限後仍可正常餵食與摸摸觸發動畫）。
- **升級連動**：升級時會透過 SSE `level_up`（及首頁 `AVIA_CELEBRATE`）讓 OBS 桌寵額外彈跳慶祝一次。

---

## API 一覽

| Method & Path | 權限 | 說明 |
|---|---|---|
| `GET /api/health` | 公開 | 健康檢查 |
| `GET /api/auth/me` | 公開 | 查詢目前觀眾登入狀態 |
| `POST /api/auth/register` | 公開（IP 3/hr） | 註冊帳號並綁定暱稱，自動登入 |
| `POST /api/auth/login` | 公開（防爆破） | 觀眾登入 |
| `POST /api/auth/logout` | 公開 | 觀眾登出 |
| `GET /api/quota` | 公開 | 查詢登入狀態、餐次資訊與餵食／摸摸配額 |
| `GET /api/feeds?limit=20` | 公開 | 取得最新餵食紀錄 |
| `GET /api/affection/leaderboard?limit=5` | 公開 | 取得好感度排行榜 Top 5 |
| `POST /api/feeds` | 需登入 | 送出餵食（原子交易驗證時段、配額與冷卻） |
| `POST /api/pets` | 需登入 | 送出摸摸（原子交易驗證每日次數與冷卻） |
| `GET /api/confirmations/today` | 公開 | 取得今日用餐確認狀態 |
| `GET /api/admin/me` | 公開 | 查詢管理員登入狀態 |
| `POST /api/admin/login` | 公開 | 管理員登入 |
| `POST /api/admin/logout` | 公開 | 管理員登出 |
| `POST /api/admin/confirmations` | 需管理員 | 確認某餐次已用餐並即時通知 OBS |
| `GET /api/events/stream?channel=public\|obs\|desktop` | 公開 | SSE 即時事件串流 |
| `GET /api/push/vapid-public-key` | 公開 | 取得伺服器 VAPID 公鑰（供手機 PWA 訂閱推播） |
| `GET / POST /api/admin/reminder-settings` | 需管理員 | 讀取／更新勿擾模式（DND）與提醒間隔 |
| `POST /api/admin/push/subscribe` | 需管理員 | 新增或更新手機 Web Push 訂閱 |
| `POST /api/admin/push/unsubscribe` | 需管理員 | 移除手機 Web Push 訂閱 |
| `POST /api/admin/push/test` | 需管理員 | 發送測試通知至桌面桌寵與已訂閱手機 |
| `POST /api/integrations/feed` | `X-API-Key` | （選用）外部系統觸發餵食與 OBS 動畫 |
| `POST /api/integrations/pet` | `X-API-Key` | （選用）外部系統觸發摸摸與 OBS 動畫 |
| `POST /api/integrations/confirmations` | `X-API-Key` | （選用）外部系統確認某餐次已用餐 |

---

## 選用：對接原有外部服務（預設皆關閉）

所有對外接口皆採用**零外部套件**、**預設留空不啟用**的設計，本倉庫**不包含任何真實 API Key 或金鑰**。若要接回原本使用的服務或外部 Bot，只需依下方對應位置填入設定即可：

| 原程式項目 | 設定位置 | 對應模組 |
|---|---|---|
| Firebase Realtime Database (`feedEvents` / `petEvents` / `mealConfirmations`) | `.env`：`FIREBASE_DATABASE_URL`、`FIREBASE_AUTH_TOKEN` | `server/integrations/firebase-rtdb.adapter.js` |
| Google Analytics (`measurementId`) | `public/js/config/runtime.config.js`：`GA_MEASUREMENT_ID` | `public/js/core/analytics.js` |
| 前後端分離部署（例：前端放 Firebase Hosting） | `public/js/config/runtime.config.js`：`API_BASE_URL` ＋ `.env`：`CORS_ORIGIN` | `public/js/core/api-client.js`、`sse-client.js`、`server/http/router.js` |
| 外部 Bot / API 雙向串接 | `.env`：`INTEGRATION_API_KEY`、`WEBHOOK_URL`、`WEBHOOK_SECRET` | `server/routes/integration.routes.js`、`server/integrations/webhook.adapter.js` |
| OBS 網頁端控制接口 | 不需額外設定 | `public/obs/js/pet-controls.js` |

### 1. 接回原本的 Firebase Realtime Database（事件鏡像同步）

在 `.env` 填入原本的資料庫網址與（若規則需要驗證的）Auth Token：

```env
FIREBASE_DATABASE_URL=https://<your-project>-default-rtdb.asia-southeast1.firebasedatabase.app
FIREBASE_AUTH_TOKEN=
```

啟用後，後端會透過標準 RTDB REST API 非同步鏡像以下節點（失敗僅記警告，不中斷主網站）：
- `POST /feedEvents/server.json`（保留原欄位：`uid: "server"`, `food`, `nickname`, `message`, `meal`, `mealLabel`, `createdAt`）
- `PUT /petEvents/server.json`（寫入數值時間戳）
- `PUT /mealConfirmations/{YYYY-MM-DD}/{mealId}.json`（`{ confirmed: true, confirmedAt }`）

### 2. 接回 Google Analytics（原 `measurementId`）

編輯 `public/js/config/runtime.config.js`：

```js
export const RUNTIME_CONFIG = {
  API_BASE_URL: '',
  GA_MEASUREMENT_ID: 'G-XXXXXXXXXX', // 填入原本的 measurementId
};
```

留空時不會載入任何外部追蹤腳本；填入後首頁會自動載入 `gtag.js`。

### 3. 前後端分離部署（例如前端繼續放 Firebase Hosting）

若想把 `public/` 託管在另一個靜態網域、API 連回這台 Node.js 伺服器，請同時設定兩邊：

- **前端** `public/js/config/runtime.config.js`：
  ```js
  export const RUNTIME_CONFIG = {
    API_BASE_URL: 'https://api.your-domain.com', // 結尾不加斜線
    GA_MEASUREMENT_ID: '',
  };
  ```
- **後端** `.env`：
  ```env
  CORS_ORIGIN=https://your-project.web.app
  TRUST_PROXY=true
  ```

設定完成後，後端會自動處理 `OPTIONS` preflight 與 CORS 標頭，前端 API 與 SSE 也會自動啟用跨來源 Cookie（`withCredentials`）。

### 4. 外部 Bot / 系統雙向串接（入站 `X-API-Key` ＋ 出站 Webhook）

#### 入站觸發（外部 → 本網站與 OBS）

在 `.env` 設定 `INTEGRATION_API_KEY` 後，`/api/integrations/*` 才會啟用（未設定時一律回 `404`；金鑰不符回 `401`）：

```env
INTEGRATION_API_KEY=<請換成足夠長的隨機字串>
```

呼叫範例：

```bash
# 觸發餵食（寫入 SSE 推播至首頁與 OBS）
curl -X POST https://your-domain.com/api/integrations/feed \
  -H "Content-Type: application/json" \
  -H "X-API-Key: <你的 INTEGRATION_API_KEY>" \
  -d '{"food":"胡蘿蔔","nickname":"Bot","message":"外部投餵！"}'

# 觸發摸摸
curl -X POST https://your-domain.com/api/integrations/pet \
  -H "X-API-Key: <你的 INTEGRATION_API_KEY>"

# 確認今日某餐次已用餐（停止 OBS 提醒）
curl -X POST https://your-domain.com/api/integrations/confirmations \
  -H "Content-Type: application/json" \
  -H "X-API-Key: <你的 INTEGRATION_API_KEY>" \
  -d '{"mealId":"dinner"}'
```

#### 出站通知（本網站 → 外部 Webhook）

在 `.env` 填入 `WEBHOOK_URL`（與選用的 HMAC-SHA256 簽章密鑰 `WEBHOOK_SECRET`）：

```env
WEBHOOK_URL=https://your-webhook.example.com/events
WEBHOOK_SECRET=<選填：用於產生 X-Avia-Signature>
```

每次發生 `feed`、`pet` 或 `meal_confirmed` 事件時，後端會 `POST` 以下 JSON 格式（若設定了 `WEBHOOK_SECRET`，請求標頭會附上 `X-Avia-Signature: sha256=<hmac>` 供對方驗章）：

```json
{
  "event": "feed",
  "timestamp": 1798800000000,
  "data": { "food": "胡蘿蔔", "nickname": "小飼養員", "message": "好好吃飯！" }
}
```

### 5. OBS 網頁端既有控制接口

`public/obs/js/pet-controls.js` 完整保留原本的網頁控制方式：
- 全域函式：`window.AVIA_FEED()`、`window.AVIA_HAPPY()`
- 同源訊息：`postMessage({ type: 'AVIA_FEED' }, location.origin)`、`postMessage({ type: 'AVIA_HAPPY' }, location.origin)`
- 實況本機測試鍵盤：`F`（餵食 + 音效）、`H`（開心動畫）、`N`（僅測試音效）、點擊鼠兔（開心動畫）
