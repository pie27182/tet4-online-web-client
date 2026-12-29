#!/usr/bin/env python3
"""Writes the 26 grade medals as SVG strips (same cells as the old PNG strips). No raster, no filters."""
import math, os, re
CX, CY = 37.5, 63.0          # reference geometry: one 75x102 cell of levelicon

# metals: light, mid, dark, edge, rim-light, sign fill, sign shade
M = {
 'wood':  ('#d9c283','#b29857','#806a38','#5d4b27','#f0dea4','#cbb270','#6f5a2c'),
 'bronze':('#fbc77e','#c48e4f','#8b6036','#714a28','#ffdca0','#d9a460','#7a5029'),
 'silver':('#ffffff','#d8d9db','#a9abae','#85878a','#ffffff','#ececee','#817b6c'),
 'gold':  ('#fff06a','#ffc62c','#ff8a00','#c96a12','#fffbc0','#ffd63e','#c57400'),
 'sun':   ('#fffaa0','#ffd63c','#ffa114','#b96a2c','#ffffd8','#ffd840','#c28000'),
}
RIB = {'green':('#96b84c','#6d8d34'),'red':('#f43f61','#a92c49'),'teal':('#3eadbd','#286f84'),
       'orange':('#ff8c38','#e85400'),'black':('#383838','#1c1c1c')}
# glossy grades: dome light, dome mid, dome deep, spike light, spike dark
GEM = {'amber':('#fff9a8','#ffc400','#e26a00','#db8a00','#6e1c00'),
       'lime': ('#eeffb0','#9bdc2c','#2f9a22','#35a63c','#06521c'),
       'aqua': ('#d8ffff','#14dcee','#0684d4','#0a86dc','#052f96'),}
# 26 rows: shape, metal, ribbon, ribbon pattern, extra layers
T = [('disc','wood','green','',0)]
for shape,metal,rib,pat in [('disc','bronze','red',''),('disc','silver','teal',''),('disc','gold','orange',''),
        ('diamond','bronze','red','stripe'),('diamond','silver','teal','stripe'),('diamond','gold','orange','stripe'),
        ('star','sun','orange','check')]:
    T += [(shape,metal,rib,pat,e) for e in range(3)]
T += [('spike5','amber','black','lines',0),('spike10','lime','black','lines',0),('spike10','aqua','black','lines',0),
      ('order','purple','purple','',0)]
assert len(T) == 26

def f(v): return ('%.1f' % v).replace('.0','') if abs(v) >= .05 else '0'
def pts(p): return 'M' + 'L'.join(f(x)+' '+f(y) for x,y in p) + 'Z'
def polar(cx,cy,r,a): a=math.radians(a); return (cx+r*math.cos(a), cy+r*math.sin(a))
def grad(i,stops,x1=0,y1=0,x2=0,y2=1,extra=''):
    s=''.join('<stop offset="%s" stop-color="%s"%s/>'%(o,c,'' if a==1 else ' stop-opacity="%s"'%a) for o,c,a in stops)
    return '<linearGradient id="%s" x1="%s" y1="%s" x2="%s" y2="%s"%s>%s</linearGradient>'%(i,x1,y1,x2,y2,extra,s)
def path(d,**a): return '<path d="%s"%s/>'%(d,''.join(' %s="%s"'%(k.replace('_','-'),v) for k,v in a.items()))
def circ(cx,cy,r,**a): return '<circle cx="%s" cy="%s" r="%s"%s/>'%(f(cx),f(cy),f(r),''.join(' %s="%s"'%(k.replace('_','-'),v) for k,v in a.items()))
def use(i,x=0,y=0,extra=''): return '<use href="#%s"%s%s/>'%(i,(' x="%s" y="%s"'%(f(x),f(y))) if x or y else '',extra)

