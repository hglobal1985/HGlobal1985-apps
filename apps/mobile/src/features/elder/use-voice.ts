import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

type Rec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onsoundstart: (() => void) | null;
  onsoundend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

/** iPhone／iPad（含偽裝成 Mac 的 iPad）。 */
const isIOS = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && (navigator.maxTouchPoints ?? 0) > 1));
/** 從 Safari「加入主畫面」打開的網頁 App。 */
const standalone = () => typeof window !== "undefined" && ((navigator as unknown as { standalone?: boolean }).standalone === true || !!window.matchMedia?.("(display-mode: standalone)").matches);

function recognizer(): (new () => Rec) | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  // iPhone 加到主畫面的網頁 App（杜杜龍 2026-12-12 回報：按語音搜尋整個當機動不了）：這個環境的語音辨識一啟動就結束或沒反應，
  // 當作不支援，改用鍵盤上的麥克風（iPhone 鍵盤的聽寫很好用）。Safari 分頁裡照常用語音辨識。
  if (isIOS() && standalone()) return null;
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** 音波條數。 */
export const WAVE_BARS = 9;
const QUIET = Array.from({ length: WAVE_BARS }, () => 0.08);

/**
 * Android 的 Chrome 語音辨識用系統麥克風，同時再開一個麥克風來量音量可能讓辨識失敗，
 * 所以 Android 不量真實音量，改成「有聽到聲音」時跳動的擬真音波（瀏覽器的 onsoundstart／onsoundend）。
 */
