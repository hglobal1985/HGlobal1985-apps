/** 六月「龍舟端午」的風景（杜杜龍 2027-01-01 選的 A 款，背景改成淡水的淡江大橋）：淡水河上的龍舟競渡，後面是單塔斜張的淡江大橋和觀音山。由 art.mjs 拍成圖檔，不會送到手機。 */
// 六月三款共用的小工具（亂數、焰鬃、龍頭）
const rng=(s)=>()=>((s=(s*16807)%2147483647)/2147483647);
const n=(v)=>Math.round(v*10)/10;
const g=(x,y,s,r,c,o="")=>`<g transform="translate(${n(x)} ${n(y)})${r?` rotate(${n(r)})`:""}${s!==1?` scale(${Array.isArray(s)?s.join(" "):Math.round(s*1000)/1000})`:""}" ${o}>${c}</g>`;
const grad=(id,stops,v=[0,0,0,1],u="")=>`<linearGradient id="${id}" x1="${v[0]}" y1="${v[1]}" x2="${v[2]}" y2="${v[3]}" ${u}>${stops.map(([o,c,a])=>`<stop offset="${o}" stop-color="${c}"${a!=null?` stop-opacity="${a}"`:""}/>`).join("")}</linearGradient>`;
const rad=(id,stops,a="")=>`<radialGradient id="${id}" ${a}>${stops.map(([o,c,q])=>`<stop offset="${o}" stop-color="${c}"${q!=null?` stop-opacity="${q}"`:""}/>`).join("")}</radialGradient>`;
const flame=(x,y,r,L,w,f,st="",bend=1)=>g(x,y,bend<0?[1,-1]:1,r,`<path d="M0 ${n(-w/2)}C${n(L*.35)} ${n(-w*.95)} ${n(L*.68)} ${n(-w*.75)} ${n(L)} ${n(-w*1.05)}C${n(L*.84)} ${n(-w*.2)} ${n(L*.55)} ${n(w*.62)} 0 ${n(w/2)}Z" fill="${f}" ${st}/>`);
// 龍頭：朝右，大約 250×230，脖子底在 (30~100, 225)
function head(id,p){const o=`stroke="${p.line}" stroke-width="${p.lw??2}" stroke-linejoin="round" stroke-linecap="round"`;let s="";
 const defs=`<defs>${grad(id+"sk",[[0,p.skin[0]],[.55,p.skin[1]],[1,p.skin[2]]])}${grad(id+"go",[[0,p.gold[0]],[1,p.gold[1]]])}${grad(id+"ma",[[0,p.mane[0]],[1,p.mane[1]]],[0,0,1,0])}${grad(id+"mb",[[0,p.mane2[0]],[1,p.mane2[1]]],[0,0,1,0])}${grad(id+"be",[[0,p.belly[0]],[1,p.belly[1]]],[0,0,1,0])}<clipPath id="${id}nk"><path d="M62 66C30 104 10 160 2 236L104 236C100 196 112 168 134 142L112 100Z"/></clipPath></defs>`;
 // 後層鬃毛
 const back=[[24,206,168,24,26],[30,178,168,30,30],[38,150,172,42,34],[48,122,176,64,38],[60,96,-176,84,38],[76,70,-166,92,34]];
 s+=back.map(([x,y,r,L,w])=>flame(x,y,r,L,w,`url(#${id}ma)`,o,-1)).join("");
 // 脖子
 let sc="";for(let r=0;r<12;r++)for(let c=0;c<9;c++){const x=-6+c*15+(r%2?7.5:0),y=60+r*15;sc+=`<path d="M${x-7.5} ${y}a7.5 8.500 0 0 0 15 0" />`}
 s+=`<path d="M62 66C30 104 10 160 2 236L104 236C100 196 112 168 134 142L112 100Z" fill="url(#${id}sk)" ${o}/><g clip-path="url(#${id}nk)"><g fill="${p.scale??"none"}" stroke="${p.gold[0]}" stroke-width="1.300" opacity=".75">${sc}</g>`;
 s+=`<path d="M140 138C112 160 96 196 100 240L74 240C72 192 84 158 112 132Z" fill="url(#${id}be)" ${o}/>${[[104,150,122,158],[93,165,110,175],[84,182,102,191],[78,200,99,208],[75,218,99,224]].map(([a,b,c,d])=>`<path d="M${a} ${b}Q${(a+c)/2+2} ${(b+d)/2-5} ${c} ${d}" fill="none" ${o}/>`).join("")}</g>`;
 // 下巴鬍子
 s+=[[176,140,62,40,12],[160,145,78,48,14],[142,146,94,46,14],[126,142,108,38,13]].map(([x,y,r,L,w])=>flame(x,y,r,L,w,`url(#${id}mb)`,o,1)).join("");
 // 嘴裡
 s+=`<path d="M112 106C140 90 176 88 206 92L198 124C170 132 140 130 112 114Z" fill="${p.mouth}"/><path d="M130 118C146 106 166 112 184 106C196 101 204 106 210 100C208 114 198 120 186 121C168 126 146 128 130 118Z" fill="${p.tongue}"/><path d="M142 117C158 112 172 116 190 110" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.800" stroke-linecap="round"/>`;
 // 下牙、下顎
 s+=[[146,128,9],[160,129,10],[174,127,10],[188,122,15]].map(([x,y,h])=>`<path d="M${x-5} ${y}Q${x-1} ${y-h*.6} ${x+1} ${y-h}Q${x+5} ${y-h*.5} ${x+6} ${y-1}Z" fill="#FFFDF2" stroke="${p.line}" stroke-width=".8"/>`).join("");
 s+=`<path d="M104 104C122 122 150 130 176 125C186 123 192 116 200 116C208 117 209 127 202 134C190 146 168 152 144 150C118 148 96 138 88 118Z" fill="url(#${id}sk)" ${o}/><path d="M108 109C126 126 152 133 178 128C188 126 192 120 200 120" fill="none" stroke="${p.gold[0]}" stroke-width="4" stroke-linecap="round"/>`;
 // 角
 const horn=(dx,dy,f)=>g(dx,dy,1,0,`<path d="M88 52C76 34 58 26 32 22C48 16 58 16 66 18C60 8 50 0 36 -6C62 -6 82 6 92 22C98 32 104 40 106 48Z" fill="${f}" ${o}/><path d="M92 46C84 32 72 22 56 19M84 24C76 12 66 5 54 0" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2" stroke-linecap="round"/>`);
 s+=horn(18,-2,p.gold[1])+horn(0,2,`url(#${id}go)`);
 // 耳
 s+=`<path d="M84 74C64 62 46 62 30 70C42 74 44 80 46 86C58 92 74 90 86 86Z" fill="url(#${id}sk)" ${o}/><path d="M76 77C64 71 54 70 44 72C52 78 60 83 76 82Z" fill="${p.ear}"/>`;
 // 上顎和頭
 s+=`<path d="M74 100C66 72 82 48 106 46C122 44 130 54 142 62C154 69 168 66 178 58C188 48 206 46 214 58C222 68 224 82 217 92C211 100 202 98 196 95C184 90 168 94 154 99C142 104 128 110 116 112C98 116 80 114 74 100Z" fill="url(#${id}sk)" ${o}/>`;
 // 上牙
 s+=[[132,107,10],[146,102,10],[160,97,10],[174,93,10]].map(([x,y,h])=>`<path d="M${x-6} ${y}Q${x-4} ${y+h*.6} ${x+1} ${y+h}Q${x+4} ${y+h*.4} ${x+6} ${y-3}Z" fill="#FFFDF2" stroke="${p.line}" stroke-width=".8"/>`).join("")+`<path d="M190 92C190 104 192 112 200 118C204 110 205 102 203 95Z" fill="#FFFDF2" stroke="${p.line}" stroke-width=".8"/>`;
 // 上唇金邊
 s+=`<path d="M112 110C132 107 148 97 168 92C184 88 196 92 204 95C212 97 218 92 219 84" fill="none" stroke="url(#${id}go)" stroke-width="5" stroke-linecap="round"/><path d="M110 113C132 110 148 100.500 168 95.500" fill="none" stroke="${p.line}" stroke-width="1" opacity=".6"/>`;
 // 鼻：捲雲鼻孔、鼻樑紋
 s+=`<path d="M190 78C186 66 198 58 208 64C216 70 212 82 202 81C196 80 196 72 202 72" fill="url(#${id}go)" ${o}/><path d="M150 72q6 5 12 3M160 66q6 5 12 2M170 76q6 4 11 1" fill="none" stroke="${p.gold[0]}" stroke-width="2.400" stroke-linecap="round"/>`;
 // 頰：雲渦
 s+=flame(96,106,158,50,24,`url(#${id}mb)`,o,-1)+flame(104,114,136,46,22,`url(#${id}mb)`,o,-1)+`<path d="M90 92C90 80 106 78 110 90C113 102 98 108 90 100" fill="none" stroke="${p.gold[0]}" stroke-width="3.200" stroke-linecap="round"/>`;
 // 眼、眉
 s+=`<ellipse cx="124" cy="74" rx="16" ry="15" fill="${p.gold[0]}" ${o}/><ellipse cx="126" cy="75" rx="11.500" ry="11.500" fill="#fff"/><circle cx="129" cy="76" r="7.500" fill="#1d1414"/><circle cx="131.500" cy="73" r="2.600" fill="#fff"/><circle cx="127" cy="79" r="1.200" fill="#fff" opacity=".8"/><path d="M108 74C110 62 126 58 142 70C134 66 120 66 112 78Z" fill="${p.skin[2]}"/>`;
 s+=[[138,64,-160,50,15],[126,58,-142,42,14],[112,58,-126,32,12]].map(([x,y,r,L,w])=>flame(x,y,r,L,w,`url(#${id}go)`,o,-1)).join("");
 // 龍鬚
 s+=`<path d="M212 88C232 92 240 106 234 122C230 134 238 142 248 138" fill="none" stroke="${p.line}" stroke-width="5.500" stroke-linecap="round"/><path d="M212 88C232 92 240 106 234 122C230 134 238 142 248 138" fill="none" stroke="${p.gold[0]}" stroke-width="3" stroke-linecap="round"/>`;
 return defs+s;}
