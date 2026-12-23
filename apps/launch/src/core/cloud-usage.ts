/**
 * 額度與花費（杜杜龍 2026-12-24）：把全站用到的雲端服務用了多少、免費包含多少、超過要付多少，整理成一頁。
 * - Cloudflare 的用量直接問 Cloudflare 的分析服務（和「統計分析」同一組唯讀權杖），整個帳號一起算——免費額度是整個帳號共用的。
 * - 花費是照官方價目自己算的估計值（帳單金額需要另一種權限才讀得到）；價目集中在 PRICE，改價只改這裡。
 * - 每一組各問一次，讀不到只在那一組寫原因，不影響其他組。
 * 規則見 docs/rules/performance-ops.md「額度與花費」。
 */
import type { D1Database, Env } from "../d1.ts";
import type { CloudDay, CloudItem, CloudMeter, CloudUsage } from "../contract/cloud-usage.ts";
import { ytProviderLabel } from "../contract/transcribe.ts";
import { CfError, gql } from "../cf-stats.ts";

type Obj = Record<string, unknown>;
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);
const of = (r: Obj, g: string, k: string): number => num(((r[g] ?? {}) as Obj)[k]);
const dim = (r: Obj, k: string): string => String(((r.dimensions ?? r) as Obj)[k] ?? "");
const DAY = 86400_000;
const iso = (d: Date) => d.toISOString().slice(0, 19) + "Z";
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** Cloudflare 帳單每月從幾日開始（2026-12 的帳單是 12/12 起）。 */
const BILL_DAY = 12;
const GIB = 1024 ** 3;
/** 轉檔伺服器一台的記憶體（apps/convert 的 instance_type standard-1）；官方用「GB × 小時」計價，換算成「開著幾小時」比較好懂。 */
const HOST_GIB = 4;
/** 聊天室連線一個佔 0.125 GB，一樣換算成「開著幾小時」。 */
const ROOM_HOUR = 0.125 * 3600;
/** 官方價目（付費方案每月 5 美元內含的用量，與超過後每單位多少美元）；2026-12-24 照 developers.cloudflare.com 各產品的價目頁。 */
const PRICE = {
  base: 5,
  hostHour: { free: 25 / HOST_GIB, usd: 0.0000025 * 3600 * HOST_GIB }, // 開著的小時（25 GiB·小時）
  vcpu: { free: 375, usd: 0.00002 * 60 }, // vCPU·分鐘
  disk: { free: 200, usd: 0.00000007 * 3600 }, // GB·小時
  browser: { free: 10, usd: 0.09 }, // 小時
  requests: { free: 10e6, usd: 0.3 / 1e6 },
  cpu: { free: 500, usd: 0.0012 }, // 分鐘（3,000 萬毫秒、每 100 萬毫秒 0.02）
  doRequests: { free: 1e6, usd: 0.15 / 1e6 },
  doHour: { free: 400_000 / ROOM_HOUR, usd: (12.5 / 1e6) * ROOM_HOUR }, // 開著的小時（40 萬 GB·秒）
  queue: { free: 1e6, usd: 0.4 / 1e6 },
  neurons: { freePerDay: 10_000, usd: 0.011 / 1000 },
  r2: { free: 10, usd: 0.015 }, // GB·月（2027-03-15 起 0.0185）
  r2a: { free: 1e6, usd: 4.5 / 1e6 },
  r2b: { free: 10e6, usd: 0.36 / 1e6 },
  d1Read: { free: 25e9, usd: 0.001 / 1e6 },
  d1Write: { free: 50e6, usd: 1 / 1e6 },
  d1Size: { free: 5, usd: 0.75 },
  kvRead: { free: 10e6, usd: 0.5 / 1e6 },
  kvWrite: { free: 1e6, usd: 5 / 1e6 },
  email: { free: 3000, usd: 0.35 / 1000 },
  thumbs: 5000,
};
type Rate = { free: number; usd: number };

