# 共用元件（packages/kit）

全站的按鈕、面板、清單、讀資料、登入狀態、返回鍵、佈景、聲音都在這裡。畫面只要「拿來用」，不要自己另做一份。
本機看全部元件的樣子：打開 `/dev/kit`（只有本機有）。

```tsx
import { Button, Screen, List, CompactRow } from "@kit/ui";
import { api, useApi, useMore, mutate, refresh, usePoll } from "@kit/data";
import { useSession, useViewer } from "@kit/session";
import { useLayer, useUnsaved, attempt, leavePage } from "@kit/layers";
import { useTheme, useLayout } from "@kit/theme";
import { SkinPart, useSkin } from "@kit/skin";
import { feel } from "@kit/feel";
import { usePrefs, setPrefs, kv, createStore } from "@kit/store";
```

## 一頁長什麼樣子（照抄）

```tsx
export default function CenterPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, fail, loading, reload } = useApi<Center>(`/centers/${id}`);
  return (
    <Screen title={data?.name ?? "中心"} up="/find" onRefresh={reload} right={<TopBarButton icon={shareIcon()} label="分享" onPress={() => shareLink({ title: data!.name, url: `/centers/${id}` })} />}>
      {loading ? <SkeletonRows /> : fail && !data ? <ErrorView fail={fail} onRetry={reload} /> : <Body center={data!} />}
    </Screen>
  );
}
```

## 讀資料、改資料 `@kit/data`

| 寫法 | 做什麼 |
|---|---|
| `useApi<T>(路徑或 null, { fresh, poll, keep })` | 讀。回 `{ data, error, fail, loading, busy, reload }`。路徑不用寫 `/api/v3`。`null`＝先不要抓；`keep`＝換網址時先留著上一份（搜尋、篩選）；`poll`＝每幾秒更新（最少 15） |
| `useMore<T>(路徑)` | 一頁一頁的清單。伺服器回 `{ items, next }`，下一頁會帶 `?after=next`。回 `{ items, more, loadingMore, … }`，直接給 `<List more={more}>` |
| `await api<T>("POST", 路徑, 內容)` | 改。失敗會丟 `RequestError`，`errorText(e)` 是可以直接給會員看的一句中文；程式自己出錯的會說「程式出了一點問題」並記到後台，不會說成升級中 |
| `await mutate(路徑, 舊 => 新, () => api(…))` | 先改畫面再送出；失敗只退回這一次的改動 |
| `refresh("/centers", "/home")` | 這些開頭的資料重抓（正在看的馬上抓，沒在看的下次進來再抓） |
| `put(路徑, 資料)`、`peek(路徑)`、`warm(路徑)` | 直接放進去、看看有沒有、先抓好 |
| `usePoll(fn, on, 毫秒)` | 定時做事；至少 15 秒，沒在看就停。不可以自己寫 `setInterval` |
| `upload(路徑, 檔案, { onProgress, signal })` | 上傳，看得到進度、可以取消 |
| `withQuery("/find", { q, page })` | 組網址參數，空的自動略過 |

- 看過的（課程、系列、中心、清單、課表…）會自己存在手機裡：再打開先畫上次的、背後換新的；沒網路時照樣看得到。哪些可以存寫在 `src/data/shelf-rules.ts`，新的網址要能離線看就加在那裡。
- 講義、圖片這種檔案要自己存：看過一次叫 `keepDoc(檔案編號, 會員編號, 網址, 大小)`；打開時抓不到再拿 `keptDoc(檔案編號, 會員編號)`（給一個可以直接打開的網址，沒存過是 null）。會員編號用 `mine()`。
- `loading` 只有「完全沒有東西可以看」才是 true；有舊資料時照常顯示舊的，`busy` 是 true。
- `error`／`fail`：有舊資料時 `error` 是 null，不要把畫面換成錯誤頁。
- 會員中心忙（`identity_busy`）會自動等一下再送，畫面不用處理。

## 我是誰 `@kit/session`

`const { state, viewer } = useSession()`：`unknown` 還在認、`guest` 訪客、`member` 會員、`unsure` 會員中心沒回答（`viewer` 是最後一次的名片）。
**`unknown`、`unsure` 不可以畫「請登入」「沒有權限」。** 整頁要登入用 `<MemberOnly>…</MemberOnly>`，它會判斷。
其他：`useViewer()`、`signIn("line", 回到哪)`、`signOut()`、`setViewAs("member:編號" | "kind:guest" | null)`、`reloadSession()`、`useFront("設定名")`（伺服器跟著開機資料給的前台設定）。

## 返回鍵 `@kit/layers`

全站只有這裡處理「上一頁」。瀏覽器上一頁、安卓返回鍵、iPhone 左滑、Esc 都會關最上面那一層。