const RED={line:"#7A1410",skin:["#F4573A","#DD2F24","#A81A1C"],gold:["#FFDf70","#F0A11F"],mane:["#1FA79B","#0B6C7A"],mane2:["#FFE08A","#F2931E"],belly:["#FFE9A8","#F3B03C"],mouth:"#5A0D12",tongue:"#FF7B7B",ear:"#FFB59A"};
// 荷花（側面）
// 可愛風：沒有黑線、圓圓的、粉嫩色
const dLotus=(k)=>`<defs>${grad(k+"sk",[[0,"#FFD9D2"],[.45,"#FFEFD9"],[1,"#FFF9E6"]])}${grad(k+"wa",[[0,"#CDEFE2"],[.5,"#9DDCCB"],[1,"#6FC3B3"]])}${rad(k+"su",[[0,"#FFF7DA"],[.6,"#FFEBC0"],[1,"#FFE0B5"]])}${grad(k+"pd",[[0,"#9ADB9A"],[1,"#4FAE78"]])}${grad(k+"pd2",[[0,"#7CCB96"],[1,"#3A9370"]])}${grad(k+"pe",[[0,"#F2789A"],[.5,"#FBB3C3"],[1,"#FFEDEC"]])}${grad(k+"pe2",[[0,"#E8608A"],[.6,"#F79DB4"],[1,"#FFDCDD"]])}${rad(k+"ri",[[0,"#ffffff"],[.7,"#FFFAEC"],[1,"#F5E6C8"]],'cx=".42" cy=".35" r=".75"')}${grad(k+"l0",[[0,"#9CCB5E"],[1,"#4E9646"]],[0,0,1,1])}${grad(k+"l1",[[0,"#D9AE72"],[1,"#A87440"]],[0,0,1,1])}${grad(k+"l2",[[0,"#7FC48A"],[1,"#34876A"]],[0,0,1,1])}${rad(k+"dr",[[0,"#A8EBCF"],[.6,"#6FD0AE"],[1,"#3FA88C"]],'cx=".42" cy=".3" r=".8"')}${grad(k+"ho",[[0,"#FFE38a"],[1,"#F7AE4a"]])}${grad(k+"mn",[[0,"#FFB48a"],[1,"#F27F6a"]])}${grad(k+"hu",[[0,"#F9826a"],[1,"#D9534f"]])}</defs>`;
const petal=(k,r,L,w,f)=>`<path transform="rotate(${r})" d="M0 2C${-w} ${-L*.25} ${-w*.9} ${-L*.72} 0 ${-L}C${w*.9} ${-L*.72} ${w} ${-L*.25} 0 2Z" fill="url(#${k}${f})"/>`;
const lotus=(k,x,y,s,r=0)=>g(x,y,s,r,[-62,62,-42,42].map(a=>petal(k,a,38,12,"pe2")).join("")+[-22,22,0].map(a=>petal(k,a,46,14,"pe2")).join("")+`<ellipse cy="-12" rx="9" ry="6" fill="#FFD65e"/>`+[-78,78].map(a=>petal(k,a,34,10,"pe")).join("")+[-50,50,-26,26].map(a=>petal(k,a,37,13,"pe")).join("")+petal(k,0,35,14,"pe")+`<path d="M0-30V-8M-14-24L-6-7M14-24L6-7" stroke="#EE7F9F" stroke-width="1" opacity=".45" stroke-linecap="round"/>`);
const bud=(k,x,y,s,r=0)=>g(x,y,s,r,petal(k,-16,34,10,"pe2")+petal(k,16,34,10,"pe2")+petal(k,0,38,12,"pe"));
// 荷葉：正面圓葉（有缺口、葉脈）
const pad=(k,x,y,rx,ry,r=0,f="pd",notch=80)=>{const N=72;let p=[];for(let i=0;i<=N;i++){const a=(notch+9+(342*i)/N)*Math.PI/180,q=1+.025*Math.sin(i*1.05);p.push(`${n(Math.cos(a)*rx*q)} ${n(Math.sin(a)*ry*q)}`)}
 let v="";for(let i=1;i<11;i++){const a=(notch+9+342*i/11)*Math.PI/180;v+=`<path d="M0 0Q${n(Math.cos(a+.12)*rx*.5)} ${n(Math.sin(a+.12)*ry*.5)} ${n(Math.cos(a)*rx*.86)} ${n(Math.sin(a)*ry*.86)}"/>`}
 return g(x,y,1,r,`<path d="M0 0L${p.join("L")}Z" transform="translate(0 ${n(ry*.13)})" fill="#2E8468" opacity=".45"/><path d="M0 0L${p.join("L")}Z" fill="url(#${k}${f})"/><g stroke="#D8F5C6" stroke-width="1.500" stroke-opacity=".6" fill="none" stroke-linecap="round">${v}</g><ellipse rx="${rx*.08}" ry="${ry*.08}" fill="#E4F9CF"/>`)};
