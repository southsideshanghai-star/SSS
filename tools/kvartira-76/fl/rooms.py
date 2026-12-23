# ================================================================= living room
def living():
  with room('liv'):
    X1,X2,Zb,Zf,t,D1,D2=3.72,6.36,6.8,7.12,.025,4.29,5.79;top=H-.03;cab=.58;cb=cab+.03
    # walnut wall unit
    B(X1,6.782,X2,Zb,cb,top,'walnut',0,grain='y',hide='z-')
    for a,b in((X1,X1+t),(D1-t/2,D1+t/2),(D2-t/2,D2+t/2),(X2-t,X2)):B(a,Zb,b,Zf,cb,top,'walnut',.002,grain='y')
    B(X1,Zb,X2,Zf,top,H-.002,'walnut',.002);B(X1+.03,Zb,X2-.03,Zf-.05,0,.07,'walnutD',.002);B(X1,Zb,X2,Zf-.006,.07,cab,'walnutD',.002);B(X1,Zb,X2,Zf+.018,cab,cb,'walnut',.003)
    n=6;w=(X2-X1)/n
    for i in range(n):B(X1+i*w+.0015,Zf-.006,X1+(i+1)*w-.0015,Zf+.012,.075,cab-.02,'walnut',.002,grain='y')
    SH=[.97,1.3,1.62,1.94,2.3];cols=[(X1+t,D1-t/2),(D2+t/2,X2-t)]
    for a,b in cols:
        for y in SH:B(a,Zb,b,Zf-.004,y,y+.022,'walnut',.002)
    ca,c2=D1+t/2,D2-t/2;B(ca,Zb,c2,Zf-.004,1.94,1.975,'walnut',.002);B(ca,Zb,c2,Zf-.004,2.3,2.322,'walnut',.002)
    # ribbed panel behind the television
    k=int((c2-ca)/.03)
    for i in range(k):q=(c2-ca)/k;B(ca+i*q+.003,Zb,ca+(i+1)*q-.003,Zb+.012,cb,1.94,'walnut',.003,grain='y',cls='V',sub=.12)
    B(4.36,Zb+.03,5.72,Zb+.062,.95,1.72,'black',.006);B(4.368,Zb+.062,5.712,Zb+.0635,.958,1.712,'tv',0,cls='N');B(4.60,6.87,5.48,6.96,cb,cb+.06,'black',.014,2)
    comp=[]
    for a,b in cols:
        y0=cb
        for y in SH+[top]:comp.append((a,b,y0,y));y0=y+.022
    comp+=[(ca,c2,1.975,2.3),(ca,c2,2.322,top)]
    for a,b,y0,y1 in comp:
        B(a+.01,Zf-.045,b-.01,Zf-.035,y1-.006,y1-.001,'line',0,cls='N');light('AREA',(a+b)/2,y1-.008,Zf-.05,(b-a)*5.5,2900,'e',sx=b-a-.03,sz=.02,dir='down')
    la,lb=cols[0];ra,rb_=cols[1];s=lambda y:y+.022;f=Zf-.03
    books(la+.02,f,cb,.5,.21,1);books(la+.02,f,s(.97),.24,.21,2);ph('ceramic_vase_02',la+.39,6.95,s(.97),sc=.72);books(la+.02,f,s(1.3),.5,.21,3);ph('ceramic_vase_01',la+.13,6.95,s(1.62),sc=.7);ph('carved_wooden_elephant',la+.38,6.97,s(1.62),30,1.5);books(la+.02,f,s(1.94),.3,.21,4);stack(la+.42,6.96,s(1.94),4,3,.8);stack(la+.17,6.96,s(2.3),3,1);ph('wooden_bowl_02',la+.42,6.96,s(2.3),0,1.2)
    books(ra+.02,f,cb,.5,.21,5);books(ra+.02,f,s(.97),.3,.21,6);ph('potted_plant_04',ra+.42,6.96,s(.97),20,.95);books(ra+.02,f,s(1.3),.5,.21,7);ph('wicker_basket_02',ra+.17,6.955,s(1.62),0,1.05,objs=[0]);books(ra+.32,f,s(1.62),.19,.2,8,.24);books(ra+.02,f,s(1.94),.5,.21,9,.3);ph('ceramic_vase_04',ra+.16,6.95,s(2.3),0,.95);stack(ra+.39,6.96,s(2.3),4,5,.85)
    books(ca+.05,f,1.975,.86,.21,10);stack(ca+1.2,6.96,1.975,4,8);ph('ceramic_vase_02',ca+1.2,6.96,2.115,0,.5)
    ph('ceramic_vase_02',ca+.22,6.95,2.322,0,.95);books(ca+.5,f,2.322,.45,.21,11);ph('brass_vase_02',ca+1.24,6.95,2.322,0,.6)
    light('AREA',(X1+X2)/2,.06,Zf-.045,2.5,2800,'e',sx=X2-X1-.1,sz=.015,dir='down');B(X1+.05,Zf-.06,X2-.05,Zf-.05,.052,.06,'line',0,cls='N')
    # sofa with the chaise on the dining side: the way to the balcony stays open
    with frame(5.215,10.13,180):
        h,D,CL,cw,aw=1.24,.96,1.66,.86,.17
        for x,z in((-h+.1,.1),(h-.1,.1),(-h+.1,D-.1),(h-.1,CL-.1),(h-cw+.1,CL-.1),(0,D-.1)):cyl(x,z,.017,0,.115,'woodD',rt=.022)
        softbox(-h,.02,h-cw+.02,D-.03,.115,.30,'sofa',.03,.002,1,.09,.001);softbox(h-cw,.02,h,CL-.03,.115,.30,'sofa',.03,.002,2,.09,.001)
        softbox(-h+aw+.01,.0,h,.23,.28,.69,'sofa',.06,.012,3,.07,.003,seam=True,sm='pipe');softbox(-h,.0,-h+aw,D-.02,.28,.60,'sofa',.055,.012,4,.07,.003,seam=True,sm='pipe')
        x0,x1=-h+aw+.004,h-cw-.004;m=(x1-x0)/2
        for i in range(2):softbox(x0+i*m+.003,.2,x0+(i+1)*m-.003,D+.005,.29,.455,'sofaL',.05,.022,5+i,.055,.004,seam=True,sm='pipe')
        softbox(h-cw+.003,.2,h-.002,CL+.005,.29,.455,'sofaL',.05,.022,8,.055,.004,seam=True,sm='pipe')
        for i,(a,b) in enumerate(((x0,x0+m),(x0+m,x1),(h-cw,h-.01))):
            with frame((a+b)/2,.30,0,.44,-13):softbox(-(b-a)/2+.006,-.085,(b-a)/2-.006,.085,0,.43,'sofaL',.08,.03,11+i,.05,.006)
        with frame(-.80,.47,-10,.655,68):asset('cushA','cush1',sc=1.0) if False else None
        for x,z,d,n,mm,sc,rr in((-.80,.50,-14,'cushA','cush1',.98,66),(-.46,.52,8,'cushB','cush2',.95,60),(.98,.50,12,'cushA','cush3',1.0,66),(.62,.53,-9,'cushB','cush1',.9,60)):
            z_=np.load(S+f'fl/cache/s_{n}.npz');hh=np.ptp(z_['P'][:,2])*sc
            with frame(x,z,d,.462+hh*.5*math.sin(math.radians(rr))+.0,rr,0,sc):
                P=z_['P']-(z_['P'].max(0)+z_['P'].min(0))/2;cloth(P*[1,.62,1],recalc(P*[1,.62,1],z_['T']),z_['UV'],z_['T'],mm)
        # blanket laid neatly over the arm
        path=smooth([(-h-.012,.33,0),(-h-.012,.45,0),(-h-.010,.57,0),(-h+.025,.615,0),(-h+aw/2,.622,0),(-h+aw-.02,.612,0),(-h+aw+.012,.56,0),(-h+aw+.014,.48,0)],8);path=np.array(path);n=len(path);k=26;P=np.zeros((n,k,3));v=np.linspace(0,1,k)
        for i_ in range(n):
            P[i_]=path[i_];P[i_,:,2]=.30+.44*v+.010*math.sin(i_*.23);P[i_,:,0]+=.004*np.sin(v*17+i_*.15)*(1 if path[i_][0]<-h+aw/2 else -1);P[i_,:,1]+=.003*np.sin(v*11+i_*.2)
        grid(P,'throw',thick=.011)
    # rug, walnut table
    rb(5.2,.007,8.55,2.75,.013,2.3,'rugL',.005,1,cls='L',uvo=np.array([.2,.1]))
    slab(5.45,8.36,.86,.80,.30,.345,'walnut',.05,.004);
    for x,z in((5.09,8.03),(5.81,8.03),(5.09,8.69),(5.81,8.69)):rb(x,.155,z,.055,.29,.055,'walnut',.006,2,grain='y')
    slab(5.45,8.36,.76,.70,.115,.135,'walnut',.03,.003);stack(5.28,8.42,.135,3,7,1.1,12)
    d=stack(5.30,8.22,.345,2,4,1.15,-8);ph('ceramic_vase_01',5.68,8.52,.345,0,.62);vase_branches(5.68,8.52,.345-.13,3,'ceramic_vase_01',.42,4) if False else None
    ph('wooden_bowl_01',5.62,8.22,.345,0,.8);ph('food_pears_asian_01',5.62,8.22,.365,0,.95);
    with frame(5.30,8.22,20,.345+d):lathe([(0,0),(.03,0),(.036,.012),(.041,.075),(.0385,.075),(.034,.012),(0,.008)],'ceram',0,0,0,28);tube(smooth([(.038,.06,0),(.062,.058,0),(.06,.026,0),(.036,.022,0)],5),.0045,'ceram',8)
    art(4.78,1.56,ZB-.002,.62,.82,180,0);art(5.58,1.56,ZB-.002,.62,.82,180,1)
    # ceiling: floating panel with a hidden light, slot along the wall unit, two light lines down the sofa wall
    x1,x2,z1,z2=4.25,6.15,7.72,9.55;B(x1,z1,x2,z2,2.585,2.615,'ceil',.003,zone='c');B(x1+.12,z1+.12,x2-.12,z2-.12,2.615,H,'ceil',0,zone='c',hide='y+')
    for a,b,c,d_ in((x1+.05,z1+.05,x2-.05,z1+.062),(x1+.05,z2-.062,x2-.05,z2-.05),(x1+.05,z1+.062,x1+.062,z2-.062),(x2-.062,z1+.062,x2-.05,z2-.062)):
        B(a,b,c,d_,2.615,2.622,'line',0,cls='N',zone='c');light('AREA',(a+c)/2,2.63,(b+d_)/2,max(c-a,d_-b)*13,2900,'e',sx=c-a,sz=d_-b,dir='up')
    for x,z in((4.75,8.2),(5.65,8.2),(4.75,9.1),(5.65,9.1)):
        lathe([(.026,0),(.036,.001),(.038,.004)],'black',x,z,2.5815,20,zone='c');lathe([(0,0),(.026,0)],'bulb',x,z,2.5835,16,zone='c');p=PARTS[-1];p['N']*=-1;p['T']=p['T'][:,[0,2,1]];p['cls']='N';light('SPOT',x,2.575,z,7,2900,'e',.025,ang=95,blend=.8)
    for x in(4.12,6.30):
        B(x-.008,ZB-.008,x+.008,ZB,.08,H,'line',0,cls='N');B(x-.008,9.62,x+.008,ZB,H-.008,H,'line',0,cls='N',zone='c');light('AREA',x,H/2,ZB-.012,13,2900,'e',sx=.016,sz=H-.2,dir='-z')
    # side table and basket by the sofa
    ph('wicker_basket_02',3.72,9.86,0,0,1.55,objs=[0]);softbox(3.60,9.75,3.84,9.98,.22,.40,'throw',.05,.02,4,.05,.008)
    switch(3.62,1.0,6.785,0,2);switch(2.36,1.0,6.785,0,1)