def outline(shape, grow=0):
    """silhouette of a medal body around (CX,CY)"""
    g=grow
    if shape=='disc':
        r=26+g; return 'M%s %sa%s %s 0 1 0 %s 0a%s %s 0 1 0 %s 0Z'%(f(CX-r),CY,f(r),f(r),f(2*r),f(r),f(r),f(-2*r))
    if shape=='diamond': return pts([(CX,CY-34-g),(CX+31.5+g,CY),(CX,CY+34+g),(CX-31.5-g,CY)])
    if shape=='star':
        return pts([(CX,33-g),(48,53.5),(71+g,56.5),(56,71.5),(63.5+g,95+g),(CX,85+g),(11.5-g,95+g),(19,71.5),(4.5-g,56.5),(27,53.5)])

# ---- the sign: speech bubble, its tail and a G, centred on 0,0 ----
BUB = 'M-6.5 11C-12 8.500 -15.500 3.500 -15.500 -2.500A16 16 0 1 1 1 13.500L-2 13.300'
TAIL = 'M-15.500 4C-13.500 11 -9 13.500 -3 12.500L-7 21C8 20 19 8 18.500 -6C16 6 8 13.500 -1 13.500C-8 13.500 -13 10 -15.500 4Z'
GEE = 'M5 -9H-1.500C-6 -9 -8 -6 -8 -1.500C-8 4.500 -5 7 0 7C5 7 7.500 5 7.500 1.800C7.500 -1 5 -2.200 2 -2.200H-1'
def sign(k, small):
    l,m,d,e,hi,sf,sd = M[k] if k in M else (GEM[k][0],GEM[k][1],GEM[k][2],'',GEM[k][0],GEM[k][0],GEM[k][2])
    o = '<g id="sg-%s" fill="none" stroke-linecap="round" stroke-linejoin="round">'%k
    if small:   # tiny strips: only a faint raised swirl
        sw = 'M-6 15C6 15 13 7 13 -2A12.500 12.500 0 1 0 -5 9M4 -5C-3 -7 -6 -2 -4 2C-2 6 5 4 4 0H0'
        o += path(sw,stroke=sd,stroke_width=3.4,opacity=.45,transform='translate(.5 1)')+path(sw,stroke=hi,stroke_width=3,opacity=.6)
    else:
        o += circ(0,-2.5,15.5,fill=sd,opacity=.13,stroke='none')
        o += circ(0,-2.5,15.8,stroke=sd,stroke_width=.9,opacity=.6)
        o += path(TAIL,fill=sd,opacity=.55,stroke='none',transform='translate(.3 1.1)')+path(TAIL,fill=sf,stroke=hi,stroke_width=.5)
        for st,w,t,op in [(sd,5.2,'translate(.5 1.1)',.85),(hi,4.6,'translate(-.2 -.5)',1),(sf,3.6,'translate(.1 .1)',1)]:
            o += path(GEE,stroke=st,stroke_width=w,transform=t,opacity=op)
    return o+'</g>'

