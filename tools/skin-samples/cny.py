"""《恭喜恭喜》（陳歌辛 1946）：取樣的真樂器，每一個音的時間、力度都不一樣。cny.py <甲|乙> <秒> <輸出>"""
import sys,types; sys.modules["pyaudio"]=types.ModuleType("pyaudio")
import numpy as np,tinysoundfont as tsf,soundfile as sf,librosa
from pedalboard import Pedalboard,Reverb,Compressor,HighShelfFilter,LowShelfFilter,Limiter,HighpassFilter
SR=44100; rs=np.random.RandomState(8)
kind,T,out=sys.argv[1],float(sys.argv[2]),sys.argv[3]
bpm=126 if kind=='甲' else 138; B=60/bpm; key=0 if kind=='甲' else 3
N={'A':69,'B':71,'C':72,'D':74,'E':76,'F':77,'a':81,'g':68}
V=[('A',.5),('B',.5),('C',.5),('D',.5),('F',.5),('E',1.5),('E',.5),('a',.5),('a',.5),('E',.5),('E',.5),('D',1.5),('D',.5),('F',.5),('E',.5),('D',.5),('D',.5),('C',1.5),('C',.5),('B',.5),('A',.5),('g',.5),('g',.5),('A',1.5)]
C=[('D',.5),('D',.5),('C',.5),('C',.5),('B',.5),('B',.5),('A',.5),('A',.5),('D',.5),('D',.5),('C',.5),('C',.5),('B',.5),('B',.5),('A',1)]
HV=['Am','Am','Am','Dm','Dm','Am','E','Am']; HC=['Dm','Am','E','Am']
CH={'Am':(45,[57,60,64]),'Dm':(50,[57,62,65]),'E':(52,[56,59,64])}
class Inst:
    def __init__(s,prog,bank=0,drum=False):
        s.p=(bank,prog,drum); s.ev=[]
    def n(s,t,m,d,v,slide=0): t+=rs.normal(0,.006); s.ev.append((max(0,t),1,m+ (0 if s_dr(s) else key),int(np.clip(v+rs.normal(0,5),25,127)),slide)); s.ev.append((t+d,0,m+(0 if s_dr(s) else key),0,0))
    def go(s,bend=False):
        s.y=tsf.Synth(samplerate=SR); i=s.y.sfload('ms.sf3'); s.y.program_select(0,i,*s.p)
        L=sorted(s.ev,key=lambda e:(e[0],e[1])); o=[];p=0;total=int(T*SR)+SR*2;st=128; cur=None;q=0; buf=np.zeros((total,2),np.float32)
        while p<total:
            t=p/SR
            while q<len(L) and L[q][0]<=t:
                _,k,m,v,sl=L[q]; q+=1
                if k: s.y.noteon(0,m,v); cur=(t,sl)
                else: s.y.noteoff(0,m)
            if bend and cur:
                a=t-cur[0]; b=cur[1]*max(0,1-a/.07)+(.22*np.sin(2*np.pi*5.6*a)*min(1,max(0,(a-.22)/.25))); s.y.pitchbend(0,int(np.clip(8192+b/2*8192,0,16383)))
            x=np.frombuffer(s.y.generate(st),np.float32).reshape(-1,2); m2=min(st,total-p); buf[p:p+m2]=x[:m2]; p+=st
        s.y.sfunload(i); s.y=None; import gc; gc.collect(); return buf
def s_dr(s): return getattr(s,'dr',False)
dizi=Inst(73 if kind=='甲' else 72); erhu=Inst(110); suona=Inst(111); pipa=Inst(106); zheng=Inst(107); strs=Inst(48); pizz=Inst(45); cb=Inst(43); brass=Inst(61); choir=Inst(52); uke=Inst(24); acc=Inst(21); glock=Inst(9); clap=Inst(0,128,True); tk=Inst(116); tk.dr=clap.dr=True
def mel(notes,t,inst,v,oc=0,leg=.92,grace=False,slide=False):
    prev=None; q=t
    for k,(n,d) in enumerate(notes):
        m=N[n]+oc; acc_=8 if k%4==0 else 0
        if grace and (d>=1 or n=='F') : inst.n(q-.055,m+(2 if n!='g' else 1),.05,v-12)
        sl=0 if prev is None or not slide else np.clip((prev-m)*.5,-2,2); inst.n(q,m,d*B*leg,v+acc_,sl); prev=m; q+=d*B
def pipa_tr(notes,t,inst,v,oc=-12):
    q=t
    for n,d in notes:
        k=4 if d>=1 else 2; 
        for i in range(int(k*d*2/ (1 if d>=1 else 1)) if d>=1 else 2): inst.n(q+i*(d*B/(k*d*2 if d>=1 else 2)),N[n]+oc,.12,v-(10 if i%2 else 0))
        q+=d*B