# ================================================================= window bay
def bay():
  with room('liv'):
    with frame(7.66,9.28,222):
        O=ph_load('modern_arm_chair_01');A=np.concatenate([o['P'] for o in O]);c=np.array([(A[:,0].min()+A[:,0].max())/2,0,(A[:,2].min()+A[:,2].max())/2])
        for o,m in zip(O,(None,None)):add(o['P']-c,o['N'],o['UV'],o['T'],'ph:'+o['mat'])
    with frame(7.60,9.24,222,.50,58):
        z_=np.load(S+'fl/cache/s_cushB.npz');P=z_['P']-(z_['P'].max(0)+z_['P'].min(0))/2;P=(P*[1,.6,1])*.92+[0,.0,-.0];cloth(P,recalc(P,z_['T']),z_['UV'],z_['T'],'cush3')
    # round side table with a book and a glass
    slab(7.20,8.80 if False else 9.86,.42,.42,.50,.52,'walnut',.2099,.004,n=10,top='V');cyl(7.20,9.86,.014,.02,.5,'metal');cyl(7.20,9.86,.14,0,.018,'metal');stack(7.18,9.88,.52,2,9,.85,20)
    with frame(7.31,9.80,0,.52):lathe([(0,0),(.03,0),(.034,.01),(.036,.085),(.0335,.085),(.031,.012),(0,.009)],'ceram',0,0,0,24)
    # arc floor lamp behind the chair
    cyl(8.12,9.97,.14,0,.022,'metal');tube(smooth([(8.12,.02,9.97),(8.12,.9,9.97),(8.10,1.45,9.95),(7.98,1.70,9.82),(7.82,1.66,9.66)],8),.009,'metal',8)
    lathe([(.17,0),(.13,.2),(.128,.2),(.167,.002)],'shade',7.82,9.66,1.42,36);sph(7.82,9.66,1.50,.04,'bulb');PARTS[-1]['cls']='N';light('POINT',7.82,1.50,9.66,22,2800,'e',.04)
    pot(7.42,7.06,.19,.36,'pot');ph('pachira_aquatica_01',7.42,7.06,.32,60,.95,objs=[2,6]);
    pot(8.06,7.10,.12,.22,'potD');ph('calathea_orbifolia_01',8.06,7.10,.19,30,1.1,objs=[0])
    for a,b,s in((7.0,7.42,1),(9.80,10.12,2)):curtain(8.17,a,b,.015,2.615,'curtain',seed=s)
    B(8.145,6.80,8.195,10.15,2.62,2.65,'white',.003);
    downlist([(7.6,7.55),(7.6,8.85)],w=8);switch(6.945,1.0,7.60,90,1) if False else None
