> **【已作廢】杜杜龍 2026-12-11 更正：非會員上台者資料只存在行動大學，不存中央。補救指令見 `docs/central-request-guest-sharer-cancel.md`。**

# 給中央會員系統 AI 的指令：「非會員上台者」的基本資料改存在中央（app_id = learn）

> 杜杜龍 2026-12-10 指示：「所有欄位都要儲存到中央會員」。行動大學目前把非會員上台者的基本資料暫存在自己的資料表 `sharer_defaults`；中央做好以下功能後，行動大學會改成全部讀寫中央、把本地資料搬過去，搬完刪掉本地那份。以下整段可直接貼給中央 AI。

---

請新增「非會員人物資料」功能，給新的串接指令版本號，在「六、已串接 App 的更新檢查清單」加一項，並通知已串接的 App。

## 1. 背景：這是什麼

行動大學的課程教材有「上台者」（分享人）。很多上台者**還沒註冊中央會員**，但杜杜龍（超級管理員）要替他們填好基本資料，讓課程列表、人物頁、留言板能顯示他們的獎銜、職稱、中心等資訊。

這些人之後如果註冊成會員，杜杜龍會把「非會員上台者」和「會員」手動綁定。綁定時，行動大學會把兩邊資料逐欄並排比對，杜杜龍逐欄選要保留哪一邊。

依中央的資料正本規則，Amway 相關資料（獎銜、上手白金、上手鑽石、會後會、系統、中心…）不應存在各 App，所以請由中央保存。

## 2. 要保存的欄位（和會員基本資料同一套欄位與驗證）

| 欄位 | 說明 | 驗證 |
|---|---|---|
| `display_name` | 上台者名字（App 內顯示用的名字），必填 | 同一個 App 內不可重複（比對時忽略前後空白與全形半形差異） |
| `legal_name` | 真實姓名 | 選填 |
| `job_title` | 職稱，可多個（陣列） | 和會員的 `job_title` 同規則 |
| `rank` | 獎銜 | 必須是 `field-definitions` 的獎銜選項之一 |
| `system` | 系統 | 和會員同規則 |
| `center` | 中心 | 必須在中央的中心清單內（`pool=education_center`），或「無」 |
| `upline_platinum` | 上手白金 | 和會員同規則 |
| `upline_diamond` | 上手鑽石 | 和會員同規則（含「同上」） |
| `after_meeting_group` | 會後會小組 | 和會員同規則（含「無」「不固定」） |
| `join_date` | 加入年份或日期 | 可只填年份（`2015`）或完整日期 |
| `non_amway` | 非 Amway 會員（勾了就不需要 Amway 欄位） | 布林值 |

每個欄位都可以空白：超級管理員代填時不強制必填（杜杜龍 2026-12-10 規定）。

## 3. 需要的 API

**權限**：寫入（新增、修改、刪除、綁定）只限該 App 的**超級管理員**，用他登入後的使用者 Token 呼叫，中央自己檢查身分。讀取（顯示用）可以用**服務 Token**，因為訪客也看得到課程列表上的上台者資訊。

1. **新增**：`POST /v1/apps/{app_id}/guest-profiles`
   - body：上面第 2 節的欄位
   - 回傳：`{ guest_profile_id, ...欄位 }`
2. **讀一筆**：`GET /v1/apps/{app_id}/guest-profiles/{guest_profile_id}`
3. **一次讀多筆（顯示用，服務 Token）**：`POST /v1/apps/{app_id}/guest-profiles/lookup`
   - body：`{ ids?: string[], display_names?: string[] }`，一次最多 200 筆
   - 回傳每筆的欄位，再加上 `rank_label` 與 `rank_badge`（格式和 `members/lookup` 一樣），還有 `merged_into`（已綁定的會員編號；沒有就是 null）
4. **列出與搜尋**：`GET /v1/apps/{app_id}/guest-profiles?q=&cursor=`
   - 搜尋 `display_name` 與 `legal_name`
5. **修改**：`PUT /v1/apps/{app_id}/guest-profiles/{guest_profile_id}`
   - 只改有傳的欄位；改 `display_name` 等於上台者改名
6. **刪除**：`DELETE /v1/apps/{app_id}/guest-profiles/{guest_profile_id}`
   - 真的刪除，不留個資
7. **綁定成會員**：`POST /v1/apps/{app_id}/guest-profiles/{guest_profile_id}/merge`
   - body：`{ member_id, take_from_guest: ["rank", "center", ...] }`。列在 `take_from_guest` 裡的欄位，用非會員的值覆蓋會員的資料；沒列的欄位維持會員原本的值。
   - 中央要在同一個交易裡完成兩件事：更新會員資料，並把這筆非會員資料標成 `merged_into = member_id`。
   - 標記後這筆資料只保留 `display_name` 與 `merged_into`，其餘個資清掉。
   - 回傳：更新後的會員資料
   - 這個動作救不回來，行動大學那邊會要求杜杜龍打字輸入「ok」才送出
8. **一次匯入（搬家用，只用一次）**：`POST /v1/apps/{app_id}/guest-profiles/import`
   - body：`{ items: [ {display_name, ...欄位} ] }`，最多 500 筆
   - 碰到重複的 `display_name`，就更新那一筆，不要新增
   - 回傳每筆的 `guest_profile_id`，以及失敗的筆數和原因

## 4. 其他要求

- **錯誤格式**：和其他 API 一樣，回錯誤代碼與中文訊息。例如獎銜不在清單內，要回 `400 invalid_rank`。
- **修改紀錄**：新增、修改、綁定、刪除，都要記下是誰在什麼時間做的（稽核紀錄）。
- **註冊時的提示（選做，請中央決定）**：有人註冊會員時，如果他的真實姓名和某筆非會員資料的 `legal_name` 相同，可以在 App 的待辦或通知裡提示杜杜龍「可能是同一個人，要不要綁定」。
- **相容性**：不要動到現有的 `members/lookup`、`assist/member` 等 API。

## 5. 完成後請回報

- 新的串接指令版本號
- 實際的網址與欄位名稱（如果和上面不同，以中央為準）
- 服務 Token 能不能呼叫 `lookup`

行動大學收到後會做四件事：

1. 把本地 `sharer_defaults` 的資料用 `import` 匯入中央。
2. 讀寫全部改走中央。
3. 綁定比對改用 `merge`。
4. 刪除本地的那張資料表。