/** 這個帳單月：第一天、最後一天（UTC 日期；台灣時間早上 8 點換日）。 */
export function billPeriod(now: Date): CloudUsage["period"] & { start: Date } {
  const m = now.getUTCDate() >= BILL_DAY ? now.getUTCMonth() : now.getUTCMonth() - 1;
  const start = new Date(Date.UTC(now.getUTCFullYear(), m, BILL_DAY));
  const end = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, BILL_DAY);
  return { start, from: dayOf(start), to: dayOf(new Date(end - DAY)), nth: Math.floor((now.getTime() - start.getTime()) / DAY) + 1, total: Math.round((end - start.getTime()) / DAY) };
}

/** 每天的用量 → 每天多花的錢：累計超過免費額度之後才開始算。 */
export function overCost(days: string[], byDay: Map<string, number>, rate: Rate): Map<string, number> {
  let sum = 0;
  return new Map(
    days.map((d) => {
      const before = Math.max(0, sum - rate.free);
      sum += byDay.get(d) ?? 0;
      return [d, (Math.max(0, sum - rate.free) - before) * rate.usd];
    }),
  );
}
const total = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
/** 把查回來的列照日期加總（或取最大）。 */
function perDay(rows: Obj[], val: (r: Obj) => number, how: "sum" | "max" = "sum"): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) {
    const d = dim(r, "date");
    out.set(d, how === "sum" ? (out.get(d) ?? 0) + val(r) : Math.max(out.get(d) ?? 0, val(r)));
  }
  return out;
}
/** 同一天有好幾個資料庫／儲存桶：各取當天最大值再相加。 */
function sizePerDay(rows: Obj[], id: string, val: (r: Obj) => number): Map<string, number> {
  const each = new Map<string, number>();
  for (const r of rows) {
    const k = `${dim(r, "date")}|${dim(r, id)}`;
    each.set(k, Math.max(each.get(k) ?? 0, val(r)));
  }
  const out = new Map<string, number>();
  for (const [k, v] of each) out.set(k.slice(0, 10), (out.get(k.slice(0, 10)) ?? 0) + v);
  return out;
}
function parts(rows: Obj[], key: string, val: (r: Obj) => number, name: (k: string) => string, most = 6): { label: string; n: number }[] {
  const by = new Map<string, number>();
  for (const r of rows) {
    const l = name(dim(r, key));
    by.set(l, (by.get(l) ?? 0) + val(r));
  }
  return [...by].map(([label, n]) => ({ label, n })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, most);
}

const APPS: Record<string, string> = { learn: "行動大學", "hglobal-id": "會員中心", "hglobal-id-staging": "會員中心（測試站）", homework: "繳作業系統", "hglobal-join": "點餐系統", "learn-convert": "轉檔", "hglobal1985-site-recovery": "官網", "group-wheel": "分組轉盤", "learn-legal": "隱私權頁" };
const MODELS: [RegExp, string][] = [
  [/whisper/, "語音轉文字（逐字稿）"],
  [/llama-4-scout/, "圖片文字辨識"],
  [/llama-3\.2.*vision/, "照片情境辨識"],
  [/detr/, "挑封面（找畫面裡的人）"],
  [/bge/, "搜尋關聯"],
  [/gemma/, "EDM 資料整理"],
  [/llama-3\.3/, "關鍵字"],
];
const modelName = (id: string) => MODELS.find(([re]) => re.test(id))?.[1] ?? (id.split("/").pop() || "其他");
/** R2 的操作分兩種價錢：A＝寫入與列清單、B＝讀取；刪除不用錢。 */
const R2_B = /^(HeadBucket|HeadObject|GetObject|UsageSummary|GetBucket)/;
const R2_FREE = /^(Delete|Abort)/;

