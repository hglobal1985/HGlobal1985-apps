/**
 * 「加入主畫面」教學插圖（杜杜龍 2026-12-15 選定：輪播形式＋時間軸內容）。網頁版；iOS／Android App 不會顯示教學（install-illustrations.tsx 回 null）。
 * 插圖依 iOS 26 Safari 真實畫面簡化：iPad 分享鈕在網址列右邊；iPhone 在右下角「⋯」→「分享」；分享面板往下滑「加入主畫面」；右上角「加入」；主畫面出現圖示。
 * 網址與 App 圖示取自目前網站（location.host、/apple-touch-icon.png），行動大學與繳作業系統共用。
 */
export type InstallIllKind = "ipad-bar" | "iphone-bar" | "iphone-menu" | "share" | "add" | "home";

const W = 330;
const FONT = `font-family="-apple-system,'PingFang TC','Noto Sans TC',sans-serif"`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const ring = (x: number, y: number, r = 19) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#ff3b30" stroke-width="3"/><circle cx="${x}" cy="${y}" r="${r + 7}" fill="none" stroke="#ff3b30" stroke-width="1.5" opacity=".45"/>`;
const finger = (x: number, y: number) =>
  `<g transform="translate(${x},${y})"><path d="M0 0 c0-6 9-6 9 0 v14 c0-5 8-5 8 0 v3 c0-5 8-5 8 0 v3 c0-5 8-5 8 0 v14 c0 10-6 18-16 18 h-6 c-6 0-9-3-12-8 l-9-14 c-3-5 3-9 7-5 l3 4z" fill="#fff" stroke="#333" stroke-width="1.6" stroke-linejoin="round"/></g>`;
const shareIco = (x: number, y: number) =>
  `<g transform="translate(${x},${y})" fill="none" stroke="#1c1c1e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M-6 -2 h-3 v14 h18 v-14 h-3"/><path d="M0 4 v-15 M-5 -6 l5 -5 l5 5"/></g>`;
const plusSq = (x: number, y: number) =>
  `<g transform="translate(${x},${y})" fill="none" stroke="#1c1c1e" stroke-width="2" stroke-linecap="round"><rect x="-10" y="-10" width="20" height="20" rx="5"/><path d="M0 -5 v10 M-5 0 h10"/></g>`;