# ================================================================= kitchen
def front(x1,x2,y1,y2,z,m,grain='y',t=.02):B(x1+.0015,z-t,x2-.0015,z,y1+.0015,y2-.0015,m,.0022,grain=grain)
def kitchen():
  with room('liv'):
    st='stone';D=.6;ct=.9
    # ---- run along the blind wall x=0, fronts to +x. local x = -(z), so use a frame: local +z -> +x
    def L(z):return -(z-8.475)   # local x of a plan z, frame origin at z=8.475
    with frame(0,8.475,90):
        zs=[(7.44,7.84,'dr'),(7.84,8.44,'oven'),(8.44,9.04,'dw'),(9.04,9.64,'sink'),(9.64,10.165,'dr')]
        B(L(10.165),0,L(6.785),D-.022,.1,.86,'white2',0,hide='y+');B(L(10.165),0,L(7.40),D-.06,0,.1,'plinth',0)
        front(L(7.44),L(7.385),.1,.835,D,'front')
        for a,b,k in zs:
            x1,x2=L(b),L(a)
            if k=='oven':continue
            if k=='dr':
                for y1,y2 in((.1,.45),(.45,.835 if b<9 else .835)):front(x1,x2,y1,y2,D,'front')
            else:front(x1,x2,.1,.835,D,'front')
        B(L(10.165),D-.05,L(7.40),D-.022,.835,.86,'metal',0)
        # oven under the hob
        a,b=L(8.44),L(7.84);B(a+.002,D-.03,b-.002,D+.0,.1,.225,'front',.002);B(a+.003,D-.03,b-.003,D-.002,.228,.832,'blackG',.003);B(a+.05,D-.004,b-.05,D-.0005,.30,.67,'tv',0,cls='N');B(a+.003,D-.004,b-.003,D+.0005,.735,.737,'metal',0,cls='V')
        tube(fillet([(a+.05,.70,D-.002),(a+.05,.70,D+.035),(b-.05,.70,D+.035),(b-.05,.70,D-.002)],.01),.007,'steel',10);
        for x in(-.18,.18):
            with frame((a+b)/2+x,D-.002,0,.785,90):cyl(0,0,.018,0,.02,'steel',bev=.003)
        B((a+b)/2-.05,D-.003,(a+b)/2+.05,D-.0005,.775,.797,'clock',0,cls='N')
        # worktop with a sink cut-out
        sz1,sz2,sd1,sd2=L(9.60),L(9.08),.11,.49;e=D+.018
        for x1,z1,x2,z2 in((L(10.165),0,sz1,e),(sz2,0,L(6.785),e),(sz1,0,sz2,sd1),(sz1,sd2,sz2,e)):B(x1,z1,x2,z2,.86,ct,st,.0025 if False else 0,grain='x')
        for x1,z1,x2,z2,hd in((sz1-.004,sd1-.004,sz1,sd2+.004,'x-'),(sz2,sd1-.004,sz2+.004,sd2+.004,'x+'),(sz1,sd1-.004,sz2,sd1,'z-'),(sz1,sd2,sz2,sd2+.004,'z+')):B(x1,z1,x2,z2,.70,.894,'steel',0,hide=hd,cls='V',sub=.07)
        B(sz1,sd1,sz2,sd2,.698,.70,'steel',0,cls='V',sub=.07);lathe([(0,.0),(.04,.0),(.045,.002)],'chrome',(sz1+sz2)/2,.30,.7005,24)
        fx=(sz1+sz2)/2;cyl(fx,.055,.024,ct,ct+.012,'metal');tube(fillet([(fx,ct,.055),(fx,ct+.33,.055),(fx,ct+.33,.25),(fx,ct+.27,.25)],.055,10),.0125,'metal',12);tube([(fx,ct+.07,.055),(fx+.075,ct+.085,.055)],[.009,.006],'metal',8)
        # induction hob
        hx=(L(8.44)+L(7.84))/2;B(hx-.29,.055,hx+.29,.565,ct,ct+.005,'blackG',.002);
        for x,z,r in((-.145,.18,.075),(.145,.18,.09),(-.145,.42,.09),(.145,.42,.075)):lathe([(r-.0012,0),(r-.001,.0004),(r+.001,.0004),(r+.0012,0)],'steel',hx+x,z,ct+.0048,48)
        ph('pot_enamel_01',hx+.14,.19,ct+.005,35,.95) if False else None
        with frame(hx+.145,.18,0,ct+.0052):lathe([(0,0),(.085,0),(.092,.006),(.094,.115),(.097,.118),(.09,.118),(.088,.01),(0,.008)],'inox',0,0,0,40);lathe([(.0965,0),(.0965,.004),(.07,.016),(.02,.024),(0,.025)],'inox',0,0,.118,40);sph(0,0,.155,.013,'black');[tube(fillet([(s*.092,.09,-.03),(s*.125,.092,-.03),(s*.125,.092,.03),(s*.092,.09,.03)],.012),.005,'black',8) for s in(-1,1)]
        # wall cupboards to the ceiling, extractor over the hob, open shelves above the sink
        y0,y1,y2=1.46,2.12,H-.012;d=.34
        B(L(9.04),0,L(6.785),d-.022,y0,y2,'white2',.0);B(L(8.44),.0,L(7.84),d+.02,y0-.012,y0,'metal',.002);B(hx-.24,.05,hx+.24,.30,y0-.0135,y0-.012,'inox',0,cls='V')
        for a,b in((7.13,7.84),(7.84,8.44),(8.44,9.04)):
            front(L(b),L(a),y0,y1,d,'front2');front(L(b),L(a),y1,y2,d,'front2')
        for y in(1.50,1.83):B(L(10.16),0,L(9.045),.26,y,y+.028,'wood',.003)
        B(L(9.02),d-.05,L(7.15),d-.04,y0-.005,y0,'line',0,cls='N');light('AREA',(L(9.02)+L(7.15))/2,y0-.01,d-.06,24,3000,'b',day=.7,sx=1.86,sz=.02,dir='down')
        B(L(10.16),.20,L(9.05),.21,1.495,1.50,'line',0,cls='N');light('AREA',(L(10.16)+L(9.05))/2,1.49,.18,12,3000,'b',day=.7,sx=1.08,sz=.02,dir='down')
        B(L(10.165),0,L(6.80),.01,ct,1.46,st,0,grain='x',hide='z-')
        # crockery on the shelves
        def plates(x,z,y,n,r):
            for i in range(n):lathe([(0,.002),(r*.55,0),(r,.012),(r*.99,.0145),(r*.55,.004),(0,.005)],'ceramW' if i%4 else 'ceram',x,z,y+i*.0075,36)
        def bowls(x,z,y,n,r,m='ceramW'):
            for i in range(n):lathe([(0,0),(r*.45,0),(r*.5,.006),(r*.85,.03),(r,.06),(r*.975,.06),(r*.8,.032),(r*.4,.009),(0,.008)],m,x,z,y+i*.018,32)
        def mug(x,z,y,a,m='ceramW'):
            with frame(x,z,a,y):lathe([(0,0),(.034,0),(.038,.006),(.04,.09),(.0375,.09),(.035,.01),(0,.007)],m,0,0,0,24);tube(smooth([(.038,.07,0),(.064,.068,0),(.064,.026,0),(.037,.022,0)],5),.005,m,8)
        plates(L(9.24),.13,1.528,9,.115);bowls(L(9.50),.13,1.528,5,.075);mug(L(9.68),.14,1.528,40);mug(L(9.80),.12,1.528,70,'pot');mug(L(9.92),.15,1.528,20);bowls(L(10.06),.12,1.528,3,.07,'pot')
        with frame(L(9.26),.13,0,1.858):ph('potted_plant_04',0,0,0,20,.9)
        for x,h_,r in((9.46,.2,.045),(9.57,.165,.045),(9.68,.13,.045)):
            with frame(L(x),.13,0,1.858):lathe([(0,0),(r,0),(r+.002,.005),(r+.002,h_-.02),(r,h_-.018)],'ceramW',0,0,0,28);cyl(0,0,r+.003,h_-.018,h_,'wood')
        ph('ceramic_vase_04',L(9.86),.13,1.858,0,.62);ph('wooden_bowl_02',L(10.04),.13,1.858,0,1.05)
        # on the worktop: boards, oil, spoons, soap
        with frame(L(7.62),.035,0,ct,-9):
            with frame(0,0,0,.225,90):ph('wooden_cutting_board',0,0,0,90,.95)
        with frame(L(7.42),.05,0,ct,-10):slab(0,.0,.2,.012,0,.012,'wood') if False else rb(0,.15,.0,.2,.3,.014,'walnut',.006,2,grain='y')
        with frame(L(7.72),.14,0,ct):
            lathe([(0,0),(.05,0),(.055,.008),(.058,.14),(.054,.14),(.05,.012),(0,.01)],'ceram',0,0,0,28)
            for i,(a,b,r_) in enumerate(((-.02,-8,0),(.02,9,120),(.0,3,240))):
                with frame(a,.005,r_,.05,0,b):tube([(0,0,0),(0,.2,0)],.0052,'wood',8);sph(0,0,.225,.026,'wood',.85,1.3,.3,16)
        for x,h_,m in((8.57,.24,'bottle'),(8.65,.19,'ceram')):
            with frame(L(x),.075,0,ct):lathe([(0,0),(.028,0),(.031,.005),(.031,h_*.62),(.012,h_*.78),(.0115,h_*.96),(.014,h_*.97),(.014,h_),(0,h_)],m,0,0,0,28)
        with frame(L(9.70),.09,0,ct):lathe([(0,0),(.03,0),(.032,.005),(.032,.13),(.012,.145),(.012,.16),(0,.16)],'potD',0,0,0,24);tube([(0,.16,0),(0,.185,0),(0,.185,.04)],.004,'metal',6)
        rb(L(9.83),ct+.013,.11,.1,.026,.065,'kid1',.008,2,cls='V')
        ph('wooden_bowl_01',L(8.80),.30,ct,0,.95)
        for i,(a,b) in enumerate(((.0,.03),(.055,-.035),(-.055,-.02),(.01,-.075))):ph('lemon' if i%2 else 'food_apple_01',L(8.80)+a,.30+b,ct+.03+.004*i,i*70,.92)
    # ---- short run along the bearing wall, fronts to +z
    with frame(0,6.78,0):
        B(.6,.005,1.655,D-.022,.1,.86,'white2',0,hide='y+x-');B(.6,.005,1.655,D-.06,0,.1,'plinth',0);front(.60,.655,.1,.835,D,'front')
        for a,b in((.655,1.155),(1.155,1.655)):
            for y1,y2 in((.1,.45),(.45,.835)):front(a,b,y1,y2,D,'front')
        B(.6,D-.05,1.655,D-.022,.835,.86,'metal',0);B(.618,.005,1.655,D+.018,.86,ct,st,0,grain='x',hide='x-');B(.012,.002,1.655,.012,ct,1.46,st,0,grain='x',hide='z-')
        y0,y1,y2=1.46,2.12,H-.012;d=.34;B(.34,.005,1.655,d-.022,y0,y2,'white2',0);front(.34,.36,y0,y2,d,'front2')
        front(.36,1.055,y1,y2,d,'front2');front(1.055,1.655,y1,y2,d,'front2');front(.36,1.055,y0,y1,d,'front2');front(1.055,1.655,1.86,y1,d,'front2')
        # built-in microwave next to the fridge, away from the hob
        B(1.058,d-.03,1.652,d+.002,1.465,1.855,'blackG',.003);B(1.09,d+.002,1.50,d+.003,1.50,1.82,'tv',0,cls='N');tube([(1.525,1.52,d+.02),(1.525,1.80,d+.02)],.006,'steel',8);B(1.56,d+.002,1.63,d+.003,1.76,1.785,'clock',0,cls='N')
        B(.40,d-.05,1.62,d-.04,y0-.005,y0,'line',0,cls='N');light('AREA',1.0,y0-.01,d-.06,14,3000,'b',day=.8,sx=1.2,sz=.02,dir='down')
        # coffee machine and kettle
        with frame(.98,.20,0,ct):
            rb(0,.16,0,.24,.32,.30,'black',.02,2);rb(0,.05,.19,.2,.03,.12,'inox',.006,2);rb(0,.27,.17,.22,.10,.09,'black',.015,2);cyl(0,.185,.028,.19,.222,'inox');rb(0,.325,-.02,.2,.012,.2,'inox',.004,1);B(-.05,.2155,.05,.217,.262,.285,'clock',0,cls='N')
        with frame(1.42,.22,30,ct):
            lathe([(0,0),(.075,0),(.078,.006),(.078,.022)],'black',0,0,0,32);lathe([(.072,.022),(.074,.03),(.066,.13),(.052,.185),(.05,.19),(.0,.198)],'inox',0,0,0,36);sph(0,0,.206,.012,'black');tube(smooth([(-.05,.18,0),(-.105,.185,0),(-.118,.12,0),(-.09,.06,0),(-.073,.05,0)],6),.0085,'black',10);tube([(.055,.12,0),(.095,.165,0)],[.016,.009],'inox',12)
        # fridge at the end of the run, 1.7 m and a corner away from the hob
        B(1.657,.005,1.677,.66,0,H-.012,'frontT',.002);B(2.283,.005,2.303,.66,0,H-.012,'frontT',.002);B(1.677,.03,2.283,.60,2.03,H-.012,'white2',0);front(1.677,1.98,2.035,H-.012,.62,'frontT');front(1.98,2.283,2.035,H-.012,.62,'frontT')
        a,b=1.684,2.276;B(a,.05,b,.60,.03,2.0,'inox',.004);B(a+.02,.06,b-.02,.56,0,.03,'plinth',0);
        for y1,y2 in((.06,.70),(.708,2.0)):rb((a+b)/2,(y1+y2)/2,.635,b-a,y2-y1,.065,'inox',.009,2,cls='L')
        for y1,y2 in((.36,.64),(.80,1.25)):tube(fillet([(a+.055,y1,.665),(a+.055,y1,.715),(a+.055,y2,.715),(a+.055,y2,.665)],.015),.009,'steel',10)
        P=np.array([[0,0,0],[.15,0,0],[.15,.2,0],[0,.2,0]])+[2.02,1.38,.6685];add(P,np.tile([0,0,1],(4,1)),[[.505,.005],[.995,.005],[.995,.495],[.505,.495]],[[0,1,2],[0,2,3]],'art','V')
        for x,y,m in((2.10,1.585,'kp3'),(2.18,1.27,'kp1'),(1.95,1.62,'kp4')):
            with frame(x,.668,0,y,90):cyl(0,0,.012,0,.006,m)
    downlist([(1.35,7.75),(1.35,8.75),(1.35,9.65)],w=9,mode='b')
