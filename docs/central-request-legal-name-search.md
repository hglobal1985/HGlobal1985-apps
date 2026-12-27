# 給中央會員系統 AI 的指令：查人 API 增加「用本名找會員」

> 用法：杜杜龍把下面「===」之間的整段，貼給負責中央會員系統（`hglobal1985/id`）的 AI。
> 由行動大學 AI 於 2026-12-05 依杜杜龍同意撰寫。中央做完並更新串接指令後，回行動大學說「照串接指令做」即可接上。

===

請在中央會員系統（`hglobal1985/id`）新增一個平台功能：**「指派職務」的查人 API 可以用「本名」找會員**。杜杜龍已同意這項修改；請照 `AGENTS.md` 的工作流程與平台規範做（分支 → PR → CI → 合併 → 部署，常設授權範圍內）。

## 為什麼需要

App 的超級管理員要把「課程的分享者姓名」綁定到一位會員（分享者名字幾乎都是本名，例如「馬文修」）。現在 `GET /v1/eligibility/staff?q=` 只比對**顯示名稱**，所以還沒用過這款 App、而且暱稱跟本名不同的會員，用本名完全找不到。

## 規格

1. `GET /v1/eligibility/staff` 增加選填的查詢參數 `by`：
   - 省略或 `by=display_name`：**完全維持現在的行為**（不可改變）。
   - `by=legal_name`：用 `q` 比對會員的本名（profile 欄位 `legal_name`；請先確認它實際存在哪張表，例如 `profile_field_values` 的 `field_key = 'legal_name'`）。
   - `by` 是其他值：回 422 `invalid_field`（`field_key: "by"`）。
2. 本名的比對規則（隱私考量，**只做完全相同，不做部分比對**，避免打一個字就列出一堆人的本名）：
   - `q` 先 NFKC 正規化、去掉所有空白；長度 2～30 字（不符合回 422，與現在相同）。
   - 會員的本名也去掉所有空白後比較，**完全相同**才算符合；英文不分大小寫。
   - 只找 `status = 'active'` 的會員，最多 20 筆。
3. 權限：
   - 與現在相同：呼叫者本人的 App 會員 Token、需要 `amway.read`、需要 `staff.manage`（目前只有超級管理員）；不可用服務 Token。
   - 另外：杜杜龍要在後台「平台設定」替這款 App 勾選 `legal_name`（`member_data_fields`），沒勾回 403 `field_not_allowed`（`details.fields: ["legal_name"]`）。`display_name` 的要求照舊。
4. 回傳格式**與現在完全相同**：`{ assignable_roles, members: [{ member_id, display_name, roles }] }`（現在有回的其他欄位照舊）。**不要在這個回應裡放本名的值**；App 需要顯示本名時，已經可以用 `members/lookup`（fields `legal_name`，use `display`）讀。
5. 稽核：照現在的 `app_staff.list`，`detail.mode` 記成 `"legal_name"`；**不記搜尋字、不記姓名與本名**。

## 平台規範（同一個 PR 內完成）

- 寫進串接指令包 `src/apps/handoff.ts` 的三、17「查人」那一段，並在「六、已串接 App 的更新檢查清單」加一項（例如：「查人可帶 `by=legal_name` 用本名完全相同找會員；要勾 `legal_name`；回應不含本名值；不保存搜尋字」）。
- 升 `HANDOFF_VERSION`／`HANDOFF_UPDATED`，更新測試裡的摘要。
- 同步 `docs/integration-guide.md`。
- 寫法與 App 無關（不要指名哪個 App）。
- 改了路由要跑 `npm run openapi` 並提交 `openapi/hglobal-id.v1.json`。
- 加測試：省略 `by` 行為不變；`by=legal_name` 完全相同才找得到（含去空白）、部分相同找不到；沒勾 `legal_name` 回 403；非超級管理員回 403；`by` 不合法回 422；回應不含本名；稽核不含搜尋字。

## 完成後

- 回報時分開標示：規劃、已寫程式、已測試、已部署。
- 把進度寫回交接 Issue。
- 告訴杜杜龍新的串接指令版本號，並提醒他到後台「平台設定」替行動大學勾選 `legal_name`（如果還沒勾）。

===

## 行動大學這邊之後要做的事（中央完成後）

- 讀最新串接指令（https://id.hglobal1985.com/handoff/learn），只補差異。
- `apps/launch/src/central-staff.ts` 的 `staffSearch` 增加 `by` 參數；`GET /admin/recipe-authors`（綁定會員與更換食譜上傳者共用）在本站名單找不到時，先用 `by=legal_name` 查，再用暱稱查；結果照 `rankMemberHits` 排序（本名優先）。
- `GET /admin/sharers/suggestions` 的自動比對，也可以先用本名向中央查。
- 改 `central.ts` 的 `INTEGRATED_VERSION`，規則寫進 `docs/old-rules/member-central.md`。
