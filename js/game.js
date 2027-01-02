/* Bereket Vadisi — oyun motoru. Oyun verisi veritabanında (Supabase game_config; Claude sayfasında config/game kopyası), kayıt ve oylar js/storage.js üzerinden. */
(async()=>{
'use strict';
const $=s=>document.querySelector(s);
const cv=$('#cv'),main=cv.getContext('2d');
let g=main;
const TW=64,TH=32,W=36;

/* ---------- veri ---------- */
const DATA=await GameData.load();if(!DATA||!DATA.crops)throw new Error('Oyun verisi okunamadı. İnternet bağlantını kontrol edip sayfayı yenile.');
/* veritabanı anahtar sırasını korumaz: listeler game_config > order sırasıyla gösterilir */
{const ro=(o,ks)=>{if(!o||!ks)return o;const r={};for(const k of ks)if(k in o)r[k]=o[k];for(const k in o)if(!(k in r))r[k]=o[k];return r};if(DATA.order)for(const k of['crops','items','buildings'])DATA[k]=ro(DATA[k],DATA.order[k])}
const E=DATA.economy,ITEMS=DATA.items,CROPS=DATA.crops,B=DATA.buildings,EXP=DATA.expansions,LV=DATA.levels;
const lvRow=l=>LV[Math.max(1,Math.min(l,LV.length))-1];
const need=l=>l<=LV.length?LV[l-1].xp:Math.round(25*l**1.85/5)*5;
const maxFields=l=>lvRow(l).fields;
const nextFieldLv=()=>{const r=LV.find(r=>r.lv>S.lv&&r.fields>maxFields(S.lv));return r?r.lv:0};
const fieldCost=n=>E.fieldBase+n*E.fieldStep;
const upCost=n=>E.storeBase+n*E.storeStep;

/* ---------- durum ---------- */
let hoverPt=null,S,occ=[],seed=null,mode='normal',place=null,hover=null,floats=[],sheet=null;
let SKEW=0;const now=()=>Date.now()+SKEW;/* sunucu sürümünde saat sunucuya göre */
/* ---------- sunucu işlem kuyruğu (Supabase sürümü) ----------
   Altın, XP, seviye, ambar ve ekinler sunucuda değişir. Oyun önce ekranda uygular, işlemi kuyruğa koyar;
   sunucunun cevabı gelince (kuyrukta başka işlem yoksa) ekrandaki değerleri sunucununkiyle eşitler. */
const RM0=!!(window.Account&&Account.remote);let SQ=[],sqBusy=false,sqT=null,inAct=0;
function srv(op){if(!RM0||visit||!Social.act)return;SQ.push(op);clearTimeout(sqT);sqT=setTimeout(sqFlush,500)}
const act=f=>{inAct++;try{return f()}finally{inAct--}};
async function sqFlush(){if(!RM0||sqBusy||!Social.act)return;sqBusy=true;const ops=SQ.splice(0,200);let retry=0;
 try{await Store.saveNow();const t0=Date.now();const r=await Social.act(ops);srvSync(r,t0)}
 catch(e){if(!e||e.status===0||e.status>=500||e instanceof TypeError){SQ=ops.concat(SQ);retry=5000}else if(e&&e.code==='yasakli')toast('Hesabın yönetici tarafından askıya alındı. Oyunda işlem yapamazsın.');else console.warn('sunucu',e)}
 finally{sqBusy=false;if(SQ.length)sqT=setTimeout(sqFlush,retry||300)}}
const REJ={olmadi:'Henüz hazır değil',isci_yok:'Önce çiftliğine traktör ya da köylü kulübesi yerleştir',birlik_var:'Zaten bir birliktesin',birlik_adi:'Birlik adı 3–20 karakter olmalı: harf, rakam ve boşluk',birlik_alinmis:'Bu birlik adı alınmış, başka bir ad dene',seviye:'Seviyen henüz yetmiyor',cark_kapali:'Çark 5. seviyede açılır',cark_cevrildi:'Bugün çarkı çevirdin, gece 00:00\'da yenilenir',kendi:'Kendi paylaşımını tebrik edemezsin',curumemis:'Bu ekin çürümemiş',kervan_yok:'Kervan şu an çiftlikte değil',yuklu:'Bu sandık zaten yüklendi',secildi:'Yolunu zaten seçmişsin',sinir:'Bundan daha fazla alamazsın',yer:'Buraya konamaz',sira:'Sıra dolu',arazi:'Bu arazi henüz senin değil',seviye:'Seviyen yetmiyor',dolu:'Önce hasat et',fiyat:'Fiyat taban fiyatın altında',tezgah_dolu:'Tezgâhın dolu',satildi:'Bu ürün artık satışta değil',kendi:'Kendi ürününü alamazsın',altin:'Altının yetmiyor',ambar:'Ambarında yer yok',yok:'Ambarda o kadar ürün yok',gecersiz:'Geçersiz işlem',curumedi:'Bu ekin henüz çürümedi',bekliyor:'Bu yere yeni sipariş henüz gelmedi',bos:'Tarla zaten boş',bv:'BV yetmiyor',oldu:'Bu zaten hazır',alindi:'Bugünün hediyesini zaten aldın',gonderildi:'Bugün bu arkadaşına hediye gönderdin',eski:'Bu hediyenin süresi geçmiş',eksik:'Bu kademeye henüz ulaşmadın',yasakli:'Hesabın yönetici tarafından askıya alındı',tamam:'Bu başarımı tamamladın'};
function srvPull(){if(!RM0||!Social.act)return;if(SQ.length||sqBusy){clearTimeout(sqT);sqT=setTimeout(sqFlush,300);return}const t0=Date.now();Social.act([]).then(r=>srvSync(r,t0)).catch(()=>{})}
let lastRej=[];
async function srvWait(){clearTimeout(sqT);for(let i=0;i<60&&(SQ.length||sqBusy);i++){if(!sqBusy)await sqFlush();else await new Promise(r=>setTimeout(r,100))}}
function srvSync(r,t0){if(!r)return;const t1=Date.now();SKEW=r.t-(t0+t1)/2;lastRej=r.rej||[];{const kl=(r.gres||[]).filter(x=>x.k==='kol');if(kl.length)setTimeout(()=>kolSonuc(kl,r),250)}
 const mr=lastRej.find(x=>x.op&&!['harvest','plant','ack','collect'].includes(x.op.op));
 if(mr)toast(REJ[mr.why]||'Pazar işlemi yapılamadı');
 else if(r.rej&&r.rej.length){console.warn('Sunucu bazı işlemleri kabul etmedi',r.rej);if(r.rej.some(x=>/ambar|altin|olmadi|curudu|seviye|yok|yer|sinir/.test(x.why)))toast('Bazı işlemler sunucuda geçersiz sayıldı; çiftliğin sunucudaki hâline döndü')}
 if(SQ.length||visit)return;
 S.coins=+r.coins;S.xp=+r.xp;S.lv=+r.lv;S.inv=r.inv||{};if('kervan' in r)S.kervan=r.kervan||null;if('wheel' in r)S.wheel=r.wheel||{};if('seeds' in r)S.seeds=r.seeds||{};if('bv' in r)S.bv=+r.bv||0;if('ads' in r)S.ads=r.ads||null;if('box' in r)S.box=r.box||{};if('ev' in r)S.ev=r.ev||{};if('kol' in r)S.kol=r.kol||{};if('daily' in r){S.daily=r.daily||null;gSynced=true}if(r.stats)S.stats=r.stats;if(r.ach)S.ach=r.ach;if('style' in r){const ns=r.style||null;if(ns!==(S.style||null)){S.style=ns;if(typeof stylePrevs==='function')stylePrevs()}}
 if(r.objs){/* yerleşimin tek sahibi veritabanı: nesneler, çitler, arazi ve ambar sunucudan */
  S.objs=r.objs;S.fences=r.fences||[];S.size=+r.size||S.size;S.cap=+r.cap||S.cap;S.ups=+r.ups||0;if(r.nid)S.nid=+r.nid;
  const byId=id=>S.objs.find(o=>o.id===id);if(place&&place.obj)place.obj=byId(place.obj.id)||(place=null,null);if(curB)curB=byId(curB.id)||curB;if(typeof rebuild==='function')rebuild()}
 else for(const f of r.fields||[]){const o=S.objs.find(q=>q.id===f.id&&q.t==='field');if(!o)continue;o.crop=f.crop||null;if(f.pt!=null)o.pt=+f.pt;else delete o.pt;if(f.b)o.b=1;else delete o.b;if(f.rv)o.rv=1;else delete o.rv}
 if(Array.isArray(r.orders))S.orders=r.orders.map(od=>od&&(od.w||od.i&&Object.keys(od.i).every(k=>ITEMS[k]))?od:{w:now()+6e4});
 Store.save(S);if(typeof hud==='function')hud();if(sheet)renderSheet()}
function fresh(){
 const t=now();S={v:1,coins:E.startCoins,xp:0,lv:1,size:20,cap:E.startCap,ups:0,inv:{bugday:4},objs:[],fences:[],nid:1,orders:[],intro:0};
 const add=(t_,x,y,ex)=>S.objs.push(Object.assign({id:S.nid++,t:t_,x,y},ex||{}));
 add('ev',14,13);add('ambar',18,13);add('pano',21,14);
 for(let i=0;i<6;i++)add('field',14+i%3,18+(i/3|0),{crop:'bugday',pt:t-CROPS.bugday.t*1000-(8+i)*1000});
 add('cicek',17,17);add('cicek',17,16);
 let r=7;const rnd=()=>(r=(r*16807)%2147483647)/2147483647;
 rebuild();
 for(let k=0;k<260;k++){const x=rnd()*W|0,y=rnd()*W|0;if(occ[y*W+x])continue;const own=owned(x,y);
  if(own&&(x<12||x>25||y<11||y>22)===false)continue;if(own&&rnd()<.7)continue;
  const v=rnd();add(v<.5?'wtree':v<.75?'cali':'kaya',x,y);rebuild();}
 fillOrders();
}
async function load(){const j=await Store.load();if(j&&j.v===1){S=j;S.fences=S.fences||[];const old=S.objs.filter(o=>o.t==='cit');S.coins+=old.length*5;S.objs=S.objs.filter(o=>o.t!=='cit');if(S.xp>=need(S.lv))S.xp=need(S.lv)-1;
 /* tohum listesi değişti: artık satılmayan ekinler ambara ürün olarak geçer, yapılamayan siparişler yenilenir */
 for(const o of S.objs)if(o.t==='field'&&o.crop&&!CROPS[o.crop]){if(ITEMS[o.crop])S.inv[o.crop]=(S.inv[o.crop]||0)+1;o.crop=null}
 for(const k in S.inv)if(!ITEMS[k])delete S.inv[k];
 const pr=producible();S.orders=(S.orders||[]).map(od=>od&&od.w?od:od&&od.i&&Object.keys(od.i).every(k=>pr.includes(k))?od:newOrder());fillOrders();return}fresh()}
function save(){if(visit){Store.save(visit.me);return}Store.save(S);pubFarm()}
let visit=null,lastPub=0,lastProf='',pendingRev=null,fcache={};
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const myName=()=>S.nick?S.nick.a+' '+S.nick.b:'Çiftçi';
/* Takma ad listesi: gerçek kişi adı değil, çiftlik temalı uydurma ad ve soyadlar. */
const NICK_A=['Pamuk','Fındık','Zeytin','Badem','Leylek','Gelincik','Papatya','Karabaş','Tosun','Mercan','Ayva','Çınar','Kiraz','Lavanta','Sumak','Defne','Keklik','Kumru','Nane','Haşhaş','Fesleğen','Yonca'];
const NICK_B=['Tarlacı','Harmancı','Bostancı','Değirmenci','Bağcı','Arıcı','Çobanoğlu','Ekinci','Sulucu','Samancı','Kuyucu','Bahçıvan','Fidancı','Yaylacı','Pınarlı','Tohumcu','Kovancı','Dereli','Ambarcı','Çiftçioğlu'];
const NICK_OK=/^[\p{L}]{2,14}$/u;
const PII=[/[^\s@]+@[^\s@]+\.[^\s@]+/,/(?:\+?\d[\s().-]?){10,}/];
const hasPII=t=>PII.some(r=>r.test(t));
const RM=!!(window.Account&&Account.remote);/* sunucu (Supabase) sürümü */
let regMode='liste',regStep=1,regData=null,locked=false,fails=0,failUntil=0;
const FARM_OK=/^[\p{L}\p{N}][\p{L}\p{N} ]{1,18}[\p{L}\p{N}]$/u;
const farmKey=f=>String(f).toLocaleLowerCase('tr-TR').replace(/\s+/g,' ').trim();
const isOpen=()=>{try{return sessionStorage.getItem('bv-open')==='1'||localStorage.getItem('bv-remember')==='1'}catch(e){return false}};
function setOpen(rem){try{sessionStorage.setItem('bv-open','1');if(rem)localStorage.setItem('bv-remember','1');else localStorage.removeItem('bv-remember')}catch(e){}}
function clearOpen(){try{sessionStorage.removeItem('bv-open');localStorage.removeItem('bv-remember')}catch(e){}}
const pwErr=(p,f)=>p.length<6?'Şifre en az 6 karakter olmalı':p.length>64?'Şifre en fazla 64 karakter olabilir':f&&farmKey(p)===farmKey(f)?'Şifre çiftlik adınla aynı olamaz':'';
function lockClose(){$('.sh-h [data-a=close]').hidden=true}
function openReg(){openSheet('kayit',S.nick?'Hesabını güvene al':'Çiftçi kaydı');lockClose()}
function openLogin(){locked=true;openSheet('giris','Giriş');lockClose()}
function nickHTML(cur){let h=`<div class="seg"><button class="${regMode==='liste'?'on':''}" data-a="regmode" data-k="liste">Listeden seç</button><button class="${regMode==='kendim'?'on':''}" data-a="regmode" data-k="kendim">Kendim yazacağım</button></div>`;
 if(regMode==='liste'){const opt=(L,v)=>L.map(n=>`<option${n===v?' selected':''}>${n}</option>`).join('');
  h+=`<div class="regrow"><label>Ad<select id="rn1" class="inp">${opt(NICK_A,cur.a)}</select></label><label>Soyad<select id="rn2" class="inp">${opt(NICK_B,cur.b)}</select></label><button class="btn y" data-a="regdice">Rastgele</button></div>`}
 else h+=`<div class="regrow"><label>Ad<input id="rn1" class="inp" maxlength="14" value="${esc(cur.a)}" autocomplete="off"></label><label>Soyad<input id="rn2" class="inp" maxlength="14" value="${esc(cur.b)}" autocomplete="off"></label></div>
  <label class="chk"><input type="checkbox" id="rnok"> Yazdığım ad gerçek adım ya da soyadım değil, uydurma bir takma ad.</label>`;
 return h+`<p class="sub" style="margin-top:8px">Görünecek ad: <b id="rnprev"></b></p>`}
function readNick(){const x=$('#rn1').value.trim(),y=$('#rn2').value.trim();
 if(!NICK_OK.test(x)||!NICK_OK.test(y)){toast('Ad ve soyad 2–14 harf olmalı; rakam ve işaret kullanılamaz');return null}
 if(regMode==='kendim'&&!$('#rnok').checked){toast('Gerçek adın olmadığını onayla');return null}return{a:x,b:y}}
const busy=async(btn,f)=>{if(btn.disabled)return;btn.disabled=true;try{await f()}finally{btn.disabled=false}};
const farmSnap=()=>({v:1,size:S.size,lv:S.lv,style:S.style||undefined,fences:S.fences,objs:S.objs.map(o=>{const r={id:o.id,t:o.t,x:o.x,y:o.y};if(o.s)r.s=o.s;if(o.r)r.r=1;if(o.crop){r.crop=o.crop;r.pt=o.pt;if(o.b)r.b=1;if(o.rv)r.rv=1}if(TREE(o)&&o.pt!=null)r.pt=o.pt;if(o.in!=null)r.in=o.in;if(o.fe)r.fe=o.fe;return r})});
function pubFarm(force){if(visit||!Social.ready())return;const pk=myName()+'|'+(S.farm||'')+'|'+S.lv;if(pk!==lastProf){lastProf=pk;Social.setProfile({name:myName(),farm:S.farm||'',lv:S.lv}).catch(()=>{lastProf=''})}
 if(!force&&now()-lastPub<20000)return;lastPub=now();Social.publishFarm(farmSnap()).catch(()=>{lastPub=0})}
function applyRevives(list){if(visit){pendingRev=list;return}S.revDone=S.revDone||{};let n=0,nb=0,ch=false;const who=new Set();
 for(const it of list){const k=it.v?it.from+':v:'+it.t:it.from+':'+it.f+':'+it.pt;if(S.revDone[k])continue;S.revDone[k]=now();ch=true;
  if(it.v)continue;
  const o=S.objs.find(q=>q.id===it.f&&(q.t==='field'||TREE(q))),key=o&&(o.t==='field'?(CROPS[o.crop]?o.crop:null):B[o.t].fruit);
  const bo=it.k==='b'||(!RM0&&!it.k&&o&&o.t==='field'&&o.pt===it.pt&&cropStage(o)<3&&cropStage(o)>=0);
  if(key&&bo){const e=visitEntry(it.from,it.t);e.bst=e.bst||{};e.bst[key]=(e.bst[key]||0)+1;if(!RM0)o.b=1;nb++;who.add(it.from)}
  else if(key&&(RM0||(o.pt===it.pt&&stageOf(o)===4))){const e=visitEntry(it.from,it.t);e.rev[key]=(e.rev[key]||0)+1;if(!RM0){o.pt=now()-growOf(o);o.rv=1}n++;who.add(it.from)}}
 const ks=Object.keys(S.revDone);if(ks.length>600)ks.sort((a,b)=>S.revDone[a]-S.revDone[b]).slice(0,ks.length-450).forEach(k=>delete S.revDone[k]);
 if(!ch)return;Store.save(S);if(tab==='kayitlar')renderPage();if(n||nb)srvPull();
 if(n||nb){pubFarm(true);Social.profiles([...who]).then(p=>toast([...who].map(id=>p[id]&&p[id].name||'Bir arkadaşın').join(', ')+' '+[n?n+' çürümüş ekinini canlandırdı':'',nb?nb+' ekinine bereket kattı ✨':''].filter(Boolean).join(', ')+'!'))}}
async function startVisit(uid){if(!Social.ready())return;if(Social.reviveStatus)Social.reviveStatus().then(r=>{srvRev=r});toast('Çiftlik yükleniyor…');let f=null;try{f=await Social.getFarm(uid)}catch(e){}
 if(!f)return toast('Bu oyuncu çiftliğini henüz paylaşmamış');const npc=!!f.npc,name=npc?(NPC()&&NPC().name||'Steve'):(fcache[uid]&&fcache[uid].name)||'Arkadaşın';
 if(npc&&Array.isArray(f.objs)){const n=now();for(const o of f.objs){const g=+o.g;if(!(g>=0))continue;if(o.crop&&CROPS[o.crop])o.pt=n-CROPS[o.crop].t*1000*g;else if(B[o.t]&&B[o.t].ft)o.pt=n-B[o.t].ft*1000*g}}closeSheet();place=null;seed=null;mode='normal';
 visit={me:S,uid,name,npc,rev:0,sent:new Set(),cam:[camX,camY,z],style:DATA.styles&&DATA.styles[f.style]?f.style:null};
 S={v:1,coins:0,xp:0,lv:f.lv||1,size:f.size||20,cap:0,ups:0,inv:{},orders:[],nid:0,fences:Array.isArray(f.fences)?f.fences.map(String):[],
  objs:(Array.isArray(f.objs)?f.objs:[]).filter(o=>o&&B[o.t]).map(o=>{const r={id:o.id,t:o.t,x:+o.x,y:+o.y};if(o.s>0&&o.s<4)r.s=o.s|0;if(o.r)r.r=1;if(o.crop&&CROPS[o.crop]){r.crop=o.crop;r.pt=+o.pt;if(o.b)r.b=1}if(B[o.t].fruit&&o.pt!=null)r.pt=+o.pt;if(B[o.t].R_){r.jobs=[];r.done=[]}return r})};
 rebuild();document.body.classList.add('visiting');if(Ratings.setFarm)Ratings.setFarm(uid);updBanner();setBar();centerOn(18,17)}
function endVisit(){if(!visit)return;const v=visit;S=v.me;visit=null;if(Ratings.setFarm)Ratings.setFarm(null);rebuild();document.body.classList.remove('visiting');[camX,camY,z]=v.cam;
 if(v.rev){if(reviveNoReward())toast('Arkadaşına yardım ettin. Üretim yapmadığın için bu kez altın ve XP yok.');else{act(()=>{money(v.rev*E.reviveCoins,'Arkadaşa yardım: '+v.name,'xp');addXP(v.rev*E.reviveXp)});toast('Yardımın için +'+v.rev*E.reviveCoins+' altın, +'+v.rev*E.reviveXp+' XP')}}
 save();hud();updBanner();setBar();if(v.rev)srvPull();if(pendingRev){const l=pendingRev;pendingRev=null;applyRevives(l)}}
/* Hile önleme: üretmeden yalnızca canlandırma yapan oyuncu. Kurallar game_config > abuse */
const AB=Object.assign({prodMin:5,noRewardDay:8,banDay:10},DATA.abuse||{});
const dayKey=(t=new Date())=>t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');
function actRoll(){const me=visit?visit.me:S;const d=dayKey();let a=me.act;if(!a||!a.d){a=me.act={d,p:0,r:0,s:0};return a}
 if(a.d!==d){if(a.p>=AB.prodMin)a.s=0;else if(a.r>0)a.s=(a.s||0)+1;a.d=d;a.p=0;a.r=0}if(a.p>=AB.prodMin)a.s=0;return a}
function noteProd(n,counted){if(visit||!n)return;if(!counted&&!RM0&&Social.reportProd)Social.reportProd(n);const a=actRoll();a.p+=n;if(a.p>=AB.prodMin&&a.s){a.s=0;toast('Üretim yaptın, canlandırma ödülleri yeniden açıldı')}}
function noteRevive(){actRoll().r++}
/* Bugün kaçıncı "yalnızca canlandırma" günü? Bugün yeterli üretim yaptıysa 0. */
function idleDay(){const a=actRoll();return a.p>=AB.prodMin?0:(a.s||0)+1}
let srvRev=null;/* sunucudaki sayaç (Supabase sürümü); cihazdaki sayaçla birlikte bakılır */
const reviveBanned=()=>idleDay()>=AB.banDay||!!(srvRev&&srvRev.banned),reviveNoReward=()=>idleDay()>=AB.noRewardDay||!!(srvRev&&srvRev.noReward);
function abuseHTML(){const a=actRoll(),d=idleDay(),left=Math.max(0,AB.prodMin-a.p);if(!a.s&&!(a.r&&left))return'';
 const need=`Bugün <b>${left}</b> üretim daha yaparsan (hasat, bina ürünü toplama ya da sipariş teslimi) sayaç sıfırlanır.`;
 if(d>=AB.banDay)return`<div class="warn"><b>Canlandırma kapalı.</b> ${d-1} gündür üretim yapmadan yalnızca canlandırma yapıyorsun. ${need}</div>`;
 if(d>=AB.noRewardDay)return`<div class="warn"><b>Canlandırma ödülü yok.</b> ${d-1} gündür üretim yapmadan yalnızca canlandırma yapıyorsun; canlandırmalar arkadaşına yarar ama sana altın ve XP vermez. ${AB.banDay}. günde canlandırma tamamen kapanır. ${need}</div>`;
 if(a.s)return`<div class="note">${a.s} gündür üretim yapmadan canlandırma yapıyorsun. ${AB.noRewardDay}. günde canlandırma ödülü kesilir, ${AB.banDay}. günde canlandırma kapanır. ${need}</div>`;return''}
const visitRot=()=>S.objs.some(o=>o.t==='field'&&cropStage(o)===4);
function visitTap(px,py){const o=pick(px,py),rot=visitRot();if(visit.npc)return npcTap(o);if(TREE(o))return toast(B[o.t].n+' — '+(B[o.t].an?'hayvanların ürünü':'meyve ağaçları')+' çürümez');if(!o||o.t!=='field')return toast('Ziyaret: '+visit.name+' — '+(rot?'çürümüş ekin ara':'büyüyen ekinlere bereket kat'));const st=cropStage(o);
 if(st<0)return toast('Bu tarla boş');
 if(st===3)return toast('Bu ekin hasada hazır, yardıma ihtiyacı yok');
 if(st<3){if(rot)return toast('Önce çürümüş ekinleri canlandır, sonra büyüyenlere bereket katabilirsin');if(o.b)return toast('Bu ekine zaten bereket katıldı ✨')}
 if(reviveBanned())return toast('Canlandırma kapalı: '+(idleDay()-1)+' gündür üretmeden yalnızca canlandırma yapıyorsun. Kendi çiftliğinde üretim yap.');
 const k=o.id+':'+o.pt;if(visit.sent.has(k))return;visit.sent.add(k);const pt=o.pt;Social.sendRevive(visit.uid,o.id,pt).catch(e=>toast(e&&e.code?e.message:'Canlandırma gönderilemedi'));
 const c=iso(o.x+.5,o.y+.5);if(st===4){o.pt=now()-growOf(o);o.rv=1;floatTxt(c[0],c[1]-24,'Canlandı!','#9dff8a')}else{o.b=1;floatTxt(c[0],c[1]-24,'Bereket! ✨','#ffe27a')}visit.rev++;noteRevive();updBanner()}
const off=()=>(W-S.size)/2;
const owned=(x,y)=>{const o=off();return x>=o&&y>=o&&x<o+S.size&&y<o+S.size};
let fset=new Set();
function edgeAt(px,py){const[wx,wy]=toWorld(px,py);const a=wy/(TH/2),b=wx/(TW/2),fx=(a+b)/2,fy=(a-b)/2,x=Math.floor(fx),y=Math.floor(fy);
 const d=[[fy-y,'a',x,y],[y+1-fy,'a',x,y+1],[fx-x,'b',x,y],[x+1-fx,'b',x+1,y]].sort((p,q)=>p[0]-q[0])[0];return{d:d[0],t:d[1],x:d[2],y:d[3],k:d[1]+':'+d[2]+':'+d[3]}}
const parseE=k=>{const[t,x,y]=k.split(':');return{t,x:+x,y:+y,k}};
const edgeTiles=e=>e.t==='a'?[[e.x,e.y-1],[e.x,e.y]]:[[e.x-1,e.y],[e.x,e.y]];
const edgePts=e=>e.t==='a'?[iso(e.x,e.y),iso(e.x+1,e.y)]:[iso(e.x,e.y),iso(e.x,e.y+1)];
function edgeOK(e){const ts=edgeTiles(e);if(!ts.some(([x,y])=>owned(x,y)))return false;const[o1,o2]=ts.map(([x,y])=>at(x,y));if(o1&&o1===o2)return false;return!fset.has(e.k)}
/* Döndürülmüş nesne (r:1) ekranda aynalanır; eni ile boyu yer değiştirir */
const OW=o=>o.r?B[o.t].h:B[o.t].w,OH=o=>o.r?B[o.t].w:B[o.t].h;let MIR=0;
const ftxt=(s_,x,y)=>{if(MIR){g.save();g.scale(-1,1);g.fillText(s_,-x,y);g.restore()}else g.fillText(s_,x,y)};
function rebuild(){fset=new Set(S.fences);occ=new Array(W*W).fill(null);for(const o of S.objs){if(o.in!=null)continue;const ow=OW(o),oh=OH(o);for(let j=0;j<oh;j++)for(let i=0;i<ow;i++){const x=o.x+i,y=o.y+j;if(x>=0&&y>=0&&x<W&&y<W)occ[y*W+x]=o}}}
/* Küçük nesneler (saman balyası): bir karede 4 tane, her biri bir çeyrekte. Çeyreği sunucu seçer: ilk boş olan. */
/* mini değeri bir karedeki adet: 2 (koyun, yarım kare) ya da 4 (balya, tavuk; eski yazım 1). Bir karede yalnızca aynı adetliler durur. */
const MINI=t=>!!(B[t]&&B[t].mini),MCAP=t=>B[t]&&+B[t].mini===2?2:4,SUB=o=>!MINI(o.t)?[0,0]:MCAP(o.t)===2?((o.s|0)?[0,.5]:[.5,0]):[((o.s|0)&1)*.5,((o.s|0)>>1)*.5];
const minisAt=(x,y,ig)=>S.objs.filter(o=>o!==ig&&MINI(o.t)&&o.x===x&&o.y===y);
/* Kümes/ahır: evde yaşayan hayvanın x/y'si yok, 'in' = evinin id'si. Haritada yer tutmaz, dokunulmaz; evin önünde dolaşır. */
const HOME=t=>!!(B[t]&&B[t].home),inHouse=h=>S.objs.filter(o=>o.in===h.id),houses=ht=>S.objs.filter(o=>o.t===ht);
function freeSlot(x,y,ig,t){const m=minisAt(x,y,ig),cap=t?MCAP(t):4;if(t&&m.some(o=>MCAP(o.t)!==cap))return-1;const u=new Set(m.map(o=>o.s|0));for(let k=0;k<cap;k++)if(!u.has(k))return k;return-1}
const at=(x,y)=>x>=0&&y>=0&&x<W&&y<W?occ[y*W+x]:null;
const invTotal=()=>Object.values(S.inv).reduce((a,b)=>a+b,0);
const have=i=>S.inv[i]||0;
const count=t=>S.objs.filter(o=>o.t===t).length;
function give(i,n){S.inv[i]=have(i)+n;if(S.inv[i]<=0)delete S.inv[i]}

/* ---------- çizim yardımcıları ---------- */
const iso=(x,y)=>[(x-y)*TW/2,(x+y)*TH/2];
function poly(p,f,s,lw){g.beginPath();p.forEach((q,i)=>i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1]));g.closePath();if(f){g.fillStyle=f;g.fill()}if(s){g.strokeStyle=s;g.lineWidth=lw||1;g.stroke()}}
function circ(x,y,r,f,s,lw){g.beginPath();g.arc(x,y,r,0,7);if(f){g.fillStyle=f;g.fill()}if(s){g.strokeStyle=s;g.lineWidth=lw||1.5;g.stroke()}}
function ell(x,y,rx,ry,rot,f,s,lw){g.beginPath();g.ellipse(x,y,rx,ry,rot,0,7);if(f){g.fillStyle=f;g.fill()}if(s){g.strokeStyle=s;g.lineWidth=lw||1.5;g.stroke()}}
function ln(x1,y1,x2,y2,c,w){g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.strokeStyle=c;g.lineWidth=w||2;g.lineCap='round';g.stroke()}
function rr(x,y,w,h,r,f,s,lw){g.beginPath();g.roundRect(x,y,w,h,r);if(f){g.fillStyle=f;g.fill()}if(s){g.strokeStyle=s;g.lineWidth=lw||1.5;g.stroke()}}
function dia(x,y,w,h){return[iso(x,y),iso(x+w,y),iso(x+w,y+h),iso(x,y+h)]}
const up=(p,h)=>[p[0],p[1]-h];
const lerp=(a,b,u,h=0)=>[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u-h];
function box(x,y,w,h,H,cl,cr,ct){const[a,b,c,d]=dia(x,y,w,h);poly([d,c,up(c,H),up(d,H)],cl);poly([c,b,up(b,H),up(c,H)],cr);if(ct)poly([up(a,H),up(b,H),up(c,H),up(d,H)],ct);return{a,b,c,d}}
function roof(x,y,w,h,H,R,rb,rf,gab){
 const m=.14,X=x-m,Y=y-m,Wd=w+2*m,Hd=h+2*m;
 const a=up(iso(X,Y),H),b=up(iso(X+Wd,Y),H),c=up(iso(X+Wd,Y+Hd),H),d=up(iso(X,Y+Hd),H);
 const rs=up(iso(X,Y+Hd/2),H+R),re=up(iso(X+Wd,Y+Hd/2),H+R);
 poly([a,b,re,rs],rb);poly([d,c,re,rs],rf,'rgba(0,0,0,.15)');
 const gb=up(iso(x+w,y),H),gc=up(iso(x+w,y+h),H),ge=up(iso(x+w,y+h/2),H+R*.92);
 poly([gc,gb,ge],gab);
 for(let k=1;k<5;k++){const u=k/5;ln(...lerp(d,rs,u),...lerp(c,re,u),'rgba(0,0,0,.12)',1.2)}
}
function door(p,u1,u2,h,c){const[d,cc]=p;poly([lerp(d,cc,u1),lerp(d,cc,u2),lerp(d,cc,u2,h),lerp(d,cc,u1,h)],c,'rgba(0,0,0,.3)')}
function win(p,u1,u2,h1,h2){const[d,cc]=p;poly([lerp(d,cc,u1,h1),lerp(d,cc,u2,h1),lerp(d,cc,u2,h2),lerp(d,cc,u1,h2)],'#9fd3f2','#fff',2)}
/* Yol seçimi (game_config > styles, economy.styleLv): yalnızca binaların görünüşü. STY(): null (seçilmemiş), 'koy' ya da 'modern' */
let PSTY=null;const STY=()=>PSTY||(visit?visit.style:S&&S.style)||null;
const walls=p=>[[p.d,p.c],[p.c,p.b]];
function stone(p,hb){for(const[a,c]of walls(p)){poly([lerp(a,c,0),lerp(a,c,1),lerp(a,c,1,hb),lerp(a,c,0,hb)],'#a39b8a','rgba(0,0,0,.2)',1);ln(...lerp(a,c,0,hb/2),...lerp(a,c,1,hb/2),'#7d766a',1);for(let k=1;k<8;k++){const o=k%2?0:hb/2;ln(...lerp(a,c,k/8,o),...lerp(a,c,k/8,o+hb/2),'#7d766a',1)}}}
function timber(p,H){for(const[a,c]of walls(p)){for(const u of[.03,.5,.97])ln(...lerp(a,c,u,7),...lerp(a,c,u,H),'#6b4426',2.5);ln(...lerp(a,c,0,H-2),...lerp(a,c,1,H-2),'#6b4426',3)}}
function planks(p,H){for(const[a,c]of walls(p))for(let k=1;k<10;k++)ln(...lerp(a,c,k/10,0),...lerp(a,c,k/10,H),'rgba(0,0,0,.16)',1)}
function seams(p,H){for(const[a,c]of walls(p)){for(let k=1;k<6;k++)ln(...lerp(a,c,k/6,4),...lerp(a,c,k/6,H),'rgba(40,50,60,.16)',1);poly([lerp(a,c,0),lerp(a,c,1),lerp(a,c,1,4),lerp(a,c,0,4)],'#8c939a')}}
function ribs(p,H){for(const[a,c]of walls(p))for(let k=1;k<16;k++)ln(...lerp(a,c,k/16,0),...lerp(a,c,k/16,H),k%2?'rgba(255,255,255,.35)':'rgba(0,0,0,.14)',1)}
function wallFx(p,H,st){if(st==='koy'){stone(p,7);timber(p,H)}else if(st==='modern')seams(p,H)}
function winM(p,u1,u2,h1,h2){const[d,c]=p;poly([lerp(d,c,u1,h1),lerp(d,c,u2,h1),lerp(d,c,u2,h2),lerp(d,c,u1,h2)],'#8ec5e6','#3a4450',2);ln(...lerp(d,c,(u1+u2)/2,h1),...lerp(d,c,(u1+u2)/2,h2),'#3a4450',1.5);ln(...lerp(d,c,u1+(u2-u1)*.15,h2-4),...lerp(d,c,u1+(u2-u1)*.4,h1+6),'rgba(255,255,255,.55)',2)}
function fbox(p,u1,u2,h){const[d,c]=p;poly([lerp(d,c,u1-.02,h-5),lerp(d,c,u2+.02,h-5),lerp(d,c,u2+.02,h),lerp(d,c,u1-.02,h)],'#7a4a26');const cs=['#ff6fa0','#ffd23c','#ffffff','#e2412f'];for(let k=0;k<5;k++){const q=lerp(d,c,u1+(u2-u1)*(k+.5)/5,h+2);circ(q[0],q[1],2.2,cs[k%4])}}
function flatRoof(x,y,w,h,H,col){const m=.06,[a,b,c,d]=dia(x-m,y-m,w+2*m,h+2*m),P=5;poly([up(d,H),up(c,H),up(c,H+P),up(d,H+P)],tint(col,-.25));poly([up(c,H),up(b,H),up(b,H+P),up(c,H+P)],tint(col,-.4));poly([up(a,H+P),up(b,H+P),up(c,H+P),up(d,H+P)],tint(col,.12));
 const[i1,i2,i3,i4]=dia(x+.12,y+.12,w-.24,h-.24);poly([up(i1,H+P-1),up(i2,H+P-1),up(i3,H+P-1),up(i4,H+P-1)],col);return H+P}
function solar(x,y,w,h,top){const n=Math.max(1,Math.floor((w-.3)/.6));for(let i=0;i<n;i++){const[a,b,c,d]=dia(x+.25+i*.6,y+.3,.5,h-.6);poly([up(a,top+6),up(b,top+6),up(c,top+2),up(d,top+2)],'#2c4a78','#9fb4d0',1);ln(...lerp(up(a,top+6),up(d,top+2),.5),...lerp(up(b,top+6),up(c,top+2),.5),'#9fb4d0',.8)}}

/* ---------- eşya ikonları ---------- */
function sack(col,em){rr(-17,-10,34,36,12,col,'rgba(0,0,0,.25)');rr(-11,-22,22,12,5,col,'rgba(0,0,0,.25)');rr(-12,-14,24,5,2,'#8a5a32');rr(-17,6,34,9,0,'rgba(255,255,255,.55)');circ(0,10,6,em)}
const IC={
 bugday(){for(let i=-1;i<=1;i++){ln(i*5,28,i*12,-6,'#b88a2c',3);for(let k=0;k<4;k++){ell(i*12+(k%2?-4:4),-6-k*6,3.6,6.5,k%2?.5:-.5,'#f0c24b','#b88a2c',1)}ell(i*12,-30,3,6,0,'#f0c24b','#b88a2c',1)}},
 misir(){ell(-9,8,8,19,-.45,'#6fae3e');ell(9,8,8,19,.45,'#5a9a32');ell(0,-2,10,23,0,'#f6c936','#c99a1c');for(let j=-3;j<4;j++)for(let i=-1;i<=1;i++)circ(i*5,j*5.5-2,1.8,'#e3ac1e')},
 havuc(){ell(-6,-22,4,11,-.5,'#4f9a3a');ell(6,-22,4,11,.5,'#4f9a3a');ell(0,-24,4,12,0,'#5fae46');poly([[-11,-13],[11,-13],[1,28]],'#f08a2a','#c46412',1.5);ln(-5,-4,1,-4,'#c46412',1.5);ln(-2,6,4,6,'#c46412',1.5)},
 soya(){ell(0,0,11,25,.6,'#9cc44a','#6f9a2c',2);for(let k=-1;k<=1;k++)circ(k*8.5,-k*5.5,5.5,'#d4ea8a')},
 domates(){circ(0,5,21,'#e2412f','#a82618',2);circ(-8,-3,5,'rgba(255,255,255,.4)');poly([[0,-18],[5,-12],[12,-14],[6,-8],[-6,-8],[-12,-14],[-5,-12]],'#3f8a2e')},
 ahududu(){for(const[a,b]of[[-8,-8],[0,-10],[8,-8],[-11,1],[-3,0],[5,0],[11,1],[-7,9],[1,9],[8,9],[-2,17],[4,17]])circ(a,b,5.4,'#d8345f','#9c1f40',1);for(const[a,b]of[[-9,-10],[-1,-12],[-12,-1]])circ(a,b,1.5,'rgba(255,255,255,.5)');poly([[-10,-15],[0,-22],[10,-15],[0,-12]],'#3f8a2e')},
 yabanmersini(){for(const[a,b,r]of[[-10,4,11],[10,2,11],[0,-10,11]]){circ(a,b,r,'#4a5fc1','#2c3a86',1.5);circ(a-3,b-3,3,'rgba(255,255,255,.35)');for(let k=0;k<5;k++){const q=k/5*6.283;ln(a,b-r*.55,a+Math.cos(q)*3,b-r*.55+Math.sin(q)*3,'#2c3a86',1.4)}}},
 bogurtlen(){for(const[a,b]of[[-7,-8],[1,-10],[8,-6],[-10,1],[-2,0],[6,1],[11,4],[-6,9],[2,9],[8,10],[-1,17],[5,17]])circ(a,b,5.2,'#3b2350','#1c0f28',1);for(const[a,b]of[[-8,-10],[0,-12],[-11,-1],[-3,-2]])circ(a,b,1.5,'rgba(255,255,255,.45)');poly([[-9,-14],[1,-21],[10,-13],[1,-11]],'#3f8a2e')},
 aycicegi(){ln(0,30,0,8,'#4f8a2e',4);ell(-8,20,7,3.5,-.5,'#5fae46');for(let k=0;k<14;k++){const q=k/14*6.283;ell(Math.cos(q)*16,Math.sin(q)*16-6,4.6,9,q+1.571,'#f6c62e','#c99a1c',1)}circ(0,-6,11,'#6b4423','#4a2c14',1.5);for(let k=0;k<9;k++)circ(Math.cos(k*2.4)*k*.9,-6+Math.sin(k*2.4)*k*.9,1.3,'#8a5a32')},
 cilek(){circ(-9,-4,11,'#e23a4a');circ(9,-4,11,'#e23a4a');poly([[-19,-2],[19,-2],[0,27]],'#e23a4a');for(const[a,b]of[[-8,-2],[6,-6],[0,6],[-4,14],[8,6],[3,18]])ell(a,b,1.4,2,0,'#ffe27a');poly([[-12,-13],[0,-20],[12,-13],[0,-9]],'#3f8a2e')},
 kabak(){ell(-10,5,11,17,0,'#e8812a','#b35a12',1.5);ell(10,5,11,17,0,'#e8812a','#b35a12',1.5);ell(0,5,11,19,0,'#f59a3a','#b35a12',1.5);rr(-3,-20,6,9,2,'#6b4a2a');ell(9,-15,8,4,.4,'#4f9a3a')},
 pamuk(){ln(0,28,0,6,'#7a5232',3);ln(0,14,-10,8,'#7a5232',2);for(const[a,b,r]of[[-10,-2,10],[10,-2,10],[0,-12,11],[0,4,10]])circ(a,b,r,'#fbfbf6','#cfc8b8')},
 tavukyemi(){sack('#f2d27a','#f0c24b')},inekyemi(){sack('#a9d27a','#5a9a32')},koyunyemi(){sack('#f2b07a','#f08a2a')},
 yumurta(){ell(0,3,16,21,0,'#fbefd8','#d6bf98',2);ell(-5,-5,4,6,-.3,'rgba(255,255,255,.8)')},
 cikolatalisut(){rr(-7,-24,14,16,3,'#fff','#9fb3c8',2);rr(-13,-12,26,38,7,'#8a5230','#5a3418',2);rr(-8,-28,16,6,2,'#5a3418');rr(-13,2,26,12,0,'#f3e3c8');circ(0,8,4,'#5a3418')},
 cileklisut(){rr(-7,-24,14,16,3,'#fff','#9fb3c8',2);rr(-13,-12,26,38,7,'#f7b7cb','#c9637f',2);rr(-8,-28,16,6,2,'#d9443b');rr(-13,2,26,12,0,'#fff');poly([[-4,4],[4,4],[0,13]],'#d9443b');circ(0,4,4,'#d9443b')},
 sut(){rr(-7,-24,14,16,3,'#fff','#9fb3c8',2);rr(-13,-12,26,38,7,'#fff','#9fb3c8',2);rr(-8,-28,16,6,2,'#3a7bd5');rr(-13,2,26,12,0,'#3a7bd5')},
 yun(){for(const[a,b]of[[-12,4],[12,4],[0,-6],[-6,12],[6,12],[-10,-6],[10,-6],[0,6]])circ(a,b,10,'#f4efe4','#c9bea6')},
 ekmek(){ell(0,8,27,15,0,'#b0702e');ell(0,3,25,14,0,'#dd9a4f','#a8662a',1.5);for(let k=-1;k<=1;k++)ln(k*10-4,-2,k*10+4,8,'#a8662a',2.5)},
 misirekmegi(){rr(-23,-10,46,30,8,'#c89028');rr(-23,-14,46,26,8,'#eabf4a','#b88a2c',1.5);for(let k=0;k<6;k++)circ(-15+k*6,(k%2)*6-4,1.8,'#c89028')},
 kek(){rr(-20,-2,40,24,4,'#f6e3c0','#c9a678',1.5);rr(-22,-10,44,13,6,'#f48fb1','#d36b90',1.5);for(let k=-2;k<=2;k++)circ(k*8,3,3,'#f48fb1');circ(0,-16,6,'#e23a4a');ln(0,-22,3,-25,'#3f8a2e',2)},
 tereyagi(){ell(0,15,27,9,0,'#e8eef5','#a9b8c8');poly([[-17,8],[13,8],[19,0],[19,-10],[-11,-10],[-17,-2]],'#f2cd52');poly([[-17,-2],[-11,-10],[19,-10],[13,-2]],'#ffe27a','#d9ad2a',1.2)},
 peynir(){poly([[-23,16],[23,16],[23,-4],[-23,6]],'#f5bf2a','#c99a1c',1.5);poly([[-23,6],[23,-4],[23,-14]],'#ffd95a','#c99a1c',1.5);for(const[a,b,r]of[[-10,10,3.5],[8,8,4.5],[15,2,2.5]])circ(a,b,r,'#d9a01c')},
 atki(){g.save();g.rotate(-.55);rr(-28,-8,56,16,5,'#d9443b');for(let k=-2;k<=2;k++)rr(k*10-2,-8,4,16,0,'#fff4da');for(let k=0;k<4;k++){ln(-28,-6+k*4,-33,-6+k*4,'#d9443b',2);ln(28,-6+k*4,33,-6+k*4,'#d9443b',2)}g.restore()},
 kazak(){poly([[-14,-18],[14,-18],[27,-6],[22,10],[15,4],[15,24],[-15,24],[-15,4],[-22,10],[-27,-6]],'#3a6fb0','#244d82',2);rr(-15,4,30,6,0,'#fff4da');ell(0,-18,7,3,0,'#244d82')},
 elma(){circ(0,5,20,'#e2412f','#a82618',2);circ(-7,-2,5,'rgba(255,255,255,.4)');ln(0,-13,2,-23,'#6b4a2a',3);ell(9,-19,8,3.5,-.5,'#4f9a3a')},
 armut(){circ(0,11,17,'#c9d24a');circ(0,-5,11,'#c9d24a');ell(-6,6,4,7,-.3,'rgba(255,255,255,.4)');ln(0,-15,2,-24,'#6b4a2a',3);ell(9,-20,8,3.5,-.5,'#4f9a3a')},
 kiraz(){ln(-9,5,3,-21,'#4f7a2a',2.5);ln(10,7,3,-21,'#4f7a2a',2.5);ell(11,-21,9,3.5,.3,'#4f9a3a');circ(-9,13,11,'#b8162c','#7a0e1c',1.5);circ(10,15,11,'#b8162c','#7a0e1c',1.5);circ(-12,9,3,'rgba(255,255,255,.45)');circ(7,11,3,'rgba(255,255,255,.45)')},
 seftali(){circ(0,5,21,'#f5a05a','#c96a2a',2);circ(7,8,11,'rgba(230,80,70,.35)');ln(-2,-14,1,20,'rgba(160,70,30,.35)',2);ell(8,-18,9,4,-.5,'#4f9a3a')},
 erik(){ell(0,5,17,21,0,'#6a3d8f','#43215e',2);ell(-6,-3,4,7,-.3,'rgba(255,255,255,.35)');ln(0,-15,1,-24,'#6b4a2a',3)},
 portakal(){circ(0,5,21,'#f39a1e','#c46e0c',2);for(const[a,b]of[[-8,0],[6,-4],[2,10],[-4,14],[10,8]])circ(a,b,1.2,'#d9800f');circ(-7,-4,4,'rgba(255,255,255,.35)');ell(8,-18,9,4,-.5,'#2f7a34')},
 nar(){circ(0,7,20,'#c0272d','#86161b',2);poly([[-7,-11],[-4,-21],[0,-13],[4,-21],[7,-11]],'#a01e23','#86161b',1.5);circ(-7,0,4,'rgba(255,255,255,.35)')},
 zeytin(){ln(-22,-18,20,14,'#6b5a3a',3);for(const[a,b,r]of[[-10,-12,.5],[8,-2,.5],[-4,6,.9],[14,8,.4]])ell(a,b,8,3,r,'#9bb07a');for(const[a,b]of[[-11,2],[3,12],[-1,-12],[12,-6]])ell(a,b,6.5,8.5,.4,'#3d4a2a','#222a14',1.5)},
 coin(){circ(0,0,24,'#ffc93c','#c58b12',4);circ(0,0,15,null,'#e8a520',3);poly([[0,-9],[3,-3],[9,-2],[4,2],[6,9],[0,5],[-6,9],[-4,2],[-9,-2],[-3,-3]],'#e8a520')},
 bv(){poly([[0,-26],[20,-12],[20,12],[0,26],[-20,12],[-20,-12]],'#22b573','#0d6b40',3);poly([[0,-26],[20,-12],[0,-6],[-20,-12]],'#5fdc9f');poly([[0,26],[20,12],[0,6],[-20,12]],'#139158');g.fillStyle='#fff';g.font='900 17px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.lineWidth=3;g.strokeStyle='#0d6b40';g.strokeText('BV',0,1);g.fillText('BV',0,1)},
 xp(){poly([[0,-26],[7,-9],[25,-8],[11,4],[16,22],[0,12],[-16,22],[-11,4],[-25,-8],[-7,-9]],'#4aa8ec','#1d5a8a',3)},
 box(){rr(-20,-12,40,32,4,'#c08a4e','#7a4a26',2);rr(-22,-18,44,10,3,'#d9a36a','#7a4a26',2);rr(-4,-18,8,38,0,'#9c6236')}
};
/* Resimler: img/resimler.json varsa oradaki her ad için img/<ad>.png yüklenir ve kod çiziminin yerine geçer; olmayan resim için kod çizimi kalır.
   resimler.json: {"ad": {"k": genişlik katı (varsayılan 1), "dx": yatay kaydırma, "dy": dikey kaydırma}}. Adlar: docs/GORSEL.md */
const SPR={};let SPRM={};
try{const r=await fetch('img/resimler.json',{cache:'no-cache'});if(r.ok){SPRM=await r.json();await Promise.all(Object.keys(SPRM).map(k=>new Promise(res=>{const im=new Image();im.onload=()=>{SPR[k]=im;res()};im.onerror=()=>res();im.src='img/'+k+'.png'})))}}catch(e){}
/* resmi, alt ortası (cx, by) noktasına gelecek ve fw genişliğinde (× k) çizer */
function spr(k,cx,by,fw){const im=SPR[k];if(!im)return false;const m=SPRM[k]||{},w=fw*(m.k||1),h=w*im.height/im.width;g.drawImage(im,cx-w/2+(m.dx||0),by-h+(m.dy||0),w,h);return true}
IC.kol=()=>{g.translate(-4,4);g.scale(1.05,1.05);g.fillStyle='#f2b632';g.strokeStyle='#8a5a12';g.lineWidth=2.5;g.beginPath();g.moveTo(-18,-18);g.lineTo(-5,-18);g.arc(0,-20,6,Math.PI*.8,Math.PI*.2,false);g.lineTo(18,-18);g.lineTo(18,-5);g.arc(20,0,6,-Math.PI*.7,Math.PI*.7,false);g.lineTo(18,18);g.lineTo(-18,18);g.lineTo(-18,5);g.arc(-16,0,6,Math.PI*.3,-Math.PI*.3,true);g.closePath();g.fill();g.stroke()};
IC.m_traktor=()=>{g.scale(1.45,1.45);g.translate(2,14);drawMach(1,0,0,1,0)};IC.m_koylu=()=>{g.scale(1.5,1.5);g.translate(0,17);drawMach(0,0,0,1,0)};
const icons={},iconURL={};
for(const k of new Set([...Object.keys(IC),...Object.keys(SPR).filter(n=>n.startsWith('ikon_')).map(n=>n.slice(5))])){const c=document.createElement('canvas');c.width=c.height=64;g=c.getContext('2d');g.translate(32,32);if(SPR['ikon_'+k]){const im=SPR['ikon_'+k],q=56/Math.max(im.width,im.height);g.drawImage(im,-im.width*q/2,-im.height*q/2,im.width*q,im.height*q)}else if(IC[k])IC[k]();icons[k]=c;iconURL[k]=c.toDataURL()}
g=main;
const img=(k,cl='')=>`<img class="${cl}" src="${iconURL[k]}" alt="">`;

/* ---------- bitkiler ---------- */
function plant(id,x,y,st){
 if(st===4){g.lineCap='round';for(const[a,b,c]of[[-7,-9,'#b59a62'],[6,-10,'#a88c55'],[-1,-12,'#c2a86e']]){g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+a*.3,y+b,x+a,y+b*.55);g.strokeStyle=c;g.lineWidth=2.4;g.stroke();ell(x+a,y+b*.55+1,2.8,1.8,a<0?.6:-.6,'#6b5536')}return}
 const s=[.35,.6,.85,1][st];
 if(st<3){if(id==='bugday'||id==='misir'){for(let k=-1;k<=1;k++)ln(x+k*2,y,x+k*4*s,y-14*s*(id==='misir'?1.5:1),'#5fae46',2)}else{ell(x-3*s,y-5*s,3*s+1,6*s+1,-.6,'#5fae46');ell(x+3*s,y-5*s,3*s+1,6*s+1,.6,'#4f9a3a');if(id==='kabak'&&st==2)ell(x,y-1,4,3,0,'#c9d24a')}return}
 switch(id){
 case'bugday':for(let k=-1;k<=1;k++){ln(x+k*2,y,x+k*5,y-17,'#c9a03a',1.6);ell(x+k*5,y-19,2,4.5,k*.3,'#f0c24b')}break;
 case'misir':ln(x,y,x,y-26,'#4f9a3a',2.4);ell(x-4,y-14,3,7,-.6,'#5fae46');ell(x+5,y-18,2.6,6,.4,'#f6c936','#c99a1c',1);ell(x+3,y-24,3,6,.6,'#5fae46');break;
 case'havuc':ell(x-3,y-6,2.5,6,-.5,'#4f9a3a');ell(x+3,y-6,2.5,6,.5,'#4f9a3a');ell(x,y-7,2.5,7,0,'#5fae46');ell(x,y,4,2.4,0,'#f08a2a');break;
 case'soya':circ(x-4,y-6,5,'#5a9a32');circ(x+4,y-6,5,'#4f9a3a');circ(x,y-10,5,'#6fae3e');ell(x-2,y-6,1.5,3.5,.5,'#d4ea8a');ell(x+4,y-9,1.5,3.5,-.5,'#d4ea8a');break;
 case'domates':ln(x,y,x,y-16,'#4f8a2e',2);circ(x-3,y-10,6,'#4f9a3a');circ(x+3,y-13,5,'#5fae46');circ(x-4,y-8,2.8,'#e2412f');circ(x+4,y-11,2.8,'#e2412f');circ(x+1,y-5,2.6,'#e2412f');break;
 case'ahududu':ell(x,y-4,8,4.5,0,'#4f9a3a');for(const[a,b]of[[-4,-5],[3,-4],[0,-8],[5,-8]])circ(x+a,y+b,2.2,'#d8345f');break;
 case'yabanmersini':ln(x,y,x,y-10,'#6b4a2a',1.6);ell(x,y-9,8,4.5,0,'#4f9a3a');for(const[a,b]of[[-4,-9],[3,-8],[0,-12],[5,-12]])circ(x+a,y+b,2.2,'#4a5fc1');break;
 case'bogurtlen':ell(x,y-4,8,4.5,0,'#3f7f2e');for(const[a,b]of[[-4,-5],[3,-4],[0,-8],[5,-8]])circ(x+a,y+b,2.2,'#3b2350');break;
 case'aycicegi':ln(x,y,x,y-22,'#4f8a2e',2.2);ell(x-4,y-10,3.5,2,-.5,'#5fae46');for(let k=0;k<8;k++){const q=k/8*6.283;circ(x+Math.cos(q)*4.6,y-24+Math.sin(q)*4.6,2.4,'#f6c62e')}circ(x,y-24,3,'#6b4423');break;
 case'cilek':ell(x,y-3,8,4.5,0,'#4f9a3a');circ(x-4,y-3,2.2,'#e23a4a');circ(x+3,y-2,2.2,'#e23a4a');circ(x+1,y-6,2,'#e23a4a');break;
 case'kabak':ell(x+4,y-6,4,2.5,.4,'#4f9a3a');ell(x,y-2,7,5,0,'#f08a2a','#b35a12',1);ln(x,y-7,x+1,y-9,'#6b4a2a',2);break;
 case'pamuk':ln(x,y,x,y-12,'#7a5232',1.6);circ(x-3,y-10,3.4,'#fff','#d8d2c4',1);circ(x+3,y-12,3.4,'#fff','#d8d2c4',1);circ(x,y-15,3.4,'#fff','#d8d2c4',1);break;
 }
}
const rotMs=c=>(CROPS[c].rot||CROPS[c].t)*1000;
/* o.rv: çürükten kurtarılmış ekin, bir daha çürümez */
const cropStage=o=>{if(!o.crop)return -1;const g=CROPS[o.crop].t*1000,e=now()-o.pt;return e>=g+rotMs(o.crop)&&!o.rv?4:e>=g?3:e>g*.66?2:e>g*.33?1:0};
/* Meyve ağaçları (game_config > buildings, cat tree): ömür boyu kalır. pt'den ft saniye sonra meyve olgunlaşır ve toplanana kadar bekler (çürümez).
   Toplam ağaç hakkı: seviye - economy.treeFrom + 1 (5. seviyede 1, 6'da 2 ...) */
const TREE=o=>!!(o&&B[o.t]&&B[o.t].fruit&&o.in==null),ftMs=o=>B[o.t].ft*1000,treeFrom=()=>E.treeFrom||5,treeLim=l=>Math.max(0,l-treeFrom()+1);
const treeStage=o=>{if(o.pt==null)return 0;const g=ftMs(o),e=now()-o.pt;return e>=g?3:e>g*.6?2:e>g*.25?1:0};
const stageOf=o=>o.t==='field'?cropStage(o):TREE(o)?treeStage(o):-1,growOf=o=>o.t==='field'?CROPS[o.crop].t*1000:ftMs(o);
function cow(X,Y,bc,sc,bob){for(const k of[-8,-3,4,9])ln(X+k,Y-10,X+k,Y,'#5a4636',3);ell(X,Y-16+bob,16,10,0,bc,'#3e2a1a',1.5);ell(X-5,Y-18+bob,4,3,0,sc);ell(X+5,Y-13+bob,3.4,2.6,0,sc);
 ell(X+15,Y-22+bob,7,6,0,bc,'#3e2a1a',1.5);ell(X+18,Y-19+bob,4,3,0,'#f4b4b4','#3e2a1a',1);circ(X+14,Y-25+bob,1.4,'#222');poly([[X+10,Y-27+bob],[X+7,Y-32+bob],[X+13,Y-28+bob]],'#f2e6c8','#3e2a1a',1)}
function drawPet(o,t){const b=B[o.t],q=iso(o.x+.5,o.y+.5),st=o.pv?3:treeStage(o),X=q[0]-3,Y=q[1]+2,C={inek_cik:['#8a5230','#4e2a12'],inek_cil:['#f6c1d2','#d9443b'],inek:['#fbfaf5','#2f2a26']}[o.t]||['#fbfaf5','#2f2a26'];
 ell(X+3,Y,16,6,0,'rgba(0,0,0,.18)');cow(X,Y,C[0],C[1],o.pv?0:Math.sin(t/600+o.x));
 if(st===3&&!o.pv)bubble(q[0],Y-50,b.fruit)}
function drawTree(o,t){const b=B[o.t],q=iso(o.x+.5,o.y+.5),st=o.pv?3:treeStage(o),cc=b.cc||'#4f9a3a',X=q[0],Y=q[1];
 ell(X,Y,17,7,0,'rgba(0,0,0,.18)');rr(X-3.5,Y-26,7,26,2,'#7a4a26');
 circ(X,Y-36,18,tint(cc,-.12));circ(X-10,Y-31,12,cc);circ(X+9,Y-42,11,tint(cc,.15));circ(X+10,Y-29,10,cc);circ(X-6,Y-46,9,tint(cc,.1));
 const F=[[-9,-36],[7,-31],[2,-46],[-3,-27],[11,-41],[-12,-44]];
 if(st>=1)for(const[a,c]of F){if(st<3)circ(X+a,Y+c,st===1?1.6:2.3,'#a8d06a');else{circ(X+a,Y+c,3.4,b.fc,'rgba(0,0,0,.25)',.8);circ(X+a-1,Y+c-1,1,'rgba(255,255,255,.6)')}}
 if(st===3&&!o.pv){const s=(t/400+o.x*1.3+o.y)%6;if(s<1){const a=s*Math.PI;circ(X+12,Y-56-s*4,2.2*Math.sin(a)+.1,'#fff')}}}

/* ---------- nesne çizimi ---------- */
const T=()=>performance.now();
/* çit görseli: [sol direk ayağı x,y, sağ direk ayağı x,y] (img px) — sprite yoksa kodla çizilir */
const FEN={cit:[40,270,480,540],'cit.modern':[40,190,470,495]};
function fenceSeg(p,q,m){if(m===undefined)m=STY()==='modern';const fk=m?'cit.modern':'cit',im=SPR[fk];if(im){let a=p,b=q;if(a[0]>b[0])[a,b]=[b,a];const fl=b[1]<a[1],F=FEN[fk],n=Math.max(1,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/36)),fx=(F[0]+F[2])/2,fy=(F[1]+F[3])/2;
 for(let i=0;i<n;i++){const s=lerp(a,b,i/n),e=lerp(a,b,(i+1)/n),sc=Math.abs(e[0]-s[0])/(F[2]-F[0]);g.save();g.translate((s[0]+e[0])/2,(s[1]+e[1])/2);if(fl)g.scale(-1,1);g.drawImage(im,-fx*sc,-fy*sc,im.width*sc,im.height*sc);g.restore()}return}
 const pc=m?'#8a939c':'#8a5a32',rc=m?'#c3c9d0':'#b07a46';const n=Math.max(2,Math.round(Math.hypot(q[0]-p[0],q[1]-p[1])/14));for(let k=0;k<=n;k++){const r=lerp(p,q,k/n);ln(r[0],r[1],r[0],r[1]-12,pc,m?2:3)}ln(...up(p,9),...up(q,9),rc,m?2:2.5);ln(...up(p,4),...up(q,4),rc,m?2:2.5)}
function animal(kind,x,y,t,i,busy){
 const bob=busy?Math.abs(Math.sin(t/220+i))*2:0;y-=bob;
 if(kind==='tavuk'){ell(x,y-6,6,5,0,'#fff','#cfc5b5',1);circ(x+5,y-11,3.4,'#fff','#cfc5b5',1);circ(x+5,y-15,1.8,'#e2412f');poly([[x+8,y-11],[x+11,y-10],[x+8,y-9]],'#f2a31c');ln(x-1,y-1,x-1,y+2,'#f2a31c',1.4);ln(x+2,y-1,x+2,y+2,'#f2a31c',1.4)}
 else if(kind==='inek'){for(const k of[-6,-2,3,7])ln(x+k,y-6,x+k,y+1,'#5a4636',2.4);ell(x,y-10,11,7,0,'#fff','#8a7a6a',1);ell(x-3,y-11,3,2.4,0,'#333');ell(x+4,y-8,2.6,2,0,'#333');ell(x+11,y-14,4.5,4,0,'#fff','#8a7a6a',1);ell(x+13,y-12,2.4,1.6,0,'#f4b0b0');ln(x+9,y-18,x+8,y-21,'#d9c8a8',1.6)}
 else{for(const k of[-5,-1,3,6])ln(x+k,y-4,x+k,y+1,'#3b2f28',2);for(const[a,b]of[[-6,-9],[0,-11],[6,-9],[-3,-6],[3,-6],[0,-7]])circ(x+a,y+b,4.4,'#f4efe4','#cfc5b0',1);ell(x+10,y-11,3.6,4.4,.3,'#3b2f28')}
}
/* tek tek hayvan (tavuk, koyun): karenin çeyreğinde ya da yarısında; resmi varsa resim, yoksa çizim. Ürün hazırsa küçük balon. */
function drawMiniAnimal(o,t){const b=B[o.t],[dx,dy]=SUB(o),c=iso(o.x+dx+.25,o.y+dy+.25),st=o.pv?3:treeStage(o),big=MCAP(o.t)===2,k=o.pv?1.6:1;
 if(o.pv){g.save();g.translate(c[0],c[1]);g.scale(k,k);g.translate(-c[0],-c[1])}
 ell(c[0],c[1]+1,big?11:7,big?4.5:3,0,'rgba(0,0,0,.16)');
 if(SPR[o.t]){const w=(big?.62:.42)*TW;spr(o.t,c[0],c[1]+3,w)}else{if(big){g.save();g.translate(c[0],c[1]);g.scale(1.35,1.35);g.translate(-c[0],-c[1])}animal(b.an,c[0]-2,c[1],t,o.id||0,!o.pv);if(big)g.restore()}
 if(o.pv)g.restore();
 if(st===3&&!o.pv)bubbleS(c[0],c[1]-(big?40:28),b.fruit,big?.7:.55)}
function bubbleS(cx,cy,ic,k){g.save();g.translate(cx,cy);g.scale(k,k);g.translate(-cx,-cy);bubble(cx,cy,ic);g.restore()}
function bubble(cx,cy,ic){const t=T();const b=Math.sin(t/260)*3;cy+=b;circ(cx,cy,18,'#fff','#6e4122',2.5);poly([[cx-5,cy+15],[cx+5,cy+15],[cx,cy+23]],'#fff');g.drawImage(icons[ic],cx-15,cy-15,30,30)}
function pbar(cx,cy,u){rr(cx-24,cy-5,48,10,5,'#fff4da','#6e4122',2);rr(cx-22,cy-3,44*Math.min(1,u),6,3,'#3a9ae0')}
function busyJob(o){return o.jobs&&o.jobs.length&&o.jobs[0].st<=now()}

/* renkli saman balyası: rengi game_config > buildings > balya_* > col */
function tint(hex,k){const n=parseInt(hex.slice(1),16),f=v=>Math.round(k<0?v*(1+k):v+(255-v)*k);return`rgb(${f(n>>16)},${f(n>>8&255)},${f(n&255)})`}
function drawBale(x,y,c,k=1){const x0=x+.17*k,y0=y+.27*k,W_=.66*k,D_=.46*k,H=18*(k<1?.6:1);g.globalAlpha*=.25;poly(dia(x0+.04,y0+.06,W_,D_),'#000');g.globalAlpha/=.25;
 const r=box(x0,y0,W_,D_,H,tint(c,-.28),tint(c,-.12),tint(c,.12));const tw=tint(c,-.55);
 for(const u of[.3,.7]){const p=iso(x0+W_*u,y0),q=iso(x0+W_*u,y0+D_);ln(...up(p,H),...up(q,H),tw,1.6);ln(...up(q,H),...q,tw,1.6)}
 for(let k=0;k<7;k++){const u=.12+k*.12,v=.2+((k*37)%5)*.14,p=iso(x0+W_*u,y0+D_*v);ln(...up(p,H),p[0]+3,p[1]-H-1.2,tint(c,.35),1)}
 for(let k=0;k<5;k++){const u=.15+k*.17,p=iso(x0+W_*u,y0+D_);ln(p[0],p[1]-H*.2-(k%2)*5,p[0]+2,p[1]-H*.2-(k%2)*5-3,tint(c,-.4),1)}}
/* resimli nesne: yapı adı (tarza göre ad.koy / ad.modern önce), ağaçta ad_olgun, tarlada ekin_1/2/3 ve curuk */
function sprObj(o,t){const b=B[o.t];if(!Object.keys(SPR).length||b.mini)return false;const w=b.w,h=b.h,cx=iso(o.x+w/2,o.y+h/2)[0],by=iso(o.x+w,o.y+h)[1],fw=(w+h)*TW/2;
 if(o.t==='field'){const st=cropStage(o);if(st<0)return true;if(st===0){const p=dia(o.x+.06,o.y+.06,.88,.88);for(let k=1;k<4;k++){const a=lerp(p[0],p[3],k/4),b=lerp(p[1],p[2],k/4);for(let j=1;j<5;j++){const q=lerp(a,b,j/5);ell(q[0],q[1]-1,3.4,1.9,0,'#6b4224');ell(q[0],q[1]-1.8,1.5,1,0,'#ead9a6')}}return true}/* görünüm: tohumlu toprak (ilk üçte bir) → büyüyen (ekin_2) → olgun (ekin_3) */let k=st===4?'curuk':st===0?'tohum':o.crop+'_'+(st===3?3:2);if(!SPR[k])k=st===0||st===1?'filiz':k;if(!SPR[k])return false;spr(k,cx,by-4,fw*.9);
  if(st===3){const c=iso(o.x+.5,o.y+.5),s=(t/400+o.x*1.3+o.y)%6;if(s<1){const a=s*Math.PI;circ(c[0]+10,c[1]-18-s*4,2.2*Math.sin(a)+.1,'#fff')}}return true}
 if(b.fruit){const st=o.pv?3:treeStage(o),k=st===3&&SPR[o.t+'_olgun']?o.t+'_olgun':o.t;if(!spr(k,cx,by,fw))return false;if(b.bees)bees(cx,by-(b.H||34)*.75,t,o.id);if(b.pet){if(st===3&&!o.pv){const c=iso(o.x+.5,o.y+.5);bubble(c[0],c[1]-58,b.fruit)}return true}
  if(st===3&&!o.pv){const c=iso(o.x+.5,o.y+.5),s=(t/400+o.x*1.3+o.y)%6;if(s<1){const a=s*Math.PI;circ(c[0]+12,c[1]-56-s*4,2.2*Math.sin(a)+.1,'#fff')}}return true}
 if(o.t==='isci'&&blkMod()&&WQ.length&&WQ[0].blk&&!o.pv){const c=iso(o.x+OW(o)/2,o.y+OH(o)/2);ell(c[0],c[1],18,6,0,'rgba(60,40,20,.18)');return true}
 const st=STY(),k=st&&SPR[o.t+'.'+st]?o.t+'.'+st:SPR[o.t]?o.t:SPR[o.t+'.koy']?o.t+'.koy':o.t;if(!SPR[k])return false;if(!b.pen&&!o.pv)poly(dia(o.x+.08,o.y+.12,w,h),'rgba(0,0,0,.13)');spr(k,cx,by,fw);
 if(b.pen){const busy=busyJob(o);for(let i=0;i<3;i++){const sp=busy?1:.35;const fx=o.x+1.9+Math.sin(t*.0004*sp*(i+1)+i*2.1)*.6,fy=o.y+1.7+i*.35+Math.cos(t*.0003*sp*(i+1.3)+i)*.35,q=iso(fx,fy);animal(b.pen,q[0],q[1],t,i,busy)}}
 if(b.house)drawHouse(o,t);
 if(b.R_){const ctr=iso(o.x+w/2,o.y+h/2),top=ctr[1]-(b.H||30)-(b.R||0)-26;if(o.done&&o.done.length)bubble(ctr[0],top,o.done[0].i);else if(o.jobs&&o.jobs.length){const j=o.jobs[0];if(j.st<=now())pbar(ctr[0],top+10,(now()-j.st)/(j.end-j.st))}}
 if(o.t==='pano'){const r=S.orders.filter(canDeliver).length;if(r){const q=up(iso(o.x+1,o.y+.5),58);circ(q[0],q[1]+Math.sin(t/260)*2,10,'#d9443b','#fff',2);g.fillStyle='#fff';g.font='800 13px "Baloo 2",sans-serif';g.textAlign='center';ftxt(r,q[0],q[1]+5+Math.sin(t/260)*2)}}
 return true}
/* Kümes/ahır: içindeki hayvanlar avluda rastgele dolaşır (dokunma algılamaz). Üstte durum: aç → yem balonu, yiyor → çubuk, hazır → ürün balonu. */
function drawHouse(o,t){const b=B[o.t],an=b.house,a=B[an]||{},L=S.objs.filter(q=>q.in===o.id),n0=now(),big=an==='inek';
 L.forEach((q,i)=>{const id=(q.id||i)+i*7,sp=.00022+(id%5)*.00005,ph=id*1.7,u=(Math.sin(t*sp+ph)+1)/2,v=(Math.cos(t*sp*1.37+ph*.6)+1)/2,
  p=iso(o.x+.75+u*(b.w-1.35),o.y+1.05+v*(b.h-1.5)),dir=Math.cos(t*sp+ph)>=0,busy=!!(q.fe&&q.fe>n0);
  ell(p[0],p[1]+1,big?11:6,big?4.5:2.5,0,'rgba(0,0,0,.16)');g.save();if(!dir){g.translate(p[0],0);g.scale(-1,1);g.translate(-p[0],0)}
  if(SPR[an])spr(an,p[0],p[1]+3,(big?.6:.4)*TW);else animal(an,p[0],p[1],t,id,busy);g.restore()});
 const ctr=iso(o.x+b.w/2,o.y+b.h/2),top=ctr[1]-(b.H||30)-(b.R||0)-26,rd=L.filter(q=>q.fe&&q.fe<=n0).length;
 if(rd)bubble(ctr[0],top,a.fruit);else if(o.done&&o.done.length)bubble(ctr[0],top,o.done[0].i);
 else if(o.jobs&&o.jobs.length&&o.jobs[0].st<=n0){const j=o.jobs[0];pbar(ctr[0],top+10,(n0-j.st)/(j.end-j.st))}
 else if(!visit&&L.some(q=>!q.fe))bubbleS(ctr[0],top+8,b.yem,.7)}
function houseTap(o){return openHouse(o)}
function openHouse(o){tickJobs();if(o.done&&o.done.length)collect(o);curB=o;openSheet('house',B[o.t].n);renderQueue()}
function chooseHouse(t){const hm=B[t].home,H=houses(hm);if(B[t].lv>S.lv)return toast('Seviye '+B[t].lv+' gerekli');
 if(!H.length)return toast('Önce bir '+B[hm].n+' kur — Market › Binalar');if(H.length===1)return openHouse(H[0]);curB=null;hsecT=t;hsecBox=false;openSheet('hsec',B[t].n+' hangi '+B[hm].n.toLocaleLowerCase('tr')+'e?')}
let hsecT=null,hsecBox=false;
/* Çarktan/hediyeden kutuya gelen tavuk ve inek haritaya konmaz: boş yeri olan kümese/ahıra girer. */
function boxHome(t){const hm=B[t].home,H=houses(hm).filter(o=>inHouse(o).length<B[hm].cap);if(!((S.box||{})[t]>0))return;
 if(!houses(hm).length)return toast('Önce bir '+B[hm].n+' kur — Market › Binalar');if(!H.length)return toast('Bütün '+B[hm].n.toLocaleLowerCase('tr')+'ler dolu');
 if(H.length===1)return boxIn(t,H[0]);curB=null;hsecT=t;hsecBox=true;openSheet('hsec',B[t].n+' hangi '+B[hm].n.toLocaleLowerCase('tr')+'e?')}
function boxIn(t,o){if(!((S.box||{})[t]>0))return;if(inHouse(o).length>=B[o.t].cap)return toast(B[o.t].n+' dolu');
 srv({op:'boxput',t,in:o.id});S.objs.push({id:S.nid++,t,in:o.id});S.box[t]--;if(S.box[t]<=0)delete S.box[t];hsecBox=false;save();hud();toast(B[t].n+' '+B[o.t].n.toLocaleLowerCase('tr')+'e eklendi');openHouse(o)}
const bimg=t=>{if(!prev[t])try{makePrev(t)}catch(e){}return prev[t]?`<img class="ic" src="${prev[t]}" alt="">`:''};
function hsecHTML(){const t=hsecT,hm=B[t].home,cap=B[hm].cap;return`<p class="sub">${B[t].n} hangi ${B[hm].n.toLocaleLowerCase('tr')}e eklensin? Her birine en fazla ${cap} sığar.</p>`+houses(hm).map((o,i)=>{const n=inHouse(o).length;return`<div class="row">${bimg(t)}<div class="nm">${B[hm].n} ${i+1}<small>${n}/${cap} ${n>=cap?'· dolu':''}</small></div><button class="btn" data-a="hsel" data-k="${o.id}">Seç</button></div>`}).join('')}
/* Kümes/ahır ekranı: yem kutusu (her hayvana bir göz, yem tek tek konur), toplama kutusu (her hayvana bir göz, ürün tek tek alınır), yem üretimi (fırın gibi 3 sıra). */
const hSig=o=>JSON.stringify([inHouse(o).map(q=>q.fe?(q.fe<=now()?2:1):0),have(B[o.t].yem),have('bugday'),S.coins>=B[B[o.t].house].c,(o.jobs||[]).length,(o.done||[]).length]);let hSigV='';
function houseHTML(){const o=curB,b=B[o.t],t=b.house,a=B[t],L=inHouse(o),n=L.length,cap=b.cap,yem=b.yem,hv=have(yem),n0=now(),
  full=n>=cap,tot=count(t)>=a.max,lock=a.lv>S.lv,nm=a.n.toLocaleLowerCase('tr'),fr=ITEMS[a.fruit].n.toLocaleLowerCase('tr'),yn=ITEMS[yem].n.toLocaleLowerCase('tr');hSigV=hSig(o);
 let h=`<p class="sub">${b.d}.</p>`;
 h+=`<div class="row">${bimg(t)}<div class="nm">${a.n}: ${n}/${cap}<small>${lock?'Seviye '+a.lv:full?'Dolu':tot?'Toplam en fazla '+a.max+' '+nm:a.c+' altın · +'+(a.xp||0)+' XP'}</small></div>${n?`<button class="btn r" data-a="hsell">Sat</button>`:''}<button class="btn" data-a="hbuy" ${full||tot||lock||S.coins<a.c?'disabled':''}>${a.n} al</button></div>`;
 if(!n)h+=`<p class="leg">Henüz ${nm} yok. ${a.n} alınca yem ve toplama kutusunda ona bir göz açılır.</p>`;
 else{
  h+=`<h4 class="kh">Yem kutusu <span class="req ${hv?'':'no'}" title="${ITEMS[yem].n}">${img(yem)}${hv}</span></h4><p class="leg">Boş göze dokun, ${yn} koy. Her ${nm} 1 yem yer, ${fmt(a.ft)} sonra 1 ${fr} verir.</p><div class="slots">`+
   L.map(q=>!q.fe?`<button class="slot e" data-a="afeed" data-k="${q.id}" ${hv?'':'disabled'} title="Yem koy">${img(yem)}<small>${hv?'yem koy':'yem yok'}</small></button>`:q.fe>n0?`<div class="slot f">${img(yem)}<small data-fe="${q.fe}">${fmt((q.fe-n0)/1000)}</small></div>`:`<div class="slot d">✓<small>ürün kutuda</small></div>`).join('')+`</div>`;
  h+=`<h4 class="kh">Toplama kutusu</h4><p class="leg">Dolu göze dokun, ihtiyacın kadar al. Alınan gözün hayvanı yeniden yem yiyebilir.</p><div class="slots">`+
   L.map(q=>q.fe&&q.fe<=n0?`<button class="slot r" data-a="apick" data-k="${q.id}" title="Al">${img(a.fruit)}<small>al</small></button>`:`<div class="slot e">${img(a.fruit)}<small>${q.fe?'bekle':'aç'}</small></div>`).join('')+`</div>`}
 h+=`<h4 class="kh">Yem üretimi</h4><p class="leg">En fazla 3 iş sıraya alınır.</p><div class="q" id="qq"></div>`;
 h+=b.R_.map((r,i)=>{const lk=r.lv>S.lv,ok=!lk&&Object.keys(r.i).every(k=>have(k)>=r.i[k]);return`<div class="row" style="${lk?'opacity:.55':''}">${img(r.o,'ic')}<div class="nm">${ITEMS[r.o].n}${r.q>1?' ×'+r.q:''}<small>${lk?'Seviye '+r.lv:fmt(r.t)+' · +'+r.xp+' XP'}</small></div><div>${Object.keys(r.i).map(k=>`<span class="req ${have(k)<r.i[k]?'no':''}" title="${ITEMS[k].n}">${img(k)}${have(k)}/${r.i[k]}</span>`).join('')}</div><button class="btn" data-a="make" data-k="${i}" ${ok?'':'disabled'}>Üret</button></div>`}).join('');
 h+=`<p class="leg">Yem yemeyen hayvan ürün vermez. Çürümüş ekinler de yeme dönüşür: çürük tarlaya dokun › Yeme çevir.</p>`;return h}
function houseTick(){const o=curB;if(!o||!S.objs.includes(o)){closeSheet(true);return}if(hSig(o)!==hSigV){const el=$('#shB'),st=el.scrollTop;renderSheet();el.scrollTop=st;return}const n0=now();for(const e of document.querySelectorAll('#shB [data-fe]'))e.textContent=fmt((+e.dataset.fe-n0)/1000)}
function animalFeed(id){const q=S.objs.find(x=>x.id===id);if(!q||q.fe)return;const h=S.objs.find(x=>x.id===q.in),hb=h&&B[h.t];if(!hb)return;if(have(hb.yem)<1)return toast(ITEMS[hb.yem].n+' yok — üret ya da çürük ekinden yap');
 give(hb.yem,-1);q.fe=now()+B[q.t].ft*1000;srv({op:'afeed',id});save();hud();renderSheet()}
function animalPick(id){const q=S.objs.find(x=>x.id===id);if(!q||!q.fe||q.fe>now())return;const a=B[q.t],h=S.objs.find(x=>x.id===q.in),Y=a.fq||1;if(invTotal()+Y>S.cap)return toast('Ambar dolu! Pazarda sat ya da genişlet');
 const c=h?iso(h.x+OW(h)/2,h.y+OH(h)/2):[0,0];act(()=>{give(a.fruit,Y);stat('p_'+a.fruit,Y);addXP(a.fxp||0)});blHarv(a.fruit,Y,c);floatTxt(c[0],c[1]-60,'+'+Y+' '+ITEMS[a.fruit].n,'#fff');
 delete q.fe;srv({op:'apick',id});noteProd(Y,true);save();hud();renderSheet()}
function houseBuy(o){const t=B[o.t].house,a=B[t];if(a.lv>S.lv)return toast('Seviye '+a.lv+' gerekli');if(inHouse(o).length>=B[o.t].cap)return toast(B[o.t].n+' dolu');if(count(t)>=a.max)return toast('En fazla '+a.max+' '+a.n.toLocaleLowerCase('tr'));if(S.coins<a.c)return toast('Yeterli altın yok');
 act(()=>{money(-a.c,a.n+' satın alındı','box');if(a.xp)addXP(a.xp)});srv({op:'buy',t,in:o.id});S.objs.push({id:S.nid++,t,in:o.id});const c=iso(o.x+OW(o)/2,o.y+OH(o));floatTxt(c[0],c[1]-10,'-'+a.c,'#ffc93c');save();hud();renderSheet()}
function houseSell(o){const t=B[o.t].house,a=B[t],L=inHouse(o);if(!L.length)return;const r=Math.floor(a.c/2);
 ask('1 '+a.n.toLocaleLowerCase('tr')+' satılsın mı?','Geri ödeme: '+r+' altın',()=>{const q=L[L.length-1];srv({op:'del',id:q.id});S.objs=S.objs.filter(x=>x!==q);act(()=>money(r,a.n+' satıldı','box'));save();hud();if(sheet!=='house')openHouse(o);else renderSheet()},'Sat')}
function rotFeedAsk(o){setTimeout(()=>ask(ITEMS[o.crop].n+' yeme çevrilsin mi?','Çürük ekin toplanır ve 1 yem olur, tarla boşalır. Hangi yem?',()=>rotFeed(o,'tavukyemi'),'Tavuk yemi',[{ok:'İnek yemi',cb:()=>rotFeed(o,'inekyemi')}]),0)}
function rotFeed(o,to){if(!o.crop||cropStage(o)!==4)return;const n=E.feedRot||1;if(invTotal()+n>S.cap)return toast('Ambar dolu!');const c=iso(o.x+.5,o.y+.5);
 o.crop=null;delete o.pt;delete o.b;delete o.rv;give(to,n);srv({op:'rotyem',id:o.id,to});floatTxt(c[0],c[1]-30,'+'+n+' '+ITEMS[to].n,'#fff');save();hud()}
/* Arı kovanı: kovanın çevresinde dönen, kanat çırpan arılar (game_config > buildings.X.bees = arı sayısı) */
function bees(x,y,t,id){const n=3;for(let i=0;i<n;i++){const a=t/(700+i*170)+i*2.1+id,bx=x+Math.sin(a)*(20+i*4)+Math.sin(a*2.3)*4,byy=y+Math.cos(a*1.3)*9-Math.sin(a*.7)*6-i*4,dir=Math.cos(a)>=0?1:-1,fl=Math.abs(Math.sin(t/38+i))*3+1;
 g.save();g.translate(bx,byy);g.scale(dir,1);g.globalAlpha=.85;g.fillStyle='#fff';g.beginPath();g.ellipse(-1,-3,2.2,fl,-.4,0,7);g.ellipse(1.5,-3,2,fl*.9,.4,0,7);g.fill();g.globalAlpha=1;
 g.fillStyle='#f5c518';g.strokeStyle='#3a2a10';g.lineWidth=1;g.beginPath();g.ellipse(0,0,4,3,0,0,7);g.fill();g.stroke();g.fillStyle='#3a2a10';g.fillRect(-1.6,-2.6,1.2,5.2);g.fillRect(1,-2.4,1,4.8);g.beginPath();g.arc(3.6,-.4,1,0,7);g.fill();g.restore()}}
/* bereket (komşu yardımı): tarlada altın parıltı ve yükselen yıldızcıklar */
function glowUnder(o,t){g.save();g.globalAlpha=.35+.15*Math.sin(t/320+o.id);poly(dia(o.x-.02,o.y-.02,1.04,1.04),'#ffe27a');g.restore()}
function sparkle(x,y,r,a){if(a<=0)return;g.save();g.globalAlpha=a;g.shadowColor='#ffd23a';g.shadowBlur=8;g.fillStyle='#fffbe6';g.beginPath();g.moveTo(x,y-r);g.quadraticCurveTo(x,y,x+r*.8,y);g.quadraticCurveTo(x,y,x,y+r);g.quadraticCurveTo(x,y,x-r*.8,y);g.quadraticCurveTo(x,y,x,y-r);g.fill();g.restore()}
function glowOver(o,t){const c=iso(o.x+.5,o.y+.5),k=.5+.5*Math.sin(t/320+o.id);g.save();g.globalCompositeOperation='lighter';g.globalAlpha=.16+.12*k;poly(dia(o.x+.04,o.y+.04,.92,.92),'#ffc93c');g.restore();
 for(let i=0;i<6;i++){const ph=(t/1300+i/6+o.id*.137)%1,a=Math.sin(ph*Math.PI);sparkle(c[0]+Math.sin(i*2.4+o.id)*22,c[1]+6-ph*40,3+5*a,a)}}
function drawObj(o,t){
 if(o.r&&!o._m){g.save();g.scale(-1,1);MIR=1;try{drawObj(Object.assign({},o,{x:o.y,y:o.x,_m:1}),t)}finally{MIR=0;g.restore()}return}
 const b=B[o.t],x=o.x,y=o.y,w=b.w,h=b.h,ctr=iso(x+w/2,y+h/2);
 if(b.col){if(SPR[o.t]){const mn=b.mini&&!o.pv,k=mn?.5:1,[dx,dy]=mn?SUB(o):[0,0],c=iso(x+dx+.5*k,y+dy+.5*k);ell(c[0],c[1]+3*k,20*k,8*k,0,'rgba(0,0,0,.2)');spr(o.t,c[0],c[1]+9*k,TW*.78*k);return}if(!b.mini||o.pv)return drawBale(x,y,b.col);const[dx,dy]=SUB(o);return drawBale(x+dx,y+dy,b.col,.5)}
 if(b.an&&b.mini)return drawMiniAnimal(o,t);
 if(sprObj(o,t))return;
 if(b.pet)return drawPet(o,t);
 if(b.fruit)return drawTree(o,t);
 switch(o.t){
 case'heykel':{const q=iso(x+.5,y+.5);ell(q[0],q[1],16,6,0,'rgba(0,0,0,.18)');rr(q[0]-14,q[1]-16,28,16,3,'#d8d0c0','#8a7a6a',1.5);cow(q[0]-3,q[1]-14,'#f2c230','#c9961a',0);circ(q[0]+8,q[1]-44,1.6+Math.abs(Math.sin(t/400)),'#fff');return}
 case'cik_selale':{const q=iso(x+1,y+1);ell(q[0],q[1]-4,34,15,0,'#6b3d1e','#3e220f',2);rr(q[0]-4,q[1]-52,8,48,3,'#c9a46a','#7a5a32',1.5);ell(q[0],q[1]-26,20,8,0,'#8a5230','#3e220f',1.5);ell(q[0],q[1]-46,12,5,0,'#9c6236','#3e220f',1.5);for(let i=-1;i<=1;i+=2){g.globalAlpha=.85;rr(q[0]+i*17-2,q[1]-26,4,20+Math.sin(t/300+i)*2,2,'#7a4422');g.globalAlpha=1}return}
 case'field':{const st=cropStage(o);if(st<0)return;const ps=[[0,-7],[-13,0],[13,0],[0,7]];for(const[a,c]of ps)plant(o.crop,ctr[0]+a,ctr[1]+c+2,st);
  if(st===3){const s=(t/400+o.x*1.3+o.y)%6;if(s<1){const a=s*Math.PI;circ(ctr[0]+10,ctr[1]-18-s*4,2.2*Math.sin(a)+.1,'#fff')}}return}
 case'ev':{const st=STY(),M=st==='modern',K=st==='koy',wc=M?['#f4f6f8','#d9dfe6']:K?['#efe0c4','#d9c4a0']:['#f2e2c0','#dcc59a'];
  const p=box(x,y,w,h,b.H,...wc);wallFx(p,b.H,st);door([p.d,p.c],.42,.58,26,M?'#3a4450':'#8a5a32');
  if(M){winM([p.d,p.c],.1,.34,12,36);winM([p.d,p.c],.66,.9,12,36);winM([p.c,p.b],.2,.8,12,36);solar(x,y,w,h,flatRoof(x,y,w,h,b.H,'#5d6670'));break}
  win([p.d,p.c],.14,.3,16,30);win([p.d,p.c],.7,.86,16,30);win([p.c,p.b],.3,.7,16,30);if(K){fbox([p.d,p.c],.14,.3,16);fbox([p.d,p.c],.7,.86,16);fbox([p.c,p.b],.3,.7,16)}
  roof(x,y,w,h,b.H,b.R,...(K?['#9c4526','#c0603a',wc[0]]:['#a8352b','#c8463a','#f2e2c0']));const ch=up(iso(x+.7,y+1.2),b.H+b.R*.9);rr(ch[0]-5,ch[1]-14,10,18,1,K?'#8f897c':'#8a4a3a');circ(...lerp(ch,ch,0,22+Math.sin(t/500)*2),5,'rgba(255,255,255,.55)');break}
 case'ambar':{const st=STY(),M=st==='modern',K=st==='koy',wc=M?['#c7ccd2','#aab1b9']:K?['#a0623a','#8a5230']:['#c9473b','#ad3a30'];
  const p=box(x,y,w,h,b.H,...wc);const[d,c]=[p.d,p.c];
  if(M){ribs(p,b.H);poly([lerp(d,c,.22),lerp(d,c,.78),lerp(d,c,.78,30),lerp(d,c,.22,30)],'#7d8691','#5d6670',1.5);for(let r=4;r<30;r+=4)ln(...lerp(d,c,.22,r),...lerp(d,c,.78,r),'rgba(0,0,0,.18)',1);
   roof(x,y,w,h,b.H,b.R*.45,'#3d4a57','#4d5b69',wc[0])}
  else{if(K){planks(p,b.H);stone(p,6)}const tc=K?'#e8d8b0':'#fff';door([d,c],.25,.75,30,K?'#6b4426':'#8f2f27');ln(...lerp(d,c,.25),...lerp(d,c,.75,30),tc,2.5);ln(...lerp(d,c,.75),...lerp(d,c,.25,30),tc,2.5);poly([lerp(d,c,.25),lerp(d,c,.75),lerp(d,c,.75,30),lerp(d,c,.25,30)],null,tc,2.5);
   roof(x,y,w,h,b.H,b.R,...(K?['#b8913f','#d4ab55',wc[0]]:['#4a3e38','#6a5a52','#c9473b']))}
  const q=lerp(p.c,p.b,.5,b.H+(M?4:10));g.drawImage(icons.bugday,q[0]-10,q[1]-10,20,20);break}
 case'pano':{const a=iso(x+.2,y+.5),c=iso(x+1.8,y+.5);ln(...a,...up(a,40),'#6e4122',4);ln(...c,...up(c,40),'#6e4122',4);poly([up(a,44),up(c,44),up(c,18),up(a,18)],'#b07a46','#6e4122',2.5);
  for(let k=0;k<3;k++){const q=lerp(a,c,.2+k*.3,36-(k%2)*4);poly([[q[0]-7,q[1]],[q[0]+7,q[1]],[q[0]+7,q[1]+13],[q[0]-7,q[1]+13]],'#fffaf0','#c9a678',1)}
  const r=S.orders.filter(canDeliver).length;if(r){const q=up(iso(x+1,y+.5),58);circ(q[0],q[1]+Math.sin(t/260)*2,10,'#d9443b','#fff',2);g.fillStyle='#fff';g.font='800 13px "Baloo 2",sans-serif';g.textAlign='center';ftxt(r,q[0],q[1]+5+Math.sin(t/260)*2)}break}
 case'yem':{const st=STY(),M=st==='modern',K=st==='koy',wc=M?['#d5d9de','#b9bfc6']:K?['#b9b09c','#a29884']:['#c08a4e','#a7733f'],busy=busyJob(o);
  const p=box(x,y,w,h,b.H,...wc);wallFx(p,b.H,st);door([p.d,p.c],.35,.65,24,M?'#3a4450':'#7a4a26');
  if(M){const base=up(iso(x+w*.5,y+h*.5),flatRoof(x,y,w,h,b.H,'#4d5b69')),hb=[base[0],base[1]-44],sp=busy?t/200:t/1400;ln(...base,...hb,'#e8ecef',3);
   for(let k=0;k<3;k++){g.save();g.translate(hb[0],hb[1]);g.rotate(sp+k*2.094);rr(-1.5,-26,3,24,1.5,'#fff','#8a939c',1);g.restore()}circ(hb[0],hb[1],3.5,'#8a939c');break}
  roof(x,y,w,h,b.H,b.R,...(K?['#b8913f','#d4ab55',wc[0]]:['#4a7a2e','#5c8a3a','#c08a4e']));
  const hb=up(iso(x+w+.05,y+h/2),b.H+b.R*.55),sp=busy?t/250:t/1600;for(let k=0;k<4;k++){const a=sp+k*Math.PI/2;g.save();g.translate(hb[0],hb[1]);g.rotate(a);rr(-3,-34,6,30,2,K?'#e8d8b0':'#fff4da','#8a5a32',1.5);g.restore()}circ(hb[0],hb[1],4,'#6e4122');break}
 case'firin':{const st=STY(),M=st==='modern',K=st==='koy',wc=M?['#dfe3e8','#c3c9d0']:K?['#b8643f','#9f5233']:['#c96f4a','#b05c3b'];
  const p=box(x,y,w,h,b.H,...wc);if(M)seams(p,b.H);else for(let r=6;r<b.H;r+=8)ln(...lerp(p.d,p.c,0,r),...lerp(p.d,p.c,1,r),'rgba(0,0,0,.12)',1);if(K)stone(p,7);
  door([p.d,p.c],.3,.7,20,M?'#2b3138':'#2b1a10');let ch;
  if(M){winM([p.c,p.b],.25,.75,12,26);ch=up(iso(x+1.3,y+.5),flatRoof(x,y,w,h,b.H,'#5d6670'));rr(ch[0]-4,ch[1]-26,8,30,2,'#9aa3ad','#5d6670',1.5);rr(ch[0]-5,ch[1]-28,10,4,1,'#5d6670')}
  else{roof(x,y,w,h,b.H,b.R,...(K?['#7a3a22','#9c4a2c',wc[0]]:['#5a3020','#6b3e26','#c96f4a']));ch=up(iso(x+1.3,y+.5),b.H+b.R*.6);rr(ch[0]-6,ch[1]-22,12,26,1,K?'#8f897c':'#8f4a32',K?'#5f5a50':'#5a2a18',1.5)}
  if(busyJob(o))for(let k=0;k<3;k++){const u=((t/1400)+k/3)%1;circ(ch[0]+Math.sin(u*6+k)*4,ch[1]-26-u*30,4+u*6,`rgba(240,240,240,${.7*(1-u)})`)}break}
 case'mandira':case'dokuma':{const st=STY(),M=st==='modern',K=st==='koy',md=o.t==='mandira';
  const wc=M?(md?['#eef4f9','#d2dee8']:['#f0ecf5','#d8d0e4']):K?(md?['#f3ede0','#ddd3bf']:['#eadcc8','#d4c2aa']):(md?['#eef2f7','#d3dde8']:['#ddcdea','#c4b0d8']),ac=md?['#2f5a94','#3a6fb0']:['#563a72','#6b4a8a'];
  const p=box(x,y,w,h,b.H,...wc);wallFx(p,b.H,st);door([p.d,p.c],.38,.62,24,ac[1]);
  if(M){winM([p.c,p.b],.15,.85,10,28);const top=flatRoof(x,y,w,h,b.H,ac[0]);if(md)solar(x,y,w,h,top);break}
  win([p.c,p.b],.25,.75,14,26);if(K)fbox([p.c,p.b],.25,.75,14);roof(x,y,w,h,b.H,b.R,...(K?(md?['#9c4526','#c0603a',wc[0]]:['#5e4a63','#735a78',wc[0]]):[ac[0],ac[1],wc[0]]));break}
 case'kumes':case'ahir':case'agil':{const st=STY(),M=st==='modern',K=st==='koy';
  const [A,Bp,C,D]=dia(x+.1,y+.1,w-.2,h-.2);poly([A,Bp,C,D],o.t==='kumes'?'#c9a66b':'#9cc96a');
  fenceSeg(A,Bp,M);fenceSeg(D,A,M);
  const hc=(M?{kumes:['#d5d9de','#b9bfc6','#3d4a57','#4d5b69'],ahir:['#c7ccd2','#aab1b9','#8f2f27','#a8352b'],agil:['#e0e3e6','#c6cbd0','#3d4a57','#4d5b69']}
   :K?{kumes:['#b07a46','#94643a','#b8913f','#d4ab55'],ahir:['#a0623a','#8a5230','#9c4526','#c0603a'],agil:['#c2ad88','#a8946f','#b8913f','#d4ab55']}
   :{kumes:['#e0b060','#c99a4a','#a8352b','#c8463a'],ahir:['#c9473b','#ad3a30','#4a3e38','#6a5a52'],agil:['#d9c8a8','#c2ad88','#5a4636','#6e5a48']})[o.t];
  const p=box(x+.25,y+.25,1.2,1.2,b.H,hc[0],hc[1]);if(M)ribs(p,b.H);else if(K){planks(p,b.H);stone(p,5)}
  door([p.d,p.c],.3,.7,14,M?'#5d6670':'#3b2412');roof(x+.25,y+.25,1.2,1.2,b.H,M?b.R*.5:b.R,hc[2],hc[3],hc[0]);
  const busy=busyJob(o);for(let i=0;i<3;i++){const sp=busy?1:.35;const fx=x+1.9+Math.sin(t*.0004*sp*(i+1)+i*2.1)*.6,fy=y+1.7+i*.35+Math.cos(t*.0003*sp*(i+1.3)+i)*.35;const q=iso(fx,fy);animal(b.pen,q[0],q[1],t,i,busy)}
  if(o.t==='kumes'&&busy){const q=iso(x+2.2,y+2.4);ell(q[0],q[1],6,2.5,0,'#f0c24b')}
  fenceSeg(Bp,C,M);fenceSeg(C,D,M);break}
 case'cit':{const a=iso(x,y+.5),c=iso(x+1,y+.5);fenceSeg(a,c);break}
 case'cicek':{poly(dia(x+.12,y+.12,.76,.76),'#7a4a26');const cs=['#ff6fa0','#ffd23c','#ffffff','#b37cff','#ff8f3c'];for(let k=0;k<9;k++){const q=iso(x+.25+(k%3)*.25,y+.25+(k/3|0)*.25);ln(q[0],q[1],q[0],q[1]-6,'#4f9a3a',1.5);circ(q[0],q[1]-7,2.6,cs[(k+o.x+o.y)%5])}break}
 case'agac':{const q=iso(x+.5,y+.5);ell(q[0],q[1],16,7,0,'rgba(0,0,0,.18)');rr(q[0]-3,q[1]-24,6,24,2,'#7a4a26');circ(q[0],q[1]-34,17,'#4f9a3a');circ(q[0]-9,q[1]-30,11,'#5fae46');circ(q[0]+8,q[1]-40,10,'#6fbe4e');for(const[a,c]of[[-8,-36],[6,-30],[2,-44],[-2,-26],[10,-40]]){circ(q[0]+a,q[1]+c,2.6,'#f7c6d9');circ(q[0]+a,q[1]+c,1,'#f2a33a')}break}
 case'korkuluk':{const q=iso(x+.5,y+.5);ln(q[0],q[1],q[0],q[1]-42,'#7a4a26',3);ln(q[0]-14,q[1]-30,q[0]+14,q[1]-30,'#7a4a26',3);poly([[q[0]-9,q[1]-34],[q[0]+9,q[1]-34],[q[0]+7,q[1]-14],[q[0]-7,q[1]-14]],'#3a6fb0');circ(q[0],q[1]-40,6,'#f2d27a');poly([[q[0]-11,q[1]-44],[q[0]+11,q[1]-44],[q[0]+4,q[1]-54],[q[0]-4,q[1]-54]],'#c08a4e');ln(q[0]-14,q[1]-44,q[0]+14,q[1]-44,'#a7733f',2.5);break}
 case'fener':{const q=iso(x+.5,y+.5);ell(q[0],q[1],9,4,0,'rgba(0,0,0,.2)');rr(q[0]-5,q[1]-4,10,5,2,'#3d4a52');ln(q[0],q[1]-3,q[0],q[1]-34,'#2e3a42',3.5);rr(q[0]-7,q[1]-46,14,13,3,'#ffe08a','#2e3a42',2);circ(q[0],q[1]-40,10+Math.sin(t/500)*1.5,'rgba(255,214,100,.28)');poly([[q[0]-9,q[1]-46],[q[0]+9,q[1]-46],[q[0],q[1]-53]],'#2e3a42');break}
 case'cesme':{const q=iso(x+.5,y+.5);ell(q[0],q[1]-2,22,10,0,'#c9c3b4','#8d877a',2);ell(q[0],q[1]-5,18,7.5,0,'#4aa8ec');rr(q[0]-3,q[1]-24,6,20,2,'#d8d2c4','#8d877a',1.5);ell(q[0],q[1]-24,11,4.5,0,'#d8d2c4','#8d877a',1.5);ell(q[0],q[1]-25,8,2.8,0,'#6cc0f4');const w=Math.sin(t/300)*1.5;for(const d of[-1,1]){g.beginPath();g.moveTo(q[0],q[1]-30);g.quadraticCurveTo(q[0]+d*(10+w),q[1]-36,q[0]+d*14,q[1]-8);g.strokeStyle='rgba(160,215,250,.9)';g.lineWidth=2;g.stroke()}circ(q[0],q[1]-31,3,'#bfe6ff');break}
 case'kuyu':{const q=iso(x+.5,y+.5);ell(q[0],q[1]-4,16,8,0,'#9a9a92','#6a6a62',2);ell(q[0],q[1]-8,16,8,0,'#b8b8ae','#6a6a62',2);ell(q[0],q[1]-8,11,5,0,'#2f5a94');ln(q[0]-13,q[1]-8,q[0]-13,q[1]-34,'#7a4a26',3);ln(q[0]+13,q[1]-8,q[0]+13,q[1]-34,'#7a4a26',3);poly([[q[0]-18,q[1]-32],[q[0]+18,q[1]-32],[q[0],q[1]-46]],'#c8463a','#a8352b',1.5);break}
 case'havuz':{const q=iso(x+1,y+1);ell(q[0],q[1],48,22,0,'#b8b8ae');ell(q[0],q[1],42,18,0,'#4aa8ec');ell(q[0]-10,q[1]-4,14,5,0,'rgba(255,255,255,.35)');ell(q[0]+16,q[1]+4,6,3,0,'#5fae46');circ(q[0]+18,q[1]+3,2,'#ff6fa0');
  const dx=Math.sin(t/2200)*16;ell(q[0]+dx,q[1]+2,6,4,0,'#fff');circ(q[0]+dx+5,q[1]-3,3,'#fff');poly([[q[0]+dx+7,q[1]-3],[q[0]+dx+11,q[1]-2],[q[0]+dx+7,q[1]-1]],'#f2a31c');break}
 case'wtree':{const q=iso(x+.5,y+.5);ell(q[0],q[1],14,6,0,'rgba(0,0,0,.2)');rr(q[0]-3,q[1]-14,6,14,1,'#5a3a22');poly([[q[0]-18,q[1]-12],[q[0]+18,q[1]-12],[q[0],q[1]-40]],'#2f6b2a');poly([[q[0]-15,q[1]-28],[q[0]+15,q[1]-28],[q[0],q[1]-54]],'#3a7d32');poly([[q[0]-11,q[1]-42],[q[0]+11,q[1]-42],[q[0],q[1]-64]],'#468c3a');break}
 case'kaya':{const q=iso(x+.5,y+.5);ell(q[0],q[1],16,6,0,'rgba(0,0,0,.2)');poly([[q[0]-16,q[1]],[q[0]-12,q[1]-14],[q[0]-2,q[1]-21],[q[0]+11,q[1]-16],[q[0]+16,q[1]-2],[q[0]+4,q[1]+4]],'#9a968c','#6a665c',2);poly([[q[0]-12,q[1]-14],[q[0]-2,q[1]-21],[q[0]+4,q[1]-8]],'#b8b4aa');break}
 case'cali':{const q=iso(x+.5,y+.5);circ(q[0]-7,q[1]-5,8,'#3f7d32');circ(q[0]+7,q[1]-5,8,'#3a7530');circ(q[0],q[1]-11,9,'#4a8c3a');circ(q[0]+3,q[1]-13,1.8,'#d9443b');break}
 }
 if(b.R_){const top=ctr[1]-b.H-b.R-26;
  if(o.done&&o.done.length)bubble(ctr[0],top,o.done[0].i);
  else if(o.jobs&&o.jobs.length){const j=o.jobs[0];if(j.st<=now())pbar(ctr[0],top+10,(now()-j.st)/(j.end-j.st))}}
}
function silhouette(o){const b={...B[o.t],w:OW(o),h:OH(o)},[a,bb,c,d]=dia(o.x,o.y,b.w,b.h),H=(b.H||8)+(b.R||0);if(o.t==='field')return null;
 if(b.mini){const[dx,dy]=SUB(o),q=iso(o.x+dx+.25,o.y+dy+.25);return[[q[0]-11,q[1]+5],[q[0]+11,q[1]+5],[q[0]+11,q[1]-13],[q[0]-11,q[1]-13]]}
 if(b.w===1&&b.h===1){const q=iso(o.x+.5,o.y+.5);return[[q[0]-20,q[1]+6],[q[0]+20,q[1]+6],[q[0]+20,q[1]-H],[q[0]-20,q[1]-H]]}
 return[d,c,bb,up(bb,b.H),up(iso(o.x+b.w,o.y+b.h/2),H),up(iso(o.x,o.y+b.h/2),H),up(d,b.H)]}
function inPoly(p,pts){let r=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const[xi,yi]=pts[i],[xj,yj]=pts[j];if(((yi>p[1])!==(yj>p[1]))&&p[0]<(xj-xi)*(p[1]-yi)/(yj-yi)+xi)r=!r}return r}

/* önizlemeler */
const prev={};
function makePrev(t){const b=B[t];const c=document.createElement('canvas');const ww=(b.w+b.h)*TW/2+20,hh=(b.w+b.h)*TH/2+(b.H||10)+(b.R||0)+30;const sc=Math.min(1.6,160/ww,140/hh);c.width=ww*sc|0;c.height=hh*sc|0;g=c.getContext('2d');g.scale(sc,sc);g.translate(b.h*TW/2+10,(b.H||10)+(b.R||0)+20);
 const o={t,x:0,y:0,pv:1,crop:t==='field'?'bugday':null,pt:-1e15};if(t==='field'||b.w>1){poly(dia(0,0,b.w,b.h),'#7cc35a')}if(t==='field')soil(0,0);drawObj(o,0);g=main;prev[t]=c.toDataURL()}

/* ---------- zemin ---------- */
function soil(x,y,dead){const p=dia(x+.06,y+.06,.88,.88);poly(p,dead?'#7a6650':'#8a5a32',dead?'#5a4a3a':'#6b4224',1.5);for(let k=1;k<4;k++){const u=k/4;ln(...lerp(p[0],p[3],u),...lerp(p[1],p[2],u),dead?'#66543f':'#74482a',2)}}
const hash=(x,y)=>((x*73856093)^(y*19349663))>>>0;

/* ---------- kamera ---------- */
let vw=0,vh=0,dpr=1,z=1,camX=0,camY=0;
function resize(){vw=innerWidth;vh=innerHeight;dpr=Math.min(devicePixelRatio||1,2);cv.width=vw*dpr;cv.height=vh*dpr;clampCam()}
function centerOn(tx,ty){const p=iso(tx,ty);camX=vw/2-p[0]*z;camY=vh/2-p[1]*z;clampCam()}
function clampCam(){let cx=(vw/2-camX)/z,cy=(vh/2-camY)/z;cx=Math.max(-W*TW/2,Math.min(W*TW/2,cx));cy=Math.max(0,Math.min(W*TH,cy));camX=vw/2-cx*z;camY=vh/2-cy*z}
function zoomAt(px,py,f){const nz=Math.max(.4,Math.min(2.4,z*f));const wx=(px-camX)/z,wy=(py-camY)/z;z=nz;camX=px-wx*z;camY=py-wy*z;clampCam()}
function toWorld(px,py){return[(px-camX)/z,(py-camY)/z]}
function tileAt(px,py){const[wx,wy]=toWorld(px,py);const a=wy/(TH/2),b=wx/(TW/2);return[Math.floor((a+b)/2),Math.floor((a-b)/2)]}

/* ---------- üretim ---------- */
function tickJobs(){const n=now();for(const o of S.objs){if(!o.jobs)continue;while(o.jobs.length&&o.jobs[0].end<=n){const j=o.jobs.shift();(o.done||(o.done=[])).push({i:j.o,q:j.q,xp:j.xp})}}}
function queueJob(o,ri){const b=B[o.t],r=b.R_[ri];if(r.lv>S.lv)return toast('Seviye '+r.lv+' gerekli');o.jobs=o.jobs||[];o.done=o.done||[];
 if(o.jobs.length+o.done.length>=3)return toast('Sıra dolu — önce ürünleri topla');
 for(const k in r.i)if(have(k)<r.i[k])return toast(ITEMS[k].n+' yetmiyor');
 act(()=>{for(const k in r.i)give(k,-r.i[k])});srv({op:'make',id:o.id,r:ri});const st=Math.max(now(),o.jobs.length?o.jobs[o.jobs.length-1].end:now());o.jobs.push({o:r.o,q:r.q,xp:r.xp,st,end:st+r.t*1000});save();hud();renderSheet()}
function collect(o){let got=0;inAct++;try{while(o.done&&o.done.length){const d=o.done[0];if(invTotal()+d.q>S.cap){toast('Ambar dolu! Marketten genişlet');break}give(d.i,d.q);stat('p_'+d.i,d.q);stat('mk_'+o.t,d.q);addXP(d.xp);const c=iso(o.x+OW(o)/2,o.y+OH(o)/2);floatTxt(c[0],c[1]-60-got*18,'+'+d.q+' '+ITEMS[d.i].n,'#fff');o.done.shift();got++}}finally{inAct--}if(got){srv({op:'collect',id:o.id});noteProd(got,true);save();hud()}return got}

/* ---------- eylemler ---------- */
function floatTxt(x,y,s,c){floats.push({x,y,s,c,t:T()})}
function addXP(n){if(!n)return;S.xp+=n;let lv=false;inAct++;try{while(S.xp>=need(S.lv)){S.xp-=need(S.lv);S.lv++;lv=true;money(lvRow(S.lv).coins,'Seviye '+S.lv+' ödülü','xp');S.bv=(S.bv||0)+bvLv(S.lv)}}finally{inAct--}if(lv){setTimeout(levelUp,350)}hud()}
/* Hediyeler: game_config > gifts. Günlük giriş hediyesi (act > daily, 7 günlük seri) ve arkadaşlara ücretsiz hediye
   (act > gsend / gopen, gifts tablosu). Ödülü sunucu belirler; act dönüşündeki gres kazanılanı söyler. */
const GF=()=>Object.assign({daily:[],sendMax:30,openMax:10,keepDays:7},DATA.gifts||{});
const trDay=(ms=now())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul'}).format(new Date(ms));
const dailyNext=()=>{const d=S.daily,td=trDay(),yd=trDay(now()-864e5);if(d&&d.d===td)return{got:true,n:d.n};return{got:false,n:d&&d.d===yd?(d.n%7)+1:1}};
const topCrop=()=>Object.keys(CROPS).filter(k=>CROPS[k].lv<=S.lv).sort((a,b)=>CROPS[b].lv-CROPS[a].lv||(a<b?-1:1))[0];
function giftParts(e){const p=[];const c=(e.c||0)+(e.cl||0)*S.lv;if(c)p.push(img('coin')+c);if(e.crop){const k=topCrop();if(k)p.push(img(k)+'×'+e.crop)}if(e.bv)p.push(img('bv')+e.bv);if(e.xp)p.push(img('xp')+e.xp);return p.join(' ')}
function gotTxt(g){const p=[];if(g.t&&B[g.t])p.push((B[g.t].pet?'✨ ':'')+B[g.t].n+(g.q>1?' ×'+g.q:'')+' (etkinlik kutuna eklendi)');if(g.c)p.push('+'+g.c+' altın');if(g.i&&ITEMS[g.i])p.push('+'+g.q+' '+ITEMS[g.i].n);if(g.bv)p.push('+'+g.bv+' BV');if(g.xp)p.push('+'+g.xp+' XP');return p.join(', ')}
let gRows=[],gPull=0,gAuto='',gSynced=false;
/* Çarktan gelen hediye paketi: göndereni de alıcısı da oyuncunun kendisi; günlük açma hakkından düşmez */
const gSelf=g=>g.from===g.to;
const gToday=()=>gRows.filter(g=>g.to===Social.me().uid&&!gSelf(g)&&g.opened&&trDay(g.t)===trDay()).length;
const gInbox=()=>{if(!Social.ready())return[];const me=Social.me().uid,lim=trDay(now()-GF().keepDays*864e5);return gRows.filter(g=>g.to===me&&!g.opened&&g.day>=lim)};
const giftCount=()=>(dailyNext().got?0:1)+gInbox().filter(gSelf).length+Math.min(gInbox().filter(g=>!gSelf(g)).length,Math.max(0,GF().openMax-gToday()))+Object.keys(S.box||{}).filter(k=>S.box[k]>0&&B[k]).length;
async function gLoad(){if(!RM0||!Social.ready()||!Social.gifts)return;gPull=Date.now();fMerge();try{gRows=await Social.gifts(trDay(now()-GF().keepDays*864e5))}catch(e){}
 const ids=[...new Set(gRows.map(g=>g.from).concat(S.friends||[]))].filter(id=>!fcache[id]);if(ids.length)try{const pr=await Social.profiles(ids);for(const id in pr)fcache[id]=Object.assign(fcache[id]||{},pr[id])}catch(e){}
 if(sheet==='gifts')renderSheet();if(tab==='kayitlar'&&ksub==='hed')renderPage()}
function giftTick(){if(visit)return;{const n=achReady(),d=$('#achdot');if(d){d.textContent=n;d.style.display=n?'grid':'none'}$('.tools').classList.toggle('alert',!!(n||giftCount()))}const n=giftCount(),d=$('#giftdot');if(d){d.textContent=n;d.style.display=n?'grid':'none'}
 if(RM0&&Date.now()-gPull>60000)gLoad();
 const td=trDay();if(gAuto!==td&&!dailyNext().got&&!sheet&&!place&&!needStyle()&&S.intro&&(!RM0||gSynced)){gAuto=td;openGifts()}}
function openGifts(){place=null;seed=null;mode='normal';updBanner();setBar();openSheet('gifts','Hediyeler');gLoad()}
async function gAct(ops){await srvWait();const t0=Date.now();const r=await Social.act(ops);srvSync(r,t0);const rj=(r&&r.rej||[])[0];if(rj)throw new Error(REJ[rj.why]||'İşlem yapılamadı');return r&&r.gres||[]}
async function claimDaily(){const dn=dailyNext();if(dn.got)return;let g;
 if(RM0){try{g=(await gAct([{op:'daily'}]))[0]}catch(e){return toast(e.message)}}
 else{const e=GF().daily[dn.n-1]||{};g={};act(()=>{const c=(e.c||0)+(e.cl||0)*S.lv;const k=e.crop&&topCrop();if(k&&invTotal()+e.crop<=S.cap){give(k,e.crop);g.i=k;g.q=e.crop}if(c){money(c,'Günlük hediye','box');g.c=c}if(e.bv){S.bv=(S.bv||0)+e.bv;g.bv=e.bv}if(e.xp){addXP(e.xp);g.xp=e.xp}});S.daily={d:trDay(),n:dn.n}}
 if(g)toast('Günlük hediye: '+gotTxt(g));save();hud();renderSheet()}
async function openGift(id){try{const g=(await gAct([{op:'gopen',id}]))[0];const x=gRows.find(q=>q.id===id);if(x){x.opened=true;x.t=now()}if(g){const who_=g.from===Social.me().uid?'Şans Çarkı':(fcache[g.from]&&fcache[g.from].name||'Arkadaşın');if(g.t&&B[g.t]&&B[g.t].pet)ask('🎉 Tebrikler!',who_+' sana hediye gönderdi ve kutudan çok nadir <b>'+esc(B[g.t].n)+'</b> çıktı! Etkinlik kutuna eklendi; Hediyeler › Etkinlik kutun bölümünden çiftliğine yerleştirebilirsin.'+(g.fid?'<br><br>Paylaşırsan arkadaşların Akışlar\'da seni tebrik eder ve küçük ödüller kazanır. Linki başka yerlerde de paylaşabilirsin.':''),()=>{if(g.fid)sharePost(g.fid,g.t)},g.fid?'Paylaş':'Harika!');else toast(g.from===Social.me().uid?'Çarkın hediye paketinden: '+gotTxt(g):who_+' sana hediye gönderdi: '+gotTxt(g))}}catch(e){toast(e.message)}hud();renderSheet()}
async function sendGift(to){const me=Social.me().uid,sent=new Set(gRows.filter(g=>g.from===me&&g.day===trDay()).map(g=>g.to)),list=(to?[to]:(S.friends||[])).filter(id=>!sent.has(id));
 if(!list.length)return toast('Bugün bütün arkadaşlarına hediye gönderdin');
 try{await gAct(list.map(id=>({op:'gsend',to:id})));toast(list.length>1?list.length+' arkadaşına hediye gönderildi':'Hediye gönderildi')}catch(e){toast(e.message)}await gLoad()}
/* Akışlar: nadir hayvan paylaşımları (feed tablosu). Kaydı sunucu açar; oyuncu paylaşır, arkadaşları ya da linkle gelenler tebrik eder (act > cheer, küçük ödül). */
let feedRows=[],feedMine=new Set(),feedLink=new Set(),feedPull=0;
const FD=()=>Object.assign({max:10,site:'https://zorkanstudio-glitch.github.io/bereket-vadisi/p.html'},DATA.feed||{});
async function feedLoad(){if(!RM0||!Social.ready()||!Social.feed)return;feedPull=Date.now();try{const r=await Social.feed();feedRows=r.rows;feedMine=r.mine}catch(e){}
 const ids=[...new Set(feedRows.map(x=>x.u))].filter(id=>!fcache[id]);if(ids.length)try{const pr=await Social.profiles(ids);for(const id in pr)fcache[id]=Object.assign(fcache[id]||{},pr[id])}catch(e){}
 if(tab==='kayitlar'&&ksub==='akis')renderPage()}
async function feedOpen(id){id=+id;if(!id)return;feedLink.add(id);ksub='akis';showTab('kayitlar');if(!RM0||!Social.ready())return;
 if(!feedRows.some(x=>x.id===id))try{const x=await Social.feedOne(id);if(x){feedRows.unshift(x);const pr=await Social.profiles([x.u]).catch(()=>({}));Object.assign(fcache,pr)}else toast('Paylaşım bulunamadı')}catch(e){}
 renderPage()}
function shareURL(id){return FD().site+'?id='+id}
async function shareLink(id,t){const url=shareURL(id),n=B[t]?B[t].n:'nadir bir hayvan',text='Bereket Vadisi\'nde hediye kutusundan '+n+' çıktı! 🎉 Tebrik et, sen de ödül kazan:';
 const SH=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.Share;
 try{if(SH){await SH.share({title:'Bereket Vadisi',text,url,dialogTitle:'Paylaş'});return}if(navigator.share){await navigator.share({title:'Bereket Vadisi',text,url});return}}catch(e){if(e&&/cancel|abort/i.test(e.message||e.name||''))return}
 try{await navigator.clipboard.writeText(text+' '+url);toast('Link kopyalandı, istediğin yere yapıştırabilirsin')}catch(e){ask('Paylaşım linki','Bu linki kopyalayıp paylaşabilirsin:<br><b>'+esc(url)+'</b>',()=>{},'Tamam')}}
async function sharePost(id,t){try{await gAct([{op:'share',id}]);const x=feedRows.find(q=>q.id===id);if(x)x.sh=true;feedLoad()}catch(e){return toast(e.message)}await shareLink(id,t)}
function feedHTML(){if(!RM0||!Social.ready())return'<p>Akışlar için çevrimiçi hesapla oynaman gerekiyor.</p>';if(Date.now()-feedPull>30000)feedLoad();
 const me=Social.me().uid,fr=new Set(S.friends||[]),today=trDay(),nm=id=>esc(fcache[id]&&fcache[id].name||'Bir çiftçi');
 let h=`<p class="sub">Arkadaşların kutudan nadir hayvan çıkarıp paylaşınca burada görünür. Tebrik edersen küçük bir ödül kazanırsın (günde en çok ${FD().max} tebrik).</p>`;
 const L=feedRows.filter(x=>(x.sh&&(fr.has(x.u)||feedLink.has(x.id)))||x.u===me);
 h+=L.length?L.map(x=>{const own=x.u===me,b=B[x.t]||{n:x.t};return`<div class="row frow"><img class="ic" src="${B[x.t]?pvURL(x.t):prev.field}" alt=""><div class="nm">${own?'Sen':nm(x.u)} kutudan <b>${esc(b.n)}</b> çıkardı! 🎉<small>${ago(x.at)} · ${x.n} tebrik</small></div>${own?(x.sh?`<button class="btn g" data-a="fshare" data-k="${x.id}">Linki paylaş</button>`:`<button class="btn y" data-a="fshare" data-k="${x.id}">Paylaş</button>`):feedMine.has(x.id)?'<b>Tebrik ettin ✓</b>':`<button class="btn y" data-a="cheer" data-k="${x.id}">Tebrik et</button>`}</div>`}).join(''):'<p class="note">Henüz paylaşım yok. Arkadaşlarına hediye gönder; etkinlik kutularından nadir hayvan çıkınca burada görürsün.</p>';
 h+=`<h2>Paylaşım kodu</h2><div class="row"><div class="nm">Linkle mi geldin?<small>Paylaşım sayfasındaki kodu gir, tebrik et ve ödülünü al</small></div><input id="fcode" class="inp" inputmode="numeric" maxlength="10" placeholder="Kod"><button class="btn" data-a="fcode">Bul</button></div>`;
 return h}
/* Bize ulaşın: öneri, istek, şikâyet, destek, hata. Sunucuda contact tablosu; yanıtı yönetici panelden yazar. */
const CTK=[['oneri','💡 Öneri'],['istek','🙋 İstek'],['sikayet','⚠️ Şikâyet'],['destek','🛟 Destek'],['hata','🐞 Hata bildirimi'],['diger','✉️ Diğer']];
let ctK='oneri',ctList=null,ctSeenT=0,ctPull=0,ctBusy=false,appVer='';
{const A=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.App;if(A&&A.getInfo)A.getInfo().then(i=>{appVer=i&&i.version||''}).catch(()=>{})}
const ctApp=()=>((window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform())?'Android '+(appVer||'?'):'Web')+' · '+(innerWidth+'x'+innerHeight);
const ctOn=()=>RM0&&Social.ready&&Social.ready()&&!!Social.msgSend;
async function ctLoad(){if(!ctOn())return;ctPull=Date.now();try{ctList=await Social.msgMine()}catch(e){}if(tab==='ayarlar')renderPage()}
function contactHTML(){let h='<h2>Bize ulaşın</h2>';const mail='<a href="mailto:zorkanstudio@gmail.com">zorkanstudio@gmail.com</a>';
 if(!ctOn())return h+`<p class="note">Öneri, istek, şikâyet ya da destek için bize ${mail} adresinden yazabilirsin.</p>`;
 if(Date.now()-ctPull>60000)ctLoad();
 h+=`<p class="sub">Öneri, istek, şikâyet, destek… Ne olursa yaz, oyunu geliştiren ekibe doğrudan ulaşır. Yanıtımız burada görünür.</p>`;
 h+=`<div class="ctk">${CTK.map(([k,n])=>`<button class="btn ${ctK===k?'':'g'}" data-a="ctk" data-k="${k}" aria-pressed="${ctK===k}">${n}</button>`).join('')}</div>`;
 h+=`<form class="post" data-f="contact"><textarea class="inp" id="ctbody" maxlength="2000" rows="4" placeholder="${{oneri:'Oyuna ne eklensin, ne değişsin?',istek:'Ne istiyorsun?',sikayet:'Neden memnun kalmadın?',destek:'Ne konuda yardım lazım? Ne oldu, ne bekliyordun?',hata:'Ne yaparken oldu? Ne görmeyi bekliyordun, ne gördün?',diger:'Mesajın'}[ctK]}" required></textarea><small class="note">Gerçek adını, telefonunu ya da adresini yazmana gerek yok. Çiftlik adın ve cihaz türün mesajla birlikte gelir.</small><button class="btn" type="submit"${ctBusy?' disabled':''}>Gönder</button></form>`;
 const L=ctList||[];if(L.length){h+='<h3 class="gh">Mesajların</h3>';const nm=Object.fromEntries(CTK);
  h+=L.map(m=>`<div class="ctm${m.reply&&!m.seen?' new':''}"><div class="ctq"><b>${nm[m.kind]||''}</b> <small>${dayLabel(m.t)} ${new Date(m.t).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'})}</small><p>${esc(m.body)}</p></div>${m.reply?`<div class="cta"><b>Bereket Vadisi ekibi${!m.seen?' <span class="tag">Yeni</span>':''}</b> <small>${dayLabel(m.reply_t)}</small><p>${esc(m.reply)}</p></div>`:`<small class="note">${m.done?'Okundu':'Ekibe ulaştı, yanıt bekliyor'}</small>`}</div>`).join('');
  if(L.some(m=>m.reply&&!m.seen)&&!ctSeenT)ctSeenT=setTimeout(()=>{ctSeenT=0;if(tab==='ayarlar'){Social.msgSeen();(ctList||[]).forEach(m=>m.seen=true)}},4000)}
 return h+`<p class="note">Dilersen ${mail} adresine e-posta da atabilirsin.</p>`}
/* açılışta yeni yanıt var mı */
setTimeout(async()=>{if(!ctOn())return;await ctLoad();const n=(ctList||[]).filter(m=>m.reply&&!m.seen).length;if(n&&tab!=='ayarlar')toast('Mesajına yanıt geldi: Ayarlar → Bize ulaşın')},9000);
/* Uygulama linki (bereketvadisi://p/123) ya da web adresi (?p=123) ile gelen paylaşım */
{const CapApp=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.App,pick=u=>{const m=/[?&\/]p[=\/](\d+)/.exec(u||'');return m&&+m[1]};
 if(CapApp){CapApp.addListener('appUrlOpen',e=>{const id=pick(e&&e.url);if(id)feedOpen(id)});if(CapApp.getLaunchUrl)CapApp.getLaunchUrl().then(r=>{const id=pick(r&&r.url);if(id)setTimeout(()=>feedOpen(id),1500)}).catch(()=>{})}
 const id0=pick(location.search);if(id0)setTimeout(()=>feedOpen(id0),1500)}
/* Etkinlik: game_config > event. Arkadaş hediyeleri etkinlik süresince şans kutusudur (kurayı sunucu yapar). Kazanılan süs ve hayvanlar
   S.box'a (etkinlik kutusu) girer; oradan yerleştirilir, silme modunda kutuya geri kalkar. */
/* ---------- Koleksiyonlar ----------
   Çıkartma albümü. Parça = etkinlik nesnesi (süs, hayvan, ağaç): oyuncu nesneyi elde etmişse (çiftlikte ya da kutusunda)
   çıkartması albüme eklenir. Yönetici aktif koleksiyonu ve parçalarını seçer (site/admin › Koleksiyonlar → game_config.kol).
   Sahipliği sunucu tarar (act sonunda kol_sync); parça sayısının 1/3, 2/3 ve tamamında altın, XP, BV. */
const KOL=()=>Object.assign({liste:[]},DATA.kol||{}),KC=()=>{const k=KOL();return k.aktif&&k.liste.find(c=>c.id===k.aktif)||null};
const kolP=c=>(c.parca||[]).filter(t=>B[t]),kolSt=()=>{const c=KC();return Object.assign({p:[],o:0},c&&(S.kol||{})[c.id])},kolTh=N=>[Math.ceil(N/3),Math.ceil(N*2/3),N];
const kolSon=c=>c&&c.bitis?new Date(c.bitis+'T23:59:59+03:00').getTime():0,kolBitti=c=>!!(kolSon(c)&&now()>kolSon(c));
/* çıkartma: tırtıklı rozet (SVG) + nesnenin kendi resmi; eksikse koyu siluet */
const KSP=(()=>{let d='';for(let i=0;i<=160;i++){const a=i/160*Math.PI*2,r=45+3.6*Math.cos(a*18);d+=(i?'L':'M')+(50+r*Math.cos(a)).toFixed(1)+' '+(50+r*Math.sin(a)).toFixed(1)}return d+'Z'})();
const KRK=['#f7a1a8','#ffd65c','#a9dcf5','#bfe59a','#d9b8f2'];
function kolStk(t,i,on,big){return`<div class="kst${on?' on':''}${big?' big':''}" style="--kr:${on?KRK[i%KRK.length]:'#93a9c9'}"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${KSP}"/></svg><img class="kpi" src="${pvURL(t)}" alt="">${on?'':'<em>🔍</em>'}</div>`}
/* etkinlik nesnesi nasıl elde edilir: şans kutusu, hediye hedefi, paket */
function kolNere(t){const e=EV(),L=[];if(e){const tot=e.pool.reduce((a,p)=>a+p.w,0),p=e.pool.find(q=>q.t===t);if(p)L.push(['🎁','Arkadaş hediyelerindeki şans kutusundan','%'+String(Math.round(p.w/tot*1000)/10).replace('.',',')+' şansla']);
 for(const q of e.goals||[])if(q.t===t)L.push(['🏆','Etkinlik ödülü',q.n+' hediye açınca']);for(const p of e.packs||[])if(p.t[t])L.push([img('bv'),esc(p.n),p.bvc+' BV']);}
 return L.length?L.map(([ic,a,b])=>`<div class="row"><span class="ic kic">${ic}</span><div class="nm">${a}<small>${b}</small></div></div>`).join(''):'<p class="note">Bu nesne etkinlik süresince hediye ve paketlerden gelir.</p>'}
function kolSonuc(L,r){const c=KC();if(!c||!L.length)return;if(r&&!SQ.length&&r.kol)S.kol=r.kol;const x=L[L.length-1],P=kolP(c);
 const od=L.flatMap(x=>[x.c?img('coin')+' +'+x.c.toLocaleString('tr-TR')+' altın':'',x.xp?'⭐ +'+x.xp+' XP':'',x.bv?img('bv')+' +'+x.bv+' BV':'']).filter(Boolean);
 if(typeof hud==='function')hud();if(sheet==='kol')renderSheet();
 ask(x.n>=x.N?'Koleksiyon tamamlandı! 🎉':L.length>1?L.length+' yeni çıkartma! 🧩':'Yeni çıkartma! 🧩',`<div class="kpop"><div class="kpl">${L.map(y=>kolStk(y.t,Math.max(0,P.indexOf(y.t)),1,L.length===1)).join('')}</div><b>${L.map(y=>esc(B[y.t]?B[y.t].n:y.t)).join(', ')}</b><small>${esc(c.n)} · ${x.n}/${x.N}</small>${od.length?`<p class="kod">Ödül: ${od.join(' · ')}</p>`:''}</div>`,()=>openSheet('kol','Koleksiyonlar'),'Albüme bak')}
function kolDetay(i){const c=KC();if(!c)return;const t=kolP(c)[i];if(!t)return;const on=kolSt().p.includes(t);
 ask(esc(B[t].n),`<div class="kpop">${kolStk(t,i,on,1)}<small>${on?'Bu çıkartma albümünde ✓':'Bu etkinlik nesnesini elde edince çıkartması albümüne eklenir:'}</small></div>${on?'':kolNere(t)}`,()=>openSheet('kol','Koleksiyonlar'),'Albüme dön')}
function kolHTML(){const c=KC();if(!c)return'<p class="sub">Şu an açık bir koleksiyon yok. Koleksiyonlar etkinliklerle birlikte gelir; yeni koleksiyon başladığında burada görünür.</p>';
 const st=kolSt(),P=kolP(c),N=P.length,n=P.filter(t=>st.p.includes(t)).length,od=c.odul||{},son=kolSon(c),bit=kolBitti(c),TH=kolTh(N);
 const kal=son&&!bit?(()=>{const t=Math.max(0,son-now())/1000,g=Math.floor(t/86400),h=Math.floor(t%86400/3600);return g?g+' g '+h+' sa':h+' sa '+Math.floor(t%3600/60)+' dk'})():'';
 let h=`<div class="kalb"><div class="kbas"><b>${esc(c.n)}</b></div><p class="ksure">${bit?'Koleksiyon sezonu bitti':kal?'Sezonun bitmesine: <b>'+kal+'</b>':''}</p><div class="kgrid">`;
 P.forEach((t,i)=>{h+=`<button class="kslot" data-a="kold" data-k="${i}" aria-label="${esc(B[t].n)}">${kolStk(t,i,st.p.includes(t))}<small>${esc(B[t].n)}</small></button>`});
 const M=[[TH[0],img('coin'),(od.c||0).toLocaleString('tr-TR')],[TH[1],'⭐',(od.xp||0)+' XP'],[TH[2],img('bv'),(od.bv||0)+' BV']];
 h+=`</div><div class="kbar"><div class="kodl">${M.map(([k,ic,t],i)=>`<div class="ko${st.o>i?' on':''}" style="left:${k/N*100}%"><span>${ic}</span><b>${t}</b>${st.o>i?'<i>✓</i>':''}</div>`).join('')}</div>
  <div class="kcap"><i style="width:${n/N*100}%"></i>${M.map(([k])=>`<u style="left:${k/N*100}%">${k}</u>`).join('')}</div><p class="ktop">Toplanan ${n}/${N}</p></div></div>`;
 h+=`<h3 class="gh">Çıkartma nasıl kazanılır?</h3><p class="sub">Albümdeki her çıkartma bu etkinliğin bir süsü, hayvanı ya da ağacıdır. O nesneyi elde ettiğin anda çıkartması albümüne eklenir; çiftliğinde ya da kutunda olması yeter. Eksik bir çıkartmaya dokunursan nereden geldiğini görürsün.</p>`;
 return h}
const EV=()=>DATA.event||null,evOn=()=>{const e=EV(),d=trDay();return!!(e&&d>=e.from&&d<=e.to)};
const pvURL=t=>{if(!prev[t])makePrev(t);return prev[t]};let evOdds=false;
function evHTML(){const e=EV(),box=S.box||{},bk=Object.keys(box).filter(k=>box[k]>0&&B[k]);let bx='';
 if(bk.length){bx+=`<h3 class="gh">Kutun</h3><p class="sub">Kazandığın ve sana hediye edilen tarla, süs ve hayvanlar burada bekler. Yerleştir'e basıp boş bir kareye dokun.</p>`+bk.map(k=>`<div class="row"><img class="ic" src="${pvURL(k)}" alt=""><div class="nm">${esc(B[k].n)} ×${box[k]}<small>${esc(B[k].d||'')}</small></div><button class="btn" data-a="boxput" data-k="${k}">Yerleştir</button></div>`).join('')}
 if(!e||!evOn())return bx;let h;
 const ev=S.ev&&S.ev.id===e.id?S.ev:{n:0,g:[]},left=Math.max(0,Math.ceil((new Date(e.to+'T23:59:59+03:00')-Date.now())/864e5));
 const tot=e.pool.reduce((a,p)=>a+p.w,0),pn=p=>p.t?B[p.t]&&B[p.t].n:p.bv?p.bv+' BV':'Altın ya da ekin',pc=p=>{const v=Math.round(p.w/tot*1000)/10;return'%'+String(v).replace('.',',')};
 h=`<div class="evb"><b>🍫 ${esc(e.n)}</b><small>${left} gün kaldı · ${e.from.split('-').reverse().join('.')} – ${e.to.split('-').reverse().join('.')}</small>
  <p>Etkinlik boyunca arkadaşlarından gelen her hediye bir <b>şans kutusu</b>dur. Çoğunlukla altın ya da ekin çıkar; şansın yaver giderse etkinlik süsleri, çok nadiren de özel hayvanlar!</p>
  <div class="evp">${e.pool.filter(p=>p.t).map(p=>`<span><img src="${pvURL(p.t)}" alt="">${esc(pn(p))}</span>`).join('')}</div>
  <button class="btn g" data-a="evodds">${evOdds?'Oranları gizle':'Kutudan ne çıkar? Oranları gör'}</button>
  ${evOdds?`<table class="odds">${e.pool.map(p=>`<tr><td>${esc(pn(p))}</td><td>${pc(p)}</td></tr>`).join('')}</table><p class="note">Oranlar her kutu için aynıdır; kurayı sunucu yapar.</p>`:''}</div>`;
 h+=bx;
 h+=`<h3 class="gh">Etkinlik ödülleri</h3><p class="sub">Bu etkinlikte ${ev.n} hediye açtın.</p>`+e.goals.map((q,i)=>{const got=(ev.g||[]).includes(i),ok=ev.n>=q.n;return`<div class="row"><img class="ic" src="${pvURL(q.t)}" alt=""><div class="nm">${esc(B[q.t].n)}<small>${q.n} hediye aç · ${Math.min(ev.n,q.n)}/${q.n}</small></div>${got?'<b>Alındı ✓</b>':`<button class="btn y" data-a="evgoal" data-k="${i}" ${ok?'':'disabled'}>Al</button>`}</div>`}).join('');
 h+=`<h3 class="gh">Etkinlik paketleri</h3><p class="sub">Yalnızca etkinlik süresince. İçindekiler etkinlik kutuna gelir.</p>`+e.packs.map(p=>`<div class="row"><div class="nm">${esc(p.n)}<small>${Object.keys(p.t).map(k=>esc(B[k].n)+(p.t[k]>1?' ×'+p.t[k]:'')).join(' + ')}</small></div><button class="btn y" data-a="evpack" data-k="${esc(p.id)}" ${(S.bv||0)<p.bvc?'disabled':''}>${img('bv')} ${p.bvc}</button></div>`).join('');
 return h}
/* Kayıtlar › Hediyeler: açılan arkadaş hediyelerinden (şans kutularından) ne çıktığı */
function giftLogHTML(){if(!RM0||!Social.ready())return'<p>Hediye kayıtları için çevrimiçi hesapla oynaman gerekiyor.</p>';if(Date.now()-gPull>30000)gLoad();
 const me=Social.me().uid,wcut=now()-GF().keepDays*864e5,WL=((S.wheel&&S.wheel.log)||[]).filter(w=>w&&w.r&&+w.t>=wcut).map(w=>({wh:1,t:+w.t,r:w.r})),
  L=gRows.filter(g=>g.to===me&&g.opened).concat(WL).sort((a,b)=>b.t-a.t),nm=id=>id===me?'Şans Çarkı':esc(fcache[id]&&fcache[id].name||'Bir arkadaşın');
 let h=`<p class="sub">Son ${GF().keepDays} günde açtığın arkadaş hediyeleri, içinden çıkanlar ve çarktan kazandıkların.</p>`;
 if(!L.length)return h+'<p class="note">Henüz açılmış hediye yok. Arkadaşlarının gönderdiği hediyeleri Hediyeler düğmesinden açabilirsin.</p>';
 const days={};for(const g of L){const k=dayLabel(g.t);(days[k]=days[k]||[]).push(g)}
 for(const k of Object.keys(days)){h+=`<h2>${k}</h2>`+days[k].map(g=>{if(g.wh)return`<div class="row mrow"><img class="ic" src="${whIc(g.r)}" alt=""><div class="nm">Şans Çarkı<small>${new Date(g.t).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'})} · çark ödülü</small></div><b class="amt pos">+${esc(whLab(g.r))}</b></div>`;const x=g.got||{},rare=x.t&&B[x.t]&&B[x.t].pet,ic=x.t&&B[x.t]?`<img class="ic" src="${pvURL(x.t)}" alt="">`:x.bv?img('bv','ic'):x.i&&ITEMS[x.i]?img(x.i,'ic'):img('coin','ic');
   return`<div class="row mrow${rare?' rare':''}">${ic}<div class="nm">${g.from===me?'Şans Çarkı':nm(g.from)+' gönderdi'}<small>${new Date(g.t).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'})}${g.from===me?' · hediye paketi':''}${x.ev?' · şans kutusu':''}</small></div><b class="amt pos">${esc(g.got?gotTxt(x).replace(' (etkinlik kutuna eklendi)',''):'—')}${rare?' 🎉':''}</b></div>`}).join('')}
 return h}
function giftsHTML(){const dn=dailyNext(),D=GF().daily;let h=(RM0?evHTML():'')+`<p class="sub">Her gün gel, hediyeni al. Art arda geldiğin günlerde hediye büyür; bir gün kaçırırsan seri 1. günden başlar.</p><div class="dly">`;
 D.forEach((e,i)=>{const n=i+1,done=n<dn.n||(dn.got&&n===dn.n),cur=!dn.got&&n===dn.n;h+=`<div class="dl ${done?'ok':''} ${cur?'cur':''}"><b>${n}. gün</b><span>${giftParts(e)}</span>${done?'<i>✓</i>':''}</div>`});
 h+=`</div><div style="text-align:center;margin:10px 0 16px">${dn.got?`<p class="sub">Bugünün hediyesini aldın. Yarın ${dn.n%7+1}. günün hediyesi seni bekliyor.</p>`:`<button class="btn y" data-a="daily">${dn.n}. günün hediyesini al</button>`}</div>`;
 if(!RM0||!Social.ready())return h+'<p class="sub">Arkadaşlarınla hediyeleşmek için çevrimiçi hesapla oynaman gerekiyor.</p>';
 const me=Social.me().uid,inb=gInbox(),op=gToday(),left=Math.max(0,GF().openMax-op),nm=id=>id===me?'Şans Çarkı':esc(fcache[id]&&fcache[id].name||'Bir oyuncu');
 h+=`<h3 class="gh">Gelen hediyeler</h3><p class="sub">Günde en çok ${GF().openMax} hediye açabilirsin (bugün ${op}). Açılmayan hediye ${GF().keepDays} gün bekler. Çarktan gelen hediye paketi bu sayıya dahil değil.</p>`;
 h+=inb.length?inb.map(g=>`<div class="row">${img('box','ic')}<div class="nm">${nm(g.from)}<small>${gSelf(g)?(g.day===trDay()?'Bugün':g.day)+' çarktan çıktı · açma hakkından düşmez':(g.day===trDay()?'Bugün':g.day)+' gönderdi'}</small></div><button class="btn y" data-a="gopen" data-k="${g.id}" ${left||gSelf(g)?'':'disabled'}>Aç</button></div>`).join(''):'<p>Şimdilik gelen hediye yok.</p>';
 const fr=S.friends||[],sent=new Set(gRows.filter(g=>g.from===me&&g.day===trDay()).map(g=>g.to)),rest=fr.filter(id=>!sent.has(id)).length;
 h+=`<h3 class="gh">Arkadaşlarına gönder</h3><p class="sub">Hediye göndermek ücretsizdir, ambarından bir şey eksilmez. Her arkadaşına günde 1 hediye gönderebilirsin.</p>`;
 if(!fr.length)return h+'<p>Henüz arkadaşın yok. Arkadaşlarım sekmesinden kodla arkadaş ekleyebilirsin.</p>';
 h+=`<div style="margin-bottom:8px"><button class="btn" data-a="gsendall" ${rest?'':'disabled'}>Hepsine gönder (${rest})</button></div>`;
 h+=fr.map(id=>`<div class="row"><img class="ic" src="${prev.field}" alt=""><div class="nm">${nm(id)}<small>${fcache[id]&&fcache[id].lv?'Seviye '+(+fcache[id].lv):''}</small></div>${sent.has(id)?'<span class="sub">Gönderildi ✓</span>':`<button class="btn" data-a="gsend" data-k="${esc(id)}">Gönder</button>`}</div>`).join('');
 return h}
/* Başarımlar: game_config > ach (5 kademe), achR (kademe ödülleri). İlerleme S.stats sayaçlarından; ödül elle alınır (act > ach). */
const ACH=()=>(DATA.ach||[]).filter(a=>!(a.lv>S.lv)),ACHN=()=>(DATA.ach||[]).filter(a=>a.lv>S.lv).length,ACHR=()=>DATA.achR||[];
function stat(k,n){S.stats=Object.assign({},jobj(S.stats));S.stats[k]=(S.stats[k]||0)+n}
const jobj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{},achLv=a=>+jobj(S.ach)[a.k]||0,achVal=a=>+jobj(S.stats)[a.s]||0;
const achReady=()=>ACH().filter(a=>achLv(a)<a.t.length&&achVal(a)>=a.t[achLv(a)]).length;
function openAch(){place=null;seed=null;mode='normal';updBanner();setBar();openSheet('ach','Başarımlar')}
function rwTxt(e){const p=[];if(e.c)p.push(img('coin')+e.c);if(e.bv)p.push(img('bv')+e.bv);if(e.xp)p.push(img('xp')+e.xp);return p.join(' ')}
async function claimAch(k){const a=ACH().find(x=>x.k===k);if(!a)return;const n=achLv(a);if(n>=a.t.length||achVal(a)<a.t[n])return;let g;
 if(RM0){try{g=(await gAct([{op:'ach',k}]))[0]}catch(e){return toast(e.message)}}
 else{const e=ACHR()[n]||{};g={};act(()=>{if(e.c){money(e.c,'Başarım: '+a.n,'xp');g.c=e.c}if(e.bv){S.bv=(S.bv||0)+e.bv;g.bv=e.bv}if(e.xp){addXP(e.xp);g.xp=e.xp}});S.ach=Object.assign({},jobj(S.ach),{[k]:n+1})}
 if(g)toast(a.n+' '+(n+1)+'. kademe! '+gotTxt(g));save();hud();renderSheet()}
function achHTML(){let h=`<p class="sub">Her başarımın 5 kademesi var. Hedefe ulaşınca ödülünü al, sıradaki kademe açılır.${ACHN()?' Seviye atladıkça '+ACHN()+' başarım daha açılacak.':''}</p>`;
 for(const a of ACH()){const n=achLv(a),v=achVal(a),done=n>=a.t.length,goal=done?a.t[a.t.length-1]:a.t[n],ok=!done&&v>=goal,pr=Math.min(1,v/goal);
  h+=`<div class="ach ${done?'done':''}">${img(a.ic||'box','ic')}<div class="nm"><b>${esc(a.n)}</b><small>${esc(a.d||'')}</small>
  <div class="pips">${a.t.map((x,i)=>`<i class="${i<n?'on':''}" title="${x}">${i+1}</i>`).join('')}</div>
  ${done?'<small>Bütün kademeler tamamlandı ✓</small>':`<div class="cap"><i style="width:${pr*100}%"></i></div><small>${n+1}. kademe: ${Math.min(v,goal).toLocaleString('tr-TR')} / ${goal.toLocaleString('tr-TR')} · ödül ${rwTxt(ACHR()[n]||{})}</small>`}</div>
  ${ok?`<button class="btn y" data-a="ach" data-k="${esc(a.k)}">Ödülü al</button>`:''}</div>`}
 return h}
/* BV (premium para): game_config > bv. Seviye atlayınca ve kervan bitince gelir; hızlandırma ve BV'li süslerde harcanır. Sunucuda act > rush. */
const BVC=()=>Object.assign({lv:1,lv5:5,kervan:3,rush:7200,revive:1},DATA.bv||{}),bvLv=L=>L%5===0?BVC().lv5:BVC().lv;
function rushLeft(o){const n=now();if(o.t==='field'||TREE(o)){if(o.t==='field'&&!o.crop||o.pt==null)return 0;return growOf(o)-(n-o.pt)}const j=o.jobs||[];return j.length?j[j.length-1].end-n:0}
const rushCost=o=>Math.max(1,Math.ceil(rushLeft(o)/1000/BVC().rush));
function rushAsk(o){const i=cropInfo(o),c=rushCost(o),h=S.bv||0;if(rushLeft(o)<=3000)return toast(i.n+' — '+i.t);
 ask(i.n+' — '+i.t,(o.t==='field'?'Ekini beklemeden hemen olgunlaştır: ':B[o.t].an||B[o.t].pet?ITEMS[B[o.t].fruit].n+' ürününü beklemeden hemen hazırla: ':'Meyveleri beklemeden hemen olgunlaştır: ')+c+' BV. Sende '+h+' BV var.',()=>rush(o),'Hızlandır · '+c+' BV')}
/* Ödüllü reklam: yalnızca telefon uygulamasında ve oyuncu isterse. Günlük sınır game_config > ads > max (sunucu da denetler). */
const ADS={ok:false,busy:false,pl:()=>window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.AdMob,cfg:()=>window.BV_CONFIG&&BV_CONFIG.admob||{},
 max:()=>+(DATA.ads&&DATA.ads.max)||0,left(){const a=S.ads||{};return Math.max(0,this.max()-(a.d===trDay()?+a.n||0:0))},
 avail(){return !!(RM&&!visit&&this.pl()&&this.cfg().rewardId&&this.max()>0)},
 async init(){if(this.ok)return true;const A=this.pl();await A.initialize({});
  try{const ci=await A.requestConsentInfo();if(ci&&ci.isConsentFormAvailable&&ci.status==='REQUIRED')await A.showConsentForm()}catch(e){}this.ok=true;return true},
 async show(){const A=this.pl(),c=this.cfg();await this.init();await A.prepareRewardVideoAd({adId:c.rewardId,isTesting:!!c.testing});
  let got=false;const hs=[];let done;const fin=new Promise(r=>done=r);
  hs.push(await A.addListener('onRewardedVideoAdReward',()=>{got=true}));hs.push(await A.addListener('onRewardedVideoAdDismissed',()=>done()));hs.push(await A.addListener('onRewardedVideoAdFailedToShow',()=>done()));
  try{await A.showRewardVideoAd();await Promise.race([fin,new Promise(r=>setTimeout(r,120000))])}finally{hs.forEach(h=>h&&h.remove&&h.remove())}
  return got}};
async function adrev(o){if(ADS.busy||cropStage(o)!==4)return;if(!ADS.left())return toast('Bugünkü reklam hakkın bitti. Yarın yine izleyebilirsin.');
 ADS.busy=true;let got=false;try{got=await ADS.show()}catch(e){toast('Şu an reklam yok, biraz sonra tekrar dene')}ADS.busy=false;
 if(!got||cropStage(o)!==4)return;const d=trDay(),a=S.ads&&S.ads.d===d?S.ads:{d,n:0};S.ads={d,n:a.n+1};o.pt=now()-growOf(o);o.rv=1;srv({op:'adrev',id:o.id});
 const q=iso(o.x+.5,o.y+.5);floatTxt(q[0],q[1]-30,'Canlandı!','#5fdc9f');save();hud()}
function brev(o){const c=BVC().revive;if(cropStage(o)!==4)return;if((S.bv||0)<c)return toast('Yeterli BV yok. BV seviye atlayınca ve kervanı tamamlayınca kazanılır.');
 S.bv-=c;o.pt=now()-growOf(o);o.rv=1;srv({op:'brev',id:o.id});const q=iso(o.x+.5,o.y+.5);floatTxt(q[0],q[1]-30,'-'+c+' BV','#5fdc9f');save();hud()}
function rush(o){const c=rushCost(o);if(rushLeft(o)<=3000)return;if((S.bv||0)<c)return toast('Yeterli BV yok. BV seviye atlayınca ve kervanı tamamlayınca kazanılır.');
 const n=now();S.bv-=c;if(o.t==='field'||TREE(o))o.pt=n-growOf(o);else{for(const j of o.jobs){j.end=n;if(j.st>n)j.st=n}tickJobs()}
 srv({op:'rush',id:o.id});const q=iso(o.x+.5,o.y+.5);floatTxt(q[0],q[1]-30,'-'+c+' BV','#5fdc9f');save();hud();if(sheet==='bld'||sheet==='oto')renderSheet()}
function harvest(o,qt){const id=o.id,ok=act(()=>harvest0(o,qt));if(ok)srv({op:'harvest',id});return ok}
const BOOST=()=>E.boostYield||1,hY=o=>E.harvestYield+(o&&o.b?BOOST():0);
function harvest0(o,qt){const st=cropStage(o);if(st!==3)return false;const Y=hY(o);if(invTotal()+Y>S.cap){toast('Ambar dolu! Pazarda sat ya da genişlet');return false}
 const cr=CROPS[o.crop];give(o.crop,Y);stat('harvest',Y);const c=iso(o.x+.5,o.y+.5);if(!qt){floatTxt(c[0],c[1]-20,'+'+Y+' '+ITEMS[o.crop].n+(o.b?' ✨':''),o.b?'#ffe27a':'#fff');floatTxt(c[0],c[1]-38,'+'+cr.xp+' XP','#8fd6ff')}delete o.b;delete o.rv;cpHarv(o.crop,Y,c);blHarv(o.crop,Y,c,qt);o.crop=null;addXP(cr.xp);noteProd(1,true);hud();return true}
function pickFruit(o,qt){const id=o.id,ok=act(()=>pickFruit0(o,qt));if(ok)srv({op:'pick',id});return ok}
function pickFruit0(o,qt){if(treeStage(o)!==3)return false;const b=B[o.t],Y=b.fq||1;if(invTotal()+Y>S.cap){toast('Ambar dolu! Pazarda sat ya da genişlet');return false}
 give(b.fruit,Y);stat('p_'+b.fruit,Y);const c=iso(o.x+.5,o.y+.5);blHarv(b.fruit,Y,c,qt);if(!qt){floatTxt(c[0],c[1]-50,'+'+Y+' '+ITEMS[b.fruit].n,'#fff');if(b.fxp)floatTxt(c[0],c[1]-68,'+'+b.fxp+' XP','#8fd6ff')}o.pt=now();addXP(b.fxp||0);noteProd(1,true);hud();return true}
function plantAt(o,id,qt){const ok=act(()=>plantAt0(o,id,qt));if(ok)srv({op:'plant',id:o.id,crop:id});return ok}
function plantAt0(o,id,qt){if(o.crop)return false;const cr=CROPS[id];if(cr.lv>S.lv)return false;const fs=(S.seeds||{})[id]>0;if(!fs&&S.coins<cr.c){toast('Yeterli altın yok');return false}
 if(fs)S.seeds[id]--;else money(-cr.c,ITEMS[id].n+' tohumu',id);o.crop=id;o.pt=now();delete o.rv;const c=iso(o.x+.5,o.y+.5);if(!qt)floatTxt(c[0],c[1]-20,fs?'🎁 tohum':'-'+cr.c,fs?'#7ed957':'#ffc93c');hud();return true}
/* Sipariş panosu: 9 yer. Teslim edilen ya da değiştirilen siparişin yeri, ödülü kadar bekler (game_config > economy). */
const OSLOT=()=>E.orderSlots||9,orderWait=od=>1000*((od.c||0)*(E.orderWaitCoin??2)+(od.xp||0)*(E.orderWaitXp??30));
function fillOrders(){S.orders=S.orders||[];while(S.orders.length<OSLOT())S.orders.push(newOrder())}
let ordPull=0;
function ordTick(){if(visit||!S.orders)return;let ch=false;
 for(let k=0;k<S.orders.length;k++){const od=S.orders[k];if(!od||!od.w||od.w>now())continue;
  if(RM0){if(Date.now()-ordPull>4000){ordPull=Date.now();srvPull()}}else{S.orders[k]=newOrder();ch=true}}
 if(ch){save();hud();if(sheet==='orders')renderSheet()}
 else if(sheet==='orders')document.querySelectorAll('#shB [data-w]').forEach(e=>e.textContent=fmt((+e.dataset.w-now())/1000))}
/* Binalarda bitmiş ama toplanmamış ürünler de siparişte sayılır; teslimde önce onlar toplanır. */
function readyN(i){let n=0;const t=now();for(const o of S.objs){for(const d of o.done||[])if(d.i===i)n+=d.q;for(const j of o.jobs||[])if(j.o===i&&j.end<=t)n+=j.q}return n}
const haveR=i=>have(i)+readyN(i);
function pullReady(need){for(const o of S.objs)if(o.done&&o.done.some(d=>d.i in need&&have(d.i)<need[d.i]))collect(o)}
function canDeliver(od){if(!od||!od.i)return false;for(const k in od.i)if(haveR(k)<od.i[k])return false;return true}
function producible(){const out=Object.keys(CROPS).filter(k=>CROPS[k].lv<=S.lv);for(const o of S.objs){const b=B[o.t];if(b.fruit&&!out.includes(b.fruit))out.push(b.fruit);if(b.R_)for(const r of b.R_)if(r.lv<=S.lv&&!out.includes(r.o))out.push(r.o)}return out}
function newOrder(){const pool=producible().sort(()=>Math.random()-.5);const n=Math.max(1,Math.min(pool.length,1+Math.floor(Math.random()*Math.min(3,1+S.lv/3))));const i={};let val=0;
 for(let k=0;k<n;k++){const it=pool[k],p=ITEMS[it].p;const q=1+Math.floor(Math.random()*Math.max(1,Math.min(6,40/p)));i[it]=q;val+=q*p}
 return{i,c:Math.round(val*E.orderCoin),xp:Math.max(2,Math.round(val/E.orderXpDiv))}}
function deliver(k){const od=S.orders[k];tickJobs();if(!canDeliver(od))return;pullReady(od.i);for(const it in od.i)if(have(it)<od.i[it])return toast('Ambar dolu — hazır ürünler toplanamadı');act(()=>{for(const it in od.i)give(it,-od.i[it]);money(od.c,'Sipariş teslimi','box');addXP(od.xp);stat('order',1)});srv({op:'deliver',k});noteProd(1,RM0);S.orders[k]={w:now()+orderWait(od)};toast('Teslim edildi! +'+od.c+' altın. Yeni sipariş '+fmt(orderWait(od)/1000)+' sonra');save();hud();renderSheet()}

/* ---------- yerleştirme ---------- */
function canPlace(t,x,y,ignore,r){const b=r?{...B[t],w:B[t].h,h:B[t].w}:B[t];if(MINI(t)){if(!owned(x,y))return false;const o=at(x,y);if(o&&o!==ignore&&!MINI(o.t))return false;return freeSlot(x,y,ignore,t)>=0}for(let j=0;j<b.h;j++)for(let i=0;i<b.w;i++){const X=x+i,Y=y+j;if(!owned(X,Y))return false;const o=at(X,Y);if(o&&o!==ignore)return false;if(i&&fset.has('b:'+X+':'+Y))return false;if(j&&fset.has('a:'+X+':'+Y))return false}return true}
function buyInfo(t){const b=B[t];if(t==='field'){const n=count('field');return{c:fieldCost(n),lim:maxFields(S.lv),n}}if(b.cat==='tree'){const n=S.objs.filter(o=>B[o.t]&&B[o.t].cat==='tree').length;return{c:b.c,lim:treeLim(S.lv),n}}return{c:b.c,bv:b.bvc||0,lim:b.max||99,n:count(t)}}
const isF=()=>place&&(place.kind==='fence'||place.kind==='fencemove');
function vertexAt(px,py){const[wx,wy]=toWorld(px,py);const a=wy/(TH/2),b=wx/(TW/2);return[Math.round((a+b)/2),Math.round((a-b)/2)]}
function lineEdges(v0,v1){const out=[],dx=v1[0]-v0[0],dy=v1[1]-v0[1];
 if(Math.abs(dx)>=Math.abs(dy)){const y=v0[1];for(let x=Math.min(v0[0],v1[0]);x<Math.max(v0[0],v1[0]);x++)out.push({t:'a',x,y,k:'a:'+x+':'+y})}
 else{const x=v0[0];for(let y=Math.min(v0[1],v1[1]);y<Math.max(v0[1],v1[1]);y++)out.push({t:'b',x,y,k:'b:'+x+':'+y})}return out}
function placeLine(list){let n=0,poor=false;for(const e of list){if(!edgeOK(e))continue;if(S.coins<B.cit.c){poor=true;break}act(()=>money(-B.cit.c,'Çit','box'));srv({op:'fence',k:e.k});S.fences.push(e.k);fset.add(e.k);n++}
 if(n){const m=edgePts(list[list.length>>1]);floatTxt((m[0][0]+m[1][0])/2,(m[0][1]+m[1][1])/2-14,'-'+n*B.cit.c,'#ffc93c');rebuild();save();hud();updBanner()}
 toast(n?n+' çit çekildi'+(poor?' — altın bitti':''):poor?'Yeterli altın yok':'Buraya çit çekilemez')}
function moveFence(px,py){const e=edgeAt(px,py);if(e.k===place.k){place=null;updBanner();setBar();return}
 if(!edgeOK(e))return toast(fset.has(e.k)?'Burada zaten çit var':'Buraya konamaz');srv({op:'fmove',k:place.k,to:e.k});S.fences=S.fences.map(k=>k===place.k?e.k:k);place=null;rebuild();save();updBanner();setBar()}
function placeFence(px,py){const e=edgeAt(px,py);if(fset.has(e.k))return toast('Burada zaten çit var');if(!edgeOK(e))return toast(edgeTiles(e).some(([x,y])=>owned(x,y))?'Binanın içinden çit geçemez':'Bu arazi henüz senin değil');
 if(S.coins<B.cit.c)return toast('Yeterli altın yok');act(()=>money(-B.cit.c,'Çit','box'));srv({op:'fence',k:e.k});S.fences.push(e.k);rebuild();const m=edgePts(e);floatTxt((m[0][0]+m[1][0])/2,(m[0][1]+m[1][1])/2-14,'-'+B.cit.c,'#ffc93c');save();hud();updBanner()}
function startPlace(p){place=p;mode='normal';seed=null;closeSheet();hover=tileAt(vw/2,vh/2);updBanner();setBar()}
/* NPC vitrin çiftliği (game_config > npc). Dokununca nesnenin adı ve açıldığı seviye. */
const NPC=()=>DATA.npc&&DATA.npc.uid?DATA.npc:null;
function npcTap(o){if(!o)return toast(visit.name+': vadinin en eski çiftliği. Burada gördüğün her şeyi kendi çiftliğinde de kurabilirsin');
 const b=B[o.t]||{},nm=o.t==='field'&&o.crop&&ITEMS[o.crop]?ITEMS[o.crop].n:b.n||'Bu',lv=o.t==='field'&&o.crop&&CROPS[o.crop]?CROPS[o.crop].lv||1:b.lv;
 if(b.cat==='ev')return toast(nm+' — etkinlik ödülü');if(!lv)return toast(nm);const my=visit.me.lv;
 toast(nm+' — '+(lv<=1?'baştan açık':lv+'. seviyede açılır')+(lv>my?' · sana '+(lv-my)+' seviye kaldı':' · sende açık'))}
function updBanner(){const bn=$('#banner');$('#bnrep').hidden=!visit||!!visit.npc;if(visit){bn.classList.add('show');$('#bnimg').src=prev.field;$('#bntxt').textContent=visit.npc?visit.name+' · Seviye '+S.lv+' — dokun, neyin kaçıncı seviyede açıldığını gör':'Ziyaret: '+visit.name+' — '+(visitRot()?'çürümüş ekinlere dokun':'büyüyen ekinlere dokun, bereket kat')+(visit.rev?' ('+visit.rev+')':'');$('#bnx').textContent='Eve dön'}
 else if(place&&place.kind==='fencemove'){bn.classList.add('show');$('#bnimg').src=prev.cit;$('#bntxt').textContent='Çit — yeni kenarına dokun';$('#bnx').textContent='İptal'}
 else if(place&&place.kind==='fence'){bn.classList.add('show');$('#bnimg').src=prev.cit;$('#bntxt').textContent='Çit — kenara dokun ya da sürükleyip uzat (5 altın, toplam '+S.fences.length+')';$('#bnx').textContent='Bitti'}
 else if(place){bn.classList.add('show');$('#bnimg').src=place.kind==='move'?iconURL.box:pvURL(place.t);
  if(place.kind==='move')$('#bntxt').textContent=B[place.obj.t].n+' — yeni yerine dokun';
  else if(place.kind==='box')$('#bntxt').textContent=B[place.t].n+' — bir kareye dokun (kutunda '+((S.box||{})[place.t]||0)+')';
  else{const bi=buyInfo(place.t);$('#bntxt').textContent=B[place.t].n+' — bir kareye dokun ('+bi.c+' altın'+(place.t==='field'?', '+bi.n+'/'+bi.lim:'')+')'}$('#bnx').textContent=place.kind==='move'?'İptal':'Bitti'}
 else if(seed){bn.classList.add('show');$('#bnimg').src=iconURL[seed];$('#bntxt').textContent='Ekim: '+ITEMS[seed].n+' — boş tarlaya dokun'+(blkAct()?' · '+blkAd()+' 2×2 eker':'');$('#bnx').textContent='Bitti'}
 else if(mode==='move'){bn.classList.add('show');$('#bnimg').src=iconURL.box;$('#bntxt').textContent='Taşımak istediğin şeye ya da çite dokun';$('#bnx').textContent='Bitti'}
 else if(mode==='rot'){bn.classList.add('show');$('#bnimg').src=iconURL.box;$('#bntxt').textContent='Döndürmek istediğin şeye dokun';$('#bnx').textContent='Bitti'}
 else if(mode==='del'){bn.classList.add('show');$('#bnimg').src=prev.cit;$('#bntxt').textContent='Kaldırmak istediğin çit, süs ya da boş tarlaya dokun';$('#bnx').textContent='Bitti'}
 else if(blkAct()&&mode==='normal'){bn.classList.add('show');$('#bnimg').src=iconURL[blkMod()?'m_traktor':'m_koylu'];$('#bntxt').textContent=blkAd()+': hazır tarlaya dokun, 2×2 tek seferde hasat · kare '+BLK().ucret+' altın';$('#bnx').textContent='Kapat'}
 else bn.classList.remove('show')}
function rotate(o){const b=B[o.t];if(b.wild)return toast('Bunu döndüremezsin, temizleyebilirsin');if(o.t==='field')return toast('Tarlanın önü arkası yok');
 const r=o.r?0:1;if(!canPlace(o.t,o.x,o.y,o,r))return toast('Döndürünce sığmıyor, önce biraz taşı');
 srv({op:'rot',id:o.id});if(r)o.r=1;else delete o.r;rebuild();save()}
function tryPlace(x,y){
 if(place.kind==='move'){const o=place.obj;if(!canPlace(o.t,x,y,o,o.r))return toast('Buraya sığmıyor');srv({op:'move',id:o.id,x,y});if(MINI(o.t))o.s=freeSlot(x,y,o,o.t);o.x=x;o.y=y;rebuild();place=null;mode='move';save();updBanner();setBar();return}
 if(place.kind==='box'){const t=place.t,b=B[t];if(!((S.box||{})[t]>0)){place=null;updBanner();setBar();return}if(!canPlace(t,x,y))return toast(owned(x,y)?'Burası dolu':'Bu arazi henüz senin değil');
  srv({op:'boxput',t,x,y});const o={id:S.nid++,t,x,y};if(b.fruit)o.pt=now();S.objs.push(o);S.box[t]--;if(S.box[t]<=0)delete S.box[t];rebuild();const c=iso(x+b.w/2,y+b.h/2);floatTxt(c[0],c[1]-20,b.n,'#fff');
  if(!S.box[t])place=null;save();hud();updBanner();setBar();return}
 const t=place.t,b=B[t],bi=buyInfo(t);
 if(bi.n>=bi.lim){toast(t==='field'?'Tarla sınırına ulaştın — seviye atla':b.cat==='tree'?'Ağaç hakkın doldu ('+bi.lim+') — her seviye 1 ağaç hakkı daha verir':'Bundan en fazla '+bi.lim+' tane');place=null;updBanner();return}
 if(S.coins<bi.c)return toast('Yeterli altın yok');if((S.bv||0)<(bi.bv||0))return toast('Yeterli BV yok');
 if(!canPlace(t,x,y))return toast(owned(x,y)?'Burası dolu':'Bu arazi henüz senin değil');
 act(()=>{if(bi.bv)S.bv-=bi.bv;else money(-bi.c,b.n+' satın alındı','box');if(b.xp)addXP(b.xp)});srv({op:'buy',t,x,y});const o={id:S.nid++,t,x,y};if(MINI(t))o.s=freeSlot(x,y,null,t);if(b.fruit)o.pt=now();if(b.R_){o.jobs=[];o.done=[]}if(t==='field')o.crop=null;if(b.fruit)o.pt=now();if(b.cat==='tree')stat('tree',1);S.objs.push(o);rebuild();
 const c=iso(x+b.w/2,y+b.h/2);floatTxt(c[0],c[1]-20,bi.bv?'-'+bi.bv+' BV':'-'+bi.c,bi.bv?'#5fdc9f':'#ffc93c');
 if(t!=='field'&&b.cat!=='dec'){place=null;toast(b.n+' kuruldu!');}
 save();hud();updBanner();setBar()}

/* ---------- dokunma ---------- */
function pick(px,py){const w=toWorld(px,py);let best=null,bd=-1;for(const o of S.objs){if(o.in!=null)continue;const s=silhouette(o);if(s&&inPoly(w,s)){const b=B[o.t],sb=SUB(o),d=o.x+o.y+(b.mini?sb[0]+sb[1]+1:OW(o)+OH(o));if(d>bd){bd=d;best=o}}}
 const[tx,ty]=tileAt(px,py);const to=at(tx,ty);if(to&&to.t==='field'&&(!best||to.x+to.y+2>=bd))return to;return best||to}
function tap(px,py){if(visit)return visitTap(px,py);if(!place&&!seed&&mode==='normal'&&kvHit(px,py))return openKervan();const[tx,ty]=tileAt(px,py);
 if(place&&place.kind==='fence')return placeFence(px,py);
 if(place&&place.kind==='fencemove')return moveFence(px,py);
 if(mode==='move'&&!place){const e=edgeAt(px,py);if(e.d<.2&&fset.has(e.k)){place={kind:'fencemove',k:e.k,t:'cit'};updBanner();setBar();return}}
 if(mode==='del'){const e=edgeAt(px,py);if(e.d<.2&&fset.has(e.k)){S.fences=S.fences.filter(k=>k!==e.k);rebuild();act(()=>money(2,'Çit kaldırıldı (iade)','box'));srv({op:'unfence',k:e.k});const m=edgePts(e);floatTxt((m[0][0]+m[1][0])/2,(m[0][1]+m[1][1])/2-14,'+2','#ffc93c');save();hud();updBanner();return}}
 if(place){const pr=place.obj&&place.obj.r,pb=B[place.t||place.obj.t],pw=pr?pb.h:pb.w,ph=pr?pb.w:pb.h;return tryPlace(tx-((pw-1)>>1),ty-((ph-1)>>1))}
 const o=pick(px,py);
 if(mode==='rot'){if(!o)return;return rotate(o)}
 if(mode==='move'){if(!o)return;if(B[o.t].wild)return toast('Bunu taşıyamazsın, temizleyebilirsin');place={kind:'move',obj:o,t:o.t};updBanner();return}
 if(mode==='del'){if(!o)return;const b=B[o.t];
  if(o.t==='field'){if(o.crop)return toast('Önce hasat et');return ask('Tarlayı kaldır?','Bu tarla silinecek.',()=>{srv({op:'del',id:o.id});S.objs=S.objs.filter(q=>q!==o);rebuild();save();hud()})}
  if(b.cat==='ev'){if(!RM0)return toast('Bu işlem çevrimiçi oyunda yapılır');return ask(b.n+' kutuya kaldırılsın mı?','Etkinlik kutuna geri döner, istediğin zaman yeniden yerleştirebilirsin.',()=>{srv({op:'boxback',id:o.id});S.objs=S.objs.filter(q=>q!==o);S.box=S.box||{};S.box[o.t]=(S.box[o.t]||0)+1;rebuild();save();hud()},'Kutuya kaldır')}
  if(b.cat==='dec'||b.cat==='tree'||b.cat==='animal'||o.t==='agac'){const r=Math.floor(b.c/2),rb=Math.floor((b.bvc||0)/2);return ask(b.n+' kaldırılsın mı?','Geri ödeme: '+(b.bvc?rb+' BV':r+' altın'),()=>{srv({op:'del',id:o.id});S.objs=S.objs.filter(q=>q!==o);S.bv=(S.bv||0)+rb;act(()=>money(r,b.n+' kaldırıldı (iade)','box'));rebuild();save();hud()})}
  return toast(b.wild?'Normal modda dokunarak temizleyebilirsin':'Binalar kaldırılamaz, taşıyabilirsin')}
 if(!o){if(!owned(tx,ty)&&tx>=0&&ty>=0&&tx<W&&ty<W)toast('Bu arazi henüz senin değil — Market › Arazi');return}
 const b=B[o.t];
 if(o.t==='field'){const st=cropStage(o);if(st===3)return blkAct()?enqBlok(o,'h'):enq(o,'h');
  if(st===4){const c=BVC().revive;return ask(ITEMS[o.crop].n+' çürüdü','Hemen canlandırırsan ekin yeniden hasada hazır olur ve bir daha çürümez: <b>'+c+' BV</b> (sende '+(S.bv||0)+' BV var)'+(ADS.avail()?', ya da kısa bir reklam izleyerek ücretsiz (bugün '+ADS.left()+' hakkın kaldı)':'')+'. Temizlersen ekin gider ve tarla boşalır; istersen toplayıp hayvan yemine çevirebilirsin. Arkadaşların da ziyaret edip ücretsiz canlandırabilir.',()=>brev(o),'Canlandır · '+c+' BV',
   [{ok:'Temizle',cls:'r',cb:()=>{o.crop=null;delete o.pt;delete o.b;delete o.rv;srv({op:'clean',id:o.id});save()}},{ok:'Yeme çevir',cb:()=>rotFeedAsk(o)}].concat(ADS.avail()&&ADS.left()?[{ok:'▶ Reklam izle',cb:()=>adrev(o)}]:[]))}if(st<0){if(seed){blkAct()?enqBlok(o,'p',seed):enq(o,'p',seed);return}return openSeeds(o)}
  return rushAsk(o)}
 if(TREE(o)){const st=treeStage(o);if(st===3)return enq(o,'f');
  return rushAsk(o)}
 if(b.wild){if(!owned(o.x,o.y))return toast('Önce bu araziyi satın al');return ask(b.n+' temizlensin mi?','Bedel: '+b.clr+' altın, +'+b.xp+' XP',()=>{if(S.coins<b.clr)return toast('Yeterli altın yok');act(()=>{money(-b.clr,b.n+' temizlendi','box');addXP(b.xp)});srv({op:'clear',id:o.id});S.objs=S.objs.filter(q=>q!==o);rebuild();save();hud()})}
 if(o.t==='ambar')return openStore();
 if(o.t==='pano')return openOrders();
 if(o.t==='ev')return openHelp();
 if(o.t==='isci')return blkToggle();
 if(b.house)return houseTap(o);
 if(b.R_){if(o.done&&o.done.length){collect(o);return}return openBld(o)}
 toast(b.n)}
/* Seviye 15 otomasyonu: Modern yolda traktör, Köy yolunda köylü işçi. Görünüş farklı, işlev aynı: 2×2 tarlayı tek işte (1 sn) hasat eder ya da eker.
   Kare başı ücret (traktöre benzin, köylüye yevmiye diye gösterilir). Sunucu: act 'isci' {n}. */
const BLK=()=>Object.assign({lv:15,ucret:5,n:2},DATA.blok||{}),blkMod=()=>S.style==='modern',blkOpen=()=>!visit&&!!S&&S.lv>=BLK().lv&&S.objs.some(o=>o.t==='isci');
const blkAd=()=>blkMod()?'Traktör':'Köylü işçi',blkUc=()=>blkMod()?'benzin':'yevmiye';
let isciOn=(()=>{try{return localStorage.getItem('bv_blk')==='1'}catch(e){return false}})(),blkKey='';
const blkAct=()=>isciOn&&blkOpen();
const wqFee=()=>WQ.reduce((a,q)=>a+(q.fee||0),0),wqY=q=>q.k==='h'?(q.g?q.g.reduce((a,id)=>a+hY(S.objs.find(x=>x.id===id)),0):hY(wqO(q))):q.k==='f'?q.fq:0;
const SVG_TR='<svg viewBox="0 0 24 24"><circle cx="7" cy="16" r="4"/><circle cx="18.5" cy="17.5" r="2.5"/><path d="M4 12V5h6l2 6h7.5v4M12 11H4M17 11V7.5"/></svg>',
 SVG_KY='<svg viewBox="0 0 24 24"><circle cx="9" cy="7.5" r="2.5"/><path d="M4 5.5h10M6.5 5.5c0-3.5 5-3.5 5 0M9 10.5v6M9 16.5l-3 5M9 16.5l3 5M5 13h8.5M18 3v18M18 3l3 2.5"/></svg>';
function blkToggle(){if(visit||!blkOpen())return;isciOn=!isciOn;try{localStorage.setItem('bv_blk',isciOn?'1':'0')}catch(e){}setBar();updBanner();toast(isciOn?blkAd()+' işbaşında: 2×2 tarlayı tek seferde hasat eder ya da eker. Kare başı '+BLK().ucret+' altın '+blkUc()+'.':blkAd()+' dinlenmeye çekildi')}
function blkBar(force){const b=$('#b-blok');if(!b)return;const k=[blkOpen(),blkAct(),S&&S.style].join();if(!force&&k===blkKey)return;blkKey=k;if(B.isci)B.isci.n=blkMod()?'Traktör':'Köylü kulübesi';
 b.hidden=!blkOpen();b.classList.toggle('on',blkAct());b.innerHTML=blkMod()?SVG_TR:SVG_KY;b.title=blkAd()+' — 2×2 tarlayı tek seferde hasat et ya da ek';b.setAttribute('aria-label',blkAd())}
function blkFields(o,k){const N=BLK().n,qd=new Set(WQ.flatMap(wqIds)),ok=f=>f&&f.t==='field'&&!qd.has(f.id)&&(k==='h'?cropStage(f)===3:!f.crop);let best=null;
 for(let dy=0;dy<N;dy++)for(let dx=0;dx<N;dx++){const x0=o.x-dx,y0=o.y-dy,l=[];for(let j=0;j<N;j++)for(let i=0;i<N;i++){const f=at(x0+i,y0+j);if(ok(f))l.push(f)}if(l.includes(o)&&(!best||l.length>best.l.length))best={x0,y0,l}}
 return best}
function enqBlok(o,k,sd){if(visit)return false;const bl=blkFields(o,k);if(!bl)return false;let l=bl.l;const fee=BLK().ucret,cr=k==='p'?CROPS[sd]:null;if(k==='p'&&(!cr||cr.lv>S.lv))return false;
 if(k==='h'){const r=WQ.reduce((a,q)=>a+wqY(q),0);while(l.length&&invTotal()+r+l.reduce((a,f)=>a+hY(f),0)>S.cap)l=l.slice(0,-1);if(!l.length){toast('Ambar dolu! Pazarda sat ya da genişlet');return false}}
 const fr=c=>(S.seeds||{})[c]||0,sq={};WQ.forEach(q=>{if(q.k==='p')sq[q.sd]=(sq[q.sd]||0)+(q.g?q.g.length:1)});
 const res=Object.keys(sq).reduce((a,c)=>a+Math.max(0,sq[c]-fr(c))*CROPS[c].c,0)+wqFee();let fl=k==='p'?Math.max(0,fr(sd)-(sq[sd]||0)):0,cost=0,m=0;
 for(const f of l){const c=fee+(k==='p'&&fl<=0?cr.c:0);if(S.coins-res-cost<c)break;cost+=c;if(k==='p'&&fl>0)fl--;m++}
 if(!m){toast('Yeterli altın yok ('+blkAd()+' '+blkUc()+': kare başı '+fee+' altın)');return false}l=l.slice(0,m);
 WQ.push({id:l[0].id,k,sd,g:l.map(f=>f.id),blk:{x:bl.x0,y:bl.y0},fee:fee*l.length,fq:0,ms:WQ_MS,st:WQ.length?0:T()});return true}
function doBlok(q){const fee=BLK().ucret;let n=0,xp=0,sc=0,fs=0;const tot={};
 for(const id of q.g){const f=S.objs.find(x=>x.id===id);if(!f)continue;const fr=(S.seeds||{})[q.sd]>0;if(S.coins<fee+(q.k==='p'&&!fr?CROPS[q.sd].c:0))break;
  if(q.k==='h'){const cp=f.crop,Y=hY(f);if(harvest(f,1)){n++;tot[cp]=(tot[cp]||0)+Y;xp+=CROPS[cp].xp}}else if(plantAt(f,q.sd,1)){n++;if(fr)fs++;else sc+=CROPS[q.sd].c}}
 if(!n)return false;const c=n*fee,N=BLK().n,m=iso(q.blk.x+N/2,q.blk.y+N/2);act(()=>{money(-c,blkAd()+' '+blkUc(),'coin');stat('blok',n)});srv({op:'isci',n});
 const L=Object.entries(tot).map(([k,v])=>['+'+v+' '+ITEMS[k].n,'#fff']);if(xp)L.push(['+'+xp+' XP','#8fd6ff']);if(sc)L.push(['-'+sc+' tohum','#ffc93c']);if(fs)L.push(['🎁 '+fs+' tohum','#7ed957']);L.push([(blkMod()?'⛽ ':'🧑‍🌾 ')+'-'+c,'#ffc93c']);
 L.forEach(([t,col],j)=>floatTxt(m[0],m[1]-34-j*18,t,col));hud();return true}
/* tarlanın üstünden geçen makine: yılan yolu, ilk iş için ilerleme */
function blkPath(x0,y0,N){const p=[];for(let j=0;j<N;j++)for(let i=0;i<N;i++){const ii=j%2?N-1-i:i;p.push([x0+ii+.5,y0+j+.5])}return p}
function drawBlok(q,i,t){const N=BLK().n,d=dia(q.blk.x,q.blk.y,N,N),c=iso(q.blk.x+N/2,q.blk.y+N/2);
 g.save();g.beginPath();g.moveTo(d[0][0],d[0][1]);for(let k=1;k<4;k++)g.lineTo(d[k][0],d[k][1]);g.closePath();g.fillStyle=i?'rgba(255,233,140,.16)':'rgba(255,233,140,.28)';g.fill();g.setLineDash([6,5]);g.lineWidth=2;g.strokeStyle='#ffe27a';g.stroke();g.restore();
 if(i){circ(c[0],c[1]-26,10,'rgba(255,244,218,.95)','#6e4122',2);g.fillStyle='#6e4122';g.font='800 12px "Baloo 2",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(i+1,c[0],c[1]-25);g.textBaseline='alphabetic';return}
 const u=Math.min(1,Math.max(0,(t-q.st)/(q.ms||WQ_MS))),P=blkPath(q.blk.x,q.blk.y,N),L=(P.length-1)*u,a=Math.min(P.length-2,Math.floor(L)),f=L-a,A=P[a],B2=P[a+1],
  wx=A[0]+(B2[0]-A[0])*f,wy=A[1]+(B2[1]-A[1])*f,s=iso(wx,wy),dir=(B2[0]-A[0])-(B2[1]-A[1])>=0?1:-1;
 drawMach(blkMod(),s[0],s[1]+4,dir,t);pbar(c[0],c[1]-62,u)}
/* tr: 1 traktör, 0 köylü. (x,y) alt orta nokta, dir: 1 sağa, -1 sola bakar */
function drawMach(tr,x,y,dir,t){const k=tr?'isci.modern':'is_koylu';g.save();g.translate(x,y);g.scale(dir,1);
 if(SPR[k]){if(t)g.translate(0,tr?Math.sin(t/45)*.6:-Math.abs(Math.sin(t/80))*1.6);spr(k,0,4,tr?58:30);g.restore();return}
 ell(0,1,tr?21:11,tr?6:4,0,'rgba(40,25,10,.22)');
 if(tr){const b=t?Math.sin(t/45)*.6:0;g.translate(0,b);
  rr(-4,-21,22,13,3,'#2f9a52','#1d5e33',1.5);rr(-17,-34,15,22,3,'#2f9a52','#1d5e33',1.5);rr(-15,-32,11,10,2,'#c9ecff','#1d5e33',1);rr(14,-15,5,4,1,'#ffe27a');rr(9,-31,3,11,1,'#565656');
  circ(-10,-9,9.5,'#2b2b2b','#151515',1.5);circ(-10,-9,4,'#f2c230');circ(12,-5.5,5.5,'#2b2b2b','#151515',1.5);circ(12,-5.5,2.4,'#f2c230');
  if(t)for(let k=0;k<3;k++){const v=((t/700)+k/3)%1;g.globalAlpha=.55*(1-v);circ(10.5+v*4,-33-v*16,2.5+v*4,'#d9d9d9');g.globalAlpha=1}}
 else{const w=t?Math.sin(t/80):0,bob=t?Math.abs(Math.sin(t/80))*1.6:0;g.translate(0,-bob);
  g.lineCap='round';g.strokeStyle='#4a3020';g.lineWidth=3;g.beginPath();g.moveTo(-2,-11);g.lineTo(-2-w*3,0);g.moveTo(2,-11);g.lineTo(2+w*3,0);g.stroke();
  rr(-6,-23,12,13,4,'#f3ead2','#6e4122',1.3);rr(-6,-17,12,3,1,'#8a5a2b');circ(0,-27,4.5,'#f1c27d','#a0703f',1);
  ell(0,-30,9,2.6,0,'#e8c35a','#9a7a2a',1);ell(0,-32,4.5,3.5,0,'#e8c35a','#9a7a2a',1);
  g.strokeStyle='#7a4f24';g.lineWidth=2;g.beginPath();g.moveTo(5,-21);g.lineTo(11+w*2,-4);g.stroke();g.strokeStyle='#8c8c8c';g.lineWidth=3;g.beginPath();g.moveTo(9+w*2,-3);g.lineTo(14+w*2,-4);g.stroke();g.lineCap='butt'}
 g.restore()}
/* İş sırası (FarmVille havası): ekme, hasat ve meyve toplama sıraya girer, her biri 1 saniye sürer */
/* Küçük hayvanlar (tavuk, ördek...): bir dokunuş o karedeki bütün hazır hayvanları toplar, 4 saniye sürer */
const WQ=[],WQ_MS=1000,WQ_GMS=4000,wqO=q=>S.objs.find(x=>x.id===q.id),wqIds=q=>q.g||[q.id];
function enq(o,k,sd){if(visit||WQ.some(q=>wqIds(q).includes(o.id)))return false;
 let grp=null;if(k==='f'&&MINI(o.t)){grp=[o,...minisAt(o.x,o.y,o)].filter(m=>TREE(m)&&treeStage(m)===3&&!WQ.some(q=>wqIds(q).includes(m.id)));if(!grp.length)return false}
 if(k==='p'){const cr=CROPS[sd];if(!cr||cr.lv>S.lv)return false;const sq={};WQ.forEach(q=>{if(q.k==='p')sq[q.sd]=(sq[q.sd]||0)+(q.g?q.g.length:1)});const fr=c=>(S.seeds||{})[c]||0;
  if(fr(sd)-(sq[sd]||0)<=0){const res=Object.keys(sq).reduce((a,c)=>a+Math.max(0,sq[c]-fr(c))*CROPS[c].c,0)+wqFee();if(S.coins-res<cr.c){toast('Yeterli altın yok');return false}}}
 else{const Y=k==='h'?hY(o):grp?grp.reduce((a,m)=>a+(B[m.t].fq||1),0):(B[o.t].fq||1),res=WQ.reduce((a,q)=>a+wqY(q),0);if(invTotal()+res+Y>S.cap){toast('Ambar dolu! Pazarda sat ya da genişlet');return false}}
 const q={id:o.id,k,sd,fq:B[o.t].fq||1,st:WQ.length?0:T()};if(grp){q.g=grp.map(m=>m.id);q.fq=grp.reduce((a,m)=>a+(B[m.t].fq||1),0);q.ms=WQ_GMS}WQ.push(q);return true}
function tickWQ(t){if(visit||!WQ.length)return;const q=WQ[0],o=wqO(q);if(!o){WQ.shift();if(WQ.length)WQ[0].st=t;return}
 if(t-q.st<(q.ms||WQ_MS))return;WQ.shift();
 const ok=q.blk?doBlok(q):q.g?pickGroup(q):q.k==='h'?harvest(o):q.k==='f'?pickFruit(o):plantAt(o,q.sd);if(ok)save();if(WQ.length)WQ[0].st=t}
function pickGroup(q){const tot={};let xp=0,c=null;for(const id of q.g){const m=S.objs.find(x=>x.id===id);if(!m||!pickFruit(m,1))continue;const b=B[m.t];tot[b.fruit]=(tot[b.fruit]||0)+(b.fq||1);xp+=b.fxp||0;c=c||iso(m.x+.5,m.y+.5)}
 if(!c)return false;Object.entries(tot).forEach(([i,n],j)=>floatTxt(c[0],c[1]-50-j*18,'+'+n+' '+ITEMS[i].n,'#fff'));if(xp)floatTxt(c[0],c[1]-50-Object.keys(tot).length*18,'+'+xp+' XP','#8fd6ff');return true}
function drawWQ(t){if(visit)return;WQ.forEach((q,i)=>{const o=wqO(q);if(!o)return;if(q.blk)return drawBlok(q,i,t);const tr=TREE(o),c=iso(o.x+.5,o.y+.5),y=c[1]-(tr?70:26);
  if(!i)pbar(c[0],y,(t-q.st)/(q.ms||WQ_MS));else{circ(c[0],y,10,'rgba(255,244,218,.95)','#6e4122',2);g.fillStyle='#6e4122';g.font='800 12px "Baloo 2",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(i+1,c[0],y+1);g.textBaseline='alphabetic'}})}
function applyPaint(px,py,kind){const[tx,ty]=tileAt(px,py);const o=at(tx,ty);if(TREE(o)){if(kind==='harvest'&&treeStage(o)===3)enq(o,'f');return}if(!o||o.t!=='field')return;
 if(kind==='harvest'&&cropStage(o)===3)blkAct()?enqBlok(o,'h'):enq(o,'h');else if(kind==='plant'&&seed&&!o.crop)blkAct()?enqBlok(o,'p',seed):enq(o,'p',seed)}

const ptrs=new Map();let drag=null,pinch=null;
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);ptrs.set(e.pointerId,[e.clientX,e.clientY]);
 if(ptrs.size===2){const[p,q]=[...ptrs.values()];pinch={d:Math.hypot(p[0]-q[0],p[1]-q[1]),z,m:[(p[0]+q[0])/2,(p[1]+q[1])/2]};drag=null;return}
 let paint=null;if(!visit&&!place&&mode==='normal'){const[tx,ty]=tileAt(e.clientX,e.clientY);const o=at(tx,ty);if(o&&o.t==='field'){if(cropStage(o)===3)paint='harvest';else if(!o.crop&&seed)paint='plant'}else if(TREE(o)&&treeStage(o)===3)paint='harvest'}
 drag={sx:e.clientX,sy:e.clientY,lx:e.clientX,ly:e.clientY,moved:false,paint,did:false,fence:place&&place.kind==='fence'?{v0:vertexAt(e.clientX,e.clientY),list:[]}:null};
 if(paint)applyPaint(e.clientX,e.clientY,paint)});
cv.addEventListener('pointerleave',()=>{tipObj=null});
cv.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'||place){hover=tileAt(e.clientX,e.clientY);hoverPt=[e.clientX,e.clientY]}
 if(e.pointerType==='mouse'&&!place&&!(drag&&drag.moved)&&mode==='normal'){const o=pick(e.clientX,e.clientY);tipObj=o&&((o.t==='field'&&o.crop)||TREE(o))?o:null;tipPt=[e.clientX,e.clientY]}else tipObj=null;
 if(!ptrs.has(e.pointerId))return;ptrs.set(e.pointerId,[e.clientX,e.clientY]);
 if(pinch&&ptrs.size===2){const[p,q]=[...ptrs.values()];const d=Math.hypot(p[0]-q[0],p[1]-q[1]);const m=[(p[0]+q[0])/2,(p[1]+q[1])/2];camX+=m[0]-pinch.m[0];camY+=m[1]-pinch.m[1];pinch.m=m;zoomAt(m[0],m[1],(pinch.z*d/pinch.d)/z);return}
 if(!drag)return;if(!drag.moved&&Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)>7)drag.moved=true;
 if(drag.moved){if(drag.fence)drag.fence.list=lineEdges(drag.fence.v0,vertexAt(e.clientX,e.clientY));else if(drag.paint)applyPaint(e.clientX,e.clientY,drag.paint);else{camX+=e.clientX-drag.lx;camY+=e.clientY-drag.ly;clampCam();cv.style.cursor='grabbing'}}
 drag.lx=e.clientX;drag.ly=e.clientY});
function endPtr(e){ptrs.delete(e.pointerId);cv.style.cursor='';if(ptrs.size<2)pinch=null;if(drag&&e.type==='pointerup'){if(drag.fence&&drag.moved){if(drag.fence.list.length)placeLine(drag.fence.list)}else if(drag.did)save();else if(!drag.moved){swallowT=performance.now()+600;tap(e.clientX,e.clientY)}}drag=null}
cv.addEventListener('pointerup',endPtr);
/* Dokunmatikte tarlaya/binaya dokununca açılan pencere, aynı dokunuşun ardından gelen "click" ile hemen kapanmasın (ya da içindeki düğmeye basılmasın) */
let swallowT=0;document.addEventListener('click',e=>{if(!swallowT)return;const t=swallowT;swallowT=0;if(e.target!==cv&&performance.now()<t){e.stopPropagation();e.preventDefault()}},true);cv.addEventListener('pointercancel',endPtr);
cv.addEventListener('wheel',e=>{e.preventDefault();zoomAt(e.clientX,e.clientY,e.deltaY<0?1.12:1/1.12)},{passive:false});
$('#zin').onclick=()=>zoomAt(vw/2,vh/2,1.25);$('#zout').onclick=()=>zoomAt(vw/2,vh/2,.8);
/* Telefon uygulaması: Android geri tuşu önce pencereyi, sonra sekmeyi, ziyareti ve aracı kapatır; en sonda uygulamayı arka plana alır */
{const CapApp=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.App;if(CapApp)CapApp.addListener('backButton',()=>{
 if(sheet){const was=sheet;closeSheet();if(sheet!==was)return}
 else if(tab!=='ciftlik')return showTab('ciftlik');
 else if(visit)return endVisit();
 else if(place||seed||mode!=='normal'){place=null;seed=null;mode='normal';updBanner();setBar();return}
 CapApp.minimizeApp()})}
addEventListener('keydown',e=>{if(e.key==='Escape'){if(sheet)closeSheet();else if(visit)endVisit();else{place=null;seed=null;mode='normal';updBanner();setBar()}}});

/* ---------- arayüz ---------- */
/* ekimden çürümeye kadar geçen süre: büyüme + taze kalma payı */
/* Tohum kartı simgeleri: ⏱ yetişme, 🥀 ekimden çürümeye, 🏷 ambar değeri */
const seedChips=k=>{const c=CROPS[k];return`<div class="chips"><span title="Yetişme süresi">⏱ ${fmt(c.t)}</span><span class="rt" title="Ekimden bu kadar sonra çürür">🥀 ${fmt(c.t+(c.rot||c.t))}</span><span title="Ambar değeri">🏷 ${ITEMS[k].p}</span></div>`};
const SEEDLEG='<p class="leg">⏱ yetişme · 🥀 ekimden sonra çürüme · 🏷 ambar değeri</p>';
const rotTxt=c=>`<small class="crt">Ekimden ${fmt(c.t+(c.rot||c.t))} sonra çürür</small>`;
function fmt(s){s=Math.max(0,Math.round(s));const d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60),r=s%60;
 if(d)return d+'g'+(h?' '+h+'sa':'');if(h)return h+'sa'+(m?' '+m+'dk':'');return m?(m+'dk'+(r?' '+r+'sn':'')):r+'sn'}
/* Ekin üstüne gelince küçük süre balonu (fare). Dokunmatikte dokunma mesajı aynı bilgiyi verir. */
let tipObj=null,tipPt=null;const tipEl=$('#tip');
function cropInfo(o){if(TREE(o)){const b=B[o.t],st=treeStage(o),g=ftMs(o),e=now()-o.pt,n=b.n;
  const fn=b.an||b.pet?ITEMS[b.fruit].n:'Meyve';if(st===3)return{n,t:b.an||b.pet?fn+' hazır, dokun topla':'Meyve toplamaya hazır',c:'ripe',p:1};
  return{n,t:fn+': '+fmt((g-e)/1000)+' kaldı',c:'',p:Math.max(0,Math.min(1,e/g))}}
 const cr=CROPS[o.crop],st=cropStage(o),g=cr.t*1000,e=now()-o.pt,n=ITEMS[o.crop].n;
 if(st===4)return{n,t:visit?'Çürüdü — dokun, canlandır':'Çürüdü',c:'rot',p:1};
 const bt=o.b?' · ✨ Bereketli: +'+BOOST()+' ürün':'';
 if(st===3)return{n,t:'Hasada hazır · '+(o.rv?'kurtarıldı, artık çürümez':fmt((g+rotMs(o.crop)-e)/1000)+' sonra çürür')+bt,c:'ripe',p:1};
 return{n,t:fmt((g-e)/1000)+' kaldı'+(bt||(visit&&!visitRot()?' · dokun, bereket kat':'')),c:'',p:Math.max(0,Math.min(1,e/g))}}
function updTip(){if(!tipObj||!tipPt||tab!=='ciftlik'||sheet||(!tipObj.crop&&!TREE(tipObj))||!S.objs.includes(tipObj)){if(!tipEl.hidden)tipEl.hidden=true;return}
 const i=cropInfo(tipObj);const k=i.n+'|'+i.t+'|'+i.c+'|'+Math.round(i.p*100);if(tipEl.dataset.k!==k){tipEl.dataset.k=k;tipEl.className='tip '+i.c;
  tipEl.innerHTML=`<b>${esc(i.n)}</b><span>${esc(i.t)}</span>${i.c?'':`<i><u style="width:${Math.round(i.p*100)}%"></u></i>`}`}
 tipEl.hidden=false;const r=tipEl.getBoundingClientRect();let x=tipPt[0]+14,y=tipPt[1]-r.height-12;if(x+r.width>vw-6)x=tipPt[0]-r.width-14;if(y<6)y=tipPt[1]+18;tipEl.style.transform=`translate(${x}px,${y}px)`}
let tt;function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),2000)}
function hud(){blkBar();$('#lvn').textContent=S.lv;$('#xpi').style.width=Math.min(100,S.xp/need(S.lv)*100)+'%';$('#xpt').textContent=S.xp+'/'+need(S.lv)+' XP';
 $('#coins').textContent=S.coins.toLocaleString('tr-TR');$('#bvs').textContent=(S.bv||0).toLocaleString('tr-TR');const it=invTotal();$('#stor').textContent=it+'/'+S.cap;$('#stor').style.color=it>=S.cap?'#d9443b':'';
 const r=S.orders.filter(canDeliver).length,d=$('#orddot');d.textContent=r;d.style.display=r?'grid':'none';
 const kb=$('#b-kervan');if(kb){kb.hidden=!KV()||S.lv<KV().lv;const n=kvReady(),kd=$('#kvdot');kd.textContent=n;kd.style.display=n?'grid':'none'}whBtn()}
const fsd=k=>(S.seeds||{})[k]||0;
function curSeed(){const k=S.lastSeed;return k&&CROPS[k]&&CROPS[k].lv<=S.lv?k:'bugday'}
function setBar(){const pm=place&&(place.kind==='move'||place.kind==='fencemove');$('#b-hand').classList.toggle('on',!seed&&mode==='normal'&&!pm);$('#b-move').classList.toggle('on',mode==='move'||pm);$('#b-del').classList.toggle('on',mode==='del');$('#b-rot').classList.toggle('on',mode==='rot');$('#b-seed').classList.toggle('on',!!seed);
 const k=seed||curSeed();$('#seedimg').src=iconURL[k];blkBar(1)}
$('#coinimg').src=iconURL.coin;$('#bvimg').src=iconURL.bv;$('#stimg').src=iconURL.box;
$('#bnrep').onclick=()=>{if(!visit)return;repT={kind:'ciftlik_adi',target:visit.uid,name:(fcache[visit.uid]&&fcache[visit.uid].name)||visit.name};openSheet('sikayet','Şikâyet et')};
$('#bnx').onclick=()=>{if(visit)return endVisit();if(!place&&!seed&&mode==='normal'&&blkAct()){isciOn=false;try{localStorage.setItem('bv_blk','0')}catch(e){}}place=null;seed=null;mode='normal';updBanner();setBar();save()};
$('#lvpill').onclick=()=>{if(!visit)openSheet('syolu','Seviye yolu')};$('#lvpill').style.cursor='pointer';$('#b-market').onclick=()=>openMarket();$('#b-ambar').onclick=()=>openStore();$('#b-ord').onclick=()=>openOrders();$('#b-pazar').onclick=()=>openPazar();$('#b-kol').onclick=()=>openSheet('kol','Koleksiyonlar');$('#b-kervan').onclick=()=>openKervan();$('#b-cark').onclick=()=>{if(!visit)openCark()};$('#stpill').onclick=()=>openStore();$('#helpb').onclick=()=>openHelp();
$('#b-hand').onclick=()=>{place=null;seed=null;mode='normal';updBanner();setBar()};
$('#b-move').onclick=()=>{place=null;seed=null;mode='move';updBanner();setBar()};
$('#b-del').onclick=()=>{place=null;seed=null;mode='del';updBanner();setBar()};
$('#b-oto').onclick=()=>{if(!visit)openOto()};$('#b-blok').onclick=()=>blkToggle();$('#b-gift').onclick=()=>{if(!visit)openGifts()};$('#b-ach').onclick=()=>{if(!visit)openAch()};
{const TB=$('.tools');TB.classList.add('mini');
 TB.addEventListener('click',e=>{if(!e.target.closest('button'))return;if(TB.classList.contains('mini')){e.stopImmediatePropagation();e.preventDefault();TB.classList.remove('mini');return}setTimeout(()=>TB.classList.add('mini'),0)},true);
 document.addEventListener('pointerdown',e=>{if(!TB.contains(e.target))TB.classList.add('mini')},true)}
$('#b-rot').onclick=()=>{place=null;seed=null;mode='rot';updBanner();setBar()};
$('#b-seed').onclick=()=>{if(seed)return openSeeds(null);place=null;mode='normal';seed=curSeed();updBanner();setBar()};

/* Market yalnızca açık olanları ve bir üst seviyede açılacakları gösterir; daha ilerisi gizli */
const mkVis=lv=>(lv||0)<=S.lv+1;
/* sayıya Türkçe bulunma eki: 3'te, 6'da, 10'da, 40'ta */
const lvDe=n=>{n=+n;const o=n%10,t=n%100-o;const e=o?['','de','de','te','te','te','da','de','de','da'][o]:n%100===0?'de':['','da','de','da','ta','de','ta','te','de','da'][t/10];return n+"'"+e};
let mtab='farm',askCb=null,curB=null,seedFor=null;
function openSheet(kind,title,tabs){$('.sh-h [data-a=close]').hidden=false;sheet=kind;$('#shT').textContent=title;const tb=$('#shTabs');tb.hidden=!tabs;tb.classList.toggle('ico',kind==='market');if(tabs)tb.innerHTML=tabs;$('#veil').classList.add('show');renderSheet()}
function closeSheet(force){if(!force&&((sheet==='yol'&&needStyle())||(sheet==='kayit'&&!S.auth)||(RM&&!Account.signedIn()&&sheet&&sheet!=='help')||((sheet==='giris'||sheet==='kurtar')&&locked)))return;sheet=null;$('#veil').classList.remove('show')}
$('#veil').addEventListener('click',e=>{if(e.target.id==='veil')closeSheet()});
function renderSheet(){if(!sheet)return;const el=$('#shB');let h='';
 if(sheet==='market'){if(mtab==='ev'&&!evOn())mtab='farm';/* Sekmeler simgeyle: her bölümün kendi nesnesinden bir resim; bölümün adı başlıkta yazar */
  const MT=[...(evOn()?[['ev','Etkinlik']]:[]),['farm','Tarla'],['bld','Binalar'],['tree','Ağaçlar'],['animal','Hayvanlar'],['dec','Süsler'],['land','Arazi']];
  const mtIc=k=>{const f=c=>Object.keys(B).filter(x=>B[x].cat===c&&!B[x].bvc&&!B[x].wild).sort((a,b)=>(B[a].lv||0)-(B[b].lv||0))[0];
   const t=k==='ev'?(((EV()||{}).pool||[]).map(p=>p.t).find(x=>x&&B[x]))||'heykel':k==='farm'?'field':k==='land'?'cit':k==='bld'?(B.ambar?'ambar':f('bld')):k==='animal'?(B.tavuk?'tavuk':f('animal')):k==='dec'?(B.kuyu?'kuyu':B.cicek?'cicek':f('dec')):k==='tree'?(B.ag_elma?'ag_elma':f('tree')):f(k);return t&&B[t]?pvURL(t):iconURL.box};
  $('#shTabs').innerHTML=MT.map(([k,n])=>`<button data-a="tab" data-k="${k}" class="${mtab===k?'on':''}" title="${n}" aria-label="${n}"><img src="${mtIc(k)}" alt=""></button>`).join('');
  $('#shT').textContent='Market · '+((MT.find(x=>x[0]===mtab)||[0,''])[1]);
  if(mtab==='land'){const nx=EXP.find(e=>e.s>S.size);h+=`<p class="sub">Arazin şu an ${S.size}×${S.size}. Her genişletme çiftliğin çevresine 1 karelik yeni bir şerit ekler.${nx&&!mkVis(nx.lv)?` Sonraki genişletme Seviye ${lvDe(nx.lv)} açılır.`:''}</p>`;
   h+=`<div class="grid">${EXP.filter(e=>e.s<=S.size||mkVis(e.lv)).map(e=>{const own=e.s<=S.size,isN=nx===e,lock=e.lv>S.lv;return`<div class="card ${lock&&!own?'lock':''}"><img class="pv" src="${iconURL.box}" alt=""><h3>${e.s}×${e.s}</h3><small>${own?'Satın alındı':'Seviye '+e.lv}</small>${own?'':`<span class="price">${img('coin')}${e.c.toLocaleString('tr-TR')}</span><button class="btn y" data-a="exp" ${!isN||lock||S.coins<e.c?'disabled':''}>${lock?'Kilitli':isN?'Genişlet':'Sırada değil'}</button>`}</div>`}).join('')}</div>`;
   h+=`<p class="sub" style="margin-top:14px">Ambar kapasitesi: ${S.cap}</p><div class="grid"><div class="card"><img class="pv" src="${prev.ambar}" alt=""><h3>Ambarı büyüt</h3><small>+${E.capStep} kapasite</small><span class="price">${img('coin')}${upCost(S.ups)}</span><button class="btn y" data-a="upst" ${S.coins<upCost(S.ups)?'disabled':''}>Büyüt</button></div></div>`}
  else{const kok=k=>{const m=k.replace(/_[a-z]+$/,'');return B[k].bvc&&m!==k&&B[m]?m:k},evPool=new Set(((EV()||{}).pool||[]).map(p=>p.t).filter(Boolean)),list=Object.keys(B).filter(k=>B[k].cat===mtab&&mkVis(B[k].lv)&&(mtab!=='ev'||B[k].bvc&&evPool.has(k))).sort((a,b)=>(mtab==='ev'?B[a].bvc-B[b].bvc:0)||(B[a].lv||0)-(B[b].lv||0)||kok(a).localeCompare(kok(b))||(B[a].bvc||0)-(B[b].bvc||0));
   if(!list.length){const nl=Math.min(...Object.keys(B).filter(k=>B[k].cat===mtab).map(k=>B[k].lv||0));h+=`<p class="sub">${isFinite(nl)?'Bu bölümdeki ilk yapı Seviye '+lvDe(nl)+" açılır. Market, açık olanları ve bir üst seviyede açılacakları gösterir.":'Bu bölümde henüz bir şey yok.'}</p>`}h+=mtab==='ev'?`<p class="sub">${esc(EV().n)} nesneleri yalnızca etkinlik süresince satılır. Son gün: ${EV().to.split('-').reverse().join('.')}. Aldığın her nesne koleksiyon albümüne de çıkartma olarak eklenir.</p>`:'';h+=mtab==='tree'&&S.lv>=treeFrom()?`<p class="sub">Ağaç hakkın: ${S.objs.filter(o=>B[o.t]&&B[o.t].cat==='tree').length} / ${treeLim(S.lv)}. Her seviyede 1 ağaç hakkı daha kazanırsın. Ağaçlar ömür boyu kalır; meyveler çürümez, toplayana kadar bekler.</p>`:'';h+=mtab==='farm'?`<p class="sub">Tarla sayısı seviyene göre sınırlıdır: şu an en fazla ${maxFields(S.lv)}${nextFieldLv()?` · Seviye ${lvDe(nextFieldLv())} +${maxFields(nextFieldLv())-maxFields(S.lv)} tarla hakkı daha`:''}.</p>`:'';
   h+=`<div class="grid">${list.map(k=>{const b=B[k],bi=buyInfo(k),lock=b.lv>S.lv,full=bi.n>=bi.lim;return`<div class="card ${lock?'lock':''}"><img class="pv" src="${prev[k]}" alt=""><h3>${b.n}</h3><small>${lock?'Seviye '+b.lv:b.d||(b.xp?'+'+b.xp+' XP':'Süs')}</small><span class="price">${bi.bv?img('bv')+bi.bv:img('coin')+bi.c}</span>${bi.lim<99?`<small>${bi.n}/${bi.lim}</small>`:''}<button class="btn" data-a="buy" data-k="${k}" ${lock||full||S.coins<bi.c||(S.bv||0)<(bi.bv||0)?'disabled':''}>${lock?'Kilitli':full?'Sınırda':'Al'}</button></div>`}).join('')}</div>`;
   if(mtab==='farm'){h+=`<p class="sub" style="margin-top:14px">Tohumlar — boş tarlaya dokunarak ekilir</p>${SEEDLEG}<div class="grid">${Object.keys(CROPS).filter(k=>mkVis(CROPS[k].lv)).map(k=>{const c=CROPS[k];return`<div class="card ${c.lv>S.lv?'lock':''}">${img(k,'pv')}<h3>${ITEMS[k].n}</h3>${c.lv>S.lv?`<small>Seviye ${c.lv}</small>`:seedChips(k)}<span class="price">${img('coin')}${c.c}</span></div>`}).join('')}</div>`}}}
 else if(sheet==='store'){const it=invTotal();h+=`<div class="cap"><i style="width:${Math.min(100,it/S.cap*100)}%"></i></div><p class="sub">${it} / ${S.cap} dolu · <button class="btn y" data-a="upst" ${S.coins<upCost(S.ups)?'disabled':''}>Büyüt (+${E.capStep}) · ${upCost(S.ups)} altın</button></p>`;
  const ks=Object.keys(S.inv).filter(k=>S.inv[k]>0);if(!ks.length)h+='<p>Ambar boş. Tarlalarını hasat et!</p>';
  h+=ks.map(k=>`<div class="row">${img(k,'ic')}<div class="nm">${ITEMS[k].n} ×${S.inv[k]}<small>Değeri ${ITEMS[k].p} · pazarda en az ${mkFloor(k)} altın</small></div><button class="btn y" data-a="mksell" data-k="${k}">Pazarda sat</button></div>`).join('');
  h+=`<p class="sub" style="margin-top:12px">Ambardan doğrudan satış yok: ürünlerini Pazar yerinde başka oyunculara satarsın, siparişlere de teslim edebilirsin.</p>`}
 else if(sheet==='pazar')h+=pazarHTML();
 else if(sheet==='orders'){h+=`<p class="sub">Siparişleri teslim et, altın ve XP kazan. Beğenmediğini değiştir. Teslim ettiğin ya da değiştirdiğin siparişin yerine, ödülü kadar süre sonra yenisi gelir.</p><div class="orders">${S.orders.map((od,k)=>{if(!od||!od.i)return`<div class="ord wait"><div class="wt">Yeni sipariş geliyor</div><div class="cd" data-w="${od&&od.w||0}">${fmt(((od&&od.w||0)-now())/1000)}</div></div>`;const ok=canDeliver(od);return`<div class="ord ${ok?'ok':''}"><div class="its">${Object.keys(od.i).map(i=>`<span class="req ${haveR(i)<od.i[i]?'no':''}" title="${ITEMS[i].n}${readyN(i)?' — '+readyN(i)+' tanesi binada hazır':''}">${img(i)}${haveR(i)}/${od.i[i]}</span>`).join('')}</div><div class="rw"><span class="price">${img('coin')}${od.c}</span><span class="price">${img('xp')}${od.xp}</span></div><div class="act"><button class="btn" data-a="deliver" data-k="${k}" ${ok?'':'disabled'}>Teslim et</button><button class="btn g" data-a="trash" data-k="${k}" aria-label="Siparişi değiştir">Değiştir</button></div></div>`}).join('')}</div>`}
 else if(sheet==='kervan'){h+=kervanHTML()}
 else if(sheet==='cark'){h+=carkHTML()}
 else if(sheet==='gifts'){h+=giftsHTML()}
 else if(sheet==='ach'){h+=achHTML()}
 else if(sheet==='oto'){h+=otoHTML();otoSig=otoSign()}
 else if(sheet==='house'){h+=houseHTML();el.innerHTML=h;renderQueue();return}
 else if(sheet==='hsec'){h+=hsecHTML()}
 else if(sheet==='bld'){const o=curB,b=B[o.t];h+=`<p class="sub">${b.d}. En fazla 3 iş sıraya alınır.</p><div class="q" id="qq"></div>`;
  h+=b.R_.map((r,i)=>{const lock=r.lv>S.lv,ok=!lock&&Object.keys(r.i).every(k=>have(k)>=r.i[k]);return`<div class="row" style="${lock?'opacity:.55':''}">${img(r.o,'ic')}<div class="nm">${ITEMS[r.o].n}${r.q>1?' ×'+r.q:''}<small>${lock?'Seviye '+r.lv:fmt(r.t)+' · +'+r.xp+' XP'}</small></div><div>${Object.keys(r.i).map(k=>`<span class="req ${have(k)<r.i[k]?'no':''}" title="${ITEMS[k].n}">${img(k)}${have(k)}/${r.i[k]}</span>`).join('')}</div><button class="btn" data-a="make" data-k="${i}" ${ok?'':'disabled'}>Üret</button></div>`}).join('');
  el.innerHTML=h;renderQueue();return}
 else if(sheet==='seeds'){h+=`<p class="sub">Bir tohum seç. Ekim modunda boş tarlalara dokunarak ya da parmağını sürükleyerek ekersin; alt bardaki tohum düğmesine tekrar basınca tohum değişir.</p><p class="leg">⏱ yetişme · 🥀 ekimden sonra çürüme · 🧺 hasat adedi · ⭐ XP</p><div class="grid">${Object.keys(CROPS).map(k=>{const c=CROPS[k],lock=c.lv>S.lv;return`<div class="card ${lock?'lock':''}">${img(k,'pv')}<h3>${ITEMS[k].n}</h3>${lock?`<small>Seviye ${c.lv}</small>`:`<div class="chips"><span title="Yetişme süresi">⏱ ${fmt(c.t)}</span><span class="rt" title="Ekimden bu kadar sonra çürür">🥀 ${fmt(c.t+(c.rot||c.t))}</span><span title="Hasatta çıkan adet">🧺 ${E.harvestYield}</span><span title="Hasat XP">⭐ ${c.xp}</span></div>`}${fsd(k)?`<span class="price fsd">🎁 ×${fsd(k)} bedava</span>`:`<span class="price">${img('coin')}${c.c}</span>`}<button class="btn" data-a="seed" data-k="${k}" ${lock||(S.coins<c.c&&!fsd(k))?'disabled':''}>Ek</button></div>`}).join('')}</div>`}
 else if(sheet==='kayit'){
  if(regStep===1){const d=regData||{};const cur=d.nick||S.nick||{a:NICK_A[Math.random()*NICK_A.length|0],b:NICK_B[Math.random()*NICK_B.length|0]};
   h+=`<div class="warn"><b>Gerçek adını ve soyadını yazma.</b> Bu oyun seni tanımlayan hiçbir bilgi istemez: gerçek ad, telefon, e-posta, adres, kimlik numarası ya da doğum tarihi sorulmaz ve saklanmaz.</div>
   <h3 class="st">1. Takma adın <small>Arkadaşların ve forum bunu görür</small></h3>${nickHTML(cur)}
   <h3 class="st">2. Çiftlik adın <small>Girişte bu adı kullanırsın</small></h3><input id="rfarm" class="inp wide" maxlength="20" placeholder="Örn. Kovan Çiftliği" value="${esc(d.farm||S.farm||'')}" autocomplete="off">
   <h3 class="st">3. Şifren <small>İstersen değiştir; sonra oyunun içinden de değiştirebilirsin</small></h3><div class="regrow"><input id="rpw" class="inp" maxlength="64" value="${esc(d.pw||Auth.suggestPassword())}" autocomplete="new-password"><button class="btn g" data-a="regpw">Başka öner</button></div>
   <div style="display:flex;justify-content:space-between;margin-top:14px">${RM?'<button class="btn g" data-a="regcancel">Girişe dön</button>':'<span></span>'}<button class="btn" data-a="regnext">Devam</button></div>`;el.innerHTML=h;regPrev();return}
  h+=`<h3 class="st">Kurtarma kelimelerin</h3><div class="words">${regData.words.map((w,i)=>`<span><small>${i+1}</small>${esc(w)}</span>`).join('')}</div>
   <div class="warn"><b>Bu 4 kelimeyi bir kâğıda yaz.</b> Şifreni unutursan hesabını yalnızca bu kelimelerle kurtarabilirsin. Kelimeler <b>değiştirilemez</b> ve bir daha gösterilmez. Hem şifreni hem bu kelimeleri kaybedersen hesabın kurtarılamaz.</div>
   <label class="chk"><input type="checkbox" id="rwok"> Kelimeleri bir yere yazdım.</label>
   <div style="display:flex;justify-content:space-between;gap:8px;margin-top:14px"><button class="btn g" data-a="regback">Geri</button><button class="btn" data-a="regdone">Kaydı tamamla</button></div>`}
 else if(sheet==='gkayit'){h+=`<p>Google hesabın doğrulandı. Bu Google hesabına bağlı bir çiftlik yok; şimdi yenisini kuralım. Daha önce çiftlik adı ve şifreyle oynadıysan <b>Vazgeç</b>'e bas, o çiftliğe gir ve <b>Ayarlar → Giriş yolları → Google hesabı → Bağla</b> ile Google'ı ona bağla.</p>
   <h3 class="st">1. Takma adın <small>Arkadaşların ve forum bunu görür</small></h3>${nickHTML(regData&&regData.nick||{a:NICK_A[Math.random()*NICK_A.length|0],b:NICK_B[Math.random()*NICK_B.length|0]})}
   <h3 class="st">2. Çiftlik adın</h3><input id="gfarm" class="inp wide" maxlength="20" placeholder="Örn. Kovan Çiftliği" autocomplete="off">
   <div style="display:flex;justify-content:space-between;margin-top:14px"><button class="btn g" data-a="gcancel">Vazgeç</button><button class="btn" data-a="gkayitdone">Çiftliği kur</button></div>`;el.innerHTML=h;regPrev();return}
 else if(sheet==='takma'){h+=nickHTML(S.nick||{a:NICK_A[0],b:NICK_B[0]})+`<div style="display:flex;justify-content:flex-end"><button class="btn" data-a="nicksave">Kaydet</button></div>`;el.innerHTML=h;regPrev();return}
 else if(sheet==='eposta'){h+=`<p>Çiftliğine bağladığın e-posta ve şifrenle gir.</p>
   <form data-f="elogin" class="authf"><label>E-posta<input id="eem" class="inp wide" type="email" maxlength="254" autocomplete="email" required value="${esc(eF&&eF.email||'')}"></label><label>Şifre<input id="epw" class="inp wide" type="password" maxlength="64" autocomplete="current-password" required></label>
   <label class="chk"><input type="checkbox" id="erem" checked> Bu cihazda beni hatırla</label>
   <div class="authb"><button class="btn g" type="button" data-a="eforgot">Şifremi unuttum</button><button class="btn" type="submit">Giriş yap</button></div></form>
   <div class="authb" style="margin-top:14px"><button class="btn g" data-a="tologin">Girişe dön</button><button class="btn y" data-a="enew">E-posta ile yeni çiftlik kur</button></div>
   <p class="note">E-posta adresin sunucuda açık hâliyle saklanmaz; yalnızca geri çevrilemeyen bir özeti tutulur. Adresini yalnızca sen yazdığında, doğrulama kodu göndermek için kullanırız.</p>`}
 else if(sheet==='ekod'&&eF){const P=eF.p;
  if(!eF.sent)h+=`<p>${P==='kurtar'?'Çiftliğine bağlı e-posta adresini yaz. Sana 6 haneli bir kod göndereceğiz, sonra yeni şifreni belirlersin.':P==='kayit'?'E-posta adresini yaz. Adresin senin olduğunu doğrulamak için 6 haneli bir kod göndereceğiz.':'Çiftliğine bağlamak istediğin e-posta adresini yaz. Doğrulamak için 6 haneli bir kod göndereceğiz.'}</p>
   <label class="lbl">E-posta<input id="eem" class="inp wide" type="email" maxlength="254" autocomplete="email" value="${esc(eF.email||'')}"></label>
   <div class="authb">${P==='bagla'?'<button class="btn g" data-a="close">Vazgeç</button>':'<button class="btn g" data-a="eopen">Geri</button>'}<button class="btn" data-a="esend">Kod gönder</button></div>`;
  else{h+=`<p><b>${esc(eF.email)}</b> adresine 6 haneli bir kod gönderdik. Birkaç dakikada gelmezse istenmeyen (spam) klasörüne bak. Kod 10 dakika geçerli.</p>
   <label class="lbl">Kod<input id="ecode" class="inp wide" inputmode="numeric" maxlength="7" autocomplete="one-time-code" placeholder="123456" value="${esc(eF.code||'')}"></label>`;
   if(P==='kurtar')h+=`<label class="lbl">Yeni şifre<input id="ep1" class="inp wide" type="password" maxlength="64" autocomplete="new-password"></label><label class="lbl">Yeni şifre (tekrar)<input id="ep2" class="inp wide" type="password" maxlength="64" autocomplete="new-password"></label>`;
   if(P==='kayit')h+=`<div class="warn"><b>Gerçek adını ve soyadını yazma.</b> Listeden seç ya da uydurma bir takma ad yaz.</div>
    <h3 class="st">Takma adın <small>Arkadaşların ve forum bunu görür</small></h3>${nickHTML(eF.nick||{a:NICK_A[Math.random()*NICK_A.length|0],b:NICK_B[Math.random()*NICK_B.length|0]})}
    <h3 class="st">Çiftlik adın</h3><input id="efarm" class="inp wide" maxlength="20" placeholder="Örn. Kovan Çiftliği" autocomplete="off" value="${esc(eF.farm||'')}">
    <h3 class="st">Şifren <small>E-postan ve bu şifreyle girersin</small></h3><input id="ep1" class="inp wide" type="password" maxlength="64" autocomplete="new-password"><input id="ep2" class="inp wide" type="password" maxlength="64" autocomplete="new-password" placeholder="Şifre (tekrar)" style="margin-top:6px">`;
   h+=`<div class="authb" style="flex-wrap:wrap"><button class="btn g" data-a="ereset">Adresi değiştir</button><button class="btn g" data-a="esend">Kodu tekrar gönder</button><button class="btn" data-a="edone">${P==='kurtar'?'Şifreyi yenile':P==='kayit'?'Çiftliği kur':'Doğrula ve bağla'}</button></div>`}
  el.innerHTML=h;if(P==='kayit'&&eF.sent)regPrev();return}
 else if(sheet==='giris'&&RM){h+=`<p>Çiftliğine giriş yap. İlk kez oynuyorsan yeni bir çiftlik kur.</p>
   ${Account.googleAvailable&&Account.googleAvailable()?`<button class="btn gbtn" data-a="gsignin"><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>Google ile giriş yap</button>`:''}${feat.eposta?`<button class="btn gbtn ebtn" data-a="eopen"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="3" fill="#4e9a2f"/><path d="M3 6l9 7 9-7" fill="none" stroke="#fff" stroke-width="2"/></svg>E-posta ile giriş yap</button>`:''}${feat.eposta||(Account.googleAvailable&&Account.googleAvailable())?'<div class="orline"><span>ya da çiftlik adınla</span></div>':''}
   ${(()=>{const l=farmsGet();return l.length?`<div class="fchips"><span class="sub">Bu cihazda girdiğin çiftlikler:</span>${l.map(f=>`<span class="fchip"><button type="button" class="btn g" data-a="fpick" data-k="${esc(f)}">${esc(f)}</button><button type="button" class="fx" data-a="fforget" data-k="${esc(f)}" aria-label="${esc(f)} listeden kaldır" title="Listeden kaldır">×</button></span>`).join('')}</div>`:''})()}
   <form data-f="login" class="authf"><label>Çiftlik adı<input id="lfarm" class="inp wide" maxlength="20" autocomplete="username" required value="${esc(farmsGet()[0]||'')}"></label><label>Şifre<input id="lpw" class="inp wide" type="password" maxlength="64" autocomplete="current-password" required></label>
   <label class="chk"><input type="checkbox" id="lrem" checked> Bu cihazda beni hatırla</label>
   <div class="authb"><button class="btn g" type="button" data-a="forgot">Şifremi unuttum</button><button class="btn" type="submit">Giriş yap</button></div></form>
   <div class="authb" style="margin-top:14px"><span class="sub">Hesabın yok mu?</span><button class="btn y" data-a="newfarm">Yeni çiftlik kur</button></div>`}
 else if(sheet==='giris'){h+=`<p>Hoş geldin, <b>${esc(myName())}</b>.</p><p class="sub">Çiftlik: <b>${esc(S.farm||'')}</b></p>
   <form data-f="login" class="authf"><label>Şifre<input id="lpw" class="inp wide" type="password" maxlength="64" autocomplete="current-password" required></label>
   <label class="chk"><input type="checkbox" id="lrem"> Bu cihazda beni hatırla</label>
   <div class="authb"><button class="btn g" type="button" data-a="forgot">Şifremi unuttum</button><button class="btn" type="submit">Giriş yap</button></div></form>`}
 else if(sheet==='kurtar'){h+=`<p>Kayıtta verdiğimiz 4 kurtarma kelimesini sırayla yaz, sonra yeni şifreni belirle.</p>
   <form data-f="recover" class="authf">${RM?'<label>Çiftlik adı<input id="kfarm" class="inp wide" maxlength="20" autocomplete="username" required value="'+esc(farmsGet()[0]||'')+'"></label>':''}<label>Kurtarma kelimeleri<input id="kw" class="inp wide" maxlength="120" placeholder="kalem köpek okyanus bulut" autocomplete="off" required></label>
   <label>Yeni şifre<input id="kp1" class="inp wide" type="password" maxlength="64" autocomplete="new-password" required></label><label>Yeni şifre (tekrar)<input id="kp2" class="inp wide" type="password" maxlength="64" autocomplete="new-password" required></label>
   <p class="sub">${RM&&feat.eposta?'Kelimelerin yoksa ama çiftliğine e-posta bağladıysan <button class="btn g" type="button" data-a="eforgot">E-postayla yenile</button>':'Kurtarma kelimelerini de kaybettiysen hesabın kurtarılamaz.'}</p>
   <div class="authb"><button class="btn g" type="button" data-a="tologin">Girişe dön</button><button class="btn" type="submit">Şifreyi yenile</button></div></form>`}
 else if(sheet==='sifre'){h+=`<form data-f="pwchange" class="authf"><label>Şu anki şifre<input id="sp0" class="inp wide" type="password" maxlength="64" autocomplete="current-password" required></label>
   <label>Yeni şifre<input id="sp1" class="inp wide" type="password" maxlength="64" autocomplete="new-password" required></label><label>Yeni şifre (tekrar)<input id="sp2" class="inp wide" type="password" maxlength="64" autocomplete="new-password" required></label>
   <div class="authb">${gStat&&gStat.linked&&Account.googleAvailable()?'<button class="btn g" type="button" data-a="gpw">Şu anki şifremi bilmiyorum, Google ile doğrula</button>':'<span></span>'}<button class="btn" type="submit">Şifreyi değiştir</button></div></form>`}
 else if(sheet==='sikayet'&&repT){h+=`<p>${repT.kind==='mesaj'?'Bu mesajı':'<b>'+esc(repT.name||'Bu çiftlik')+'</b> çiftliğini'} neden şikâyet ediyorsun?</p><div class="replist">${REPS.map(([k,n])=>`<button class="btn g" data-a="repgo" data-k="${k}">${n}</button>`).join('')}</div><p class="note">Şikâyetin oyun yöneticisine gider. Şikâyet ettiğin oyuncuya kim olduğun gösterilmez. Üç farklı oyuncunun şikâyet ettiği mesaj incelenene kadar gizlenir.</p>`}
 else if(sheet==='hsil'){h+=`<form data-f="hsil" class="authf"><p><b>Bu işlem geri alınamaz.</b> Çiftliğin, ambarın, altının, arkadaş kodun, forum mesajların ve pazar ilanların sunucudan kalıcı olarak silinir. Aynı çiftlik adıyla yeniden kayıt olabilirsin ama eski çiftliğin geri gelmez.</p>
   <label>Çiftlik adın<input id="hs0" class="inp wide" value="${esc(S.farm||'')}" readonly></label><label>Şifren<input id="hs1" class="inp wide" type="password" maxlength="64" autocomplete="current-password" required></label>
   <label class="chk"><input type="checkbox" id="hs2" required> Anladım, hesabım ve bütün verilerim silinsin</label><div class="authb">${gStat&&gStat.linked&&Account.googleAvailable()?'<button class="btn g" type="button" data-a="gdel">Şifre yerine Google ile doğrula ve sil</button>':'<span></span>'}<button class="btn r" type="submit">Hesabımı kalıcı olarak sil</button></div></form>`}
 else if(sheet==='ask'){h+=`<p>${askCb.msg}</p><div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap"><button class="btn g" data-a="close">Vazgeç</button>${(askCb.alt||[]).map((x,i)=>`<button class="btn ${x.cls||'g'}" data-a="ok2" data-k="${i}">${x.ok}</button>`).join('')}<button class="btn" data-a="ok">${askCb.ok}</button></div>`}
 else if(sheet==='lvup'){h+=askCb.html}
 else if(sheet==='syolu'){const mx=LV.length;h+=`<p class="sub">Her seviyede altın, BV ve yeni bir şey açılır. Her 10 seviyede büyük bir özellik gelir.</p><div class="syol">`;
  for(let L=2;L<=mx;L++){const u=unlocksAt(L).filter(x=>!/ağaç hakkı$/.test(x[1])),big=L%10===0,cl=L<=S.lv?'done':L===S.lv+1?'next':'';
   h+=`<div class="sy ${cl}${big?' big':''}" ${L===S.lv+1?'id="synext"':''}><div class="syl"><b>${L}</b>${L<=S.lv?'✓':''}</div><div class="syr"><small>+${lvRow(L).coins} altın · +${bvLv(L)} BV</small><div class="unl">${u.length?unlHTML(u):'<div><i class="em">🎁</i>Yakında yeni içerik</div>'}</div></div></div>`}
  h+='</div>';setTimeout(()=>{const n=$('#synext');if(n)n.scrollIntoView({block:'center'})},50)}
 else if(sheet==='yol'){const SS=DATA.styles||{};h+=`<div class="yol"><p>Çiftliğin büyüdü, vadi seni konuşuyor! Bundan sonra çiftliğini hangi yolda kuracağını seç.</p>
  <p class="note">Seçimin yalnızca binalarının görünüşünü değiştirir. Ürünler, süreler ve kazançlar iki yolda da aynıdır. <b>Seçim kalıcıdır, sonradan değiştirilemez.</b></p>
  <div class="yolc">${Object.keys(SS).map(k=>`<div class="ycard"><div class="yimg">${['ev','ambar','firin'].filter(t=>B[t]).map(t=>`<img src="${prevAs(k,t)}" alt="">`).join('')}</div><b>${esc(SS[k].n)}</b><p>${esc(SS[k].d||'')}</p><button class="btn" data-a="yolsec" data-k="${k}">Bu yolu seç</button></div>`).join('')}</div></div>`}
 else if(sheet==='kol')h+=kolHTML();
 else if(sheet==='help'){h+=`<p><b>Bereket Vadisi'ne hoş geldin!</b> 20×20'lik bir araziyle başlıyorsun.</p>
  <p><b>Ek ve hasat et:</b> Boş tarlaya dokun, tohum seç. Ekinler olgunlaşınca dokun ya da parmağını sürükleyerek topla. Ürünler ambara gider.</p>
  <p><b>Hayvanlar:</b> Marketin Hayvanlar bölümünden tavuk, inek ve koyun al. Yem gerekmez; ürün hazır olunca üstünde balon çıkar, dokunup topla. Bir kareye 4 tavuk ya da 2 koyun ya da 1 inek sığar.</p>
  <p><b>Üret:</b> Marketten fırın, mandıra gibi binalar al. Binaya dokun, tarif seç. Hazır olunca üstünde balon çıkar, dokunup topla.</p>
  <p><b>Kazan:</b> Sipariş panosundaki siparişleri teslim et ya da ürünlerini Pazar yerinde öbür oyunculara sat. Pazarda fiyatı sen koyarsın (en az tohum fiyatı); ${MK.hours} saatte satılmayan ürünü tüccar düşük fiyattan alır. XP topladıkça seviye atlarsın.</p>
  <p><b>Seviye yolu:</b> Sol üstteki yıldıza dokun: hangi seviyede ne açılacağını görürsün. Sıra ekin, hayvan ya da makine, ağaç diye döner; her seviyede bir süs de açılır. 10. seviyede bina stili, 20'de kervan, 30'da Co-op, 40'ta Birlikler.</p>
  <p><b>Kervan:</b> ${KV()?KV().lv:20}. seviyeden itibaren çiftliğine kervan gelir ve toplu ürün ister. Her sandığı ayrı yüklersin, her sandık ayrı ödül verir; hepsini yüklersen bonus kazanırsın. Kervan 16 saat kalır, gittikten 4 saat sonra yenisi gelir.</p>
  <p><b>Otomasyon:</b> Sağ alttaki fabrika düğmesi, çiftliğindeki bütün üretim binalarını tek sayfada toplar. Malzemen yetiyorsa oradan üretim başlatır, hazır ürünleri tek tuşla toplarsın. Bina çiftliğinde yerleşik olmalı; istersen yine binaya dokunarak da üretebilirsin.</p>
  <p><b>Yol seçimi:</b> 10. seviyede iki yoldan birini seçersin: <b>Köy Birliği</b> (taş, ahşap, kiremit) ya da <b>Vadi Tarım A.Ş.</b> (çelik, cam, güneş paneli). Yalnızca binalarının görünüşü değişir, kazançlar aynıdır. Seçim kalıcıdır; arkadaşların çiftliğini ziyaret edince de bu tarzı görür.</p>
  <p><b>Meyve ağaçları:</b> 4. seviyeden başlayarak her 3 seviyede yeni bir ağaç türü açılır (Market › Ağaçlar). ${treeFrom()}. seviyede 1 ağaç hakkın olur, sonra her seviyede 1 hak daha. Ağaç bir kez dikilir ve ömür boyu kalır; düzenli aralıklarla meyve verir. Meyveler çürümez, sen toplayana kadar ağaçta bekler.</p>
  <p><b>Hediyeler:</b> Sağ alttaki hediye düğmesinden her gün giriş hediyeni alırsın; art arda geldiğin günlerde hediye büyür, 7. gün BV de verir. Arkadaşlarına her gün ücretsiz hediye gönderebilir, onlardan gelen hediyeleri açabilirsin (günde en çok ${GF().openMax}).</p>
  <p><b>Başarımlar:</b> Sağ alttaki kupa düğmesinde hasat, ağaç dikimi, süt ve yumurta başarımları var. Her başarımın 5 kademesi vardır; hedefe ulaşınca ödülünü (altın, XP, üst kademelerde BV) alırsın.</p>
  <p><b>BV:</b> Premium paradır, altının yanında görünür. Her seviye atlayışta 1 BV, 5'in katı seviyelerde 5 BV, kervanın bütün sandıklarını yükleyince ${BVC().kervan} BV kazanırsın. BV ile büyüyen ekini, meyveyi ya da bir binanın üretim sırasını beklemeden bitirirsin (kalan her ${Math.round(BVC().rush/60)} dakika 1 BV) ve yalnızca BV ile satılan süsleri alırsın.</p>
  <p><b>Büyü:</b> Tarla sayısı, binalar ve arazi seviyeye bağlıdır. Marketin Arazi sekmesinden çiftliğini genişlet, ağaç ve kayaları temizle.</p>
  <p><b>Çürüme:</b> Olgunlaşan ekin, yetişme süresinin 2 katı kadar taze kalır, sonra çürür. Çürümüş ekine dokunup ya temizlersin ya da ${BVC().revive} BV ile hemen canlandırırsın. Telefon uygulamasında günde birkaç kez kısa bir reklam izleyerek ücretsiz de canlandırabilirsin. Arkadaşların da çiftliğini ziyaret edip ücretsiz canlandırabilir; sen de onlarınkini. Canlandırılan ekin bir daha çürümez, istediğin zaman hasat edebilirsin.</p>
  <p><b>Bereket:</b> Ziyaret ettiğin çiftlikte çürümüş ekin yoksa büyümekte olan ekinlere dokunarak bereket katarsın. Bereketli ekin ışıl ışıl parlar ve hasatta +${E.boostYield||1} ürün fazla verir. Sen de canlandırmadaki gibi altın ve XP kazanırsın.</p>
  <p><b>Adil oyun:</b> Kendi çiftliğinde hiç üretmeden her gün yalnızca canlandırma yapan oyuncunun ${AB.noRewardDay}. günde canlandırma ödülü kesilir, ${AB.banDay}. günde canlandırması kapanır. Bir günde ${AB.prodMin} üretim (hasat, bina ürünü, sipariş) yapınca sayaç sıfırlanır.</p>
  <p><b>Gizlilik:</b> Oyun gerçek adını, telefonunu, e-postanı ya da adresini istemez. Arkadaşlarının gördüğü tek şey seçtiğin takma ad, seviyen ve çiftliğinin görüntüsüdür.</p>
  <p><b>Kamera:</b> Sürükleyerek gez, tekerlek ya da iki parmakla yakınlaştır.</p>
  <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap"><button class="btn r" data-a="reset">Oyunu sıfırla</button><button class="btn" data-a="close">Hadi başlayalım</button></div>`}
 el.innerHTML=h}
function qHTML(o,ca){let h='';const n=now();
 for(const d of o.done||[])h+=`<div class="qs done">${img(d.i)}<span>Hazır</span></div>`;
 for(const j of o.jobs||[]){const u=Math.max(0,Math.min(1,(n-j.st)/(j.end-j.st)));h+=`<div class="qs">${img(j.o)}<span>${j.st>n?'Sırada':fmt((j.end-n)/1000)}</span><i><b style="width:${u*100}%"></b></i></div>`}
 for(let k=(o.done||[]).length+(o.jobs||[]).length;k<3;k++)h+='<div class="qs"></div>';
 if((o.done||[]).length)h+=`<button class="btn y" ${ca} style="align-self:center">Topla</button>`;if((o.jobs||[]).length){const c=rushCost(o);h+=`<button class="btn g" data-a="rush" data-k="${o.id}" style="align-self:center" ${(S.bv||0)<c?'disabled':''}>${img('bv')}${c} Hızlandır</button>`}return h}
let otoSig='';const otoSign=()=>JSON.stringify([S.inv,S.lv,S.objs.filter(o=>B[o.t].R_).map(o=>[o.id,(o.jobs||[]).length,(o.done||[]).length])]);
function renderQueue(){tickJobs();if(sheet==='oto'){if(otoSign()!==otoSig){const el=$('#shB'),st=el.scrollTop;renderSheet();el.scrollTop=st;return}for(const o of S.objs)if(B[o.t].R_){const q=document.getElementById('oq'+o.id);if(q)q.innerHTML=qHTML(o,'data-a="ocol" data-k="'+o.id+'"')}return}
 const q=$('#qq');if(!q||(sheet!=='bld'&&sheet!=='house'))return;q.innerHTML=qHTML(curB,'data-a="collect"')}
/* Otomasyon sayfası: çiftlikteki bütün üretim binaları tek yerde. Binaya dokunmakla aynı işlemler (sunucuda make / collect). */
const PRODS=()=>Object.keys(B).filter(k=>B[k].R_);
function openOto(){place=null;seed=null;mode='normal';updBanner();setBar();openSheet('oto','Otomasyon')}
function otoHTML(){tickJobs();const mine=S.objs.filter(o=>B[o.t].R_),ready=mine.reduce((n,o)=>n+(o.done||[]).length,0);
 let h=`<p class="sub">Çiftliğindeki üretim binalarını buradan yönet. Malzemen yetiyorsa üretim hemen başlar. Binanın çiftliğinde yerleşik olması gerekir; istersen yine binaya dokunarak da üretebilirsin.</p>`;
 if(ready)h+=`<div style="text-align:right;margin-bottom:8px"><button class="btn y" data-a="ocolall">Hepsini topla (${ready})</button></div>`;
 for(const k of PRODS()){const b=B[k],list=mine.filter(o=>o.t===k);
  if(!list.length){const lock=(b.lv||0)>S.lv;h+=`<div class="oto off"><div class="oh"><img src="${prev[k]}" alt=""><div><b>${b.n}</b><small>${lock?'Seviye '+b.lv+' açılır':'Çiftliğinde yok. Marketten al ve yerleştir'}</small></div>${lock?'':`<button class="btn g" data-a="obuy" data-k="${k}">Markete git</button>`}</div></div>`;continue}
  list.forEach((o,ix)=>{const busy=(o.jobs||[]).length+(o.done||[]).length;
   h+=`<div class="oto"><div class="oh"><img src="${prev[k]}" alt=""><div><b>${b.n}${list.length>1?' '+(ix+1):''}</b><small>${busy}/3 sıra dolu</small></div><button class="btn g" data-a="ogo" data-k="${o.id}">Göster</button></div><div class="q" id="oq${o.id}">${qHTML(o,'data-a="ocol" data-k="'+o.id+'"')}</div>`;
   h+=b.R_.filter(r=>r.lv<=S.lv+1).map(r=>{const i=b.R_.indexOf(r),lock=r.lv>S.lv,ok=!lock&&busy<3&&Object.keys(r.i).every(q=>have(q)>=r.i[q]);return`<div class="row" style="${lock?'opacity:.55':''}">${img(r.o,'ic')}<div class="nm">${ITEMS[r.o].n}${r.q>1?' ×'+r.q:''}<small>${lock?'Seviye '+r.lv:fmt(r.t)+' · +'+r.xp+' XP'}</small></div><div>${Object.keys(r.i).map(q=>`<span class="req ${have(q)<r.i[q]?'no':''}" title="${ITEMS[q].n}">${img(q)}${have(q)}/${r.i[q]}</span>`).join('')}</div><button class="btn" data-a="omake" data-k="${o.id}:${i}" ${ok?'':'disabled'}>Üret</button></div>`}).join('')+'</div>'})}
 return h}
function openMarket(){openSheet('market','Market','x')}
function openStore(){openSheet('store','Ambar')}
function openOrders(){openSheet('orders','Sipariş panosu')}
function openPazar(){openSheet('pazar','Pazar yeri','x');mkLoad()}
function openBld(o){curB=o;openSheet('bld',B[o.t].n)}
function openSeeds(o){seedFor=o;openSheet('seeds','Tohum seç')}
function regPrev(){const p=$('#rnprev');if(p)p.textContent=($('#rn1').value.trim()+' '+$('#rn2').value.trim()).trim()}
document.addEventListener('input',e=>{if(e.target.id==='rn1'||e.target.id==='rn2')regPrev()});document.addEventListener('change',e=>{if(e.target.id==='rn1'||e.target.id==='rn2')regPrev()});
function openHelp(){openSheet('help','Nasıl oynanır')}
/* CO-OP: birlikte hasat görevi (en fazla 4 kişi). Sunucu: coop_list / coop_create / coop_join / coop_leave, ödül act > coopclaim.
   Görev ekinlerinin hasadı sunucuda kişinin etkin co-op'una sayılır; burada yalnızca gösterilir. */
let CP=null,cpErr='';const CPA={arkadas:'Arkadaşlarım',acik:'Herkese açık',kod:'Kodla özel'},CPT=['Ödül yok','Bronz','Gümüş','Altın'],CPC=['#9a8a78','#c77b3a','#8d9aa6','#e0a91c'];
const cpOn=()=>RM0&&!!Social.coopList&&Social.ready(),cpNow=()=>Date.now()-(CP&&CP.skew||0),cpMe=()=>Social.me&&Social.me().uid;
async function cpLoad(){if(!cpOn())return;try{const r=await Social.coopList();r.skew=Date.now()-r.now;CP=r;cpErr=''}catch(e){cpErr=e.message||'Co-op bilgisi alınamadı'}cpBadge();if(tab==='coop')renderPage()}
function cpBadge(){const a=document.querySelector('#topnav a[data-tab="coop"]');if(a)a.classList.toggle('cpdot',!!(CP&&CP.mine.some(c=>c.done&&c.m.some(m=>m.u===cpMe()&&!m.claimed)))||blDot())}
const cpTot=(c,k)=>c.m.reduce((a,m)=>a+(+(m.prog||{})[k]||0),0),cpSum=m=>Object.values(m.prog||{}).reduce((a,v)=>a+(+v||0),0);
const cpRatio=c=>{let t=0,g=0;for(const k in c.q.i){t+=c.q.i[k];g+=Math.min(c.q.i[k],cpTot(c,k))}return t?g/t:0};
const cpWho=m=>esc(m.name||m.farm||'Bir çiftçi');
const cpRw=q=>`${img('coin')}${(+q.c).toLocaleString('tr-TR')} · ${q.xp} XP${q.bv?' · altında +'+q.bv+' BV':''}`;
function cpItems(q,c){return Object.keys(q.i).map(k=>{const n=q.i[k],g=c?Math.min(n,cpTot(c,k)):0;return`<div class="cpi">${img(k,'ic')}<div class="nm"><b>${esc(ITEMS[k]?ITEMS[k].n:k)}</b>${c?`<div class="cap"><i style="width:${g/n*100}%"></i></div><small>${g} / ${n}</small>`:`<small>${n} adet hasat</small>`}</div></div>`}).join('')}
function cpCard(c){const me=cpMe(),mm=c.m.find(m=>m.u===me),left=(c.ends-cpNow())/1000,r=c.res||{},all=c.m.reduce((a,m)=>a+cpSum(m),0);
 let h=`<div class="cp mine"><div class="cph"><b>${c.done?'Görev bitti':'Süren görev'}</b><span class="tag">${CPA[c.access]}</span>${c.done?'':`<small>${fmt(left)} kaldı</small>`}</div>${cpItems(c.q,c)}`;
 const rt=cpRatio(c);h+=`<div class="tiers">${[.5,.75,1].map((x,i)=>`<span class="${rt>=x?'on':''}" style="--c:${CPC[i+1]}">${CPT[i+1]} %${x*100}</span>`).join('')}</div>`;
 h+=`<div class="cpm">${c.m.map(m=>`<div><b>${m.u===c.owner?'👑 ':''}${cpWho(m)}</b><small>${cpSum(m)} ürün${all?' · %'+Math.round(cpSum(m)/all*100):''}</small></div>`).join('')}${Array.from({length:Math.max(0,(CP.max||4)-c.m.length)},()=>'<div class="bos"><small>Boş yer</small></div>').join('')}</div>`;
 if(c.code&&!c.done)h+=`<div class="row"><div class="nm">Davet kodu<small>Arkadaşına ver, CO-OP sekmesinde girsin</small></div><b class="fcode">${esc(c.code)}</b><button class="btn g" data-a="cpcopy" data-k="${esc(c.code)}">Kopyala</button></div>`;
 if(c.done){if(mm&&!mm.claimed)h+=`<div class="cpres" style="--c:${CPC[r.tier||0]}"><b>${CPT[r.tier||0]}${r.tier?' kademe':''}</b><small>${r.tier?`Ödülün: ${cpRw(r)}${r.bonus?' (en az %10 katkı: +%50 ek pay)':''}`:'Hedefin yarısına ulaşılamadı.'}</small><button class="btn y" data-a="cpclaim" data-k="${c.id}">${r.tier?'Ödülü al':'Kapat'}</button></div>`}
 else h+=`<p class="sub">Tam ödül: ${cpRw(c.q)}. Toplamın en az %10'unu getiren +%50 ek pay alır. Görev ekinlerini kendi tarlalarında hasat ettikçe sayılır.</p>${c.owner===me&&c.m.length>1?'':`<div style="text-align:right"><button class="btn g sm" data-a="cpleave" data-k="${c.id}">${c.owner===me?'Co-op\'u kapat':'Ayrıl'}</button></div>`}`;
 return h+'</div>'}
function coopHTML(){let h='';
 if(!RM0||!Social.coopList)return h+'<p>CO-OP çevrimiçi oyunda oynanır: arkadaşlarınla ya da başka çiftçilerle birlikte büyük hasat görevleri yaparsın.</p>';
 if(!Social.ready())return h+'<p>CO-OP için giriş yapman gerekiyor.</p>';
 if(!CP)return h+(cpErr?`<p>${esc(cpErr)}</p><button class="btn" data-a="cpre">Tekrar dene</button>`:'<p>Yükleniyor…</p>');
 h+=`<p class="sub">En fazla ${CP.max} çiftçi birlikte bir hasat görevi yapar. Süre bitince ya da hedefler dolunca toplanan orana göre ödül: Bronz %50, Gümüş %75, Altın %100.</p>`;
 if(CP.lv<CP.need)return h+`<div class="cp"><b>Seviye ${lvDe(CP.need)} açılır</b><p class="sub">Şu an seviye ${CP.lv}. Seviye yolundan neyin ne zaman açıldığını görebilirsin.</p></div>`;
 for(const c of CP.mine)h+=cpCard(c);
 if(!CP.active){h+=`<h2>Görev panosu <small class="sub">· yeni görevler ${fmt((CP.next-cpNow())/1000)} sonra</small></h2>`;
  h+=CP.board.map(q=>`<div class="cp">${cpItems(q)}<div class="cpf"><small>Süre ${fmt(q.d)} · Tam ödül ${cpRw(q)}</small><button class="btn y" data-a="cpkur" data-k="${q.idx}">Kur</button></div></div>`).join('');
  h+=`<div class="row"><div class="nm">Kodla katıl<small>Arkadaşının verdiği 6 haneli co-op kodu</small></div><input id="cpkod" class="inp" maxlength="6" placeholder="ABC123" autocomplete="off"><button class="btn" data-a="cpcode">Katıl</button></div>`;
  h+='<h2>Katılabileceğin co-oplar</h2>';
  h+=CP.open.length?CP.open.map(c=>`<div class="cp"><div class="cph"><b>${cpWho(c.m[0]||{})}</b><span class="tag">${CPA[c.access]}</span><small>${c.m.length}/${CP.max} kişi · ${fmt((c.ends-cpNow())/1000)} kaldı</small></div>${cpItems(c.q,c)}<div class="cpf"><small>Tam ödül ${cpRw(c.q)}</small><button class="btn" data-a="cpjoin" data-k="${c.id}">Katıl</button></div></div>`).join(''):'<p>Şu an katılabileceğin açık co-op yok. Panodan bir görev seçip sen kur; arkadaşların ya da herkes katılabilir.</p>'}
 else h+='<p class="sub">Bir görev bitmeden yenisine başlayamazsın.</p>';
 return h}
function cpHarv(crop,n,c){if(!CP||!CP.active)return;const k=CP.mine.find(x=>x.id===CP.active);if(!k||k.done||!k.q.i[crop])return;const me=k.m.find(m=>m.u===cpMe());if(!me)return;
 const need=k.q.i[crop]-cpTot(k,crop);if(need<=0)return;const add=Math.min(n,need);me.prog=Object.assign({},me.prog);me.prog[crop]=(+me.prog[crop]||0)+add;stat('coop_hasat',add);floatTxt(c[0],c[1]-56,'🤝 Co-op +'+add,'#ffe27a')}
/* Birlik (seviye 40): lider kurar, kapasite 5'ten başlar, başarılan her birlik görevi +1 (en fazla 30). Sunucu: bl_* fonksiyonları. */
let BL=null,blErr='',blAra='',csub='coop';
const blOn=()=>RM0&&!!Social.birlikInfo&&Social.ready();
async function blLoad(q){if(!blOn())return;if(q!=null)blAra=q;const tp=trLoad();try{const r=await Social.birlikInfo(blAra);r.skew=Date.now()-r.now;BL=r;blErr=''}catch(e){blErr=e.message||'Birlik bilgisi alınamadı'}await tp;cpBadge();if(tab==='coop'&&csub==='birlik')renderPage()}
const blNow=()=>Date.now()-(BL&&BL.skew||0),blLead=()=>!!(BL&&BL.me&&BL.me.leader===cpMe());
function blDot(){return !!(BL&&(BL.claims&&BL.claims.length||blLead()&&BL.me.apps.length))||!!(TR&&TR.claims&&TR.claims.length)}
const blRw=q=>`${img('coin')}${(+q.c).toLocaleString('tr-TR')} · ${q.xp} XP`;
function blItems(q,tot){return Object.keys(q.i).map(k=>{const n=q.i[k],g=tot?Math.min(n,+(tot[k]||0)):0;return`<div class="cpi">${img(k,'ic')}<div class="nm"><b>${esc(ITEMS[k]?ITEMS[k].n:k)}</b>${tot?`<div class="cap"><i style="width:${g/n*100}%"></i></div><small>${g} / ${n}</small>`:`<small>${n} adet</small>`}</div></div>`}).join('')}
function blHarv(item,n,c,qt){const g=BL&&BL.me&&BL.me.gorev;if(!g||g.done||!g.q.i[item])return;const need=g.q.i[item]-(+(g.tot[item]||0));if(need<=0)return;const add=Math.min(n,need);
 g.tot=Object.assign({},g.tot);g.tot[item]=(+(g.tot[item]||0))+add;const me=cpMe();let b=(g.by||[]).find(x=>x.u===me);if(!b){b={u:me,n:0};g.by=(g.by||[]).concat(b)}b.n+=add;
 if(!qt&&c)floatTxt(c[0],c[1]-74,'🛡️ Birlik +'+add,'#b9e3ff')}
/* Birlik turnuvası: her Pazar 20:00 başlar, Cuma 20:00 biter. Lider kaydeder; ±2 üyeli 2–5 birlik eşleşir. 5 görev; ilk bitiren birlik sayısı kadar puan alır, sonrakiler birer eksik. İlk 3 birliğin üyeleri getirdikleri ürün bedelinin %100/%70/%40'ını alır. Sunucu: tr_* fonksiyonları. */
let TR=null;
async function trLoad(){if(!Social.turnuvaInfo)return;try{const r=await Social.turnuvaInfo();r.skew=Date.now()-r.now;TR=r}catch(e){}}
const trNow=()=>Date.now()-(TR&&TR.skew||0);
function tnGun(ms){const d=new Date(ms);return d.toLocaleDateString('tr-TR',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Istanbul'})+' '+d.toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Istanbul'})}
const trIn=k=>esc(ITEMS[k]?ITEMS[k].n:k);
function trTask(t){return t.t==='hasat'?{ic:img(t.i,'ic'),tx:trIn(t.i)+' topla'}:t.t==='uretim'?{ic:img(t.i,'ic'),tx:trIn(t.i)+' üret'}:t.t==='kervan'?{ic:'<span class="trem">🐪</span>',tx:'Kervana sandık teslim et'}:{ic:'<span class="trem">📋</span>',tx:'Sipariş teslim et'}}
const trOran=o=>'%'+Math.round(o*100);
function trTable(v,myB){return`<div class="trt">${v.b.map(b=>`<div class="row${b.id===myB?' me':''}"><b class="trs">${b.sira}.</b><div class="nm">🛡️ ${esc(b.name)}<small>${b.uye} üye · ürün bedeli ${b.deger.toLocaleString('tr-TR')}</small></div><span class="tag">${b.puan} puan</span></div>`).join('')}</div>`}
function trClaimsHTML(){if(!TR||!TR.claims)return'';return TR.claims.map(v=>{const p=v.pay||{};const me=v.b.find(b=>b.sira===p.sira)||{};
 return`<div class="cp mine"><div class="cph"><b>🏆 Turnuva bitti: ${p.sira}. oldunuz${p.sira===1?' 🎉':''}</b></div>${trTable(v,me.id)}<div class="cpres" style="--c:#e0a91c"><b>Payın</b><small>${(+p.deger||0).toLocaleString('tr-TR')} değerinde ürün getirdin${p.oran>0?' · ödül oranı '+trOran(p.oran):' · ilk 3\'e giremediniz'}: ${img('coin')}${(+p.c||0).toLocaleString('tr-TR')}</small><button class="btn y" data-a="bltrc" data-k="${v.id}">${p.c>0?'Ödülü al':'Tamam'}</button></div></div>`}).join('')}
function trHTML(lead){if(!TR)return'';const C=TR.cfg||{},o=C.oran||[1,.7,.4],now=trNow(),v=TR.cur;let h=`<h2>Birlik turnuvası</h2>`;
 const run=v&&!v.done&&v.starts<=now;
 if(run){const my=(v.mine&&v.mine.birlik)||(v.b.find(b=>b.id===BL.me.id)||{}).id,mb=v.b.find(b=>b.id===my)||v.b[0];
  h+=`<div class="cp mine"><div class="cph"><b>Süren turnuva · ${v.n} birlik</b><small>${fmt((v.ends-now)/1000)} kaldı</small></div>`;
  h+=v.g.map((t,i)=>{const T=trTask(t),g=Math.min(t.n,+((mb.prog||{})[i]||0)),fin=v.b.filter(b=>b.bitis&&b.bitis[i]!=null).sort((a,b)=>b.bitis[i]-a.bitis[i]);
   return`<div class="cpi">${T.ic}<div class="nm"><b>${T.tx}</b><div class="cap"><i style="width:${g/t.n*100}%"></i></div><small>${g} / ${t.n}${mb.bitis&&mb.bitis[i]!=null?' · ✓ +'+mb.bitis[i]+' puan':' · ilk bitiren +'+Math.max(v.n-fin.length,1)+' puan'}${fin.length?' · bitirenler: '+fin.map(b=>esc(b.name)).join(', '):''}</small></div></div>`}).join('');
  h+=`<p class="sub">Senin katkın: ${(v.mine?v.mine.deger:0).toLocaleString('tr-TR')} değerinde ürün. Turnuva bitince ilk 3 birliğin üyeleri getirdiklerinin ${trOran(o[0])} / ${trOran(o[1])} / ${trOran(o[2])}'ini altın olarak alır.</p>${trTable(v,my)}</div>`}
 else if(TR.son==='yok')h+=`<div class="cp"><p class="sub">Bu hafta birliğine uygun rakip bulunamadı (en az ${C.minB||2} birlik, üye farkı en fazla ${C.fark||2}). Bir sonraki turnuvaya yeniden kaydolabilirsiniz.</p></div>`;
 else if(v&&v.done&&!(TR.claims||[]).some(x=>x.id===v.id)&&now-v.ends<3*864e5){const me=v.b.find(b=>b.id===BL.me.id);h+=`<div class="cp"><div class="cph"><b>Son turnuva${me?': '+me.sira+'. oldunuz':''}</b></div>${trTable(v,me&&me.id)}</div>`}
 h+=`<div class="cp"><div class="cph"><b>Sonraki turnuva</b><small>${fmt((TR.next-now)/1000)} sonra</small></div><p class="sub">${tnGun(TR.next)} başlar, ${Math.round((C.sureH||120)/24)} gün sürer. 5 görevi ilk bitiren birlik, turnuvadaki birlik sayısı kadar puan alır; sonra bitirenler birer puan eksik. En yüksek puanlı birlik kazanır.</p>`;
 h+=lead?`<div class="cpf"><small>${TR.kayit?'Birliğin kayıtlı ✓':'Birliğin henüz kayıtlı değil'}</small><button class="btn ${TR.kayit?'g sm':'y'}" data-a="bltrk">${TR.kayit?'Kaydı geri al':'Kaydol'}</button></div>`:`<div class="cpf"><small>${TR.kayit?'Birliğin kayıtlı ✓':'Turnuvaya birlik lideri kaydeder.'}</small></div>`;
 return h+'</div>'}
function birlikHTML(){const C=BL&&BL.cfg||{};let h='';
 if(!RM0||!Social.birlikInfo)return'<p>Birlikler çevrimiçi oyunda: başka çiftçilerle bir birlik kurar, birlikte görev yaparsın.</p>';
 if(!Social.ready())return'<p>Birlikler için giriş yapman gerekiyor.</p>';
 if(!BL)return blErr?`<p>${esc(blErr)}</p><button class="btn" data-a="blre">Tekrar dene</button>`:'<p>Yükleniyor…</p>';
 h+=`<p class="sub">Birlik ${C.cap0||5} üyeyle başlar. Lider 24 saatlik birlik görevi başlatır; üyeler kendi tarlalarında hasat ettikçe ve hayvanlarından, ağaçlarından ürün topladıkça hedefe sayılır. Hedefe ulaşılırsa birliğe +1 üye yeri açılır (en fazla ${C.capMax||30}) ve katkı veren herkes getirdiğinin değerine göre altın ve XP kazanır.</p>`;
 if(BL.lv<BL.need)return h+`<div class="cp"><b>Seviye ${lvDe(BL.need)} açılır</b><p class="sub">Şu an seviye ${BL.lv}.</p></div>`;
 for(const g of BL.claims||[])h+=`<div class="cp mine"><div class="cph"><b>Birlik görevi başarıldı! 🎉</b></div>${blItems(g.q,g.tot)}<div class="cpres" style="--c:#e0a91c"><b>Payın</b><small>${g.res.n} ürün getirdin: ${blRw(g.res)}</small><button class="btn y" data-a="blclaim" data-k="${g.id}">Ödülü al</button></div></div>`;
 h+=trClaimsHTML();
 const M=BL.me,me=cpMe();
 if(!M){
  h+=`<h2>Birlik kur</h2><div class="cp"><div class="row"><div class="nm">Birlik adı<small>3–20 karakter, harf ve rakam</small></div><input id="blad" class="inp" maxlength="20" placeholder="Bereket Ocağı" autocomplete="off"></div>
   <label class="row" style="cursor:pointer"><div class="nm">Herkese açık<small>Açıksa yer olduğunda oyuncular onaysız katılır; kapalıysa başvuruları sen onaylarsın</small></div><input type="checkbox" id="blacik"></label>
   <div class="cpf"><small>Kurma ücreti ${img('coin')}${(+(C.createCost||0)).toLocaleString('tr-TR')}</small><button class="btn y" data-a="blkur" ${S.coins<(C.createCost||0)?'disabled':''}>Birliği kur</button></div></div>`;
  if(BL.apps&&BL.apps.length)h+='<h2>Başvurularım</h2>'+BL.apps.map(a=>`<div class="row"><div class="nm">${esc(a.name)}<small>Lider onayı bekleniyor</small></div><button class="btn g sm" data-a="blunapply" data-k="${a.id}">Geri çek</button></div>`).join('');
  const ap=new Set((BL.apps||[]).map(a=>a.id));
  h+=`<h2>Birlikler</h2><div class="row"><input id="blara" class="inp" maxlength="20" placeholder="Birlik ara" value="${esc(blAra)}" autocomplete="off"><button class="btn" data-a="blara">Ara</button></div>`;
  h+=BL.list.length?BL.list.map(b=>{const full=b.n>=b.cap;return`<div class="row"><div class="nm">🛡️ ${esc(b.name)}<small>${b.n}/${b.cap} üye · ${b.done} görev başarısı${b.lider?' · Lider '+esc(b.lider):''} · ${b.acik?'Herkese açık':'Başvuruyla'}</small></div>${full?'<span class="tag">Dolu</span>':ap.has(b.id)?'<span class="tag">Başvuruldu</span>':`<button class="btn" data-a="blapply" data-k="${b.id}">${b.acik?'Katıl':'Başvur'}</button>`}</div>`}).join(''):`<p>${blAra?'Bu adla birlik bulunamadı.':'Henüz birlik yok. İlk birliği sen kur!'}</p>`;
  return h}
 const lead=M.leader===me,g=M.gorev,act=g&&!g.done;
 h+=`<div class="cp mine"><div class="cph"><b>🛡️ ${esc(M.name)}</b><span class="tag">${M.acik?'Herkese açık':'Başvuruyla'}</span><small>${M.m.length}/${M.cap} üye · ${M.done} görev başarısı</small></div>`;
 if(lead)h+=`<div style="text-align:right"><button class="btn g sm" data-a="blset">${M.acik?'Başvuruya çevir':'Herkese aç'}</button></div>`;
 h+='</div>';
 h+=trHTML(lead);
 if(g){const left=(g.ends-blNow())/1000,by={};for(const x of g.by||[])by[x.u]=x.n;
  h+=`<h2>Birlik görevi</h2><div class="cp ${act?'mine':''}"><div class="cph"><b>${act?'Süren görev':g.ok?'Görev başarıldı ✓':'Süre doldu'}</b>${act?`<small>${fmt(left)} kaldı</small>`:''}</div>${blItems(g.q,g.tot)}`;
  if(act)h+=`<p class="sub">Ödül havuzu ${blRw(g.q)}: herkes getirdiğinin değeri oranında pay alır. Hedefe ulaşılırsa birliğe +1 üye yeri.</p>`;
  else if(!g.ok)h+=`<p class="sub">Hedefe ulaşılamadı. ${lead?'Yeni bir görev başlatabilirsin.':'Lider yeni bir görev başlatabilir.'}</p>`;
  h+='</div>';g._by=by}
 if(lead&&M.board&&M.board.length){h+=`<h2>Görev başlat <small class="sub">· süre 24 saat</small></h2>`+M.board.map(q=>`<div class="cp">${blItems(q)}<div class="cpf"><small>Ödül havuzu ${blRw(q)}</small><button class="btn y" data-a="blstart" data-k="${q.idx}">Başlat</button></div></div>`).join('')}
 else if(!act)h+='<p class="sub">Lider yeni bir görev başlattığında burada görünür.</p>';
 if(lead&&M.apps.length)h+=`<h2>Başvurular</h2>`+M.apps.map(a=>`<div class="row"><div class="nm">${cpWho(a)}<small>Seviye ${a.lv||'?'}${M.m.length>=M.cap?' · birlik dolu':''}</small></div><button class="btn" data-a="blok" data-k="${a.u}" ${M.m.length>=M.cap?'disabled':''}>Kabul</button><button class="btn g sm" data-a="blno" data-k="${a.u}">Ret</button></div>`).join('');
 const by=g&&g._by||{};
 h+=`<h2>Üyeler <small class="sub">· ${M.m.length}/${M.cap}</small></h2>`+M.m.map(m=>`<div class="row"><div class="nm">${m.u===M.leader?'👑 ':''}${cpWho(m)}<small>Seviye ${m.lv||'?'}${act?' · bu görevde '+(by[m.u]||0)+' ürün':''}</small></div>${lead&&m.u!==me?`<button class="btn g sm" data-a="blkick" data-k="${m.u}">Çıkar</button>`:''}</div>`).join('');
 h+=`<div style="text-align:right;margin-top:10px"><button class="btn g sm" data-a="blleave">Birlikten ayrıl</button></div>`;
 return h}
async function blAct(a,k,t){const run=(f,ok)=>busy(t,async()=>{try{const r=await f();if(ok)toast(typeof ok==='function'?ok(r):ok)}catch(e){toast(e.message||'Olmadı, tekrar dene')}await blLoad()});
 if(a==='blre')return blLoad();
 if(a==='bltrk'){const on=!TR.kayit;return on?ask('Turnuvaya kaydol?','Birliğin '+tnGun(TR.next)+' başlayan turnuvaya kaydolur. Eşleşme üye sayısı yakın (±'+((TR.cfg||{}).fark||2)+') birliklerle yapılır.',()=>run(()=>Social.turnuvaKaydol(true),'Birlik turnuvaya kaydoldu!'),'Kaydol'):run(()=>Social.turnuvaKaydol(false),'Turnuva kaydı geri alındı')}
 if(a==='bltrc')return busy(t,async()=>{try{const gr=await gAct([{op:'trclaim',id:+k}]);const g=gr.find(x=>x.k==='turnuva');if(g&&g.r){if(g.r.c>0)mlogAdd(g.r.c,'Turnuva ödülü','coin');toast(g.r.c>0?'Turnuva ödülü: +'+g.r.c.toLocaleString('tr-TR')+' altın':'Bu turnuvada ödül yok, bir dahaki sefere!')}hud();save()}catch(e){toast(e.message||'Ödül alınamadı')}await blLoad()});
 if(a==='blara')return blLoad(($('#blara')||{}).value||'');
 if(a==='blkur'){const ad=(($('#blad')||{}).value||'').trim(),ac=!!($('#blacik')||{}).checked;if(ad.length<3)return toast('Birlik adı en az 3 karakter olmalı');const cost=+((BL&&BL.cfg||{}).createCost||0);if(S.coins<cost)return toast('Birlik kurmak için '+cost.toLocaleString('tr-TR')+' altın gerekiyor');
  return ask('Birlik kurulsun mu?',`<b>${esc(ad)}</b> kurulur, ${cost.toLocaleString('tr-TR')} altın ödersin.`,()=>busy(t,async()=>{try{const gr=await gAct([{op:'blkur',ad,acik:ac}]);const g=gr.find(x=>x.k==='blkur');if(g&&g.c)mlogAdd(-g.c,'Birlik kuruldu: '+ad,'coin');hud();save();toast('Birlik kuruldu: '+ad)}catch(e){toast(e.message||'Birlik kurulamadı')}await blLoad()}),'Kur')}
 if(a==='blapply')return run(()=>Social.birlikApply(+k),r=>r&&r.joined?'Birliğe katıldın!':'Başvurun lidere iletildi');
 if(a==='blunapply')return run(()=>Social.birlikUnapply(+k),'Başvuru geri çekildi');
 if(a==='blok'||a==='blno')return run(()=>Social.birlikDecide(k,a==='blok'),a==='blok'?'Yeni üye birliğe katıldı':'Başvuru reddedildi');
 if(a==='blset')return run(()=>Social.birlikSet(!BL.me.acik),!BL.me.acik?'Birlik herkese açık':'Artık başvuruları sen onaylıyorsun');
 if(a==='blkick'){const m=BL.me.m.find(x=>x.u===k);return ask('Üye çıkarılsın mı?',esc(m?m.name||m.farm:'Bu üye')+' birlikten çıkarılır.',()=>run(()=>Social.birlikKick(k),'Üye çıkarıldı'),'Çıkar')}
 if(a==='blleave'){const lead=blLead(),n=BL.me.m.length;return ask('Birlikten ayrıl?',lead?(n>1?'Liderlik en eski üyeye geçer.':'Birlikte başka kimse yok: birlik kapanır.'):'Bu görevdeki katkın birlikte kalır.',()=>run(()=>Social.birlikLeave(),'Birlikten ayrıldın'),'Ayrıl')}
 if(a==='blstart'){const q=BL.me.board.find(x=>x.idx==k);return ask('Görev başlasın mı?','24 saat içinde birlikçe toplanacak:<br>'+Object.keys(q.i).map(x=>q.i[x]+' '+esc(ITEMS[x]?ITEMS[x].n:x)).join(', ')+'<br>Aynı anda tek görev olur.',()=>run(()=>Social.birlikStart(+k),'Birlik görevi başladı!'),'Başlat')}
 if(a==='blclaim')return busy(t,async()=>{try{const gr=await gAct([{op:'blclaim',id:+k}]);const g=gr.find(x=>x.k==='birlik');if(g&&g.r){mlogAdd(g.r.c,'Birlik ödülü','coin');toast('Birlik ödülü: +'+g.r.c+' altın, +'+g.r.xp+' XP')}hud();save()}catch(e){toast(e.message||'Ödül alınamadı')}await blLoad()})}
let cpN=0;setTimeout(whLoad,3000);setTimeout(()=>blLoad(),6000);setInterval(()=>{cpN++;if(cpN%20===0)whLoad();if(tab==='coop'){const ae=document.activeElement&&document.activeElement.id;if(ae==='cpkod'||ae==='blad'||ae==='blara')return;if(csub==='birlik')blLoad();else cpLoad()}else{if(cpN%10===5)blLoad();if(cpN%10===0)cpLoad()}},30000);setTimeout(cpLoad,5000);
function friendsHTML(){let h='';if(!Social.ready())h+='<p>Arkadaşlık için çevrimiçi bağlantı gerekiyor. Oyunu Claude üzerinden açtığında arkadaş ekleyebilirsin.</p>';else{const me=Social.me();S.friends=S.friends||[];
  h+=`<p class="sub">Arkadaşının ekinleri çürüdüyse çiftliğini ziyaret edip canlandırabilirsin. Canlandırdığın her ekin için +${E.reviveCoins} altın, +${E.reviveXp} XP. Üretim yapmadan yalnızca canlandırma yapan oyuncunun ${AB.noRewardDay}. günde ödülü kesilir, ${AB.banDay}. günde canlandırması kapanır.</p>${abuseHTML()}
  ${fcode&&fcode.exp>Date.now()?`<div class="row"><div class="nm">Arkadaş kodun<small>Arkadaşına ver. <span data-cexp="${fcode.exp}">${cleft(fcode.exp)}</span> sonra geçersiz olur</small></div><b class="fcode">${esc(fcode.code)}</b><button class="btn g" data-a="copycode">Kopyala</button><button class="btn g" data-a="newcode">Yeni kod</button></div>`
   :`<div class="row"><div class="nm">Arkadaş kodun<small>Kod 5 dakika geçerlidir. Arkadaşın bu sürede girmezse yeni kod üret.</small></div><button class="btn" data-a="newcode">Kod üret</button></div>`}

  <div class="row"><div class="nm">Arkadaş ekle<small>6 harfli kod</small></div><input id="fadd" class="inp" maxlength="6" placeholder="ABC123" autocomplete="off"><button class="btn" data-a="addfriend">Ekle</button></div>`;
  {const N=NPC();if(N)h+=`<div class="row npcrow"><img class="ic" src="${prev.ev||prev.field}" alt=""><div class="nm">${esc(N.name)} <span class="tag g">Komşu çiftlik</span><small>Seviye ${+N.lv||1} · ${esc(N.d||'Vadinin en eski çiftliği')}</small></div><button class="btn y" data-a="visit" data-k="${esc(N.uid)}">Ziyaret et</button></div>`}
  h+=S.friends.length?S.friends.map(id=>{const f=fcache[id]||{};return`<div class="row"><img class="ic" src="${prev.field}" alt=""><div class="nm">${esc(f.name||'…')}<small>${f.lv?'Seviye '+(+f.lv):''}${f.rot!=null?' · '+(f.rot?f.rot+' çürümüş ekin':'çürümüş ekin yok'):''}</small></div><button class="btn${f.rot?' y':''}" data-a="visit" data-k="${esc(id)}">Ziyaret et</button><button class="btn g" data-a="unfriend" data-k="${esc(id)}" aria-label="Arkadaşı sil">Sil</button></div>`}).join(''):'<p style="margin-top:10px">Henüz arkadaşın yok. Kod üretip arkadaşına ver ya da onun kodunu gir.</p>'};return h}
/* Arkadaşlık karşılıklı: beni ekleyen oyuncular listeme de eklenir (kendi sildiklerim S.unf'te, onlar eklenmez) */
let fInAt=0;async function fMerge(force){if(!Social.ready()||!Social.friendsIncoming||(!force&&Date.now()-fInAt<300000))return 0;fInAt=Date.now();let n=0;const nm=[];
 try{const L=await Social.friendsIncoming();S.friends=S.friends||[];const unf=S.unf||[];for(const r of L){if(!r.uid||S.friends.includes(r.uid)||unf.includes(r.uid))continue;S.friends.push(r.uid);fcache[r.uid]=Object.assign(fcache[r.uid]||{},{name:r.name,lv:r.lv});n++;nm.push(r.name)}
  if(n){save();toast(n===1?nm[0]+' seni arkadaş ekledi, listene eklendi':n+' oyuncu seni arkadaş ekledi, listene eklendi')}}catch(e){}return n}
async function refreshFriends(){renderPage();if(!Social.ready())return;await fMerge(true);S.friends=S.friends||[];const ids=S.friends.slice();if(!ids.length)return;
 const ps=await Social.profiles(ids).catch(()=>({}));for(const id of ids)fcache[id]=Object.assign(fcache[id]||{},ps[id]||{});renderPage();
 await Promise.all(ids.map(async id=>{try{const f=await Social.getFarm(id);if(!f)return;let n=0;for(const o of f.objs||[])if(o&&((o.t==='field'&&o.crop&&CROPS[o.crop]&&cropStage(o)===4)))n++;fcache[id].rot=n}catch(e){}}));if(tab==='arkadaslar')renderPage()}
/* ---------- üst sekmeler ve sayfalar ---------- */
/* Şikâyet ve engelleme (Google Play kullanıcı içeriği kuralı) */
let blk=new Set(),repT=null;
const REPS=[['kufur','Küfür ya da hakaret'],['taciz','Taciz ya da zorbalık'],['kisisel','Kişisel bilgi paylaşıyor'],['uygunsuz','Uygunsuz içerik (cinsel, şiddet, nefret)'],['spam','Reklam ya da spam'],['diger','Başka bir sebep']];
function doBlock(u){return Social.block(u).then(()=>{blk.add(u);toast('Engellendi. Mesajlarını artık görmeyeceksin');if(tab!=='ciftlik')renderPage()}).catch(()=>toast('Engellenemedi, tekrar dene'))}
/* Süreli arkadaş kodu (sunucuda 5 dakika) */
let fcode=null;
const cleft=exp=>{const s=Math.max(0,Math.ceil((exp-Date.now())/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
function codeTick(){if(!fcode)return;if(fcode.exp<=Date.now()){fcode=null;if(tab==='arkadaslar')renderPage();return}document.querySelectorAll('[data-cexp]').forEach(e=>e.textContent=cleft(+e.dataset.cexp))}
/* ---------- Bildirimler ----------
   Yalnızca telefon uygulamasında. Telefonun kendisinde planlanır: sunucuya cihaz kimliği ya da başka bilgi gitmez.
   Ekin hazır olunca, ekin çürümeden 30 dakika önce ve üretim binasında ürün hazır olunca. */
const LN=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.LocalNotifications,NK='bv-bildirim',ROTWARN=30*60000;
let NS=(()=>{const d={ready:1,rot:1,bld:1};try{return Object.assign(d,JSON.parse(localStorage.getItem(NK)||'{}'))}catch(e){return d}})(),nPerm=null;
const nSave=()=>{try{localStorage.setItem(NK,JSON.stringify(NS))}catch(e){}};
async function nCheck(){if(!LN)return null;try{nPerm=(await LN.checkPermissions()).display}catch(e){nPerm=null}return nPerm}
async function nAsk(){if(!LN)return null;try{nPerm=(await LN.requestPermissions()).display}catch(e){}return nPerm}
function nEvents(st,n){const ev=[];
 for(const o of st.objs||[]){if(o.t==='field'&&o.crop&&CROPS[o.crop]){const ready=o.pt+CROPS[o.crop].t*1000,warn=ready+rotMs(o.crop)-ROTWARN;
   if(NS.ready&&ready>n)ev.push({k:'ready',t:ready,i:o.crop,q:1});if(NS.rot&&!o.rv&&warn>n)ev.push({k:'rot',t:warn,i:o.crop,q:1})}
  if(TREE(o)&&o.pt!=null){const b=B[o.t],ready=o.pt+ftMs(o);if(NS.ready&&ready>n)ev.push({k:'ready',t:ready,i:b.fruit,q:b.fq||1})}
  if(o.fe&&o.in!=null&&B[o.t]&&NS.ready&&o.fe>n)ev.push({k:'ready',t:o.fe,i:B[o.t].fruit,q:B[o.t].fq||1})
  if(NS.bld&&o.jobs&&B[o.t])for(const j of o.jobs)if(j.end>n)ev.push({k:'bld',t:j.end,i:j.o,q:j.q,b:B[o.t].n})}
 ev.sort((a,b)=>a.t-b.t);const out=[];
 for(const e of ev){const g=out.find(x=>x.k===e.k&&e.t-x.t0<=5*60000);if(g){g.t=e.k==='rot'?g.t:e.t;g.m[e.i]=(g.m[e.i]||0)+e.q;if(e.b)g.b.add(e.b)}else out.push({k:e.k,t0:e.t,t:e.t,m:{[e.i]:e.q},b:new Set(e.b?[e.b]:[])})}
 const list=m=>Object.entries(m).map(([k,q])=>q+' '+(ITEMS[k]?ITEMS[k].n:k)).join(', ');
 const kv=st.kervan,kx=[];if(kv&&KV()&&st.lv>=KV().lv){if(!kv.here&&kv.until>n&&NS.ready)kx.push({id:990,at:kv.until,title:'Kervan geldi!',body:'Kervan sandıklarını doldurmanı bekliyor. Hepsini yüklersen bonus kazanırsın.'});
  if(kv.here&&kv.cr.some(c=>!c.d)&&NS.rot&&kv.until-3600000>n)kx.push({id:991,at:kv.until-3600000,title:'Kervan 1 saat sonra yola çıkıyor',body:'Boş sandıklar var. Yüklemezsen bonusu kaçıracaksın.'})}
 return kx.concat(out.slice(0,60).map((g,i)=>({id:1000+i,at:g.t,title:g.k==='ready'?'Hasat zamanı':g.k==='rot'?'Ürünlerin çürümek üzere!':'Ürünün hazır',
  body:g.k==='ready'?list(g.m)+' toplanmayı bekliyor.':g.k==='rot'?'30 dakika içinde hasat etmezsen '+list(g.m)+' çürüyecek.':[...g.b].join(', ')+': '+list(g.m)+' hazır.'})))}
async function nClear(){if(!LN)return;try{const p=await LN.getPending();if(p.notifications&&p.notifications.length)await LN.cancel({notifications:p.notifications.map(x=>({id:x.id}))})}catch(e){}}
async function nPlan(){if(!LN)return;await nClear();if(nPerm!=='granted'&&(await nCheck())!=='granted')return;
 const st=visit?visit.me:S;if(!st||(RM&&!Account.signedIn()))return;const evs=nEvents(st,now()+15000);if(!evs.length)return;
 try{await LN.schedule({notifications:evs.map(e=>({id:e.id,title:e.title,body:e.body,schedule:{at:new Date(e.at),allowWhileIdle:true},isExactNotification:false}))})}catch(e){}}
if(LN){const CA=Capacitor.Plugins.App;if(CA){CA.addListener('pause',()=>{nPlan()});CA.addListener('resume',()=>{nClear()})}
 /* Oturum sunucudan geri yüklenene ya da oyuncu giriş yapana kadar bekler (eskiden tek seferlik 4 sn'lik deneme kaçabiliyordu).
    "prompt-with-rationale": Android'de bir kez reddedilmiş ama yeniden sorulabilir durum. */
 nCheck().then(p=>{if(/^prompt/.test(p||'')&&(NS.ready||NS.rot||NS.bld)&&!localStorage.getItem(NK+'-soruldu2')){let n=0;const iv=setInterval(()=>{if(++n>200)return clearInterval(iv);if(RM&&!Account.signedIn())return;
  if(document.hidden||n<2)return;clearInterval(iv);try{localStorage.setItem(NK+'-soruldu2','1')}catch(e){}nAsk()},3000)}})}
function loginWaysHTML(){if(!RM||!Account.signedIn||!Account.signedIn())return '';const g=Account.googleAvailable&&Account.googleAvailable(),em=feat.eposta||eStat&&eStat.linked;
 const r=`${RM&&Account.googleAvailable&&Account.googleAvailable()?`<div class="row"><div class="nm">Google hesabı<small>${gStat&&gStat.linked?'Bağlı. Bu çiftliğe Google ile girebilirsin.':'Bağlarsan çiftlik adını ve şifreni unutsan da Google ile girersin.'}</small></div>${gStat&&gStat.linked?'<b>Bağlı ✓</b>':'<button class="btn" data-a="glink">Bağla</button>'}</div>`:''}
${RM&&(feat.eposta||eStat&&eStat.linked)?`<div class="row"><div class="nm">E-posta<small>${eStat&&eStat.linked?'Bağlı. E-postan ve şifrenle girebilir, şifreni unutursan e-postayla yenileyebilirsin. Adresin sunucuda açık hâliyle saklanmaz.':'Bağlarsan çiftlik adını unutsan da e-postan ve şifrenle girersin; şifreni unutursan e-postayla yenilersin.'}</small></div>${eStat&&eStat.linked?'<b>Bağlı ✓</b>'+(feat.eposta?'<button class="btn g" data-a="elink">Değiştir</button>':'')+'<button class="btn g" data-a="eunlink">Kaldır</button>':'<button class="btn" data-a="elink">Bağla</button>'}</div>`:''}`;
 return '<h2>Giriş yolları</h2>'+(g||em?r:'<p class="note">Google hesabı bağlama telefon uygulamasında çalışır.</p>')+'<p class="note">Çiftlik adın ve şifrenle girmeye her zaman devam edebilirsin.</p>'}
/* Ayarlar sekmesindeki hesap bölümleri */
function accountHTML(){return `<h2>Hesabım</h2>
  <div class="row"><div class="nm">Takma adın<small>Arkadaşların ve forum bunu görür</small></div><b>${esc(myName())}</b><button class="btn g" data-a="rename">Değiştir</button></div>
  <div class="row"><div class="nm">Çiftlik adın<small>Girişte kullanırsın</small></div><b>${esc(S.farm||'—')}</b></div>
  <div class="row"><div class="nm">Şifre<small>İstediğin zaman değiştirebilirsin</small></div><button class="btn g" data-a="pwopen">Değiştir</button></div>
  <div class="row"><div class="nm">Kurtarma kelimeleri<small>Kayıtta verilen 4 kelime. Değiştirilemez, bir daha gösterilmez.</small></div></div>
  <div class="row"><div class="nm">Çıkış yap<small>Bu cihazda bir dahaki girişte şifre sorulur</small></div><button class="btn r" data-a="logout">Çıkış yap</button></div>`}
function blockSilHTML(){return `<h2>Engellediklerin</h2>${blk.size?(names([...blk]),[...blk].map(u=>`<div class="row"><div class="nm">${esc(who(u))}</div><button class="btn g" data-a="unblock" data-k="${esc(u)}">Engeli kaldır</button></div>`).join('')):'<p class="note">Kimseyi engellemedin. Forumda bir mesajın yanındaki "Engelle" düğmesiyle engelleyebilirsin.</p>'}`+(RM&&Account.deleteAccount?`<h2>Hesabı silme</h2><div class="row"><div class="nm">Hesabımı sil<small>Çiftliğin, ambarın, altının, forum mesajların ve pazar ilanların kalıcı olarak silinir. Geri alınamaz.</small></div><button class="btn r" data-a="hsilopen">Hesabımı sil</button></div>`:'')}
function settingsHTML(){const sw=(k,t,d)=>`<label class="sw"><div class="nm">${t}<small>${d}</small></div><input type="checkbox" data-n="${k}"${NS[k]?' checked':''}${LN&&nPerm==='denied'?' disabled':''}></label>`;
 let h='<h1>Ayarlar</h1>'+accountHTML()+loginWaysHTML()+'<h2>Bildirimler</h2>';
 if(!LN)h+='<p class="note">Bildirimler yalnızca telefon uygulamasında çalışır. Buradaki seçimler telefonda da geçerli olur.</p>';
 else if(nPerm==='denied')h+='<div class="warn">Bildirim izni kapalı. Açmak için telefonunun <b>Ayarlar → Uygulamalar → Bereket Vadisi → Bildirimler</b> bölümüne gir.</div>';
 else if(nPerm!=='granted')h+='<div class="row"><div class="nm">Bildirim izni<small>Bildirim gönderebilmemiz için telefonun izin vermesi gerekiyor.</small></div><button class="btn" data-a="nperm">İzin ver</button></div>';
 h+=sw('ready','Ekin hazır olduğunda','Hasat zamanı gelince haber verir.')+sw('rot','Ekin çürümeden 30 dakika önce','Arkadaşın canlandırmadan önce kendin kurtar.')+sw('bld','Üretim binasında ürün hazır olduğunda','Fırın, değirmen gibi binalarda iş bitince haber verir.');
 h+='<p class="note">Bildirimler telefonunun içinde planlanır, sunucuya bilgi gönderilmez. Oyun açıkken bildirim gelmez. Telefonun pil tasarrufu bildirimleri birkaç dakika geciktirebilir.</p>';
 h+=blockSilHTML();
 h+=contactHTML();
 h+='<h2>Hakkında</h2><div class="row"><div class="nm">Gizlilik politikası<small>Hangi bilgilerin tutulduğu ve nasıl silindiği</small></div><a class="btn g" href="https://zorkanstudio-glitch.github.io/bereket-vadisi/gizlilik.html" target="_blank" rel="noopener">Aç</a></div>';
 return h}
document.addEventListener('change',e=>{const k=e.target.dataset&&e.target.dataset.n;if(!k)return;NS[k]=e.target.checked?1:0;nSave();
 if(e.target.checked&&LN&&nPerm!=='granted')nAsk().then(()=>{if(tab==='ayarlar')renderPage()})});
/* Bu cihazda girilen çiftlik adları (yalnızca cihazda; şifre tutulmaz). Girişte seçilebilsin diye. */
const FL='bv-ciftlikler',fkey=f=>String(f||'').trim().toLocaleLowerCase('tr-TR');
function farmsGet(){try{const l=JSON.parse(localStorage.getItem(FL)||'[]');return Array.isArray(l)?l.filter(x=>typeof x==='string'&&x.trim()).slice(0,6):[]}catch(e){return[]}}
function farmRemember(f){f=String(f||'').replace(/\s+/g,' ').trim();if(!f)return;const l=farmsGet().filter(x=>fkey(x)!==fkey(f));l.unshift(f);try{localStorage.setItem(FL,JSON.stringify(l.slice(0,6)))}catch(e){}}
function farmForget(f){try{localStorage.setItem(FL,JSON.stringify(farmsGet().filter(x=>fkey(x)!==fkey(f))))}catch(e){}}
/* Google ile giriş durumu (Hesabım bölümü için) */
let gStat=null,gTok=null,eStat=null,eF=null,feat={};
function ekeep(){if(sheet==='ekod'&&eF&&eF.sent){if($('#ecode'))eF.code=$('#ecode').value;if($('#rn1'))eF.nick={a:$('#rn1').value.trim(),b:$('#rn2').value.trim()};if($('#efarm'))eF.farm=$('#efarm').value}}
function eStatLoad(){if(RM&&feat.eposta&&Account.signedIn())Account.emailStatus().then(st=>{eStat=st;if(tab==='arkadaslar'||tab==='ayarlar')renderPage()})}
if(RM&&Account.feats)Account.feats().then(f=>{feat=f||{};if(sheet==='giris'||sheet==='kurtar'){const v=['lfarm','lpw','kfarm','kw'].map(i=>$('#'+i)&&$('#'+i).value);renderSheet();['lfarm','lpw','kfarm','kw'].forEach((i,k)=>{if($('#'+i)&&v[k]!=null)$('#'+i).value=v[k]})}if(tab==='arkadaslar'||tab==='ayarlar'){eStatLoad();renderPage()}});
const gCancelled=e=>/cancel|iptal|vazgeç|aborted/i.test(String(e&&(e.message||e.code)||''));
function gStatLoad(){if(RM&&Account.googleAvailable&&Account.googleAvailable()&&Account.signedIn())Account.googleStatus().then(st=>{gStat=st;if(tab==='arkadaslar'||tab==='ayarlar')renderPage()})}
const TABS=['ciftlik','arkadaslar','coop','kayitlar','forum','ayarlar'];let ksub='para',tab='ciftlik',fview=null,forum=[],fsub=false;const pcache={};
function showTab(n){if(!TABS.includes(n))n='ciftlik';if((n==='arkadaslar'||n==='ayarlar')&&!gStat)gStatLoad();if((n==='arkadaslar'||n==='ayarlar')&&!eStat)eStatLoad();if(n==='ayarlar'&&LN)nCheck().then(()=>{if(tab==='ayarlar')renderPage()});if(n!=='ciftlik'&&visit)endVisit();if(n!==tab)closeSheet();tab=n;
 document.querySelectorAll('#topnav a').forEach(a=>{const on=a.dataset.tab===n;a.classList.toggle('on',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 document.body.classList.toggle('onpage',n!=='ciftlik');$('#page').hidden=n==='ciftlik';
 if(n==='coop'){renderPage();if(csub==='birlik')blLoad();else cpLoad()}else if(n==='arkadaslar')refreshFriends();else if(n==='forum'){fview=null;if(!fsub&&Social.ready()){fsub=true;Social.forumSubscribe(l=>{forum=l;names(l.map(p=>p.u));if(tab==='forum')renderPage()})}renderPage()}else renderPage()}
addEventListener('hashchange',()=>showTab(location.hash.slice(1)));
function names(ids){const need=[...new Set(ids)].filter(id=>!(id in pcache));if(!need.length||!Social.ready())return;need.forEach(id=>pcache[id]=null);
 Social.profiles(need).then(ps=>{for(const id of need)pcache[id]=ps[id]||{name:''};if(tab==='forum'||tab==='kayitlar')renderPage();if(sheet==='pazar')mkRender()})}
const who=u=>u===Social.me().uid?'Sen':(pcache[u]&&pcache[u].name)||'Bir çiftçi';
function ago(t){const d=(now()-t)/1000;if(d<60)return'az önce';if(d<3600)return Math.floor(d/60)+' dk önce';if(d<86400)return Math.floor(d/3600)+' sa önce';return new Date(t).toLocaleDateString('tr-TR',{day:'numeric',month:'long'})}
function dayLabel(t){const a=new Date(t),b=new Date();const k=x=>x.getFullYear()+'-'+x.getMonth()+'-'+x.getDate();if(k(a)===k(b))return'Bugün';b.setDate(b.getDate()-1);if(k(a)===k(b))return'Dün';return a.toLocaleDateString('tr-TR',{day:'numeric',month:'long',year:'numeric'})}
/* ---------- Pazar yeri: oyuncular arası alım satım. Kurallar game_config > market ----------
   Supabase: ilanlar market_listings tablosunda, her işlem sunucudaki act() ile (list/buy/cancel/ack).
   Claude sürümü: ilanlarım market/<uid>, alımlarım mbuys/<uid>. Alıcı öder ve ürünü hemen alır; satıcının
   oyunu alımı görünce satışı kesinleştirip parayı yazar. Aynı ilanı iki kişi alırsa ilk alan kazanır, öbürüne iade edilir. */
const MK=Object.assign({slots:1,slotEvery:5,hours:24,merchantPct:50,maxQ:10,floor:{}},DATA.market||{});
/* Tezgâh sayısı: başlangıçta 1, her 5 seviyede +1 */
const mkSlots=()=>(MK.slots||1)+Math.floor(S.lv/Math.max(1,MK.slotEvery||5)),mkNextLv=()=>(Math.floor(S.lv/Math.max(1,MK.slotEvery||5))+1)*Math.max(1,MK.slotEvery||5);
const mkFloor=k=>MK.floor[k]!=null?+MK.floor[k]:1;
const mkMerch=(k,q,p)=>Math.min(p,Math.max(mkFloor(k)*q,Math.round(ITEMS[k].p*q*MK.merchantPct/100)));
let mkRows=null,mkBuys=[],mkTab='al',mkF='herkes',mkForm={k:null,q:1,p:null},mkTick=0,mkLoading=false;const mkSeen=new Set();
const mkMe=()=>Social.ready()?Social.me().uid:null;
async function mkLoad(){if(mkLoading||visit||!Social.ready()||(RM&&!Account.signedIn()))return;mkLoading=true;
 try{if(RM){mkRows=await Social.mktRows();mkNotify()}
  else if(Social.mktGet){const r=await Social.mktGet();mkBuys=r.buys;mkProcess(r.listings);mkRows=r.listings}
  names(mkRows.map(l=>l.seller).concat(mkRows.map(l=>l.buyer).filter(Boolean)))}
 catch(e){console.warn('pazar',e)}finally{mkLoading=false}if(sheet==='pazar')mkRender()}
function mkRender(){const a=document.activeElement;if(a&&/^mk[QP]$/.test(a.id))return;renderSheet()}
/* Supabase: sunucunun ödediği satışları kayıtlara yaz, sonra "görüldü" işaretle */
function mkNotify(){const me=mkMe();S.mkAck=S.mkAck||[];let ch=0;
 for(const l of mkRows)if(l.seller===me&&(l.status==='sold'||l.status==='merchant')&&!l.seen&&!mkSeen.has(l.id)){mkSeen.add(l.id);
  if(!S.mkAck.includes(l.id)){S.mkAck.push(l.id);mlogAdd(+l.paid,l.status==='sold'?'Pazarda satıldı: '+l.q+' '+ITEMS[l.item].n:'Tüccar aldı: '+l.q+' '+ITEMS[l.item].n,l.item);
   toast(l.status==='sold'?'Pazarda '+l.q+' '+ITEMS[l.item].n+' satıldı: +'+l.paid+' altın':'Tüccar '+l.q+' '+ITEMS[l.item].n+' aldı: +'+l.paid+' altın');ch=1}
  srv({op:'ack',id:l.id})}
 if(S.mkAck.length>100)S.mkAck.splice(0,S.mkAck.length-100);if(ch){save();hud()}}
/* Claude sürümü: satıcı ve alıcı tarafındaki kesinleştirme */
function mkProcess(all){const me=mkMe();S.mk=S.mk||[];S.mkb=S.mkb||[];let a=0,b=0;
 for(const l of S.mk){if(l.status!=='open')continue;const bs=mkBuys.filter(x=>x.lid===l.id&&x.u!==me).sort((p,q)=>p.t-q.t);
  if(bs.length){l.status='sold';l.buyer=bs[0].u;l.paid=l.price;l.done=now();money(l.price,'Pazarda satıldı: '+l.q+' '+ITEMS[l.item].n,l.item);toast('Pazarda '+l.q+' '+ITEMS[l.item].n+' satıldı: +'+l.price+' altın');a=1}
  else if(l.exp<=now()){l.status='merchant';l.paid=mkMerch(l.item,l.q,l.price);l.done=now();money(l.paid,'Tüccar aldı: '+l.q+' '+ITEMS[l.item].n,l.item);a=1}}
 for(const x of S.mkb){if(x.st!=='bekle')continue;const L=all.find(l=>l.id===x.lid&&l.seller===x.seller);
  if(L&&L.status==='open')continue;if(!L&&now()-x.t<7*864e5)continue;
  if(L&&L.status==='sold'&&L.buyer===me){x.st='ok';b=1;continue}
  x.st='iade';const back=Math.min(have(x.item),x.q);give(x.item,-back);money(Math.round(x.price*back/x.q),'Pazar iadesi: '+ITEMS[x.item].n,x.item);toast('Başka biri senden önce aldı, '+ITEMS[x.item].n+' parası iade edildi');b=1}
 const old=S.mk.filter(l=>l.status!=='open');if(old.length>30){const drop=new Set(old.slice(0,old.length-30));S.mk=S.mk.filter(l=>!drop.has(l))}
 if(S.mkb.length>100)S.mkb.splice(0,S.mkb.length-100);
 if(a){Social.mktSetMine(S.mk).catch(()=>{});const mine=new Map(S.mk.map(l=>[l.id,l]));for(let i=0;i<all.length;i++)if(all[i].seller===me&&mine.has(all[i].id))all[i]=Object.assign({},mine.get(all[i].id),{seller:me})}
 if(b)Social.mktSetBuys(S.mkb).catch(()=>{});if(a||b){save();hud()}}
function mkMine(){const me=mkMe();if(!RM)return(S.mk||[]).slice().reverse();return(mkRows||[]).filter(l=>l.seller===me)}
function mkOpen(){const me=mkMe(),n=now(),taken=new Set(mkBuys.map(x=>x.lid));
 return(mkRows||[]).filter(l=>l.status==='open'&&l.exp>n&&l.seller!==me&&ITEMS[l.item]&&!taken.has(l.id)&&(mkF==='herkes'||(S.friends||[]).includes(l.seller))).sort((p,q)=>p.price/p.q-q.price/q.q)}
function pazarHTML(){$('#shTabs').innerHTML=[['al','Satın al'],['tezgah','Tezgâhım']].map(([k,n])=>`<button data-a="mktab" data-k="${k}" class="${mkTab===k?'on':''}">${n}</button>`).join('');
 if(!Social.ready())return'<p>Pazar yeri için çevrimiçi bağlantı gerekiyor.</p>';const f=v=>(+v).toLocaleString('tr-TR');let h='';
 if(mkTab==='al'){h+=`<p class="sub">Öbür çiftçilerin tezgâhları. Ödediğin altın doğrudan satıcıya gider. Ambarında ${S.cap-invTotal()} boş yer var.</p><div class="seg"><button class="${mkF==='herkes'?'on':''}" data-a="mkf" data-k="herkes">Herkes</button><button class="${mkF==='arkadas'?'on':''}" data-a="mkf" data-k="arkadas">Arkadaşlarım</button></div>`;
  if(mkRows===null)return h+'<p>Yükleniyor…</p>';const L=mkOpen();
  if(!L.length)h+=`<p>${mkF==='arkadas'?'Arkadaşlarının tezgâhında şu an ürün yok.':'Pazarda şu an satılık ürün yok. İlk tezgâhı sen kur!'}</p>`;
  h+=L.map(l=>`<div class="row">${img(l.item,'ic')}<div class="nm">${ITEMS[l.item].n} ×${l.q}<small>${esc(who(l.seller))} · tanesi ${f(Math.round(l.price/l.q*10)/10)} · ${fmt((l.exp-now())/1000)} kaldı</small></div><span class="price">${img('coin')}${f(l.price)}</span><button class="btn" data-a="mkbuy" data-k="${esc(String(l.id))}" ${S.coins<l.price||invTotal()+l.q>S.cap?'disabled':''}>Al</button></div>`).join('');return h}
 const mine=mkMine(),open=mine.filter(l=>l.status==='open'),ks=Object.keys(S.inv).filter(k=>S.inv[k]>0&&ITEMS[k]);
 if(!mkForm.k||!have(mkForm.k))mkForm={k:ks[0]||null,q:1,p:null};
 h+=`<p class="sub">Tezgâh ${open.length} / ${mkSlots()} (her tezgâha en fazla ${MK.maxQ} ürün · ${mkNextLv()}. seviyede +1 tezgâh) · Ürünler ${MK.hours} saat satışta kalır. Satılmazsa tüccar ürün değerinin %${MK.merchantPct}'sini (en az taban fiyatı) öder, ama senin fiyatından fazlasını değil. Fiyat en az tohum fiyatı, üst sınır yok.</p>`;
 if(!ks.length)h+='<p>Ambarın boş. Satacak bir şey yok.</p>';
 else if(open.length>=mkSlots())h+='<p>Tezgâhın dolu. Bir ürün satılınca ya da iptal edince yer açılır.</p>';
 else{const k=mkForm.k,mq=Math.min(have(k),MK.maxQ),q=Math.max(1,Math.min(mq,+mkForm.q||1)),p=mkForm.p==null?Math.max(mkFloor(k),ITEMS[k].p)*q:mkForm.p;
  h+=`<div class="mkform"><label>Ürün<select id="mkI">${ks.map(x=>`<option value="${x}" ${x===k?'selected':''}>${ITEMS[x].n} (${have(x)})</option>`).join('')}</select></label>
  <label>Adet<input id="mkQ" class="inp" type="number" min="1" max="${mq}" value="${q}" inputmode="numeric"></label>
  <label>Toplam fiyat<input id="mkP" class="inp" type="number" min="${mkFloor(k)*q}" value="${p}" inputmode="numeric"></label>
  <small id="mkH">${mkHint()}</small><button class="btn y" data-a="mklist">Tezgâha koy</button></div>`}
 if(mkRows===null&&RM)return h+'<p>Yükleniyor…</p>';
 if(mine.length)h+='<h3 class="mkh">Ürünlerim</h3>'+mine.slice(0,30).map(l=>{const st=l.status==='open'?(l.exp>now()?fmt((l.exp-now())/1000)+' kaldı':'Süre doldu, tüccara gidiyor'):l.status==='sold'?'Satıldı · '+esc(who(l.buyer||''))+' · +'+f(l.paid):l.status==='merchant'?'Tüccar aldı · +'+f(l.paid):'İptal edildi';
  return`<div class="row" style="${l.status==='open'?'':'opacity:.7'}">${img(l.item,'ic')}<div class="nm">${ITEMS[l.item].n} ×${l.q}<small>${st}</small></div><span class="price">${img('coin')}${f(l.price)}</span>${l.status==='open'&&l.exp>now()?`<button class="btn g" data-a="mkcancel" data-k="${esc(String(l.id))}">İptal</button>`:''}</div>`}).join('');
 return h}
function mkHint(){const k=mkForm.k;if(!k)return'';const q=Math.max(1,+mkForm.q||1),fl=mkFloor(k)*q,p=mkForm.p==null?Math.max(mkFloor(k),ITEMS[k].p)*q:Math.max(fl,+mkForm.p||0);return`En az ${fl} altın · ambar değeri ${ITEMS[k].p*q} · satılmazsa tüccar ${mkMerch(k,q,p)} öder`}
document.addEventListener('input',e=>{const id=e.target.id;if(!/^mk[IQP]$/.test(id))return;
 if(id==='mkI'){mkForm={k:e.target.value,q:Math.min(have(e.target.value),MK.maxQ),p:null};return renderSheet()}
 if(id==='mkQ'){mkForm.q=+e.target.value;if(mkForm.p==null||mkForm.autoP){const q=Math.max(1,+e.target.value||1);mkForm.p=Math.max(mkFloor(mkForm.k),ITEMS[mkForm.k].p)*q;mkForm.autoP=1;const P=$('#mkP');if(P){P.value=mkForm.p;P.min=mkFloor(mkForm.k)*q}}}
 if(id==='mkP'){mkForm.p=+e.target.value;mkForm.autoP=0}const H=$('#mkH');if(H)H.textContent=mkHint()});
async function mkList(){const k=mkForm.k,q=Math.floor(+($('#mkQ')||{}).value||0),p=Math.floor(+($('#mkP')||{}).value||0);
 if(!k||!ITEMS[k])return;if(q<1||q>MK.maxQ)return toast('Adet 1 ile '+MK.maxQ+' arasında olmalı');if(have(k)<q)return toast('Ambarda o kadar '+ITEMS[k].n+' yok');
 if(p<mkFloor(k)*q)return toast('Fiyat en az '+mkFloor(k)*q+' altın olmalı');if(p>1e8)return toast('Fiyat çok yüksek');
 if(mkMine().filter(l=>l.status==='open').length>=mkSlots())return toast('Tezgâhın dolu');
 if(RM){act(()=>give(k,-q));srv({op:'list',item:k,q,price:p});await srvWait();mkForm={k:null,q:1,p:null};if(!lastRej.some(x=>x.op&&x.op.op==='list'))toast(ITEMS[k].n+' tezgâha kondu');await mkLoad();hud();return renderSheet()}
 give(k,-q);S.mk=S.mk||[];S.mk.push({id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),item:k,q,price:p,t:now(),exp:now()+MK.hours*3600e3,status:'open'});
 mkForm={k:null,q:1,p:null};save();hud();try{await Social.mktSetMine(S.mk)}catch(e){toast('Pazara bağlanılamadı, sonra tekrar denenecek')}toast(ITEMS[k].n+' tezgâha kondu');await mkLoad();renderSheet()}
async function mkBuy(id){const l=(mkRows||[]).find(x=>String(x.id)===id);if(!l||l.status!=='open'||l.exp<=now())return toast('Bu ürün artık satışta değil');
 if(S.coins<l.price)return toast('Altının yetmiyor');if(invTotal()+l.q>S.cap)return toast('Ambarında yer yok');const nm=l.q+' '+ITEMS[l.item].n;
 if(RM){srv({op:'mkbuy',id:l.id});await srvWait();if(!lastRej.some(x=>x.op&&x.op.op==='mkbuy')){mlogAdd(-l.price,'Pazardan alındı: '+nm,l.item);toast(nm+' alındı');save()}await mkLoad();return}
 await mkLoad();const L=(mkRows||[]).find(x=>String(x.id)===id);if(!L||L.status!=='open'||mkBuys.some(x=>x.lid===L.id))return toast('Bu ürün artık satışta değil');
 money(-L.price,'Pazardan alındı: '+nm,L.item);give(L.item,L.q);S.mkb=S.mkb||[];const b={lid:L.id,seller:L.seller,t:now(),price:L.price,item:L.item,q:L.q,st:'bekle'};S.mkb.push(b);mkBuys.push(Object.assign({u:mkMe()},b));
 save();hud();Social.mktSetBuys(S.mkb).catch(()=>{});toast(nm+' alındı');renderSheet()}
async function mkCancel(id){if(RM){const l=mkMine().find(x=>String(x.id)===id);if(!l)return;if(invTotal()+l.q>S.cap)return toast('Ambarında yer yok');
  act(()=>give(l.item,l.q));srv({op:'cancel',id:l.id});await srvWait();await mkLoad();hud();return renderSheet()}
 await mkLoad();const l=(S.mk||[]).find(x=>x.id===id);if(!l||l.status!=='open')return toast('Bu ürün satıldı');if(invTotal()+l.q>S.cap)return toast('Ambarında yer yok');
 l.status='cancelled';l.done=now();give(l.item,l.q);save();hud();Social.mktSetMine(S.mk).catch(()=>{});toast('İlan kaldırıldı');renderSheet()}
function money(d,s,ic){if(!d)return;S.coins+=d;mlogAdd(d,s,ic)}
/* yalnızca kayıt defterine yazar, kasayı değiştirmez (sunucunun zaten yaptığı ödemeler için) */
function mlogAdd(d,s,ic){if(!d)return;S.mlog=S.mlog||[];const l=S.mlog[S.mlog.length-1];
 if(l&&l.s===s&&Math.sign(l.d)===Math.sign(d)&&now()-l.t<120000){l.d+=d;l.n=(l.n||1)+1;l.t=now()}else S.mlog.push({t:now(),d,s,ic:iconURL[ic]?ic:'coin'});
 if(S.mlog.length>300)S.mlog.splice(0,S.mlog.length-300);if(tab==='kayitlar')renderPage()}
function visitEntry(u,t){const L=S.vlog=S.vlog||[];for(let i=L.length-1;i>=Math.max(0,L.length-40);i--){const e=L[i];if(e.u===u&&Math.abs(e.t-t)<30*60000)return e}
 const e={t:t||now(),u,rev:{}};L.push(e);L.sort((a,b)=>a.t-b.t);if(L.length>200)L.splice(0,L.length-200);return e}
function renderPage(){if(tab==='ciftlik')return;const P=$('#page');let h='';
 if(tab==='arkadaslar'){h+='<h1>Arkadaşlarım</h1>'+friendsHTML()}
 else if(tab==='coop')h+=`<h1>CO-OP</h1><div class="seg" role="tablist">${[['coop','Co-op'],['birlik','Birlik']].map(([k,n])=>`<button role="tab" aria-selected="${csub===k}" class="${csub===k?'on':''}${k==='birlik'&&blDot()?' cpdot':''}" data-a="csub" data-k="${k}">${n}</button>`).join('')}</div>`+(csub==='birlik'?birlikHTML():coopHTML());
 else if(tab==='kayitlar'){const M=visit?visit.me:S;h+=`<h1>Kayıtlar</h1><div class="seg" role="tablist"><button role="tab" aria-selected="${ksub==='para'}" class="${ksub==='para'?'on':''}" data-a="ksub" data-k="para">Gelir ve gider</button><button role="tab" aria-selected="${ksub==='ziy'}" class="${ksub==='ziy'?'on':''}" data-a="ksub" data-k="ziy">Arkadaş yardımları</button><button role="tab" aria-selected="${ksub==='hed'}" class="${ksub==='hed'?'on':''}" data-a="ksub" data-k="hed">Hediyeler</button><button role="tab" aria-selected="${ksub==='akis'}" class="${ksub==='akis'?'on':''}" data-a="ksub" data-k="akis">Akışlar</button></div>`;
  if(ksub==='akis')h+=feedHTML();
  else if(ksub==='hed')h+=giftLogHTML();
  else if(ksub==='para'){const L=M.mlog||[],td=dayLabel(now());let gi=0,go=0;for(const e of L)if(dayLabel(e.t)===td){if(e.d>0)gi+=e.d;else go-=e.d}
   const f=v=>v.toLocaleString('tr-TR');
   h+=`<div class="sum"><div><small>Kasada</small><b>${img('coin')}${f(M.coins)}</b></div><div><small>Bugün gelen</small><b class="pos">${gi?'+'+f(gi):'0'}</b></div><div><small>Bugün giden</small><b class="neg">${go?'−'+f(go):'0'}</b></div><div><small>Bugün net</small><b class="${gi-go<0?'neg':'pos'}">${gi-go<0?'−':gi-go>0?'+':''}${f(Math.abs(gi-go))}</b></div></div>`;
   if(!L.length)h+='<p>Henüz para hareketi yok. Tohum ektiğinde, pazarda sattığında, sipariş teslim ettiğinde burada görünecek.</p>';
   const days={};for(const e of L){const k=dayLabel(e.t);(days[k]=days[k]||[]).push(e)}
   for(const k of Object.keys(days).reverse()){const es=days[k];const di=es.reduce((a,e)=>a+(e.d>0?e.d:0),0),dg=es.reduce((a,e)=>a+(e.d<0?-e.d:0),0);
    h+=`<h2>${k} ${di?`<span class="pos">+${f(di)}</span>`:''} ${dg?`<span class="neg">−${f(dg)}</span>`:''}</h2>`;
    h+=es.slice().reverse().map(e=>`<div class="row mrow">${img(e.ic,'ic')}<div class="nm">${esc(e.s)}${e.n>1?` <span class="cnt">×${e.n}</span>`:''}<small>${new Date(e.t).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'})}</small></div><b class="amt ${e.d<0?'neg':'pos'}">${e.d<0?'−':'+'}${f(Math.abs(e.d))}</b></div>`).join('')}}
  else{const L=(M.vlog||[]).filter(e=>Object.values(e.rev||{}).concat(Object.values(e.bst||{})).some(v=>v>0));names(L.map(e=>e.u));
   if(!L.length)h+='<p>Henüz kimse çiftliğine yardım etmedi. Arkadaşların uğrayıp çürüyen ekinlerini canlandırdığında ya da büyüyen ekinlerine bereket kattığında burada görünür.</p>';let day='';
   for(const e of L.slice().reverse()){const dl=dayLabel(e.t);if(dl!==day){day=dl;h+=`<h2>${dl}</h2>`}
    const lst=a=>a.length>1?a.slice(0,-1).join(', ')+' ve '+a[a.length-1]:a[0],lc=c=>ITEMS[c].n.toLocaleLowerCase('tr-TR'),rv=e.rev||{},bs=e.bst||{};
    const parts=Object.keys(rv).filter(c=>ITEMS[c]&&rv[c]).map(c=>rv[c]+' ölü '+lc(c)),bp=Object.keys(bs).filter(c=>ITEMS[c]&&bs[c]).map(c=>bs[c]+' '+lc(c));
    const txt=' ziyaret etti ve '+[parts.length?lst(parts)+' hasadını canlandırdı':'',bp.length?lst(bp)+' ekinine bereket kattı ✨':''].filter(Boolean).join(', ');
    h+=`<div class="row">${img(Object.keys(rv).concat(Object.keys(bs)).find(c=>ITEMS[c])||'box','ic')}<div class="nm"><b>${esc(who(e.u))}</b>${txt}<small>${new Date(e.t).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'})}</small></div></div>`}}}
 else if(tab==='ayarlar'){h+=settingsHTML()}
 else if(tab==='forum'){h+='<h1>Forum</h1>';const FV=forum.filter(p=>!blk.has(p.u));
  if(!Social.ready())h+='<p>Forum için çevrimiçi bağlantı gerekiyor. Oyunu Claude üzerinden açtığında konulara katılabilirsin.</p>';
  else if(!fview){const tops=FV.filter(p=>!p.re),rep={};for(const p of FV)if(p.re)(rep[p.re]=rep[p.re]||[]).push(p);
   const last=p=>Math.max(p.t,...(rep[p.id]||[]).map(r=>r.t));tops.sort((a,b)=>last(b)-last(a));
   h+=`<form class="post" data-f="topic"><input class="inp" id="ftitle" maxlength="80" placeholder="Konu başlığı" required><textarea class="inp" id="fbody" maxlength="1000" rows="3" placeholder="Ne düşünüyorsun? Takas, ipucu, arkadaş arama…" required></textarea><small class="note">Gerçek ad, telefon, e-posta, adres gibi kişisel bilgi paylaşma.</small><button class="btn" type="submit">Konu aç</button></form>`;
   h+=tops.length?tops.map(p=>`<button class="topic" data-a="ftopic" data-k="${esc(p.id)}"><b>${esc(p.title||'(başlıksız)')}</b><small>${esc(who(p.u))} · ${ago(last(p))} · ${(rep[p.id]||[]).length} yanıt</small></button>`).join(''):'<p>Henüz konu yok. İlk konuyu sen aç!</p>'}
  else{const p=FV.find(x=>x.id===fview);if(!p){fview=null;return renderPage()}const rs=FV.filter(x=>x.re===p.id).sort((a,b)=>a.t-b.t);const me=Social.me().uid;
   const msg=(x,top)=>`<article class="msg${top?' top':''}"><header><b>${esc(who(x.u))}</b><small>${ago(x.t)}</small>${x.u===me?`<button class="btn g sm" data-a="fdel" data-k="${esc(x.id)}">Sil</button>`:`<button class="btn g sm" data-a="frep" data-k="${esc(x.id)}">Şikâyet</button><button class="btn g sm" data-a="fblock" data-k="${esc(x.u)}">Engelle</button>`}</header>${top?`<h2>${esc(x.title)}</h2>`:''}<p>${esc(x.body)}</p></article>`;
   h+=`<button class="btn g" data-a="fback">← Konular</button>`+msg(p,1)+rs.map(r=>msg(r)).join('')+`<form class="post" data-f="reply"><textarea class="inp" id="fbody" maxlength="1000" rows="3" placeholder="Yanıt yaz" required></textarea><button class="btn" type="submit">Yanıtla</button></form>`}}
 const a=document.activeElement,keep=a&&P.contains(a)&&a.id?[a.id,a.value,a.selectionStart]:null;const vals={};P.querySelectorAll('input[id],textarea[id]').forEach(x=>vals[x.id]=x.value);
 const vk=tab+'|'+fview,same=P.dataset.v===vk;P.dataset.v=vk;P.innerHTML='<div class="pg">'+h+'</div>';if(same)for(const id in vals){const x=document.getElementById(id);if(x)x.value=vals[id]}if(same&&keep){const x=document.getElementById(keep[0]);if(x){x.focus();try{x.setSelectionRange(keep[2],keep[2])}catch(e){}}}}
document.addEventListener('submit',e=>{const f=e.target.closest('form[data-f]');if(!f)return;e.preventDefault();const btn0=f.querySelector('button[type=submit]');
 if(RM&&f.dataset.f==='login')return busy(btn0,async()=>{try{await Account.login($('#lfarm').value,$('#lpw').value,$('#lrem').checked);farmRemember($('#lfarm').value);toast('Çiftliğin yükleniyor…');location.reload()}catch(e){$('#lpw').value='';toast(Account.message(e))}});
 if(RM&&f.dataset.f==='elogin')return busy(btn0,async()=>{try{const r=await Account.emailLogin($('#eem').value.trim(),$('#epw').value,$('#erem').checked);farmRemember(r.farm);toast('Çiftliğin yükleniyor…');location.reload()}catch(e){$('#epw').value='';toast(Account.message(e))}});
 if(RM&&f.dataset.f==='recover')return busy(btn0,async()=>{const p1=$('#kp1').value,p2=$('#kp2').value;if(p1!==p2)return toast('Yeni şifreler aynı değil');const er=pwErr(p1,$('#kfarm').value);if(er)return toast(er);
  try{await Account.recover($('#kfarm').value,$('#kw').value,p1);farmRemember($('#kfarm').value);toast('Şifren yenilendi, çiftliğin yükleniyor…');location.reload()}catch(e){toast(Account.message(e).replace('Çiftlik adı ya da şifre','Çiftlik adı ya da kurtarma kelimeleri'))}});
 if(f.dataset.f==='contact'){const v=($('#ctbody').value||'').trim();if(v.length<5)return toast('Biraz daha ayrıntı yaz (en az 5 karakter)');ctBusy=true;
  return busy(btn0,async()=>{try{await Social.msgSend(ctK,v,ctApp());$('#ctbody').value='';toast('Mesajın bize ulaştı, teşekkürler! 💚');await ctLoad()}catch(e){toast(e.message||'Gönderilemedi, tekrar dene')}ctBusy=false;renderPage()})}
 if(RM&&f.dataset.f==='hsil')return busy(btn0,async()=>{if(!$('#hs2').checked)return toast('Önce onay kutusunu işaretle');
  try{await Account.deleteAccount(S.farm,$('#hs1').value)}catch(e){return toast(Account.message(e))}
  farmForget(S.farm);
  SQ=[];clearTimeout(sqT);try{sessionStorage.setItem('bv-silindi','1')}catch(e){}location.reload()});
 if(RM&&f.dataset.f==='pwchange')return busy(btn0,async()=>{const p1=$('#sp1').value,p2=$('#sp2').value;if(p1!==p2)return toast('Yeni şifreler aynı değil');const er=pwErr(p1,S.farm);if(er)return toast(er);
  try{await Account.changePassword($('#sp0').value,p1);closeSheet();toast('Şifren değiştirildi')}catch(e){toast(e.code==='hatali'?'Şu anki şifre yanlış':Account.message(e))}});
 if(f.dataset.f==='login')return busy(btn0,async()=>{if(now()<failUntil)return toast('Çok fazla deneme. '+Math.ceil((failUntil-now())/1000)+' sn sonra tekrar dene');
  if(await Auth.checkPassword(S.auth,$('#lpw').value)){fails=0;setOpen($('#lrem').checked);locked=false;closeSheet(true);toast('Hoş geldin, '+myName()+'!');if(!S.intro){S.intro=1;save();openHelp()}}
  else{fails++;if(fails>=5){fails=0;failUntil=now()+30000}$('#lpw').value='';toast('Şifre yanlış')}});
 if(f.dataset.f==='recover')return busy(btn0,async()=>{if(now()<failUntil)return toast('Çok fazla deneme. '+Math.ceil((failUntil-now())/1000)+' sn sonra tekrar dene');
  const p1=$('#kp1').value,p2=$('#kp2').value;if(p1!==p2)return toast('Yeni şifreler aynı değil');const er=pwErr(p1,S.farm);if(er)return toast(er);
  if(!await Auth.checkWords(S.auth,$('#kw').value)){fails++;if(fails>=5){fails=0;failUntil=now()+60000}return toast('Kurtarma kelimeleri eşleşmedi')}
  fails=0;S.auth=await Auth.setPassword(S.auth,p1);save();if(Social.ready())Social.saveAccount(S.auth).catch(()=>{});setOpen(false);locked=false;closeSheet(true);toast('Şifren yenilendi, hoş geldin!')});
 if(f.dataset.f==='pwchange')return busy(btn0,async()=>{const p1=$('#sp1').value,p2=$('#sp2').value;if(p1!==p2)return toast('Yeni şifreler aynı değil');const er=pwErr(p1,S.farm);if(er)return toast(er);
  if(!await Auth.checkPassword(S.auth,$('#sp0').value))return toast('Şu anki şifre yanlış');S.auth=await Auth.setPassword(S.auth,p1);save();if(Social.ready())Social.saveAccount(S.auth).catch(()=>{});closeSheet();toast('Şifren değiştirildi')});if(!Social.ready())return toast('Bağlantı yok');
 const body=$('#fbody').value.trim();if(!body)return;const ttl=f.dataset.f==='topic'?$('#ftitle').value:'';if(hasPII(body+' '+ttl))return toast('Telefon, e-posta ya da kimlik numarası gibi kişisel bilgi paylaşılamaz');const btn=f.querySelector('button');btn.disabled=true;
 const p=f.dataset.f==='topic'?{title:$('#ftitle').value.trim()||'Başlıksız',body}:{body,re:fview};
 Social.forumPost(p).then(()=>{f.reset();toast(p.re?'Yanıt gönderildi':'Konu açıldı')}).catch(()=>toast('Gönderilemedi — yazma izni yok')).finally(()=>{btn.disabled=false})});

function ask(t,msg,cb,ok,alt){askCb={msg,cb,ok:ok||'Evet',alt};openSheet('ask',t)}
/* Kervan (toplu büyük sipariş): game_config > kervan. Sunucuda act > kfill, durumu bv_kervan ilerletir (gelme / gitme). */
const KV=()=>DATA.kervan||null;let kvPull=0;
const kvReady=()=>{const k=S.kervan;return k&&k.here?k.cr.filter(c=>!c.d&&have(c.i)>=c.q).length:0};
function kvNew(){const kv=KV(),pool=producible().sort(()=>Math.random()-.5),cr=[];let tc=0,tx=0;
 for(const it of pool.slice(0,kv.kinds||3)){const p=ITEMS[it].p;for(let j=0;j<(kv.per||2);j++){const val=((kv.valMin??100)+S.lv*(kv.valLv??14))*(.75+Math.random()*.5),q=Math.max(1,Math.min(kv.qMax||20,Math.round(val/p))),c=Math.round(q*p*(kv.coin||1.5)),xp=Math.max(3,Math.round(q*p/(kv.xpDiv||20)));cr.push({i:it,q,c,xp,d:0});tc+=c;tx+=xp}}
 return{here:true,until:now()+(kv.stay||57600)*1000,cr,b:{c:Math.round(tc*(kv.bonusCoin??.5)),xp:Math.round(tx*(kv.bonusXp??.5))}}}
function kvTick(){const kv=KV();if(visit||!kv||S.lv<kv.lv)return;const k=S.kervan;
 if(RM0){if((!k||k.until<=now())&&Date.now()-kvPull>15000){kvPull=Date.now();srvPull()}}
 else if(!k||k.until<=now()){const was=k&&k.here;S.kervan=!k||!was?kvNew():{here:false,until:now()+(kv.wait||14400)*1000};save();hud();if(sheet==='kervan')renderSheet();if(S.kervan.here)toast('Kervan geldi! Sandıkları doldur')}
 if(sheet==='kervan')document.querySelectorAll('#shB [data-kv]').forEach(e=>e.textContent=fmt(Math.max(0,+e.dataset.kv-now())/1000))}
function kvFill(i){const kv=S.kervan,c=kv&&kv.here&&kv.cr[i];if(!c||c.d)return;if(have(c.i)<c.q)return toast(ITEMS[c.i].n+' yetmiyor');
 act(()=>{give(c.i,-c.q);money(c.c,'Kervan sandığı','box');addXP(c.xp)});c.d=1;srv({op:'kfill',k:i});noteProd(1,RM0);
 if(kv.cr.every(x=>x.d)){act(()=>{money(kv.b.c,'Kervan bonusu','box');addXP(kv.b.xp)});S.kervan={here:false,until:now()+(KV().wait||14400)*1000,done:true};S.bv=(S.bv||0)+BVC().kervan;toast('Bütün sandıklar yüklendi, kervan yola çıktı! Bonus: +'+kv.b.c+' altın, +'+kv.b.xp+' XP, +'+BVC().kervan+' BV')}
 else toast('Sandık yüklendi! +'+c.c+' altın, +'+c.xp+' XP');save();hud();renderSheet()}
function openKervan(){openSheet('kervan','Kervan')}
/* Çark: 5. seviyeden itibaren günde bir kez (gece 00:00 TR'de yenilenir). Dilimler ve şanslar sunucudan (wheel_info). */
let WH=null,whSpin=false,whRot=0;const WHC=['#ffd166','#7ed957','#ff9f68','#7cc6fe','#f7a8d8','#b9e769','#ffb4a2','#c3a6ff','#8ee3d6'];
function whLoad(){if(!RM0||!Social.wheelInfo)return;Social.wheelInfo().then(w=>{if(!w||!w.segs)return;WH=w;WH.off=Date.now()-(+w.now||Date.now());whBtn();if(sheet==='cark'&&!whSpin)renderSheet()}).catch(()=>{})}
const whOpen=()=>!!WH&&(WH.open||S.lv>=(WH.lv||5)),whSpun=()=>!!WH&&(WH.spun||(S.wheel&&S.wheel.d===trDay()));
function whBtn(){const b=$('#b-cark');if(!b)return;b.hidden=!whOpen();const d=$('#ckdot');d.textContent='1';d.style.display=whOpen()&&!whSpun()?'grid':'none'}
function whLab(g){return g.k==='gift'?'Hediye paketi':g.k==='coin'?g.n+' altın':g.k==='bv'?g.n+' BV':g.k==='seed'?g.n+'× '+(ITEMS[g.t]?ITEMS[g.t].n:g.t)+' tohumu':(B[g.t]?B[g.t].n:g.t)}
function whShort(g){return g.k==='gift'?'Hediye':g.k==='coin'?g.n.toLocaleString('tr-TR'):g.k==='bv'?g.n+' BV':g.k==='seed'?g.n+'×':'1×'}
function whIc(g){return g.k==='gift'?iconURL.box:g.k==='coin'?iconURL.coin:g.k==='bv'?iconURL.bv:g.k==='seed'?iconURL[g.t]:pvURL(g.t)}
const WHK={gift:'Arkadaş hediyesi gibi açılır, günlük açma hakkından düşmez',coin:'Altın',bv:'BV',seed:'Tohum',dec:'Süs',tree:'Ağaç',animal:'Hayvan'};
function whLeft(){return WH?Math.max(0,Math.ceil((WH.next-(Date.now()-(WH.off||0)))/1000)):0}
function openCark(){if(!WH){whLoad();return}const sp=whSpun();if(sp&&S.wheel&&S.wheel.i!=null&&!whSpin){const n=WH.segs.length;whRot=360-(S.wheel.i+.5)*360/n}openSheet('cark','Çark');whLoad()}
function carkHTML(){if(!WH)return'<p class="sub">Yükleniyor…</p>';if(!whOpen())return`<p class="sub">Çark kasabaya ${WH.lv||5}. seviyede gelir.</p>`;
 const sg=WH.segs,n=sg.length,a=360/n,tw=sg.reduce((x,g)=>x+(+g.w||0),0),sp=whSpun();
 const bg=sg.map((g,i)=>`${WHC[i%WHC.length]} ${i*a}deg ${(i+1)*a}deg`).join(',');
 let h=`<p class="sub">Her gün bir kez çevir; çark gece 00:00'da yenilenir. Süs, ağaç ve hayvanlar <b>Hediyeler › Etkinlik kutun</b>'a gelir; tohumlar ekerken altın yerine kullanılır. Hediye paketi <b>Hediyeler › Gelen hediyeler</b>'e düşer ve günlük açma hakkından düşmez.</p>
 <div class="whw"><div class="whp"></div><div class="whl" id="whl" style="background:conic-gradient(${bg});transform:rotate(${whRot}deg)">${sg.map((g,i)=>`<div class="whs" style="transform:rotate(${(i+.5)*a}deg)"><img src="${whIc(g)}" alt=""><b>${esc(whShort(g))}</b></div>`).join('')}</div><div class="whc">${img('bv')}</div></div>`;
 h+=sp?`<p class="whn">Yeni çevirme: <b data-wh>${fmt(whLeft())}</b></p>`:`<div class="whb"><button class="btn y" data-a="whspin" ${whSpin?'disabled':''}>Çarkı çevir</button></div>`;
 h+=`<h3 class="gh">Ödüller ve şansları</h3>`+sg.map((g,i)=>[g,i]).sort((x,y)=>y[0].w-x[0].w).map(([g,i])=>`<div class="row"><span class="whsw" style="background:${WHC[i%WHC.length]}"></span><img class="ic" src="${whIc(g)}" alt=""><div class="nm">${esc(whLab(g))}<small>${WHK[g.k]||''}</small></div><b class="whpc">%${Math.round(100*g.w/tw)}</b></div>`).join('');
 return h}
function whWin(r){if(r.k==='gift')gLoad();const where=r.k==='gift'?' — Hediyeler › Gelen hediyeler':r.k==='seed'?' — ekerken altın yerine kullanılır':['dec','tree','animal'].includes(r.k)?' — Hediyeler › Etkinlik kutun':'';toast('🎡 '+whLab(r)+where);if(r.k==='coin'||r.k==='bv'){S.mlog=S.mlog||[];mlogAdd(r.k==='coin'?r.n:0,'Çark ödülü','coin')}}
function kervanHTML(){const kv=S.kervan;
 if(!kv||!kv.here)return`<div class="kvaway"><img src="${KVIMG()}" alt=""><p>${kv&&kv.done?'<b>Son kervanı bütün sandıklarıyla gönderdin, tebrikler!</b><br>':''}Kervan yolda. ${kv?`Yeni kervan <b data-kv="${kv.until}">${fmt(Math.max(0,kv.until-now())/1000)}</b> sonra gelir.`:'Birazdan gelir.'}</p></div>`;
 const left=kv.cr.filter(c=>!c.d).length;
 return`<p class="sub">Kervan vadiden geçerken ürün topluyor. Her sandığı ayrı yüklersin ve her sandık ayrı ödül verir. Hepsini yüklersen bonus kazanırsın ve kervan hemen yola çıkar.</p>
 <div class="kvt"><span>Yola çıkmasına <b data-kv="${kv.until}">${fmt(Math.max(0,kv.until-now())/1000)}</b></span><span>${kv.cr.length-left}/${kv.cr.length} sandık</span></div>
 <div class="kvg">${kv.cr.map((c,i)=>{const h=have(c.i);return`<div class="kvc ${c.d?'ok':''}">${img(c.i,'pv')}<b>${c.q} ${ITEMS[c.i].n}</b><small class="${!c.d&&h<c.q?'no':''}">Ambarda: ${h}</small><span class="price">${img('coin')}${c.c} · +${c.xp} XP</span>${c.d?'<div class="kvok">Yüklendi ✓</div>':`<button class="btn" data-a="kfill" data-k="${i}" ${h>=c.q?'':'disabled'}>Yükle</button>`}</div>`}).join('')}</div>
 <div class="kvb">Hepsini yükleme bonusu: ${img('coin')}<b>+${kv.b.c}</b> · <b>+${kv.b.xp} XP</b> · ${img('bv')}<b>+${BVC().kervan}</b></div>`}
/* kervan çizimi: çiftliğin sağ kenarının hemen dışında, yalnızca kervan buradayken */
const kvPos=()=>{const o0=off();return[o0+S.size+1.1,o0+S.size*.45]};
function drawKervan(t,X,Y,pv){const x=X-.8,y=Y-.45;if(SPR.kervan){const q=iso(X,Y);spr('kervan',q[0],q[1]+20,110)}else{
 ell(...iso(X,Y),40,14,0,'rgba(0,0,0,.18)'); for(const[a,b]of[[x+.25,y+.9],[x+1.35,y+.9]]){const q=iso(a,b);ell(q[0],q[1]-8,8,9,0,'#6b4426','#3b2412',2);circ(q[0],q[1]-8,2,'#3b2412')}
 const p=box(x,y,1.6,.9,16,'#a0623a','#8a5230','#b07a46');planks(p,16);
 const H=16,R=20;roof(x,y,1.6,.9,H,R,'#e8ddc4','#f4ecd8','#efe6d0');
 for(let k=1;k<4;k++){const a=up(iso(x+k*.4,y-.14),H),b=up(iso(x+k*.4,y+.45),H+R),c=up(iso(x+k*.4,y+1.04),H);ln(...a,...b,'rgba(150,120,80,.45)',1.5);ln(...b,...c,'rgba(150,120,80,.45)',1.5)}
 for(const[a,b,cc]of[[x+1.75,y+.05,'#c08a4e'],[x+1.75,y+.45,'#b07a46']]){const q=box(a,b,.35,.35,10,tint(cc,-.1),tint(cc,-.25),cc);ln(...lerp(q.d,q.c,0,5),...lerp(q.d,q.c,1,5),'rgba(0,0,0,.25)',1)}
 {const q=iso(x+.75,y+1.55);ln(...iso(x+.75,y+.9),q[0]+4,q[1]-6,'#6b4426',2.5);animal('inek',q[0],q[1],t,0,!pv)}
 const fp=up(iso(x+.8,y+.45),H+R);ln(...fp,fp[0],fp[1]-18,'#6b4426',2);const w=Math.sin(t/300)*2;poly([[fp[0],fp[1]-18],[fp[0]+14,fp[1]-14+w],[fp[0],fp[1]-10]],'#d9443b')}
 const H=16,R=20;
 if(!pv&&kvReady()){const q=up(iso(X,Y),H+R+40),b=Math.sin(t/260)*3;circ(q[0],q[1]+b,12,'#d9443b','#fff',2.5);g.fillStyle='#fff';g.font='800 15px "Baloo 2",sans-serif';g.textAlign='center';ftxt(kvReady(),q[0],q[1]+b+5)}}
function kvHit(px,py){const k=S.kervan;if(!k||!k.here||!KV()||S.lv<KV().lv)return false;const[wx,wy]=toWorld(px,py),[X,Y]=kvPos(),q=iso(X,Y);return Math.abs(wx-q[0])<48&&wy<q[1]+14&&wy>q[1]-70}
let kvImg=null;const KVIMG=()=>{if(kvImg)return kvImg;const c=document.createElement('canvas');c.width=180;c.height=130;g=c.getContext('2d');g.translate(80,66);drawKervan(0,.8,.45,1);g=main;return kvImg=c.toDataURL()};
/* Yol seçimi: economy.styleLv seviyesinde zorunlu, kalıcı. Sunucuda act > style */
const styleLv=()=>E.styleLv||10,needStyle=()=>!visit&&!!DATA.styles&&!S.style&&S.lv>=styleLv()&&(!RM||Account.signedIn());
const SPV={};function prevAs(st,t){const k=st+':'+t;if(!SPV[k]){const o=PSTY,op=prev[t];PSTY=st;try{makePrev(t);SPV[k]=prev[t]}finally{prev[t]=op;PSTY=o}}return SPV[k]}
function stylePrevs(){for(const k in B)if(B[k].cat||k==='ambar')makePrev(k);if(sheet==='shop')renderSheet()}
function openYol(){openSheet('yol','Yolunu seç');$('.sh-h [data-a=close]').hidden=true}
function chooseStyle(k){if(!needStyle()||!DATA.styles[k])return;S.style=k;srv({op:'style',s:k});stylePrevs();save();pubFarm(true);closeSheet(true);toast(DATA.styles[k].n+' yolunu seçtin. Binaların yeni görünüşüne kavuştu!')}
/* Bir seviyede açılanlar: [görsel, ad, ek]. Seviye atlama penceresi ve Seviye yolu ekranı kullanır. */
function unlocksAt(L){const u=[];for(const k in CROPS)if(CROPS[k].lv===L)u.push([iconURL[k],ITEMS[k].n]);for(const k in B)if(B[k].lv===L&&B[k].cat)u.push([prev[k],B[k].n]);
 for(const k in B)if(B[k].R_)for(const r of B[k].R_)if(r.lv===L&&r.lv!==B[k].lv)u.push([iconURL[r.o],ITEMS[r.o].n]);for(const e of EXP)if(e.lv===L)u.push([iconURL.box,'Arazi '+e.s+'×'+e.s]);
 if(maxFields(L)>maxFields(L-1))u.push([prev.field,'+'+(maxFields(L)-maxFields(L-1))+' tarla hakkı']);if(L>=treeFrom()&&prev.ag_elma)u.push([prev.ag_elma,'+1 ağaç hakkı']);if(KV()&&L===KV().lv)u.push([KVIMG(),'Kervan']);if(L===styleLv()&&DATA.styles)u.push([prev.ambar,'Bina stili seçimi']);
 const P=(DATA.path||{})[L];if(P)u.push([null,P.ic==='blok'?(S.style?blkAd()+' (2×2 hasat ve ekim)':P.n):P.n,P.soon?'Yakında':'',P.ic==='coop'?'🤝':P.ic==='birlik'?'🛡️':P.ic==='blok'?(blkMod()?'🚜':'🧑‍🌾'):'⭐']);return u}
const unlHTML=u=>u.map(([s,n,x,em])=>`<div>${s?`<img src="${s}" alt="">`:`<i class="em">${em||'⭐'}</i>`}${esc(n)}${x?`<small>${x}</small>`:''}</div>`).join('');
function levelUp(){const L=S.lv,u=unlocksAt(L).filter(x=>!(x[1]==='Bina stili seçimi'&&S.style));
 askCb={html:`<div class="lvup"><div class="big">Seviye ${L}</div><p>Tebrikler! +${lvRow(L).coins} altın ve +${bvLv(L)} BV ödül.</p>${u.length?'<p class="sub">Yeni açılanlar</p>':''}<div class="unl">${unlHTML(u)}</div><button class="btn y" data-a="close">Harika!</button> <button class="btn g" data-a="syolu">Seviye yolu</button></div>`};openSheet('lvup','Seviye atladın!');save()}
document.addEventListener('click',e=>{const t=e.target.closest('[data-a]');if(!t||t.disabled)return;const a=t.dataset.a,k=t.dataset.k;
 if(a==='close')return closeSheet();
 if(a==='syolu')return openSheet('syolu','Seviye yolu');
 if(a==='cpre')return cpLoad();
 if(a==='csub'){csub=k;renderPage();if(k==='birlik')blLoad();else cpLoad();return}
 if(a&&a.startsWith('bl'))return blAct(a,k,t);
 if(a==='cpcopy'){try{navigator.clipboard.writeText(k).then(()=>toast('Kod kopyalandı: '+k),()=>toast('Kod: '+k))}catch(er){toast('Kod: '+k)}return}
 if(a==='cpkur'){const go=acc=>{closeSheet();busy(t,async()=>{try{const c=await Social.coopCreate(+k,acc);toast(c.code?'Co-op kuruldu. Davet kodu: '+c.code:'Co-op kuruldu!');await cpLoad()}catch(e){toast(e.message||'Kurulamadı');cpLoad()}})};
  return ask('Co-op kur','Kimler katılabilsin?<br><small><b>Arkadaşlarım:</b> yalnızca arkadaşların görür. <b>Herkese açık:</b> herkes görür ve katılabilir. <b>Kodla özel:</b> listede görünmez, verdiğin kodla katılınır.</small>',()=>go('arkadas'),'Arkadaşlarım',[{ok:'Herkese açık',cb:()=>go('acik')},{ok:'Kodla özel',cb:()=>go('kod')}])}
 if(a==='cpjoin'||a==='cpcode'){const kod=a==='cpcode'?($('#cpkod').value||'').trim():null;if(a==='cpcode'&&kod.length<6)return toast('6 haneli kodu gir');
  return busy(t,async()=>{try{await Social.coopJoin(a==='cpjoin'?+k:null,kod);toast('Co-op\'a katıldın!');await cpLoad()}catch(e){toast(e.message||'Katılamadın');cpLoad()}})}
 if(a==='cpleave'){const c=CP&&CP.mine.find(x=>x.id==k);const own=c&&c.owner===cpMe();return ask(own?'Co-op kapatılsın mı?':'Co-op\'tan ayrıl?',own?'Görev silinir. Başkaları katıldıysa kurucu ayrılamaz.':'Katkın görevden silinir.',()=>{Social.coopLeave(+k).then(()=>{toast(own?'Co-op kapatıldı':'Ayrıldın');cpLoad()},e=>toast(e.message||'Olmadı'))},own?'Kapat':'Ayrıl')}
 if(a==='cpclaim'){const c=CP&&CP.mine.find(x=>x.id==k);if(!c||!c.res)return;const r=c.res;act(()=>{if(r.c)money(r.c,'Co-op ödülü','coin');if(r.xp)addXP(r.xp);if(r.bv)S.bv=(S.bv||0)+r.bv;if(r.tier)stat('coop',1);if(r.tier===3)stat('coop_altin',1)});srv({op:'coopclaim',id:+k});save();hud();
  if(r.tier)toast(CPT[r.tier]+' kademe! +'+r.c+' altın, +'+r.xp+' XP'+(r.bv?', +'+r.bv+' BV':''));CP.mine=CP.mine.filter(x=>x!==c);cpBadge();renderPage();setTimeout(cpLoad,2000);return}
 if(a==='newcode')return busy(t,async()=>{try{fcode=await Social.newCode();renderPage();toast('Yeni kodun: '+fcode.code+' · 5 dakika geçerli')}catch(e){toast(e.message||'Kod üretilemedi, tekrar dene')}});
 if(a==='copycode'){if(!fcode||fcode.exp<=Date.now())return toast('Kodun süresi doldu, yeni kod üret');const c=fcode.code;try{navigator.clipboard.writeText(c).then(()=>toast('Kod kopyalandı: '+c),()=>toast('Kodun: '+c))}catch(er){toast('Kodun: '+c)}return}
 if(a==='rename'){openSheet('takma','Takma adını değiştir');return}
 if(a==='regmode'){regMode=k;ekeep();if(sheet==='kayit'&&regStep===1){regData=Object.assign(regData||{},{farm:$('#rfarm').value,pw:$('#rpw').value})}return renderSheet()}
 if(a==='regdice'){$('#rn1').value=NICK_A[Math.random()*NICK_A.length|0];$('#rn2').value=NICK_B[Math.random()*NICK_B.length|0];return regPrev()}
 if(a==='regpw'){$('#rpw').value=Auth.suggestPassword();return}
 if(a==='regnext')return busy(t,async()=>{const nick=readNick();if(!nick)return;const farm=$('#rfarm').value.replace(/\s+/g,' ').trim(),pw=$('#rpw').value;
  if(!FARM_OK.test(farm))return toast('Çiftlik adı 3–20 karakter olmalı: harf, rakam ve boşluk');if(hasPII(farm))return toast('Çiftlik adına kişisel bilgi yazma');
  const e=pwErr(pw,farm);if(e)return toast(e);
  if(RM){try{if(!await Account.farmFree(farm))return toast('Bu çiftlik adı alınmış, başka bir ad dene')}catch(er){return toast(Account.message(er))}}
  else if(Social.ready()){try{const r=await Social.findFarm(farmKey(farm));if(r&&r.uid!==Social.me().uid)return toast('Bu çiftlik adı alınmış, başka bir ad dene')}catch(er){}}
  regData={nick,farm,pw,words:(regData&&regData.words)||Auth.recoveryWords(4)};regStep=2;renderSheet()});
 if(a==='regback'){regStep=1;return renderSheet()}
 if(a==='regdone'&&RM)return busy(t,async()=>{if(!$('#rwok').checked)return toast('Önce kelimeleri bir yere yaz ve kutuyu işaretle');const d=regData;
  try{await Account.register({farm:d.farm,nick:d.nick,password:d.pw,words:d.words.join(' ')})}catch(e){return toast(Account.message(e))}
  farmRemember(d.farm);S.nick=d.nick;S.farm=d.farm;S.auth={remote:1};S.intro=0;await Store.saveNow(S);toast('Çiftliğin kuruldu!');location.reload()});
 if(a==='newfarm'){regStep=1;openReg();return}
 if(a==='regdone')return busy(t,async()=>{if(!$('#rwok').checked)return toast('Önce kelimeleri bir yere yaz ve kutuyu işaretle');
  const d=regData,first=!S.intro;S.nick=d.nick;S.farm=d.farm;S.auth=await Auth.make(d.pw,d.words.join(' '));regData=null;regStep=1;setOpen(false);locked=false;save();pubFarm(true);
  if(Social.ready())Social.saveAccount(S.auth).catch(()=>{});closeSheet(true);toast('Hoş geldin, '+myName()+'!');if(tab==='arkadaslar')renderPage();if(first){S.intro=1;save();openHelp()}});
 if(a==='nicksave'){const n=readNick();if(!n)return;S.nick=n;save();pubFarm(true);closeSheet();toast('Takma adın: '+myName());if(tab==='arkadaslar')renderPage();return}
 if(a==='forgot'){openSheet('kurtar','Şifremi unuttum');lockClose();return}
 if(a==='tologin')return openLogin();
 if(a==='regcancel')return openLogin();
 if(a==='pwopen'){openSheet('sifre','Şifreyi değiştir');return}
 if(a==='hsilopen'){openSheet('hsil','Hesabımı sil');return}
 if(a==='gsignin')return busy(t,async()=>{try{const r=await Account.google();if(r.yeni){gTok=r.token;regData=null;openSheet('gkayit','Yeni çiftlik');lockClose();return}
   farmRemember(r.farm);toast('Çiftliğin yükleniyor…');location.reload()}catch(e){if(!gCancelled(e))toast(Account.message(e))}});
 if(a==='gcancel'){gTok=null;openLogin();return}
 if(a==='eopen'){openSheet('eposta','E-posta ile giriş');lockClose();return}
 if(a==='eforgot'||a==='enew'){const m=$('#eem')?$('#eem').value.trim():'';eF={p:a==='eforgot'?'kurtar':'kayit',email:m};openSheet('ekod',a==='eforgot'?'Şifremi unuttum':'E-posta ile yeni çiftlik');lockClose();return}
 if(a==='elink'){eF={p:'bagla',email:''};openSheet('ekod','E-posta bağla');return}
 if(a==='eunlink')return ask('E-posta bağı kaldırılsın mı?','Bundan sonra bu çiftliğe e-postanla giremezsin ve şifreni e-postayla yenileyemezsin. Çiftlik adın ve şifrenle girmeye devam edersin.',()=>Account.emailUnlink().then(()=>{eStat={linked:false};toast('E-posta bağı kaldırıldı');renderPage()}).catch(e=>toast(Account.message(e))),'Kaldır');
 if(a==='ereset'){eF.sent=false;return renderSheet()}
 if(a==='esend')return busy(t,async()=>{const m=($('#eem')?$('#eem').value:eF.email).trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m))return toast('E-posta adresini kontrol et');
   ekeep();
   try{await Account.emailCode(m,eF.p)}catch(e){return toast(Account.message(e))}eF.email=m;eF.sent=true;eF.code='';renderSheet();toast('Kod gönderildi');const c=$('#ecode');if(c)c.focus()});
 if(a==='edone')return busy(t,async()=>{const code=$('#ecode').value.replace(/\D/g,'');if(code.length!==6)return toast('6 haneli kodu yaz');const P=eF.p;
   if(P==='bagla'){try{await Account.emailLink(eF.email,code)}catch(e){return toast(Account.message(e))}eStat={linked:true};eF=null;closeSheet();toast('E-postan bağlandı');return renderPage()}
   const p1=$('#ep1').value,p2=$('#ep2').value;if(!p1)return toast('Şifreni yaz');if(p1!==p2)return toast('Şifreler aynı değil');
   if(P==='kurtar'){try{const r=await Account.emailRecover(eF.email,code,p1);farmRemember(r.farm)}catch(e){return toast(Account.message(e))}toast('Şifren yenilendi, çiftliğin yükleniyor…');return location.reload()}
   const nick=readNick();if(!nick)return;const farm=$('#efarm').value.replace(/\s+/g,' ').trim();
   if(!FARM_OK.test(farm))return toast('Çiftlik adı 3–20 karakter olmalı: harf, rakam ve boşluk');if(hasPII(farm))return toast('Çiftlik adına kişisel bilgi yazma');const er=pwErr(p1,farm);if(er)return toast(er);
   try{await Account.emailRegister(eF.email,code,farm,nick,p1)}catch(e){return toast(Account.message(e))}
   farmRemember(farm);S.nick=nick;S.farm=farm;S.auth={remote:1};S.intro=0;await Store.saveNow(S);toast('Çiftliğin kuruldu!');location.reload()});
 if(a==='gkayitdone')return busy(t,async()=>{const nick=readNick();if(!nick)return;const farm=$('#gfarm').value.replace(/\s+/g,' ').trim();
   if(!FARM_OK.test(farm))return toast('Çiftlik adı 3–20 karakter olmalı: harf, rakam ve boşluk');if(hasPII(farm))return toast('Çiftlik adına kişisel bilgi yazma');
   try{await Account.googleRegister(gTok,farm,nick)}catch(e){return toast(Account.message(e))}
   farmRemember(farm);S.nick=nick;S.farm=farm;S.auth={remote:1};S.intro=0;await Store.saveNow(S);toast('Çiftliğin kuruldu!');location.reload()});
 if(a==='glink')return busy(t,async()=>{try{await Account.googleLink();gStat={linked:true};toast('Google hesabın bağlandı. Artık Google ile girebilirsin');renderPage()}catch(e){if(!gCancelled(e))toast(Account.message(e))}});
 if(a==='gpw')return busy(t,async()=>{const p1=$('#sp1').value,p2=$('#sp2').value;if(!p1)return toast('Önce yeni şifreyi yaz');if(p1!==p2)return toast('Yeni şifreler aynı değil');const er=pwErr(p1,S.farm);if(er)return toast(er);
   try{await Account.changePassword(null,p1,await Account.googleToken());closeSheet();toast('Şifren değiştirildi')}catch(e){if(!gCancelled(e))toast(Account.message(e))}});
 if(a==='gdel')return busy(t,async()=>{if(!$('#hs2').checked)return toast('Önce onay kutusunu işaretle');
   try{await Account.deleteWithGoogle()}catch(e){if(!gCancelled(e))toast(Account.message(e));return}
   farmForget(S.farm);SQ=[];clearTimeout(sqT);try{sessionStorage.setItem('bv-silindi','1')}catch(e){}location.reload()});
 if(a==='fpick'){$('#lfarm').value=k;$('#lpw').value='';$('#lpw').focus();return}
 if(a==='fforget'){farmForget(k);if($('#lfarm')&&fkey($('#lfarm').value)===fkey(k))$('#lfarm').value='';return renderSheet()}
 if(a==='nperm')return busy(t,async()=>{await nAsk();renderPage()});
 if(a==='frep'){const p=forum.find(x=>x.id===k);if(!p)return;repT={kind:'mesaj',post:p.id,target:p.u};return openSheet('sikayet','Şikâyet et')}
 if(a==='repgo'){const d={kind:repT.kind,post:repT.post,target:repT.target,reason:k};return busy(t,async()=>{try{await Social.report(d)}catch(e){return toast(e.message||'Gönderilemedi, tekrar dene')}
  closeSheet(true);toast(Social.local?'Bu sürümde şikâyet kaydedilmez; telefon uygulamasında yöneticiye gider':'Şikâyetin alındı, teşekkürler');
  if(!blk.has(d.target))setTimeout(()=>ask('Bu oyuncuyu engellemek ister misin?','Engellersen forum mesajlarını artık görmezsin. Hesabım bölümünden istediğin zaman kaldırabilirsin.',()=>doBlock(d.target),'Engelle'),400)})}
 if(a==='fblock')return ask('Oyuncu engellensin mi?','<b>'+esc(who(k))+'</b> adlı oyuncunun forum mesajlarını artık görmeyeceksin. Hesabım bölümünden engeli kaldırabilirsin.',()=>doBlock(k),'Engelle');
 if(a==='unblock')return busy(t,async()=>{try{await Social.unblock(k);blk.delete(k);toast('Engel kaldırıldı');renderPage()}catch(e){toast('Kaldırılamadı, tekrar dene')}});
 if(a==='logout'){if(RM)return busy(t,async()=>{await Store.saveNow();await Account.logout();location.reload()});clearOpen();return openLogin()}
 if(a==='addfriend'){const c=$('#fadd').value.trim().toUpperCase();if(c.length<6)return toast('Kod 6 karakter olmalı');if(fcode&&c===fcode.code)return toast('Bu senin kodun');
  Social.findByCode(c).then(r=>{if(!r)return toast('Bu kodla oyuncu bulunamadı ya da kodun süresi dolmuş');S.friends=S.friends||[];if(S.friends.includes(r.uid))return toast('Zaten arkadaşsınız');S.friends.push(r.uid);if(S.unf)S.unf=S.unf.filter(x=>x!==r.uid);fcache[r.uid]={name:r.name,lv:r.lv};save();toast(r.name+' eklendi');$('#fadd').value='';refreshFriends()}).catch(e=>toast(e&&e.message&&e.message!=='hata'?e.message:'Arama başarısız'));return}
 if(a==='visit'){location.hash='ciftlik';return startVisit(k)}
 if(a==='ksub'){ksub=k;return renderPage()}
 if(a==='ftopic'){fview=k;return renderPage()}
 if(a==='fback'){fview=null;return renderPage()}
 if(a==='fdel')return ask('Mesaj silinsin mi?','Bu mesaj forumdan kalkacak.',()=>Social.forumDelete(k).then(()=>toast('Silindi')).catch(()=>toast('Silinemedi')),'Sil');
 if(a==='unfriend'){S.friends=(S.friends||[]).filter(x=>x!==k);S.unf=[...new Set([...(S.unf||[]),k])];save();return renderPage()}
 if(a==='tab'){mtab=k;return renderSheet()}
 if(a==='buy'&&HOME(k))return chooseHouse(k);
 if(a==='hsel'){const o=S.objs.find(x=>x.id===+k);return o&&(hsecBox?boxIn(hsecT,o):openHouse(o))}
 if(a==='hbuy')return houseBuy(curB);
 if(a==='hsell')return houseSell(curB);
 if(a==='afeed')return animalFeed(+k);
 if(a==='apick')return animalPick(+k);
 if(a==='buy')return startPlace(k==='cit'?{kind:'fence',t:'cit'}:{kind:'buy',t:k});
 if(a==='exp'){const e=EXP.find(e=>e.s>S.size);if(!e||e.lv>S.lv||S.coins<e.c)return;act(()=>{money(-e.c,'Arazi genişletme '+e.s+'×'+e.s,'box');addXP(E.expandXp)});srv({op:'expand'});S.size=e.s;toast('Arazi '+e.s+'×'+e.s+' oldu!');save();hud();return renderSheet()}
 if(a==='upst'){const c=upCost(S.ups);if(S.coins<c)return;act(()=>money(-c,'Ambar büyütme','box'));srv({op:'upst'});S.ups++;S.cap+=E.capStep;save();hud();return renderSheet()}
 if(a==='mksell'){mkTab='tezgah';mkForm={k,q:Math.min(have(k),MK.maxQ),p:null};return openPazar()}
 if(a==='mktab'){mkTab=k;return renderSheet()}
 if(a==='mkf'){mkF=k;return renderSheet()}
 if(a==='mklist')return busy(t,mkList);
 if(a==='mkbuy')return busy(t,()=>mkBuy(k));
 if(a==='mkcancel')return busy(t,()=>mkCancel(k));
 if(a==='seed'){const o=seedFor;closeSheet();seed=k;S.lastSeed=k;place=null;mode='normal';if(o)enq(o,'p',k);save();updBanner();setBar();return}
 if(a==='make')return queueJob(curB,+k);
 if(a==='kfill')return kvFill(+k);
 if(a==='daily')return busy(t,claimDaily);
 if(a==='ach')return busy(t,()=>claimAch(k));
 if(a==='gopen')return busy(t,()=>openGift(+k));
 if(a==='fshare'){const x=feedRows.find(q=>q.id===+k);if(x)return x.sh?shareLink(x.id,x.t):sharePost(x.id,x.t);return}
 if(a==='cheer')return busy(t,async()=>{try{const g=(await gAct([{op:'cheer',id:+k}]))[0];feedMine.add(+k);const x=feedRows.find(q=>q.id===+k);if(x)x.n++;toast('Tebrik ettin! '+(g?gotTxt(g):''))}catch(e){toast(({[REJ.sinir]:'Bugünkü tebrik hakkın doldu ('+FD().max+')',[REJ.tamam]:'Bunu zaten tebrik ettin'})[e.message]||e.message)}renderPage()});
 if(a==='ctk'){ctK=k;return renderPage()}
 if(a==='fcode'){const v=($('#fcode')||{}).value;if(!/^\d+$/.test((v||'').trim()))return toast('Kodu rakamlarla gir');return feedOpen(+v.trim())}
 if(a==='evodds'){evOdds=!evOdds;renderSheet();return}
 if(a==='whspin'){if(whSpin||whSpun()||!WH)return;whSpin=true;t.disabled=true;gAct([{op:'wheel',v:1}]).then(gr=>{const g=gr.find(x=>x.k==='wheel');if(!g)throw new Error('Çark çevrilemedi');WH.spun=true;
  const n=WH.segs.length,sa=360/n,t=((360-(g.i+.5)*sa)%360+360)%360,j=(Math.random()-.5)*sa*.6;whRot=whRot-((whRot%360)+360)%360+360*6+t+j;
  const w=$('#whl');if(w){w.style.transition='transform 4.6s cubic-bezier(.15,.7,.2,1)';w.style.transform=`rotate(${whRot}deg)`}
  setTimeout(()=>{whSpin=false;whWin(g.r);whBtn();hud();if(sheet==='cark')renderSheet()},4800)}).catch(e=>{whSpin=false;toast(e.message);whLoad();if(sheet==='cark')renderSheet()});return}
 if(a==='boxput'&&HOME(k))return boxHome(k);
 if(a==='boxput'){closeSheet();mode='normal';seed=null;place={kind:'box',t:k};updBanner();setBar();toast(B[k].n+' — yerleştirmek istediğin yere dokun');return}
 if(a==='evgoal')return busy(t,async()=>{try{await gAct([{op:'evgoal',i:+k}]);toast(B[EV().goals[+k].t].n+' etkinlik kutuna eklendi')}catch(e){toast('Ödül alınamadı')}renderSheet()});
 if(a==='kold')return kolDetay(+k);
 if(a==='evpack'){const p=EV().packs.find(q=>q.id===k);return ask(p.n+' alınsın mı?',Object.keys(p.t).map(q=>esc(B[q].n)).join(' + ')+' etkinlik kutuna gelir. Bedeli: <b>'+p.bvc+' BV</b> (sende '+(S.bv||0)+' BV var).',()=>busy(t,async()=>{try{await gAct([{op:'evpack',id:k}]);toast(p.n+' etkinlik kutuna eklendi')}catch(e){toast(e.message)}renderSheet()}),'Satın al · '+p.bvc+' BV')}
 if(a==='gsend')return busy(t,()=>sendGift(k));
 if(a==='gsendall')return busy(t,()=>sendGift(null));
 if(a==='rush'){const o=S.objs.find(q=>q.id===+k);if(o)rush(o);return}
 if(a==='omake'){const[id,ri]=k.split(':').map(Number),o=S.objs.find(q=>q.id===id);if(o)queueJob(o,ri);return}
 if(a==='ocol'){const o=S.objs.find(q=>q.id===+k);if(o)collect(o);return renderSheet()}
 if(a==='ocolall'){for(const o of S.objs)if(B[o.t].R_&&(o.done||[]).length){collect(o);if(o.done.length)break}return renderSheet()}
 if(a==='ogo'){const o=S.objs.find(q=>q.id===+k);if(!o)return;closeSheet();centerOn(o.x+OW(o)/2,o.y+OH(o)/2);return}
 if(a==='obuy'){const c=B[k].cat;closeSheet();openMarket();mtab=c;return renderSheet()}
 if(a==='collect'){collect(curB);return renderSheet()}
 if(a==='deliver')return deliver(+k);
 if(a==='trash'){const od=S.orders[+k];if(!od||!od.i)return;S.orders[+k]={w:now()+orderWait(od)};srv({op:'trash',k:+k});save();hud();return renderSheet()}
 if(a==='ok'){const cb=askCb.cb;closeSheet();return cb()}
 if(a==='ok2'){const x=(askCb.alt||[])[+k];closeSheet();return x&&x.cb()}
 if(a==='yolsec'){const st=DATA.styles&&DATA.styles[k];if(!st)return;return ask('Emin misin?','<b>'+esc(st.n)+'</b> yolunu seçiyorsun. Binaların bu tarzda görünecek. Seçim kalıcıdır, sonradan değiştirilemez.',()=>chooseStyle(k),'Evet, seç')}
 if(a==='reset'){return ask('Oyun sıfırlansın mı?','Tüm ilerleme silinecek.',()=>{fresh();save();hud();rebuild();updBanner();setBar();centerOn(18,17)})}
});

/* ---------- puan ---------- */
let ravg=0,rn=0,rmine=0,rhov=0;
function drawRate(){const v=rhov||ravg;$('#sf').style.width=(v/5*100)+'%';$('#rcnt').textContent='('+rn.toLocaleString('tr-TR')+')';
 const fm=Ratings.perFarm?(visit?'Bu çiftliğin':'Çiftliğinin'):'Oyunun';$('#rate').title=rn?(fm+' puanı '+ravg.toFixed(1)+' / 5'+(rmine?' · senin oyun: '+rmine:'')):(Ratings.perFarm&&!visit?'Çiftliğine henüz kimse puan vermedi':'Henüz oy yok — ilk puanı sen ver')}
const sb=$('#sbtn');
sb.addEventListener('pointerover',e=>{const v=+e.target.dataset.v;if(v){rhov=v;drawRate()}});
sb.addEventListener('pointerleave',()=>{rhov=0;drawRate()});
sb.addEventListener('click',e=>{const v=+e.target.dataset.v;if(!v)return;if(Ratings.perFarm&&!visit)return toast(rn?'Çiftliğinin puanı: '+ravg.toFixed(1)+' / 5 ('+rn+' oy). Kendi çiftliğine puan veremezsin.':'Kendi çiftliğine puan veremezsin. Ziyaretçiler çiftliğine puan verebilir.');if(!Ratings.ready())return toast('Oylama şu an kullanılamıyor');
 const was=rmine;rmine=v;drawRate();Ratings.vote(v).then(()=>toast(Ratings.perFarm?(was?'Puanın güncellendi: ':'Teşekkürler! ')+(visit?visit.name+' çiftliğine ':'')+v+' yıldız':was?'Oyun güncellendi: '+v+' yıldız':'Teşekkürler! '+v+' yıldız verdin')).catch(()=>{rmine=was;drawRate();toast('Oy kaydedilemedi — oy verme izni yok')})});
Ratings.connect(r=>{rn=r.n;ravg=r.avg;rmine=r.mine;drawRate()});
drawRate();

/* ---------- döngü ---------- */
function frame(){const t=T();tickJobs();tickWQ(t);updTip();if(tab!=='ciftlik'){requestAnimationFrame(frame);return}
 g=main;g.setTransform(1,0,0,1,0,0);g.fillStyle='#3e7a33';g.fillRect(0,0,cv.width,cv.height);
 g.setTransform(dpr*z,0,0,dpr*z,dpr*camX,dpr*camY);
 const[wx0,wy0]=toWorld(0,0),[wx1,wy1]=toWorld(vw,vh);
 const o0=off(),s=S.size;
 for(let y=0;y<W;y++)for(let x=0;x<W;x++){const p=iso(x,y);if(p[0]<wx0-TW||p[0]>wx1+TW||p[1]<wy0-TH*2||p[1]>wy1+TH)continue;
  const own=owned(x,y),hv=hash(x,y)%5;poly(dia(x,y,1,1),own?((x+y)%2?'#7cc35a':'#76bc54'):(['#5c9446','#58903f','#5a9242','#56893e','#5e9748'][hv]));
  if(own&&hv===0){circ(p[0]+((hash(y,x)%30)-15),p[1]+16,1.6,'#9ad673')}}
 // sınır
 g.setLineDash([8,6]);poly(dia(o0,o0,s,s),null,'rgba(255,244,218,.85)',2.5);g.setLineDash([]);
 const nx=EXP.find(e=>e.s>S.size);if(nx){const o1=(W-nx.s)/2;poly(dia(o1,o1,nx.s,nx.s),null,'rgba(255,255,255,.18)',1.5)}
 for(const o of S.objs)if(o.t==='field')soil(o.x,o.y,cropStage(o)===4);
 const dk=o=>{if(o.kv)return o.x+o.y;if(o.fe)return o.x+o.y+.5-1e-3;if(MINI(o.t)){const[dx,dy]=SUB(o);return o.x+o.y+dx+dy+.5}return o.x+o.y+(OW(o)+OH(o))/2};
 const kvo=!visit&&S.kervan&&S.kervan.here&&KV()&&S.lv>=KV().lv?[(([x,y])=>({kv:1,x,y}))(kvPos())]:[];
 const list=S.objs.filter(o=>o.in==null&&!(place&&place.kind==='move'&&place.obj===o)).concat(kvo,S.fences.filter(k=>!(place&&place.kind==='fencemove'&&place.k===k)).map(k=>Object.assign(parseE(k),{fe:1}))).sort((a,b)=>dk(a)-dk(b));
 for(const o of list){if(o.kv){drawKervan(t,o.x,o.y);continue}if(o.fe){const[p,q]=edgePts(o);if(p[0]<wx0-80||p[0]>wx1+80||p[1]<wy0-40||p[1]>wy1+60)continue;fenceSeg(p,q);continue}const c=iso(o.x+OW(o)/2,o.y+OH(o)/2);if(c[0]<wx0-200||c[0]>wx1+200||c[1]<wy0-60||c[1]>wy1+220)continue;const gl=o.b&&o.t==='field'&&o.crop&&cropStage(o)<4;if(gl)glowUnder(o,t);drawObj(o,t);if(gl)glowOver(o,t)}
 if(drag&&drag.fence&&drag.moved){for(const e of drag.fence.list){const ok=edgeOK(e),[p,q]=edgePts(e);ln(...p,...q,ok?'rgba(120,255,120,.9)':'rgba(255,80,80,.9)',5);g.globalAlpha=.7;fenceSeg(p,q);g.globalAlpha=1}
  const n=drag.fence.list.filter(edgeOK).length;if(n&&hoverPt){const w=toWorld(...hoverPt);g.textAlign='center';g.font='800 15px "Baloo 2",sans-serif';const s=n+' çit · '+n*B.cit.c+' altın';g.lineWidth=4;g.strokeStyle='rgba(59,36,18,.85)';g.strokeText(s,w[0],w[1]-22/z);g.fillStyle='#fff';g.fillText(s,w[0],w[1]-22/z)}}
 else if(isF()){if(hoverPt){const e=edgeAt(...hoverPt),ok=edgeOK(e),[p,q]=edgePts(e);ln(...p,...q,ok?'rgba(120,255,120,.9)':'rgba(255,80,80,.9)',5);g.globalAlpha=.7;fenceSeg(p,q);g.globalAlpha=1}}
 else if(place&&hover){const tp=place.t||place.obj.t,pr=place.obj&&place.obj.r?1:0,b=pr?{...B[tp],w:B[tp].h,h:B[tp].w}:B[tp];const x=hover[0]-((b.w-1)>>1),y=hover[1]-((b.h-1)>>1);const ok=canPlace(tp,x,y,place.obj,pr);
  poly(dia(x,y,b.w,b.h),ok?'rgba(120,255,120,.35)':'rgba(255,80,80,.4)',ok?'#fff':'#d9443b',2);g.globalAlpha=.75;if(tp==='field')soil(x,y);drawObj({t:tp,x,y,r:pr,s:MINI(tp)?Math.max(0,freeSlot(x,y,place.obj,tp)):0,jobs:[],done:[],crop:null},t);g.globalAlpha=1}
 drawWQ(t);floats=floats.filter(f=>t-f.t<1400);g.textAlign='center';g.font='800 15px "Baloo 2",sans-serif';for(const f of floats){const u=(t-f.t)/1400;g.globalAlpha=1-u*u;g.lineWidth=4;g.strokeStyle='rgba(59,36,18,.8)';g.strokeText(f.s,f.x,f.y-u*34);g.fillStyle=f.c;g.fillText(f.s,f.x,f.y-u*34)}g.globalAlpha=1;
 requestAnimationFrame(frame)}

/* ---------- başlat ---------- */
await load();rebuild();for(const k in B)if(B[k].cat||k==='ambar')makePrev(k);
resize();z=Math.max(.5,Math.min(1.1,Math.min(vw/1000,vh/620)));centerOn(18,17);
addEventListener('resize',resize);hud();updBanner();setBar();
setInterval(()=>{hud();if(sheet==='bld'||sheet==='oto')renderQueue();if(sheet==='house')houseTick();ordTick();codeTick();kvTick();giftTick();if(whOpen()&&whSpun()){const l=whLeft();if(l<=0&&!whSpin){WH.spun=false;WH.next+=864e5;whLoad()}if(sheet==='cark')document.querySelectorAll('#shB [data-wh]').forEach(e=>e.textContent=fmt(l))}if(needStyle()&&!sheet&&!place)openYol()},1000);
setInterval(save,5000);document.addEventListener('visibilitychange',save);addEventListener('pagehide',save);
if(RM&&Account.signedIn()&&S.farm)farmRemember(S.farm);
if(RM){if(!Account.signedIn())openLogin();else if(!S.nick){regStep=1;openReg()}else if(!S.intro){S.intro=1;save();openHelp()}}
else if(!S.auth){regStep=1;openReg()}else if(!isOpen())openLogin();else if(!S.intro){S.intro=1;save();openHelp()}
showTab(location.hash.slice(1));
try{if(sessionStorage.getItem('bv-silindi')){sessionStorage.removeItem('bv-silindi');setTimeout(()=>toast('Hesabın ve bütün verilerin silindi'),800)}}catch(e){}
Social.wait().then(ok=>{if(ok&&Social.myCode)Social.myCode().then(c=>{fcode=c;if(c&&tab==='arkadaslar')renderPage()});if(ok&&Social.blocks)Social.blocks().then(l=>{blk=new Set(l);if(tab==='forum')renderPage()}).catch(()=>{});if(tab!=='ciftlik')showTab(tab);if(!ok)return;if(RM0&&Social.act){const t0=Date.now();Social.act([]).then(r=>srvSync(r,t0)).catch(()=>{})}Social.onRevives(applyRevives);pubFarm(true);mkLoad();setInterval(()=>{if(sheet==='pazar'||++mkTick%6===0)mkLoad()},15000)});
document.getElementById('boot').remove();requestAnimationFrame(frame);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&SQ.length){clearTimeout(sqT);sqFlush()}});
if(document.fonts)document.fonts.ready.then(()=>{});
})().catch(e=>{console.error(e);const d=document.getElementById('boot');if(d)d.textContent='Oyun yüklenemedi: '+e.message});

/* Dokunmatikte ad etiketi: title'lı simgeye (sipariş/üretim malzemesi vb.) dokununca ad kalıcı görünür; başka yere dokununca ya da kaydırınca kapanır */
{const L=document.createElement('div');L.className='tip lbl';L.hidden=true;document.body.appendChild(L);let cur=null;
 const hide=()=>{L.hidden=true;cur=null};
 document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[title]');
  if(!t||t.closest('button,a,input,textarea,select')||!t.title){hide();return}
  if(cur===t){hide();return}cur=t;L.textContent=t.title;L.hidden=false;
  const r=t.getBoundingClientRect(),w=L.offsetWidth,h=L.offsetHeight;let x=r.left+r.width/2-w/2,y=r.top-h-8;
  x=Math.max(6,Math.min(innerWidth-w-6,x));if(y<6)y=r.bottom+8;L.style.transform=`translate(${x}px,${y}px)`},true);
 addEventListener('scroll',hide,true);addEventListener('resize',hide)}