// 粽子寶寶：中心 (0,0)，高約 84、寬約 84
const zong=(k,x,y,s,o={})=>{const{leaf=0,face=0,band="#F0605a",r=0,arms=""}=o;const L=`url(#${k}l${leaf})`,dk=["#3E7F3C","#8A5A2E","#2A7058"][leaf],lt=["#C6E68E","#EFCF9C","#B4E3B4"][leaf];
 const B="M0-46C9-46 14-40 19-31L41 14C48 28 41 37 27 37H-27C-41 37-48 28-41 14L-19-31C-14-40-9-46 0-46Z";
 const eye=face==1?`<path d="M-15-4q3.500-5 7 0M8-4q3.500-5 7 0" stroke="#5a3b2e" stroke-width="2.600" fill="none" stroke-linecap="round"/>`:face==2?`<ellipse cx="-11" cy="-5" rx="3.300" ry="4" fill="#5a3b2e"/><circle cx="-10" cy="-6.500" r="1.200" fill="#fff"/><path d="M8-4q3.500-5 7 0" stroke="#5a3b2e" stroke-width="2.600" fill="none" stroke-linecap="round"/>`:`<ellipse cx="-11" cy="-5" rx="3.300" ry="4" fill="#5a3b2e"/><ellipse cx="11" cy="-5" rx="3.300" ry="4" fill="#5a3b2e"/><circle cx="-10" cy="-6.500" r="1.200" fill="#fff"/><circle cx="12" cy="-6.500" r="1.200" fill="#fff"/>`;
 const mouth=face==0||face==2?`<path d="M-5 0Q0 9 5 0Q0 1.800-5 0Z" fill="#D9534f" stroke="#5a3b2e" stroke-width="1.200" stroke-linejoin="round"/>`:`<path d="M-4.500 1q2.300 3.500 4.500 0q2.300 3.500 4.500 0" stroke="#5a3b2e" stroke-width="2" fill="none" stroke-linecap="round"/>`;
 const id=`${k}z${Math.round(x)}_${Math.round(y)}`;
 return g(x,y,s,r,`<defs><clipPath id="${id}"><path d="${B}"/></clipPath></defs><path d="${B}" fill="url(#${k}ri)"/><g clip-path="url(#${id})"><g fill="#F1E2C4" opacity=".75"><ellipse cx="-7" cy="-30" rx="3.500" ry="1.700" transform="rotate(-30 -7 -30)"/><ellipse cx="6" cy="-34" rx="3.500" ry="1.700" transform="rotate(25 6 -34)"/><ellipse cx="0" cy="-22" rx="3.500" ry="1.700"/><ellipse cx="14" cy="-20" rx="3.500" ry="1.700" transform="rotate(50 14 -20)"/><ellipse cx="-16" cy="-18" rx="3.500" ry="1.700" transform="rotate(-55 -16 -18)"/></g>
 <path d="M-52-6C-38 0-22 8-6 16L30 44H-54Z" fill="${L}"/><path d="M-46 4C-30 12-14 22 2 36M-46 16C-34 22-22 30-14 40" stroke="${lt}" stroke-width="1.400" fill="none" opacity=".7"/>
 <path d="M52-6C38 0 18 8 0 18C-10 24-20 32-26 44H54Z" fill="${L}"/><path d="M52-6C38 0 18 8 0 18C-10 24-20 32-26 44" stroke="${dk}" stroke-width="1.600" fill="none" opacity=".45"/><path d="M46 5C30 12 10 22-6 38M46 17C34 22 20 30 10 40" stroke="${lt}" stroke-width="1.400" fill="none" opacity=".7"/>
 <path d="M-50 21Q0 32 50 21" stroke="#FFF1CF" stroke-width="3.600" fill="none"/><path d="M-50 21Q0 32 50 21" stroke="#D8A860" stroke-width="3.600" fill="none" stroke-dasharray="1.500 4"/></g>
 <ellipse cx="-20" cy="2" rx="5" ry="3.200" fill="#FF9E9A" opacity=".75"/><ellipse cx="20" cy="2" rx="5" ry="3.200" fill="#FF9E9A" opacity=".75"/>${eye}${mouth}
 ${band?`<path d="M-21.500-24Q0-15 21.500-24L18-32Q0-24-18-32Z" fill="${band}"/><path d="M19-28C27-36 33-30 36-35C36-26 29-22 21-25ZM20-26C27-26 29-19 35-20C30-14 23-17 19-24Z" fill="${band}"/><circle cx="20" cy="-27" r="3" fill="#FFD65e"/>`:""}
 <g transform="translate(0 27)"><path d="M0 0C-5-9-15-8-13-1C-12 4-5 3 0 0C5-9 15-8 13-1C12 4 5 3 0 0Z" fill="#FFF1CF" stroke="#D8A860" stroke-width="1.300"/><path d="M0 0L-5 9M0 0L5 9" stroke="#E5BC7a" stroke-width="2.600" stroke-linecap="round"/><circle r="2.600" fill="#E5BC7a"/></g>${arms}`)};
