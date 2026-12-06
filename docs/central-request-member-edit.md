# 給中央會員系統 AI 的需求：開放「修改別人的會員資料」（杜杜龍 2026-12-06）

請在 `hglobal1985/id` 新增下列介面，行動大學的「會員職務指派」頁要用（用呼叫者本人的 Token，權限全由中央判斷）：

`PUT /v1/eligibility/members/{member_id}/profile`

Body（只送要改的欄位）：`rank`（獎銜）、`job_title`（職稱）、`education_system`（教育系統）、`education_center`（中心）。

權限：
- 該中心已審核的審核員：只能改自己中心會員的 `rank`、`job_title`。
- 超級管理員、寰宇秘書：可改所有欄位（含 `education_system`、`education_center`）。
- 其他人一律 403；中心名稱要在中央詞庫內，獎銜要在中央獎銜階梯內，否則 422。
- 回傳修改後的欄位；寫稽核紀錄（不存姓名、信箱）。

另請放寬 `GET /v1/eligibility/staff?q=` 讓 1 個字也能搜尋（見 `central-request-staff-search-1char.md`）。
做完請更新串接指令包版本，行動大學才會接上「獎銜、職稱、教育系統、中心」的修改。