type Base = Pick<CloudItem, "key" | "group" | "icon" | "title" | "tech" | "what" | "link">;
const HOST: Base = { key: "host", group: "host", icon: "server-outline", title: "雲端伺服器主機", tech: "Containers（帳單上的 Container Memory／vCPU／Disk）", what: "轉檔：舊版 Office 檔轉封面、讀簡報文件每一頁的文字與插圖、從影片抽出聲音。沒有人用就自己關機。" };
const BROWSER: Base = { key: "browser", group: "host", icon: "browsers-outline", title: "雲端瀏覽器", tech: "Browser Run（Browser Rendering）", what: "擷取 YouTube 畫面當封面與短影音預覽圖、文件與簡報的封面、網頁連結的預覽圖、判斷 Canva 連結是影片還是簡報。" };
const SITE: Base = { key: "site", group: "host", icon: "globe-outline", title: "網站主程式", tech: "Workers", what: "每次打開 App、載入畫面和資料都會用到。行動大學、會員中心、繳作業、點餐共用同一份額度。" };
const ROOM: Base = { key: "room", group: "host", icon: "chatbubbles-outline", title: "聊天室即時連線", tech: "Durable Objects", what: "聊天訊息即時送達與未讀數、轉檔排隊。" };
const QUEUE: Base = { key: "queue", group: "host", icon: "list-outline", title: "背景工作排隊", tech: "Queues", what: "逐字稿、影片取得聲音、群發手機通知等在背景慢慢做的工作。" };
const AI: Base = { key: "ai", group: "ai", icon: "sparkles-outline", title: "Cloudflare AI 點數", tech: "Workers AI（帳單上的 Neurons）", what: "語音轉文字、圖片文字辨識、挑封面、搜尋關聯。", link: { path: "/admin/media-tr-settings", label: "逐字稿花費設定" } };
const CLAUDE: Base = { key: "claude", group: "ai", icon: "color-wand-outline", title: "Claude 額度", tech: "Anthropic", what: "逐字稿校稿、重點整理、關鍵字、EDM 辨識（「AI 中心」切到 Claude 時）。", link: { path: "/admin/ai-models", label: "AI 中心" } };
const FILES: Base = { key: "files", group: "store", icon: "folder-open-outline", title: "檔案儲存空間", tech: "R2", what: "音檔、封面、EDM、相簿照片、課表、雲端頻道與檔案下載的檔案。", link: { path: "/admin/storage", label: "儲存空間管理" } };
const DATA: Base = { key: "data", group: "store", icon: "server-outline", title: "資料庫", tech: "D1", what: "課程、報名、留言、聊天、會員資料等所有文字資料。" };
const CACHE: Base = { key: "cache", group: "store", icon: "flash-outline", title: "快速設定區", tech: "KV", what: "各 App 共用的設定，讓畫面開得比較快。" };
const THUMB: Base = { key: "thumb", group: "store", icon: "image-outline", title: "即時縮圖", tech: "Images（Unique Transformations）", what: "手機小螢幕的卡片縮圖。", link: { path: "/admin/thumbnails", label: "縮圖設定" } };
const EMAIL: Base = { key: "email", group: "other", icon: "mail-outline", title: "寄 Email", tech: "Email Sending", what: "報名結果、待辦、每日摘要、每月學習報告。", link: { path: "/admin/notice-delivery", label: "通知寄送設定" } };
const MUX: Base = { key: "mux", group: "other", icon: "videocam-outline", title: "影片播放流量", tech: "Mux", what: "放在 Mux 的課程影片被播放的分鐘數（YouTube、乾淨世界不算）。", link: { path: "/admin/stats", label: "統計分析" } };
const YT: Base = { key: "yt", group: "other", icon: "logo-youtube", title: "YouTube 取得聲音", tech: "RapidAPI", what: "把 YouTube 影片的聲音存下來做逐字稿與背景播放。", link: { path: "/admin/yt-audio", label: "YouTube 取得聲音" } };

const BILL = "每個帳單月（12 日起）";
const MONTH = "每月 1 日（台灣時間早上 8 點）";
const usdText = (n: number) => `${Number(n.toPrecision(3))} 美元`;

