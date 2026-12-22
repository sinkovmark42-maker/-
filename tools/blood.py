# Атлас крови: в каждой клетке толщина слоя 0..1. Растекание — порог по толщине. python3 tools/blood.py assets/blood.webp
import sys, numpy as np
from PIL import Image
def gf(a,s,mode='nearest'): # гауссово размытие без scipy
    s=(s,s) if np.isscalar(s) else s
    for ax,q in enumerate(s):
        r=max(1,int(q*3+.5)); k=np.exp(-.5*(np.arange(-r,r+1)/q)**2); k/=k.sum(); b=np.pad(np.moveaxis(a,ax,0),((r,r),(0,0)),mode='wrap' if mode=='wrap' else 'edge'); n=len(b)+2*r; F=np.fft.irfft(np.fft.rfft(b,n,axis=0)*np.fft.rfft(k,n)[:,None],n,axis=0)[2*r:2*r+a.shape[ax]]; a=np.moveaxis(F,0,ax)
    return a
S=512; rng=np.random.default_rng(11); Y,X=np.mgrid[0:S,0:S]; X=(X+.5)/S*2-1; Y=(Y+.5)/S*2-1   # +Y — направление полёта
def noise(sc,oc=4,seed=None):
    o=np.zeros((S,S)); a=1
    for k in range(oc): n=gf(rng.standard_normal((S,S)),sc/2**k,mode='wrap'); o+=n/n.std()*a; a*=.5
    return o/1.8
def smax(a,b,k=.06): h=np.clip(.5+.5*(a-b)/k,0,1); return b*(1-h)+a*h+k*h*(1-h)
def drop(H,x,y,r,asp=1,ang=0,tail=0,h=1,wob=.0):
    R=r*max(asp,1)*(1+tail)*1.25+.02; m=(np.abs(X-x)<R)&(np.abs(Y-y)<R)
    if not m.any(): return
    dx,dy=X[m]-x,Y[m]-y; c,s=np.cos(ang),np.sin(ang); u=dx*c-dy*s; v=dx*s+dy*c   # v вдоль полёта
    w=r*np.where(v>0,np.clip(1-(v/(r*asp*(1+tail)))**1.0*tail/(1+tail),.12,1),1); L=np.where(v>0,r*asp*(1+tail),r*asp); q=np.sqrt((u/w)**2+(v/L)**2)
    if wob: a=np.arctan2(v,u); q=q*(1+wob*np.sin(a*5+x*40)+wob*.7*np.sin(a*9+y*60))
    H[m]=np.maximum(H[m],h*np.sqrt(np.clip(1-q**2,0,1)))
def sat(H,n,r0,r1,rm,dirn=None,sp=6.283,asp=1.3,tail=.8,h=.8,cx=0,cy=0,pw=1):
    for i in range(n):
        a=(rng.random()-.5)*sp if dirn is None else dirn+rng.normal()*sp; d=r0+(r1-r0)*rng.random()**pw; r=rm*(.12+.88*rng.random()**3.2)*(1.25-.7*(d-r0)/(r1-r0+1e-6)); k=1+rng.random()*asp
        drop(H,cx+np.sin(a)*d,cy+np.cos(a)*d,r,k,a,rng.random()*tail,h*min(1,.45+r*14))
def edge(H): H[:]=H*np.clip((1-np.maximum(abs(X),abs(Y)))/.05,0,1)
T=[]
for i in range(4): # круглая капля с короной
    H=np.zeros((S,S)); drop(H,0,0,.52+.06*rng.random(),1,0,0,1,.035)
    for k in range(rng.integers(5,16)): a=rng.random()*6.283; d=.5+rng.random()*.12; drop(H,np.sin(a)*d,np.cos(a)*d,.05+.05*rng.random(),1.6,a,.5,.8)
    sat(H,14,.66,.93,.05); T.append(H)
for i in range(2): # вытянутая с хвостом
    H=np.zeros((S,S)); drop(H,0,-.35,.40,1,0,1.7,1,.02); drop(H,rng.normal()*.06,.82,.10,1.4,0,.3,.7); sat(H,7,.45,.9,.05,0,.18,1.5,1,.6,0,-.1); T.append(H)
for i in range(4): # веер брызг, летит вверх по клетке
    H=np.zeros((S,S)); f=[.30,.22,.38,.26][i]; sat(H,26,.05,.7,.085,0,f*.8,1.6,1.4,.95,0,-.86,1.1); sat(H,150,.15,1.75,.042,0,f,2.2,1.6,.85,0,-.88,.8); sat(H,190,.3,1.8,.014,0,f*1.35,1.6,1,.6,0,-.88,.8)
    if i%2==0: drop(H,rng.normal()*.05,-.66,.17,1.3,0,.6,1,.05)
    edge(H); T.append(H)
for i in range(2): # выброс на стену: плотный центр и лучи
    H=np.zeros((S,S)); n=noise(26); q=np.hypot(X,Y)*(1+.18*n); H=np.maximum(H,np.sqrt(np.clip(1-(q/.26)**2,0,1))); 
    for k in range(26): a=rng.random()*6.283; d=.16+rng.random()*.22; drop(H,np.sin(a)*d,np.cos(a)*d,.05*(.4+rng.random()),1.5+rng.random()*2.5,a,1.2,.9)
    sat(H,170,.25,.98,.045,None,6.283,2,1.6,.85,0,0,1.3); sat(H,240,.2,.98,.014,None,6.283,1.5,1,.6,0,0,1.1); edge(H); T.append(H)
for i in range(2): # лужа: плавное поле, порог опускается — край ползёт
    n=noise(60,3); n2=noise(18,3); a=np.arctan2(Y,X); q=np.hypot(X*(1.0+.12*i),Y)/(.86*(1+.10*np.sin(a*2+i)+.06*np.sin(a*3+1+2*i))); H=np.clip(1.06-q*1.0+.085*n+.022*n2,0,1)
    for k in range(9): b=rng.random()*6.283; d=.7+rng.random()*.22; drop(H,np.sin(b)*d,np.cos(b)*d,.035*rng.random()+.01,1.2,b,.3,.35)
    edge(H); T.append(H)
H=np.zeros((S,S)); st=gf(rng.standard_normal((S,S)),(60,3)); st/=st.std(); st2=gf(rng.standard_normal((S,S)),(24,1.6)); st2/=st2.std(); H=np.clip((1-(X/.8)**2),0,1)*np.clip((1-(Y/.98)**2)*2,0,1)*np.clip(.42+.26*st+.15*st2,0,1); edge(H); T.append(H) # мазок
H=np.zeros((S,S)); wv=.16*np.sin(Y*3.1+.4)+.08*np.sin(Y*7.3); t=(Y+1)/2; w=.42*(1-.35*t)*(1+.12*np.sin(Y*11)); H=np.sqrt(np.clip(1-((X-wv)/w)**2,0,1))*np.clip(1.0-.86*t,0,1); H*=np.clip((1-abs(Y))/.03,0,1)*np.clip((1-abs(X))/.05,0,1); T.append(H) # потёк
A=np.zeros((S*4,S*4))
for i,H in enumerate(T): r,c=divmod(i,4); A[r*S:r*S+S,c*S:c*S+S]=np.clip(gf(H,.8),0,1)
im=Image.fromarray(np.round(A*255).astype('u1')); im.save(sys.argv[1],quality=90,method=6); im.resize((1024,1024)).save(sys.argv[2]) if len(sys.argv)>2 else None