# ================================================================= dining
def dining():
  with room('liv'):
    x,z=2.52,8.95;slab(x,z,.84,1.65,.722,.75,'wood',.12,.006,10)
    for sx in(-1,1):
        for sz in(-1,1):tube([(x+sx*.34,0,z+sz*.70),(x+sx*.31,.72,z+sz*.64)],[.017,.027],'wood',16)
    B(x-.30,z-.63,x+.30,z-.605,.66,.722,'wood',.003);B(x-.30,z+.605,x+.30,z+.63,.66,.722,'wood',.003);B(x-.315,z-.61,x-.29,z+.61,.66,.722,'wood',.003);B(x+.29,z-.61,x+.315,z+.61,.66,.722,'wood',.003)
    for i,dz in enumerate((-.40,.38)):dchair(x-.52,z+dz,90+i*4);dchair(x+.53,z+dz,270-3*i)
    P=np.zeros((8,40,3));u=np.linspace(-.16,.16,8);v=np.linspace(-.62,.62,40);P[...,0]=x+u[:,None];P[...,2]=z+v[None];P[...,1]=.7525+.0012*np.sin(v*31)[None]*np.cos(u*20)[:,None];grid(P,'linen',flip=True);
    if PARTS[-1]['N'][:,1].mean()<0:PARTS[-1]['N']*=-1;PARTS[-1]['T']=PARTS[-1]['T'][:,[0,2,1]]
    vase_branches(x+.02,z-.12,.754,5,'ceramic_vase_04',.55,6)
    O=ph_load('tea_set_01')
    ph('tea_set_01',x+.10,z+.22,.754,30,1.0,objs=[8,9]);ph('tea_set_01',x-.24,z+.33,.752,0,1,objs=[4]);ph('tea_set_01',x-.24,z+.33,.757,40,1,objs=[0]);ph('tea_set_01',x+.26,z+.42,.752,0,1,objs=[5]);ph('tea_set_01',x+.26,z+.42,.757,200,1,objs=[1]);ph('carved_wooden_plate' if False else 'wooden_bowl_01',x-.06,z+.12 if False else z+.02,.754,0,.01) if False else None
    ph('croissant',x-.02,z+.42,.768,30,.85);lathe([(0,.0),(.09,0),(.125,.012),(.124,.015),(.09,.005),(0,.005)],'ceram',x-.02,z+.42,.753,40)
    for dz in(-.42,.42):lantern(x,z+dz,1.74,.215);light('POINT',x,1.74,z+dz,32,2750,'e',.12)
    art(2.52,1.55,ZB-.002,.6,.8,180,2)
# ================================================================= hall
def coat(x,y,z,w,h,m,seed=0,deg=0):
    """coat on a hook: folded cloth tube with sleeves, collar at the top"""
    r=np.random.default_rng(seed);n=40;k=16;P=np.zeros((n+1,k,3));a=np.linspace(0,2*math.pi,n+1)
    for j in range(k):
        q=j/(k-1);W=w*(.40+.16*q+.34*min(1,q*5)**.6*(1-.25*q));D=.05+.05*q;fo=1+(.10+.12*q)*np.sin(a*6+seed)*np.sin(q*2+.6)
        P[:,j]=np.stack([np.cos(a)*W/2*fo,np.full(n+1,-h*q-.012*np.cos(a*3)),np.sin(a)*D*fo+.0],1)
    P[-1]=P[0]
    with frame(x,z,deg,y):
        grid(P,m,flip=False);p=PARTS[-1];c=p['P'].mean(0)
        if ((p['P']-c)*p['N']).sum(1).mean()<0:p['N']*=-1;p['T']=p['T'][:,[0,2,1]]
        for s in(-1,1):tube(smooth([(s*w*.30,-.06,.01),(s*w*.44,-.18,.03),(s*w*.47,-.45,.045),(s*w*.45,-.62,.05)],5),np.linspace(.055,.042,16),m,14)
def hall():
  with room('hall'):
    with frame(.575,4.545,0):slide_doors(1.13,2.55,.60,['mirror','front2'])
    B(.01,4.545,1.14,5.145,2.55,H-.002,'white2',.002)
    # bench with shoes, hooks and coats
    x1,x2,z=.12,1.42,6.475;B(x1,z-.36,x2,z,.42,.455,'wood',.004);B(x1,z-.36,x1+.03,z,0,.42,'wood',.003,grain='y');B(x2-.03,z-.36,x2,z,0,.42,'wood',.003,grain='y');B(x1+.03,z-.34,x2-.03,z-.01,.15,.172,'wood',.003);softbox(x1+.02,z-.35,x2-.02,z-.02,.455,.51,'sofaL',.022,.006,3,.06,.002)
    def shoe(x,z,y,a,m,s=1):
        for d in(-.055,.055):
            with frame(x,z,a,y,0,0,s):
                with frame(d,0,0):rb(0,.012,0,.085,.024,.27,'rubber',.011,2,cls='V');softbox(-.04,-.13,.04,.125,.022,.075,m,.03,.0,1,.03,0);softbox(-.038,-.13,.038,-.005,.05,.115,m,.03,0,1,.03,0)
    shoe(.38,6.29,.172,180,'leatherB');shoe(.68,6.29,.172,180,'black');shoe(1.05,6.29,.172,176,'white');shoe(.42,6.30,0,180,'kp4',.7);shoe(.66,6.30,0,183,'kp3',.7)
    B(x1,6.455,x2,6.48,1.62,1.74,'wood',.004)
    for x in(.26,.52,.78,1.04,1.30):tube([(x,1.68,6.455),(x,1.675,6.40),(x,1.695,6.385)],[.009,.009,.012],'metal',10)
    coat(.40,1.68,6.385,.42,.95,'fabric',2);coat(.90,1.68,6.39,.38,.78,'cush2',5);softbox(1.20,6.36,1.38,6.44,1.28,1.60,'leatherB',.035,.01,4,.04,.003);tube(smooth([(1.23,1.58,6.40),(1.25,1.68,6.39),(1.34,1.68,6.39),(1.35,1.58,6.40)],6),.007,'leatherB',8)
    # full-height mirror, umbrella stand
    B(1.62,6.452,2.22,6.48,.06,2.10,'woodD',.004,grain='y');B(1.64,6.450,2.20,6.452,.08,2.08,'mirror',0,cls='N')
    lathe([(0,0),(.09,0),(.095,.01),(.1,.5),(.094,.5),(.09,.012),(0,.012)],'potD',2.36 if False else 1.52,6.36,0,32);tube(smooth([(1.51,.04,6.36),(1.52,.62,6.37),(1.52,.80,6.37),(1.545,.835,6.37),(1.57,.80,6.37)],6),.009,'woodD',8);lathe([(.004,0),(.03,.1),(.034,.42),(.012,.56)],'cush2',1.515,6.365,.05,14)
    rb(.48,.006,5.67,.72,.011,.62,'mat',.004,1);B(1.7,5.2,2.95,6.1,0,.009,'rugB',.003,cls='L')
    # console with a tray and a plant opposite the entrance
    with frame(3.785,5.95 if False else 3.72,270):
        B(-.42,0,.42,.22,.78,.80,'wood',.003);B(-.42,0,.42,.018,.62,.78,'wood',.003);
        ph('potted_plant_04',-.2,.115,.80,20,1.05);ph('wooden_bowl_02',.12,.11,.80,0,1.3);ph('alarm_clock_01',.32,.10,.80,10,.9) if False else stack(.30,.11,.80,2,6,.75)
    art(3.787,1.62,3.72,.55,.72,270,0)
    downlist([(.55,5.65),(1.75,5.5),(2.95,5.5),(3.27,3.75)],w=10,mode='b')
    switch(2.60 if False else 2.742,1.0,4.75 if False else 3.35,90,1);switch(.004,1.0,6.22,90,2);rb(.01,1.45,6.30,.02,.16,.10,'white',.004,1,cls='V');B(.0205,6.265,.0215,6.335,1.44,1.51,'screen',0,cls='N')