const canMeter = () => Platform.OS === "web" && typeof navigator !== "undefined" && !/android/i.test(navigator.userAgent) && !!navigator.mediaDevices?.getUserMedia && typeof window !== "undefined" && !!((window as unknown as { AudioContext?: unknown }).AudioContext ?? (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext);

/**
 * 用說的找課程（至尊模式，杜杜龍 2026-11-24）：網頁版用瀏覽器內建的語音辨識（中文・台灣）。
 * 說話時 levels＝每條音波的高度（0～1），跟著麥克風的聲音大小即時跳動（杜杜龍 2026-11-24：偵測到聲音要有音波高低動態）。
 * 不支援的瀏覽器（或 App）回傳 supported=false，畫面改成提示「按鍵盤上的麥克風說話」。
 */
export function useVoice(onText: (text: string, final: boolean) => void, opts?: { noMeter?: boolean; deferMs?: number; silenceMs?: number; onFail?: () => void; /** 一句話定稿（isFinal）後 0.8 秒沒有新字就結束（搜尋用，杜杜龍 2026-12-13：念完要自己關，不必手動按停止）。 */ endOnFinal?: boolean }) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [levels, setLevels] = useState<number[]>(QUIET);
  const rec = useRef<Rec | null>(null);
  const cb = useRef(onText);
  cb.current = onText;
  const meter = useRef<{ stop: () => void } | null>(null);
  const supported = !!recognizer();

  const stopMeter = useCallback(() => {
    meter.current?.stop();
    meter.current = null;
    setLevels(QUIET);
  }, []);

  /** 真實音量：麥克風 → 頻譜分析，每 50 毫秒更新一次音波高度。 */
  const startRealMeter = useCallback(async () => {
    let raf = 0;
    let stopped = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    meter.current = {
      stop: () => {
        stopped = true;
        cancelAnimationFrame(raf);
        stream?.getTracks().forEach((t) => t.stop());
        void ctx?.close().catch(() => undefined);
      },
    };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (stopped) return void stream.getTracks().forEach((t) => t.stop());
      const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      an.smoothingTimeConstant = 0.6;
      ctx.createMediaStreamSource(stream).connect(an);
      const bins = new Uint8Array(an.frequencyBinCount);
      let last = 0;
      const tick = (t: number) => {
        if (stopped) return;
        raf = requestAnimationFrame(tick);
        if (t - last < 50) return;
        last = t;
        an.getByteFrequencyData(bins);
        // 人聲大約在前 40 個頻帶（約 0～7kHz），分成幾段取平均；中間的條比較高，看起來像音波。
        const n = WAVE_BARS;
        const usable = Math.min(40, bins.length);
        const per = Math.max(1, Math.floor(usable / n));
        const raw = Array.from({ length: n }, (_, i) => {
          let sum = 0;
          for (let j = 0; j < per; j++) sum += bins[i * per + j] ?? 0;
          return sum / per / 255;
        });
        // 低頻在中間、往兩邊遞減（對稱排列）。
        const order = Array.from({ length: n }, (_, i) => Math.abs(i - (n - 1) / 2));
        const sorted = [...raw].sort((a, b) => b - a);
        const rank = [...order].map((d, i) => ({ d, i })).sort((a, b) => a.d - b.d);
        const out = new Array<number>(n);
        rank.forEach((r, k) => (out[r.i] = Math.max(0.08, Math.min(1, (sorted[k] ?? 0) * 1.8))));
        setLevels(out);
      };
      raf = requestAnimationFrame(tick);
    } catch {
      // 量不到（沒給權限、瀏覽器不准同時用兩次麥克風）：改用擬真音波。
      if (!stopped) startFakeMeter();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 擬真音波：有聽到聲音時隨機跳動，沒聲音時趴平。 */
  const sound = useRef(false);
  const startFakeMeter = useCallback(() => {
    meter.current?.stop();
    const t = setInterval(() => setLevels(sound.current ? Array.from({ length: WAVE_BARS }, (_, i) => 0.25 + Math.random() * (0.75 - Math.abs(i - (WAVE_BARS - 1) / 2) * 0.1)) : QUIET), 110);
    meter.current = { stop: () => clearInterval(t) };
  }, []);

  useEffect(() => () => (rec.current?.abort(), meter.current?.stop()), []);

  /** 說完停多久才自動結束（杜杜龍 2026-11-25：不要太快偵測結束就送出）：開始說話後停 4 秒；一直沒開口則等 12 秒。 */
  const SILENCE_MS = 4000;
  const NO_SPEECH_MS = 12000;
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef(false);
  const lastText = useRef(""); // 這一輪還沒定稿的字（重連時併入 heard）
  const finals = useRef(""); // 這一輪已定稿的字（重連時併入 heard）
  const heard = useRef(""); // 瀏覽器中途自己斷線重連時，前面聽到的字要保留

  const start = useCallback(() => {
    const R = recognizer();
    if (!R) return false;
    rec.current?.abort();
    if (idle.current) clearTimeout(idle.current);
    heard.current = "";
    finals.current = "";
    lastText.current = "";
    running.current = true;
    let spoke = false;
    let quickEnds = 0; // 啟動後不到 1.5 秒就被瀏覽器結束的次數：連續 2 次就放棄（避免「啟動→結束→再啟動」無限循環把畫面卡死）
    let relaunches = 0;
    const finish = () => {
      running.current = false;
      if (idle.current) clearTimeout(idle.current);
      rec.current?.stop();
    };
    const arm = (ms?: number) => {
      if (idle.current) clearTimeout(idle.current);
      idle.current = setTimeout(finish, ms ?? (spoke ? (opts?.silenceMs ?? SILENCE_MS) : Math.max(NO_SPEECH_MS, opts?.silenceMs ?? 0)));
    };
    let gotText = false; // 已經辨識出字：之後只有「新的字」才延長，背景雜音（onsoundstart）不再延長
    const launch = (): boolean => {
      const r = new R();
      const startedAt = Date.now();
      r.lang = "zh-TW";
      r.interimResults = true;
      r.continuous = true; // 連續聽，不因為短暫停頓就結束
      r.onresult = (e) => {
        // 依 resultIndex 累積（杜杜龍 2026-12-06：停頓一秒後再念的字不見）：已定稿（isFinal）的段落永遠累加進 finals，
        // 還在辨識中的（interim）只放在最後面；Android 停頓後常把結果清單重置，只看 results 全部串起來會蓋掉前面或漏掉後面。
        let interim = "";
        let anyFinal = false;
        const fromIdx = (e as { resultIndex?: number }).resultIndex ?? 0;
        for (let i = fromIdx; i < e.results.length; i++) {
          const res = e.results[i]!;
          const t = res[0]?.transcript ?? "";
          if (res.isFinal) {
            finals.current += t;
            anyFinal = true;
          } else interim += t;
        }
        lastText.current = interim; // 沒定稿的在斷線重連時也要保留
        const all = (heard.current + finals.current + interim).replace(/[。．.！!？?，,]+$/g, "").trim();
        if (all) spoke = gotText = true;
        // 每聽到新的字就重新計時；搜尋（endOnFinal）在這句定稿、後面沒有還在辨識的字時，0.8 秒內沒新字就自動結束。
        arm(opts?.endOnFinal && anyFinal && !interim ? 800 : undefined);
        cb.current(all, anyFinal && !running.current);
      };
      r.onsoundstart = () => {
        sound.current = true;
        if (gotText) return; // 已經有字了：雜音不延長，靠「新的字」計時，念完才會自己停
        spoke = true;
        arm();
      };
      r.onsoundend = () => (sound.current = false);
      r.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          running.current = false;
          setError("請允許使用麥克風，才能用說的找課程。");
        } else if (e.error === "no-speech") {
          if (!running.current) setError("沒有聽到聲音，請再按一次麥克風。");
        } else running.current = false; // 其他錯誤（麥克風被占用、網路、中斷…）：不再自動重連，直接結束
      };
      r.onend = () => {
        // 還沒到自己設的結束時間、瀏覽器卻先斷了：接著重新聽（Android 常這樣），把已聽到的字留著。
        quickEnds = Date.now() - startedAt < 1500 ? quickEnds + 1 : 0;
        if (running.current && rec.current === r && quickEnds < 2 && relaunches < 30) {
          relaunches++;
          heard.current = (heard.current + finals.current + lastText.current).trim();
          lastText.current = "";
          finals.current = "";
          try {
            if (launch()) return;
          } catch {
            /* 重連失敗就結束 */
          }
        }
        if (rec.current === r || !rec.current) {
          running.current = false;
          if (idle.current) clearTimeout(idle.current);
          setListening(false);
          sound.current = false;
          stopMeter();
          if (quickEnds >= 2 && !spoke) opts?.onFail?.(); // 語音辨識一直立刻結束（這台裝置不能用）：改用鍵盤上的麥克風
        }
      };
      try {
        r.start();
        rec.current = r;
        return true;
      } catch {
        return false;
      }
    };
    setError(null);
    setListening(true);
    const go = (): boolean => {
      if (!launch()) {
        running.current = false;
        setListening(false);
        return false;
      }
      arm();
      if (opts?.noMeter) return true; // 呼叫端自己畫音波動畫（不跟著音量），不必量音量、也不會一直重繪畫面
      if (canMeter()) void startRealMeter();
      else startFakeMeter();
      return true;
    };
    if (opts?.deferMs && !isIOS()) {
      // iPhone 一定要在按下的那一瞬間啟動語音辨識（延後啟動會被擋下），所以 iPhone 不延後。
      // 手機（Android）啟動語音辨識會卡住主畫面 1～2 秒：先讓畫面立刻顯示「聽的狀態」與動畫，等動畫放完再啟動辨識（杜杜龍 2026-12-06）。
      setTimeout(() => {
        if (running.current && !go()) opts.onFail?.();
      }, opts.deferMs);
      return true;
    }
    return go();
  }, [startRealMeter, startFakeMeter, stopMeter, opts?.noMeter, opts?.deferMs, opts?.silenceMs, opts?.onFail, opts?.endOnFinal]);
  const stop = useCallback(() => {
    running.current = false;
    if (idle.current) clearTimeout(idle.current);
    rec.current?.stop();
    setListening(false);
    stopMeter();
  }, [stopMeter]);
  return { supported, listening, error, levels, start, stop };
}
