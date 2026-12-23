/**
 * 中央會員「服務金鑰」的伺服器共用程式（行動大學與寰宇繳作業系統共用同一份；杜杜龍 2026-11-27）。
 * - 服務 Token：POST /v1/service/token {"app_id","client_secret"}（10 分鐘，快取在記憶體）。
 * - 聯絡查詢：POST /v1/apps/<app_id>/contacts/lookup，寄信當下才查、用完即丟（不寫入資料庫或日誌；中央串接指令 三、11）。
 * 服務金鑰只放在 Worker 的 Secret（CENTRAL_SERVICE_SECRET），絕不放在手機或網頁。
 */
import type { Fetch } from "./central-verify.ts";
import { isUnknown } from "./central-ask.ts";
import { createTurns } from "./request-scope.ts";

export type ContactPurpose = "payment_notice" | "course_notice" | "account_security";

const EMAIL_RE = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,255}\.[^\s@<>"',;]{2,63}$/;
export const validEmail = (s: string) => s.length <= 254 && EMAIL_RE.test(s);

export function createServiceClient(central: string, appId: string, getFetch: () => Fetch) {
  let cached: { token: string; until: number } | null = null;
  const turn = createTurns();

  /**
   * 取得服務 Token（拿不到回 null＝暫時不知道）。有效 10 分鐘，重複使用到快過期（剩 30 秒）才換（串接指令 2026-12-09.5 效率建議）；
   * 同時有很多查詢在等 Token 時只讓一個去換，其他的看換好了沒有（request-scope.ts：不共用還沒完成的等待，2026-12-23.1）。
   */
  const ready = () => (cached && cached.until > Date.now() + 30_000 ? { v: cached.token as string | null } : undefined);
  const token = (secret: string): Promise<string | null> => turn("token", ready, () => exchange(secret));
  /** 分段量測（中央串接指令 2026-12-09.9 第 61 項，可選）：這一趟的總毫秒與中央 Server-Timing 的處理毫秒，只記數字，不記會員資料。 */
  function logTiming(what: string, res: Response, t0: number) {
    const st = res.headers?.get?.("server-timing") ?? "";
    console.log(`central-timing ${what} total=${Date.now() - t0} central=${/app;dur=([\d.]+)/.exec(st)?.[1] ?? "?"}${/\bcold\b/.test(st) ? " cold" : ""}`);
  }

  async function exchange(secret: string): Promise<string | null> {
    try {
      const t0 = Date.now();
      const res = await getFetch()(`${central}/v1/service/token`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ app_id: appId, client_secret: secret }),
        signal: AbortSignal.timeout(5000),
      });
      // 分段量測（中央串接指令 2026-12-09.9 第 61 項，可選）：換 Token 這一趟的總時間與中央處理毫秒，只記數字。
      logTiming("service/token", res, t0);
      if (!res.ok) return null;
      const b = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
      if (typeof b.access_token !== "string") return null;
      cached = { token: b.access_token, until: Date.now() + (typeof b.expires_in === "number" ? b.expires_in : 300) * 1000 };
      return cached.token;
    } catch {
      return null;
    }
  }

  /** 中央回 401 時呼叫：丟掉快取的 Token，下次重拿。 */
  const forget = () => {
    cached = null;
  };

  /**
   * 寄信時才向中央查聯絡信箱。查不到的會員不在結果裡；中央無法連線或金鑰無效時回傳空表（寧可不寄，也不用舊副本）。
   * onUnknown：會員中心這次沒有回答的那些會員（5xx、429、逾時）——還不知道信箱，不是「沒有信箱」；呼叫端把信留到下次再寄（2026-12-23.1）。
   */
  async function lookupContactEmails(secret: string | undefined, subs: string[], purpose: ContactPurpose, onUnknown?: (subs: string[]) => void): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const ids = [...new Set(subs)];
    if (!secret || !ids.length) return out;
    const t = await token(secret);
    if (!t) {
      onUnknown?.(ids);
      return out;
    }
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      try {
        const t0 = Date.now();
        const res = await getFetch()(`${central}/v1/apps/${appId}/contacts/lookup`, {
          method: "POST",
          headers: { authorization: `Bearer ${t}`, "content-type": "application/json" },
          body: JSON.stringify({ member_ids: chunk, purpose }),
          signal: AbortSignal.timeout(5000),
        });
        logTiming("contacts/lookup", res, t0);
        if (res.status === 401) forget();
        if (res.status === 401 || isUnknown(res.status)) onUnknown?.(chunk);
        if (!res.ok) continue;
        const b = (await res.json()) as { contacts?: { member_id?: unknown; email?: unknown }[] };
        for (const c of b.contacts ?? []) if (typeof c.member_id === "string" && typeof c.email === "string" && validEmail(c.email)) out.set(c.member_id, c.email);
      } catch {
        onUnknown?.(chunk); // 逾時、斷線
      }
    }
    return out;
  }

  /**
   * 讀其他會員的欄位（POST /v1/apps/<app_id>/members/lookup；中央串接指令三、5「會員資料的使用範圍」）。
   * 只讀杜杜龍在中央「平台設定」替這款 App 勾選的欄位（沒勾回 403，這裡回空表）；use＝display 表示顯示給生態系內其他會員看。
   * 獎銜（fields 含 "rank"）每位會員另有 rank_label（中文名稱，沒有已審核的獎銜為 null）。結果只給呼叫端放記憶體，不寫資料庫與日誌。
   */
  async function lookupMembers(secret: string | undefined, subs: string[], fields: string[], use: "process" | "display", /** 會員中心這次沒有回答的那些會員（不是「沒有資料」）：不可以存成空的。 */ onUnknown?: (subs: string[]) => void): Promise<Map<string, Record<string, unknown>>> {
    const out = new Map<string, Record<string, unknown>>();
    const ids = [...new Set(subs)];
    if (!secret || !ids.length) return out;
    const t = await token(secret);
    if (!t) {
      onUnknown?.(ids);
      return out;
    }
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      try {
        const t0 = Date.now();
        const res = await getFetch()(`${central}/v1/apps/${appId}/members/lookup`, {
          method: "POST",
          headers: { authorization: `Bearer ${t}`, "content-type": "application/json" },
          body: JSON.stringify({ member_ids: chunk, fields, use }),
          signal: AbortSignal.timeout(5000),
        });
        logTiming("members/lookup", res, t0);
        if (res.status === 401) forget();
        if (res.status === 401 || isUnknown(res.status)) onUnknown?.(chunk);
        if (!res.ok) continue;
        const b = (await res.json()) as { members?: Record<string, unknown>[] };
        for (const m of b.members ?? []) if (typeof m.member_id === "string") out.set(m.member_id, m);
      } catch {
        onUnknown?.(chunk); // 逾時、斷線：查不到就不顯示
      }
    }
    return out;
  }

  return { token, forget, lookupContactEmails, lookupMembers };
}