// ── 雲、山、橋 ──
const cloud=(id,x,y,s,o=1)=>g(x,y,s,0,`<path d="M-62 14C-76 14-78-4-62-6C-62-20-44-26-36-16C-32-36-4-42 8-24C18-36 42-30 42-12C58-16 72-2 62 8C60 14 54 14 48 14Z" fill="url(#${id})"/><path d="M-36-16C-28-14-24-8-25-2M8-24C0-22-5-16-5-9M42-12C34-12 28-7 27-1" fill="none" stroke="#9fd0ee" stroke-width="2" stroke-linecap="round" opacity=".55"/>`,`opacity="${o}"`);
const tree=(x,y,s,c)=>g(x,y,s,0,`<path d="M-2 0L-1-14H1.500L2 0Z" fill="#6b4a2c"/><path d="M-13-12C-19-14-17-24-11-24C-12-33 0-37 4-30C13-32 17-22 12-18C15-11 6-8 1-10C-4-6-11-7-13-12Z" fill="${c[0]}"/><path d="M-10-20C-9-29 0-32 4-27C8-27 10-22 7-20C2-22-3-17-10-20Z" fill="${c[1]}"/>`);
// 河邊帳篷和旗子
const tent=(x,y,s,c)=>g(x,y,s,0,`<path d="M-15-10V2M15-10V2" stroke="#fff" stroke-width="1.600"/><path d="M-18-9Q0-14 0-24Q0-14 18-9Z" fill="${c}"/><path d="M-7-10Q-1-14 0-24Q1-14 7-10Z" fill="#fff"/><path d="M-18-9q3 4 6 0q3 4 6 0q3 4 6 0q3 4 6 0q3 4 6 0q3 4 6 0" fill="${c}"/>`);
const banner=(x,y,s,c,h=46)=>g(x,y,s,0,`<path d="M0 4V${-h}" stroke="#7a4a22" stroke-width="2"/><circle cy="${-h-1}" r="2.200" fill="#FFD65a"/><path d="M1 ${-h+2}C8 ${-h-2} 12 ${-h+5} 18 ${-h+2}C16 ${-h+12} 19 ${-h+20} 16 ${-h+32}C11 ${-h+35} 7 ${-h+29} 1 ${-h+32}Z" fill="${c}"/><path d="M4 ${-h+7}C8 ${-h+4} 11 ${-h+9} 15 ${-h+7}M4 ${-h+27}C8 ${-h+24} 11 ${-h+29} 15 ${-h+27}" stroke="#FFE08a" stroke-width="1.300" fill="none"/>`);
// ── 划船的人（坐著、朝右、往前傾） ──
const SK=["#F7C79C","#EDB283","#FAD3AE"],CAP=["#FFD34d","#fff"];
const body=(i,sh,hue)=>{const sk=SK[i%3];return `<path d="M-12 8C-13-8-4-26 9-31C17-32 22-25 19-17C15-6 12 0 12 8Z" fill="${hue[0]}"/><path d="M-12 8C-12-2-8-13-1-21C0-12-3 0-2 8Z" fill="${hue[1]}" opacity=".7"/><path d="M6-31C10-36 17-34 19-28C15-26 9-26 6-31Z" fill="#fff"/>
 <g transform="translate(19 -43)"><path d="M-4 6L-7 14C-3 17 3 16 5 13L4 7Z" fill="${sk}"/><circle r="12" fill="${sk}"/><path d="M-3-12C-14-12-16 2-9 9C-7 5-8 2-6-1C-5-5 4-4 11-5C10-11 4-13-3-12Z" fill="#3a2418"/><path d="M-11.800-3C-4-7 5-7 11.600-4L11-8C4-11-5-11-11-7Z" fill="${CAP[i%2]}"/><path d="M-11-5C-17-8-20-4-22-7C-20-1-15 0-11-2Z" fill="${CAP[i%2]}"/><path d="M4 1.500q2-2.600 4 0" stroke="#3a2418" stroke-width="1.700" fill="none" stroke-linecap="round"/><path d="M4.500 5Q8 9.500 9.800 4.500Z" fill="#B4332B"/><ellipse cx="1.500" cy="5" rx="2.400" ry="1.600" fill="#F08A72" opacity=".6"/><ellipse cx="-4" cy="2.500" rx="2.600" ry="3.200" fill="${sk}"/></g>`};
const arm=(i,hue)=>{const sk=SK[i%3];return `<path d="M33-44L46 30" stroke="#A9682F" stroke-width="3.400" stroke-linecap="round"/><path d="M29-44H37" stroke="#A9682F" stroke-width="3.800" stroke-linecap="round"/><path d="M41 24C46 20 50 24 52 32L55 50C52 56 47 56 44 52L40 34Z" fill="#F6C047" stroke="#A9682F" stroke-width="1.200"/><path d="M46 28L50 50" stroke="#D8902a" stroke-width="1.400"/>
 <path d="M8-24C12-18 22-10 37-8" fill="none" stroke="${sk}" stroke-width="6.500" stroke-linecap="round"/><path d="M10-25C18-26 25-32 33-39" fill="none" stroke="${sk}" stroke-width="6" stroke-linecap="round"/><path d="M5-27C9-29 15-27 17-23C16-17 12-14 8-15C4-18 3-23 5-27Z" fill="${hue[0]}"/><circle cx="33" cy="-39.500" r="4" fill="${sk}"/><circle cx="38" cy="-8" r="4.200" fill="${sk}"/>`};
