import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, applyLockerLevelTitles, DEFAULT_APP_SETTINGS, DEFAULT_SHARE_SETTINGS, DEFAULT_UI_CONFIG, type UiConfig } from "@/api/client";
import { setShareSettings } from "@/lib/share";
import { setBgBlurDownscale } from "@/features/admin/image-tools";
import { useSession } from "./session";

const Ctx = createContext<{ config: UiConfig; reload: () => void }>({ config: DEFAULT_UI_CONFIG, reload: () => undefined });

/**
 * 畫面設定（課程排序優先順位、緞帶文字與顏色）：由超級管理員在「課程排序與條件」調整，
 * 一開啟 App 抓一次（公開、不用登入）；抓不到就用內建預設值。
 */
/** 上次抓到的畫面設定存在本機（網頁版），下次開啟先用它，不必等伺服器回來才套用正確的排序、文字與顏色（杜杜龍 2026-12-04 健康檢查）。 */
const STORE_KEY = "hglobal:learn:ui-config";
function normalize(c: UiConfig): UiConfig {
  const app = { ...DEFAULT_APP_SETTINGS, ...(c.app ?? {}) };
  const share = { ...DEFAULT_SHARE_SETTINGS, ...(c.share ?? {}) };
  return { ...DEFAULT_UI_CONFIG, ...c, app, share };
}
function apply(cfg: UiConfig) {
  setBgBlurDownscale(cfg.app.blurStrength);
  setShareSettings(cfg.share);
  // 儲存櫃五種「誰看得到」的自訂名稱（杜杜龍 2026-12-16）：全 App 用到的地方一起換。
  applyLockerLevelTitles(cfg.app.lockerLevelTitles);
}
function stored(): { cfg: UiConfig; raw: string } | null {
  try {
    const raw = globalThis.localStorage?.getItem(STORE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as UiConfig;
    if (!c || !Array.isArray(c.sortGroups)) return null;
    const cfg = normalize(c);
    apply(cfg);
    return { cfg, raw };
  } catch {
    return null;
  }
}

/**
 * 第一次來（這台裝置還沒存過設定）時，設定還沒從伺服器讀回來之前用的預設（杜杜龍 2026-12-15 回報第一次開課程頁縮圖很慢）：
 * 即時縮圖先當作開著（和正式站設定相同的 320／960），圖片一開始就要縮圖版；不然會先下載原圖、等設定讀回來又換縮圖再下載一次。
 * 伺服器沒開縮圖或縮不了會自動回原圖，所以先當作開著不會壞。
 * 格式也要寫成 webp（和正式站相同；杜杜龍 2026-12-23）：不寫的話品牌 logo 會先下載原圖（一張 500～600KB），第一次進短影音被它拖慢。
 */
const FIRST_VISIT_CONFIG: UiConfig = { ...DEFAULT_UI_CONFIG, app: { ...DEFAULT_UI_CONFIG.app, thumb: { ...DEFAULT_UI_CONFIG.app.thumb, enabled: true, widths: [320, 960], format: "webp" } } };

export function UiConfigProvider({ children }: { children: ReactNode }) {
  const { version } = useSession();
  const first = useRef<{ cfg: UiConfig; raw: string } | null | undefined>(undefined);
  if (first.current === undefined) first.current = stored();
  const [config, setConfig] = useState<UiConfig>(first.current?.cfg ?? FIRST_VISIT_CONFIG);
  const lastRaw = useRef<string | null>(first.current?.raw ?? null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    api<UiConfig>("GET", "/ui-config")
      .then((c) => {
        if (!c || !Array.isArray(c.sortGroups)) return;
        const raw = JSON.stringify(c);
        // 內容沒變就不更新（以前每次資料異動都換一份新設定，整個 App 跟著重畫一次）。
        if (raw === lastRaw.current) return;
        lastRaw.current = raw;
        try {
          globalThis.localStorage?.setItem(STORE_KEY, raw);
        } catch {
          /* 存不了就算了 */
        }
        const cfg = normalize(c);
        apply(cfg);
        setConfig(cfg);
      })
      .catch(() => undefined);
  }, [version, tick]);
  const value = useMemo(() => ({ config, reload: () => setTick((n) => n + 1) }), [config]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useUiConfig = () => useContext(Ctx);
