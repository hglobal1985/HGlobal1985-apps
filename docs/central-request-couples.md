# 給中央會員系統 AI 的指令：夫妻管理（上手白金／上手鑽石自動顯示夫妻二人）

> 杜杜龍 2026-12-11 決定：夫妻資料存在中央，行動大學做「夫妻管理」管理頁；夫妻成員可以是還沒註冊的人（只有名字）。以下整段可直接貼給中央 AI。

---

【新增需求：夫妻管理＋上手欄位自動顯示夫妻二人（杜杜龍 2026-12-11）】

請新增「夫妻名單」功能，給新的串接指令版本號，在「六、已串接 App 的更新檢查清單」加一項，並通知已串接的 App（行動大學 app_id = learn 會做管理頁）。

一、夫妻名單（全平台共用一份，存在中央）
1. 每一對夫妻一筆，欄位：
   - couple_id
   - a、b：兩個人，各自是 { name（名字，必填）, member_id（已註冊會員才有，否則 null） }。還沒註冊的人可以只有名字。
   - first："a" 或 "b"，哪一位的名字排前面。
   - short_name：自訂顯示簡稱（選填，最長 50 字），例如「阿明&小美」。
   - display：實際顯示的文字＝有 short_name 用 short_name，否則「排前面的名字&排後面的名字」（中間用半形 & 相連，不加空格）。
   - source："member_number"（因為兩個會員填了相同會員編號而綁定的）或 "manual"（管理頁手動建立的）。
2. 現有的「偵測到兩個相同會員編號 → 詢問是否綁定夫妻」照舊；綁定成功時自動在夫妻名單建立一筆（source = member_number）；之前已經綁定的夫妻，請一次補建進名單。
3. 一個人（同一個 member_id，或同一個名字）同時只能在一對夫妻裡；重複時回 409 already_in_couple。

二、上手欄位的儲存規則（中央在所有寫入路徑都要套用：會員自己改 PUT /v1/me/amway/fields/...、窗口代改 PUT members/{id}/profile、中央網站自己的編輯畫面）
1. 上手白金 upline_platinum、上手鑽石 upline_diamond：**強制**。輸入的值只要等於某對夫妻任一人的名字、或該對的 display、或舊的 display，就一律改存成該對的 display（例如輸入「王小明」→ 存「王小明&李小美」）。
2. 會後會小組白金領導人 after_meeting_group：**不強制**。輸入單人名字就存單人；輸入（或選了）夫妻的 display 就存 display。
3. 名字比對忽略前後空白與全形半形差異。
4. 關聯詞建議（vocab/suggestions，pool = upline_platinum／upline_diamond）：
   - 打的字符合夫妻其中一人時，建議清單顯示夫妻的 display（上手白金、上手鑽石欄位只顯示 display，不顯示單人）。
   - 會後會小組（field-definitions 的 suggest 目前是 upline_platinum）要同時顯示單人名字和夫妻的 display，讓會員自己選。請在 vocab/suggestions 加參數 couple=force|optional（或中央自訂的方式），並在 field-definitions 標出每個欄位用哪一種（例如 couple_mode: "force" | "optional"），App 照定義呼叫，不寫死。
5. 夫妻的 display 有變動（改順序、改簡稱、改名字）時：所有會員的 upline_platinum、upline_diamond、after_meeting_group 裡存的是「舊 display」的，自動更新成新 display（單人名字不動）。
6. 解除夫妻：已經存好的欄位值不動（保持原文字）；之後新輸入就不再轉換。

三、管理 API（只限超級管理員，用他登入後的使用者 Token；放在 eligibility/assist 底下，和 assist/groups 同一類）
1. 列出：GET /v1/eligibility/assist/couples?q=&limit=（≤100）&cursor=
   - q 比對兩人名字與簡稱；回 { items: [ {couple_id, a, b, first, short_name, display, source, updated_at} ], next_cursor }
2. 新增（綁定）：POST /v1/eligibility/assist/couples
   - body：{ a: {name, member_id?}, b: {name, member_id?}, first?: "a"|"b"（預設 a）, short_name? }
   - 有 member_id 時 name 預設用該會員的顯示名稱。
   - 建立後立刻套用二、5 的規則：把已存的上手白金、上手鑽石裡等於兩人任一名字的值，改成新的 display（會後會不動）。
3. 修改：PATCH /v1/eligibility/assist/couples/{couple_id}
   - body 可帶 first（換先後順序）、short_name（null＝清除，改回「甲&乙」）、a.name、b.name
4. 解除：DELETE /v1/eligibility/assist/couples/{couple_id}
   - source = member_number 的那種，解除＝等同現有的「解除夫妻綁定」（同一套後續處理）。
5. 錯誤格式照舊（錯誤代碼＋中文訊息）；新增、修改、解除都要寫稽核紀錄（誰、何時、改了什麼）。

四、讀取（顯示用）
- members/lookup 照舊回會員存的文字（已經是 display），App 不用另外轉換。
- 請提供服務 Token 可呼叫的 GET /v1/couples/resolve?name=<名字>：回 { display } 或 404，給 App 在自己存的舊資料（例如課程上台者資料）裡把單人名字換成夫妻 display。

五、相容性
- 不要動到 members/lookup、assist/member、resolve-code（夫妻共用編號回兩位）等現有 API 的格式。

完成後請回報：新版本號、實際的網址與欄位名稱（和上面不同就以中央為準）、field-definitions 裡夫妻模式的欄位名稱。
