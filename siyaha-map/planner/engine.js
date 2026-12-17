/* محرك القرار: كل قرار استعلام SQL يُنفَّذ فعليًا على SQLite داخل الصفحة */
(function(root){
const TYPES=['آثار','متاحف','ثقافة','ديني','بحر وشاطئ','غوص','صحراء ومغامرة','طبيعة','تسوق وحِرف','ترفيه ليلي'];
const NAT={'ألمانيا':[.8,.6,.6,.3,.9,.9,.7,.8,.4,.4,110],'بريطانيا':[.8,.7,.7,.4,.8,.6,.6,.6,.5,.6,115],'روسيا':[.5,.4,.4,.5,1,.7,.7,.4,.6,.7,95],'إيطاليا':[.8,.6,.7,.5,.9,.8,.6,.6,.5,.6,105],'فرنسا':[.9,.8,.8,.4,.6,.7,.7,.7,.6,.5,120],'السعودية':[.4,.4,.5,.6,.8,.4,.5,.6,.8,.8,150],'الإمارات':[.5,.5,.6,.5,.8,.5,.6,.6,.7,.8,180],'الصين':[1,.9,.7,.4,.4,.3,.6,.5,.6,.5,130],'أمريكا':[1,.9,.8,.6,.5,.6,.6,.6,.6,.5,190],'مصر':[.5,.4,.6,.6,.9,.4,.6,.7,.5,.7,50],'أخرى':[.7,.6,.6,.5,.7,.6,.6,.6,.6,.6,110]};
const AGE={'18-30':[.6,.4,.6,.3,.8,.9,1,.7,.5,1,3,19],'31-50':[.8,.7,.7,.5,.8,.7,.7,.7,.7,.7,3,18],'51-65':[.9,.8,.8,.6,.6,.4,.4,.8,.7,.5,2,17.5],'65+':[.9,.9,.8,.7,.5,.1,.2,.8,.6,.3,1,16]};
const PARTY={'عائلة بأطفال':[.6,.6,.6,.4,1,.4,.6,.8,.6,.3],'زوجان':[.8,.7,.8,.4,.8,.6,.6,.8,.7,.8],'أصدقاء':[.6,.4,.6,.3,.8,.9,1,.6,.5,1],'فرد':[.9,.8,.8,.5,.5,.7,.6,.7,.6,.6]};
const REL=[['آثار','متاحف',.6],['آثار','ثقافة',.4],['آثار','ديني',.3],['متاحف','آثار',.6],['متاحف','ثقافة',.4],['ثقافة','ديني',.4],['ثقافة','تسوق وحِرف',.3],['ثقافة','آثار',.3],['ديني','آثار',.3],['ديني','ثقافة',.4],['بحر وشاطئ','غوص',.5],['غوص','بحر وشاطئ',.6],['طبيعة','صحراء ومغامرة',.4],['صحراء ومغامرة','طبيعة',.4],['تسوق وحِرف','ثقافة',.3],['ترفيه ليلي','تسوق وحِرف',.2]];
const SEAS={w:[1,1,1,1,.55,.75,1,1,1,1],sp:[1,1,1,1,.9,1,1,1,1,1],su:[.8,1,.85,1,1,1,.6,.7,.95,1],au:[1,1,1,1,1,1,.95,1,1,1]};
const Q={};
Q.score=`CREATE TABLE scored AS
SELECT a.*, h.city AS home, h.heat,
  ROUND(100 * (0.7*CASE WHEN t.n_int=0 THEN 0.6 WHEN i.type IS NOT NULL THEN 1
       ELSE COALESCE((SELECT MAX(r.w) FROM rel r JOIN interest x ON x.type=r.a WHERE r.b=a.type),0.1) END
             + 0.1*n.w + 0.1*g.w + 0.1*p.w) * a.appeal/10.0
     * CASE WHEN cm.sea IS NULL OR a.type NOT IN ('بحر وشاطئ','غوص') THEN s.f
            WHEN a.type='غوص' THEN MIN(1,MAX(0.7,0.7+(cm.sea-20)*0.05))
            ELSE MIN(1,MAX(0.45,(cm.sea-19)/7.0)) END, 1) AS score,
  i.type IS NOT NULL AS wanted,
  CASE
    WHEN a.id IN (SELECT id FROM banned)              THEN 'حذفتَه من البرنامج'
    WHEN t.party='عائلة بأطفال' AND a.minage > t.kid  THEN 'لا يناسب عمر الأطفال'
    WHEN a.effort > t.maxeff                          THEN 'يحتاج جهدًا بدنيًا أعلى'
    WHEN a.nowinter=1 AND t.season='w'                THEN 'غير مناسب في الشتاء'
    WHEN a.cost > t.act_day*t.days                    THEN 'أعلى من ميزانية الأنشطة'
    ELSE 'ok' END AS status
FROM act a CROSS JOIN tourist t
JOIN home h     ON h.act=a.id
JOIN nat_pref n   ON n.nat=t.nat     AND n.type=a.type
JOIN age_pref g   ON g.age=t.age     AND g.type=a.type
JOIN party_pref p ON p.party=t.party AND p.type=a.type
JOIN season_fit s ON s.season=t.season AND s.type=a.type
LEFT JOIN interest i ON i.type=a.type
LEFT JOIN climate cm ON cm.city=h.city AND cm.month=t.month`;
Q.home=`CREATE TABLE home AS
SELECT act, city, COALESCE((SELECT CASE WHEN m.high>=34 THEN 2 WHEN m.high>=29 THEN 1 ELSE 0 END FROM climate m, tourist t WHERE m.city=x.city AND m.month=t.month),
                   (SELECT CASE t.season WHEN 'w' THEN c.hw WHEN 'sp' THEN c.hsp WHEN 'su' THEN c.hsu ELSE c.hau END
                   FROM city c, tourist t WHERE c.id=x.city)) AS heat
FROM (SELECT act, city, ROW_NUMBER() OVER (PARTITION BY act ORDER BY hr) AS rn FROM city_act) x WHERE rn=1`;
Q.reach=`SELECT s.id, s.name, ca.hr,
  CASE WHEN ca.hr <= 1.2 THEN 'قريب: رحلة ويعود'
       WHEN ca.hr <= 2.7 THEN 'متوسط: يوم كامل ويعود'
       WHEN t.move='no'  THEN 'بعيد: يوم طويل لأنه لا يغيّر الفندق'
       ELSE 'بعيد: يحتاج مبيتًا هناك' END AS decision
FROM scored s JOIN city_act ca ON ca.act=s.id AND ca.city=:base CROSS JOIN tourist t
WHERE s.status='ok' ORDER BY ca.hr`;
Q.target=`SELECT c.id, c.name, r.mode, r.hr, r.cost,
  ROUND(SUM(s.score*SQRT(s.dur)),0) AS pull,
  ROUND(SUM(s.score*SQRT(s.dur)) / (3 + r.hr), 1) AS rank
FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY home ORDER BY score DESC) rn FROM scored WHERE status='ok') s
JOIN city c ON c.id=s.home
JOIN (SELECT b, mode, hr, cost, ROW_NUMBER() OVER (PARTITION BY b ORDER BY hr) k
      FROM city_city, tourist t WHERE a=:base AND (mode='بري' OR t.fly=1)) r ON r.b=c.id AND r.k=1
WHERE s.rn<=5 AND r.hr<=:maxroad GROUP BY c.id ORDER BY rank DESC`;
Q.next=`SELECT * FROM (
  SELECT s.id, s.type, s.dur, s.cost, s.local, s.gov, g.hr AS go, b.hr AS back, s.close,
    MAX(s.open, CASE WHEN :first=1 AND :early=1 AND g.hr>1.5 THEN 5+g.hr ELSE :t+g.hr END) AS arr,
    s.score*SQRT(s.dur) * POW(CASE WHEN s.wanted THEN 0.9 ELSE 0.75 END,(SELECT COUNT(*) FROM used u WHERE u.type=s.type)) AS u,
    s.heat, s.outdoor, s.sea, s.wanted, s.id IN (SELECT id FROM pinned) AS pin
  FROM scored s JOIN leg g ON g.a=:here AND g.b=s.id
                JOIN city_act b ON b.city=:hotel AND b.act=s.id
  WHERE s.status='ok' AND (s.id NOT IN (SELECT id FROM used)
      OR (:rep=1 AND s.wanted=1 AND s.type IN ('بحر وشاطئ','غوص') AND s.dur<=7))
    AND b.hr<=:maxhr AND s.cost<=:pot )
WHERE arr+dur <= close+0.01 AND arr-:t-go <= 2.5
  AND (pin=1 OR go+dur+back <= :room+0.01)
  AND (pin=1 OR go+back <= 0.6 OR go+back <= :roadleft+0.01)
  AND (:eve=0 OR :evefree=1 OR wanted=1 OR pin=1)
  AND (arr+dur+back <= :dayend OR (:eve=1 AND close>=20 AND back<=0.8 AND arr+dur+back<=:ret)
       OR (back>1.2 AND :lastday=0 AND arr+dur+back <= :dayend+2))
  AND (:eve=0 OR (arr>=18 AND back<=0.8))
  AND (outdoor=0 OR sea=1 OR heat=0 OR (heat=1 AND (arr<13 OR arr>=15)) OR (heat=2 AND (arr<10.6 OR arr>=16)))
ORDER BY pin DESC, u*(1+:lam*(local-0.65)*2.2)/(dur + go*1.3 + CASE WHEN :first=1 THEN back ELSE 0 END + 0.5) DESC LIMIT 1`;
Q.enroute=`SELECT s.id, s.type, s.dur, s.cost, s.local, s.gov, x.hr AS go, y.hr AS back,
  ROUND(x.hr+y.hr-:direct,2) AS detour, s.score*SQRT(s.dur)*POW(0.8,(SELECT COUNT(*) FROM used u WHERE u.type=s.type)) AS u
FROM scored s JOIN city_act x ON x.act=s.id AND x.city=:a
              JOIN city_act y ON y.act=s.id AND y.city=:b
WHERE s.status='ok' AND s.id NOT IN (SELECT id FROM used) AND s.cost<=:pot
  AND x.hr+y.hr-:direct <= 0.9 AND x.hr>=0.9 AND y.hr>=0.9
  AND 7+x.hr >= s.open AND 7+x.hr+s.dur <= s.close AND (s.heat<2 OR s.outdoor=0 OR 7+x.hr<=11)
ORDER BY s.id IN (SELECT id FROM pinned) DESC, u*(1+:lam*(local-0.65)*2.2) - detour*40 DESC LIMIT 1`;
Q.choose=`WITH m AS (SELECT MAX(sat) ms, MAX(local) ml, MAX(spread) sp FROM opt WHERE cost<=(SELECT budget*days FROM tourist)),
r AS (SELECT o.id, ROUND(100.0*o.sat/m.ms,1) AS sat_pct, ROUND(o.local) AS local_usd, o.govs, o.acts,
        ROUND(100*(0.6*o.local/m.ml + 0.4*o.spread/MAX(m.sp,0.01)),1) AS planner
      FROM opt o, m WHERE o.cost<=(SELECT budget*days FROM tourist))
SELECT r.*, CASE WHEN sat_pct=(SELECT MAX(sat_pct) FROM r) THEN 'الأفضل للسائح' END AS best_t
FROM r WHERE sat_pct >= :theta ORDER BY planner DESC, sat_pct DESC`;
Q.rest=`SELECT s.id, s.name, s.type, c.name AS city, s.home, s.score, s.cost, s.wanted, s.status='ok' AS can,
  CASE WHEN s.status<>'ok' THEN s.status
       WHEN s.wanted=0 AND t.n_int>0 THEN 'خارج الاهتمامات التي اخترتها'
       WHEN s.heat=2 AND s.outdoor=1 AND s.sea=0 THEN 'مكشوف، والحر يقصره على الصباح أو المساء'
       ELSE 'مناسب، لكن لم يتسع له الوقت' END AS why
FROM scored s JOIN city c ON c.id=s.home CROSS JOIN tourist t
WHERE s.id NOT IN (SELECT act FROM plan)
  AND s.home IN (SELECT city FROM plan_day)
ORDER BY c.name, can DESC, s.score DESC`;
Q.value=`SELECT gov, ROUND(SUM(usd*share),0) AS local_usd, ROUND(SUM(usd),0) AS spent
FROM money GROUP BY gov ORDER BY local_usd DESC`;
function natFrom(D){if(!D.natpref)return NAT;const o={};for(const k in NAT)o[k]=[...(D.natpref[k]||Array(10).fill(null)).map(v=>v==null?0.5:v/100),NAT[k][10]];return o}
function Engine(SQL,D){
  const db=new SQL.Database(); this.db=db; this.D=D; this.Q=Q; this.stm={};
  db.create_function('SQRT',Math.sqrt); db.create_function('POW',Math.pow);
  const ins=(t,cols,rows)=>{db.run(`CREATE TABLE ${t}(${cols})`);const s=db.prepare(`INSERT INTO ${t} VALUES(${rows[0].map(()=>'?')})`);rows.forEach(r=>s.run(r));s.free()};
  db.run('BEGIN');
  ins('city','id TEXT PRIMARY KEY,name,gov,lon REAL,lat REAL,eco,mid,lux,share REAL,hw,hsp,hsu,hau,airport',D.cities);
  ins('act','id TEXT PRIMARY KEY,name,type,gov,lon REAL,lat REAL,dur REAL,cost REAL,outdoor,open REAL,close REAL,effort,minage,appeal REAL,local REAL,nowinter,sea',D.acts);
  ins('city_act','city,act,km,hr REAL',D.ca); ins('city_city','a,b,mode,km,hr REAL,cost',D.cc);
  ins('leg','a,b,hr REAL',[...D.aa,...D.ca.map(r=>[r[0],r[1],r[3]])]);
  const pref=o=>Object.entries(o).flatMap(([k,v])=>TYPES.map((t,i)=>[k,t,v[i]]));
  const NW=natFrom(D);ins('nat_pref','nat,type,w REAL',pref(NW)); ins('nat_spend','nat,usd',Object.entries(NW).map(([k,v])=>[k,v[10]]));
  ins('rel','a,b,w REAL',REL);
  ins('climate','city,month INT,high REAL,sea REAL',D.climate&&D.climate.length?D.climate:[['_',0,0,null]]);
  ins('age_pref','age,type,w REAL',pref(AGE)); ins('age_rule','age,maxeff,dayend',Object.entries(AGE).map(([k,v])=>[k,v[10],v[11]]));
  ins('party_pref','party,type,w REAL',pref(PARTY)); ins('season_fit','season,type,f REAL',pref(SEAS));
  db.run(`CREATE INDEX l1 ON leg(a,b);CREATE INDEX c1 ON city_act(city,act);
   CREATE TABLE interest(type);CREATE TABLE pinned(id);CREATE TABLE banned(id);CREATE TABLE used(id,type);
   CREATE TABLE plan(day,seq,act,start REAL,fin REAL,go REAL,note);CREATE TABLE plan_day(day,city);CREATE TABLE money(gov,usd,share);
   CREATE TABLE opt(id,sat,local,spread,govs,acts,cost);COMMIT`);
}
Engine.prototype={
 all(sql,p){const s=this.db.prepare(sql),o=[];const b={};for(const k in p||{})if(sql.includes(':'+k))b[':'+k]=p[k];s.bind(b);while(s.step())o.push(s.getAsObject());s.free();return o},
 one(key,p){const s=this.stm[key]||(this.stm[key]=this.db.prepare(Q[key]));s.reset();const b={};for(const k in p)if(Q[key].includes(':'+k))b[':'+k]=p[k];s.bind(b);const r=s.step()?s.getAsObject():null;s.reset();return r},
 sim(seq,lam,T){
  const db=this.db,N=seq.length,lvl=T.level,foodD={eco:10,mid:18,lux:35}[lvl];let sat=0,cost=0,n=0;const rows=[],money=[],days=[];
  db.run('DELETE FROM used');
  const C=this.C,put=(r,day,start,go,note)=>{this.use.run([r.id,r.type]);rows.push({day,act:r.id,start,fin:start+r.dur,go,note:note||''});sat+=r.u;cost+=r.cost;money.push([r.gov,r.cost,r.local]);n++};
  const nights=N-1;let pot=Math.max(0,T.budget*N-cost);
  for(let i=0;i<nights;i++){const c=C[seq[i]];cost+=c[lvl];money.push([c.gov,c[lvl],c.share])}
  for(let i=0;i<N;i++){cost+=foodD;money.push([C[seq[i]].gov,foodD,.8])}
  let prev=T.base;
  for(let i=0;i<N;i++){
   const day=i+1,city=seq[i],last=i===N-1,hot=C[city].heat===2;let here=city,t=hot?6.5:8,first=1,end=T.dayend,move=null;
   if(i===0&&T.arr==='airport')t=14; if(last)end=13;
   if(city!==prev){
    const L=this.road(prev,city,T);move={from:prev,to:city,mode:L.mode,hr:L.hr};if(L.hr>T.maxroad+0.01)sat-=1e4;cost+=L.cost;money.push([C[city].gov,L.cost,L.mode==='جوي'?.2:.6]);sat-=9*L.hr+45*Math.max(0,L.hr-4)+(T.age==='65+'?50:T.party==='عائلة بأطفال'?40:20);
    let e=null;if(L.mode==='بري'&&L.hr>1.8)e=this.one('enroute',{a:prev,b:city,direct:L.hr,lam,pot:T.budget*N-cost});
    if(e){put(e,day,7+e.go,e.go,'على الطريق');move.via=e.id;t=7+e.go+e.dur+e.back}else t=7+L.hr;
    t+=.5;first=0;if(t>12&&t<15)t+=.7;
   }
   if(i===0&&city!==prev)t=Math.max(t,14);
   let roadT=0,seaToday=0,cnt=0,lunch=t>=13,road=0,note='',load=move?move.hr+(move.via?this.D.acts.find(a=>a[0]===move.via)[6]:0):0;const base={hotel:city,lam,maxhr:Math.min(T.move==='no'?4.2:2.7,T.dayroad/2),lastday:last?1:0,early:(i===0&&T.arr==='airport')?0:1};
   while(cnt<(move&&T.nap?1:T.maxact)){
    const r=this.one('next',{...base,here,t,first,eve:0,dayend:end,ret:T.ret,roadleft:T.dayroad-roadT,room:T.E-load,evefree:1,rep:seaToday?0:1,pot:T.budget*N-cost});if(!r)break;load+=r.go+r.dur;roadT+=r.go;if(r.type==='بحر وشاطئ'||r.type==='غوص')seaToday=1;
    put(r,day,r.arr,r.go,note);note='';sat-=5*r.go;t=r.arr+r.dur;here=r.id;first=0;cnt++;road=r.back;
    if(!lunch&&t>=12.2){t+=1;lunch=true;if(T.nap&&r.back<=0.8){t=Math.max(t+r.back+T.rest/60,15.5);here=city;road=0;note='بعد راحة الظهيرة في الفندق'}}
   }
   t+=road;sat-=5*road;
   if(!last&&t<20.5&&(T.age!=='65+'||i%2===0)){
    const r=this.one('next',{...base,here:city,t:Math.max(t+.7,18.5),first:0,eve:1,dayend:0,room:T.E+2-load,ret:T.ret,roadleft:T.dayroad-roadT,evefree:T.pace==='busy'||!T.interests.length||cnt<=1?1:0,rep:0,pot:T.budget*N-cost});
    if(r)put(r,day,r.arr,r.go,'مساءً');
   }
   days.push({day,city,move});prev=city;
  }
  const g={};money.forEach(([a,u,s])=>g[a]=(g[a]||0)+u*s);const local=Object.values(g).reduce((a,b)=>a+b,0);
  const spread=1-Object.values(g).reduce((a,b)=>a+(b/local)**2,0);
  return{seq,lam,rows,money,days,sat,cost,local,spread,g,n}
 },
 road(a,b,T){const r=this.all(`SELECT * FROM city_city,tourist t WHERE a=:a AND b=:b AND (mode='بري' OR t.fly=1) ORDER BY hr LIMIT 1`,{a,b});return r[0]||{mode:'بري',hr:9,cost:50}},
 setup(I){
  const db=this.db;this.stm={};
  if(!I.month)I.month={w:1,sp:4,su:7,au:10}[I.season]||1;I.season=seasonOf(I.month);
  db.run('DROP TABLE IF EXISTS tourist');
  db.run('CREATE TABLE tourist AS SELECT ? AS nat,? AS age,? AS party,? AS kid,? AS season,? AS month,? AS budget,? AS days,? AS move,? AS n_int,(SELECT maxeff FROM age_rule WHERE age=?) AS maxeff,(SELECT dayend FROM age_rule WHERE age=?) AS dayend,0 AS act_day,? AS fly',[I.nat,I.age,I.party,I.kid,I.season,I.month,I.budget,I.days,I.move,I.interests.length,I.age,I.age,I.fly?1:0]);
  const level=I.budget<65?'eco':I.budget<170?'mid':'lux';
  db.run(`UPDATE tourist SET act_day=MAX(10,budget-${{eco:28,mid:68,lux:150}[level]})`);
  for(const[t,v]of[['interest',I.interests],['pinned',I.pinned],['banned',I.banned]]){db.run('DELETE FROM '+t);v.forEach(x=>db.run(`INSERT INTO ${t} VALUES(?)`,[x]))}
  db.run('DROP TABLE IF EXISTS home;DROP TABLE IF EXISTS scored');db.run(Q.home);db.run(Q.score);
  db.run('CREATE INDEX s1 ON scored(id)');
  if(this.use)this.use.free();this.use=db.prepare('INSERT INTO used VALUES(?,?)');
  this.C={};this.all(`SELECT c.*,COALESCE((SELECT CASE WHEN m.high>=34 THEN 2 WHEN m.high>=29 THEN 1 ELSE 0 END FROM climate m WHERE m.city=c.id AND m.month=t.month),CASE t.season WHEN 'w' THEN hw WHEN 'sp' THEN hsp WHEN 'su' THEN hsu ELSE hau END) heat,(SELECT high FROM climate m WHERE m.city=c.id AND m.month=t.month) high,(SELECT sea FROM climate m WHERE m.city=c.id AND m.month=t.month) seatemp FROM city c,tourist t`).forEach(c=>this.C[c.id]=c);
  const young=I.party==='عائلة بأطفال'&&I.kid<6,kids=I.party==='عائلة بأطفال';
  if(I.interests.includes('بحر وشاطئ')){const b=this.all(`SELECT s.id FROM scored s JOIN city_act ca ON ca.act=s.id AND ca.city=:base
     WHERE s.status='ok' AND s.type='بحر وشاطئ' AND s.dur<=5 AND ca.hr<=0.5 ORDER BY ca.hr LIMIT 1`,{base:I.base});
   if(b.length&&!I.pinned.includes(b[0].id)){db.run('INSERT INTO pinned VALUES(?)',[b[0].id]);this.beach=b[0].id}else this.beach=null}else this.beach=null;
  const RU=this.D.rules,pk=kids?(I.kid<6?'kid<6':I.kid<=12?'kid6-12':'teens'):{'زوجان':'couple','أصدقاء':'friends','فرد':'solo'}[I.party]||'couple';
  const pr=RU?RU.pace[I.pace||'mid']:{road:9,acts:4,end:23.7,rest:0},py=RU?RU.party[pk]:{road:9,acts:4,end:23.7,rest:0};
  const dayroad=Math.min(pr.road,py.road),ret=Math.min(pr.end,py.end),rest=Math.max(pr.rest,py.rest,I.age==='65+'?90:0);
  const pace=I.pace||'mid',E=Math.max(4.5,{calm:6,mid:8,busy:10}[pace]-(kids?1:0)-(I.age==='65+'?1.5:I.age==='51-65'?0.5:0));
  return{...I,pace,E,level,maxroad:Math.min(9.5,2*dayroad),young,dayroad,ret,rest,pk,nap:rest>=90,maxact:Math.min(pr.acts,py.acts),dayend:this.all('SELECT dayend d FROM tourist')[0].d+(I.party==='عائلة بأطفال'?-1:0)};
 },
 run(I){
  const T=this.setup(I),N=I.days,B=I.base,back=I.depart==='same',seqs=new Map(),add=s=>{if(s.length===N)seqs.set(s.join(),s)};
  const targets=this.all(Q.target,{base:B,maxroad:T.maxroad}).filter(r=>r.id!==B);this.targets=targets;
  const once=I.move==='once',must=I.must.filter(x=>x!==B).slice(0,once?1:4),rep=(c,n)=>Array(n).fill(c),tail=c=>back||!this.C[c].airport?[B]:[];
  if(I.move==='no'||(!must.length&&N<3))add(rep(B,N));
  else{
   if(!must.length)add(rep(B,N));
   const sets=must.length?[must]:[...targets.slice(0,5).map(t=>[t.id]),...(N>=6&&!once?targets.slice(0,3).flatMap((a,i)=>targets.slice(0,3).filter((b,j)=>i!==j).map(b=>[a.id,b.id])):[])];
   for(const s of sets){
    let o=[...s];if(must.length>1){o=[];let h=B,left=[...s];while(left.length){left.sort((a,b)=>this.road(h,a).hr-this.road(h,b).hr);h=left.shift();o.push(h)}}
    const tl=tail(o[o.length-1]),free=N-tl.length;
    const rec=(k,left,acc)=>{if(k===o.length){if(left>=1)add([...rep(B,left),...acc,...tl]);return}
      for(let m=1;m<=Math.min(o.length>1&&!must.length?2:4,left-1-(o.length-k-1));m++)rec(k+1,left-m,[...acc,...rep(o[k],m)])};
    rec(0,free,[]);
   }
   if(!seqs.size)add(rep(B,N));
  }
  const opts=[];this.db.run('BEGIN');let list=[...seqs.values()];for(const s of list)opts.push(this.sim(s,0,T));
  for(const x of opts.slice().sort((a,b)=>b.sat-a.sat).slice(0,10))opts.push(this.sim(x.seq,1,T));
  this.db.run('DELETE FROM opt');opts.forEach((o,i)=>this.db.run('INSERT INTO opt VALUES(?,?,?,?,?,?,?)',[i,o.sat,o.local,o.spread,Object.keys(o.g).length,o.n,o.cost]));
  let over=false,rank=this.all(Q.choose,{theta:I.theta}),all=this.all(Q.choose,{theta:0});
  if(!rank.length){over=true;const k=opts.map((o,i)=>i).sort((a,b)=>opts[a].cost-opts[b].cost)[0];rank=all=[{id:k,sat_pct:100,local_usd:Math.round(opts[k].local),planner:100}]}
  const pick=rank[0],o=opts[pick.id];
  const tb=all.slice().sort((a,b)=>b.sat_pct-a.sat_pct)[0],pb=all[0];
  this.commit(o);this.db.run('COMMIT');
  const ext=I.days<=12?this.extend(o,T,back):[];this.commit(o);
  const conflict=this.diagnose(o,I,T);
  return{conflict,T,o,pick,opts,all,tb,pb,nopt:opts.length,nok:rank.length,over,ext,rest:this.all(Q.rest),value:this.all(Q.value),reach:this.all(Q.reach,{base:B}),targets,
   counts:this.all(`SELECT status,COUNT(*) n FROM scored GROUP BY status ORDER BY n DESC`)};
 },
 diagnose(o,I,T){
  const top=I.interests[0];if(!top)return null;const hrs={};let tot=0;
  o.rows.forEach(r=>{const a=this.all('SELECT type,dur FROM act WHERE id=:id',{id:r.act})[0];hrs[a.type]=(hrs[a.type]||0)+a.dur;tot+=a.dur});
  const share=tot?(hrs[top]||0)/tot:0;if(share>=0.25)return null;
  const cand=this.all(`SELECT s.id,s.name,s.status,s.home,c.name AS city,COALESCE((SELECT MIN(hr) FROM city_city WHERE a=:base AND b=s.home AND mode='بري'),0) AS road,
     (SELECT MIN(hr) FROM city_city WHERE a=:base AND b=s.home AND mode<>'بري') AS air
   FROM scored s JOIN city c ON c.id=s.home WHERE s.type=:top ORDER BY s.status='ok' DESC, s.score DESC`,{base:I.base,top});
  const ok=cand.filter(c=>c.status==='ok'),pct=Math.round(share*100);
  if(!cand.length)return{top,pct,why:`لا توجد في بياناتنا أنشطة من نوع «${top}».`};
  if(!ok.length){const st={};cand.forEach(c=>st[c.status]=(st[c.status]||0)+1);const k=Object.entries(st).sort((a,b)=>b[1]-a[1])[0][0];
   return{top,pct,why:`كل أنشطة «${top}» مستبعدة، وأكثر الأسباب: ${k}.`}}
  const near=ok.filter(c=>c.home===I.base||c.road<=1.2),far=ok.filter(c=>c.home!==I.base&&c.road>1.2).sort((a,b)=>a.road-b.road)[0];
  const n=k=>k>=3&&k<=10?k+' أنشطة':k===1?'نشاط واحد':k===2?'نشاطان':k+' نشاطًا';
  const g={};ok.filter(c=>c.home!==I.base).forEach(c=>(g[c.home]=g[c.home]||{...c,k:0}).k++);const hub=Object.values(g).sort((a,b)=>b.k-a.k)[0];
  const air=x=>x.air&&!I.fly?' الطيران الداخلي يقرّبها.':'';
  if(!near.length&&far){const x=far;let fix;
   if(x.road>T.maxroad)fix=`أقربها في ${x.city} على بعد ${x.road.toFixed(1)} ساعة بالطريق.${air(x)}`;
   else if(I.move==='no')fix=`أقربها في ${x.city} على بعد ${x.road.toFixed(1)} ساعة. ليلة واحدة هناك تحل المشكلة، لكنه لا يقبل تغيير الفندق.`;
   else fix=`أقربها في ${x.city} على بعد ${x.road.toFixed(1)} ساعة ويحتاج مبيتًا هناك، والبرنامج المختار فضّل غيره ضمن حد الرضا.`;
   return{top,pct,why:`اهتمامه الأول «${top}» لم يأخذ إلا ${pct}% من وقت الأنشطة، ولا يوجد منه شيء قريب من مدينته في بياناتنا. ${fix}`}}
  return{top,pct,why:`اهتمامه الأول «${top}» لم يأخذ إلا ${pct}% من وقت الأنشطة، رغم وجود ${n(near.length)} مناسبة قريبة.${hub&&hub.k>near.length?` وأكبر تجمع لها في ${hub.city} (${n(hub.k)}) على بعد ${hub.road.toFixed(1)} ساعة بالطريق، ولم يدخل البرنامج.${air(hub)}`:' السبب غالبًا الوقت أو تنويع الأنواع.'}`};
 },
 commit(o){const d=this.db;d.run('DELETE FROM plan;DELETE FROM plan_day;DELETE FROM money');o.rows.forEach((r,i)=>d.run('INSERT INTO plan VALUES(?,?,?,?,?,?,?)',[r.day,i,r.act,r.start,r.fin,r.go,r.note]));o.days.forEach(x=>d.run('INSERT INTO plan_day VALUES(?,?)',[x.day,x.city]));o.money.forEach(m=>d.run('INSERT INTO money VALUES(?,?,?)',m))},
 extend(o,T,back){
  if(T.move==='once'&&new Set(o.seq).size>1)return[];
  let s=[...o.seq];const moved=new Set(s).size>1,ret=moved&&s[s.length-1]===T.base;const core=ret?s.slice(0,-1):s;const h=core[core.length-1],seen=new Set(s);
  const c=this.all(Q.target,{base:h,maxroad:T.maxroad}).filter(r=>!seen.has(r.id)).slice(0,3);
  return c.map(r=>{const tl=back||!this.C[r.id].airport?[T.base]:[];const add=tl.length&&!ret?3:2;const q=[...core,...Array(add-(tl.length&&!ret?1:0)).fill(r.id),...tl];
   const x=this.sim(q,o.lam,{...T,days:q.length});return{id:r.id,name:r.name,from:h,hr:r.hr,mode:r.mode,add:q.length-s.length,local:Math.round(x.local-o.local),there:Math.round(x.g[this.C[r.id].gov]||0)-Math.round(o.g[this.C[r.id].gov]||0),acts:x.rows.filter(a=>!o.rows.some(b=>b.act===a.act)).map(a=>a.act),perday:Math.round(x.cost/q.length)}});
 }
};
function seasonOf(m){return m===12||m<=2?'w':m<=5?'sp':m<=9?'su':'au'}
root.TourEngine=Engine;root.seasonOf=seasonOf;root.TourMeta={TYPES,NAT,AGE,PARTY};
})(typeof window!=='undefined'?window:globalThis);