| 寫法 | 什麼時候用 |
|---|---|
| （不用寫） | `BottomSheet`、`EditSheet`、`Lightbox`、`Menu`、`Dropdown`、`Select` 已經接好 |
| `useLayer(open, close)` | 自己做的全螢幕視窗、展開的播放器 |
| `useUnsaved(dirty, { save, discard })` | 填到一半的整頁：離開時自動問「發布／放棄／繼續編輯」 |
| `attempt(() => router.push("/x"))` | 會離開這一頁的按鈕：填到一半會先問 |
| `leavePage("/me")` | 存好了要回上一頁；從外面直接打開、沒有上一頁時去 `/me` |
| `const [tab, setTab] = useStay("tab", "about")` | 要記得的狀態（哪個分頁、展開沒、篩選什麼）：重新整理、主畫面 App 重開、按上一頁回來都還在。捲到哪裡是自動記的，不用寫 |
| `keepStay("player", () => ({ id, sec }))`、`takeStay("player")` | 離開那一刻才算得出來的（播到第幾秒）；回來時拿一次。拿到以後**不可以自動開始播** |

## 主題 `@kit/theme`

`const { c, fs, sz, sp } = useTheme()`：`c.accent` 顏色、`fs(17)` 字級、`sz(24)` 圖示和高度、`sp(12)` 間距；放大倍數（平板、簡單畫面、跟著手機字體）都算好了。**不寫色碼、不自己乘倍數、不寫 zIndex 數字（用 `z`）。**
蓋在畫面上、只有裡面的按鈕要按得到的外層，樣式加 `through`（寫 `pointerEvents: "box-none"` 在網頁上沒有用）。
`useLayout()`：`{ width, large, split, side, aside, cardCols, gutter, readMax, wideMax }`。`large`＝平板以上、`split`＝可以分兩欄。不要寫死欄數。

## 元件 `@kit/ui`

**頁面**
| 元件 | 說明 |
|---|---|
| `Screen` | 每一頁的底。`title subtitle up root right top hero footer fab aside width gap bare onRefresh scroll`。`aside`＝電腦寬螢幕放右邊那一欄（其他裝置接在最下面）。`up`＝沒有上一頁可退時去哪；`root`＝分頁第一頁；`top`＝固定在工具列下面（搜尋框、分頁鈕）；`footer`＝固定在最下面；`width="wide"` 卡片牆、`"full"` 滿版；`fill`＝這一頁自己排好剩下的高度、整頁不捲（裡面用 `Pane`） |
| `Pane` | 頁裡自己捲的一塊：左右兩欄各捲各的才用（找課）。往下拉重新整理、回到最上面、停在原位都包好了 |
| `TopBar` `TopBarButton` `AppMark` | 工具列（Screen 會自己畫）；右邊的按鈕給 `icon` 或字 |
| `PageHeader` | 頁面裡的大標題 |
| `Section` | 分區：`title icon tint count href`，右邊自動有「看全部 ›」。`tint` 用名稱（green red blue purple orange teal gray）或伺服器給的色碼 |
| `FormBlock` `Fold` | 設定頁一塊白卡片（`collapsible` 可收合）；可收合的一段（`nest` 縮排加綠線） |

**文字、按鈕**
| 元件 | 說明 |
|---|---|
| `Text` | `variant`：display 28、title 20、headline 17 粗、body 16、callout 14、caption 13、tiny 12 粗；`tone`：muted accent danger warning success onAccent；`lines` 最多幾行 |
| `Button` | `label sub icon variant loading fullWidth why`。variant：primary（一頁最多一個）secondary ghost danger cancel dangerSolid register alertOutline。`why`＝灰色不能按的原因 |
| `IconButton` | 只有圖示；`label` 一定要給；`badge` 紅色數字 |
| `Press` | 自己排版的可按區塊，一定要給 `label`（念給看不見的人聽、測試也靠它找）。`href` 會換頁、手指一碰就先下載那一頁；`squeeze="row"` 整列用 |
| `Icon` | `name` 是 Ionicons 名稱，`ph-` 開頭是 Phosphor（`ph-star`、`ph-star-fill`、`ph-star-bold`），`hg-` 是自己畫的。打錯名稱型別檢查會說 |
| `Pill` `OutlinePill`＋`PillRow` `CountPill` | 狀態小標籤；並排膠囊（一定同一列）；數量（`tone="danger"` 未讀紅字） |

**填資料**
| 元件 | 說明 |
|---|---|
| `Field` | `label value onChange kind multiline rows max hint error right`；`kind="search"` 是搜尋框 |
| `GrowInput`（`@kit/ui/grow-input.tsx`） | `value onChangeText size rows minHeight color`；會自己長高的輸入框（聊天、留言），iPhone 也有效 |
| `Select` | 選一個（選項多、有說明），超過 12 個有搜尋框 |
| `Dropdown` | 選一個（選項短、12 個以內），原地展開；`compact` 小一號 |
| `Check` `Switch` `SwitchRow` | 勾選；開關（按了馬上生效） |
| `Chips` | 一排標籤：單選 `value onChange`、多選 `many onMany`；`scroll` 固定一列左右滑 |
| `SegmentTabs` | 同一頁切換兩三塊內容 |
| `DateSelect` `Stepper` `Slider` | 日期（`"YYYY-MM-DD"`）；加減數字；滑桿（0～1） |
| `pickImages` `pickFiles` `shrinkImage` | 選照片（自動縮小、轉正）、選檔案；回 `{ file, name, uri, width, height, forget }`，再用 `upload()` 傳 |

