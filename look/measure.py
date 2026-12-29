"""measure.py NAME [CELL[,ROW]] [x0,y0,x1,y1]: a picture of the original in numbers.

rows:    for each row the colour that most of it has, as a CSS gradient from top to bottom (letters and icons do not count
         if they cover less than half of the row)
columns: the same from left to right
corner:  the pixels of the upper left corner; '.' is empty
Colours are rrggbb, or rrggbbaa where one sees through. A cell is a state of a button: 0 normal, 1 disabled, 2 under the mouse,
3 pressed, 4-7 the same when checked; or a part of a picture with parts."""
import sys, json
from pathlib import Path
import numpy as np
from PIL import Image
HERE=str(Path(__file__).resolve().parent)+'/'
def cell(name,k=0,row=0):
    i=json.load(open(HERE+'index.json'))[name]; w,h=i['cell']; im=Image.open(HERE+f'orig/{name}.png')
    return np.asarray(im.crop((k*w,row*h,(k+1)*w,(row+1)*h)))
def hexa(c):
    c=[int(round(v)) for v in c]
    return '#%02x%02x%02x'%tuple(c[:3])+('' if c[3]==255 else '%02x'%c[3])
def pre(a): a=a.astype(float); return np.concatenate([a[...,:3]*a[...,3:]/255,a[...,3:]],-1)
def most(lines):            # per line the most frequent colour (within 3), as the median of the pixels near it
    out=[]
    for line in lines:
        p=pre(line); n=len(p); s=p[np.linspace(0,n-1,min(n,120)).astype(int)]
        near=(np.abs(p[:,None]-s[None]).max(2)<=3).sum(0); c=s[near.argmax()]; ok=np.abs(p-c).max(1)<=3
        out.append((np.median(line[ok].astype(float),axis=0),ok.mean()))
    return out
def stops(colors,tolerance=1.6):   # as few stops as possible so that straight lines between them are never further away
    P=np.array([pre(np.array(c)[None])[0] for c in colors]); n=len(P); out=[]; a=0
    while a<n:
        b=a
        while b+1<n:
            t=np.linspace(0,1,b+2-a)[:,None]; line=P[a]*(1-t)+P[b+1]*t
            if np.abs(line-P[a:b+2]).max()>tolerance: break
            b+=1
        out.append((a,b)); a=b+1
    return out
def text(colors):
    parts=[]
    for a,b in stops(colors):
        if a==b: parts.append(f'{hexa(colors[a])} {a}px {a+1}px')
        elif np.abs(np.array(colors[a])-np.array(colors[b])).max()<=1: parts.append(f'{hexa(colors[a])} {a}px {b+1}px')
        else: parts.append(f'{hexa(colors[a])} {a+.5:g}px, {hexa(colors[b])} {b+.5:g}px')
    return ', '.join(parts)
if __name__=='__main__':
    name=sys.argv[1]; k=[int(v) for v in sys.argv[2].split(',')] if len(sys.argv)>2 else [0]; a=cell(name,*k); x0=y0=0
    i=json.load(open(HERE+'index.json'))[name]
    print(name,i['type'],'cell',i['cell'],'cells',i['cells'],i['path'])
    if len(sys.argv)>3: x0,y0,x1,y1=map(int,sys.argv[3].split(',')); a=a[y0:y1,x0:x1]
    h,w=a.shape[:2]
    r=most(a); c=most(a.transpose(1,0,2))
    print(f'rows ({h}, from y={y0}):\n  linear-gradient({text([v for v,_ in r])})'); low=[f'{y0+n}:{s:.0%}' for n,(_,s) in enumerate(r) if s<.5]
    if low: print('  rows where that colour covers less than half (something is drawn there, or it goes over from left to right):',' '.join(low))
    print(f'columns ({w}, from x={x0}):\n  linear-gradient(to right, {text([v for v,_ in c])})')
    inner=np.array([v for v,_ in r]); band=slice(int(h*.3),max(int(h*.7),int(h*.3)+1))
    def over(p,base):               # which colour laid over the base gives p: rrggbbaa, or None if there is no difference
        d=np.median(np.abs(pre(p)-pre(base)),0)
        if d.max()<1.5: return None
        P,B=p[:,:3].astype(float),base[:,:3].astype(float)
        if p[:,3].min()<255 or base[:,3].min()<255: return hexa(np.median(p.astype(float),0))+' itself'
        if np.ptp(B,0).max()>6:
            x=B-B.mean(0); y=P-P.mean(0); a=1-(x*y).sum()/max((x*x).sum(),1e-9)
            if .03<a<1.02: c=(P.mean(0)-(1-a)*B.mean(0))/a; return hexa(np.clip([*c,255*min(a,1)],0,255))
        return hexa([*np.median(P,0),255])+' itself'
    for side,get in (('left',lambda k:a[band,k]),('right',lambda k:a[band,w-1-k])):
        parts=[(k,over(get(k),inner[band])) for k in range(min(8,w//3))]
        if any(v for _,v in parts): print(f'{side} side, colour laid over that of the row, from the edge inwards: '+', '.join(f'{k}: {v or "-"}' for k,v in parts))
    n=min(9,w,h); print('corner:')
    for y in range(n): print('  '+' '.join((('%02x%02x%02x'%tuple(p[:3]))+('  ' if p[3]==255 else '%02x'%p[3])) if p[3] else '.       ' for p in a[y,:n]))
