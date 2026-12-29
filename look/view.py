"""view.py FOLDER NAME...: the comparisons that check.mjs has written, on one sheet FOLDER/view.png (original | drawn | difference x 6)."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
H=str(Path(__file__).resolve().parent)+'/'; folder=sys.argv[1]; dir=folder if folder.startswith('/') else H+folder
W=1560; pics=[]
for n in sys.argv[2:]:
    im=Image.open(f'{dir}/check/{n}.png')
    if im.width>W: im=im.resize((W,im.height*W//im.width))
    pics.append((n,im))
x=y=h=0; places=[]
for n,im in pics:
    if x and x+im.width>W: x=0; y+=h; h=0
    places.append((n,im,x,y)); x+=im.width+8; h=max(h,im.height+16)
S=Image.new('RGB',(W,min(y+h,3000)),(20,20,24)); D=ImageDraw.Draw(S)
for n,im,x,y in places: D.text((x+2,y+1),n,fill=(240,230,120)); S.paste(im,(x,y+12))
if S.height>1560: S=S.resize((W*1560//S.height,1560))
S.save(f'{dir}/view.png'); print(f'{dir}/view.png',S.size)
