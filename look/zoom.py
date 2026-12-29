"""zoom.py OUT Z COLS name[:cell][@x0,y0,x1,y1]...: pictures of the game enlarged, for my eyes."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
idx={p.name.lower():p for p in (Path(__file__).resolve().parent/'orig').glob('*.png')}
out,z,cols=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); F=ImageFont.load_default(11); cells=[]
for a in sys.argv[4:]:
    name,_,box=a.partition('@'); name,_,n=name.partition(':')
    im=Image.open(idx[name.lower()]).convert('RGBA')
    if n: k,c=map(int,n.split('/')); w=im.width//c; im=im.crop((k*w,0,(k+1)*w,im.height))
    if box: im=im.crop(tuple(map(int,box.split(','))))
    bg=Image.new('RGBA',im.size,(90,110,140,255)); bg.alpha_composite(im); im=bg.convert('RGB').resize((im.width*z,im.height*z),0)
    cells.append((a,im))
rows=[cells[i:i+cols] for i in range(0,len(cells),cols)]
W=max(sum(i.width+8 for _,i in r) for r in rows); H=sum(max(i.height for _,i in r)+16 for r in rows)
S=Image.new('RGB',(W,H),(30,30,36)); D=ImageDraw.Draw(S); y=0
for r in rows:
    x=0
    for a,i in r: D.text((x+2,y),a[:i.width//6],fill=(230,230,120),font=F); S.paste(i,(x,y+13)); x+=i.width+8
    y+=max(i.height for _,i in r)+16
S.save(out); print(S.size)
