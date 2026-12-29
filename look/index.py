"""python3 look/index.py GAME_FOLDER: every picture of the screens as orig/NAME.png (RGBA, as the page shows it), and index.json: NAME -> path, size of a cell, cells, type, objects."""
import sys, io, json, collections, os
from pathlib import Path
from PIL import Image
HERE=Path(__file__).resolve().parent; sys.path.insert(0,str(HERE.parent)); GAME=Path(sys.argv[1]).resolve(); os.chdir(HERE); os.makedirs('orig',exist_ok=True)
import convert
game={p.relative_to(GAME).as_posix().lower():p for p in GAME.rglob('*') if p.is_file()}
def load(name):
    screens={s:convert.read_screen(game[p]) for s,p in convert.PACKS[name].items()}; files={}; data=b''
    for path in sorted({f for s in screens.values() for f in convert.files_of(s)}-convert.SKIPPED):
        if path.endswith('.hsv'): continue
        part=convert.convert(game[path].read_bytes())[0]; files[path]=[len(data),len(data)+len(part)]; data+=part
    return dict(screens=screens,files=files),data
index={}; same=collections.defaultdict(list)
for name in ('lobby','room','single','shop'):
    pack,data=load(name); use=collections.defaultdict(list)
    def walk(items,screen,hid):
        for i in items:
            h=hid or bool(i.get('hidden'))
            for k in ('picture','thumb'):
                if k in i: use[i[k]].append((screen,i['name'],i['type'],k,i.get('size'),i.get('split'),h))
            walk(i.get('inside',[]),screen,h)
    for s,items in pack['screens'].items(): walk(items,s,False)
    for path,f in pack['files'].items():
        if '.hsv/' in path or path not in use: continue
        stem=path.split('/')[-1].rsplit('.',1)[0]; raw=data[f[0]:f[1]]; u=use[path]; t=u[0][2]
        cells=4 if t=='Button' else 8 if t in ('Radio','CheckBox','CheckButton') else 4 if t in('ScrollBar',) or u[0][3]=='thumb' else (u[0][5] or [1,1])[0]
        rows=4 if t=='ScrollBar' else 2 if t=='SlideBar' and u[0][3]=='picture' else (u[0][5] or [1,1])[1] if t not in('Button','Radio','CheckBox','CheckButton') else 1
        im=Image.open(io.BytesIO(raw)).convert('RGBA'); same[stem].append((path,im.tobytes()))
        stem=stem.replace(' ',''); key=stem if stem not in index or index[stem]['path']==path else None
        if key is None:
            if im.tobytes()==[b for p,b in same[stem] if p==index[stem]['path']][0]: index[stem]['also'].append(path); index[stem]['use']+=u; continue
            key=path.split('/')[-2]+'-'+stem
            if key in index and index[key]['path']!=path: key=path.split('/')[-3]+'-'+key
        if key in index: index[key]['use']+=u; continue
        im.save(f'orig/{key}.png'); index[key]=dict(path=path,also=[],size=im.size,cell=[im.width//cells,im.height//rows],cells=[cells,rows],type=t,use=u,bytes=f[1]-f[0],pack=name)
json.dump(index,open('index.json','w'),ensure_ascii=False)
print(len(index),'pictures'); print('names with a folder:',[k for k in index if '-' in k])
print('same picture in two places:',sum(bool(v['also']) for v in index.values()))