**面板、提醒**
| 元件 | 說明 |
|---|---|
| `BottomSheet` | `{open ? <BottomSheet title onClose>…</BottomSheet> : null}`。`footer` 固定在下面、`tall` 幾乎滿版、`onExpand` 往上拉展開。裡面的按鈕要關它：`const close = useSheetDismiss()` |
| `EditSheet` | 編輯面板：`dirty onSave onClose why`；取消在左、儲存在右，沒存就離開會問 |
| `SheetRow` `SheetScroll` | 面板裡的一列；只有清單捲、標題不動 |
| `Menu` | 「⋯」選單：`<Menu items={[{ label, icon, onPress, danger, why }]} />` |
| `undoBar(undo, () => refresh("/lists"))` | **預設用這個**：按了就生效，五秒內可以復原。`undo` 是伺服器回的 `{ id, label }`；自己知道怎麼還原就 `undoBar("已移出清單", 還原的函式)`；沒辦法還原的給 `{ undo, commit }`，五秒後才真的送出 |
| `flashText("已複製")` `showFlash()` | 畫面中間一句話，自己消失 |
| `choiceSheet()` `confirmAsk()` `confirmDanger()` | 選一個；問一下；救不回來的才用 `confirmDanger`（要打 ok） |

**清單、圖片、人**
| 元件 | 說明 |
|---|---|
| `List` | 超過 30 筆一定用它：`items keyOf render rowHeight columns more empty`。放在 `Screen` 裡跟著整頁捲 |
| `CardGrid` | 卡片牆：`min={150}` 自動算欄數 |
| `FillGrid` | 每一排都填滿的卡片牆：張數不夠時卡片變大，右邊不留空（分類頁的大卡） |
| `ListRow` `CompactRow` `CourseCard` `MaterialRow` | 一般一列；課程橫的一列；課程卡；教材一列（環形進度） |
| `Img` | 畫面上每一張圖。`src w ratio`（或 `fill`）`radius fit eager`；`w`＝大約顯示多寬，自動拿剛好的大小 |
| `Avatar` `PersonName` `PersonRow` `RankBadge` | 頭像；名字＋獎銜＋中心一行；一整列；獎章 |
| `Lightbox` `ZoomBox` | 放大看圖；可以兩指放大的框 |
| `QrCode` | 行動條碼（畫的程式自己會用到才下載） |
| `ProgressRing` `ProgressBar` `LockMask` | 進度；不能看的封面 |

**狀態**
| 元件 | 說明 |
|---|---|
| `Loading` `LoadingRow` `Skeleton` `SkeletonRows` | 整頁小樹苗；小區塊瓢蟲；灰色占位（知道會有幾列時優先用） |
| `ErrorView` | 把 `fail` 給它，它自己分辨「網站升級中／沒網路／其他」 |
| `ErrorLine` | 小區塊讀不到：一行字＋再試一次 |
| `EmptyState` | 什麼都沒有：一句話＋下一步 |
| `LoginPrompt` `MemberOnly` | 登入後才能用 |
| `lazyPart(() => import("./x"))` | 大面板、少用的東西用到才下載（檔案要 `export default`） |
| `shareLink` `copyText` `shareIcon()` | 分享、複製（課程、中心、清單用 `@/features/share/share-button` 的 `ShareButton`，會照後台的分享文字） |
| `UrlBox` | 可以取網址的地方：打一個字完整網址就跟著變，點一下複製；`line`＝名稱下面的那一行 |
| `saveFile(網址, 檔名)` | 存檔案到手機（報名名單、照片、講義） |
| `SortList` | 拖著排順序的清單；每列也有上移、下移 |

## 佈景 `@kit/skin`

`<SkinPart part="continue" {…} />` 畫某一個插座，`useSkin().say` 拿文案。十六個插座的資料格式在 `src/skin/types.ts`。畫壞了自動換成經典校園的。

## 聲音、震動 `@kit/feel`

全站同一時間只有一個東西在出聲：自己放聲音的（影片、聽課、錄音）要先 `const done = takeVoice("名字", 被別人搶走時怎麼停)`，停了叫 `done()`；背景音樂會自己讓開。
按鈕自己會出聲，不用寫。按讚 `feel("like")`、完成 `feel("done")`、不行 `feel("error")`。放葉子慶祝：`useSkin().cheer("lesson")`。

## 規矩

1. 只能在網頁用的東西（`window`、`document`）寫在 `*.web.ts(x)`，旁邊要有同名的手機版。
2. 在 `packages/kit` 裡互相引用：有手機版／網頁版兩個檔的不寫副檔名（`"./icon"`），其他寫清楚（`"./text.tsx"`）。
3. 純計算另外放 `*-core.ts` 之類的檔，寫測試（`tests/`）。
4. 改了圖示的 `CORE` 名單要跑 `node packages/kit/scripts/icons.mjs`；一般加新圖示不用。
