import { useEffect, type ReactNode } from "react";
import { View, type ViewStyle } from "react-native";
import { scrollToVisible } from "@/lib/scroll-visible";

/**
 * 「我的上台」點卡進課程頁：只把「有這位分享者的那一列教材」標成金色並捲到畫面中間（杜杜龍 2026-12-05：不要框整個區塊；
 * 樣式沿用 2026-12-06 選的方案 3「整列金框＋光暈＋左側金條」）。超派、至尊兩種模式的課程頁都用這一份，不可各自另寫。
 * 網址參數：block＝那一堂所在的區塊（自動展開），mark＝那一堂的編號（標色、捲動）。
 */
export const SHARED_GOLD = "#D9A21B";
const MARK: ViewStyle = { borderWidth: 3, borderLeftWidth: 8, borderColor: SHARED_GOLD, borderRadius: 12, overflow: "hidden", scrollMarginTop: 72, paddingRight: 4, ...({ boxShadow: "0 0 0 4px #FFE9A8" } as object) } as ViewStyle;

/** 被標記的那一列：外面包一層金框（不是那一列就原樣回傳）。 */
export function markRow(id: string, mark: string | undefined, row: ReactNode): ReactNode {
  if (!mark || id !== mark) return row;
  return (
    <View key={id} nativeID={`les-${id}`} style={MARK}>
      {row}
    </View>
  );
}

/**
 * 從上拉選單點「區塊」進課程頁（杜杜龍 2026-12-08）：那個區塊的標題／封面也加同一個金框高光（只在沒有 mark 時；有 mark 就只標那一列）。
 * 回傳要疊加在區塊外框上的樣式；不是那個區塊回傳 null。
 */
export const MARK_BLOCK: ViewStyle = { borderWidth: 4, borderColor: SHARED_GOLD, ...({ boxShadow: "0 0 0 4px #FFE9A8" } as object) } as ViewStyle;
export function markBlockStyle(id: string, markBlock: string | undefined): ViewStyle | null {
  return markBlock && id === markBlock ? MARK_BLOCK : null;
}

/** 教材在課程裡屬於哪個區塊：往前找最近的區塊標題（沒有區塊回 undefined）。上拉選單點教材時一起帶 block，課程頁才會先展開它。 */
export function blockOfLesson(lessons: { id: string; section?: boolean }[], lessonId: string): string | undefined {
  let cur: string | undefined;
  for (const l of lessons) {
    if (l.section) cur = l.id;
    else if (l.id === lessonId) return cur;
  }
  return undefined;
}

/** 上拉選單點某一個教材進課程頁：展開它的區塊、捲到那一列並金框高光（和「我的上台」同一套；不自動播放）。 */
export function lessonMarkHref(courseId: string, lessons: { id: string; section?: boolean }[], lessonId: string) {
  const block = blockOfLesson(lessons, lessonId);
  return { pathname: "/course/[id]" as const, params: { id: courseId, mark: lessonId, ...(block ? { block } : {}) } };
}

/**
 * 進課程頁後捲到被標記的那一列（放在畫面中間）；沒有 mark 時捲到 block 區塊。
 * 課程資料、區塊展開都要一點時間：每 150ms 找一次（最多約 5 秒），找到就捲過去，展開動畫之後再校正一次。
 * again：同一頁再跳一次（留言附上的影片按「前往」，杜杜龍 2026-12-10）；數字變了就重新找、重新捲，同一堂再按也會捲過去。
 * stage：這一堂同時在頁面上方播放（短影音「看完整版」，杜杜龍 2026-12-23）時給播放器的錨點——影片和那一列放得進同一個畫面，就停在影片完整露出的位置；
 * 放不下才捲到那一列（放在畫面上方，影片整個捲出去；只露一半的話，開始播放時頁面會自動捲回影片，那一列又不見了）。
 */
export function useScrollToMark(mark: string | undefined, block: string | undefined, again?: number, stage?: string): void {
  useEffect(() => {
    if ((!mark && !block) || typeof document === "undefined") return;
    let tries = 0;
    let fix: ReturnType<typeof setTimeout> | undefined;
    const go = (el: Element) => {
      const top = stage ? document.getElementById(stage)?.getBoundingClientRect().top : undefined;
      if (stage && top !== undefined) {
        const view = el.closest("[data-stable-gutter]")?.getBoundingClientRect();
        if (el.getBoundingClientRect().bottom - top <= (view?.height ?? window.innerHeight)) return scrollToVisible(stage);
        return el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      el.scrollIntoView({ behavior: "smooth", block: mark ? "center" : "start" });
    };
    const t = setInterval(() => {
      const el = document.getElementById(mark ? `les-${mark}` : `blk-${block}`);
      // 播放器比清單晚一點出來：先等它（最多約 3 秒），才知道放不放得進同一個畫面。
      if (el && (!stage || tries > 20 || document.getElementById(stage))) {
        clearInterval(t);
        go(el);
        fix = setTimeout(() => go(el), 500);
      } else if (++tries > 33) clearInterval(t);
    }, 150);
    return () => {
      clearInterval(t);
      if (fix) clearTimeout(fix);
    };
  }, [mark, block, again, stage]);
}

/** 「我的上台」課程卡要去的網址：那一堂所在的區塊（block）＋那一堂（mark）；都沒有就是課程首頁。超派、至尊共用。 */
export type SuccessCourse = { id: string; shareBlock?: string | null; shareLesson?: string | null; /** 這門課裡本人上台的每一堂（「我的上台」兩堂以上彈上拉選單，杜杜龍 2026-12-10）。 */ shareLessons?: string[] };
/**
 * 個人上台的數量＝上台的教材堂數，不是課程門數（杜杜龍 2026-12-10「統計不是幾門課，要用幾個教材來統計個人上台的數量」）。
 * 課程頁「我的上台」卡片右下角與標題（加總）、至尊模式「我的上台」都用它；「我」頁宮格用同一份判斷算出的堂數。
 */
export const stageLessonCount = (c: SuccessCourse) => c.shareLessons?.length ?? 0;

export function successHref(c: SuccessCourse) {
  const params: Record<string, string> = { id: c.id };
  if (c.shareBlock) params.block = c.shareBlock;
  if (c.shareLesson) params.mark = c.shareLesson;
  return { pathname: "/course/[id]" as const, params };
}