def comp(h,t,lv):
    for i,c in enumerate(h):
        r,ch=CH[c]; a=t+i*2*B
        pizz.n(a,r,B*.5,92*lv); pizz.n(a+B,r+7 if r<50 else r-5,B*.5,80*lv); cb.n(a,r-12,B*.8,80*lv)
        for m in ch:
            if kind=='甲': strs.n(a,m+12,2*B*.98,58*lv); zheng.n(a+B*.5+(m-56)*.0015,m+12,B*.4,66*lv); zheng.n(a+B*1.5+(m-56)*.0015,m+12,B*.4,70*lv)
            else:
                for j,vv in ((.5,78),(1,54),(1.5,80)): uke.n(a+j*B+(m-56)*.0025,m+12,B*.3,vv*lv)
                acc.n(a+B*.5,m,B*.35,52*lv); acc.n(a+B*1.5,m,B*.35,56*lv)
def drums(t,bars,lv,fill=True):
    for b in range(bars*2):
        a=t+b*2*B
        for j,v in ((0,112),(.75,64),(1,92),(1.5,74)): tk.n(a+j*B,45 if j in(0,1) else 52,.3,v*lv)
        clap.n(a+B,39 if kind=='乙' else 38,.1,70*lv); clap.n(a,35,.1,96*lv)
        for j in range(4): clap.n(a+j*.5*B,54 if kind=='乙' else 42,.05,(62 if j%2 else 44)*lv)
        if b%4==3 and fill:
            for j in range(4): tk.n(a+B+j*B/4,52-j*2,.2,(80+j*10)*lv)
t=0.0
# 鑼鼓開場
for j,v in enumerate((120,70,80,110,70,80,118,118)): tk.n(t+j*B/2,45 if v>100 else 52,.4,v)
for j in (0,1.5,3): clap.n(t+j*B,52,.9,100)
for j in range(6): tk.n(t+3*B+j*B/6,50,.2,60+j*11)
glock.n(3.5*B,93,.3,60); t=4*B
turn=0
while t<T+1:
    full=turn>0
    comp(HV,t,.8 if not full else 1); drums(t,4,.72 if not full else .95)
    mel(V,t,erhu if kind=='甲' else dizi,98,0 if kind=='甲' else 12,slide=kind=='甲',grace=kind=='乙'); pipa_tr(V,t,pipa,74 if kind=='甲' else 58,0)
    if full or kind=='乙': mel(V,t,strs,66,12)
    if full: mel(V,t,dizi if kind=='甲' else glock,80,12,grace=kind=='甲')
    t+=16*B; clap.n(t,49,1.4,100)
    comp(HC,t,1); drums(t,2,1); mel(C,t,suona if kind=='甲' else dizi,92 if kind=='甲' else 100,0 if kind=='甲' else 12,grace=True); mel(C,t,choir,92,0); mel(C,t,strs,84,12); mel(C,t,brass,78,0,leg=.7); pipa_tr(C,t,pipa,80,0)
    if kind=='乙': mel(C,t,glock,76,12)
    t+=8*B; clap.n(t,49,1.4,104); turn+=1
mix=np.zeros((int(T*SR)+SR*2,2),np.float32)
for name,inst,g,pan,bend in(('dizi',dizi,.9,.25,True),('erhu',erhu,1.05,-.15,True),('suona',suona,.55,.1,True),('pipa',pipa,.7,-.4,False),('zheng',zheng,.6,.45,False),('strs',strs,.8,0,False),('pizz',pizz,1,-.1,False),('cb',cb,.8,0,False),('brass',brass,.55,.3,False),('choir',choir,1,0,False),('uke',uke,.9,-.35,False),('acc',acc,.5,.35,False),('glock',glock,.45,.3,False),('clap',clap,.62,.05,False),('tk',tk,1,0,False)):
    if not inst.ev: continue
    x=inst.go(bend); x=x*np.array([1-max(0,pan),1+min(0,pan)],np.float32); mix+=x*g
mix=mix/np.abs(mix).max()*.7
wet=Pedalboard([HighpassFilter(180),Reverb(room_size=.62,damping=.45,wet_level=1,dry_level=0,width=1)])(mix.T.copy(),SR).T
mix=mix+wet*.2
# 真的舞龍舞獅現場錄音墊在下面（公有領域，海牙中國城 2017）
y,_=librosa.load('lion.mp3',sr=SR,mono=False,offset=84.5,duration=T+2); y=Pedalboard([HighpassFilter(90)])(y,SR).T; y=y/np.abs(y).max(); n=min(len(y),len(mix)); env=np.ones(n)*.16; k=int(4*B*SR); env[:k]=.5; env[k:k+SR]=np.linspace(.5,.16,SR); mix[:n]+=y[:n]*env[:,None]*(1 if kind=='甲' else .6)
mix=Pedalboard([LowShelfFilter(110,2),HighShelfFilter(6500,2.5),Compressor(-17,2.6,8,120),Limiter(-1.2,120)])(mix.T,SR).T[:int(T*SR)]
f=int(1.8*SR); mix[-f:]*=np.linspace(1,0,f)[:,None]**1.3; sf.write(out,mix,SR); print(out,bpm,turn)