def body(shape,k):
    """one layer of a medal, without the sign"""
    o='<g id="b-%s-%s">'%(shape,k)
    if shape in ('disc','diamond','star'):
        l,m,d,e,hi,sf,sd = M[k]; d0=outline(shape)
        o += path(d0,fill='url(#m-%s)'%k,stroke=e,stroke_width=1.1,stroke_linejoin='round')
        if shape=='disc':
            o += circ(CX,CY,24.8,fill='none',stroke='url(#rim-%s)'%k,stroke_width=1.7)
            o += circ(CX,CY,21.2,fill='none',stroke=sd,stroke_width=.8,opacity=.5)+circ(CX,CY+.9,21.2,fill='none',stroke=hi,stroke_width=.8,opacity=.7)
        else:
            a = [(CX,CY-32),(CX+29.6,CY),(CX,CY+32),(CX-29.6,CY)] if shape=='diamond' else \
                [(CX,36),(46.800,55),(67,57.800),(53.800,71),(60.500,91.800),(CX,82.500),(14.500,91.800),(21.200,71),(8,57.800),(28.200,55)]
            b = [(CX,CY-26),(CX+24,CY),(CX,CY+26),(CX-24,CY)] if shape=='diamond' else \
                [(CX,40.500),(45.500,57),(62,59.500),(50.800,70.500),(56,87),(CX,79),(19,87),(24.200,70.500),(13,59.500),(29.500,57)]
            o += path(pts(a),fill='none',stroke='url(#rim-%s)'%k,stroke_width=1.8)
            o += path(pts(b),fill='none',stroke=sd if k!='gold' else '#f06a10',stroke_width=.8,opacity=.65)
            o += path(pts([(x,y+1) for x,y in b]),fill='none',stroke=hi,stroke_width=.7,opacity=.6)
        if k=='wood':   # grain
            g=''
            for i in range(17):
                y=CY-23+i*2.9; h=math.sqrt(max(0,25**2-(y-CY)**2))-1
                g+='M%s %sq%s %s %s %s'%(f(CX-h+(i*7)%9),f(y),f(h*.6),f((-1)**i*.9),f(h*1.5-(i*5)%11),f((i%3-1)*.4))
            o += path(g,fill='none',stroke='#6b5428',stroke_width=.7,opacity=.45)
    elif shape in ('spike5','spike10'):
        gl,gm,gd,sl,sd = GEM[k]; c=62
        def spike(a,R,w):
            tip=polar(CX,c,R,a); p=polar(CX,c,19,a-w); q=polar(CX,c,19,a+w); mid=polar(CX,c,19,a)
            return path(pts([p,tip,mid]),fill=sl)+path(pts([mid,tip,q]),fill=sd)+path(pts([p,tip,q]),fill='url(#sp-%s)'%k,stroke=sd,stroke_width=.9,stroke_linejoin='round')
        if shape=='spike10':
            o += ''.join(spike(-54+72*i,29,19) for i in range(5))
        top = 35 if k=='aqua' else 34
        o += ''.join(spike(-90+72*i, top if i==0 else 33.500, 27 if shape=='spike5' else 21) for i in range(5))
        o += circ(CX,c,22.500,fill='url(#do-%s)'%k,stroke=sd,stroke_width=1)
        o += circ(CX,c-.8,17.500,fill='url(#do2-%s)'%k)
        o += circ(CX,c-.8,13.500,fill='url(#do3-%s)'%k,stroke=gl,stroke_width=.6,stroke_opacity=.7)
        o += path('M22.500 57C24.500 48 31 43.500 37.500 43.500S50.500 48 52.500 57C47 50 28 50 22.500 57Z',fill='#fff',opacity=.45)
    else:  # order
        c=56.500
        for a,R in [(-135,32),(-45,32),(45,32),(135,32),(180,36),(0,36),(90,39),(-90,39)]:
            tip=polar(CX,c,R,a); p=polar(CX,c,19,a-24); q=polar(CX,c,19,a+24); mid=polar(CX,c,19,a)
            o += path(pts([p,tip,q]),fill='#fff',stroke='#6d4a72',stroke_width=1.2,stroke_linejoin='round')
            o += path(pts([mid,tip,q]),fill='#b7a8bd')+path(pts([p,tip,mid]),fill='#eee9f0')
        o += circ(CX,c,24,fill='url(#m-silver)')
        o += circ(CX,c,20.500,fill='url(#pu)',stroke='#3a155e',stroke_width=1)
        o += circ(CX,c,15.800,fill='#14061f')+circ(CX,c-.5,13.500,fill='url(#pk)')
        o += path('M20.500 53C22 44 29 39 37.500 39S53 44 54.500 53C49 44.500 26 44.500 20.500 53Z',fill='#fff',opacity=.4)
    return o+'</g>'

# ---- ribbon: left strip in its own skewed frame (x 0..13.2, y 0..40), mirrored for the right ----
def strip(rib,pat):
    main,dark=RIB[rib]; W=13.200
    o='<g id="s-%s%s"><rect width="%s" height="42" fill="%s"/>'%(rib,pat,W,main)
    if pat=='stripe': o+='<rect x="6.300" width="5.600" height="42" fill="#e4ecff"/>'
    if pat=='lines': o+=''.join('<rect x="%s" width="1.500" height="42" fill="#f2b21c"/>'%x for x in (4,8.300))
    if pat=='check':
        o+=path(''.join(pts([(6.6,y-8.5),(13.2,y),(6.6,y+8.5),(0,y)]) for y in (8,25,42)),fill='#e4ecff')
    o+='<rect width="%s" height="42" fill="url(#rl)"/>'%W
    o+=path('M.4 0V42M12.800 0V42',stroke=dark,stroke_width=.9,fill='none',opacity=.85)
    return o+'</g>'
