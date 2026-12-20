import { useCallback, useEffect, useRef, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import type { Member } from "@/api/client";
import { justSignedIn } from "@/api/central";
import { preloadProfilePrompt, ProfilePrompt } from "./profile-prompt-parts";

/**
 * 「完善個人資料」上拉選單的共用開關（杜杜龍 2026-11-19）：首頁與設定頁都用它。
 * 【2026-12-20 杜杜龍最新】只有進「我」頁才自動彈出（首頁、設定頁傳 auto=false，只保留點名片手動打開）；
 * 剛註冊／剛登入完成的那一刻不彈；之後每次點進「我」頁，只要必填欄位還沒填完就再彈一次。表單的關閉鈕叫「下次再填」。
 * 資料有缺時自動彈出（每次開啟 App 只彈一次，見下）；點上方的個人名片也能手動開啟。要改規則只改這個檔案。
 */
/**
 * 每次進到首頁或設定頁，資料有缺就再彈出一次（杜杜龍 2026-12-03 恢復；中間一度改成每次開 App 只彈一次）。
 * 但「剛關掉」的 2 秒內不重彈：關閉視窗時瀏覽器的上一頁動作會讓畫面又聚焦一次，若這時再彈出，
 * 就變成要按兩次關閉、也進不了設定頁（杜杜龍 2026-12-03 回報）。
 */
const REOPEN_GUARD_MS = 2000;
const OPEN_DELAY_MS = 450;

export function useProfileGate(member: Member | null | undefined, auto = true) {
  const [open, setOpen] = useState(false);
  const closedAt = useRef(0);
  const memberRef = useRef(member);
  memberRef.current = member;
  // 「這次進入畫面還沒判斷過」：App 剛開啟時，進首頁那一刻會員資料常常還沒載入（member 是空的），
  // 以前就直接略過、要切到別的分頁再回來才會彈（杜杜龍 2026-11-23）；現在資料一到就補判斷一次，之後不再因資料重新整理而彈出。
  const pending = useRef(false);
  const focused = useRef(false);
  const check = useCallback(() => {
    const m = memberRef.current;
    if (!pending.current || !m) return;
    pending.current = false;
    if (Date.now() - closedAt.current < REOPEN_GUARD_MS) return; // 剛關掉：這次聚焦是關閉動作引起的，不重彈
    if (justSignedIn()) return; // 剛登入／剛註冊不馬上彈出（杜杜龍 2026-12-20）：之後再點進「我」頁才提醒
    // 稍等一下才彈出：面板開啟時會多記一筆瀏覽紀錄，若在導覽套件更新網址（例如切到設定頁）之前就記，
    // 關閉時退回那一筆會跳回上一頁（杜杜龍 2026-12-03 回報：在設定頁關閉視窗卻跳回首頁）。
    if (auto && !m.demo && m.profileMissing?.length) {
      preloadProfilePrompt();
      setTimeout(() => focused.current && setOpen(true), OPEN_DELAY_MS);
    }
  }, [auto]);
  useFocusEffect(
    useCallback(() => {
      pending.current = true;
      focused.current = true;
      check();
      return () => {
        pending.current = false;
        focused.current = false;
      };
    }, [check]),
  );
  const memberSub = member?.sub;
  useEffect(check, [memberSub, check]);
  const element = open && member ? <ProfilePrompt onClose={() => {
    closedAt.current = Date.now();
    pending.current = false;
    setOpen(false);
  }} initial={member.profileForm ?? null} /> : null;
  return { open: () => setOpen(true), element };
}

/** 這次開啟 App 已經帶去填過資料的會員（登出再登入、重新開啟 App 會再帶一次）。 */
const redirected = new Set<string>();

/**
 * 至尊模式（杜杜龍 2026-11-24）：會員資料有沒填的欄位時，每次開啟 App 第一次進「我」頁時自動跳到至尊模式頁（/mode?fill=1），
 * （杜杜龍 2026-12-10：只有進「我」頁才提醒，撤銷進首頁也提醒；超派模式也一樣只在「我」頁彈出面板。）
 * 頁面會標出沒填的欄位並捲到第一個（ProfilePrompt 的 focusMissing）。至尊模式不用上拉面板，所以不走 useProfileGate。
 * 判斷「缺哪些欄位」跟超派模式同一個來源（member.profileMissing）。
 */
export function useProfileRedirect(member: Member | null | undefined, enabled = true) {
  const sub = enabled && member && !member.demo && member.profileMissing?.length ? member.sub : null;
  // 每次進「我」頁都檢查（以前只在會員資料載入時判斷一次）；剛登入／剛註冊的那一刻不帶走（杜杜龍 2026-12-20），之後再進「我」頁才帶。
  const focused = useRef(false);
  const go = useCallback(() => {
    if (!focused.current || !sub || redirected.has(sub) || justSignedIn()) return;
    redirected.add(sub);
    router.navigate("/mode?fill=1");
  }, [sub]);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      go();
      return () => {
        focused.current = false;
      };
    }, [go]),
  );
}