# ================================================================= parents' bedroom
def parents():
  with room('par'):
    with frame(2.745,.005,0):slide_doors(1.755,2.55,.60,['front2','front2','front2'])
    B(1.866,.002,3.623,.60,2.55,H-.002,'white2',.002)
    # panelled headboard across the bed wall with a hidden light
    hx1,hx2=3.70,6.42;n=9;w=(hx2-hx1)/n
    for i in range(n):softbox(hx1+i*w+.003,.012,hx1+(i+1)*w-.003,.085,.16,1.12,'fabric',.028,.012,i,.07,.002)
    B(hx1,.004,hx2,.012,.14,1.14,'woodD',0,cls='V');B(hx1,.004,hx2,.10,1.125,1.145,'walnut',.003);B(hx1+.02,.02,hx2-.02,.032,1.1455,1.150,'line',0,cls='N');light('AREA',(hx1+hx2)/2,1.155,.03,22,2800,'e',sx=hx2-hx1-.05,sz=.02,dir='up')
    bx=5.06
    with frame(bx,.09):
        B(-.84,0,.84,2.09,.13,.27,'walnut',.008);
        for x,z in((-.7,.15),(.7,.15),(-.7,1.95),(.7,1.95)):rb(x,.065,z,.07,.13,.07,'walnutD',.004)
        softbox(-.80,.01,.80,2.03,.25,.505,'linen',.05,.012,3,.09,.002);
        with frame(0,.02,0,.512):asset('duvetA','duvet1')
        # turned-back edge
        def f(P,N):
            P[:,1]+=.010*noise2(P[:,0]*7,P[:,2]*8,5)+.006;P[:,1]-=np.clip(np.abs(P[:,0])-.80,0,1)**1.0*1.9*np.clip(np.abs(P[:,0])-.80,0,.2)/.2;return P
        rb(0,.548,.62,1.80,.045,.34,'linen',.021,3,.05,fn=f,cls='V')
        with frame(0,1.62,0,.545):asset('throwA','throw')
        for x,d,n_,m,z0,rr in((-.40,2,'pillA','linen',.20,38),(.41,-3,'pillB','linen',.20,38),(-.36,-3,'cushA','duvet2',.40,55),(.36,5,'cushA','cush3',.40,55),(.0,2,'cushB','cush1',.53,48)):
            z_=np.load(S+f'fl/cache/s_{n_}.npz');P=z_['P']-(z_['P'].max(0)+z_['P'].min(0))/2;P=P*[1,.72 if n_[0]=='p' else .58,1];hh=np.ptp(P[:,2])
            with frame(x,z0,d,.535+hh*.5*math.sin(math.radians(rr))+.035,rr):cloth(P,recalc(P,z_['T']),z_['UV'],z_['T'],m)
        try:
            z_=np.load(S+'fl/cache/cat.npz',allow_pickle=True)
            with frame(.36,1.26,-28,.553,0,0,1.0):
                for m in('cat','catD','catW','catN'):
                    if m+'_T' in z_ and len(z_[m+'_T']):
                        T=z_[m+'_T'];u,i=np.unique(T,return_inverse=True);add(z_['P'][u],z_['N'][u],z_['UV'][u],i.reshape(-1,3),m)
                for n_ in z_['lines']:tube(n_[0],n_[1],n_[2],6)
        except FileNotFoundError:pass
    for sx,ex in((-1,0),(1,1)):
        x=bx+sx*1.17
        with frame(x,.09):
            B(-.23,0,.23,.40,.24,.50,'walnut',.006);B(-.222,.40,.222,.415,.247,.367,'walnut',.002);B(-.222,.40,.222,.415,.373,.493,'walnut',.002)
            for a,b in((-.19,.05),(.19,.05),(-.19,.35),(.19,.35)):cyl(a,b,.010,0,.24,'metal')
            # ceramic lamp
            lathe([(0,0),(.05,0),(.085,.05),(.095,.10),(.075,.17),(.03,.21),(.02,.225),(0,.225)],'pot',-.02,.17,.50,36);cyl(-.02,.17,.007,.72,.80,'brass');lathe([(.15,0),(.115,.17),(.113,.17),(.147,.002)],'shade',-.02,.17,.76,40);light('POINT',-.02,.85,.17,14,2700,'e',.04)
            if ex:ph('alarm_clock_01',.14,.30,.50,-15,.8);stack(.13,.13,.50,2,12,.7,85)
            else:stack(-.02,.32,.50,2,14,.8,5);lathe([(0,0),(.028,0),(.032,.008),(.034,.08),(.0318,.08),(.029,.01),(0,.008)],'ceramW',.17,.16,.50,24)
    rb(5.06,.007,1.75,2.7,.013,1.75,'rugB',.005,1,cls='L',uvo=np.array([.0,.0]))
    art(4.62,1.66,.002,.60,.72,0,1);art(5.50,1.66,.002,.60,.72,0,0)
    # bench at the opening and a plant
    pot(6.62,2.50,.17,.32,'pot');ph('potted_plant_01',6.62,2.50,-.13,40,1.0,objs=[0,3])
    downlist([(2.6,1.2),(2.6,2.3),(3.9,2.35),(6.3,1.4)],w=8);lantern(5.06,1.55,2.36,.24,.55);light('POINT',5.06,2.34,1.55,26,2750,'e',.12)
    switch(3.80,1.0,2.848,180,2);switch(3.80,1.0,2.848,180,2) if False else None
    B(1.862,2.05,1.90,2.75,.55,.565,'wood',.002) if False else None
# ================================================================= study nook
def task_chair(x,z,deg,m='fabric'):
    with frame(x,z,deg):
        for i in range(5):
            with frame(0,0,i*72+18):tube([(0,.075,.03),(0,.055,.27)],[.018,.012],'metal',8);sph(0,.28,.028,.027,'rubber',.7,1,1,12)
        cyl(0,0,.025,.05,.40,'metal');cyl(0,0,.05,.38,.42,'metal');softbox(-.24,-.22,.24,.24,.42,.495,m,.035,.012,2,.05,.002)
        def f(P,N):
            q=P[:,0]/.23;P[:,2]+=.05*q*q;P[:,2]-=.05*np.clip(P[:,1]-.75,0,1);return P
        rb(0,.80,-.255,.44,.42,.05,m,.024,3,.05,fn=f,cls='V');tube(smooth([(0,.42,-.02),(0,.42,-.22),(0,.50,-.29),(0,.66,-.29)],5),.014,'metal',10)
def desk_lamp(x,z,y,deg,m='metal',shade='metal'):
    with frame(x,z,deg,y):
        cyl(0,0,.07,0,.012,m);tube([(0,.01,0),(0,.30,-.05)],.0055,m,8);tube([(0,.30,-.05),(0,.42,.16)],.0055,m,8);sph(0,-.05,.30,.011,m,seg=12)
        with frame(0,.17,0,.42,25):lathe([(.012,.03),(.02,.025),(.06,-.045),(.058,-.045),(.018,.02),(.0,.02)],shade,0,0,0,28);lathe([(0,0),(.03,0)],'bulb',0,0,-.035,16);PARTS[-1]['cls']='N'
        M=geo._M[-1]@np.array([0,.36,.18,1]);light('SPOT',M[0],M[1],M[2],9,3300,'e',.03,ang=120,blend=.6,abs=1)
def nook():
  with room('nook'):
    with frame(7.76,.02,0):slide_doors(1.13,2.55,.50,['front2','front2'])
    B(7.195,.0,8.328,.52,2.55,H-.002,'white2',.002)
    # desk moved down the window so the wardrobe opens freely
    B(7.74,1.28,8.22,2.80,.725,.75,'walnut',.004);
    for z in(1.33,2.75):
        tube(fillet([(7.78,0,z),(7.78,.715,z),(8.18,.715,z),(8.18,0,z)],.02),.012,'metal',10)
    B(7.80,2.30,8.20,2.70,.50,.725,'walnut',.004);B(7.785,2.305,7.80,2.695,.505,.61,'walnut',.002);B(7.785,2.305,7.80,2.695,.615,.72,'walnut',.002)
    with frame(7.99,1.78,270,.752):
        rb(0,.0065,.0,.325,.013,.225,'inox',.005,2);rb(0,.0135,.03,.28,.0015,.10,'black',0,cls='V');rb(0,.0135,-.07,.10,.001,.06,'steel',0,cls='V')
        with frame(0,.113,0,.012,17):rb(0,.108,0,.325,.215,.007,'inox',.003,1);B(-.155,-.0045,.155,-.0036,.008,.208,'screen',0,cls='N')
    task_chair(7.46,1.80,82);desk_lamp(8.10,1.42,.75,215)
    stack(8.05,2.22,.75,3,21,.85,80);ph('stationery_supplies',8.10,2.50,.75,0,1.0,objs=[8]);ph('stationery_supplies',8.10,2.50,.765,0,.0001) if False else None
    for y in(1.24,1.60):B(7.12,2.62,8.10,2.848,y,y+.025,'walnut',.003)
    books(7.16,2.83-.01+0 if False else 2.64,1.265,.0,.2) if False else None
    with frame(7.61,2.85,180):books(-.46,.215,1.265,.62,.2,31);ph('ceramic_vase_02',.34,.11,1.265,0,.62);books(-.20,.215,1.625,.62,.2,33);ph('calathea_orbifolia_01',-.36,.12,1.66,0,.7,objs=[4]);pot(-.36,.12,.06,.10,'pot',1.625)
    B(8.20,.50,8.225,2.70,1.98,2.45,'curtain',.006,2,cls='V',sub=.1)
    for i in range(3):B(8.196,.50,8.203,2.70,2.06+i*.12,2.075+i*.12,'curtain',.003,cls='V',sub=.1)
    downlist([(7.45,1.1),(7.45,2.1)],w=7)
# ================================================================= kids' room
def bunk(x1,z1):
    """bunk bed 0.9 x 2.0 along the wall, stairs side at the left, guard rails 30 cm above the mattress"""
    L,D=2.08,.98;x2=x1+L;z2=z1+D;q=.06;H2=1.86
    for x in(x1,x2-q):
        for z in(z1,z2-q):B(x,z,x+q,z+q,0,H2,'wood',.008,2,grain='y')
    for y in(.24,1.18):
        B(x1+q,z1+.008,x2-q,z1+.036,y-.06,y+.08,'wood',.005);B(x1+q,z2-.036,x2-q,z2-.008,y-.06,y+.08,'wood',.005)
        for x in(x1+.016,x2-.044):B(x,z1+q,x+.028,z2-q,y-.06,y+.08,'wood',.005)
        n=11
        for i in range(n):xx=x1+.12+i*(L-.24)/(n-1);B(xx-.035,z1+.036,xx+.035,z2-.036,y+.015,y+.033,'wood',.002,cls='V')
        softbox(x1+q+.01,z1+.04,x2-q-.01,z2-.04,y+.033,y+.165,'linen',.04,.006,int(y*9),.1,.002)
    for x in(x1+.016,x2-.044):
        for y in(.42,.58):B(x,z1+q,x+.028,z2-q,y,y+.09,'wood',.004)
        for y in(1.40,1.56,1.72):B(x,z1+q,x+.028,z2-q,y,y+.09,'wood',.004)
    for y in(1.40,1.56,1.72):B(x1+q,z1+.01,x2-q,z1+.034,y,y+.09,'wood',.004);B(x1+.52,z2-.034,x2-q,z2-.01,y,y+.09,'wood',.004)
    B(x1+.50,z2-.052,x1+.55,z2-.002,1.10,H2,'wood',.006,grain='y')
    for a,b in((x1+q+.005,x1+L/2-.004),(x1+L/2+.004,x2-q-.005)):
        B(a,z1+.10,b,z2-.004,.03,.165,'wood',.004);B(a,z2-.024,b,z2-.002,.025,.172,'front2',.004);tube(fillet([((a+b)/2-.06,.10,z2-.004),((a+b)/2-.06,.10,z2+.018),((a+b)/2+.06,.10,z2+.018),((a+b)/2+.06,.10,z2-.004)],.008),.005,'metal',8)
    # ladder
    for x in(x1+.075,x1+.435):
        with frame(x,z2+.012,0,0,-4):rb(0,.86,.03,.035,1.72,.05,'wood',.006,2,grain='y')
    for i in range(5):y=.28+i*.27;B(x1+.09,z2+.028+(1.72-y)*.0 -y*.07+.075,x1+.42,z2+.028-y*.07+.135,y,y+.026,'wood',.005)
    for y,a,m,s in((.405,'duvetK1','kid4',0),(1.345,'duvetK2','kid1',0)):
        with frame(x2-q-.02,(z1+z2)/2,270,y):asset(a,m)     # head at the right end
        with frame(x2-q-.30,(z1+z2)/2,270+4,y+.075,14):
            z_=np.load(S+'fl/cache/s_pillB.npz');P=z_['P']-(z_['P'].max(0)+z_['P'].min(0))/2;P=P*[.95,.6,.95];cloth(P,recalc(P,z_['T']),z_['UV'],z_['T'],'linen')
