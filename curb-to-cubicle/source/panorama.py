"""Curb-to-Cubicle panorama: one continuous 8-slide vector scene (15360 x 1080)."""
import math, random, sys
random.seed(7)
W,H,G=1920,1080,940
INK="#22262E";ASPH="#4A4F59";ASPH2="#3C4149";CON="#D9DCE0";CONL="#ECEEF0";COND="#B9BEC5"
YEL="#FFC629";YELD="#E3A800";SKY="#C5E3EF";GLS="#9ACBDD";GLSD="#6FA9BF";GRN="#79A963";GRND="#56863F"
BRK="#C4573F";BRKD="#A34430";WOOD="#C99A6B";WOODD="#A67A4F";WHT="#FFFFFF";TRO="#343A46"
SK=["#8D5A3C","#E3B08A","#5E3B29","#F0C6A2","#B57B54"]
o=[]
def a(s):o.append(s)
def R(x,y,w,h,f,r=0,ex=""):a(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{r}" fill="{f}" {ex}/>')
def C(x,y,r,f,ex=""):a(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{f}" {ex}/>')
def P(d,f,ex=""):a(f'<path d="{d}" fill="{f}" {ex}/>')
def L(pts,c,w,ex=""):a('<polyline points="'+" ".join(f"{x:.1f},{y:.1f}" for x,y in pts)+f'" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" {ex}/>')
def poly(pts,f,ex=""):a('<polygon points="'+" ".join(f"{x:.1f},{y:.1f}" for x,y in pts)+f'" fill="{f}" {ex}/>')

def person(x,y,s=1.0,face=1,skin=0,shirt=YEL,trs=TRO,hair=INK,hairstyle="short",cap=False,
           lh=(60,-120),rh=(40,-110),lf=(-22,0),rf=(24,0),tag=True,lean=0,glove=None):
    """x,y = ground point. Hands and feet are offsets from (x,y) in local units; height ~ 262."""
    a(f'<g transform="translate({x:.1f},{y:.1f}) scale({s*face:.3f},{s:.3f})">')
    hip=(0,-122);sh=(lean,-206)
    def limb(p,q,bend,c,w):
        mx,my=(p[0]+q[0])/2,(p[1]+q[1])/2;dx,dy=q[0]-p[0],q[1]-p[1];n=math.hypot(dx,dy) or 1
        L([p,(mx-dy/n*bend,my+dx/n*bend),q],c,w)
    # far arm
    limb((sh[0]+4,sh[1]+12),rh,10,YELD if shirt==YEL else shirt,19);C(rh[0],rh[1],10.5,glove or SK[skin])
    # legs
    limb((hip[0]-9,hip[1]),(lf[0],lf[1]-13),-5,trs,27);limb((hip[0]+9,hip[1]),(rf[0],rf[1]-13),-5,trs,27)
    for fx,fy in(lf,rf):P(f"M{fx-13},{fy} v-13 q2,-9 13,-9 q8,0 12,8 q14,2 16,14 z",INK)
    # torso
    P(f"M{sh[0]-31},{sh[1]+14} q2,-18 20,-20 h22 q18,2 20,20 L{hip[0]+25},{hip[1]+6} q-25,8 -50,0 z",shirt)
    R(hip[0]-25,hip[1]-3,50,9,INK,3)
    # neck, head
    hx,hy=sh[0]+3,sh[1]-34
    R(hx-9,hy+14,17,26,SK[skin],7)
    C(hx,hy,23,SK[skin]);
    if cap:
        P(f"M{hx-24},{hy-4} a24,24 0 0 1 48,0 z",INK);P(f"M{hx+16},{hy-8} h24 q4,5 -2,6 h-22 z",INK)
    elif hairstyle=="short":P(f"M{hx-24},{hy+3} a24,24 0 0 1 46,-10 q-16,2 -24,-4 q-8,8 -12,14 z",hair)
    elif hairstyle=="bun":C(hx-22,hy-14,12,hair);P(f"M{hx-24},{hy+4} a24,24 0 0 1 47,-9 q-20,2 -28,-6 q-7,9 -9,16 z",hair)
    elif hairstyle=="long":P(f"M{hx-25},{hy+34} q-6,-40 2,-46 a24,24 0 0 1 46,5 q-20,2 -28,-6 q-6,14 -4,46 z",hair)
    if tag:R(sh[0]+7,sh[1]+30,17,9,WHT,2)
    # near arm: sleeve + forearm
    e=((sh[0]-8+lh[0])/2-( lh[1]-sh[1])*.08,(sh[1]+16+lh[1])/2+14)
    L([(sh[0]-8,sh[1]+16),e],"#EDB414" if shirt==YEL else shirt,21);L([e,lh],SK[skin],15);C(lh[0],lh[1],10.5,glove or SK[skin])
    a('</g>')
def at(x,y,s,face,p):return(x+p[0]*s*face,y+p[1]*s)

def tree(x,y,s=1,c=GRN,d=GRND):
    R(x-8*s,y-150*s,16*s,150*s,WOODD,4)
    for dx,dy,r in((-46,-190,58),(44,-196,60),(0,-250,72),(0,-180,56)):C(x+dx*s,y+dy*s,r*s,c)
    for dx,dy,r in((22,-236,40),(48,-184,34)):C(x+dx*s,y+dy*s,r*s,d,'opacity=".35"')
def shrub(x,y,w=120,h=54):
    for i in range(4):C(x+w*(i+.5)/4,y-h*.45,h*.55,GRN if i%2 else GRND)
    R(x+4,y-h*.45,w-8,h*.45,GRND)
def lamp(x,y,h=360):
    R(x-5,y-h,10,h,COND);L([(x,y-h),(x+58,y-h-10)],COND,8);R(x+42,y-h-16,56,12,INK,5)
def spray(x0,y0,x1,y1,w=46):
    dx,dy=x1-x0,y1-y0;n=math.hypot(dx,dy);nx,ny=-dy/n,dx/n
    poly([(x0,y0),(x1+nx*w,y1+ny*w),(x1-nx*w,y1-ny*w)],"#DFF1F8",'opacity=".9"')
    for k in range(3):L([(x0,y0),(x1+nx*w*(k-1)*.6,y1+ny*w*(k-1)*.6)],"#A9D5E6",3)
    for _ in range(9):C(x1+random.uniform(-w,w)*1.2,y1-random.uniform(2,34),random.uniform(3,7),"#A9D5E6")
def car(x,y,c,face=1):
    a(f'<g transform="translate({x},{y}) scale({face},1)">')
    P("M-170,-34 q0,-44 34,-50 l44,-8 q34,-50 84,-50 h40 q46,0 82,50 l36,8 q30,8 28,50 z",c)
    P("M-70,-94 q26,-36 62,-36 h8 v36 z",SKY);P("M14,-130 h20 q34,0 60,36 h-80 z",SKY)
    for wx in(-102,104):C(wx,-32,34,INK);C(wx,-32,15,COND)
    R(150,-78,22,14,YEL,4);R(-170,-74,14,16,BRK,3);R(24,-78,24,6,INK,3,'opacity=".4"')
    a('</g>')
def van(x,y):
    P(f"M{x},{y-36} v-176 q0,-16 16,-16 h262 q22,0 34,20 l46,82 q46,8 50,34 v56 z",YEL)
    P(f"M{x+262},{y-204} h22 q12,0 18,10 l34,66 h-74 z",SKY)
    R(x+246,y-206,5,150,YELD);R(x+22,y-196,206,86,WHT,8)
    # squeegee mark on the van panel
    R(x+52,y-172,64,13,INK,4);R(x+80,y-162,9,38,INK,3);L([(x+134,y-166),(x+206,y-166)],COND,8);L([(x+134,y-146),(x+190,y-146)],COND,8)
    R(x,y-54,408,20,INK);
    for wx in(x+78,x+318):C(wx,y-36,40,INK);C(wx,y-36,17,COND)
    R(x+392,y-92,16,18,WHT,3)
def bucket(x,y,c=YEL):
    poly([(x-30,y-58),(x+30,y-58),(x+23,y),(x-23,y)],c);R(x-33,y-64,66,9,YELD,4);L([(x-30,y-62),(x,y-92),(x+30,y-62)],INK,4)
def plant(x,y,s=1):
    for t in(-60,-35,-12,12,35,60):
        r=math.radians(t);ex,ey=x+math.sin(r)*96*s,y-58*s-math.cos(r)*120*s
        cx,cy=(x+ex)/2-math.cos(r)*18*s,(y-58*s+ey)/2
        P(f"M{x},{y-54*s} Q{cx},{cy} {ex},{ey} Q{cx+34*s*math.cos(r)},{cy+12*s} {x},{y-54*s} z",GRN if t%5 else GRND)
    poly([(x-34*s,y-64*s),(x+34*s,y-64*s),(x+26*s,y),(x-26*s,y)],BRK);R(x-37*s,y-70*s,74*s,10*s,BRKD,3)
def wetsign(x,y):
    poly([(x-26,y),(x-7,y-92),(x+9,y-92),(x+28,y)],YEL);poly([(x-9,y),(x+1,y-70),(x+11,y)],YELD);R(x-8,y-78,18,5,INK)

# ---------------------------------------------------------------- base
R(0,0,8*W,H,WHT)
# distant skyline, very light, exterior slides only
x=0
while x<3*W+880:
    w=random.choice([90,120,150,180]);h=random.randint(110,330)
    R(x,G-h,w,h,"#F1F3F5")
    x+=w+random.choice([0,0,24,40])
# ground: road, then sidewalk, dock apron, paving
CURB=1560
R(0,G+22,CURB,H-G,ASPH);
for i in range(4,9):R(40+i*180,G+84,96,9,"#C9CDD2",3)
R(CURB,G,3*W+980-CURB,H-G,COND);R(CURB,G,3*W+980-CURB,16,CON)
for x in range(CURB+160,3*W+980,160):R(x,G,3,16,COND)
R(CURB-6,G-2,92,42,YEL,6);R(CURB-6,G+22,92,18,YELD,0)
# ---------------------------------------------------------------- 1 street
lamp(250,G+22,400);tree(1700,G,1.02);
car(480,G+26,"#8E99A8");van(840,G+24)
person(1400,G+22,.98,1,skin=2,cap=True,lh=(58,-150),rh=(26,-112),lf=(-30,0),rf=(28,0))
hx,hy=at(1400,G+22,.98,1,(58,-150));L([(hx,hy-130),(hx,hy+128)],WOODD,8);R(hx-46,hy+122,92,20,INK,4)
# ---------------------------------------------------------------- 2 curb: lawn, litter, pressure wash
X=W
R(X+60,G-14,760,16,GRN,6);tree(X+170,G-12,1.1);shrub(X+300,G-12,190,60);tree(X+650,G-12,.95)
person(X+470,G-8,1,1,skin=1,hairstyle="bun",hair="#5A3825",lh=(70,-128),rh=(-34,-92),lf=(-28,0),rf=(26,0),glove=INK)
hx,hy=at(X+470,G-8,1,1,(70,-128));L([(hx-8,hy-16),(hx+62,G-18)],COND,7);L([(hx+62,G-18),(hx+72,G-10)],INK,7)
P(f"M{hx+66},{G-14} l26,-7 l6,17 l-26,6 z",BRK)
bx,by=at(X+470,G-8,1,1,(-34,-92));P(f"M{bx-8},{by} q-44,30 -40,78 q34,16 74,0 q8,-46 -22,-78 z",TRO)
# dirty / clean sidewalk
R(X+900,G,520,16,"#A9A296");
for i in range(20):C(X+915+random.random()*490,G+random.uniform(4,13),random.uniform(3,6),"#7F786C")
R(X+1420,G,430,16,"#F7F8F9");
person(X+1640,G,1,-1,skin=4,cap=True,lh=(64,-122),rh=(92,-104),lf=(-34,0),rf=(28,0),glove=INK)
hx,hy=at(X+1640,G,1,-1,(64,-122));L([(hx+34,hy-14),(hx-104,hy+62)],INK,9);spray(hx-104,hy+62,X+1418,G-2,38)
L([(hx+34,hy-14),(hx+70,G-60),(hx+92,G-6),(X+1800,G-10)],INK,6)
R(X+1762,G-86,104,62,YEL,8);C(X+1784,G-18,18,INK);C(X+1844,G-18,18,INK);L([(X+1866,G-80),(X+1896,G-140)],INK,8);R(X+1782,G-104,52,20,INK,4)
# ---------------------------------------------------------------- 3 dock and dumpster area
X=2*W
R(X+560,G-400,1360,400,CON);R(X+560,G-412,1360,16,COND)              # rear wall
for y in range(G-384,G,34):R(X+560,y,1360,2,"#CDD1D6")
R(X+900,G-86,760,86,COND);R(X+900,G-92,760,12,YEL)                    # dock platform
for i in range(19):poly([(X+900+i*40,G-80),(X+920+i*40,G-80),(X+906+i*40,G-92),(X+886+i*40,G-92)],INK) if i else None
for dx in(980,1330):
    R(X+dx,G-332,250,240,INK,4)
    for k in range(6):R(X+dx+10,G-322+k*38,230,34,"#8B93A0" if dx==980 else "#EEF0F2")
    R(X+dx+42,G-86,20,60,INK,3);R(X+dx+188,G-86,20,60,INK,3)
    R(X+dx+78,G-370,94,28,WHT,4);C(X+dx+125,G-356,8,YEL)
# box truck backing in from left
R(X+440,G-290,420,226,WHT,8,f'stroke="{COND}" stroke-width="4"');R(X+440,G-74,430,16,INK)
P(f"M{X+440},{G-66} h-128 q-14,0 -14,-16 v-58 l40,-76 q8,-12 22,-12 h80 z",BRK);P(f"M{X+346},{G-206} h48 v64 h-80 z",SKY)
for wx in(X+366,X+740):C(wx,G-36,37,INK);C(wx,G-36,16,COND)
# dumpsters
poly([(X+1712,G-124),(X+1886,G-124),(X+1874,G-14),(X+1724,G-14)],GRND);R(X+1704,G-140,190,18,"#3F6A2E",5);C(X+1744,G-9,10,INK);C(X+1856,G-9,10,INK)
for k in range(4):R(X+1742+k*34,G-112,8,84,"#3F6A2E")
R(X+60,G,520,16,"#F7F8F9")
person(X+1500,G-92,.98,1,skin=0,cap=True,lh=(66,-120),rh=(94,-102),lf=(-32,0),rf=(28,0),glove=INK)
hx,hy=at(X+1500,G-92,.98,1,(66,-120));L([(hx-34,hy-12),(hx+80,hy+58)],INK,9);spray(hx+80,hy+58,X+1700,G-26,40)
person(X+190,G,1,1,skin=3,hairstyle="short",hair="#A0522D",lh=(56,-150),rh=(34,-124),lf=(-26,0),rf=(24,0))
hx,hy=at(X+190,G,1,1,(56,-150));L([(hx-10,hy-50),(hx+44,G-22)],WOODD,8);poly([(hx+26,G-28),(hx+66,G-28),(hx+86,G),(hx+18,G)],YELD)
# ---------------------------------------------------------------- 4 tower and glass
X=3*W
tree(X+150,G,1.0);shrub(X+300,G,220,60);tree(X+640,G,.86)
T=X+980
R(T,0,940,G,BRK);R(T,0,26,G,BRKD)
cols=5;cw=(940-26-40)/cols
for r in range(4):
    for c in range(cols):
        wx=T+46+c*cw;wy=-30+r*172;dirty=(r==2 and c>=3) or r==3
        R(wx,wy,cw-24,142,"#A8B4B0" if dirty else GLS,3)
        if dirty:
            for k in range(5):L([(wx+14+k*30,wy+14+random.random()*30),(wx+12+k*30,wy+70+random.random()*60)],"#8D9A95",5)
        else:poly([(wx+18,wy+142),(wx+74,wy),(wx+104,wy),(wx+48,wy+142)],SKY,'opacity=".8"')
        R(wx-6,wy+142,cw-12,10,BRKD)
# swing stage
sy=478
for cx in(T+120,T+640):L([(cx,0),(cx,sy)],INK,4)
person(T+260,sy,.86,-1,skin=2,cap=True,lh=(74,-204),rh=(20,-116),lf=(-18,0),rf=(20,0),glove=INK)
hx,hy=at(T+260,sy,.86,-1,(74,-204));L([(hx,hy+14),(hx-4,hy-34)],INK,8);R(hx-46,hy-48,84,13,INK,4)
person(T+505,sy,.86,1,skin=1,cap=True,lh=(76,-200),rh=(22,-112),lf=(-20,0),rf=(20,0),glove=INK)
hx,hy=at(T+505,sy,.86,1,(76,-200));L([(hx,hy+14),(hx+4,hy-32)],INK,8);R(hx-38,hy-46,84,13,INK,4)
R(T+84,sy-6,596,20,YEL,4);R(T+84,sy-74,596,7,YELD,3)
for cx in range(int(T+84),int(T+690),99):R(cx,sy-74,6,70,YELD)
bucket(T+380,sy-4,WHT)
# entrance
R(T,G-262,940,20,INK);R(T+60,G-242,820,242,CONL)
for k in range(6):R(T+72+k*134,G-232,124,232,SKY,2);poly([(T+92+k*134,G),(T+150+k*134,G-232),(T+176+k*134,G-232),(T+118+k*134,G)],WHT,'opacity=".55"')
for k in(2,3):R(T+72+k*134,G-232,124,232,"none",2,f'stroke="{INK}" stroke-width="7"')
R(T+446,G-146,7,60,INK,3);R(T+486,G-146,7,60,INK,3)
R(T,G,940,H-G,COND);R(T,G,940,16,"#F7F8F9")
person(T+190,G,1,-1,skin=4,shirt="#5B6B84",trs=INK,hairstyle="long",hair="#3A2418",lh=(26,-112),rh=(-10,-108),lf=(-26,0),rf=(28,0),tag=False)
hx,hy=at(T+190,G,1,-1,(26,-112));R(hx-34,hy+4,66,48,WOODD,6)
# ---------------------------------------------------------------- interiors
C0=G-452
def room(i,wall):
    X=i*W;R(X,C0,W,G-C0,wall);R(X,C0-26,W,26,INK);return X
# 5 lobby
X=room(4,"#F4F5F6")
R(X,C0,30,G-C0,BRKD)
for k in range(3):R(X+90+k*150,C0+60,138,G-C0-60,SKY,2);poly([(X+110+k*150,G),(X+176+k*150,C0+60),(X+206+k*150,C0+60),(X+140+k*150,G)],WHT,'opacity=".6"')
R(X+840,C0+0.1,620,G-C0,WOOD);
for k in range(1,16):R(X+840+k*39,C0,3,G-C0,WOODD,0,'opacity=".5"')
for k in(960,1150,1340):L([(X+k,C0),(X+k,C0+92)],INK,4);P(f"M{X+k-44},{C0+128} a44,40 0 0 1 88,0 z",INK);R(X+k-30,C0+128,60,8,YEL,3)
person(X+1130,G,1,-1,skin=2,shirt=WHT,trs=INK,hairstyle="bun",lh=(48,-138),rh=(30,-134),tag=False)
R(X+930,G-122,440,122,WHT,4);R(X+914,G-136,472,20,INK,4);R(X+1250,G-184,76,50,INK,4);R(X+1282,G-138,12,8,INK)
plant(X+760,G,1.25);plant(X+1590,G,1.05)
person(X+600,G,1,1,skin=0,hairstyle="short",lh=(66,-110),rh=(48,-124),lf=(-28,0),rf=(28,0))
hx,hy=at(X+600,G,1,1,(66,-110));L([(hx-22,hy-44),(hx+52,G-10)],INK,8);R(hx+10,G-14,110,14,YEL,5)
R(X+1720,C0+110,130,150,WHT,4,f'stroke="{COND}" stroke-width="5"');C(X+1770,C0+170,24,YEL);R(X+1750,C0+206,80,30,GLSD,2)
# 6 restrooms
X=room(5,"#E4EEF2")
for y in range(C0+44,G,44):R(X,y,W,2,"#D2E0E6")
for x in range(0,W,88):R(X+x,C0,2,G-C0,"#D2E0E6")
R(X-14,C0,28,G-C0,INK)
for k in range(3):
    R(X+120+k*190,C0+88,150,170,WHT,8);R(X+130+k*190,C0+98,130,150,SKY,5);poly([(X+146+k*190,C0+248),(X+196+k*190,C0+98),(X+222+k*190,C0+98),(X+172+k*190,C0+248)],WHT,'opacity=".7"')
    P(f"M{X+142+k*190},{G-150} h106 q0,46 -53,46 q-53,0 -53,-46 z",WHT);L([(X+195+k*190,G-154),(X+195+k*190,G-184),(X+216+k*190,G-184)],COND,8)
R(X+100,G-156,590,16,INK,3);R(X+110,G-60,570,60,INK,0,'opacity=".08"')
for k in range(3):
    R(X+1240+k*200,C0+110,186,G-C0-150,WHT if k!=1 else CONL,3);R(X+1236+k*200,C0+96,8,G-C0-96,INK);R(X+1262+k*200,G-200,14,14,YEL,3)
R(X+1236,C0+96,608,12,INK)
person(X+960,G,1,-1,skin=3,hairstyle="bun",hair="#7A4A2A",lh=(62,-128),rh=(44,-160),lf=(-30,0),rf=(26,0),glove="#4E8FB0")
hx,hy=at(X+960,G,1,-1,(62,-128));L([(hx+30,hy-66),(hx-52,G-14)],WOODD,8)
for k in range(7):L([(hx-52,G-20),(hx-92+k*13,G-3)],WHT,9)
for k in range(7):L([(hx-52,G-20),(hx-89+k*13,G-3)],COND,3)
bucket(X+1090,G);wetsign(X+760,G)
# 7 floors + high dusting
X=room(6,"#F4F5F6");R(X-14,C0,28,G-C0,INK)
for k in range(3):R(X+980+k*300,C0+70,210,190,SKY,3);R(X+980+k*300+101,C0+70,8,190,WHT);R(X+970+k*300,C0+258,230,10,COND)
# open ceiling services to dust
R(X+40,C0+16,820,34,COND,17);
for k in range(6):R(X+90+k*145,C0,8,20,INK);R(X+80+k*145,C0+14,28,38,"#A4AAB2",4)
person(X+250,G,1,1,skin=1,cap=True,lh=(52,-196),rh=(38,-160),lf=(-26,0),rf=(26,0),glove=INK)
hx,hy=at(X+250,G,1,1,(52,-196));L([(hx-22,hy+62),(hx+64,C0+88)],COND,8);C(hx+70,C0+72,27,BRK);
for t in range(0,360,30):C(hx+70+24*math.cos(math.radians(t)),C0+72+24*math.sin(math.radians(t)),9,BRK)
# buffer
person(X+620,G,1,1,skin=2,hairstyle="short",lh=(70,-134),rh=(66,-128),lf=(-32,0),rf=(24,0))
hx,hy=at(X+620,G,1,1,(70,-134));L([(hx-6,hy),(hx+86,G-50)],INK,11);R(hx+54,G-66,96,38,YEL,10);R(hx+30,G-28,146,26,INK,9);R(hx+76,G-84,46,22,INK,6)
# carpet extractor
person(X+1380,G,1,-1,skin=4,hairstyle="long",hair="#2B1B14",lh=(66,-130),rh=(60,-122),lf=(-32,0),rf=(24,0))
hx,hy=at(X+1380,G,1,-1,(66,-130));L([(hx+4,hy),(hx-46,G-120)],INK,11);R(hx-150,G-128,126,92,YEL,10);R(hx-138,G-152,72,30,GLSD,5);R(hx-172,G-38,160,24,INK,6);C(hx-44,G-16,16,INK)
for k in range(3):P(f"M{hx-182-k*16},{G-30-k*30} q-16,-12 0,-24 q16,-12 0,-24","none",f'stroke="{COND}" stroke-width="6" stroke-linecap="round"')
plant(X+1720,G,1.1)
# 8 cubicle, evening
X=room(7,"#ECEFF3");R(X-14,C0,28,G-C0,INK)
R(X+90,C0+56,560,210,"#2E3A55",3);C(X+560,C0+110,24,"#F6E7B4")
for bx,bw,bh in((110,70,100),(190,90,140),(290,60,84),(360,100,120),(470,60,70),(540,90,100)):
    R(X+bx,C0+266-bh,bw,bh,"#1F2840")
    for q in range(5):R(X+bx+10+(q%3)*18,C0+266-bh+14+(q//3)*26,9,12,YEL,0,'opacity=".85"')
for k in(276,464):R(X+k,C0+56,8,210,WHT)
def cubicle(x,lit=True):
    R(x,G-214,18,214,"#8792A2",4);R(x,G-214,470,120,"#A7B1BF",5);R(x+8,G-206,454,104,"#B7C0CC",4)
    R(x+22,G-108,436,16,WOOD,3);R(x+436,G-92,12,92,INK);R(x+36,G-92,12,92,INK);R(x+300,G-92,120,78,WHT,3);R(x+345,G-66,30,6,COND,3)
    R(x+176,G-196,116,72,INK,5);R(x+183,G-189,102,58,SKY if lit else "#59606E",2);R(x+228,G-126,12,16,INK);R(x+206,G-113,56,6,INK,3)
    R(x+48,G-190,40,44,YEL,2);R(x+94,G-184,36,38,WHT,2);R(x+340,G-128,26,20,WHT,4)
cubicle(X+140,False);cubicle(X+760);cubicle(X+1380,False)
person(X+690,G,1,-1,skin=0,hairstyle="bun",lh=(76,-146),rh=(20,-116),lf=(-26,0),rf=(26,0),glove="#4E8FB0")
hx,hy=at(X+690,G,1,-1,(76,-146));P(f"M{hx-24},{hy-6} q22,-14 40,2 q6,18 -8,26 q-24,4 -34,-8 z",WHT)
person(X+1306,G,1,1,skin=1,cap=False,hair="#4A2D1C",lh=(60,-116),rh=(44,-112),lf=(-28,0),rf=(26,0))
hx,hy=at(X+1306,G,1,1,(60,-116))

R(hx+4,hy-2,60,74,INK,8);R(hx+10,hy-10,48,10,TRO,4)
# interior floors: stone / tile / split / carpet
R(4*W,G,W,H-G,ASPH2);R(4*W,G,W,16,"#F2EDE4")
R(5*W,G,W,H-G,ASPH2);R(5*W,G,W,16,"#CFE0E7")
R(6*W,G,W,H-G,ASPH2);R(6*W,G,960,16,"#D9CDBB");R(6*W+960,G,960,16,"#5B6B84");R(6*W+300,G,560,16,"#FBF7EF")
R(7*W,G,W,H-G,ASPH2);R(7*W,G,W,16,"#5B6B84")
body="\n".join(o)
def svg(x,w,fn):open(fn,"w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} 0 {w} {H}" width="{w}" height="{H}">{body}</svg>')
svg(0,8*W,"panorama.svg")
for i in range(8):svg(i*W,W,f"scene-{i+1}.svg")

# ================================================================ extra scenes
def new():o.clear()
def save(fn,w=W,h=H,y=0):open(fn,"w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 {y} {w} {h}" width="{w}" height="{h}">{"".join(o)}</svg>')
# hospital -> office
new();x=0
while x<W:
    w=random.choice([90,120,150,180]);h=random.randint(110,260);R(x,G-h,w,h,"#F1F3F5");x+=w+random.choice([0,24,40])
R(0,G,W,H-G,COND);R(0,G,W,16,CON)
R(120,G-330,620,330,WHT,4,f'stroke="{COND}" stroke-width="5"');R(300,G-420,250,420,WHT,4,f'stroke="{COND}" stroke-width="5"')
R(383,G-396,18,96,GLSD,2);R(449,G-396,18,96,GLSD,2);R(383,G-357,84,18,GLSD,2)
for r in range(2):
    for c in range(8):
        wx=146+c*74
        if not 290<wx<530:R(wx,G-296+r*86,50,56,GLS,3)
for c in range(3):R(322+c*74,G-256,58,60,GLS,3)
R(330,G-150,190,14,INK,3);R(352,G-136,146,136,SKY);R(423,G-136,5,136,INK);
for wx in(150,224,560,634):R(wx,G-104,50,56,GLS,3)
R(1180,G-430,600,430,BRK);R(1180,G-442,600,16,BRKD)
for r in range(4):
    for c in range(6):
        if r<3:R(1206+c*94,G-404+r*92,74,64,GLS,3)
R(1180,G-128,600,12,INK);R(1200,G-116,560,116,SKY)
for c in range(1,6):R(1200+c*93,G-116,5,116,INK)
person(900,G,1,1,skin=2,hairstyle="short",lh=(44,-104),rh=(30,-100),lf=(-34,0),rf=(34,0));hx,hy=at(900,G,1,1,(44,-104));L([(hx-26,hy),(hx-22,hy-16),(hx+22,hy-16),(hx+26,hy)],INK,4);R(hx-38,hy,76,50,WHT,5,f'stroke="{INK}" stroke-width="4"');R(hx-22,hy+18,44,7,YEL,2);R(hx-22,hy+31,28,7,COND,2)
person(1070,G,1,1,skin=3,hairstyle="bun",hair="#7A4A2A",lh=(50,-110),rh=(28,-104),lf=(-30,0),rf=(32,0));hx,hy=at(1070,G,1,1,(50,-110));bucket(hx,hy+92)
save("scene-medical.svg")
# team line-up
new();R(0,G,W,H-G,ASPH2);R(0,G,W,16,YEL)
s=1.62
P_=[(230,1,0,"short",False,INK,(44,-104),(30,-104)),(590,1,3,"bun",False,"#7A4A2A",(40,-100),(28,-100)),(960,-1,2,"short",True,INK,(50,-134),(34,-100)),(1330,-1,1,"long",False,"#4A2D1C",(38,-102),(26,-104)),(1690,-1,4,"short",True,INK,(48,-110),(28,-104))]
for x,f,sk,hs,cap,hr,lh,rh in P_:person(x,G,s,f,skin=sk,hairstyle=hs,cap=cap,hair=hr,lh=lh,rh=rh,lf=(-20,0),rf=(20,0))
hx,hy=at(230,G,s,1,(44,-104));L([(hx-8,hy-150),(hx+20,G-26)],WOODD,11);R(hx-46,G-30,130,26,INK,6)
hx,hy=at(590,G,s,1,(40,-100));bucket(hx,hy+92)
hx,hy=at(960,G,s,-1,(50,-134));R(hx-52,hy-66,84,112,WOODD,6);R(hx-44,hy-54,68,92,WHT,3);[L([(hx-34,hy-36+k*20),(hx+12,hy-36+k*20)],COND,6) for k in range(4)]
hx,hy=at(1330,G,s,-1,(38,-102));R(hx-34,hy-4,64,86,SKY,8);R(hx-16,hy-30,28,30,WHT,4);R(hx-34,hy-36,40,14,YEL,4)
hx,hy=at(1690,G,s,-1,(48,-110));L([(hx+8,hy+40),(hx-46,hy-150)],COND,10);R(hx-114,hy-168,130,20,INK,5)
save("scene-team.svg")
# response: flooded corridor
new();R(0,G-452,W,452,"#F4F5F6");R(0,G-478,W,26,INK);R(0,G,W,H-G,ASPH2);R(0,G,W,16,"#CFE0E7")
P(f"M640,{G+2} q90,-22 230,-16 q160,-16 330,4 q150,-4 190,14 z",GLSD);P(f"M720,{G+2} q90,-12 210,-9 q180,-8 330,7 z",GLS)
L([(980,G-452),(980,G-330)],COND,18);
for k in range(6):P(f"M{980+(k%2)*10-5},{G-316+k*48} q-9,16 0,22 q9,-6 0,-22 z",GLSD)
wetsign(560,G);person(1500,G,1,-1,skin=2,cap=True,lh=(66,-126),rh=(60,-118),lf=(-40,0),rf=(34,0));hx,hy=at(1500,G,1,-1,(66,-126))
L([(hx,hy),(hx-54,G-60),(hx-92,G-10)],COND,9);R(hx-130,G-14,58,14,INK,4)
R(1600,G-150,120,116,YEL,12);R(1590,G-160,140,22,INK,6);C(1622,G-18,18,INK);C(1700,G-18,18,INK);L([(hx-40,G-66),(1560,G-40),(1604,G-96)],INK,9)
person(330,G,1,1,skin=3,shirt="#5B6B84",trs=INK,hairstyle="short",hair="#5A3825",lh=(34,-224),rh=(22,-104),lf=(-18,0),rf=(18,0),tag=False);hx,hy=at(330,G,1,1,(34,-224));R(hx-14,hy-24,14,34,INK,4)
R(60,G-250,120,250,WOOD,3);C(160,G-120,7,INK)
save("scene-response.svg")
