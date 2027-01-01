import numpy as np, wave, sys
SR=44100
def note(f,d,kind):
    t=np.arange(int(SR*(d+.9)))/SR
    if kind=='bell': y=sum(a*np.sin(2*np.pi*f*m*t)*np.exp(-t*k) for m,a,k in((1,1,3),(2.01,.45,5),(3.9,.2,8)))
    elif kind=='pluck': y=sum(np.sin(2*np.pi*f*m*t)/m**1.25*np.exp(-t*(2.6+m*1.1)) for m in range(1,9))*.8
    elif kind=='pad': y=sum(np.sin(2*np.pi*f*(1+q)*t) for q in(-.003,0,.004))*.33*np.minimum(1,t/.25)*np.exp(-np.maximum(0,t-d)*4)
    elif kind=='lead': y=(np.sin(2*np.pi*f*t+.6*np.sin(2*np.pi*f*2*t))*.7+.2*np.sin(2*np.pi*f*3*t))*np.minimum(1,t/.015)*np.exp(-np.maximum(0,t-d*.8)*9)
    else: y=(np.sin(2*np.pi*f*t)+.3*np.sin(4*np.pi*f*t))*np.exp(-t*3.2)
    n=min(200,len(y)); y[:n]*=np.linspace(0,1,n); return y
mid=lambda m:440*2**((m-69)/12)
rs=np.random.RandomState(3)
def drum(k):
    t=np.arange(int(SR*.35))/SR
    if k=='k': return np.sin(2*np.pi*(48*t+12*(1-np.exp(-t*28))))*np.exp(-t*9)*1.1
    if k=='g': return sum(np.sin(2*np.pi*f*t) for f in(410,617,889))*.18*np.exp(-t*8)
    if k=='d': return (np.sin(2*np.pi*(95*t+8*(1-np.exp(-t*30))))*np.exp(-t*8)+rs.randn(len(t))*.12*np.exp(-t*40))
    return rs.randn(len(t))*np.exp(-t*(60 if k=='h' else 18))*(.16 if k=='h' else .4)
def add(o,x,at,g=1):
    i=int(at*SR); n=min(len(x),len(o)-i)
    if n>0 and i>=0:o[i:i+n]+=x[:n]*g
def song(id,T):
    o=np.zeros(int(SR*T))
    # 旋律都是自己寫的；煙火夜用公有領域的《驪歌》（蘇格蘭民謠）
    S={'nya':(104,'bell','pad',[(55,1),(60,1.5),(60,.5),(60,1),(64,1),(62,1.5),(60,.5),(62,1),(64,1),(60,1.5),(60,.5),(64,1),(67,1),(69,3),(69,1),(67,1.5),(64,.5),(64,1),(60,1),(62,1.5),(60,.5),(62,1),(64,1),(60,1.5),(57,.5),(57,1),(55,1),(60,3)],[48,53,48,53,48,55,53,48],12,[('k',0),('h',.5),('k',1),('h',1.5)]),
     'nyb':(76,'pluck','pad',[(64,1),(67,1),(72,2),(71,1),(67,1),(69,2),(65,1),(69,1),(74,2),(72,1),(71,1),(67,2),(64,1),(67,1),(76,2),(74,1),(72,1),(69,2),(71,1),(74,1),(72,4)],[48,45,53,55,48,45,55,48],0,[]),
     'nyc':(126,'lead','bass',[(67,.5),(72,.5),(76,1),(76,.5),(74,.5),(72,1),(74,.5),(76,.5),(79,1),(76,1),(74,2),(67,.5),(71,.5),(74,1),(74,.5),(76,.5),(77,1),(76,.5),(74,.5),(72,1),(71,1),(72,2)],[48,48,55,55,55,53,48,48],0,[('k',0),('h',.5),('s',1),('h',1.5)]),
     'cna':(120,'pluck','bass',[(69,.5),(72,.5),(74,1),(76,.5),(74,.5),(72,.5),(69,.5),(67,1),(69,.5),(72,.5),(74,2),(76,.5),(79,.5),(81,1),(79,.5),(76,.5),(74,.5),(76,.5),(72,1),(69,.5),(67,.5),(69,2)],[45,45,43,45,45,48,43,45],0,[('d',0),('g',.5),('d',.75),('d',1),('g',1.5)]),
     'cnb':(84,'pluck','pad',[(74,1.5),(76,.5),(79,1),(76,1),(74,1),(72,.5),(69,.5),(67,2),(69,1),(72,1),(74,1),(79,1),(76,3),(74,1),(72,1.5),(74,.5),(69,1),(67,1),(64,1),(67,1),(69,2),(72,4)],[50,48,45,43,45,50,48,48],0,[]),
     'cnc':(116,'bell','bass',[(72,.5),(74,.5),(76,1),(79,1),(76,.5),(74,.5),(72,1),(69,1),(72,1),(74,2),(76,.5),(79,.5),(81,1),(79,1),(76,.5),(79,.5),(74,1),(72,1),(74,.5),(76,.5),(72,2)],[48,53,48,55,48,53,55,48],0,[('k',0),('h',.5),('h',1),('k',1.25),('h',1.5)])}[id]
    bpm,ld,bs,mel,ch,tr,dr=S; b=60/bpm; t=0
    while t<T:
        q=t
        for m,d in mel: add(o,note(mid(m+tr),d*b,ld),q,.2 if ld!='lead' else .13); q+=d*b
        t=q
    i=0; bar=4*b
    while i*bar<T:
        r=ch[i%8]
        for j,(iv,w) in enumerate(((0,0),(7,1),(12,2),(7,3)) if bs=='bass' else ((0,0),(7,0),(12,0),(16 if id!='cnb' else 14,0))): add(o,note(mid(r+iv),b if bs=='bass' else bar,bs),i*bar+w*b,.17 if bs=='bass' else .07)
        for k,at in dr: add(o,drum(k),i*bar+at*b,.3); add(o,drum(k),i*bar+(at+2)*b,.3)
        i+=1
    return o
