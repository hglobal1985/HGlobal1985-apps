/**
 * 「煙火跨年」怎麼動：全部寫成樣式，交給瀏覽器動，不佔程式的時間。App（app/dress.web.ts）和伺服器送的小網頁（登入頁）共用。
 * 煙火整朵只用位移、放大、透明度；向量圖裡面的小動作（換燈光、窗戶、摩天輪）用一格一格變的，手機不用每一刻都重畫。
 * 名字都用 n 開頭：後台切換預覽時，別款的樣式還在，不會互相影響。
 */
export const NYE_MOVES =
  // 一朵煙火的一輪：先有一道光往上衝（前 14%），炸開、往下掉、淡掉，剩下的時間天空是空的。
  "@keyframes n-rise{0%{transform:translate3d(0,100%,0);opacity:0}2%{opacity:1}13%{transform:translate3d(0,0,0) scaleY(1)}14.5%,100%{transform:translate3d(0,0,0) scaleY(.2);opacity:0}}" +
  "@keyframes n-boom{0%,13.5%{transform:scale(.04);opacity:0;animation-timing-function:cubic-bezier(.08,.7,.25,1)}14%{transform:scale(.06);opacity:1;animation-timing-function:cubic-bezier(.08,.7,.25,1)}34%{transform:scale(1);opacity:1}56%,100%{transform:translate3d(0,16px,0) scale(1.1);opacity:0}}" +
  "[data-x=nrise]{opacity:0;animation:n-rise 6s linear infinite}[data-x=nboom]{opacity:0;animation:n-boom 6s ease-in infinite}" +
  // 放完慢慢飄下來的火花：邊飄邊閃，從上飄到下。
  ["30px", "-26px"].map((x, i) => `@keyframes n-fall${i}{0%{transform:translate3d(0,-4vh,0);opacity:0}8%{opacity:1}26%{opacity:.35}44%{opacity:1}50%{transform:translate3d(${x},50vh,0)}64%{opacity:.3}80%{opacity:.9}100%{transform:translate3d(0,104vh,0);opacity:0}}[data-x=nfall${i}]{opacity:0;animation:n-fall${i} 14s linear infinite}`).join("") +
  "@keyframes n-glow{0%{color:#FFC85A}34%{color:#FF8AB0}67%{color:#8FE8FF}}[data-x=nglow]{animation:n-glow 7.5s step-end infinite}" +
  "@keyframes n-lamp{0%,72%{opacity:.85}73%,92%{opacity:.25}}[data-x=nb1]{animation:n-lamp 9s step-end infinite}[data-x=nb2]{animation:n-lamp 13s step-end -5s infinite}[data-x=nb3]{animation:n-lamp 11s step-end -8s infinite}" +
  "@keyframes n-spin{to{transform:rotate(360deg)}}[data-x=nspin]{animation:n-spin 48s steps(96) infinite}[data-x=nslow]{animation:n-spin 18s linear infinite}" +
  "@keyframes n-pin{0%,100%{transform:scale(1) rotate(0)}50%{transform:scale(.62) rotate(45deg)}}[data-x=npin]{animation:n-pin 1.8s ease-in-out infinite}" +
  "@keyframes n-wig{0%,72%,100%{transform:rotate(var(--r,0deg))}78%,90%{transform:rotate(calc(var(--r,0deg) - 11deg))}84%,96%{transform:rotate(calc(var(--r,0deg) + 9deg))}}[data-x=nwig]{transform-origin:20% 90%;animation:n-wig 4.5s ease-in-out infinite}" +
  "@keyframes n-count{0%{transform:scale(2);opacity:0}25%{transform:scale(1);opacity:1}80%{opacity:1}100%{transform:scale(.8);opacity:0}}" +
  "@media(prefers-reduced-motion:reduce){[data-x^=n]{animation:none!important}[data-x=nboom]{opacity:.9!important}}";