function art(kind: InstallIllKind, host: string, name: string, icon: string): [number, string] {
  const w = W;
  const h = esc(host);
  const n = esc(name);
  switch (kind) {
    case "ipad-bar":
      return [120, `<rect width="${w}" height="120" fill="#fbf8ef"/><rect y="62" width="${w}" height="58" fill="#e9ece9"/><text x="16" y="96" font-size="13" fill="#9aa59f">${n}</text>
<circle cx="24" cy="32" r="17" fill="#fff" stroke="#e5e5ea"/><rect x="16" y="25" width="16" height="13" rx="3" fill="none" stroke="#1c1c1e" stroke-width="1.8"/><path d="M21 25v13" stroke="#1c1c1e" stroke-width="1.8"/>
<circle cx="62" cy="32" r="17" fill="#fff" stroke="#e5e5ea"/><path d="M65 25l-7 7 7 7" fill="none" stroke="#1c1c1e" stroke-width="2.2" stroke-linecap="round"/>
<rect x="88" y="15" width="${w - 200}" height="34" rx="17" fill="#fff" stroke="#e5e5ea"/><text x="${88 + (w - 200) / 2}" y="36" font-size="10.5" text-anchor="middle" fill="#1c1c1e" font-weight="600">${h}</text>
<rect x="${w - 104}" y="15" width="96" height="34" rx="17" fill="#fff" stroke="#e5e5ea"/>${shareIco(w - 82, 33)}<path d="M${w - 56} 32h14M${w - 49} 25v14" stroke="#1c1c1e" stroke-width="2"/><rect x="${w - 31}" y="25" width="13" height="13" rx="3" fill="none" stroke="#1c1c1e" stroke-width="1.8"/>
${ring(w - 82, 31)}${finger(w - 86, 44)}`];
    case "iphone-bar":
      return [150, `<rect width="${w}" height="150" fill="#e9ece9"/><text x="16" y="30" font-size="13" fill="#9aa59f">${n}</text><rect y="92" width="${w}" height="58" fill="#fbf8ef"/>
<circle cx="30" cy="114" r="18" fill="#fff" stroke="#e5e5ea"/><path d="M33 107l-7 7 7 7" fill="none" stroke="#1c1c1e" stroke-width="2.2" stroke-linecap="round"/>
<rect x="56" y="96" width="${w - 120}" height="36" rx="18" fill="#fff" stroke="#e5e5ea"/><text x="${56 + (w - 120) / 2}" y="119" font-size="12" text-anchor="middle" font-weight="600" fill="#1c1c1e">${h}</text>
<circle cx="${w - 32}" cy="114" r="18" fill="#fff" stroke="#e5e5ea"/><g fill="#1c1c1e"><circle cx="${w - 40}" cy="114" r="2.3"/><circle cx="${w - 32}" cy="114" r="2.3"/><circle cx="${w - 24}" cy="114" r="2.3"/></g>
${ring(w - 32, 114)}${finger(w - 36, 126)}`];
    case "iphone-menu": {
      const rows = (["分享", "加入書籤", "加入閱讀列表", "在頁面中尋找"] as const)
        .map((t, i) => `<text x="${w - 192}" y="${46 + i * 40}" font-size="15" fill="#1c1c1e"${i ? "" : ` font-weight="700"`}>${t}</text>${i ? `<line x1="${w - 198}" x2="${w - 12}" y1="${22 + i * 40}" y2="${22 + i * 40}" stroke="#ececf0"/>` : ""}`)
        .join("");
      return [190, `<rect width="${w}" height="190" fill="#d9dcda"/><rect x="${w - 210}" y="10" width="198" height="170" rx="18" fill="#fff"/>${rows}
${shareIco(w - 36, 42)}<path d="M${w - 42} 74v16l6-4 6 4v-16z" fill="none" stroke="#1c1c1e" stroke-width="1.8"/>
${ring(w - 36, 38)}<rect x="${w - 206}" y="18" width="190" height="38" rx="10" fill="none" stroke="#ff3b30" stroke-width="2.5"/>`];
    }
    case "share": {
      const apps = (["LINE", "AirDrop", "訊息", "郵件", "更多"] as const)
        .map((t, i) => `<circle cx="${36 + i * 64}" cy="84" r="22" fill="${["#34c759", "#0a84ff", "#5ac8fa", "#ff9f0a", "#c7c7cc"][i]}"/><text x="${36 + i * 64}" y="122" font-size="10" text-anchor="middle" fill="#3a3a3c">${t}</text>`)
        .join("");
      return [250, `<rect width="${w}" height="250" fill="#f2f2f7"/>
<image href="${icon}" x="14" y="12" width="40" height="40"/><text x="62" y="29" font-size="14" font-weight="700" fill="#1c1c1e">${n}</text><text x="62" y="46" font-size="11.5" fill="#8e8e93">${h}</text>${apps}
<rect x="12" y="134" width="${w - 24}" height="108" rx="12" fill="#fff"/>
<text x="26" y="158" font-size="14" fill="#1c1c1e">拷貝</text><line x1="26" x2="${w - 12}" y1="170" y2="170" stroke="#ececf0"/>
<text x="26" y="194" font-size="14" fill="#1c1c1e">加入書籤</text><line x1="26" x2="${w - 12}" y1="206" y2="206" stroke="#ececf0"/>
<text x="26" y="230" font-size="14" font-weight="700" fill="#1c1c1e">加入主畫面</text>${plusSq(w - 36, 225)}
<rect x="16" y="208" width="${w - 32}" height="32" rx="8" fill="none" stroke="#ff3b30" stroke-width="2.5"/>${finger(w - 80, 226)}
<path d="M${w - 18} 150 v50" stroke="#8e8e93" stroke-width="2" stroke-dasharray="3 3"/><path d="M${w - 23} 196 l5 6 5-6" fill="none" stroke="#8e8e93" stroke-width="2"/>`];
    }
    case "add":
      return [200, `<rect width="${w}" height="200" fill="#f2f2f7"/>
<text x="18" y="30" font-size="15" fill="#0a84ff">取消</text><text x="${w / 2}" y="30" font-size="15" font-weight="700" text-anchor="middle" fill="#1c1c1e">加入主畫面</text><text x="${w - 18}" y="30" font-size="15" font-weight="700" text-anchor="end" fill="#0a84ff">加入</text>
${ring(w - 34, 25, 22)}${finger(w - 40, 38)}
<rect x="12" y="52" width="${w - 24}" height="84" rx="12" fill="#fff"/><image href="${icon}" x="24" y="64" width="60" height="60"/>
<text x="96" y="86" font-size="15" fill="#1c1c1e">${n}</text><line x1="96" x2="${w - 12}" y1="98" y2="98" stroke="#ececf0"/><text x="96" y="120" font-size="12" fill="#8e8e93">${h}</text>
<rect x="12" y="146" width="${w - 24}" height="44" rx="12" fill="#fff"/><text x="26" y="173" font-size="14" fill="#1c1c1e">以網頁 App 打開</text><rect x="${w - 74}" y="156" width="50" height="26" rx="13" fill="#34c759"/><circle cx="${w - 37}" cy="169" r="11" fill="#fff"/>`];
    case "home": {
      const ic = (x: number, y: number, c: string, t: string) =>
        `<rect x="${x}" y="${y}" width="52" height="52" rx="13" fill="${c}"/><text x="${x + 26}" y="${y + 68}" font-size="10" fill="#fff" text-anchor="middle">${t}</text>`;
      return [170, `<defs><linearGradient id="hgwp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b6ea8"/><stop offset="1" stop-color="#7c5aa6"/></linearGradient><clipPath id="hgic"><rect x="182" y="92" width="52" height="52" rx="13"/></clipPath></defs><rect width="${w}" height="170" fill="url(#hgwp)"/>
${ic(22, 18, "#34c759", "LINE")}${ic(102, 18, "#fff", "相機")}${ic(182, 18, "#0a84ff", "Safari")}${ic(262, 18, "#ff9f0a", "備忘錄")}
${ic(22, 92, "#ff3b30", "音樂")}${ic(102, 92, "#5856d6", "設定")}<image href="${icon}" x="182" y="92" width="52" height="52" clip-path="url(#hgic)"/><text x="208" y="160" font-size="10" fill="#fff" font-weight="700" text-anchor="middle">${n}</text>
<rect x="176" y="86" width="64" height="80" rx="16" fill="none" stroke="#ffd54a" stroke-width="3"/>`];
    }
  }
}

export function InstallIllustration({ kind, name }: { kind: InstallIllKind; name: string }) {
  const host = typeof location !== "undefined" ? location.host : "";
  const [h, body] = art(kind, host, name, "/apple-touch-icon.png");
  return (
    <div style={{ borderRadius: 12, overflow: "hidden", lineHeight: 0, background: "#f2f2f7", width: "100%", maxWidth: 420, alignSelf: "center", margin: "0 auto" }}>
      <svg viewBox={`0 0 ${W} ${h}`} width="100%" role="img" aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<g ${FONT}>${body}</g>` }} />
    </div>
  );
}