def ribbon(rib,pat):
    s='s-%s%s'%(rib,pat)
    left='<use href="#%s" transform="matrix(1 0 .63 1 5.500 6)"/>'%s
    return '<g id="r-%s%s">%s<g transform="matrix(-1 0 0 1 75 0)">%s</g></g>'%(rib,pat,left,left)
PURPLE = ('<g id="r-purple">'+path('M21 7H54V27L37.500 35L21 27Z',fill='#3c2384',stroke='#241050',stroke_width=1)
    +'<rect x="33.500" y="7" width="8" height="25" fill="#ffc83c"/>'
    +path('M26.500 7V29M48.500 7V29',stroke='#e9a62a',stroke_width=1.3,fill='none')
    +path('M21 7H54V27L37.500 35L21 27Z',fill='url(#rl)')+'</g>')

def defs(rows,small):
    d=grad('rl',[(0,'#fff',.15),(.07,'#fff',.6),(.2,'#fff',0),(.5,'#000',0),(1,'#000',.3)])
    for k,(l,m,dk,e,hi,sf,sd) in M.items():
        u=' gradientUnits="userSpaceOnUse"'
        d+=grad('m-'+k,[(0,l,1),(.5,m,1),(1,dk,1)],30,36,45,93,u)
        if k=='gold': d=d.replace('id="m-gold" x1="30" y1="36"','id="m-gold" x1="33" y1="32"')
        d+=grad('rim-'+k,[(0,hi,1),(.55,hi,.35),(1,hi,.75)],30,36,45,93,u)
    for k,(gl,gm,gd,sl,sd) in GEM.items():
        d+=grad('sp-'+k,[(0,'#fff',.15),(.5,sl,0),(1,sd,.6)])
        d+=grad('do-'+k,[(0,gm,1),(.55,gd,1),(1,sd,1)])
        d+=grad('do2-'+k,[(0,gl,1),(.6,gm,1),(1,gd,1)])
        d+='<radialGradient id="do3-%s" cx=".45" cy=".3" r=".75"><stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/></radialGradient>'%(k,gl,gm)
    d+=grad('pu',[(0,'#f66be6',1),(.45,'#8a35c4',1),(1,'#2c1a78',1)])
    d+=grad('pk',[(0,'#ffd4f4',1),(.55,'#f56bd8',1),(1,'#b92fb4',1)])
    pink=sign_pink(small)
    d+=path('M5.500 6h13.200L45.200 48H32ZM69.500 6H56.300L29.800 48H43Z',id='rsh',fill='#14080c')
    d+=''.join(path(outline(x),id='o-'+x) for x in sorted({r[0] for r in rows if r[0] in ('disc','diamond','star')}))
    d+=''.join(strip(*r) for r in sorted({(r[2],r[3]) for r in rows if r[2]!='purple'}))
    d+=''.join(ribbon(*r) for r in sorted({(r[2],r[3]) for r in rows if r[2]!='purple'}))+PURPLE
    d+=''.join(body(*b) for b in sorted({(r[0],r[1]) for r in rows}))
    d+=''.join(sign(k,small) for k in sorted({r[1] for r in rows if r[1]!='purple'}))+pink
    return '<defs>'+d+'</defs>'
def sign_pink(small):
    GEM['pink']=('#ffd9f6','#f56bd8','#b0259f','','')
    s=sign('pink',small); del GEM['pink']; return s.replace('sg-pink','sg-purple')