/** 組一項會加在 Cloudflare 帳單上的服務：每條額度給每天的量，自動算合計、花費與每日明細（畫圖用第一條）。 */
function billed(base: Base, days: string[], dayUnit: string, lines: { label: string; unit: string; over: string; byDay: Map<string, number>; rate: Rate; /** 顯示用的「已用」；不寫＝合計。 */ shown?: number }[], more: Partial<CloudItem> = {}): CloudItem {
  const costs = lines.map((l) => overCost(days, l.byDay, l.rate));
  const meters: CloudMeter[] = lines.map((l, i) => ({ label: l.label, unit: l.unit, over: l.over, limit: l.rate.free, used: l.shown ?? total(l.byDay), usd: total(costs[i]!) }));
  return {
    ...base, cycle: BILL, bill: "cloudflare", meters, dayUnit,
    usd: meters.reduce((a, m) => a + m.usd, 0),
    days: days.map((day) => ({ day, n: lines[0]!.byDay.get(day) ?? 0, usd: costs.reduce((a, c) => a + (c.get(day) ?? 0), 0) })),
    ...more,
  };
}
const failed = (base: Base, e: unknown, bill: CloudItem["bill"] = "cloudflare"): CloudItem => ({ ...base, cycle: BILL, bill, meters: [], usd: 0, days: [], dayUnit: "", error: e instanceof CfError ? e.message : "讀取失敗，請稍後再試" });