const drummer=()=>`<path d="M-26-4C-30-22-22-30 0-30S30-22 26-4Z" fill="#C5281F"/><path d="M-27-8C-22-2 22-2 27-8" stroke="#FFD65a" stroke-width="2.500" fill="none"/><ellipse cy="-30" rx="23" ry="7.500" fill="#FFF3D2" stroke="#F2B233" stroke-width="3"/><circle cx="-12" cy="-16" r="2.400" fill="#FFD65a"/><circle cy="-14" r="2.400" fill="#FFD65a"/><circle cx="12" cy="-16" r="2.400" fill="#FFD65a"/>
 <g transform="translate(40 0)"><path d="M-12 8C-16-10-14-32 0-36C14-34 16-12 14 8Z" fill="#FFC93a"/><path d="M4 8C6-10 8-26 4-35C15-31 16-12 14 8Z" fill="#E99A1e"/><path d="M-13-10H14.500" stroke="#C5281F" stroke-width="4.500"/><path d="M4-28C10-44 6-54 0-62" stroke="#EDB283" stroke-width="6.500" fill="none" stroke-linecap="round"/><path d="M-6-28C-16-28-22-30-28-40" stroke="#F7C79C" stroke-width="6.500" fill="none" stroke-linecap="round"/><path d="M-28-40L-46-36M0-62L-20-72" stroke="#8a4a1c" stroke-width="3" stroke-linecap="round"/><circle cx="-28" cy="-40" r="4" fill="#F7C79C"/><circle cx="0" cy="-62" r="4" fill="#EDB283"/>
 <g transform="translate(-2 -48)"><circle r="13" fill="#F7C79C"/><path d="M3-13C15-13 17 2 10 10C8 6 8 2 6-1C4-5-5-4-12-5C-11-12-4-14 3-13Z" fill="#3a2418"/><path d="M12.500-3C4-7-5-7-12.500-4L-12-8C-4-12 5-12 12-7Z" fill="#E23B2c"/><path d="M12-5C18-8 20-3 24-6C21 1 16 1 12-2Z" fill="#E23B2c"/><path d="M-4 1.500q-2.300-2.600-4.400 0" stroke="#3a2418" stroke-width="1.800" fill="none" stroke-linecap="round"/><path d="M-4 5Q-8 11-10.500 4.500Z" fill="#B4332B"/><ellipse cx="-1" cy="5.500" rx="2.600" ry="1.700" fill="#F08A72" opacity=".6"/></g></g>`;
const flagBig=(x,y,s)=>g(x,y,s,-8,`<path d="M0 6V-92" stroke="#7a4a22" stroke-width="3" stroke-linecap="round"/><circle cy="-95" r="4" fill="#FFD65a"/><path d="M2-90C16-98 26-82 44-90L34-72L44-54C26-46 16-62 2-54Z" fill="#E8402E"/><path d="M2-90C10-94 16-92 22-89L20-57C14-59 8-57 2-54Z" fill="#fff" opacity=".12"/><path d="M6-84C17-90 26-77 37-83M6-61C17-67 26-54 37-60" stroke="#FFD65a" stroke-width="2" fill="none"/>`);
// 水花
const splash=(x,y,s,r0,sd)=>{const R=rng(sd);let o="";for(let i=0;i<9;i++){const a=-160+i*17+R()*10,L=16+R()*22;o+=flame(Math.cos(a*Math.PI/180)*3,0,a,L,7+R()*4,i%3?"#fff":"#CFF2F7",`opacity="${n(.75+R()*.25)}"`,i<4?1:-1)}
 for(let i=0;i<9;i++){const a=(-165+R()*150)*Math.PI/180,d=24+R()*22;o+=`<circle cx="${n(Math.cos(a)*d)}" cy="${n(Math.sin(a)*d)}" r="${n(1+R()*2.2)}" fill="#fff" opacity=".9"/>`}
 return g(x,y,s,r0,o+`<path d="M-30 4C-20-6-8-4 0-7C10-4 22-6 32 4C20 9-18 10-30 4Z" fill="#fff"/><path d="M-22 5C-10 1 10 1 24 5" stroke="#A9E1EC" stroke-width="2" fill="none"/>`)};
// ── 龍船：尾 p0、頭 p1，大小從 s0 到 s1 ──
function boat(id,p0,p1,s0,s1,N,pal,hd,opt={}){const P=(t,dy=0)=>{const s=s0+(s1-s0)*t;return[p0[0]+(p1[0]-p0[0])*t,p0[1]+(p1[1]-p0[1])*t+dy*s,s]};
 const ts=[];{let t=0;for(let i=0;i<=40;i++)ts.push(i/40)}
 const line=(dy,rev)=>(rev?[...ts].reverse():ts).map(t=>P(t,typeof dy=="function"?dy(t):dy)).map(a=>`${n(a[0])} ${n(a[1])}`).join("L");
 const sag=(t)=>7*Math.sin(Math.PI*t),top=(t)=>sag(t)-2,bot=(t)=>34+sag(t)-26*Math.pow(Math.max(0,.18-t)/.18,2);
 const seat=(i)=>.1+(i/(N-1))*.6; // 透視：前面間隔大
 const tt=(i)=>{const k=s1/s0,u=i/(N-1);return .1+(opt.span??.5)*(k===1?u:(Math.pow(k,u)-1)/(k-1))};
 let s=`<defs>${grad(id+"hu",[[0,pal.hull[0]],[1,pal.hull[1]]])}<clipPath id="${id}cl"><path d="M${line(top)}L${line(bot,1)}Z"/></clipPath></defs>`;
 // 尾巴
 const T=P(0);s+=g(T[0],T[1],T[2],0,`<path d="M14 0C-10 2-26-14-26-38C-26-58-14-70 2-72C-8-60-10-48-4-38C4-26 20-22 30-14L40 26C24 26 12 18 14 0Z" fill="url(#${id}hu)"/><path d="M6-4C-10-10-18-24-17-40" stroke="${pal.gold}" stroke-width="3" fill="none" stroke-linecap="round"/>`+[[0,-70,-60,34,15],[-10,-64,-100,38,16],[-20,-52,-140,36,15],[-25,-36,-172,30,14]].map(a=>flame(...a,pal.mane,"",-1)).join(""));
 // 另一邊的划手
 for(let i=0;i<N;i++){const a=P(tt(i)+.018,-9);s+=g(a[0]+8*a[2],a[1],a[2]*.96,0,body(i+1,0,pal.far))}
 // 船艙裡面
 s+=`<path d="M${line(t=>sag(t)-11)}L${line(t=>sag(t)+2,1)}Z" fill="${pal.inner}"/>`;
 
 for(let i=0;i<N;i++){const a=P(tt(i),2);s+=g(a[0],a[1],a[2],0,body(i,0,pal.near))}
 const D=P(opt.dt??.74,-6);s+=g(D[0],D[1],D[2]*(opt.ds??.92),0,drummer());
 // 船身
 s+=`<path d="M${line(top)}L${line(bot,1)}Z" fill="url(#${id}hu)"/><g clip-path="url(#${id}cl)">`;
 let sc="";for(let r=3;r>=0;r--)for(let t=-.02,k=0;t<1.03;k++){const st=14/Math.hypot(p1[0]-p0[0],p1[1]-p0[1]);const q=P(t+(r%2?st*.5*(s0+(s1-s0)*t):0),13+r*7+sag(t));const z=q[2];sc+=`<path d="M${n(q[0]-7*z)} ${n(q[1]-4*z)}a${n(7*z)} ${n(8*z)} 0 0 0 ${n(14*z)} 0Z" fill="${(k+r)%2?pal.sc[0]:pal.sc[1]}" stroke="${pal.gold}" stroke-width="${n(.9*z)}"/>`;t+=st*z}
 s+=sc+`<path d="M${line(t=>29+sag(t))}L${line(t=>60,1)}Z" fill="${pal.hull[1]}" opacity=".55"/></g>`;
 s+=`<path d="M${line(top)}L${line(t=>sag(t)+5,1)}Z" fill="${pal.gold}"/><path d="M${line(t=>sag(t)-1)}L${line(t=>sag(t)+.8,1)}Z" fill="#FFF2B8"/><path d="M${line(t=>sag(t)+5)}L${line(t=>sag(t)+6.5,1)}Z" fill="${pal.hull[1]}" opacity=".5"/>`;
 // 龍頭
 const H=P(1),hs=H[2]*(hd.s??.74);s+=g(H[0]-46*hs,H[1]-206*hs+18*H[2],hs,hd.r??0,head(id+"h",hd.pal));
 // 槳
 for(let i=0;i<N;i++){const a=P(tt(i),2);s+=g(a[0],a[1],a[2],0,arm(i,pal.near))}
 // 船邊浪
 const e=(t)=>Math.min(1,t/.22),wl=(t)=>34+sag(t);s+=`<path d="M${line(t=>wl(t)-3*e(t)+2.4*Math.sin(t*46)*e(t))}L${line(t=>wl(t)+(10+2*Math.sin(t*30))*e(t),1)}Z" fill="#E9FBFD"/><path d="M${line(t=>wl(t)+(8+2*Math.sin(t*30))*e(t))}L${line(t=>wl(t)+(17+3*Math.sin(t*24))*e(t),1)}Z" fill="#7FD3E0" opacity=".65"/>`;
 for(let i=0;i<N;i++){const a=P(tt(i),2);s+=splash(a[0]+50*a[2],a[1]+47*a[2],a[2]*.5,0,i*97+13)}
 return s;}
