# 給中央會員系統 AI 的指令：會員資料協助窗口（第一階段，杜杜龍 2026-12-08 決定）

請先抓最新 main，照 AGENTS.md 的平台規範做（同一個 PR 寫進串接指令包並升 HANDOFF_VERSION／HANDOFF_UPDATED、加檢查清單、更新 docs/integration-guide.md、測試摘要、新資料表加進 test/tables.json、migration 編號連續）。用 App 無關的寫法。

## 一、目的
讓「協助窗口」代替會員查看、修改基本資料。窗口有兩種來源：
1. **中心的審核員**（現在已有「中心已審核的審核員」）：自動成為自己中心會員的窗口。
2. **超級管理員手動指定**：依「群組」指定，或直接指定個別會員。群組有四種：
   - 中心（education_center）
   - 上手鑽石（upline_diamond）
   - 上手白金（upline_platinum）
   - 會後會小組白金領導人（after_meeting_group）

超級管理員與總部秘書照舊可以改全部會員。**只有超級管理員可以指定、移除窗口**（秘書不行）。

## 二、規則
1. **可代改的欄位**：獎銜 rank、系統 education_system、中心 education_center、上手白金、上手鑽石、會後會小組白金領導人、加入日期 join_date、職稱 job_title。
   - **不可代改**：本名、會員編號、聯絡資料、Amway 開關、刪除帳號。
2. **窗口代改的欄位一律直接通過，不用再審核**（含獎銜、中心）。中心仍須在「地區教育中心」詞庫內。
3. **群組比對**：用文字比對，前後空白、大小寫、全形／半形視為相同；另有「合併別名」，見下面第三節第 2 點。
4. 窗口不能用這個功能改自己的資料。
5. 會員被代改時：
   - 通知會員本人，例如「你的獎銜已由○○協助修改」。
   - 送 member.profile_changed 事件。
   - 每次都留稽核紀錄：誰、哪個 App、哪位會員、哪些欄位。不存姓名、信箱與欄位值。
6. 窗口可以查看自己負責會員的基本資料：顯示名稱、本名、頭像、中心、獎銜、系統、上手白金、上手鑽石、會後會小組白金領導人、加入日期、職稱。看不到信箱、電話。請一併評估隱私同意文字是否要補一句「你的資料可能由所屬中心或群組的協助窗口查看與協助修改」，並告訴杜杜龍。
7. 一律用呼叫者本人在 App 的會員 Token（不用服務 Token）；權限全由中央判斷，App 只依 403 顯示「沒有權限」。

## 三、API（名稱可依中央慣例調整，寫進串接指令）
1. **群組清單**（超級管理員）
   - `GET /v1/eligibility/assist/groups?type=center|upline_diamond|upline_platinum|after_meeting_group&q=&cursor=`
   - 列出會員實際填過的值（合併別名後），每組回：名稱、別名、會員人數、目前的窗口（member_id＋顯示名稱）。
   - 依人數由多到少排序，可分頁。
2. **合併別名**（超級管理員）
   - `PUT …/assist/groups/alias`，body `{type, from:[…], to}`：把多種寫法合併成同一組。
   - 另提供取消合併的方式。
3. **指定窗口**（超級管理員）
   - `GET …/assist/helpers`：列出所有窗口與負責範圍。
   - `PUT …/assist/helpers/{member_id}`，body `{scopes:[{type, value}]}`，是「事後完整清單」，空陣列＝移除。
   - type 可為 center、upline_diamond、upline_platinum、after_meeting_group、member（value＝會員 ID）。
4. **我的窗口身分**（任何會員）
   - `GET …/assist/me` 回 `{is_helper, scopes}`。
   - 中心審核員自動帶自己中心。
5. **我負責的會員**（窗口）
   - `GET …/assist/members?scope=&q=&cursor=&order=newest|oldest`
   - 回會員清單：member_id、顯示名稱、本名、頭像、中心、獎銜、加入中央的時間。
   - 可分頁、可依加入時間排序。
6. **讀取與代改**
   - 讀取：`GET /v1/eligibility/members/{member_id}/profile`，回上面第二節第 6 點的欄位。
   - 代改：擴充現有 `PUT /v1/eligibility/members/{member_id}/profile`，接受第二節第 1 點的欄位與窗口權限。
   - 錯誤格式照現行（403／404／422，有任一欄不合格就整筆不存）。

## 四、行動大學做完後的畫面（第二階段，行動大學 AI 負責）
- **設定 ›「協助窗口管理」**（只有超級管理員看得到）：群組清單、合併寫法、指定窗口。
- **「我負責的會員」頁**：窗口才看得到，有清單、會員資料、協助修改。

---

# 另一項：會員職務指派「搜尋姓名」預設列出最新加入的會員
`GET /v1/eligibility/staff` 目前不帶 q 只回「有職務的人」，也沒有加入時間。請新增：
1. `scope=all`：不帶 q 時回全部啟用會員，依加入中央的時間由新到舊；分頁用 `limit`（預設 20、最多 50）與 `cursor`／`next_cursor`。
2. `order=newest|oldest`（預設 newest），帶 q 搜尋時也適用，搜尋結果也要能分頁。
3. 每位會員多回 `joined_at`（ISO 8601，+08:00）與 `education_center`；不給信箱、電話。
4. 權限與稽核維持現行規則；寫進串接指令（三、17）與檢查清單。