/** Cloudflare 的部分（主動提醒也用這一份）。 */
export async function cloudflareItems(env: Env, now = new Date()): Promise<CloudItem[]> {
  const { start } = billPeriod(now);
  const days: string[] = [];
  for (let t = start.getTime(); t <= now.getTime(); t += DAY) days.push(dayOf(new Date(t)));
  const acct = env.CF_ACCOUNT_ID?.trim();
  const ask = async (q: string): Promise<Obj> => {
    if (!env.CF_API_TOKEN?.trim() || !acct) throw new CfError("尚未設定 Cloudflare 讀取權杖（CF_API_TOKEN）");
    return gql(env, `query{viewer{accounts(filter:{accountTag:"${acct}"}){${q}}}}`, {});
  };
  const f = `filter:{datetime_geq:"${iso(start)}",datetime_leq:"${iso(now)}"}`;
  const group = async (bases: Base[], q: string, make: (a: Obj) => CloudItem[]): Promise<CloudItem[]> => {
    try {
      return make(await ask(q));
    } catch (e) {
      if (!(e instanceof CfError)) console.error("cloud usage", e instanceof Error ? e.message : "error");
      return bases.map((b) => failed(b, e));
    }
  };
  const monthStart = dayOf(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
  const out = await Promise.all([
    group(
      [HOST, BROWSER, SITE, AI],
      `ct:containersUsageAdaptiveGroups(limit:100,${f}){sum{allocatedMemory cpuTimeSec allocatedDisk} dimensions{date}}
       ${liveQuery(now)}
       br:browserRenderingBrowserTimeUsageAdaptiveGroups(limit:100,${f}){count sum{totalSessionDurationMs} dimensions{date}}
       w:workersInvocationsAdaptive(limit:5000,${f}){sum{requests cpuTimeUs} dimensions{date scriptName}}
       ai:aiInferenceAdaptiveGroups(limit:2000,${f}){sum{totalNeurons} dimensions{date modelId}}`,
      (a) => {
        const ct = arr(a.ct);
        const browser = perDay(arr(a.br), (r) => of(r, "sum", "totalSessionDurationMs") / 3600_000);
        const shots = arr(a.br).reduce((s, r) => s + num(r.count), 0);
        const w = arr(a.w);
        const ai = arr(a.ai);
        const neurons = perDay(ai, (r) => of(r, "sum", "totalNeurons"));
        const { freePerDay, usd } = PRICE.neurons;
        const paid = (d: string) => Math.max(0, (neurons.get(d) ?? 0) - freePerDay);
        const paidAll = days.reduce((s, d) => s + paid(d), 0);
        return [
          billed(
            HOST, days, "小時",
            [
              { label: "開著的時間", unit: "小時", over: `超過每小時 ${usdText(PRICE.hostHour.usd)}`, byDay: perDay(ct, (r) => of(r, "sum", "allocatedMemory") / GIB / 3600 / HOST_GIB), rate: PRICE.hostHour },
              { label: "運算時間", unit: "分鐘", over: `超過每 100 分鐘 ${usdText(PRICE.vcpu.usd * 100)}`, byDay: perDay(ct, (r) => of(r, "sum", "cpuTimeSec") / 60), rate: PRICE.vcpu },
              { label: "占用的硬碟", unit: "GB × 小時", over: `超過每 100 要 ${usdText(PRICE.disk.usd * 100)}`, byDay: perDay(ct, (r) => of(r, "sum", "allocatedDisk") / 1e9 / 3600), rate: PRICE.disk },
            ],
            { live: hostLive(arr(a.live), now) },
          ),
          billed(BROWSER, days, "小時", [{ label: "使用時間", unit: "小時", over: `超過每小時 ${usdText(PRICE.browser.usd)}`, byDay: browser, rate: PRICE.browser }], { note: `這個帳單月打開了 ${shots.toLocaleString("en-US")} 次。` }),
          billed(
            SITE, days, "次",
            [
              { label: "開啟與讀取次數", unit: "次", over: `超過每 100 萬次 ${usdText(PRICE.requests.usd * 1e6)}`, byDay: perDay(w, (r) => of(r, "sum", "requests")), rate: PRICE.requests },
              { label: "運算時間", unit: "分鐘", over: `超過每 100 分鐘 ${usdText(PRICE.cpu.usd * 100)}`, byDay: perDay(w, (r) => of(r, "sum", "cpuTimeUs") / 60e6), rate: PRICE.cpu },
            ],
            { parts: parts(w, "scriptName", (r) => of(r, "sum", "requests"), (k) => APPS[k] ?? "其他"), partUnit: "次" },
          ),
          {
            ...AI, cycle: "每天（台灣時間早上 8 點）", bill: "cloudflare", dayUnit: "點",
            meters: [{ label: "今天用掉的點數", unit: "點", used: neurons.get(dayOf(now)) ?? 0, limit: freePerDay, over: `超過每 1 萬點 ${usdText(usd * 10_000)}`, usd: paidAll * usd }],
            usd: paidAll * usd,
            days: days.map((day): CloudDay => ({ day, n: neurons.get(day) ?? 0, usd: paid(day) * usd })),
            parts: parts(ai, "modelId", (r) => of(r, "sum", "totalNeurons"), modelName), partUnit: "點",
          },
        ];
      },
    ),
    group(
      [FILES, DATA, CACHE],
      `rs:r2StorageAdaptiveGroups(limit:2000,${f}){max{payloadSize metadataSize} dimensions{date bucketName}}
       ro:r2OperationsAdaptiveGroups(limit:2000,${f}){sum{requests} dimensions{date actionType}}
       d1:d1AnalyticsAdaptiveGroups(limit:100,${f}){sum{rowsRead rowsWritten} dimensions{date}}
       ds:d1StorageAdaptiveGroups(limit:2000,${f}){max{databaseSizeBytes} dimensions{date databaseId}}
       kv:kvOperationsAdaptiveGroups(limit:500,${f}){sum{requests} dimensions{date actionType}}`,
      (a) => {
        const month = (m: Map<string, number>) => new Map([...m].map(([d, v]) => [d, v / 30])); // 儲存空間照「每天的大小 ÷ 30」累計成一個月
        const last = (m: Map<string, number>) => m.get([...m.keys()].sort().at(-1) ?? "") ?? 0;
        const files = sizePerDay(arr(a.rs), "bucketName", (r) => (of(r, "max", "payloadSize") + of(r, "max", "metadataSize")) / 1e9);
        const data = sizePerDay(arr(a.ds), "databaseId", (r) => of(r, "max", "databaseSizeBytes") / 1e9);
        const op = (want: (t: string) => boolean) => perDay(arr(a.ro).filter((r) => want(dim(r, "actionType"))), (r) => of(r, "sum", "requests"));
        const kv = (read: boolean) => perDay(arr(a.kv).filter((r) => (dim(r, "actionType") === "read") === read), (r) => of(r, "sum", "requests"));
        const now_ = last(files);
        const item = billed(
          FILES, days, "GB",
          [
            { label: "目前大小", unit: "GB", over: `超過每 GB 每月 ${usdText(PRICE.r2.usd)}`, byDay: month(files), rate: PRICE.r2, shown: now_ },
            { label: "寫入與列清單", unit: "次", over: `超過每 100 萬次 ${usdText(PRICE.r2a.usd * 1e6)}`, byDay: op((t) => !R2_B.test(t) && !R2_FREE.test(t)), rate: PRICE.r2a },
            { label: "讀取", unit: "次", over: `超過每 100 萬次 ${usdText(PRICE.r2b.usd * 1e6)}`, byDay: op((t) => R2_B.test(t)), rate: PRICE.r2b },
          ],
          now_ > PRICE.r2.free ? { note: `空間照整個帳單月的平均計費：照現在的大小，一個月約 ${usdText((now_ - PRICE.r2.free) * PRICE.r2.usd)}。` } : {},
        );
        return [
          { ...item, days: item.days.map((d) => ({ ...d, n: files.get(d.day) ?? 0 })) },
          billed(DATA, days, "列", [
            { label: "讀取的資料列", unit: "列", over: `超過每 10 億列 ${usdText(PRICE.d1Read.usd * 1e9)}`, byDay: perDay(arr(a.d1), (r) => of(r, "sum", "rowsRead")), rate: PRICE.d1Read },
            { label: "寫入的資料列", unit: "列", over: `超過每 100 萬列 ${usdText(PRICE.d1Write.usd * 1e6)}`, byDay: perDay(arr(a.d1), (r) => of(r, "sum", "rowsWritten")), rate: PRICE.d1Write },
            { label: "目前大小", unit: "GB", over: `超過每 GB 每月 ${usdText(PRICE.d1Size.usd)}`, byDay: month(data), rate: PRICE.d1Size, shown: last(data) },
          ]),
          billed(CACHE, days, "次", [
            { label: "讀取", unit: "次", over: `超過每 100 萬次 ${usdText(PRICE.kvRead.usd * 1e6)}`, byDay: kv(true), rate: PRICE.kvRead },
            { label: "寫入", unit: "次", over: `超過每 100 萬次 ${usdText(PRICE.kvWrite.usd * 1e6)}`, byDay: kv(false), rate: PRICE.kvWrite },
          ]),
        ];
      },
    ),
    group(
      [ROOM, QUEUE, THUMB, EMAIL],
      `doi:durableObjectsInvocationsAdaptiveGroups(limit:100,${f}){sum{requests} dimensions{date}}
       dop:durableObjectsPeriodicGroups(limit:100,${f}){sum{duration} dimensions{date}}
       qu:queueMessageOperationsAdaptiveGroups(limit:100,${f}){sum{billableOperations} dimensions{date}}
       em:emailSendingAdaptiveGroups(limit:200,${f.replace("}", ",isLastEvent:1}")}){count dimensions{date}}
       iu:imagesUniqueTransformationsAccumulatedSinceStartOfMonth(limit:40,filter:{date_geq:"${monthStart}",date_leq:"${dayOf(now)}"}){transformations date}`,
      (a) => {
        const acc = arr(a.iu).map((r) => ({ day: String(r.date), n: num(r.transformations) })).sort((x, y) => x.day.localeCompare(y.day));
        return [
          billed(ROOM, days, "次", [
            { label: "收送次數", unit: "次", over: `超過每 100 萬次 ${usdText(PRICE.doRequests.usd * 1e6)}`, byDay: perDay(arr(a.doi), (r) => of(r, "sum", "requests")), rate: PRICE.doRequests },
            { label: "開著的時間", unit: "小時", over: `超過每 100 小時 ${usdText(PRICE.doHour.usd * 100)}`, byDay: perDay(arr(a.dop), (r) => of(r, "sum", "duration") / ROOM_HOUR), rate: PRICE.doHour },
          ]),
          billed(QUEUE, days, "次", [{ label: "處理次數", unit: "次", over: `超過每 100 萬次 ${usdText(PRICE.queue.usd * 1e6)}`, byDay: perDay(arr(a.qu), (r) => of(r, "sum", "billableOperations")), rate: PRICE.queue }]),
          {
            ...THUMB, cycle: MONTH, bill: "free", dayUnit: "張", usd: 0,
            meters: [{ label: "這個月產生的縮圖", unit: "張", used: acc.at(-1)?.n ?? 0, limit: PRICE.thumbs, over: "超過不會收費，新的縮圖可能改成直接顯示原圖", usd: 0 }],
            note: "這是 Cloudflare 算的張數，包含上傳照片時的壓縮轉檔，所以會比「縮圖設定」頁的數字多。",
            days: acc.map((x, i) => ({ day: x.day, n: Math.max(0, x.n - (acc[i - 1]?.n ?? 0)), usd: 0 })),
          },
          billed(EMAIL, days, "封", [{ label: "寄出的信", unit: "封", over: `超過每 1,000 封 ${usdText(PRICE.email.usd * 1000)}`, byDay: perDay(arr(a.em), (r) => num(r.count)), rate: PRICE.email }]),
        ];
      },
    ),
  ]);
  return out.flat();
}

/** 雲端伺服器主機最近 6 小時每一分鐘有沒有開著。 */
const liveQuery = (now: Date) => `live:containersUsageAdaptiveGroups(limit:1000,filter:{datetimeMinute_geq:"${iso(new Date(now.getTime() - 6 * 3600_000))}"}){sum{allocatedMemory} dimensions{datetimeMinute}}`;
function hostLive(rows: Obj[], now: Date): { text: string; warn: boolean } {
  const on = (h: number) => {
    const since = iso(new Date(now.getTime() - h * 3600_000));
    return Math.round(rows.filter((r) => dim(r, "datetimeMinute") >= since).reduce((s, r) => s + of(r, "sum", "allocatedMemory"), 0) / (HOST_GIB * GIB * 60));
  };
  const [one, six] = [on(1), on(6)];
  const warn = six >= 340 && one >= 50; // 用量資料晚幾分鐘，不要求剛好 60 分鐘
  return { warn, text: warn ? "最近 6 小時一直開著沒有關機，正在計費" : one ? `最近 1 小時開了 ${Math.min(60, one)} 分鐘` : "現在沒有開著，不計費" };
}

/** 自己記帳的、別家的額度。 */
async function otherItems(env: Env, db: D1Database, now: Date): Promise<CloudItem[]> {
  const safe = async (base: Base, bill: CloudItem["bill"], run: () => Promise<Omit<CloudItem, keyof Base | "bill" | "usd">>): Promise<CloudItem> => {
    try {
      return { ...base, bill, usd: 0, ...(await run()) };
    } catch (e) {
      console.error("cloud usage", base.key, e instanceof Error ? e.message : "error");
      return failed(base, e, bill);
    }
  };
  return Promise.all([
    safe(CLAUDE, "credit", async () => {
      const { CLAUDE_FREE_USD, monthSpentMicro, totalSpentMicro } = await import("../ai-models.ts");
      const [all, month] = await Promise.all([totalSpentMicro(db), monthSpentMicro(db)]);
      return { cycle: "不會重新計算（一筆總額）", dayUnit: "", days: [], meters: [{ label: "已用掉的額度", unit: "美元", used: all / 1e6, limit: CLAUDE_FREE_USD, over: "用完會自動改用 Cloudflare 免費模型", usd: 0 }], note: `這個月用了約 ${(month / 1e6).toFixed(2)} 美元，從 Claude 帳戶的額度扣，不在 Cloudflare 帳單裡。` };
    }),
    safe(MUX, "credit", async () => {
      const { deliveryUsage, FREE_DELIVERY_MINUTES, whyFailed } = await import("../mux-stats.ts");
      if (!env.MUX_TOKEN_ID?.trim() || !env.MUX_TOKEN_SECRET?.trim()) throw new CfError("尚未設定 Mux API 存取權杖");
      const rows = await deliveryUsage(env, new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), now).catch((e) => {
        throw new CfError(whyFailed(e));
      });
      return { cycle: MONTH, dayUnit: "", days: [], meters: [{ label: "這個月播放", unit: "分鐘", used: rows.reduce((s, r) => s + num(r.delivered_seconds), 0) / 60, limit: FREE_DELIVERY_MINUTES, over: "超過的部分由 Mux 另外計費", usd: 0 }], note: "Mux 的資料大約晚半天。" };
    }),
    safe(YT, "free", async () => {
      const [{ providersNow }, { loadConfig }] = await Promise.all([import("./locker-transcribe.ts"), import("../ui-config.ts")]);
      const [all, cfg] = await Promise.all([providersNow(db), loadConfig(db)]);
      const only = cfg.app.ytAudio.only;
      return {
        cycle: "每月 1 日", dayUnit: "", days: [],
        meters: all.filter((x) => !only || x.p.id === only).map((x) => ({ label: ytProviderLabel(x.p.id), unit: x.p.free.unit, used: x.used, limit: x.p.free.limit || null, over: x.p.free.limit ? "用完就休息，不會收費" : "沒有次數限制", usd: 0 })),
      };
    }),
  ]);
}