const MAIN={hull:["#E63A28","#9E1719"],gold:"#FFCB4a",mane:"#17948F",inner:"#5A1512",near:[["#1E6FC4","#124C93"]][0],far:["#3E93E0","#2468ad"],sc:["#DD3526","#C42420"]};
const GRN={hull:["#22A06B","#0E5F45"],gold:"#FFE08a",mane:"#F08A2c",inner:"#0c3d2e",near:["#F39A2b","#C26c12"],far:["#FFB85c","#d88a34"],sc:["#229a68","#1a8258"]};
const GH={...RED,line:"#0A4A38",skin:["#4CC58A","#1F9C68","#0E6848"],mane:["#F59A3a","#D9541e"],ear:"#CFF0C0"};
// 水面波光
const water=(id,W,y0,y1,sd)=>{const R=rng(sd);let s=`<defs>${grad(id,[[0,"#9FE3E6"],[.18,"#4FC0D2"],[.6,"#1C93B8"],[1,"#0C6C98"]])}</defs><rect y="${y0}" width="${W}" height="${y1-y0}" fill="url(#${id})"/>`;for(let i=0;i<46;i++){const k=Math.pow(R(),1.3),y=y0+4+k*(y1-y0),w=10+k*52,x=R()*W;s+=`<path d="M${n(x-w/2)} ${n(y)}q${n(w/4)} ${n(-1-3.500*k)} ${n(w/2)} 0t${n(w/2)} 0" stroke="${R()>.4?"#fff":"#0B6790"}" stroke-width="${n(.8+1.8*k)}" fill="none" stroke-linecap="round" opacity="${n(.22+R()*.3)}"/>`}return s};
const sky=(id,W,H)=>`<defs>${grad(id+"sk",[[0,"#1676C2"],[.35,"#3FA2DF"],[.75,"#A6DDF3"],[1,"#FFF3CF"]])}${rad(id+"su",[[0,"#FFFBE0"],[.25,"#FFF0A8",.8],[1,"#FFE58a",0]])}${grad(id+"cl",[[0,"#ffffff"],[1,"#D6EEFA"]])}</defs><rect width="${W}" height="${H}" fill="url(#${id}sk)"/>`;
// 第二張卡：河邊的野薑花／菖蒲
const reed=(id)=>{let s=`<defs>${grad(id+"l",[[0,"#8FD06a"],[1,"#2F8A4a"]])}${grad(id+"p",[[0,"#ffffff"],[1,"#FFF0C0"]])}</defs>`;for(const[x,r,L,w]of[[-8,-28,74,9],[8,26,78,9],[-3,-12,98,10],[5,11,92,10],[-12,-46,54,8],[12,45,58,8]])s+=g(x,0,1,r,`<path d="M${-w/2} 0C${-w} ${-L*.5} ${-w*.3} ${-L*.85} 0 ${-L}C${w*.5} ${-L*.8} ${w*.9} ${-L*.45} ${w/2} 0Z" fill="url(#${id}l)"/><path d="M0-4V${-L+10}" stroke="#DDF4C0" stroke-width="1.100" opacity=".8"/>`);
 const fl=(x,y,z)=>g(x,y,z,0,`<path d="M0 2C-16 4-20-10-12-16C-4-16 0-8 0 2C0-8 4-16 12-16C20-10 16 4 0 2Z" fill="url(#${id}p)" stroke="#E6D9A0" stroke-width=".8"/><path d="M0 2C-9 8-9 18 0 20C9 18 9 8 0 2Z" fill="#fff" stroke="#E6D9A0" stroke-width=".8"/><path d="M0 2C-2-8 0-14 3-18" stroke="#F2A93a" stroke-width="2" fill="none" stroke-linecap="round"/><circle cy="3" r="3.200" fill="#FFD65a"/>`);return s+`<path d="M0 0C-2-30-2-60 0-84" stroke="#3C8C46" stroke-width="4" fill="none"/>`+fl(-15,-68,1)+fl(15,-76,1.05)+fl(0,-96,1.15)};
/**
 * 淡江大橋：全世界單塔不對稱斜張橋裡跨最長的一座。一根細細的白色橋塔，下面分成兩隻腳、往上合起來，兩邊的鋼索不一樣長。
 * (x,y)＝橋塔和橋面相交的地方；h＝橋塔高；長的那一邊（主跨）往左 a，短的那一邊往右 b；W0～W1＝橋面畫到哪裡。
 */