def sfx(o,kind,at):
    t=np.arange(int(SR*1.8))/SR; n=rs.randn(len(t))
    if kind=='boom': add(o,np.convolve(n,np.ones(40)/40,'same')*np.exp(-t*3.2)*2.2+np.sin(2*np.pi*55*t)*np.exp(-t*6)*.5,at,.45); add(o,n*(rs.rand(len(t))>.992)*np.exp(-t*1.6),at+.25,.35)
    if kind=='tick': add(o,np.sin(2*np.pi*1400*t)*np.exp(-t*60),at,.35)
    if kind=='crack':
        for i in range(26): add(o,rs.randn(1500)*np.exp(-np.arange(1500)/220),at+i*.082+rs.rand()*.04,.28+rs.rand()*.2)
    if kind=='pop': add(o,n*np.exp(-t*26),at,.5); add(o,np.sin(2*np.pi*(900*t-500*t*t))*np.exp(-t*12),at,.15)
    if kind=='paper': add(o,np.diff(n,prepend=0)*np.minimum(1,t/.1)*np.exp(-t*5)*(.5+.5*np.sin(40*t)),at,.13)
    if kind=='bell':
        for i,m in enumerate((72,76,79,84)): add(o,note(mid(m+12),.4,'bell'),at+i*.09,.2)
    if kind=='door': add(o,np.sin(2*np.pi*(70*t+6*np.sin(9*t)))*np.minimum(1,t/.3)*np.exp(-t*2),at,.3)
    if kind=='tap': add(o,np.sin(2*np.pi*880*t)*np.exp(-t*45),at,.14)
if __name__=='__main__':
    import json
    id,T,ev,out=sys.argv[1],float(sys.argv[2]),json.loads(sys.argv[3]),sys.argv[4]
    o=song(id,T)*.9
    for k,a in ev: sfx(o,k,a)
    o=np.tanh(o*1.1); o[:int(.2*SR)]*=np.linspace(0,1,int(.2*SR)); f=int(1.6*SR); o[-f:]*=np.linspace(1,0,f); o=o/np.abs(o).max()*.8
    w=wave.open(out,'wb'); w.setparams((1,2,SR,0,'NONE','')); w.writeframes((o*32767).astype('<i2').tobytes())