def medal(row, small, ribk, halo):
    shape,k,rib,pat,e = row
    o=''
    rid='r-%s%s'%(rib,pat)
    # ribbon, squeezed towards the body so that its top stays inside the cell of the small strips
    r=''
    for j in range(e,-1,-1):
        x=2.200*e-3.500*j
        r+=use(rid,x)
        if j: r+=use('rsh',x,0,' opacity="%.2f"'%(.14+.14*j))
    if ribk!=1: r='<g transform="matrix(1 0 0 %.3f 0 %s)">%s</g>'%(ribk,f(42*(1-ribk)),r)
    if halo[0][0]<9: o+=r      # the 18 px strip has no ribbon, as before
    dx=2.700*e
    if shape in ('disc','diamond','star'): sil=outline(shape)
    elif shape=='order': sil=None
    else: sil=None
    cyb = 56.500 if shape=='order' else 62 if shape.startswith('spike') else CY
    # soft shadow: a few wide faint strokes (no filter)
    widths = halo
    for w,op in widths:
        if sil:
            for j in ([e,0] if e else [0]):
                o+=use('o-'+shape,dx-4.500*j,1.500,' fill="none" stroke="#0a1020" stroke-width="%s" stroke-opacity="%s" stroke-linejoin="round"'%(w,op))
        else:
            o+=circ(CX,cyb+1.500,21 if shape!='order' else 24,fill='none',stroke='#0a1020',stroke_width=w,stroke_opacity=op)
    tiny=halo[0][0]>=9
    step=7.500 if tiny else 5.500 if small else 4.500
    if tiny and e: dx=3.700*e
    for j in range(e,-1,-1):
        x=dx-step*j
        if j<e:   # edge of this layer, thrown on the one behind
            o+=use('o-'+shape,x-.6,0,' fill="none" stroke="#1c1006" stroke-width="%s" stroke-opacity="%s" stroke-linejoin="round"'%((4.2,.85) if tiny else (3,.5) if small else (1.6,.3)))
        o+=use('b-%s-%s'%(shape,k),x)
        if j:   # layers behind are in shade
            o+=use('o-'+shape,x,0,' fill="%s" opacity="%.2f"'%('#2a1800' if k!='silver' else '#20242c',.14+.12*j))
    sy,ss = {'disc':(63,1),'diamond':(63,1),'star':(70,.94),'spike5':(61.500,.64),'spike10':(61.500,.64),'order':(56,.62)}[shape]
    if small: ss*=1.05
    o+='<use href="#sg-%s" transform="translate(%s %s) scale(%.3f)"/>'%(k,f(CX+dx),f(sy),ss)
    return o

# name, cell w, h, scale, body centre in the cell, small drawing, ribbon top in the cell (None = natural), shadow
HALO=[(6,.07),(3.500,.12),(1.800,.2)]
SIZES=[('levelicon',75,102,1,37.5,63,False,None,HALO),
       ('emblemlevel_l',80,80,.77,40,42,False,0,HALO),
       ('emblemlevel_s',48,48,.515,24,27,True,0,HALO),
       ('images-iconlevelmini',36,36,.48,18,19,True,0,HALO),
       ('iconlevelmini',18,18,.243,9,9.400,True,.2,[(9,.3),(5,.8)])]
def main():
    out=os.path.dirname(os.path.abspath(__file__))
    for name,w,h,s,cx,cy,small,top,halo in SIZES:
        tx,ty=cx-CX*s,cy-CY*s
        ribk=1 if top is None else (42-(top-ty)/s)/36
        o='<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">'%(w*26,h,w*26,h)
        o+=defs(T,small)
        for i,row in enumerate(T):
            o+='<svg x="%d" width="%d" height="%d"><g transform="translate(%.2f %.2f) scale(%s)">%s</g></svg>'%(i*w,w,h,tx,ty,s,medal(row,small,ribk,halo))
        o+='</svg>'
        o=re.sub(r'(\d\.\d*?)0+(?!\d)',r'\1',o); o=re.sub(r'(\d)\.(?!\d)',r'\1',o)
        open(os.path.join(out,name+'.svg'),'w').write(o)
        print(name,len(o))
main()