def bear(x,z,y,deg,s=1,m='bear'):
    with frame(x,z,deg,y,0,0,s):
        sph(0,0,.095,.085,m,1,1.12,.9);sph(0,.005,.225,.068,m,1.05,.95,.95);sph(0,.062,.212,.03,'catW',1.1,.85,.9)
        for a in(-1,1):
            sph(a*.05,-.005,.282,.024,m,1,1,.6);sph(a*.082,.03,.13,.034,m,1.0,1.5,1.0);sph(a*.055,.095,.035,.04,m,1,.95,1.5);sph(a*.024,.063,.236,.0065,'black',seg=10)
        sph(0,.09,.219,.009,'black',1.3,.9,.8,12)
def kids():
  with room('kid'):
    bunk(3.995,3.012)
    bear(5.55,3.42,.45,15,1.05);bear(5.72,3.62,1.40,-10,.8,'catW') if False else None
    for x,m in((4.62,'kid2'),(4.98,'kid3')):
        with frame(x,3.16,3,.56,62):
            z_=np.load(S+'fl/cache/s_cushB.npz');P=z_['P']-(z_['P'].max(0)+z_['P'].min(0))/2;P=P*[.7,.5,.8];cloth(P,recalc(P,z_['T']),z_['UV'],z_['T'],m)
    # string of bulbs above the bed
    p=[]
    for i in range(33):t=i/32;p.append((4.02+t*2.35,2.32-.16*math.sin(math.pi*((t*2)%1)),3.03))
    tube(p,.0022,'cord',5)
    for i in range(1,32,2):sph(p[i][0],p[i][2]+.004,p[i][1]-.028,.014,'bulb',seg=10);PARTS[-1]['cls']='N'
    light('AREA',5.2,2.2,3.10,14,2700,'e',sx=2.3,sz=.05,dir='z')
    # teepee tent for reading
    tx,tz,R,h=6.63,3.55,.46,1.5;k=6;n=14
    for i in range(k):
        a0,a1=2*math.pi*(i+.5)/k,2*math.pi*(i+1.5)/k
        if i==5:   # open side, two flaps
            for s,(b0,b1) in enumerate(((0,.26),(.74,1))):
                P=np.zeros((5,n,3))
                for u in range(5):
                    q=b0+(b1-b0)*u/4
                    for v in range(n):w=v/(n-1);r=R*(1-w)+.03*w;A=np.array([math.sin(a0),math.cos(a0)])*r;C_=np.array([math.sin(a1),math.cos(a1)])*r;ww=(1-w)**.8;qq=(q if s==0 else 1-q)*ww+(.5*(1-ww))*(q/ .26 if s==0 else (1-q)/.26);qq=min(qq,.5);qq=qq if s==0 else 1-qq;c=A+(C_-A)*qq;P[u,v]=(tx+c[0],w*h*.93+.004,tz+c[1])
                grid(P,'tent',thick=.004)
            continue
        P=np.zeros((9,n,3))
        for u in range(9):
            q=u/8
            for v in range(n):w=v/(n-1);r=R*(1-w)+.03*w;A=np.array([math.sin(a0),math.cos(a0)])*r;C_=np.array([math.sin(a1),math.cos(a1)])*r;c=A+(C_-A)*q;s_=1-.035*math.sin(math.pi*q)*math.sin(math.pi*min(1,w*1.1));P[u,v]=(tx+c[0]*s_,w*h*.93+.004,tz+c[1]*s_)
        grid(P,'tent',thick=.004)
    for i in range(k):a=2*math.pi*(i+.5)/k;tube([(tx+math.sin(a)*R*1.02,0,tz+math.cos(a)*R*1.02),(tx-math.sin(a)*.075,h*1.13,tz-math.cos(a)*.075)],.011,'wood',10)
    for p_ in range(0):pass
    softbox(tx-.26,tz-.26,tx+.26,tz+.26,.012,.09,'kid2',.035,.02,6,.05,.004)
    # play corner: round rug, cushions, blocks, toys
    lathe([(.81,0),(.815,.006),(.80,.012),(.42,.013),(0,.013)],'rugK',5.45,4.95,0,72,crease=60)
    r=np.random.default_rng(3)
    for x,z,m,a,y in((5.62,4.72,'kp4',.3,0),(5.70,4.80,'kp1',50,0),(5.66,4.755,'kp3',20,.05),(5.42,4.60,'kp2',10,0),(5.33,4.86,'wood',35,0),(5.80,4.62,'kp1',75,0)):
        with frame(x,z,a,y+.013):rb(0,.025,0,.05,.05,.05,m,.004,1,cls='V',sub=.03)
    for x,z,m in((5.02,5.18,'kid1'),(5.95,5.20,'kid2')):softbox(x-.23,z-.23,x+.23,z+.23,.012,.125,m,.05,.02,8,.05,.004)
    ph('football',5.10,4.62,.012,0,.78,objs=[1]);
    # wooden train
    with frame(5.55,5.28,65,.013):
        for i,m in enumerate(('kp3','kp1','kp4')):
            with frame(0,-i*.13):
                rb(0,.035,0,.055,.03,.105,'wood',.004,1,cls='V');rb(0,.068,(-.015 if i==0 else 0),.048,.036,.06 if i==0 else .09,m,.004,1,cls='V')
                for a in(-1,1):
                    for b in(-.03,.03):
                        with frame(a*.028,b,90,.016):
                            with frame(0,0,0,0,90):cyl(0,0,.016,-.005,.005,'woodD',seg=14)
        cyl(0,.035,.009,.05,.10,'kp3')
    # storage by the entrance: cubes with baskets, wardrobe along the bearing wall
    x1,x2,z1,z2=4.00,4.72,6.13,6.47;t=.02
    for x in(x1,(x1+x2)/2-t/2,x2-t):B(x,z1,x+t,z2,0,1.10,'wood',.002,grain='y')
    for y in(0.04,.39,.74,1.08):B(x1,z1-.0,x2,z2,y,y+t,'wood',.002)
    B(x1,z2-.008,x2,z2,.04,1.08,'white2',0)
    w=(x2-x1)/2-.05
    for i in range(2):
        for j in range(3):
            x=x1+(i+.5)*(x2-x1)/2;y=.062+j*.35
            if (i,j)==(1,2):books(x-w/2+.0,z1+.21,y,w,.19,41,.25,pal=['kp1','kp2','kp3','kp4','book5','book1']) if False else None
            m=['kid4','kid3','kid1','kid2','kid1','kid4'][i+2*j];softbox(x-w/2,z1+.012,x+w/2,z2-.03,y,y+.235,m,.02,-.02,i+j*3,.06,.002);tube(fillet([(x-.04,y+.17,z1+.012),(x-.04,y+.17,z1-.004),(x+.04,y+.17,z1-.004),(x+.04,y+.17,z1+.012)],.006),.004,'leatherB',6)
    for i,(r_,m) in enumerate(((.078,'kp3'),(.066,'kp1'),(.054,'kp2'),(.042,'kp4'),(.032,'kp3'))):
        with frame(4.55,6.30,0,1.10+i*.03):lathe([(0,0),(r_-.008,0),(r_,.008),(r_,.02),(r_-.008,.028),(0,.028)],m,0,0,0,28)
    sph(4.55,6.30,1.268,.02,'kp1');ph('rubber_duck_toy',4.22,6.30,1.10,160,.55)
    with frame(5.60,6.475,180):slide_doors(1.70,2.55,.58,['white2','front2','white2'])
    B(4.755,5.895,6.455,6.475,2.55,H-.002,'white2',.002)
    # desk for two under the window
    B(7.68,3.42,8.21,5.24,.70,.725,'wood',.005);
    for z in(3.47,5.19):tube(fillet([(7.72,0,z),(7.72,.69,z),(8.17,.69,z),(8.17,0,z)],.02),.012,'white',10)
    B(7.72,4.16,8.18,4.50,.08,.70,'white2',.003)
    for i in range(3):B(7.703,4.163,7.72,4.497,.085+i*.205,.085+(i+1)*.205-.004,['front2','front2','front2'][i],.003);tube([(7.70,.085+i*.205+.17,4.28),(7.70,.085+i*.205+.17,4.38)],.0045,'metal',6)
    for z,m in((3.83,'kid3'),(4.85,'kid4')):
        with frame(7.36,z,90):
            for a in(-1,1):tube([(a*.17,0,.17),(a*.145,.40,.13)],[.012,.016],'wood',10);tube([(a*.17,0,-.19),(a*.145,.40,-.13)],[.012,.016],'wood',10)
            softbox(-.19,-.18,.19,.19,.40,.435,m,.017,.006,3,.05,.001)
            def f(P,N):
                q=P[:,0]/.19;P[:,2]+=.05*q*q;return P
            rb(0,.66,-.19,.36,.17,.024,'wood',.011,3,.05,fn=f,cls='V',grain='x')
            for a in(-1,1):tube([(a*.10,.41,-.16),(a*.10,.60,-.183)],.009,'metal',8)
    for z,a in((3.55,250),(5.10,290)):desk_lamp(8.08,z,.725,a,'white','kp1' if z<4 else 'kp4')
    # globe, papers, pencils
    with frame(8.03,4.36,0,.725):cyl(0,0,.055,0,.014,'woodD');cyl(0,0,.007,.014,.06,'brass');sph(0,0,.165,.10,'kp4',seg=28);a=np.linspace(-.35*math.pi,.65*math.pi,20);tube([(math.cos(t)*.108,.165+math.sin(t)*.108,0) for t in a],.004,'brass',6)
    for z in(3.83,4.85):
        with frame(7.90,z,4 if z<4 else -6,.7255):rb(0,.004,0,.21,.007,.29,'bookP',0,cls='V');rb(.0,.0005,0,.215,.001,.295,'kp2',0,cls='V')
        for i,m in enumerate(('kp1','kp3','kp4')):tube([(7.76+i*.012,.7335,z+.17+i*.014),(7.90+i*.016,.7335,z+.175+i*.012)],.0036,m,6)
    ph('stationery_supplies',8.10,3.86 if False else 4.06,.725,0,1.0,objs=[8])
    for i in range(5):tube([(8.10,.735,4.06),(8.10+.03*math.cos(i*1.3),.89,4.06+.03*math.sin(i*1.3))],.0034,('kp1','kp3','kp4','kp2','wood')[i],6)
    with frame(7.72,3.005,0):
        for y in(1.18,1.55):B(-.55,0,.52,.225,y,y+.024,'wood',.003)
        books(-.52,.21,1.204,.60,.19,51,.25,pal=['kp1','kp2','kp3','kp4','book5','book1','book6']);ph('carved_wooden_elephant',.30,.12,1.204,-20,1.6);ph('Ukulele_01',-.80 if False else .0,.0,0,0,.001) if False else None
        books(.0,.21,1.574,.46,.19,53,.25,pal=['kp1','kp2','kp3','kp4','book5','book2']);bear(-.30,.12,1.574,10,.75)
    with frame(7.02,3.02,0,1.05,-4):ph('Ukulele_01',0,.03,0,0,1.15)
    # roman blinds
    for a,b in((3.92,5.28),(5.36,6.13)):
        B(8.19,a,8.215,b,1.98 if a<5 else 2.12,2.45,'curtain',.006,2,cls='V',sub=.1)
        for i in range(3 if a<5 else 2):B(8.186,a,8.193,b,(2.06 if a<5 else 2.18)+i*.12,(2.075 if a<5 else 2.195)+i*.12,'curtain',.003,cls='V',sub=.1)
    B(8.19,3.88,8.33,6.17,2.45,2.475,'white',.003)
    downlist([(4.5,5.4),(6.9,4.6),(5.6,5.5)],w=8);lantern(5.45,4.75,2.28,.25,.8);light('POINT',5.45,2.28,4.75,34,2800,'e',.13)
    switch(3.985,1.0,5.98,90,2);pot(7.35,6.27,.15,.28,'pot');ph('potted_plant_02',7.35,6.27,.05,0,.95,objs=[1])
    art(3.984,1.62,4.62,.42,.56,90,3)
