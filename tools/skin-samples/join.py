import json,subprocess,sys
id=sys.argv[1]; names={'pa':'一月_台北101煙火夜_山上看煙火','pb':'一月2_山頂看台北跨年','na1':'一月1_101煙火和媽祖','na2':'一月2_天燈祈福夜','nb1':'二月1_醒獅鬧新春','nb2':'二月2_小羊鬧新春','nya':'一月A_跨年煙火夜','nyb':'一月B_新年第一道曙光','nyc':'一月C_倒數派對','cna':'二月A_紅燈籠年街','cnb':'二月B_春梅剪紙','cnc':'二月C_小羊迎春'}
d=json.load(open(f'fr/{id}/list.json')); L=d['list']; M=d['marks']; end=M[-1][1]
with open(f'fr/{id}/in.txt','w') as f:
    j=0
    for n in range(int(end*30)):
        while j+1<len(L) and L[j+1][0]<=n/30: j+=1
        f.write(f"file '{L[j][1]}'\nduration 0.033333\n")
O=7.9; X=.5; off=O-X; T=off+end
m={}; [m.setdefault(k,t) for k,t in M]; S=[('open',.3,off),('hit',off+.3,off+m['cheer']-.4),('cheer',off+m['cheer']-.4,off+m['find']-.2),('find',off+m['find']-.2,off+m['reel']-.2),('reel',off+m['reel']-.2,off+m['chat']-.2),('chat',off+m['chat']-.2,off+m['me']-.2),('me',off+m['me']-.2,T)]
tap=[['tap',1.68]]+[['tap',off+t] for k,t in M if k in('find','reel','chat','me')]
H=[off+t-.25 for k,t in M if k=='hit']; C=off+m['cheer']-.2
ev={'pa':[['boom',x] for x in(4.1,5.0,6.0)]+[['boom',h] for h in H]+[['boom',C+x] for x in(.3,1)],'pb':[['boom',4.6]]+[['boom',h] for h in H]+[['boom',C+.5]],'na1':[['boom',x] for x in(4.1,4.6,5.1,5.7,6.4)]+[['boom',h] for h in H]+[['boom',C+x] for x in(.3,.6,1,1.3)],'na2':[],'nb1':[['crack',4.4],['crack',H[0]],['crack',H[1]],['crack',C]],'nb2':[['crack',3.6],['crack',C]],'nya':[['tick',1.7],['tick',2.42],['tick',3.14],['boom',4.3],['boom',5.0],['boom',5.5],['boom',6.1]]+[['boom',h] for h in H]+[['boom',C+x] for x in(.3,.6,1,1.3)],
'nyb':[['bell',3.4],['bell',H[0]],['bell',H[1]],['bell',C+.5]],
'nyc':[['tick',1.7],['tick',2.42],['tick',3.14],['pop',4.0],['pop',4.08],['bell',4.3],['pop',4.5],['pop',H[0]],['pop',H[1]],['pop',C],['pop',C+.1],['bell',C+.5]],
'cna':[['crack',1.8],['door',3.0],['bell',4.8],['crack',H[0]],['crack',H[1]],['crack',C]],
'cnb':[['paper',1.8],['paper',2.4],['paper',3.6],['bell',4.7],['paper',H[0]],['paper',H[1]],['paper',C],['bell',C+.8]],
'cnc':[['pop',1.9],['paper',2.3],['bell',2.7],['bell',4.0],['bell',H[0]],['bell',H[1]],['bell',C],['bell',C+.9]]}[id]
src,ss={'pa':('song/新年音樂2_清晨_交響樂團.mp3',0),'pb':('song/新年音樂2_清晨_交響樂團.mp3',0),'na1':('mu/handel.mp3',.9),'na2':('mu/shenyang.mp3',.3),'nb1':('mu/cnyA.wav',0),'nb2':('mu/cnyB.wav',0)}[id]
import music,numpy as np,wave
music.song=lambda *_:None
fx=np.zeros(int(44100*T)); [music.sfx(fx,k,a) for k,a in ev]; fx=np.tanh(fx)*(.14 if id[0]=='p' else .34); w=wave.open(f'cd/{id}-fx.wav','wb'); w.setparams((1,2,44100,0,'NONE','')); w.writeframes((fx*32767).astype('<i2').tobytes()); w.close()
subprocess.run(['ffmpeg','-y','-loglevel','error','-ss',str(ss),'-t',str(T),'-i',src,'-i',f'cd/{id}-fx.wav','-filter_complex',f'[0]aresample=44100,loudnorm=I=-15:TP=-2:LRA=9,afade=t=in:d=0.15,afade=t=out:st={T-2}:d=2[a];[1]aformat=channel_layouts=stereo[b];[a][b]amix=2:normalize=0,alimiter=limit=.9',f'cd/{id}.wav'],check=True)
inp=['-framerate','30','-i',f'fo/{id}/%04d.jpg','-f','concat','-safe','0','-i',f'fr/{id}/in.txt','-loop','1','-i',f'cd/{id}.png','-loop','1','-i','cd/mask.png']
for k,_,_ in S: inp+=['-loop','1','-i',f'cd/{id}-{k}.png']
inp+=['-i',f'cd/{id}.wav']
fc=f"[0]scale=738:1596:flags=lanczos,fps=30,format=yuv444p,settb=1/30[a];[1]scale=738:1596:flags=lanczos,fps=30,format=yuv444p,settb=1/30[b];[a][b]xfade=transition=fade:duration={X}:offset={off}[v];[3]format=gray,fps=30[mk];[v][mk]alphamerge[ph];[2]fps=30[bg];[bg][ph]overlay=171:232:shortest=0[o0]"
for i,(k,s,e) in enumerate(S): fc+=f";[o{i}][{4+i}]overlay=0:110:enable='between(t,{s:.2f},{e:.2f})'[o{i+1}]"
subprocess.run(['ffmpeg','-y','-loglevel','error',*inp,'-filter_complex',fc,'-map',f'[o{len(S)}]','-map',f'{4+len(S)}:a','-t',f'{T:.2f}','-c:v','libx264','-preset','fast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart',f'out/{names[id]}.mp4'],check=True); print(names[id],round(T,1),'秒')