let memo: { at: number; data: CloudUsage } | null = null;
export async function cloudUsage(env: Env, db: D1Database, now = new Date(), fresh = false): Promise<CloudUsage> {
  if (!fresh && memo && now.getTime() - memo.at < 60_000 && now.getTime() >= memo.at) return memo.data;
  const [cf, other] = await Promise.all([cloudflareItems(env, now), otherItems(env, db, now)]);
  const { from, to, nth, total: n } = billPeriod(now);
  const items = [...cf, ...other];
  const data: CloudUsage = { generatedAt: now.toISOString(), period: { from, to, nth, total: n }, baseUsd: PRICE.base, usd: items.reduce((s, i) => s + i.usd, 0), items };
  if (!items.some((i) => i.error)) memo = { at: now.getTime(), data };
  return data;
}

/** 已經跟杜杜龍說過的（2026-12-24 回報過轉檔伺服器關不掉、12/22 整批轉文字），不再通知一次。 */
const TOLD = new Set(["2026-12-12:host", "2026-12-12:ai", "2026-12-12:total:5"]);
const ready = (env: Env) => !!env.CF_API_TOKEN?.trim() && !!env.CF_ACCOUNT_ID?.trim();
/** 「主動提醒」用（杜杜龍 2026-12-24「不可以在我不知情時產生費用」）：哪一項開始收費（每個帳單月每一項一次）、合計每多 5 美元一次。 */
export async function cloudCostHits(env: Env, now: Date): Promise<{ k: string; label: string }[]> {
  if (!ready(env)) return [];
  const items = await cloudflareItems(env, now);
  const bad = items.find((i) => i.error);
  if (bad) throw new Error(bad.error);
  const { from } = billPeriod(now);
  const sum = items.reduce((s, i) => s + i.usd, 0);
  const hits = items.filter((i) => i.usd >= 0.1).map((i) => ({ k: `${from}:${i.key}`, label: `${i.title}超過免費額度，這個帳單月約 ${i.usd.toFixed(2)} 美元` }));
  // 一次跨過好幾個 5 美元時，只有最後一筆寫字
  for (let s = 5; s <= sum; s += 5) hits.push({ k: `${from}:total:${s}`, label: s + 5 > sum ? `Cloudflare 這個帳單月合計多花約 ${sum.toFixed(2)} 美元` : "" });
  return hits.filter((h) => !TOLD.has(h.k));
}
/** 「主動提醒」用：雲端伺服器主機連續 6 小時沒關機（2026-12-20～24 發生過一次，每天多花約 1 美元）。 */
export async function hostStuckHits(env: Env, now: Date): Promise<{ k: string; label: string }[]> {
  if (!ready(env)) return [];
  const r = await gql(env, `query{viewer{accounts(filter:{accountTag:"${env.CF_ACCOUNT_ID!.trim()}"}){${liveQuery(now)}}}}`, {});
  const live = hostLive(arr(r.live), now);
  return live.warn ? [{ k: "stuck", label: live.text }] : [];
}