# ================================================================= bathrooms
def basin_unit(w,d,m='wood',mirror=(.6,.9),tap='brass'):
    """wall-hung unit, back at z=0"""
    B(-w/2,0,w/2,d,.42,.80,m,.004,grain='x');B(-w/2+.002,d,w/2-.002,d+.018,.425,.608,m,.003,grain='x');B(-w/2+.002,d,w/2-.002,d+.018,.614,.796,m,.003,grain='x');B(-w/2-.005,0,w/2+.005,d+.025,.80,.822,'stone',.003)
    lathe([(0,0),(.13,0),(.155,.02),(.19,.115),(.183,.118),(.150,.028),(.12,.014),(0,.012)],'ceramW',0,d*.52,.822,48);cyl(0,d*.52,.02,.834,.838,'chrome')
    tube(fillet([(0,1.02,.0),(0,1.02,d*.38)],.01) if False else fillet([(0,1.04,0),(0,1.04,d*.34),(0,1.015,d*.36)],.02),.011,tap,12)
    with frame(0,.0,0,1.04,90):cyl(0,0,.026,0,.008,tap)
    with frame(.09,.0,0,1.04,90):cyl(0,0,.024,0,.008,tap);cyl(0,0,.012,.008,.05,tap)
    rb(.11 if False else -w/2+.07,.822+.07,.09,.05,.14,.05,'potD',.012,2,cls='V');cyl(-w/2+.07,.09,.006,.962,.985,'metal');tube([(-w/2+.07,.985,.09),(-w/2+.07,.985,.125)],.004,'metal',6)
def toilet():
    """wall-hung, back wall at z=0"""
    B(-.13,.0,.13,.012,.98,1.13,'white',.004);
    for a in(-.045,.055):
        with frame(a,.012,0,1.055,90):cyl(0,0,.04 if a>0 else .03,0,.004,'white',seg=28)
    n=40;R=[];
    def ring(y,w,l,back,z0=0):
        P=[]
        for i in range(n):
            a=2*math.pi*i/n;x=math.sin(a)*w/2;c=math.cos(a);z=(z0+l*.52)+c*l*.48;z=z if c>0 else (z0+l*.52)+c*(l*.52-z0-back);P.append((x*(1 if c>-.2 else 1+.0*c),y,max(z,back)))
        return P
    prof=[(.07,.10,.16),(.10,.20,.30),(.16,.30,.42),(.25,.345,.49),(.33,.36,.525),(.385,.365,.535),(.395,.36,.53)]
    G=np.array([ring(y,w,l,0.0) for y,w,l in prof]);G=np.concatenate([G,G[:,:1]],1);grid(G,'ceramW');p=PARTS[-1];c=p['P'].mean(0)
    if ((p['P']-c)*p['N']).sum(1).mean()<0:p['N']*=-1;p['T']=p['T'][:,[0,2,1]]
    lid=np.array([ring(y,w,l,.045) for y,w,l in((.397,.35,.525),(.399,.366,.538),(.42,.37,.54),(.432,.36,.532),(.437,.32,.50),(.44,.2,.42),(.441,.02,.27))]);lid=np.concatenate([lid,lid[:,:1]],1);grid(lid,'ceramW');p=PARTS[-1];c=p['P'].mean(0)
    if p['N'][:,1].mean()<0:p['N']*=-1;p['T']=p['T'][:,[0,2,1]]
def ensuite():
  with room('ens'):
    X=.905
    # walk-in shower with a linear drain, glass, rain head
    B(.002,.142,X,2.068,0,.012,'mosaic',.002);B(.05,1.02,.12,1.10,.012,.014,'steel',0,cls='V') if False else B(.03,.40,.09,1.80,.012,.0145,'steel',.001,cls='V',sub=.1)
    B(X-.004,.142,X+.004,1.12,.012,2.05,'glassT',0,cls='N');B(X-.012,.142,X+.012,1.12,2.05,2.07,'brass',.002);B(X-.008,1.112,X+.008,1.12,.012,2.05,'brass',.001);B(X-.012,.142,X+.012,1.12,.0,.014,'brass',.001)
    tube(fillet([(.0,2.16,1.10),(.40,2.16,1.10),(.40,2.12,1.10)],.03),.011,'brass',12);cyl(.40,1.10,.14,2.108,2.12,'brass',seg=48);B(.0,1.00,.03,1.20,1.05,1.17,'brass',.004,cls='V')
    for z in(1.06,1.14):
        with frame(.03,z,90,1.11,90):cyl(0,0,.02,0,.03,'brass')
    tube(smooth([(.03,1.06,1.18),(.09,.85,1.24),(.07,1.1,1.33),(.05,1.45,1.34)],8),.006,'brass',8);tube([(.03,1.42,1.34),(.09,1.50,1.34)],[.011,.024],'brass',12)
    # niche with bottles
    B(.002,1.50,.012,1.95,1.10,1.42,'tileW',0)
    for y in(1.08,1.42):B(.0,1.48,.10,1.97,y,y+.02,'stone',.002)
    for z,h_,m in((1.60,.2,'bottle'),(1.70,.17,'ceramW'),(1.80,.19,'potD')):
        with frame(.055,z,0,1.10):lathe([(0,0),(.028,0),(.03,.005),(.03,h_*.78),(.01,h_*.86),(.01,h_),(0,h_)],m,0,0,0,24)
    with frame(1.36,.002,0):basin_unit(.64,.43,'walnut')
    disc(1.36,1.53,.004,.33,'metal','z',.022,64);disc(1.36,1.53,.0265,.318,'mirror','z',.001,64);PARTS[-1]['cls']='N'
    lathe([(.30,0),(.335,0)],'line',0,0,0,8) if False else None
    light('AREA',1.36,1.53,.035,9,3300,'b',sx=.6,sz=.6,dir='z',vis=0)
    ph('potted_plant_04',1.60,.13,.822,0,.75)
    with frame(1.34,2.066,180):toilet()
    with frame(1.02,2.066,180,.72):tube(fillet([(-.06,0,0),(-.06,0,.07),(.06,0,.07)],.015),.006,'brass',8);  # paper roll
    with frame(1.02,1.996,90,.72,0,90):cyl(0,0,.052,-.05,.05,'white',seg=28)
    tube(fillet([(1.708,1.30,.18),(1.65,1.30,.18),(1.65,1.30,.62),(1.708,1.30,.62)],.02),.009,'brass',10)
    with frame(1.65,.40,90,1.311):asset('towelB','towel')
    rb(1.30,.012,1.02,.5,.02,.62,'towel',.009,2,cls='V',sub=.06)
    downlist([(.45,.6),(.45,1.5),(1.3,1.0),(1.3,1.65)],w=7,mode='b',col=3400)
