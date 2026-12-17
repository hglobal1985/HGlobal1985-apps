import { useEffect, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from "react";
import { engine } from "./engine.web";

/**
 * 手機打橫自動「真正全螢幕」（杜杜龍 2026-12-05 完成並要求獨立成元件，避免之後被改壞）。
 * 唯一來源：播放器（player-layer.web.tsx）只呼叫這個 hook，不要再把這段邏輯寫回播放器或複製到別處。
 *
 * 關鍵（改之前必讀 docs/rules/layout-responsive.md「打橫自動真正全螢幕」）：
 * - Chrome 只在「使用者轉動手機」的事件（orientationchange／screen.orientation 的 change）當下，允許網頁不經點擊就進全螢幕，
 *   所以 onRotate 裡一定要「同步」呼叫 requestFullscreen，不可包在 setTimeout／await／requestAnimationFrame 裡。
 * - 被拒絕（其他瀏覽器）就維持「鋪滿視窗」的假全螢幕，手指點第一下再升級成真正全螢幕（upgrade）。
 * - 轉回直式自動退出；使用者自己退出全螢幕或按縮小（exitRef）＝這次橫放不再自動進入（dismissed）。
 * - 影片縮成小視窗或小圓圖（頁面往下捲、在別的頁面浮動）時打橫，一樣進全螢幕，轉回直式就退出（杜杜龍 2026-12-06：
 *   往下滑預設改成小圓圖後，只要頁面捲過一點點，打橫就沒反應；不可再用 collapsed 擋住打橫全螢幕）。
 * 護欄：apps/mobile/scripts/check-rotate-fullscreen.mjs（npm run typecheck 會跑）檢查上面這些關鍵片段。
 */
export type RotateFullscreenRefs = {
  /** 要進全螢幕的播放框。 */
  boxRef: RefObject<HTMLDivElement | null>;
  /** 目前是否「全螢幕中」（真的或鋪滿視窗）。 */
  fullRef: MutableRefObject<boolean>;
  /** 目前是否是瀏覽器真正的全螢幕。 */
  realFs: MutableRefObject<boolean>;
  /** 使用者在橫放時自己退出／縮小：這次橫放不再自動進入。 */
  dismissed: MutableRefObject<boolean>;
  /** 交給播放器的「退出全螢幕」動作（縮小鈕、退出鈕用）。 */
  exitRef: MutableRefObject<(() => void) | null>;
  /** 鋪滿視窗的假全螢幕開關。 */
  setPFull: Dispatch<SetStateAction<boolean>>;
  /** 「點一下升級成真正全螢幕」提示。 */
  setFsHint: Dispatch<SetStateAction<boolean>>;
};

// 橫放自動全螢幕：影片（不含純音檔）播放中、觸控裝置（手機、平板）轉成橫放 → 進入全螢幕；轉回直式 → 退出。
// 不管影片在課程頁內嵌、縮成小視窗或小圓圖都算（isVideo 不看 collapsed）。
// 瀏覽器常拒絕「沒有手指點擊」的全螢幕要求，拒絕時改用「鋪滿整個視窗」的假全螢幕，效果一樣（杜杜龍 2026-11-24）。
export function useRotateFullscreen({ boxRef, fullRef, realFs, dismissed, exitRef, setPFull, setFsHint }: RotateFullscreenRefs): void {
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const land = window.matchMedia("(orientation: landscape)");
    const coarse = window.matchMedia("(pointer: coarse)");
    const leave = () => {
      fullRef.current = false;
      setPFull(false);
      setFsHint(false);
      // 只要這個播放框還在瀏覽器全螢幕就一定退出（杜杜龍 2026-12-17「按縮小沒縮小、畫面卡住剩一半」：
      // 全螢幕要求還在等結果時 realFs 還是 false，以前就漏掉沒退出）。
      if (document.fullscreenElement && (realFs.current || document.fullscreenElement === boxRef.current)) void document.exitFullscreen().catch(() => undefined);
      realFs.current = false;
      engine.element().controls = false;
    };
    exitRef.current = () => {
      dismissed.current = true;
      leave();
    };
    let fsPending = false; // 轉動手機那一刻的全螢幕要求還在等結果
    const enter = () => {
      fullRef.current = true;
      setPFull(true);
      const box = boxRef.current;
      if (document.fullscreenEnabled && box && !document.fullscreenElement) {
        if (fsPending) return; // 轉動手機那一刻已經在要求全螢幕了
        box.requestFullscreen({ navigationUI: "hide" }).then(() => { if (!landed()) return; realFs.current = true; setPFull(false); setFsHint(false); }).catch(() => !document.fullscreenElement && setFsHint(true)); // 被拒絕就維持鋪滿視窗，並提示點一下
      }
    };
    // 手機瀏覽器（安卓 Chrome）不准「轉橫放」自己進全螢幕，只能先鋪滿視窗（網址列、狀態列還在）；
    // 杜杜龍 2026-12-04：之後手指在畫面上點第一下，就趁這次點擊升級成真正的全螢幕（收起網址列與狀態列）。
    // 全螢幕要求成功時，使用者可能已經按了縮小（fullRef 已是 false）：那就馬上退出，不可留在「進了全螢幕卻沒鋪滿」的卡住狀態。
    const landed = () => {
      if (fullRef.current) return true;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      return false;
    };
    const upgrade = (e?: Event) => {
      // 點的是「縮小」鈕（data-fs-exit）：這一下是要離開，不可以又升級成真正全螢幕（杜杜龍 2026-12-17 卡住剩一半的原因）。
      const el = e?.target as Element | null | undefined;
      if (el && typeof el.closest === "function" && el.closest("[data-fs-exit]")) return;
      setFsHint(false);
      const box = boxRef.current;
      if (!fullRef.current || realFs.current || document.fullscreenElement || !box || !document.fullscreenEnabled) return;
      box.requestFullscreen({ navigationUI: "hide" }).then(() => { if (!landed()) return; realFs.current = true; setPFull(false); }).catch(() => undefined);
    };
    document.addEventListener("pointerup", upgrade, true);
    // 轉成橫放的「那一刻」直接要求真正的全螢幕（杜杜龍 2026-12-05：打橫還要再點一下，不要分兩步）：
    // Chrome 只在「使用者轉動手機」的事件（orientationchange／screen.orientation 的 change）裡，允許網頁不經點擊就進全螢幕，
    // 所以一定要在事件當下同步呼叫 requestFullscreen（不能等計時器或 matchMedia 的 change，那時已經不算轉動手機了）。
    const isLand = () => {
      const type = (screen as Screen & { orientation?: { type?: string } }).orientation?.type;
      if (type) return type.startsWith("landscape");
      const o = (window as unknown as { orientation?: number }).orientation;
      return typeof o === "number" ? Math.abs(o) === 90 : land.matches;
    };
    const isVideo = () => {
      const tr = engine.getSnapshot().track;
      return !!tr && tr.mode !== "audio";
    };
    const onRotate = () => {
      if (!isLand() || fsPending || dismissed.current || !coarse.matches || document.hidden) return;
      if (!isVideo() || !engine.getSnapshot().playing) return;
      if (!fullRef.current) {
        fullRef.current = true;
        setPFull(true);
      }
      const box = boxRef.current;
      if (!box || document.fullscreenElement || !document.fullscreenEnabled) return;
      fsPending = true;
      box
        .requestFullscreen({ navigationUI: "hide" })
        .then(() => {
          if (!landed()) return;
          realFs.current = true;
          setPFull(false);
          setFsHint(false);
        })
        .catch(() => setFsHint(true)) // 這個瀏覽器不允許：維持鋪滿視窗，提示點一下
        .finally(() => void (fsPending = false));
    };
    window.addEventListener("orientationchange", onRotate);
    const so = (screen as Screen & { orientation?: EventTarget }).orientation;
    so?.addEventListener?.("change", onRotate);
    const check = () => {
      const sn = engine.getSnapshot();
      const video = isVideo();
      if (!land.matches) {
        dismissed.current = false;
        if (fullRef.current) leave();
        return;
      }
      if (!video && fullRef.current) leave();
      else if (video && sn.playing && coarse.matches && !fullRef.current && !dismissed.current && !document.hidden) enter();
    };
    const onFs = () => {
      if (realFs.current && !document.fullscreenElement) {
        realFs.current = false;
        dismissed.current = true; // 使用者自己退出全螢幕
        fullRef.current = false;
        setPFull(false);
      }
    };
    const id = window.setInterval(check, 400);
    land.addEventListener("change", check);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.clearInterval(id);
      land.removeEventListener("change", check);
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("pointerup", upgrade, true);
      window.removeEventListener("orientationchange", onRotate);
      so?.removeEventListener?.("change", onRotate);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
