/** 只在預覽版：手機播不播得出 Opus（杜杜龍 2027-01-02）。測完就拿掉，不併進正式版。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { notFound } from "../../kernel/http.ts";
import { sendFile } from "../media/range.ts";

const LIST = [
  { file: "t.opus", name: "甲　Opus（一般的包裝）", type: 'audio/ogg; codecs="opus"' },
  { file: "t-opus.m4a", name: "乙　Opus（MP4 包裝）", type: 'audio/mp4; codecs="opus"' },
  { file: "t.webm", name: "丙　Opus（WebM 包裝）", type: 'audio/webm; codecs="opus"' },
  { file: "t.caf", name: "丁　Opus（蘋果的包裝）", type: 'audio/x-caf; codecs="opus"' },
  { file: "t-aac.m4a", name: "戊　M4A 48（對照，一定要能播）", type: 'audio/mp4; codecs="mp4a.40.2"' },
];
const only = (c: Ctx): void => void (c.env.PREVIEW === "1" || notFound("這一頁"));
export async function testFile(c: Ctx): Promise<Response> {
  only(c);
  const x = LIST.find((l) => l.file === c.q("f")) ?? notFound("這個檔案");
  return (await sendFile(c, `test/opus-20270102/${x.file}`, { "cache-control": "no-store" })) ?? notFound("這個檔案");
}
export function testPage(c: Ctx): Response {
  only(c);
  return new Response(PAGE.replace("LIST_JSON", JSON.stringify(LIST)), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
const PAGE = `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>聲音播放測試</title>
<style>body{font:18px/1.6 system-ui,sans-serif;margin:0;padding:20px 16px 60px;background:#f2f3ef;color:#1c241f}h1{font-size:26px;margin:0 0 4px}h2{font-size:20px;margin:28px 0 4px}p{margin:0 0 12px}
button{font:inherit;font-weight:700;width:100%;min-height:52px;border:0;border-radius:14px;background:#24563a;color:#fff;margin:6px 0}button.b{background:#fff;color:#24563a;border:1px solid #b9c6bd}button:disabled{opacity:.5}
.c{background:#fff;border-radius:16px;padding:12px 16px;margin:10px 0}.n{font-weight:700}.ok{color:#1f7a3f}.no{color:#b3261e}.s{font-size:16px;color:#4c5851;word-break:break-word}</style>
<h1>聲音播放測試</h1><p>把聲音打開，按下面的按鈕，大約一分鐘測完。會先聽到慢的低音，再跳到快的高音。</p>
<button id="all">開始測試</button><div id="list"></div>
<h2>關螢幕測試</h2><p>選一種，聽到聲音後把手機螢幕關掉，等 20 秒再打開。</p><div id="lock"></div><p id="locked" class="n"></p>
<h2>測完</h2><p>整頁截圖傳給我就可以。</p><p class="s" id="ua"></p>
<script>
const LIST=LIST_JSON,$=i=>document.getElementById(i),a=document.createElement("audio");a.preload="auto";document.body.append(a);$("ua").textContent=navigator.userAgent;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
LIST.forEach((x,i)=>{const d=document.createElement("div");d.className="c";d.innerHTML='<div class="n">'+x.name+'</div><div class="s" id="r'+i+'">還沒測</div>';$("list").append(d);const b=document.createElement("button");b.className="b";b.textContent=x.name;b.onclick=()=>lock(x);$("lock").append(b)});
const src=x=>location.pathname+"/file?f="+x.file;
const until=async(f,ms)=>{const t=Date.now();while(Date.now()-t<ms){if(a.error)throw Error("播不出來（代碼 "+a.error.code+"）");if(f())return Date.now()-t;await wait(50)}throw Error("等太久沒有聲音")};
const start=async()=>{try{await a.play()}catch(e){if(e.name==="NotAllowedError")throw Error("手機擋住自動播放，再按一次");if(e.name!=="AbortError")throw Error("播不出來（"+e.name+"）")}};
async function one(x){a.src=src(x);const t=Date.now();await start();await until(()=>a.currentTime>0.3,15000);const first=Date.now()-t;await wait(1500);
 const long=a.duration;a.currentTime=1805;const u=Date.now();await until(()=>!a.seeking&&a.currentTime>1805.5,20000);const jump=Date.now()-u;await wait(1500);const at=a.currentTime;a.pause();
 return{first,jump,long,good:Math.abs(long-3600)<5&&at>1805&&at<1830}}
$("all").onclick=async()=>{$("all").disabled=true;for(let i=0;i<LIST.length;i++){const e=$("r"+i);e.className="s";e.textContent="測試中…";try{const r=await one(LIST[i]);e.className="s "+(r.good?"ok":"no");e.textContent=(r.good?"✔ 可以播":"播得出來，但長度或跳轉不對")+"；"+(r.first/1000).toFixed(1)+" 秒出聲，跳到一半 "+(r.jump/1000).toFixed(1)+" 秒，長度 "+(isFinite(r.long)?Math.round(r.long/60)+" 分鐘":"讀不到")}catch(q){e.className="s no";e.textContent="✘ "+q.message}a.pause()}$("all").disabled=false;$("all").textContent="再測一次"};
let hid=0,from=0,now=null;
async function lock(x){now=x;$("locked").textContent="準備中…";a.src=src(x);try{await start();await until(()=>a.currentTime>0.3,15000);$("locked").textContent="播放中，現在關掉螢幕 20 秒"}catch(e){$("locked").textContent=x.name+"：✘ "+e.message;now=null}}
document.addEventListener("visibilitychange",()=>{if(!now)return;if(document.hidden){hid=Date.now();from=a.currentTime}else if(hid){const s=(Date.now()-hid)/1000,p=a.currentTime-from;$("locked").textContent=now.name+"：關了 "+Math.round(s)+" 秒，播了 "+Math.round(p)+" 秒 "+(p>s-3?"✔ 關螢幕也能聽":"✘ 關螢幕會停");a.pause();hid=0}});
</script></html>`;