def bathroom():
  with room('bath'):
    x1,z1,x2,z2=.322,2.312,2.03,3.06
    # bathtub: apron clad in the wall tile, rounded inner bowl
    B(x1,z2-.02,x2,z2,0,.54,'tileW',.002);B(x2-.02,z1,x2,z2-.02,0,.54,'tileW',.002)
    n=48;cx,cz=(x1+x2)/2,(z1+z2)/2;W_,D_=x2-x1,z2-z1
    def sq(a,w,d,p):c,s=np.cos(a),np.sin(a);r=(np.abs(c/(w/2))**p+np.abs(s/(d/2))**p)**(-1/p);return cx+c*r,cz+s*r
    a=np.linspace(0,2*math.pi,n+1);R=[]
    for w,d,y,p in((W_,D_,.55,60),(W_-.10,D_-.10,.565,9),(W_-.14,D_-.14,.563,7),(W_-.17,D_-.17,.54,6),(W_-.26,D_-.24,.30,5),(W_-.38,D_-.30,.16,4.5),(W_-.55,D_-.42,.125,4),(W_-1.0,D_-.6,.12,3),(.02,.02,.12,2)):x,z=sq(a,w,d,p);R.append(np.stack([x,np.full(n+1,y),z],1))
    grid(np.array(R),'ceramW');p=PARTS[-1]
    if p['N'][:,1].mean()<0:p['N']*=-1;p['T']=p['T'][:,[0,2,1]]
    lathe([(0,0),(.03,0),(.032,.003)],'chrome',x1+.42,cz,.1215,24)
    # mixer, rail and hand shower, glass screen
    B(.322,2.60,.355,2.78,.80,.86,'brass',.012,2,cls='V');tube(fillet([(.34,.82,2.69),(.44,.82,2.69),(.44,.79,2.69)],.02),.012,'brass',12);tube([(.36,1.0,2.52),(.36,1.95,2.52)],.009,'brass',10);tube([(.36,1.86,2.52),(.45,1.93,2.52)],[.012,.028],'brass',12);tube(smooth([(.345,.83,2.62),(.40,.62,2.58),(.42,.9,2.54),(.39,1.5,2.54),(.37,1.84,2.52)],8),.006,'brass',8)
    B(.33,3.035,1.10,3.043,.567,2.02,'glassT',0,cls='N');B(.322,3.030,.334,3.048,.567,2.02,'brass',.001);B(1.095,3.032,1.103,3.046,.567,2.02,'brass',.001)
    for x,m,h_ in((1.90,'ceramW',.19),(1.97,'potD',.16)):
        with frame(x,2.37,0,.565):lathe([(0,0),(.027,0),(.029,.005),(.029,h_*.78),(.01,h_*.86),(.01,h_),(0,h_)],m,0,0,0,24)
    ph('rubber_duck_toy',1.83,2.98 if False else 2.375,.565,200,.35)
    # open shelving with towels in the corner behind the tub
    a,b,c,d=2.05,2.612,2.32,2.72;B(a,c,a+.02,d,0,2.1,'wood',.003,grain='y');B(b-.02,c,b,d,0,2.1,'wood',.003,grain='y')
    for y in(.04,.50,.92,1.32,1.72,2.08):B(a+.02,c,b-.02,d,y,y+.02,'wood',.003)
    for y,m,k in((.94,'towel',4),(1.34,'towel2',3),(1.74,'towel',2)):
        for i in range(k):softbox(a+.05,c+.05,b-.06,d-.02,y+i*.062,y+.058+i*.062,m,.026,.004,i+int(y*9),.05,.003)
    ph('wicker_basket_01',(a+b)/2,(c+d)/2,.52,0,1.15);ph('wicker_basket_01',(a+b)/2,(c+d)/2,.06,0,1.15);
    # basin, washing machine under one top
    with frame(.322,3.45,90):basin_unit(.64,.46,'walnut')
    B(.324,3.14,.336,3.76,1.16,2.0,'mirror',0,cls='N');B(.322,3.13,.330,3.77,1.15,2.01,'metal',0);B(.336,3.20,.3405,3.70,1.93,1.945,'line',0,cls='N') if False else None
    B(.322,3.13,.352,3.77,2.03,2.05,'metal',.003);B(.33,3.14,.35,3.76,2.024,2.03,'line',0,cls='N');light('AREA',.36,2.02,3.45,8,3400,'b',sx=.02,sz=.6,dir='down')
    B(.33,3.80,.93,4.398,0,.85,'white',.012,2);B(.33,3.795,.955,4.405,.86,.885,'stone',.003);B(.322,3.79,.95,3.796,0,.86,'walnut',.001,grain='y')
    with frame(.93,4.10,90,.44):
        with frame(0,0,0,0,90):lathe([(.0,.012),(.15,.012),(.165,.02),(.19,.022),(.205,.012),(.205,0)][::-1],'inox',0,0,0,56);lathe([(.15,0),(0,0)],'tv',0,0,.0135,48)
        rb(-.18,.335,.003,.2,.07,.01,'white2',.003);rb(.12,.335,.003,.16,.05,.01,'screen',.002,cls='V')
        with frame(-.0,.003,0,.335,90):cyl(0,0,.028,0,.022,'inox')
    ph('wicker_basket_02',.55,4.20,.885,30,.95);ph('potted_plant_02',.62,3.93,.885,0,.38) if False else None
    with frame(2.61,3.62,270):toilet()
    with frame(2.61,3.16 if False else 3.98,270,.72):tube(fillet([(-.06,0,0),(-.06,0,.07),(.06,0,.07)],.015),.006,'brass',8)
    with frame(2.54,3.98,180,.72,0,90):cyl(0,0,.052,-.05,.05,'white',seg=28)
    tube(fillet([(2.611,1.35,2.86),(2.545,1.35,2.86),(2.545,1.35,3.34),(2.611,1.35,3.34)],.02),.009,'brass',10)
    with frame(2.545,3.10,270,1.361):asset('towelA','towel2')
    rb(1.42,.012,3.36,.75,.02,.5,'towel',.009,2,cls='V',sub=.06)
    downlist([(1.1,2.75),(1.7,2.75),(1.2,3.75),(2.0,3.75)],w=8,mode='b',col=3400)
# ================================================================= balcony
def balcony():
  with room('bal'):
    Z1,Z2,XR,Y=3.88,9.84,9.38,-.02;h=1.2
    B(8.602,Z1,9.45,Z2,-.22,-.05,'ext',0);
    for i,x in enumerate(np.arange(8.612,9.36,.127)):
        z=Z1+.01
        while z<Z2-.02:e=min(z+(1.9 if i%2 else 2.4),Z2-.005);B(x,z,x+.121,e-.004,-.045,Y,'deck',.003,grain='z');z=e
    n=5
    for i in range(n):a=Z1+.02+(Z2-Z1-.04)*i/n;b=Z1+.02+(Z2-Z1-.04)*(i+1)/n;B(XR,a+.025,XR+.01,b-.025,.02,h-.02,'glassT',0,cls='N')
    for z in(Z1+.01,Z2-.01):B(8.92,z-.005,XR-.02,z+.005,.02,h-.02,'glassT',0,cls='N')
    for i in range(n+1):z=Z1+.02+(Z2-Z1-.04)*i/n;B(XR-.015,z-.02,XR+.025,z+.02,Y-.03,h,'metal',.003)
    B(XR-.025,Z1-.015,XR+.035,Z2+.015,h,h+.035,'metal',.006);B(8.90,Z1-.015,XR-.02,Z1+.03,h,h+.035,'metal',.006);B(8.90,Z2-.03,XR-.02,Z2+.015,h,h+.035,'metal',.006)
    # planters stand inside against the wall, nothing hangs over the street
    for a,b,s in((3.98,4.86,1),):
        z=(a+b)/2;ph('planter_box_01',8.98 if False else (9.02 if z>6 else 8.86),z,Y,90,1.0 if z>6 else .92)
        xx=9.02 if z>6 else 8.86
        for i,(o,q) in enumerate((('fern_02',[1]),('anthurium_botany_01',[2]),('fern_02',[2]))):ph(o,xx,z-.27+i*.27,Y+.28,i*70+s*40,.62,objs=q)
        B(xx-.14,z-.36,xx+.14,z+.36,Y+.28,Y+.30,'soil',0,cls='V',sub=.06)
    with frame(9.0,8.98 if False else 9.0,0,Y):
        O=ph_load('outdoor_table_chair_set_01');A=O[2]['P'];c=np.array([(A[:,0].min()+A[:,0].max())/2,A[:,1].min(),(A[:,2].min()+A[:,2].max())/2]);sc=.82
        for o,dz in((O[0],-.02),(O[1],.02),(O[2],0)):
            P=(o['P']-c)*sc;P=P*[.92,1,1]+[0,0,dz];add(P,o['N'],o['UV'],o['T'],'ph:'+o['mat'])
    with frame(9.0,9.0,0,Y+.60):ph('potted_plant_04',.05,.02,0,0,.9);
    with frame(8.90,8.88,0,Y+.60):lathe([(0,0),(.028,0),(.034,.012),(.037,.07),(.0345,.07),(.031,.014),(0,.01)],'ceramW',0,0,0,24)
    pot(8.80,9.62,.13,.26,'pot',Y);ph('calathea_orbifolia_01',8.80,9.62,Y+.22,70,1.15,objs=[1])
    ph('watering_can_metal_01',8.80,7.38 if False else 5.22,Y,140,.9)
    # garland
    p=[]
    for i in range(121):t=i/120;p.append((XR+.005,h-.03-.05*abs(math.sin(t*math.pi*8)),Z1+.1+t*(Z2-Z1-.2)))
    tube(p,.002,'cord',4)
    for i in range(3,120,5):sph(p[i][0],p[i][2],p[i][1]-.022,.013,'bulb',seg=8);PARTS[-1]['cls']='N'
    for z in(5.0,7.0,9.0):light('POINT',9.30,1.05,z,3,2700,'e',.05)
    for z in(6.75,):
        B(8.602 if False else 8.90,z-.04,8.94,z+.04,1.85,2.05,'metal',.004);light('POINT',9.02,1.95,z,10,2800,'e',.04)