function danjiang(id, x, y, h, a, b, W0, W1) {
  const lean = (t) => x + h * (0.02 + 0.1 * t - 0.14 * t * t); // 塔身微微的弧線
  const up = (t) => y - h * t;
  let cable = "";
  for (let i = 0; i < 17; i++) { const t = 0.5 + 0.46 * (i / 16), k = (i + 1.6) / 17.6; cable += `M${n(lean(t))} ${n(up(t))}L${n(x - a * k)} ${n(y)}`; if (i < 14) cable += `M${n(lean(t))} ${n(up(t))}L${n(x + b * (i + 1.6) / 15)} ${n(y)}`; }
  const w = h * 0.03, d = h * 0.3;
  const mast = `M${n(lean(1) - w * .25)} ${n(up(1))}C${n(lean(.7) - w * .9)} ${n(up(.72))} ${n(lean(.4) - w * 1.2)} ${n(up(.42))} ${n(x - w * 1.5)} ${n(y)}L${n(x - w * 4.6)} ${n(y + d)}H${n(x - w * 2.5)}L${n(x + h * .012)} ${n(y + d * .22)}L${n(x + w * 3.2)} ${n(y + d)}H${n(x + w * 5.3)}L${n(x + w * 2.1)} ${n(y)}C${n(lean(.4) + w * 1.1)} ${n(up(.42))} ${n(lean(.7) + w * .8)} ${n(up(.72))} ${n(lean(1) + w * .25)} ${n(up(1))}Z`;
  const shade = `M${n(lean(1))} ${n(up(1))}C${n(lean(.7) + w * .1)} ${n(up(.72))} ${n(lean(.4) + w * .2)} ${n(up(.42))} ${n(x + w * .5)} ${n(y)}L${n(x + w * 3.9)} ${n(y + d)}H${n(x + w * 5.3)}L${n(x + w * 2.1)} ${n(y)}C${n(lean(.4) + w * 1.1)} ${n(up(.42))} ${n(lean(.7) + w * .8)} ${n(up(.72))} ${n(lean(1) + w * .25)} ${n(up(1))}Z`;
  let piers = ""; for (let p = x - a - h * .1; p > W0; p -= h * .62) piers += pier(p); for (let p = x + b + h * .06; p < W1; p += h * .62) piers += pier(p);
  function pier(p) { return `<path d="M${n(p - w * .9)} ${y}H${n(p + w * .9)}L${n(p + w * .7)} ${n(y + d)}H${n(p - w * .7)}Z" fill="#DDE7EC"/><path d="M${n(p + w * .2)} ${y}H${n(p + w * .9)}L${n(p + w * .7)} ${n(y + d)}H${n(p + w * .2)}Z" fill="#AFC3CE"/>`; }
  const t = h * .028;
  return `${piers}<path d="${cable}" stroke="#FFFFFF" stroke-width="${n(Math.max(.5, h * .0062))}" opacity=".92"/><path d="${mast}" fill="#FDFEFF"/><path d="${shade}" fill="#B8CCD8"/><path d="M${W0} ${y - t * .7}H${W1}V${n(y + t)}H${W0}Z" fill="#F4F8FA"/><path d="M${W0} ${n(y + t * .35)}H${W1}V${n(y + t)}H${W0}Z" fill="#9FB7C4"/><path d="M${n(x - w * 4)} ${n(y + d)}h${n(w * 8.700)}v${n(w)}h${n(-w * 8.700)}Z" fill="#8FA9B6"/>`;
}
/** 觀音山：像仰著臉的樣子，幾個連在一起的山頭。 */
const guanyin = (id, x, y, s, flip = 1) => `<defs>${grad(id + "m1", [[0, "#6FA9CC"], [1, "#B9DDE6"]])}${grad(id + "m2", [[0, "#4E9E8C"], [1, "#93CDA6"]])}</defs><g transform="translate(${x} ${y}) scale(${n(s * flip * 100) / 100} ${s})"><path d="M-230 6C-190-4-168-14-146-22C-128-29-118-44-104-50C-92-55-84-48-76-52C-62-60-50-78-34-88C-24-94-16-84-6-82C6-80 12-66 24-60C36-55 42-60 54-52C74-40 92-26 120-18C156-8 190-4 230 6Z" fill="url(#${id}m1)"/><path d="M-34-88C-30-70-40-58-34-44C-30-34-44-22-40-8M24-60C20-46 30-38 26-24M-104-50C-100-38-110-28-104-16" stroke="#5E9ABF" stroke-width="2" fill="none" opacity=".35" stroke-linecap="round"/><path d="M-230 8C-196-4-170-4-140-12C-104-20-76-8-40-12C0-18 40-24 80-14C130-4 180-8 230 8Z" fill="url(#${id}m2)"/></g>`;
/** 河岸：樹、帳篷、旗子。 */
function shoreline(id, x0, x1, y, seed, k = 1, skip = () => false) {
  const R = rng(seed); let s = `<defs>${grad(id + "gr", [[0, "#8CCB5A"], [1, "#4E9E44"]])}</defs><path d="M${x0} ${y - 5 * k}Q${(x0 + x1) / 2} ${y - 9 * k} ${x1} ${y - 5 * k}V${y + 5 * k}H${x0}Z" fill="url(#${id}gr)"/><path d="M${x0} ${y + 5 * k}H${x1}V${y + 8 * k}H${x0}Z" fill="#E8DDBB"/>`;
  for (let p = x0 + 8; p < x1; p += (16 + R() * 20) * k) if (!skip(p)) s += tree(p, y - 2 + R() * 3, (.5 + R() * .35) * k, R() > .5 ? ["#3C8C46", "#67B455"] : ["#2F7C4C", "#55A560"]);
  return s;
}
const gate = `${sky("g", 390, 275)}<circle cx="74" cy="176" r="110" fill="url(#gsu)"/><circle cx="74" cy="176" r="19" fill="#FFF9D8"/>${cloud("gcl", 70, 226, .6, .9)}${cloud("gcl", 352, 172, .7)}${cloud("gcl", 176, 196, .5, .85)}${cloud("gcl", 26, 128, .5, .8)}
${guanyin("g", 250, 264, .95)}${danjiang("g", 268, 240, 128, 262, 104, -20, 410)}${water("gw", 390, 262, 624, 11)}${shoreline("g", -6, 396, 262, 7, 1, (p) => p > 60 && p < 330)}${tent(36, 263, .8, "#E8503A")}${tent(352, 264, .8, "#2F8FD0")}${banner(12, 265, .65, "#F2A02a")}${banner(376, 264, .7, "#E8503A")}
${boat("g2", [150, 312], [296, 320], .38, .46, 6, GRN, { pal: GH, s: .62 }, { span: .52, dt: .77 })}${splash(300, 338, .5, 0, 3)}${splash(284, 337, .4, 0, 8)}
${flagBig(34, 396, 1)}${boat("g1", [14, 378], [238, 500], .56, 1.02, 4, MAIN, { pal: RED, s: .69 }, { span: .3, dt: .555, ds: .9 })}${splash(262, 545, 1.35, 0, 41)}${splash(208, 552, .95, 0, 77)}${splash(320, 560, .9, 0, 19)}
<path d="M0 578C60 560 120 590 190 574C250 560 320 592 390 570V624H0Z" fill="#0E7FA8" opacity=".75"/><path d="M0 578C60 560 120 590 190 574C250 560 320 592 390 570" stroke="#E9FBFD" stroke-width="3" fill="none"/>${dLotus("lo")}${pad("lo", 30, 560, 60, 24, -4, "pd2", 60)}${pad("lo", 104, 584, 48, 17, 0, "pd", 70)}${lotus("lo", 16, 548, .95, -8)}${bud("lo", 118, 574, .8, 10)}${zong("lo", 66, 532, .78, { leaf: 0, face: 1, band: "#F0605a", r: -4 })}${pad("lo", 362, 578, 50, 18, 4, "pd2", 120)}${lotus("lo", 366, 568, .8, 8)}`;
const back = `${sky("b", 358, 100)}${cloud("bcl", 60, 66, .42, .9)}${cloud("bcl", 300, 52, .36, .85)}${water("bw", 358, 92, 194, 31)}`;
const clump = (id, x, y, s, z) => `<g transform="translate(${x} ${y}) scale(${s})">${pad(id, -30, 8, 40, 14, 0, "pd", 70)}${pad(id, 14, 2, 46, 16, 0, "pd2", 100)}${lotus(id, 22, -6, .72, 8)}${bud(id, -28, 2, .6, -8)}${z ? zong(id, -6, -22, .56, { leaf: 0, face: 1, band: "#F0605a", r: 4 }) : ""}</g>`;
const wash = `<defs>${grad("wv", [[0, "#1C93B8", 0], [1, "#0C6C98", .55]])}</defs>`;
const main = `${wash}<defs>${rad("msu", [[0, "#FFFBE0"], [.25, "#FFF0A8", .8], [1, "#FFE58a", 0]])}${grad("mcl", [[0, "#ffffff"], [1, "#D6EEFA"]])}</defs><circle cx="238" cy="36" r="60" fill="url(#msu)"/><circle cx="238" cy="36" r="11" fill="#FFF9D8"/>${cloud("mcl", 196, 24, .42)}${cloud("mcl", 330, 60, .44)}${guanyin("m", 150, 93, .62)}${guanyin("m3", -190, 93, .5, -1)}${guanyin("m4", 560, 93, .5)}
${danjiang("m", 128, 76, 72, 158, 62, -420, 790)}<g transform="translate(0 0)">${shoreline("m", -420, 790, 92, 9, .7, (p) => p > -40 && p < 60 || p > 104 && p < 156)}</g>${tent(212, 93, .6, "#E8503A")}${tent(240, 94, .6, "#2F8FD0")}${banner(262, 95, .5, "#F2A02a")}${banner(-64, 95, .5, "#E8503A")}${banner(430, 95, .5, "#E8503A")}
<path d="M-420 186C-300 178 -200 192 -90 184C-20 178 60 190 130 182C200 176 260 192 358 182C470 174 560 192 790 182V200H-420Z" fill="#0E7FA8" opacity=".6"/>`;
const sides = `${dLotus("s")}${boat("s1", [-252, 128], [-118, 132], .36, .42, 6, GRN, { pal: GH, s: .66 }, { span: .5, dt: .76 })}${splash(-112, 150, .46, 0, 3)}${boat("s2", [450, 126], [584, 130], .36, .42, 6, GRN, { pal: GH, s: .66 }, { span: .5, dt: .76 })}${splash(590, 148, .46, 0, 8)}${clump("s", -300, 176, .8)}${clump("s", 660, 176, .8)}${clump("s", 430, 180, .7)}`;
const team = `<g transform="translate(-12 -52)">${boat("t1", [34, 138], [236, 148], .58, .68, 6, MAIN, { pal: RED, s: .7 }, { span: .46, dt: .7 })}${splash(256, 178, .86, 0, 41)}${splash(226, 180, .58, 0, 5)}</g>`;
const baby = `${dLotus("z")}<g transform="translate(40 52)">${clump("z", 0, 0, .82, 1)}</g>`;
const plot = `<defs>${grad("pb", [[0, "#E4F6FB"], [1, "#BFE7F0"]])}</defs><rect width="358" height="143" fill="url(#pb)"/><path d="M0 118C50 108 90 124 150 116C220 108 290 124 358 112V143H0Z" fill="#7CCBDD"/><path d="M0 128C60 120 120 134 190 127C250 121 310 134 358 125V143H0Z" fill="#3FA7C6"/><path d="M130 134q12-5 24 0t24 0t24 0M250 131q12-5 24 0t24 0" stroke="#fff" stroke-width="2" fill="none" opacity=".7" stroke-linecap="round"/>`;
const plant = `${dLotus("pl")}<g transform="translate(50 106)"><path d="M-4 4C-8-20-26-38-30-58M2 4C4-30 2-60 4-78M6 4C12-16 26-26 30-44" stroke="#3E8A58" stroke-width="3.400" fill="none" stroke-linecap="round"/>${pad("pl", -14, 6, 32, 10, 0, "pd2", 60)}${pad("pl", 20, 8, 26, 8, 0, "pd", 110)}${pad("pl", -27, -52, 21, 9, -12, "pd", 80)}${bud("pl", 31, -38, .66, 12)}${lotus("pl", 4, -66, .96, 2)}</g>`;
const card = `${sky("c", 320, 110)}<circle cx="70" cy="60" r="70" fill="url(#csu)"/>${cloud("ccl", 120, 60, .46)}${guanyin("c", 180, 100, .7)}${danjiang("c", 168, 84, 80, 170, 68, -10, 330)}${water("cw", 320, 99, 200, 12)}${shoreline("c", 210, 326, 99, 5, .7)}<g transform="translate(40 18) scale(.98)">${boat("c1", [30, 138], [206, 146], .52, .64, 5, MAIN, { pal: RED, s: .72 }, { span: .42, dt: .68 })}${splash(226, 174, .8, 0, 41)}</g>`;
const high = `<defs>${grad("hcl", [[0, "#ffffff"], [1, "#D6EEFA"]])}</defs>${cloud("hcl", 20, -30, .6)}${cloud("hcl", 320, -26, .5)}`;
export const scene = { gate, back, sides, main, plot, plant, card, high, acts: { team, baby }, skyTop: "#1676C2", low: "#0C6C98", menu: ["#0E6A96", "#0B3348", "#D3EDF6", "#F8FCFD"], shareAt: 268, cover: [-339, 14, 320, 180] };
