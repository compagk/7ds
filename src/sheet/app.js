{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mod=s=>Math.floor(((+s||0)-10)/2);
const sg=n=>(n>=0?'+':'')+n;
let KEY='7ds-characters-v1';
const uid=()=>Math.random().toString(36).slice(2,10);

function blank(){return{id:uid(),name:'New sailor',player:'',people:'Human',giftChoice:'',giftUsed:false,home:'Bellhaven',origin:'Islander',occupation:'',crewRole:'',level:3,
abilities:{STR:15,DEX:14,CON:13,INT:12,WIS:10,CHA:8},saves:[],skills:{},tools:'',languages:'Common',
armor:'none',shield:false,acBonus:0,speedBonus:0,hp:null,temp:0,hdSpent:0,death:{s:0,f:0},exhaustion:0,conditions:[],
resolve:4,reserve:0,strain:0,burnout:false,flags:{sr:false,ultU:false,ultD:false},
disciplines:[],godshard:{bound:false,relic:'',domain:'',ability:'WIS',rank:1,form:'',techs:[]},
weapons:[{name:'Dagger',ability:'DEX',die:'1d4',type:'piercing',props:'Light, finesse, thrown 20/60',bonus:0}],
coins:{star:0,crown:50,sail:0,shell:0},gear:[['Clothes, traveler’s',1],['Backpack',1],['Bedroll',1],['Waterskin',1],['Rations (1 day)',3],['Rope, hempen (50 feet)',1],['Tinderbox',1]].map(([item,qty])=>({item,qty,uses:'',loc:'Pack'})),
story:{},ambition:{target:4,progress:0},learning:[],pending:'',notes:'',
ship:{name:'',ac:'',hull:'',hullMax:'',threshold:'',speed:'',handling:'',crewMin:'',cargo:'',provisions:'',morale:3,treasury:'',upgrades:[],notes:''}};}

const ESSENTIALS=[['Clothes, traveler’s',1],['Backpack',1],['Bedroll',1],['Waterskin',1],['Rations (1 day)',3],['Rope, hempen (50 feet)',1],['Tinderbox',1]];
const toolItem=t=>{const k=String(t||'').toLowerCase().replace(/[’']s?\b/g,'').split(/[ (]/)[0];const x=CATALOG.find(x=>(x[0]==='Tools'||x[0]==='Musical instruments')&&x[1].toLowerCase().startsWith(k));return x?x[1]:t;};
const BUNDLES={'Clothing, pack, bedroll, waterskin':['Clothes, traveler’s','Backpack','Bedroll','Waterskin'],'Rope (50 ft), tinderbox':['Rope, hempen (50 feet)','Tinderbox'],'Rations (days)':['Rations (1 day)'],'Carpenter kit':['Carpenter’s tools'],'Smith kit':['Smith’s tools'],'Navigator tools':['Navigator’s tools']};
function splitGear(c){const out=[];const add=(item,qty,g)=>{const e=out.find(x=>x.item===item);if(e)e.qty=(+e.qty||0)+(+qty||0);else out.push({...g,item,qty});};
 (c.gear||[]).forEach(g=>{if(BUNDLES[g.item])BUNDLES[g.item].forEach(n=>add(n,g.item==='Rations (days)'?g.qty:g.qty||1,g));else if(g.item==='Proficient tool kit')add(toolItem(split(c.tools)[0]||'Healer kit'),1,g);else add(g.item,g.qty,g);});c.gear=out;return c;}
function ready(n){
 const c=blank();Object.assign(c,n);c.id=uid();splitGear(c);ESSENTIALS.forEach(([n,q])=>{if(!c.gear.some(g=>g.item===n))c.gear.push({item:n,qty:q,uses:'',loc:'Pack'});});if(c.gear.some(g=>/^(Arrows|Crossbow bolts)/.test(g.item))&&!c.gear.some(g=>/^Quiver|^Case, crossbow/.test(g.item)))c.gear.push({item:'Quiver',qty:1,uses:'',loc:'Belt'});return c;}
const READY=[
 {name:'Mara Tideward',abilities:{STR:17,DEX:14,CON:14,INT:10,WIS:12,CHA:8},giftChoice:'History',saves:['STR','WIS'],skills:{Athletics:1,Acrobatics:1,Perception:1,Intimidation:1,History:1},tools:'Water vehicles; carpentry',armor:'scale',shield:true,
  weapons:[{name:'Longsword',ability:'STR',die:'1d8',type:'slashing',props:'Versatile 1d10',bonus:0},{name:'Dagger',ability:'STR',die:'1d4',type:'piercing',props:'Light, finesse, thrown 20/60',bonus:0}],
  disciplines:[{name:'Blade Mastery',ability:'STR',rank:1,known:['Edge Inspection','Measured Footwork','Precision Cut','Flowing Guard']},{name:'Iron Body',ability:'CON',rank:1,known:['Conditioned Breath','Stable Footing','Brace Impact','Immovable Posture']},{name:'Command',ability:'WIS',rank:1,known:["Clear Orders", "Read the Field", "Tactical Opening", "Take Cover"]}],story:{dream1:'Protect the fishing family who raised her; master the blade.'},occupation:'Deckhand',
  gear:[{item:'Carpenter kit',qty:1,uses:'',loc:'Pack'},{item:'Clothing, pack, bedroll, waterskin',qty:1,uses:'',loc:'Pack'},{item:'Rations (days)',qty:3,uses:'',loc:'Pack'},{item:'Rope (50 ft), tinderbox',qty:1,uses:'',loc:'Pack'}]},
 {name:'Nico Farshot',abilities:{STR:8,DEX:17,CON:14,INT:10,WIS:14,CHA:12},giftChoice:'Investigation',saves:['DEX','WIS'],skills:{Perception:1,Survival:1,Stealth:1,Acrobatics:1,Investigation:1},tools:'Navigation; cartography',armor:'studded',
  weapons:[{name:'Longbow',ability:'DEX',die:'1d8',type:'piercing',props:'150/600, two hands',bonus:0},{name:'Dagger',ability:'DEX',die:'1d4',type:'piercing',props:'Light, finesse, thrown 20/60',bonus:0}],
  disciplines:[{name:'Deadeye',ability:'DEX',rank:1,known:['Rangefinder','Ammunition Check','Called Shot','Snap Shot']},{name:'Acrobatics',ability:'DEX',rank:1,known:["Practiced Landing", "Rigging Sense", "Vaulting Strike", "Quick Recovery"]},{name:'Creature Hunter',ability:'WIS',rank:1,known:['Trace Reader','Field Notes',"Hunter's Warning",'Pinpoint Weakness']}],story:{dream1:'Chart an island nobody has mapped; send charts home.'},occupation:'Marksman',
  gear:[{item:'Arrows',qty:20,uses:'',loc:'Quiver'},{item:'Navigator tools',qty:1,uses:'',loc:'Pack'},{item:'Clothing, pack, bedroll, waterskin',qty:1,uses:'',loc:'Pack'},{item:'Rations (days)',qty:3,uses:'',loc:'Pack'}]},
 {name:'Iona Salt',abilities:{STR:8,DEX:14,CON:14,INT:12,WIS:17,CHA:10},giftChoice:'History',saves:['CON','WIS'],skills:{Medicine:1,Insight:1,Nature:1,Persuasion:1,History:1},tools:'Medicine kit; herbalism',armor:'breast',
  weapons:[{name:'Rapier',ability:'DEX',die:'1d8',type:'piercing',props:'Finesse, one hand',bonus:0}],
  disciplines:[{name:'Medicine',ability:'WIS',rank:1,known:['Triage','Remedy Assessment','Emergency Treatment','Practiced Dressing']},{name:'Spirit Discipline',ability:'WIS',rank:1,known:['Centering Routine','Read Intent','Unshaken Will','Rallying Voice']},{name:'Beast Bond',ability:'WIS',rank:1,known:["Animal Rapport", "Trusted Companion", "Directed Strike", "Protect the Pack"]}],story:{dream1:'Find a cure for the fever that devastated her home.'},occupation:'Physician',
  gear:[{item:'Healer kit',qty:1,uses:'10',loc:'Belt'},{item:'Field dressing',qty:2,uses:'',loc:'Belt'},{item:'Herbalism kit',qty:1,uses:'',loc:'Pack'},{item:'Supply credit (Crowns)',qty:5,uses:'',loc:'—'}]},
 {name:'Perrin Rivet',abilities:{STR:10,DEX:14,CON:14,INT:17,WIS:12,CHA:8},giftChoice:'Insight',saves:['CON','INT'],skills:{Investigation:1,Athletics:1,History:1,Perception:1,Insight:1},tools:'Carpentry; smithing',armor:'breast',
  weapons:[{name:'Rapier',ability:'DEX',die:'1d8',type:'piercing',props:'Finesse, one hand',bonus:0}],
  disciplines:[{name:'Inventor',ability:'INT',rank:1,known:['Mechanical Assessment','Improvised Tool','Snare Deployment','Field Reinforcement']},{name:'Creature Hunter',ability:'INT',rank:1,known:['Trace Reader','Field Notes',"Hunter's Warning",'Pinpoint Weakness']},{name:'Iron Body',ability:'CON',rank:1,known:['Conditioned Breath','Stable Footing','Brace Impact','Immovable Posture']}],story:{dream1:'Build a ship capable of reaching an impossible harbor.'},occupation:'Engineer',
  gear:[{item:'Carpenter kit',qty:1,uses:'',loc:'Pack'},{item:'Smith kit',qty:1,uses:'',loc:'Pack'},{item:'Snare kit',qty:2,uses:'',loc:'Pack'},{item:'Brace kit',qty:2,uses:'',loc:'Pack'},{item:'Supply credit (Crowns)',qty:7,uses:'',loc:'—'}]}];

// ---------- storage ----------
let db={chars:[],cur:null,tab:'play',mode:'n'};let log=[];
function load(){try{const s=JSON.parse(localStorage.getItem(KEY)||'null');if(s&&s.chars)db=Object.assign(db,s);}catch(e){}}
let saveT;function save(){clearTimeout(saveT);saveT=setTimeout(()=>{try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}if(typeof cloudDirty==='function')cloudDirty();},200);window.claude?.hot?.snapshot?.(()=>db);}
const C=()=>db.chars.find(c=>c.id===db.cur);
const T=()=>db.view==='build'&&db.draft?db.draft:C();
function norm(c){const b=blank();if(c.gear)splitGear(c);delete c.gmEdit;const LEG={'Begin another discipline':'Try another discipline','Practical training':'Practice a skill','Refinement':'Refine a technique'};(c.learning||[]).forEach(l=>{if(LEG[l.choice])l.choice=LEG[l.choice];});for(const k in b)if(c[k]===undefined)c[k]=b[k];for(const k of['flags','godshard','ship','story','ambition','coins','death'])c[k]=Object.assign({},b[k],c[k]);return c;}

// ---------- homebrew from the Dungeon Master ----------
// c.homebrew is written by the campaign site only; what the player does with a piece (off = not worn,
// used = uses spent, hp = a companion's hit points) is kept under c.hbState, so neither overwrites the
// other when the sheet syncs. campaigns/js/rules.js has the same sums; change both together.
const brews=(c,kind)=>(Array.isArray(c.homebrew)?c.homebrew:[]).filter(b=>b&&(!kind||b.kind===kind));
const brewSt=(c,b)=>(c.hbState||{})[b.id]||{};
const brewSet=(c,id,o)=>{c.hbState={...(c.hbState||{}),[id]:{...((c.hbState||{})[id]||{}),...o}};};
const brewSum=(c,k)=>brews(c,'item').reduce((a,b)=>a+(brewSt(c,b).off?0:+b[k]||0),0);
const brewWeapons=c=>brews(c,'item').filter(b=>b.die&&!brewSt(c,b).off).map(b=>({name:b.name,ability:b.ability||'STR/DEX',die:b.die,type:b.dtype||'',props:b.props||'',bonus:+b.bonus||0}));
const brewLeft=(c,b)=>+b.uses?Math.max(0,+b.uses-(+brewSt(c,b).used||0)):null;
function brewRest(c,long){brews(c).forEach(b=>{const s=brewSt(c,b);if(long&&s.hp!=null)brewSet(c,b.id,{hp:null});if(s.used&&b.recharge!=='never'&&(long||b.recharge==='short'))brewSet(c,b.id,{used:0});});}

// ---------- rules math ----------
const PB=l=>l<5?2:l<9?3:l<13?4:l<17?5:6;
const SLOTS=l=>l<5?1:l<11?2:3;
const M=(c,a)=>mod(c.abilities[a]);
const people=c=>PEOPLES.find(p=>p.n===c.people)||PEOPLES[0];
function hpMax(c){const con=M(c,'CON');let h=10+con+(c.level-1)*Math.max(1,6+con);h=Math.max(1,h);if(c.exhaustion>=4)h=Math.floor(h/2);return h;}
function ac(c){const a=ARMOR[c.armor]||ARMOR.none;const d=M(c,'DEX');let base=a[1]+Math.min(d,a[2]);
 if(c.armor==='none'&&c.people==='Drakekin'&&c.giftChoice==='Protective Scales')base=12+d;
 return base+(c.shield?2:0)+(+c.acBonus||0)+brewSum(c,'ac');}
function speed(c){let s=30+(+c.speedBonus||0)+brewSum(c,'speed');if(c.armor==='heavy'&&c.abilities.STR<15)s-=10;if(c.exhaustion>=5)return 0;if(c.exhaustion>=2)s=Math.floor(s/2);if(c.conditions.includes('Grappled')||c.conditions.includes('Restrained'))return 0;return s;}
const skillBonus=(c,s)=>{const [n,a]=s;return M(c,a)+(c.skills[n]?PB(c.level)*c.skills[n]:0);};
const saveBonus=(c,a)=>M(c,a)+(c.saves.includes(a)?PB(c.level):0)+brewSum(c,'save');
const uRank=c=>Math.max(0,...c.disciplines.map(d=>+d.rank||0));
const rCap=c=>POOLCAP[uRank(c)];
const dCap=c=>c.godshard.bound?POOLCAP[+c.godshard.rank||1]:0;
function effCost(base,trank,drank,level,major){let r=+base||0;if(r===0)return 0;
 if(trank===1&&drank>=2)return 0;if(trank===2&&drank>=3)return 0;
 if(trank===3||trank===4){r-=(level>=13)+(level>=17);r=Math.max(major?2:1,r);}return r;}
const discOf=n=>DISC.find(d=>d.name===n);

// ---------- dice ----------
function roll(expr){const m=String(expr).match(/(\d*)d(\d+)/g)||[];let tot=0,parts=[];for(const t of m){const[a,b]=t.split('d');for(let i=0;i<(+a||1);i++){const r=1+Math.floor(Math.random()*+b);tot+=r;parts.push(r);}}return{tot,parts};}
const QS=new URLSearchParams(location.search),CAMP=QS.get('campaign'),EMBED=QS.get('embed')==='1',PCHAR=QS.get('char');
const rollWait=new Map();
function remoteRoll(label,expr,mode){if(!CAMP||window.parent===window)return false;const id=uid();rollWait.set(id,{label,expr,mode});
 window.parent.postMessage({type:'7ds-roll',id,label,expr,mode:mode==='a'?'advantage':mode==='d'?'disadvantage':'normal'},location.origin);
 rollWait.get(id).t=setTimeout(()=>{if(rollWait.has(id)){rollWait.delete(id);push(label,'…','The campaign roller did not answer. Try again.');}},12000);return true;}
addEventListener('message',e=>{if(e.origin!==location.origin||e.data?.type!=='7ds-roll-result')return;const w=rollWait.get(e.data.id);if(!w)return;clearTimeout(w.t);rollWait.delete(e.data.id);
 if(e.data.error){push(w.label,'!',e.data.error);return;}const r=e.data.roll;const terms=r.detail?.terms||[];
 const txt=terms.map(t=>t.flat!=null?(t.sign<0?'−':'+')+t.flat:`${t.sign<0?'−':''}${t.count}d${t.sides} [${t.rolls.join(', ')}]${t.keep?' keep '+(t.keep[1]==='h'?'high':'low'):''}`).join(' ');
 const d=terms.find(t=>t.sides===20&&t.kept?.length===1);const vis={public:'shared with the campaign',private:'private',gm:'DM only',whisper:'whisper'}[e.data.visibility]||'';
 push(w.label,r.total,`${txt} · ${vis}`,d?(d.kept[0]===20?'nat 20':d.kept[0]===1?'nat 1':''):'');});
function d20(label,bonus){if(remoteRoll(label,'1d20'+(bonus?sg(bonus):''),db.mode))return;const a=1+Math.floor(Math.random()*20),b=1+Math.floor(Math.random()*20);let k=a,note='';
 if(db.mode==='a'){k=Math.max(a,b);note=` (adv ${a}, ${b})`;}else if(db.mode==='d'){k=Math.min(a,b);note=` (dis ${a}, ${b})`;}
 const t=k+bonus;push(label,t,`d20 ${k}${note} ${sg(bonus)}`,k===20?'nat 20':k===1?'nat 1':'');}
function dmg(label,die,bonus){if(/^\d*d\d+$/.test(die)&&remoteRoll(label,die+(bonus?sg(bonus):''),'n'))return;const r=roll(die);push(label,r.tot+bonus,`${die} [${r.parts.join(', ')}] ${bonus?sg(bonus):''}`);}
function push(label,total,detail,flag=''){log.unshift({label,total,detail,flag});log=log.slice(0,30);drawLog(true);}
function drawLog(pop){const L=$('#log');if(!L)return;L.innerHTML=log.length?log.map((r,i)=>`<li class="${i===0&&pop?'new':''}"><b>${esc(r.total)}</b><span>${esc(r.label)}${r.flag?` <em>${esc(r.flag)}</em>`:''}<small>${esc(r.detail)}</small></span></li>`).join(''):'<li class="empty">Tap any bonus on the sheet to roll it.</li>';
 if(pop&&log[0]){const t=$('#toast');t.innerHTML=`<b>${esc(log[0].total)}</b> ${esc(log[0].label)}${log[0].flag?` · <em>${esc(log[0].flag)}</em>`:''}<small>${esc(log[0].detail)}</small>`;t.classList.add('on');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('on'),3200);}}

// ---------- small builders ----------
const inp=(k,v,o={})=>`<input id="f-${k.replace(/\W/g,'_')}" data-k="${k}" value="${esc(v)}" ${o.type?`type="${o.type}"`:''} ${o.min!=null?`min="${o.min}"`:''} ${o.max!=null?`max="${o.max}"`:''} ${o.ph?`placeholder="${esc(o.ph)}"`:''} ${o.r?'data-r':''} ${o.cls?`class="${o.cls}"`:''} aria-label="${esc(o.label||k)}">`;
const area=(k,v,ph='',rows=2)=>`<textarea id="f-${k.replace(/\W/g,'_')}" data-k="${k}" rows="${rows}" placeholder="${esc(ph)}">${esc(v)}</textarea>`;
const sel=(k,v,opts,o={})=>`<select id="f-${k.replace(/\W/g,'_')}" data-k="${k}" data-r ${o.num?'data-num':''} aria-label="${esc(o.label||k)}">${opts.map(x=>{const[val,lab]=Array.isArray(x)?x:[x,x];return`<option value="${esc(val)}" ${String(val)===String(v)?'selected':''}>${esc(lab)}</option>`}).join('')}</select>`;
const NOTES_SEEN='<p class="note">In a campaign, your GM can read these notes and they show in your journal there. Other players see them only if you publish them.</p>';
const fld=(label,html,cls='')=>`<label class="fld ${cls}"><span>${label}</span>${html}</label>`;
const vers=(c,w,dm)=>{const m=String(w.props||'').match(/versatile\s*\(?\s*(\d*d\d+)/i);return m?` <button class="rb" data-dmg="${m[1]}" data-b="${dm}" data-roll="${esc(w.name)} two-handed damage" title="Versatile: both hands on the weapon${c.shield?' (set the shield aside first)':''}">2H ${m[1]}${dm?sg(dm):''}</button>`:'';};
const rb=(label,bonus,txt)=>`<button class="rb" data-roll="${esc(label)}" data-b="${bonus}">${txt??sg(bonus)}</button>`;
const pips=(cur,max,act,cls='')=>`<div class="pips ${cls}">${Array.from({length:max},(_,i)=>`<button class="pip ${i<cur?'on':''}" data-act="${act}" data-i="${i}" aria-label="${act} ${i+1}"></button>`).join('')}</div>`;

// ---------- views ----------
const split=s=>String(s||'').split(/[;,]/).map(x=>x.trim()).filter(Boolean);
function picker(c,k,label,list,ph){const have=split(c[k]);if(LK(c))return `<div class="picker"><span class="lbl">${label}</span><div class="chips">${have.map(x=>`<span class="chip on">${esc(x)}</span>`).join('')||'<span class="note">None yet</span>'}</div></div>`;return `<div class="picker"><span class="lbl">${label}</span><div class="chips">${have.map(x=>`<span class="chip on">${esc(x)}<button class="cx" data-unpick="${k}" data-v="${esc(x)}" aria-label="Remove ${esc(x)}">×</button></span>`).join('')||'<span class="note">None yet</span>'}</div>
 <div class="pickrow"><select data-pick="${k}" id="pk-${k}" aria-label="${ph}"><option value="">${ph}</option>${list.filter(x=>!have.includes(x)).map(x=>`<option value="${esc(x)}">${esc(optLab(x))}</option>`).join('')}<option value="__other">Other (type your own)…</option></select>
 <input id="pko-${k}" data-pickother="${k}" placeholder="Type and press Enter" hidden></div></div>`;}
function vitals(c){const max=hpMax(c);if(c.hp==null)c.hp=max;const pct=Math.max(0,Math.min(100,c.hp/max*100));
 return `<section class="vitals">
 <div class="hpbox"><div class="hp-top"><span class="lbl">Hit points ${qh('HP')}</span><span class="big"><b data-c="hp">${c.hp}</b> / <span data-c="hpmax">${max}</span>${c.temp?` <i class="tmp">+${c.temp} temp</i>`:''}</span></div>
  <div class="bar"><i style="width:${pct}%"></i></div>
  <div class="hp-ctl"><input id="hpamt" type="number" min="0" inputmode="numeric" placeholder="Amount" aria-label="Amount"><button data-act="dmg" class="bad">Damage</button><button data-act="heal" class="good">Heal</button><button data-act="temp">Temp HP</button></div>
  ${c.hp<=0?`<div class="death"><span>Death saves</span><span>Successes ${pips(c.death.s,3,'ds')}</span><span>Failures ${pips(c.death.f,3,'df','red')}</span><button class="rb" data-death>Roll death save</button></div>`:''}
 </div>
 <div class="stat"><span class="lbl">Armor class ${qh('AC')}</span><b data-c="ac">${ac(c)}</b></div>
 <div class="stat"><span class="lbl">Initiative ${qh('INIT')}</span>${rb('Initiative',M(c,'DEX'))}</div>
 <div class="stat"><span class="lbl">Speed ${qh('SPD')}</span><b data-c="spd">${speed(c)}</b><small>ft${people(c).swim?` · swim ${people(c).swim}`:''}${c.giftChoice==='Climbing Limbs'?' · climb 30':''}</small></div>
 <div class="stat"><span class="lbl">Proficiency ${qh('PB')}</span><b>${sg(PB(c.level))}</b></div>
 <div class="stat"><span class="lbl">Attack slots ${qh('SLOTS')}</span><b>${SLOTS(c.level)}</b></div>
 <div class="stat"><span class="lbl">Hit Dice ${qh('HD')}</span><b>${c.level-c.hdSpent}</b><small>of ${c.level}</small></div>
 <div class="pool res"><span class="lbl">Resolve ${qh('R')}</span><div class="pool-row"><button data-act="r-" aria-label="Spend Resolve">−</button><b>${c.resolve}</b><span>/ ${rCap(c)}</span><button data-act="r+" aria-label="Regain Resolve">+</button></div></div>
 ${c.godshard.bound?`<div class="pool div"><span class="lbl">Divine Reserve ${qh('DR')}</span><div class="pool-row"><button data-act="d-" aria-label="Spend Reserve">−</button><b>${c.reserve}</b><span>/ ${dCap(c)}</span><button data-act="d+" aria-label="Regain Reserve">+</button></div></div>`:''}
 <div class="rest"><button data-act="short">Short rest</button><button data-act="long">Long rest</button></div>
 </section>`;}

const LK=c=>!c.setup;
const rankOK=(c,D,d,r)=>ULVL[r]<=c.level&&D.techniques.filter(t=>t.rank<r).every(t=>d.known.includes(t.name))&&!D.techniques.some(t=>t.rank>r&&d.known.includes(t.name));
const canKnow=(D,d,t)=>t.rank<=(+d.rank||1)&&(!t.ult||D.techniques.filter(x=>!x.ult).every(x=>d.known.includes(x.name)));
const INCAP=['Incapacitated','Paralyzed','Petrified','Stunned','Unconscious'];
const expAllowed=c=>Math.min(2,Math.floor(c.level/4));
const today=()=>new Date().toISOString().slice(0,10);
function lockbar(c){return c.setup?`<div class="lockbar open"><span>✎ <b>Setup:</b> fill in this sailor as they stand now. Every choice is checked against the handbook (rank levels, earlier techniques, Ultimate last, scores up to 20). When you’re done, tap Finish setup. After that, changes come only through <b>Level up</b> and <b>What did I learn?</b></span><button class="primary" data-finishsetup>Finish setup</button></div>`:'';}
const isSkill=v=>SKILLS.some(x=>x[0]===v);
const humanExtra=d=>d.people==='Human'&&(!d.giftChoice||isSkill(d.giftChoice))?1:0;
function giftSel(v,attr){const known=!v||isSkill(v)||TOOLLIST.includes(v)||LANGLIST.includes(v);const o=(arr,lab)=>`<optgroup label="${lab}">${arr.map(x=>`<option value="${esc(x)}" ${x===v?'selected':''}>${esc(optLab(x))}</option>`).join('')}</optgroup>`;
 return `<select ${attr} aria-label="Adaptable choice"><option value="">Choose a skill, tool or language…</option>${known?'':`<option selected>${esc(v)}</option>`}${o(SKILLS.map(x=>x[0]),'Skills')}${o(TOOLLIST,'Tools')}${o(LANGLIST,'Languages (you already speak Common)')}</select>`;}
function tabSheet(c){const p=people(c);const pb=PB(c.level);const guide=`<details class="card guide" ${c.learning.length?'':'open'}><summary><h2>How to use this sheet</h2></summary><div class="g3"><div><b>Tap a number to roll it.</b> Every bonus with a box around it rolls a d20 (or damage dice) and shows the total at the bottom of the screen. Use Advantage or Disadvantage at the top when the GM says so ${qh('ADV')}.</div><div><b>On your turn</b> you can move up to your speed, take one action (attack, use a technique, help, hide…), and maybe a bonus action if something gives you one. Out of turn, you get one reaction.</div><div><b>Tap any ?</b> for a plain explanation. Your techniques are on the Techniques tab; press Use to spend Resolve. After each game, open the Learning tab and record what you learned.</div></div></details>`;
 const pp=10+skillBonus(c,SKILLS.find(s=>s[0]==='Perception'));
 const exp=Object.values(c.skills).filter(v=>v===2).length;
 return guide+`<div class="grid2">
 <section class="card"><h2>Identity</h2><div class="fields">
  ${fld('Character name',inp('name',c.name,{r:1}))}${fld('Player',inp('player',c.player))}
  ${LK(c)?fld('People',`<b class="fixed">${esc(c.people)}</b>`):fld('People',sel('people',c.people,PEOPLES.map(p=>p.n)))}
  ${LK(c)?fld('Level',`<b class="fixed">${c.level}</b><small class="note">Use “Level up” when the GM announces it.</small>`):fld('Level',sel('level',c.level,Array.from({length:20},(_,i)=>i+1),{num:1}))}
  ${fld('Home island',sel('home',c.home,HOMES.concat(HOMES.includes(c.home)?[]:[c.home])))}
  ${fld('Origin',sel('origin',c.origin,ORIGINS.map(o=>o[0]).concat(['Custom'])))}
  ${fld('Occupation',inp('occupation',c.occupation))}${fld('Crew role',sel('crewRole',c.crewRole,[['','None yet'],...ROLES]))}
 </div>
 <div class="gift"><h3>${esc(p.gift)} <small>${esc(p.n)} natural gift · ${esc(p.size)} · ${esc(p.life)}</small></h3><p>${esc(p.text)}</p>
  ${p.choice?fld(p.choice,p.options?sel('giftChoice',c.giftChoice,[['','Choose…'],...p.options]):giftSel(c.giftChoice,'id="f-giftChoice" data-k="giftChoice" data-r')):''}
  ${c.people==='Beastkin'&&ADAPT[c.giftChoice]?`<p class="note">${esc(ADAPT[c.giftChoice])}</p>`:''}
  ${p.uses?`<label class="chk"><input type="checkbox" data-k="giftUsed" ${c.giftUsed?'checked':''}> Used this long rest</label>`:''}
 </div>
 ${islandOf(c.home)?`<details class="isle"><summary>About ${esc(islandOf(c.home).n)}, your home island</summary><div class="detail island">${islandImg(islandOf(c.home))}<div>${islandInfo(islandOf(c.home))}</div></div></details>`:''}
 ${(()=>{const o=ORIGINS.find(o=>o[0]===c.origin);return o?`<p class="note">Origin suggestion: skills ${esc(o[1])}; tool ${esc(o[2])}. Flavor only, no extra bonus.</p>`:''})()}
 </section>

 <section class="card"><h2>Abilities and saves ${qh('SAVE')}</h2>
 <div class="abils">${ABIL.map(a=>`<div class="ab"><span class="lbl">${ABNAME[a]}</span>${rb(ABNAME[a]+' check',M(c,a),`<b data-c="m-${a}">${sg(M(c,a))}</b>`)}<input type="number" min="1" max="20" inputmode="numeric" data-k="abilities.${a}" id="f-ab-${a}" value="${c.abilities[a]}" aria-label="${a} score" ${LK(c)?'readonly title="Raised only by Level up"':''}>
  <div class="sv"><label class="chk" title="Proficient save"><input type="checkbox" data-save="${a}" ${c.saves.includes(a)?'checked':''} ${(LK(c)&&(c.saves.includes(a)||c.saves.length>=2))||(!c.saves.includes(a)&&c.saves.some(s=>(['STR','DEX','CON'].includes(s))===(['STR','DEX','CON'].includes(a))))?'disabled':''}> save</label>${rb(ABNAME[a]+' save',saveBonus(c,a),`<span data-c="s-${a}">${sg(saveBonus(c,a))}</span>`)}</div></div>`).join('')}</div>
 <p class="note">Choose two save proficiencies: one of STR/DEX/CON and one of INT/WIS/CHA. ${c.saves.length!==2?`<strong>${c.saves.length} chosen.</strong>`:''} Score cap 20 (before items).</p>
 ${picker(c,'tools','Tool proficiencies',TOOLLIST,'Add a tool…')}${picker(c,'languages','Languages',['Common',...LANGLIST],'Add a language…')}
 <p class="note">At creation: two tools or languages in any mix. Everyone speaks Common. Pick “Other” to type one your GM allows.</p>
 </section>

 <section class="card"><h2>Skills ${qh('SKILL')} <small>passive Perception <b data-c="pp">${pp}</b></small></h2>
 <ul class="skills">${SKILLS.map(s=>{const v=c.skills[s[0]]||0;return`<li><button class="prof p${v}" data-skill="${esc(s[0])}" ${LK(c)?'disabled':''} aria-label="Proficiency for ${esc(s[0])}" title="Tap: untrained → proficient → expertise"></button><span>${esc(s[0])}${s[2]?` <i>(${s[2]})</i>`:''} <small>${s[1]}</small></span>${rb(s[0],skillBonus(c,s),`<span data-c="k-${esc(s[0])}">${sg(skillBonus(c,s))}</span>`)}</li>`}).join('')}</ul>
 <p class="note">${LK(c)?'New skills and expertise come from “Practice a skill” in What did I learn?.':'Tap the circle to cycle untrained, proficient, expertise.'} Expertise: one per four levels, at most two (you may have ${expAllowed(c)}) ${exp>expAllowed(c)?'<strong>(over the limit)</strong>':''}.</p>
 </section>

 <section class="card"><h2>Attacks</h2>
 <div class="fields">${fld('Armor',sel('armor',c.armor,Object.entries(ARMOR).map(([k,v])=>[k,v[0]+(k==='none'?'':` · ${(v[6]||'').split(',')[0]} · AC ${v[1]}${v[2]===99?' + DEX':v[2]?' + DEX (max 2)':''}`)])))}
 <label class="chk tall"><input type="checkbox" data-k="shield" data-r ${c.shield?'checked':''}> Shield held (+2)</label>
 ${fld('Other AC bonus',inp('acBonus',c.acBonus,{type:'number',r:1}))}${fld('Speed adjustment',inp('speedBonus',c.speedBonus,{type:'number',r:1}))}</div>
 ${ARMOR[c.armor]?.[3]?'<p class="note">This armor imposes disadvantage on Stealth.</p>':''}${/STR 1[35]/.test(ARMOR[c.armor]?.[6]||'')?`<p class="note">${esc(ARMOR[c.armor][6].split(', ')[1])} while wearing it. Heavy armor needs heavy armor training (a learning choice).</p>`:/Heavy/.test(ARMOR[c.armor]?.[6]||'')?'<p class="note">Heavy armor needs heavy armor training (a learning choice).</p>':''}
 <table class="weap stack"><thead><tr><th>Weapon</th><th>Hit</th><th>Damage</th><th>Properties</th><th></th></tr></thead><tbody>
 ${c.weapons.map((w,i)=>{const ab=w.ability==='DEX'?'DEX':w.ability==='STR'?'STR':(M(c,'DEX')>M(c,'STR')?'DEX':'STR');const hit=pb+M(c,ab)+(+w.bonus||0);const dm=Math.max(0,M(c,ab))+(+w.bonus||0);
  const unarmed=w.die==='0'||!/d/.test(w.die);
  return `<tr><td><input data-k="weapons.${i}.name" id="f-w${i}n" value="${esc(w.name)}" aria-label="Weapon name"><small>${sel(`weapons.${i}.ability`,w.ability,[['STR/DEX','Best of STR/DEX'],'STR','DEX'])}</small></td>
  <td>${rb(w.name+' attack',hit)}</td><td>${unarmed?rb(w.name+' damage',0,`${1+M(c,'STR')} ${esc(w.type)}`).replace('data-roll','data-flat="'+(1+M(c,'STR'))+'" data-roll'):`<button class="rb" data-dmg="${esc(w.die)}" data-b="${dm}" data-roll="${esc(w.name)} damage">${esc(w.die)}${dm?sg(dm):''}</button>${vers(c,w,dm)} <small>${esc(w.type)}</small>`}</td>
  <td><input data-k="weapons.${i}.props" id="f-w${i}p" value="${esc(w.props)}" aria-label="Properties"></td><td><button class="x" data-del="weapons" data-i="${i}" aria-label="Remove weapon">×</button></td></tr>`}).join('')}
 </tbody></table>
 <div class="addrow"><select id="f-_addw" data-k="_addw" aria-label="Add a weapon"><option value="">Add a weapon…</option>${[...new Set(WEAPONS.map(w=>w[7]))].map(g=>`<optgroup label="${esc(g)}">${WEAPONS.filter(w=>w[7]===g).map(w=>`<option value="${esc(w[0])}">${esc(w[0])} · ${w[1]==='0'?'1 + STR':w[1]==='1d1'?'1':w[1]} ${esc(w[2])}</option>`).join('')}</optgroup>`).join('')}</select></div>
 <p class="note">Attack = d20 + PB + STR or DEX. Natural 20 doubles damage dice, not modifiers. Light weapons: off-hand bonus attack adds no positive modifier.</p>
 </section>

 <section class="card"><h2>Condition and strain ${qh('EXH')}</h2>
 <div class="fields">${fld('Exhaustion',sel('exhaustion',c.exhaustion,EXH.map((e,i)=>[i,`${i} · ${e}`]),{num:1}))}
 ${fld('Strain (Overchannel)',sel('strain',c.strain,[0,1,2,3],{num:1}))}
 <label class="chk tall"><input type="checkbox" data-k="burnout" data-r ${c.burnout?'checked':''}> Burnout (no divine use)</label>
 ${fld('Hit Dice spent',sel('hdSpent',c.hdSpent,Array.from({length:c.level+1},(_,i)=>i),{num:1}))}</div>
 <div class="conds">${CONDITIONS.map(([n,t])=>`<button class="cond ${c.conditions.includes(n)?'on':''}" data-cond="${n}" title="${esc(t)}">${n}</button>`).join('')}</div>
 ${c.conditions.length?`<ul class="condlist">${c.conditions.map(n=>`<li><b>${n}</b> ${esc((CONDITIONS.find(x=>x[0]===n)||[])[1])}</li>`).join('')}</ul>`:''}
 <div class="flags"><span class="lbl">Once per long rest</span>
 <label class="chk"><input type="checkbox" data-k="flags.sr" ${c.flags.sr?'checked':''}> Short-rest pool refill used</label>
 <label class="chk"><input type="checkbox" data-k="flags.ultU" ${c.flags.ultU?'checked':''}> Unbound Ultimate used</label>
 <label class="chk"><input type="checkbox" data-k="flags.ultD" ${c.flags.ultD?'checked':''}> Divine Ultimate used</label></div>
 </section>
 </div>`;}

function techCard(c,t,dr,dab,known,di){const cost=t.ult?'1/LR':effCost(t.r,t.rank,dr,c.level,t.major);
 const printed=t.ult?'':t.r;const free=!t.ult&&t.r>0&&cost===0;
 return `<details class="tech ${known?'known':''}"><summary><span class="tn">${esc(t.name)}</span><span class="tt">${esc(t.type||'')}</span><span class="tc ${free?'free':''}">${t.ult?'Ultimate':cost===0?(free?'free (earned)':'free'):cost+' R'}${!t.ult&&cost!==printed&&!free?` <s>${printed} R</s>`:''}</span>
 ${known?`<button class="use" data-use="${di}" data-t="${esc(t.name)}" data-cost="${t.ult?'U':cost}">Use</button>`:''}</summary>
 <dl class="parts">${[['Cost',t.ult?'Once per long rest (Ultimate)':cost===0?'Free':cost+' Resolve'],...techParts(t.cost)].map(p=>`<div><dt>${esc(p[0])}</dt><dd>${esc(p[1])}</dd></div>`).join('')}</dl><p>${esc(t.text)}</p>
 ${LK(c)?(known?'<p class="note">Learned</p>':''):(()=>{const D=DISC.find(x=>x.techniques.includes(t)),d=c.disciplines[di];const ok=known?!(t.rank<(+d.rank||1)):canKnow(D,d,t);return `<label class="chk"><input type="checkbox" data-know="${di}" data-t="${esc(t.name)}" ${known?'checked':''} ${ok?'':'disabled'}> Learned${ok?'':` <small>(${known?'needed for your current rank':t.rank>(+d.rank||1)?'rank not attained':'Ultimate is learned last'})</small>`}</label>`})()}</details>`;}

// Opened pieces stay open when the sheet is drawn again.
const brewOpen=new Set();document.addEventListener('toggle',e=>{const id=e.target.dataset?.hbd;if(id&&e.target.isConnected)brewOpen[e.target.open?'add':'delete'](id);},true);
const brewD=b=>`data-hbd="${esc(b.id)}" ${brewOpen.has(b.id)?'open':''}`;
const BREWTAG='<span class="tt">from your GM</span>';
const brewText=t=>t?`<p class="btext">${esc(t)}</p>`:'';
const brewUses=(c,b)=>{const n=brewLeft(c,b);return n==null?'':`<div class="buses"><span>${n} of ${+b.uses} use${+b.uses===1?'':'s'} left${b.recharge==='never'?'':b.recharge==='short'?' · back after a short or long rest':' · back after a long rest'}</span>${b.kind==='item'?`<button data-hbspend="${esc(b.id)}" ${n?'':'disabled'}>Use one</button>`:''}${n<+b.uses?`<button data-hbback="${esc(b.id)}">Undo</button>`:''}</div>`;};
// An ability: b.kind is unbound (Resolve) or godshard (Divine Reserve).
function brewAb(c,b){const div=b.kind==='godshard';const g=c.godshard;const d=!div&&b.discipline?c.disciplines.find(x=>x.name===b.discipline):null;const D=d&&discOf(d.name);
 const abl=div?g.ability:d?d.ability||D?.abilityOptions[0]||'WIS':b.ability||'WIS';const m=M(c,abl);const pb=PB(c.level);const rank=+b.rank||1;const ult=b.tier==='Ultimate';
 const cost=ult?'U':effCost(b.cost,rank,div?+g.rank||1:+d?.rank||0,c.level,b.tier==='Major');const unit=div?'DR':'R';const dm=/^(\d*d\d+)([+-]\d+)?$/.exec(String(b.damage||'').replace(/\s/g,''));const plus=(+(dm?.[2]||0))+(b.addMod?m:0);
 const facts=[['Cost',ult?'Once per long rest (Ultimate)':cost===0?'Free':`${cost} ${div?'Divine Reserve':'Resolve'}`],['When',b.action],['Target / range',b.range],['Save',b.save&&`${ABNAME[b.save]||b.save}, DC ${8+pb+m}`]].filter(x=>x[1]);
 return `<details class="tech known brew" ${brewD(b)}><summary><span class="tn">${esc(b.name)}</span><span class="tt">${b.discipline&&!div?esc(b.discipline)+' · ':''}${['','I','II','III','IV','V'][rank]||''} · from your GM</span><span class="tc ${!ult&&cost===0?'free':''}">${ult?'Ultimate':cost===0?'free':cost+' '+unit}</span>${div&&!g.bound?'':`<button class="use" data-hbuse="${esc(b.id)}" data-cost="${cost}">Use</button>`}</summary>
 <dl class="parts">${facts.map(p=>`<div><dt>${esc(p[0])}</dt><dd>${esc(p[1])}</dd></div>`).join('')}</dl>
 ${b.attack||dm?`<p>${b.attack?`${rb(b.name+' attack',pb+m)} to hit `:''}${dm?`<button class="rb" data-dmg="${esc(dm[1])}" data-b="${plus}" data-roll="${esc(b.name)}">${esc(dm[1])}${plus?sg(plus):''}</button> ${esc(b.dtype||'')}`:''}</p>`:''}${brewText(b.text)}${brewUses(c,b)}${div&&!g.bound?'<p class="note">You can use this once you are bonded to a Godshard.</p>':''}</details>`;}
// The hosted site shows a GM's item as its card (campaigns/js/itemcard.js); without it, a plain list stands in.
let IC=null,icAsked=false;function icLoad(){if(icAsked||!window.supabase)return;icAsked=true;import(new URL('../campaigns/js/itemcard.js',location.href).href).then(m=>{IC=m;m.wearCard();redraw();},e=>console.warn(e));}
function icFill(root){if(IC&&cloud.sb&&cloud.user)IC.fillPics(root,IC.sheetPic(cloud.sb,cloud.user.id));}
// An item or companion with a picture that this player has not seen yet is shown once, as a card, the next time nothing else is open.
function icNew(c){const dl=$('#dlg');if(!IC||!cloud.user||dl.open||db.view==='build')return;const b=[...brews(c,'item'),...brews(c,'companion')].find(b=>IC.isPic(b.pic)&&!brewSt(c,b).seen);if(!b)return;
 dl.className='icdlg';dl.innerHTML=`<form method="dialog"><h2>Your Game Master gave you something</h2>${(b.kind==='companion'?IC.creatureCard:IC.itemCard)(b.name,b,{seas:true,h:3})}<div class="row"><button value="see" class="primary">See it on my sheet</button><button value="ok">Close</button></div></form>`;
 icFill(dl);dl.onclose=()=>{dl.className='';brewSet(c,b.id,{seen:1});if(dl.returnValue==='see'){db.tab='play';brewOpen.add(b.id);}save();render();if(dl.returnValue==='see')document.querySelector(`[data-hbd="${CSS.escape(b.id)}"]`)?.scrollIntoView({block:'center'});};dl.returnValue='';dl.showModal();}
function brewItem(c,b){icLoad();const off=brewSt(c,b).off;const f=[b.category,b.rarity,+b.ac&&`AC ${sg(+b.ac)}`,+b.save&&`saves ${sg(+b.save)}`,+b.speed&&`speed ${sg(+b.speed)} ft`,b.value&&`worth ${b.value}`,+b.weight&&`${+b.weight} lb`,b.attune&&'needs attunement'].filter(Boolean);
 return `<details class="tech brew ${off?'':'known'}" ${brewD(b)}><summary>${IC?IC.isPic(b.pic)?`<img class="ic-thumb" data-itempic="${esc(b.pic)}" alt="">`:IC.sealImg(b.rarity,30):''}<span class="tn">${esc(b.name)}</span>${BREWTAG}${brewLeft(c,b)==null?'':`<span class="tc">${brewLeft(c,b)}/${+b.uses}</span>`}</summary>${IC?`<div class="icwrap">${IC.itemCard(b.name,b,{seas:true})}</div>${b.die&&!off?'<p class="note">It is with your attacks on the Play tab.</p>':''}`:`<p class="note">${esc(f.join(' · '))}</p>${b.die?`<p>${esc(b.die)}${+b.bonus?sg(+b.bonus):''} ${esc(b.dtype||'')}${b.props?' · '+esc(b.props):''}. ${off?'':'It is with your attacks on the Play tab.'}</p>`:''}${brewText(b.text)}`}${brewUses(c,b)}
 ${b.die||+b.ac||+b.save||+b.speed?`<label class="chk"><input type="checkbox" data-hbon="${esc(b.id)}" ${off?'':'checked'}> ${b.die?'Carried ready':'Worn or held'} (its numbers count)</label>`:''}</details>`;}
function brewPal(c,b){icLoad();const s=brewSt(c,b);const hp=s.hp==null?+b.hp||0:+s.hp;
 return `<details class="tech known brew" ${brewD(b)}><summary>${IC&&IC.isPic(b.pic)?`<img class="ic-thumb" data-itempic="${esc(b.pic)}" alt="">`:''}<span class="tn">${esc(b.name)}</span>${BREWTAG}${b.ac?`<span class="tc">AC ${esc(b.ac)}</span>`:''}</summary>${+b.hp?`<div class="buses"><label>Hit points <input type="number" min="0" max="${+b.hp}" inputmode="numeric" data-hbhp="${esc(b.id)}" value="${hp}" aria-label="Hit points of ${esc(b.name)}"> of ${+b.hp}</label></div>`:''}
 ${b.ac||b.hp||b.init||ABIL.some(a=>b.scores?.[a])?`<p>${rb(b.name+' initiative',+b.init||0,`Initiative ${sg(+b.init||0)}`)} ${ABIL.filter(a=>b.scores?.[a]).map(a=>rb(`${b.name} ${ABNAME[a]} check`,mod(b.scores[a]),`${a} ${sg(mod(b.scores[a]))}`)).join(' ')}</p>`:''}${IC?`<div class="icwrap">${IC.creatureCard(b.name,b,{seas:true})}</div>`:brewText(b.text)}${(b.abilities||[]).length?`<p class="note">Limited: ${esc(b.abilities.map(a=>a.name+(a.max?` (${a.max} per long rest)`:'')).join(', '))}</p>`:''}</details>`;}
const brewCard=(title,list)=>list.length?`<section class="card"><h2>${title}</h2><div class="techs">${list.join('')}</div></section>`:'';

function tabTech(c){const pb=PB(c.level);
 const used=c.disciplines.map(d=>d.name);
 return `${c.disciplines.length?'':`<section class="card fresh"><h2>No discipline yet</h2><p>Every sailor starts with three disciplines, each with all four Initiate techniques. Pick them in the editor.</p><button class="primary" data-editchar="3">Choose my disciplines</button></section>`}<section class="card intro"><h2>Unbound disciplines ${qh('RANK')}</h2><p>Every mortal grows through the twelve Unbound disciplines. Add each discipline you have begun, set the rank you have attained, and tick the techniques you have learned. Costs already include your earned efficiency (page 27): Rank I techniques become free once you attain Adept in that discipline, Rank II at Expert, and Rank III–IV costs drop by 1 at level 13 and again at 17.</p>
 <p class="poolline">Resolve cap <b>${rCap(c)}</b> (from your highest rank: ${URANK[uRank(c)]}). One Unbound Ultimate per long rest across all disciplines${c.flags.ultU?' <strong>(used)</strong>':''}.</p>
 ${LK(c)?'<p class="note">To start another discipline, use What did I learn? → Try another discipline (Learning tab or Play tab).</p>':''}<div class="addrow" ${LK(c)?'hidden':''}>${sel('_addd','',[['','Begin a discipline…'],...DISC.filter(d=>!used.includes(d.name)).map(d=>[d.name,`${d.name} · ${d.ability}`])])}</div></section>
 ${c.disciplines.map((d,di)=>{const D=discOf(d.name);if(!D)return'';const dab=d.ability||D.abilityOptions[0];const dc=8+pb+M(c,dab);const rank=+d.rank||1;
  const gateWarn=ULVL[rank]>c.level?`<p class="warn">${URANK[rank]} needs level ${ULVL[rank]}.</p>`:'';
  return `<section class="card disc">${ART['d:'+D.name]?`<div class="dban" style="background-image:linear-gradient(90deg,rgb(var(--veil)/.933) 25%,rgb(var(--veil)/.133)),url(${ART['d:'+D.name]})"><span>${esc(D.tag)}</span><small>Player Handbook page ${D.page}</small></div>`:''}<header>${emblem(D.name,'emb big')}<div><h2>${esc(D.name)}</h2><p class="blurb">${esc(D.intro||D.blurb)}</p></div>
  <div class="dstats"><div><span class="lbl">Save DC ${qh('DC')}</span><b>${dc}</b></div><div><span class="lbl">Technique check</span>${rb(D.name+' technique check',pb+M(c,dab))}</div>
  <div><span class="lbl">Known</span><b>${d.known.length}</b><small>/12</small></div></div></header>
  <div class="fields">${D.abilityOptions.length>1?fld('Discipline ability',sel(`disciplines.${di}.ability`,dab,D.abilityOptions)):fld('Discipline ability',`<b class="fixed">${dab}</b>`)}
  ${LK(c)?fld('Attained rank',`<b class="fixed">${['','I','II','III','IV','V'][rank]} · ${URANK[rank]}</b>`):fld('Attained rank',sel(`disciplines.${di}.rank`,rank,[1,2,3,4,5].filter(r=>r===rank||rankOK(c,D,d,r)).map(r=>[r,`${['','I','II','III','IV','V'][r]} · ${URANK[r]} (level ${ULVL[r]}+)`]),{num:1}))}
  ${LK(c)?'':`<button class="x wide" data-deldisc="${di}">Remove discipline</button>`}</div>${gateWarn}
  ${[1,2,3,4,5].map(r=>{const ts=D.techniques.filter(t=>t.rank===r);const locked=r>rank;
   return `<div class="rank ${locked?'locked':''}"><h3>${['','I','II','III','IV','V'][r]} · ${URANK[r]} <small>level ${ULVL[r]}+${locked?' · not yet attained':''}</small></h3>
   <div class="techs">${ts.map(t=>techCard(c,t,rank,dab,d.known.includes(t.name),di)).join('')}</div></div>`}).join('')}
  </section>`}).join('')}${brewCard('Techniques from your GM',brews(c,'unbound').map(b=>brewAb(c,b)))}`;}

function tabGod(c){const g=c.godshard;const pb=PB(c.level);const da=M(c,g.ability);
 return `<section class="card intro"><h2>Godshard</h2><p>Godshards are rare, optional discoveries. Binding takes one uninterrupted hour of quiet contact and your consent, and spends a session learning choice. Your GM gives you the techniques you earn: record them here exactly as written on your handout.</p>
 <label class="chk"><input type="checkbox" data-k="godshard.bound" data-r ${g.bound?'checked':''} ${c.level<3||(LK(c)&&g.bound)?'disabled':''}> I am bonded to a Godshard</label>${c.level<3?'<p class="note">Binding needs level 3 (Awakening).</p>':''}</section>
 ${g.bound?`<section class="card"><div class="fields">
  ${fld('Relic',inp('godshard.relic',g.relic,{ph:'Name of the relic'}))}${fld('Domain',inp('godshard.domain',g.domain,{ph:'What it governs'}))}
  ${fld('Divine ability (DA)',sel('godshard.ability',g.ability,ABIL))}
  ${fld('Godshard rank',sel('godshard.rank',g.rank||1,[1,2,3,4,5].filter(r=>GLVL[r]<=c.level||r===(+g.rank||1)).map(r=>[r,`${['','I','II','III','IV','V'][r]} · ${GRANK[r]} (level ${GLVL[r]}+)`]),{num:1}))}
  ${fld('Active form',inp('godshard.form',g.form,{ph:'Adaptive form, if any'}))}</div>
  ${GLVL[g.rank||1]>c.level?`<p class="warn">${GRANK[g.rank||1]} needs level ${GLVL[g.rank||1]}.</p>`:''}
  <div class="dstats row"><div><span class="lbl">Divine attack</span>${rb('Divine attack',pb+da)}</div><div><span class="lbl">Divine save DC</span><b>${8+pb+da}</b></div><div><span class="lbl">Reserve cap</span><b>${dCap(c)}</b></div><div><span class="lbl">Strain ${qh('STRAIN')}</span><b>${c.strain}</b>/3</div>${c.burnout?'<div class="warn">Burnout: no divine use until long rest</div>':''}${c.conditions.includes('Silenced')?'<div class="warn">Silenced: divine abilities suppressed</div>':''}</div>
 </section>
 <section class="card"><h2>Godshard techniques</h2>
 <div class="techs">${g.techs.map((t,i)=>{const cost=t.kind==='Ultimate'?'1/LR':effCost(t.cost,+t.rank,+g.rank||1,c.level,t.kind==='Major');return `<details class="tech known" ${t._open?'open':''}><summary><span class="tn">${esc(t.name||'Unnamed technique')}</span><span class="tt">${esc(t.kind)} · rank ${esc(t.rank)}</span><span class="tc">${t.kind==='Ultimate'?'Ultimate':cost+' DR'}</span><button class="use" data-gu="${i}" data-cost="${t.kind==='Ultimate'?'U':cost}">Use</button></summary>
 <div class="fields">${fld('Name',inp(`godshard.techs.${i}.name`,t.name))}${fld('Rank',sel(`godshard.techs.${i}.rank`,t.rank,[1,2,3,4,5]))}${fld('Printed DR cost',inp(`godshard.techs.${i}.cost`,t.cost,{type:'number',min:0,r:1}))}${fld('Kind',sel(`godshard.techs.${i}.kind`,t.kind,['Ordinary','Major','Ultimate']))}${fld('Action / range',inp(`godshard.techs.${i}.action`,t.action))}</div>
 ${area(`godshard.techs.${i}.text`,t.text,'Effect, exactly as on your handout',3)}<button class="x wide" data-del="godshard.techs" data-i="${i}">Remove</button></details>`}).join('')||'<p class="note">No techniques recorded yet. Binding grants all Awakening techniques.</p>'}</div>
 <button class="add" data-act="addg">Add a technique</button>
 <p class="note">Short of Reserve, an ordinary learned paid technique can Overchannel: spend what you have, gain 1 Strain. Strain 2 and 3 each add one Exhaustion; Strain 3 is Burnout until a long rest. Major and Ultimate techniques never Overchannel. Breath of Silence suppresses divine effects but never Unbound techniques.</p></section>
 <section class="card"><h2>Signature and Special Attacks <small>page 86</small></h2>
 <p>Natural signature: ${rb('Signature strike',pb+da)} to hit, <button class="rb" data-dmg="1d8" data-b="${da}" data-roll="Signature strike damage">1d8${sg(da)}</button> damage, in normal attack slots. Once on your turn while a learned form is active, add the signature bonus for your mastery.</p>
 <table class="stack"><thead><tr><th>Tier</th><th>Signature bonus</th><th>Focused</th><th>Sweep</th><th>Cone / cap</th><th>Base DR</th></tr></thead><tbody>
 ${TIERS.map((t,i)=>`<tr class="${i+1>(g.rank||1)?'dim':''}"><td>${t[0]}</td><td>${t[1]==='—'?'—':`<button class="rb" data-dmg="${t[1]}" data-b="0" data-roll="Signature bonus ${t[0]}">${t[1]}</button>`}</td><td><button class="rb" data-dmg="${t[2]}" data-b="${da}" data-roll="Focused ${t[0]}">${t[2]}${sg(da)}</button></td><td><button class="rb" data-dmg="${t[3]}" data-b="${da}" data-roll="Sweep ${t[0]}">${t[3]}${sg(da)}</button></td><td>${t[4]}</td><td>${effCost(t[5],i+1,+g.rank||1,c.level,false)}</td></tr>`).join('')}</tbody></table>
 <p class="note">Special Attack is a full action with any learned form, at a tier no higher than the active form's rank or your mastery. Sweep: failed save takes listed damage, success half.</p></section>`:''}${brewCard('Divine techniques from your GM',brews(c,'godshard').map(b=>brewAb(c,b)))}`;}

function tabGear(c){const co=c.coins;const total=(+co.star||0)*1000+(+co.crown||0)*100+(+co.sail||0)*10+(+co.shell||0);
 const cap=15*c.abilities.STR*((people(c).carry||(c.giftChoice==='Powerful Build'?2:1)));
 return `<section class="card"><h2>Purse</h2><div class="coins">
 ${[['star','Stars','1,000 Shells'],['crown','Crowns','100 Shells'],['sail','Sails','10 Shells'],['shell','Shells','base coin']].map(([k,n,v])=>`<label class="coin"><span>${n}</span><input type="number" min="0" inputmode="numeric" data-k="coins.${k}" id="f-coin-${k}" value="${esc(co[k])}"><small>${v}</small></label>`).join('')}</div>
 <p class="note">Total wealth <b data-c="wealth">${(total/100).toLocaleString(undefined,{maximumFractionDigits:2})}</b> Crowns. 10 Shells = 1 Sail, 10 Sails = 1 Crown, 10 Crowns = 1 Star.</p>
 <p class="note">Carrying capacity ${cap} lb; lift or drag ${cap*2} lb. Listed gear weighs about <b>${gearWeight(c)}</b> lb (items named as in the catalog, plus weapons and armor).</p></section>
 <section class="card"><h2>Gear and supplies</h2>
 <table class="gear stack"><thead><tr><th>Item</th><th>Qty</th><th>Uses left</th><th>Where</th><th></th></tr></thead><tbody>
 ${c.gear.map((g,i)=>`<tr><td><input data-k="gear.${i}.item" id="f-g${i}i" value="${esc(g.item)}" aria-label="Item">${g.note?`<div class="note">${esc(g.note)}</div>`:''}</td><td><div class="stepper"><button data-step="gear.${i}.qty" data-d="-1" aria-label="Less">−</button><input type="number" data-k="gear.${i}.qty" id="f-g${i}q" value="${esc(g.qty)}" aria-label="Quantity"><button data-step="gear.${i}.qty" data-d="1" aria-label="More">+</button></div></td><td><input data-k="gear.${i}.uses" id="f-g${i}u" value="${esc(g.uses)}" aria-label="Uses"></td><td><input data-k="gear.${i}.loc" id="f-g${i}l" value="${esc(g.loc)}" aria-label="Location"></td><td><button class="x" data-del="gear" data-i="${i}" aria-label="Remove">×</button></td></tr>`).join('')}</tbody></table>
 <button class="add" data-act="addgear">Add an item</button>
 <p class="note">A healer kit holds ten uses. Count ammunition per shot. At most one special combat equipment property per turn.</p></section>
 ${brewCard('Items from your GM',brews(c,'item').map(b=>brewItem(c,b)))}
 ${catalogCard()}`;}
function gearWeight(c){let w=0;const f=n=>CATALOG.find(x=>x[1]===n);c.gear.forEach(g=>{const x=f(g.item);if(x)w+=(+x[3]||0)*(+g.qty||0);});c.weapons.forEach(x=>{const W=WEAPONS.find(w=>w[0]===x.name);if(W)w+=+W[6]||0;});const A=ARMOR[c.armor];if(A)w+=+A[5]||0;if(c.shield)w+=6;brews(c,'item').forEach(b=>w+=+b.weight||0);return Math.round(w*10)/10;}
const CATS=()=>['Weapons','Armor and shields',...new Set(CATALOG.map(x=>x[0]))];
function catalogRows(){const r=[];
 WEAPONS.filter(w=>w[0]!=='Unarmed').forEach(w=>r.push({cat:'Weapons',n:w[0],cost:w[5],wt:w[6],note:`${w[1]==='1d1'?'1':w[1]} ${w[2]} · ${w[4]} · ${w[7]}`,kind:'w'}));
 Object.entries(ARMOR).filter(([k])=>k!=='none').forEach(([k,v])=>r.push({cat:'Armor and shields',n:v[0],cost:v[4],wt:v[5],note:`AC ${v[1]}${v[2]===99?' + DEX':v[2]?' + DEX (max 2)':''} · ${v[6]}${v[3]?' · Stealth disadvantage':''}`,kind:'a',k}));
 r.push({cat:'Armor and shields',n:'Shield',cost:1000,wt:6,note:'+2 AC while held; takes a hand',kind:'s'});
 CATALOG.forEach(x=>r.push({cat:x[0],n:x[1],cost:x[2],wt:x[3],note:x[4],kind:'g'}));return r;}
function catalogCard(){const rows=catalogRows();window._cat=rows;
 return `<section class="card catalog"><h2>Equipment catalog</h2><p class="note">Everything in the Player Handbook plus the full SRD 5.1 equipment lists. Prices are in the book’s coins: 1 Crown (C) = 1 gp, 1 Sail = 1 sp, 1 Shell = 1 cp. Adding an item doesn’t take money from your purse; ask your GM what’s for sale where you are. The handbook’s rules win where the two differ.</p>
 <div class="catbar"><input type="search" id="f-catq" data-catq placeholder="Search: rope, crossbow, lantern…" aria-label="Search equipment"><select id="f-catc" data-catc aria-label="Category"><option value="">All categories</option>${CATS().map(c=>`<option>${esc(c)}</option>`).join('')}</select></div>
 <div class="catwrap"><table class="stack cat"><thead><tr><th>Item</th><th>Cost</th><th>Weight</th><th>Notes</th><th></th></tr></thead><tbody>
 ${rows.map((r,i)=>`<tr data-cr="${esc((r.n+' '+r.note+' '+r.cat).toLowerCase())}" data-cc="${esc(r.cat)}"><td><b>${esc(r.n)}</b><small>${esc(r.cat)}</small></td><td>${money(r.cost)}</td><td>${r.wt?r.wt+' lb':'—'}</td><td>${esc(r.note||'')}</td><td><button class="add sm" data-catadd="${i}">${r.kind==='a'?'Wear':r.kind==='s'?'Hold':'Add'}</button></td></tr>`).join('')}</tbody></table></div>
 <p class="note credit">${esc(SRD_CREDIT)}</p></section>`;}

function tabPlay(c){const pb=PB(c.level);
 const welcome=c._fresh?`<section class="card fresh"><button class="x" data-unfresh aria-label="Dismiss">×</button><h2>${esc(c.name)} is ready to sail</h2><p>This is your character from now on. Keep this page open at the table instead of a paper sheet:</p>
  <ul class="plain"><li><b>Play</b> (this tab) has everything you reach for in a fight: attacks, techniques, saves, skills and conditions. Tap any boxed number to roll it.</li><li><b>Hit points and Resolve</b> sit at the top of every tab. Type an amount and tap Damage or Heal; tap Use on a technique to spend its Resolve.</li><li><b>After each session</b>, tap “What did I learn?” below. When the GM announces a level, tap “Level up”.</li><li>Everything saves automatically on this device. Use <b>Back up / share</b> now and then to keep a copy or move to another device.</li></ul></section>`:'';
 const att=[...c.weapons,...brewWeapons(c)].map(w=>{const ab=w.ability==='DEX'?'DEX':w.ability==='STR'?'STR':(M(c,'DEX')>M(c,'STR')?'DEX':'STR');const hit=pb+M(c,ab)+(+w.bonus||0);const dm=Math.max(0,M(c,ab))+(+w.bonus||0);const un=w.die==='0'||!/d/.test(w.die);
  return `<div class="pa"><b>${esc(w.name)}</b><span>${rb(w.name+' attack',hit)}</span><span>${un?`<button class="rb" data-roll="${esc(w.name)} damage" data-b="0" data-flat="${1+M(c,'STR')}">${1+M(c,'STR')}</button>`:`<button class="rb" data-dmg="${esc(w.die)}" data-b="${dm}" data-roll="${esc(w.name)} damage">${esc(w.die)}${dm?sg(dm):''}</button>${vers(c,w,dm)}`}</span><small>${esc(w.type)}${w.props?' · '+esc(w.props):''}</small></div>`}).join('')||'<p class="note">No weapons yet. Add them on the Sheet tab or from the Gear catalog.</p>';
 const techs=c.disciplines.map((d,di)=>{const D=discOf(d.name);if(!D)return'';const rank=+d.rank||1;const dab=d.ability||D.abilityOptions[0];const kn=D.techniques.filter(t=>d.known.includes(t.name));
  return `<div class="pdisc"><h3>${emblem(D.name,'emb sm')} ${esc(D.name)} <small>save DC ${8+pb+M(c,dab)} · check ${sg(pb+M(c,dab))}</small></h3><div class="techs">${kn.map(t=>techCard(c,t,rank,dab,true,di)).join('')||'<p class="note">No techniques marked learned yet.</p>'}</div></div>`}).join('')||'<p class="note">No discipline yet.</p><button class="primary" data-editchar="3">Choose my disciplines</button>';
 const g=c.godshard;const gt=g.bound&&g.techs.length?`<div class="pdisc"><h3>Godshard${g.relic?': '+esc(g.relic):''} <small>DR ${c.reserve}/${dCap(c)}</small></h3><div class="gchips">${g.techs.map((t,i)=>{const cost=t.kind==='Ultimate'?'U':effCost(t.cost,+t.rank,+g.rank||1,c.level,t.kind==='Major');return `<button class="use gu" data-gu="${i}" data-cost="${cost}">${esc(t.name||'Technique')} <small>${cost==='U'?'Ultimate':cost+' DR'}</small></button>`}).join('')}</div></div>`:'';
 return `${welcome}<div class="playgrid">
 <section class="card"><h2>Attacks <small>${SLOTS(c.level)} per Attack action ${qh('SLOTS')}</small></h2><div class="patt">${att}</div></section>
 <section class="card"><h2>Saves ${qh('SAVE')}</h2><div class="psaves">${ABIL.map(a=>`<div><span class="lbl">${a}${c.saves.includes(a)?' ●':''}</span>${rb(ABNAME[a]+' save',saveBonus(c,a))}</div>`).join('')}</div>
  <h2 class="mt">Conditions</h2><div class="conds">${CONDITIONS.map(([n,t])=>`<button class="cond ${c.conditions.includes(n)?'on':''}" data-cond="${n}" title="${esc(t)}">${n}</button>`).join('')}</div>
  ${c.conditions.length?`<ul class="condlist">${c.conditions.map(n=>`<li><b>${n}</b> ${esc((CONDITIONS.find(x=>x[0]===n)||[])[1])}</li>`).join('')}</ul>`:''}</section></div>
 <section class="card"><h2>Techniques <small>Resolve ${c.resolve}/${rCap(c)} ${qh('R')}</small></h2>${techs}${gt}${brews(c,'unbound').length+brews(c,'godshard').length?`<div class="pdisc"><h3>From your GM</h3><div class="techs">${[...brews(c,'unbound'),...brews(c,'godshard')].map(b=>brewAb(c,b)).join('')}</div></div>`:''}</section>
 ${brewCard('Special items',brews(c,'item').map(b=>brewItem(c,b)))}${brewCard('Companions and allies',brews(c,'companion').map(b=>brewPal(c,b)))}
 <section class="card"><h2>Skills <small>passive Perception ${10+skillBonus(c,SKILLS.find(s=>s[0]==='Perception'))}</small></h2><div class="pskills">${SKILLS.map(sk=>`<div class="${c.skills[sk[0]]?'tr':''}"><span>${esc(sk[0])}<small>${sk[1]}</small></span>${rb(sk[0],skillBonus(c,sk))}</div>`).join('')}</div></section>
 <section class="card"><h2>Session</h2><div class="row2"><button class="primary" data-learnwiz>What did I learn this session?</button>${c.level<20?`<button data-levelup>Level up to ${c.level+1}</button>`:''}</div>
 ${fld('Session notes',area('notes',c.notes,'Names, clues, debts, what happened tonight',4))}${NOTES_SEEN}</section>`;}

function roster(){return `<section class="welcome roster" style="background-image:linear-gradient(90deg,rgb(var(--veil)/.961) 35%,rgb(var(--veil)/.400)),url(${ART.harbor})"><h1>My sailors</h1><p>Pick a character to play, or make a new one. Everything is saved on this device.</p><div id="inst"></div></section>
 <div class="rgrid">${db.chars.map(x=>{norm(x);const mx=hpMax(x);const hp=x.hp??mx;return `<div class="rbox"><button class="rcard" data-open="${x.id}"><img src="${/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x.portrait||'')?x.portrait:ART[x.people]}" alt=""><span><b>${esc(x.name)}</b><small>${esc(x.people)} · Level ${x.level} · ${esc(x.disciplines.map(d=>d.name).join(', ')||'no discipline')}</small><small>HP ${hp}/${mx} · Resolve ${x.resolve}/${rCap(x)}</small></span></button><button class="rdel" data-delchar="${x.id}" title="Delete" aria-label="Delete ${esc(x.name)}">🗑</button></div>`}).join('')}
 <button class="rcard new" data-act="new"><span><b>+ New sailor</b><small>Guided builder, about ten minutes</small></span></button></div>${CLOUDFIG()&&cloud.user?'<p class="note">Deleted one by mistake? <a href="../characters/">Bring it back on the Characters page</a>.</p>':''}`;}
function stepInstall(){window.claude?.use?.('desktop')?.then?.(async dk=>{try{const st=await dk?.install?.state?.();const box=$('#inst');if(!box)return;if(st==='available'){box.innerHTML='<button class="primary" id="binst">Install as an app</button>';$('#binst').onclick=()=>dk.install.request();}else if(st==='installed'&&dk.install.open){box.innerHTML='<button id="binst">Open the app</button>';$('#binst').onclick=()=>dk.install.open();}}catch(e){}}).catch(()=>{});}

// The handbook's two story worksheets, in its own order and words. The builder and the Story tab both draw from these lists.
const DREAMS=[['dream1','First Dream','Something you can act on soon'],['dream2','Greater Ambition','A goal for the voyage'],['dream3','Legendary Dream','Something that feels far out of reach'],['matters','A person or place that matters to me','Who or where would bring you home?'],['changed','What changed during this voyage?','Leave this until you have sailed a while']];
const HORIZON=[['leaving','Why am I leaving?',''],['behind','Who or what am I leaving behind?',''],['cooperate','Why will I cooperate with this crew?',''],['promise','A promise, keepsake or unfinished obligation',''],['custom','A custom from home that matters to me','']];
const PEOPLEQ={Human:'Who taught you a skill that changed your life?',Elf:'What change in the world has someone in your family witnessed?',Dwarf:'Which place or person taught you to endure hardship?',Orc:'What promise would you refuse to abandon?',Goblin:'What space did you make your own?',Halfling:'What tradition makes somewhere feel like home?',Giantkin:'What ordinary object had to be made differently for you?',Beastkin:'What is one surprising thing about your lineage that people misunderstand?',Tidekin:'What do you notice about a harbor that surface dwellers usually miss?',Drakekin:'Which family story do you believe, and why?',Hornborn:'What rumor about your ancestry do you wish people would stop repeating?',Skykin:'What view of the world would you most like to share?'};
const storyQs=(c,list)=>list.map(([k,l,ph])=>fld(l,area('story.'+k,c.story[k],ph))).join('');
const horizonQs=c=>storyQs(c,PEOPLEQ[c.people]?[...HORIZON,['peopleQ',PEOPLEQ[c.people],'']]:HORIZON);
// The first four boxes of Before the Horizon are already answered elsewhere on the sheet, so they are shown filled in.
const horizonWho=c=>`<dl class="who">${[['Character name / player',[c.name,c.player]],['People and natural gift / origin',[c.people,c.people&&people(c).gift+(c.giftChoice?` (${c.giftChoice})`:''),c.origin]],['Home island / occupation',[c.home,c.occupation]],['Three Unbound disciplines and their abilities',[c.disciplines.map(d=>`${d.name} (${d.ability})`).join(', ')]]].map(([l,v])=>`<div><dt>${l}</dt><dd>${esc(v.filter(Boolean).join(' / ')||'—')}</dd></div>`).join('')}</dl>`;
function tabStory(c){const a=c.ambition;
 return `<div class="grid2"><section class="card"><h2>Dreams worth chasing</h2>
 ${storyQs(c,DREAMS)}</section>
 <section class="card"><h2>Before the horizon</h2>
 ${horizonWho(c)}${horizonQs(c)}</section></div>
 <section class="card"><h2>Personal ambition project <small>pages 78–79</small></h2>
 <div class="fields">${fld('Current goal',inp('ambition.goal',a.goal))}${fld('Mentor',inp('ambition.mentor',a.mentor))}${fld('Materials',inp('ambition.materials',a.materials))}${fld('Target progress',sel('ambition.target',a.target,[2,4,6,8],{num:1}))}</div>
 <div class="prog"><span class="lbl">Progress</span>${pips(+a.progress||0,+a.target||4,'prog')}</div>
 <div class="fields">${fld('Agreed reward',inp('ambition.reward',a.reward))}${fld('Limits',inp('ambition.limits',a.limits))}${fld('Who benefits',inp('ambition.who',a.who))}</div>
 <p class="note">Progress per check: miss by 5+ = 0, miss by 1–4 = 1, meet to +4 = 2, beat by 5+ = 3. Project progress is not spendable XP. One ambition preparation benefit per character per long-rest cycle.</p></section>
 <section class="card"><h2>Notes</h2>${area('notes',c.notes,'Allies, rumors, debts, anything else',5)}${NOTES_SEEN}</section>`;}

function tabLearn(c){return `<section class="card intro"><h2>Learning record</h2><p>Everyone gets one learning choice after each session, even after a quiet evening or a failed attempt. Use a new rank or technique after your next long rest. If practice has to wait, write down one pending lesson; you can’t bank several. Downtime can fulfill the same choice.</p>
 ${fld('Pending lesson (maximum one)',inp('pending',c.pending,{ph:'Lesson waiting to be completed when plausible'}))}</section>
 <section class="card"><table class="learn stack"><thead><tr><th>Session</th><th>Level</th><th>Practice or breakthrough</th><th>Choice</th><th>Gained</th><th>After rest</th><th></th></tr></thead><tbody>
 ${c.learning.map((l,i)=>`<tr><td><input data-k="learning.${i}.session" id="f-l${i}s" value="${esc(l.session)}" aria-label="Session" class="n"></td><td><input data-k="learning.${i}.level" id="f-l${i}v" value="${esc(l.level)}" aria-label="Level" class="n"></td><td><input data-k="learning.${i}.practice" id="f-l${i}p" value="${esc(l.practice)}" aria-label="Practice"></td><td>${sel(`learning.${i}.choice`,l.choice,CHOICES)}</td><td><input data-k="learning.${i}.gained" id="f-l${i}g" value="${esc(l.gained)}" aria-label="Gained"></td><td><input type="checkbox" data-k="learning.${i}.done" ${l.done?'checked':''} aria-label="Usable after rest"></td><td><button class="x" data-del="learning" data-i="${i}" aria-label="Remove">×</button></td></tr>`).join('')||'<tr><td colspan="7" class="note">No sessions recorded yet.</td></tr>'}</tbody></table>
 <div class="row2"><button class="primary" data-learnwiz>What did I learn this session?</button><button class="add" data-act="addlearn">Add a blank row</button></div></section>
 <section class="card"><h2>One choice after each session <small>page 74</small></h2><p>Tell the GM what you practiced, noticed or tried. A mentor can help, but you can learn on your own. Choose one option that fits what happened.</p><dl class="choices">
 <dt>Learn a technique</dt><dd>Pick one you don’t know at a rank you’ve earned in a discipline or a bonded Godshard.</dd>
 <dt>Advance a rank</dt><dd>Know every earlier technique, reach the minimum level (page 27) and show a meaningful breakthrough. Take the next rank and its first ordinary technique. Learn the others one at a time, and the Ultimate last.</dd>
 <dt>Try another discipline</dt><dd>Choose one of its two Initiate fundamentals. You now have that discipline at Initiate. Learn its other three techniques one at a time.</dd>
 <dt>Practice a skill</dt><dd>Gain proficiency with one skill, tool, language or heavy armor. Once per four character levels you can instead take expertise in a trained skill (double PB, at most two skills).</dd>
 <dt>Refine a technique</dt><dd>Name a variation, practice a crew procedure or find a noncombat use. Keep the same damage, range, timing and bonuses.</dd></dl></section>`;}

function tabShip(c){const s=c.ship;const f=(k,l,t)=>fld(l,inp('ship.'+k,s[k],{type:t}));
 return `<section class="card intro"><h2>Ship and crew</h2><p>Your GM supplies the vessel profile. Ownership never gives one player authority over others; choose a captain, council or rotating leadership.</p>
 <div class="fields">${f('name','Vessel name')}${f('ac','AC','number')}${f('hull','Current Hull','number')}${f('hullMax','Max Hull','number')}${f('threshold','Damage threshold','number')}${f('speed','Speed')}${f('handling','Handling')}${f('crewMin','Minimum crew')}${f('cargo','Cargo slots')}${f('provisions','Provision units')}${f('treasury','Ship treasury (Crowns)')}
 ${fld('Crew morale (0–5)',sel('ship.morale',s.morale,[0,1,2,3,4,5],{num:1}))}</div></section>
 <section class="card"><h2>Upgrades</h2><ul class="upg">${UPGRADES.map(u=>`<li><label class="chk"><input type="checkbox" data-upg="${u[0]}" ${s.upgrades.includes(u[0])?'checked':''}> <b>${u[0]}</b> <small>${u[1]} C</small> ${u[2]}</label></li>`).join('')}</ul>
 <p class="note">Each once per vessel, two yard days, max three on a sloop.</p></section>
 <section class="card"><h2>Under fair skies <small>page 109</small></h2><p>Days from Bellhaven on a favorable passage. Ask the GM about your route and the weather.</p><table class="stack"><thead><tr><th>Destination</th><th>Days</th></tr></thead><tbody>${ISLANDS.filter(i=>i.days).map(i=>[i.n,i.days]).map(r=>`<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</tbody></table><p class="note">Use the route through Bellhaven unless you discover a direct passage. Check the latest sighting of Turtleback before setting out. The island moves.</p></section>
 <section class="card"><h2>Naval turn</h2><table class="stack"><thead><tr><th>Task</th><th>Resolution</th></tr></thead><tbody>
 <tr><td>Maneuver</td><td>Action: ability + water vehicles PB + handling vs DC 13. Success: +20 ft next vessel turn, advantage on next mounted shot, or close/escape grapple.</td></tr>
 <tr><td>Fire</td><td>Action: DEX + PB if trained in siege weapons. One mount fires once per round.</td></tr>
 <tr><td>Brace</td><td>Action: reduce next qualifying hull damage by 10 after threshold.</td></tr>
 <tr><td>Emergency repair</td><td>Action, one bundle, DC 13: restore 10 Hull (5 on failure), once per ship per encounter.</td></tr>
 <tr><td>Board</td><td>Gap of 15 ft or less with a secure line or plank.</td></tr></tbody></table>
 <p class="note">Provisions: people × days ÷ 10 units, 5 Crowns each. Port repairs 1 Crown per Hull.</p>
 ${fld('Ship notes',area('ship.notes',s.notes,'Flag, code, tradition, crew spaces',3))}${NOTES_SEEN}</section>`;}

const FINDRULE=[["Ability scores", "Modifiers and point buy", 11], ["Actions", "Attack, Dash, Disengage, Dodge, Help and Hide", 53], ["Advancement", "Levels, Hit Dice and proficiency", 75], ["Ambitions", "Personal goals and rewards", 79], ["Armor and equipment", "Shields, hands, carrying and ammunition", 94], ["Attacks", "Cover, critical hits, grapples and timing", 91], ["Bonding", "Godshards, consent and learning cost", 80], ["Character creation", "The six steps and a worked example", 10], ["Companions", "Care, commands and statistics", 50], ["Conditions", "Effects, duration and Focus", 93], ["Death saves", "How to help at zero HP", 56], ["Disciplines", "Choosing your first training", 13], ["Exhaustion", "Effects of each level", 97], ["Gifts", "Peoples, ancestry and adaptations", 20], ["Learning", "One choice after a session", 74], ["Movement", "Climbing, swimming and falling", 90], ["Overchannel", "Strain, Burnout and Silence", 81], ["Recovery", "Healing and rests", 57], ["Resolve", "Rank limits and reduced costs", 27], ["Ships", "Crew, provisions and upgrades", 64], ["Signatures", "Natural attacks and Special tiers", 86], ["Skills", "Checks, tools and languages", 89], ["Teamwork", "Combining abilities", 59], ["Weapons", "Damage, range and properties", 55]];
const CHAPTERS=[['01','How to play',6],['02','Create a sailor',10],['03','Peoples',18],['04','Unbound training',26],['05','Action on deck',52],['06','Life at sea',60],['07','Growing together',72],['08','Godshards',80],['09','Rules reference',88],['10','Charts and records',100],['','Glossary',110],['','Index',111]];
function tabRules(){return `<div class="grid2"><section class="card"><h2>Find a rule <small>Player Handbook page 111</small></h2><input type="search" id="f-findrule" placeholder="Search: grapple, rest, Strain…" aria-label="Search the index" data-findrule><table class="stack findrule"><thead><tr><th>Topic</th><th>Covers</th><th>Page</th></tr></thead><tbody>${FINDRULE.map(r=>`<tr data-fr="${esc((r[0]+' '+r[1]).toLowerCase())}"><td><b>${r[0]}</b></td><td>${r[1]}</td><td data-pg>${r[2]}</td></tr>`).join('')}</tbody></table></section>
 <section class="card"><h2>Chapters</h2><ul class="chap">${CHAPTERS.map(c=>`<li><span>${c[0]}</span><b>${c[1]}</b><i data-pg>${c[2]}</i></li>`).join('')}</ul><h3>Languages</h3><p class="note">Everyone speaks Common.</p><table class="stack"><thead><tr><th>Language</th><th>Regions and communities</th></tr></thead><tbody>${LANGLIST.map(l=>`<tr><td><b>${esc(l)}</b></td><td>${esc(LANGINFO[l])}</td></tr>`).join('')}</tbody></table><h3>Terms at a glance</h3><p class="note">Tap a term for a plain explanation.</p><div class="chips">${Object.keys(GLOSS).map(k=>`<button class="chip" data-help="${k}">${GLOSS[k][0]}</button>`).join('')}</div></section></div>
 <div class="grid2"><section class="card"><h2>Your turn</h2><p>Move up to your speed, take one action, a bonus action only if a rule gives one, and one object interaction. One reaction, regained at the start of your turn. Attack action uses your attack slots (1 at levels 1–4, 2 at 5–10, 3 at 11+).</p>
 <table class="stack"><thead><tr><th>Action</th><th>Rule</th></tr></thead><tbody>
 ${[['Attack','Use your attack slots: weapon, unarmed, grapple, shove or Signature.'],['Dash','Extra movement equal to your speed.'],['Disengage','Your movement does not provoke opportunity attacks.'],['Dodge','Attacks against you have disadvantage; advantage on DEX saves.'],['Help','Advantage on an ally’s next check or attack against a foe within 5 ft of you.'],['Hide','Stealth from concealment against passive Perception.'],['Search / Study','Perception, Investigation or another check.'],['Use / Ready','Use equipment, or ready one action for a trigger.'],['Technique','Follow its printed action, range, cost and limits.']].map(r=>`<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</tbody></table></section>
 <section class="card"><h2>Rolls</h2><ul class="plain"><li>Check: d20 + ability + PB if trained, meet or beat the DC.</li><li>DCs: 5 very easy, 10 easy, 15 medium, 20 hard, 25 very hard, 30 nearly impossible.</li><li>Technique save DC = 8 + PB + discipline ability.</li><li>Attack: natural 1 misses, natural 20 hits and doubles damage dice.</li><li>Cover: half +2, three-quarters +5 to AC and DEX saves.</li><li>Advantage and disadvantage cancel, no stacking.</li><li>One supplemental maneuver per hit; one bonus-damage instance per creature per turn.</li></ul></section>
 <section class="card"><h2>Resting</h2><ul class="plain"><li><b>Short rest</b> (1 hour): spend d10 Hit Dice, add CON each. Once per long rest also restore 2 Resolve and 2 Reserve, up to cap.</li><li><b>Long rest</b> (8 hours): all HP, regain Hit Dice up to half your level (min 1), refill pools, reset Strain and Burnout, remove one Exhaustion if fed and watered. Once per 24 hours.</li><li><b>At 0 HP</b>: death save each turn, 10+ succeeds. Three successes stable, three failures dead. Natural 1 counts twice, 20 restores 1 HP.</li><li>Anyone can stabilize with a healer kit use or DC 10 Medicine.</li></ul></section>
 <section class="card"><h2>Movement and survival</h2><ul class="plain"><li>Difficult terrain costs double. Climbing or swimming without a speed costs double.</li><li>Long jump: STR score in feet after 10 ft run. High jump: 3 + STR mod.</li><li>Falling: 1d6 per 10 ft, max 20d6, prone if damaged.</li><li>Hold breath 1 + CON minutes (min 30 seconds).</li><li>Carry 15 × STR lb.</li></ul></section></div>`;}

const TABART={play:'harbor',sheet:'hero',tech:'storm',god:'pilgrim',gear:'relics',story:'sailor',learn:'veteran',ship:'dusk',rules:'lighthouse'};
const TABS=[['play','Play'],['sheet','Sheet'],['tech','Techniques'],['god','Godshard'],['gear','Gear'],['story','Story'],['learn','Learning'],['ship','Ship'],['rules','Rules']];
function render(to){const app=to||$('#app');
 $('#picker').innerHTML=db.chars.length?db.chars.map(x=>`<option value="${x.id}" ${x.id===db.cur&&db.view!=='build'?'selected':''}>${esc(x.name)} · ${esc(x.people)} ${x.level}</option>`).join('')+(db.view==='build'?'<option selected>Building a character…</option>':''):'<option>No characters yet</option>';
 if(db.view==='build'&&db.draft){renderBuilder(app);return;}
 if(db.view==='home'&&db.chars.length){app.innerHTML=roster();drawLog();stepInstall();return;}
 const c=C();
 $('#picker').innerHTML=db.chars.length?db.chars.map(x=>`<option value="${x.id}" ${x.id===db.cur?'selected':''}>${esc(x.name)} · ${esc(x.people)} ${x.level}</option>`).join(''):'<option>No characters yet</option>';
 if(!c){app.innerHTML=`<section class="welcome" style="background-image:linear-gradient(90deg,rgb(var(--veil)/.961) 35%,rgb(var(--veil)/.400)),url(${ART.hero})"><h1>Your character, at your fingertips</h1><p>Every rule from the 7 Deadly Seas Player Handbook that changes a character sheet is built in: peoples and natural gifts, the twelve Unbound disciplines with all 144 techniques, Resolve and Divine Reserve, earned efficiency, Strain and Burnout, learning sessions, dreams and your ship. Your characters save in this browser.</p>
 <div class="starts"><button class="primary" data-act="new"><b>Start the guided builder</b><small>Step by step, about ten minutes</small></button>${READY.map((r,i)=>`<button data-ready="${i}"><b>${esc(r.name)}</b><small>${esc(r.disciplines[0].name)} · ready to play</small></button>`).join('')}</div></section>`;drawLog();app.insertAdjacentHTML('beforeend',`<section class="lineup">${PEOPLES.map(p=>`<figure><img src="${ART[p.n]}" alt="${p.n}" loading="lazy"><figcaption>${p.n}</figcaption></figure>`).join('')}</section>`);return;}
 const p=people(c);const disc=c.disciplines.map(d=>d.name).join(', ')||'No discipline yet';
 app.innerHTML=`<section class="hero" style="background-image:linear-gradient(90deg,rgb(var(--veilh)/.961) 40%,rgb(var(--veilh)/.533)),url(${ART[TABART[db.tab]]||ART.hero})"><button class="portrait-btn" data-portrait title="Change portrait" aria-label="Change portrait"><img class="portrait" src="${/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(c.portrait||'')?c.portrait:ART[c.people]}" alt=""><span>Change</span></button><div class="hero-t"><h1>${esc(c.name)}</h1><p>${esc(c.people)} · ${esc(p.gift)} · Level ${c.level} · ${esc(c.home)}${c.crewRole?' · '+esc(c.crewRole):''}</p><p class="sub">${esc(disc)}${c.godshard.bound?` · Godshard: ${esc(c.godshard.relic||'bonded')}`:''}</p></div>
 <div class="hero-act">${c.level<20?`<button class="lvlbtn" data-levelup>Level up to ${c.level+1}</button>`:''}<button class="editbtn" data-editchar>Edit character</button>${CLOUDFIG()?'<button class="editbtn" data-figure title="Your character as a figure on the 3D table">🧍 My figure</button>':''}<div class="mode" role="group" aria-label="Roll mode">${[['n','Normal'],['a','Advantage'],['d','Disadvantage']].map(([k,l])=>`<button data-mode="${k}" class="${db.mode===k?'on':''}">${l}</button>`).join('')}</div></div></section>
 ${vitals(c)}
 <nav class="tabs scroll">${TABS.map(([k,l])=>`<a href="#${k}" class="${db.tab===k?'on':''}">${l}</a>`).join('')}</nav>
 ${lockbar(c)}<div class="tab">${({play:tabPlay,sheet:tabSheet,tech:tabTech,god:tabGod,gear:tabGear,story:tabStory,learn:tabLearn,ship:tabShip,rules:tabRules})[db.tab](c)}</div>`;
 drawLog();icFill(app);if(!to)setTimeout(()=>{if(C()===c)icNew(c);},400);}

// Draws the page again without disturbing the box someone is typing in: that box stays as it is, with its cursor, and
// everything around it is replaced. Use this, not render(), for any redraw the person did not ask for.
let pressed=false;addEventListener('pointerdown',()=>{pressed=true;},true);for(const e of['pointerup','pointercancel'])addEventListener(e,()=>{pressed=false;},true);
function redraw(){const app=$('#app'),act=document.activeElement;
 if(!act||!app.contains(act)||!act.matches('input,textarea'))return render();
 const next=document.createElement('div');render(next);
 const swap=(o,n)=>{if(o===act){if(o.type==='checkbox')o.checked=n.checked;else if(o.dataset.k&&o.value!==n.value){const at=[o.selectionStart,o.selectionEnd];o.value=n.value;try{o.setSelectionRange(...at);}catch(e){}}return true;}
  const a=[...o.children],b=[...n.children],i=a.findIndex(x=>x.contains(act)),j=i+b.length-a.length;
  // Rows may have come or gone on either side: find the same box by its id.
  const k=act.id?b.findIndex(x=>x.id===act.id||x.querySelector('#'+CSS.escape(act.id))):i;const m=k<0?j:k;
  if(!b[m]||b[m].tagName!==a[i].tagName||!swap(a[i],b[m]))return false;
  a.slice(0,i).forEach(x=>x.remove());a.slice(i+1).forEach(x=>x.remove());a[i].before(...b.slice(0,m));a[i].after(...b.slice(m+1));return true;};
 if(!swap(app,next))return render();
 drawLog();icFill(app);if(act.dataset.catq!=null||act.dataset.findrule!=null)act.dispatchEvent(new Event('input',{bubbles:true}));}

function refresh(){const c=C();if(!c)return;const set=(k,v)=>document.querySelectorAll(`[data-c="${k}"]`).forEach(e=>e.textContent=v);
 ABIL.forEach(a=>{set('m-'+a,sg(M(c,a)));set('s-'+a,sg(saveBonus(c,a)));});
 SKILLS.forEach(s=>set('k-'+s[0],sg(skillBonus(c,s))));set('pp',10+skillBonus(c,SKILLS[12]));set('ac',ac(c));set('spd',speed(c));set('hpmax',hpMax(c));
 const co=c.coins;set('wealth',(((+co.star||0)*1000+(+co.crown||0)*100+(+co.sail||0)*10+(+co.shell||0))/100).toLocaleString(undefined,{maximumFractionDigits:2}));
 document.querySelectorAll('[data-roll]').forEach(b=>{});}

function setPath(o,path,v){const ks=path.split('.');let x=o;for(let i=0;i<ks.length-1;i++)x=x[ks[i]];x[ks.at(-1)]=v;}
function getPath(o,path){return path.split('.').reduce((x,k)=>x?.[k],o);}

// ---------- events ----------
document.addEventListener('input',e=>{const t=e.target;if(t.dataset&&(t.dataset.catq!=null||t.dataset.catc!=null)){const q=($('#f-catq')?.value||'').trim().toLowerCase(),cc=$('#f-catc')?.value||'';document.querySelectorAll('[data-cr]').forEach(r=>r.hidden=(!!q&&!r.dataset.cr.includes(q))||(!!cc&&r.dataset.cc!==cc));return;}if(t.dataset&&t.dataset.findrule!=null){const q=t.value.trim().toLowerCase();document.querySelectorAll('[data-fr]').forEach(r=>r.hidden=!!q&&!r.dataset.fr.includes(q));return;}const c=T();if(!c)return;
 if(t.dataset.k&&!t.dataset.k.startsWith('_')){const om=hpMax(c);let v=t.type==='checkbox'?t.checked:t.value;if(t.type==='number'||t.dataset.num!=null)v=v===''?'':+v;
  if(db.view!=='build'&&LK(c)&&/^(level|people|abilities\.|disciplines\.\d+\.rank)$|^abilities\./.test(t.dataset.k)){render();return;}
  if(/^abilities\./.test(t.dataset.k)&&v!=='')v=Math.max(1,Math.min(20,Math.round(v)));
  if(/^coins\./.test(t.dataset.k)&&v!=='')v=Math.max(0,Math.floor(v));
  setPath(c,t.dataset.k,v);
  if(t.dataset.k==='level'){c.resolve=Math.min(c.resolve,rCap(c));c.hp=Math.min(c.hp,hpMax(c));}
  if(t.dataset.k==='people')c.giftChoice='';
  {const m=t.dataset.k.match(/^disciplines\.(\d+)\.rank$/);if(m){const d=c.disciplines[+m[1]],D=discOf(d.name);d.known=d.known.filter(n=>(D.techniques.find(x=>x.name===n)||{rank:9}).rank<=+d.rank);}}
  if(db.view!=='build'&&c.hp===om)c.hp=hpMax(c);
  if(t.dataset.k==='godshard.bound'&&t.checked&&!c.reserve)c.reserve=dCap(c);
  save();if(t.tagName==='SELECT'||t.type==='checkbox')render();else if(t.dataset.r!=null){refresh();t._dirty=1;}else{refresh();if(/^abilities|^weapons/.test(t.dataset.k))clearTimeout(window._rt),window._rt=setTimeout(redraw,900);}}
});
document.addEventListener('change',e=>{if(bchange(e))return;const t=e.target;const c=C();
 if(c&&t.dataset.pick){const k=t.dataset.pick;if(t.value==='__other'){const o=$('#pko-'+k);o.hidden=false;o.focus();return;}if(t.value){c[k]=[...split(c[k]),t.value].join('; ');save();render();}return;}
 if(t._dirty){t._dirty=0;if(pressed)addEventListener('pointerup',()=>setTimeout(redraw),{once:true});else setTimeout(redraw);return;} // once the cursor has reached the next box, or the button under the pointer has been clicked
 if(t.id==='picker'){if(!db.chars.some(x=>x.id===t.value))return;db.cur=t.value;db.view='sheet';save();render();return;}
 if(!c)return;
 if(t.dataset.hbon){brewSet(c,t.dataset.hbon,{off:!t.checked});save();render();return;}
 if(t.dataset.hbhp){const b=brews(c).find(x=>x.id===t.dataset.hbhp);if(b){brewSet(c,b.id,{hp:Math.max(0,Math.min(+b.hp||0,Math.floor(+t.value||0)))});save();render();}return;}
 if(t.dataset.k==='_addw'&&t.value){const w=WEAPONS.find(w=>w[0]===t.value);c.weapons.push({name:w[0],die:w[1],type:w[2],ability:w[3],props:w[4],bonus:0});save();render();}
 if(t.dataset.k==='_addd'&&t.value){const D=discOf(t.value);c.disciplines.push({name:D.name,ability:D.abilityOptions[0],rank:1,known:c.disciplines.length?[]:D.techniques.filter(t=>t.rank===1).map(t=>t.name)});if(!c.resolve&&rCap(c))c.resolve=rCap(c);save();render();}
 if(t.dataset.save){const a=t.dataset.save;c.saves=t.checked?[...new Set([...c.saves,a])]:c.saves.filter(x=>x!==a);save();render();}
 if(t.dataset.know!=null){const d=c.disciplines[+t.dataset.know];d.known=t.checked?[...new Set([...d.known,t.dataset.t])]:d.known.filter(x=>x!==t.dataset.t);save();render();}
 if(t.dataset.upg){const u=t.dataset.upg;c.ship.upgrades=t.checked?[...new Set([...c.ship.upgrades,u])]:c.ship.upgrades.filter(x=>x!==u);save();}
});
// Spend the pool for a technique. Each returns true when it was used and the sheet should be saved.
function useUnbound(c,nm,cost){if(cost==='U'){if(c.flags.ultU){push(nm,'—','Unbound Ultimate already used this long rest');return false;}c.flags.ultU=true;push(nm,'Ultimate','used; resets on a long rest');return true;}
 const k=+cost;if(c.resolve<k){push(nm,'—',`needs ${k} Resolve, you have ${c.resolve} (no overdraft)`);return false;}c.resolve-=k;c.rUndo=(c.rUndo||0)+k;push(nm,k?`−${k} R`:'free',`Resolve now ${c.resolve}`);return true;}
// `then` runs once it is certain, which with Overchannel is after the question.
function useDivine(c,nm,cost,kind,then=()=>{}){if(c.burnout){push('Divine technique','—','Burnout: no divine use until a long rest');return false;}if(c.conditions.includes('Silenced')){push('Divine technique','—','Silenced: divine abilities are suppressed');return false;}
 if(cost==='U'){if(c.flags.ultD){push(nm,'—','Divine Ultimate already used this long rest');return false;}c.flags.ultD=true;then();push(nm,'Ultimate','used; resets on a long rest');return true;}
 const k=+cost;if(c.reserve>=k){c.reserve-=k;c.dUndo=(c.dUndo||0)+k;then();push(nm,k?`−${k} DR`:'free',`Reserve now ${c.reserve}`);return true;}
 if(kind==='Major'){push(nm,'—',`needs ${k} Reserve; Major techniques cannot Overchannel`);return false;}
 ask(`Not enough Reserve (${c.reserve} of ${k}). Overchannel? You spend the rest and gain 1 Strain${c.strain>=1?', plus 1 Exhaustion':''}${c.strain>=2?', and Burnout':''}.`,()=>{c.reserve=0;c.strain=Math.min(3,c.strain+1);if(c.strain>=2)c.exhaustion=Math.min(6,c.exhaustion+1);if(c.strain>=3)c.burnout=true;then();push(nm,'Overchannel',`Strain ${c.strain}${c.strain>=2?', +1 Exhaustion':''}${c.burnout?', Burnout':''}`);save();render();});return false;}
function amount(){const v=+($('#hpamt')?.value||0);return Math.max(0,Math.floor(v));}
document.addEventListener('keydown',e=>{const t=e.target;if(e.key==='Enter'&&t.dataset.pickother){const c=C();const v=t.value.trim();if(c&&v){c[t.dataset.pickother]=[...split(c[t.dataset.pickother]),v].join('; ');save();render();}}});
document.addEventListener('click',e=>{if(e.target.closest('#bar'))return;
 {const u=e.target.closest('[data-unpick]');if(u){const c=C();const k=u.dataset.unpick;c[k]=split(c[k]).filter(x=>x!==u.dataset.v).join('; ');save();render();return;}}if(bclick(e))return;const b=e.target.closest('button,a[href^="#"]');if(!b)return;const c=C();const d=b.dataset;
 if(b.tagName==='A'){e.preventDefault();db.tab=b.getAttribute('href').slice(1);try{history.replaceState(null,'','#'+db.tab);}catch(_){}save();render();return;}
 if(d.ready!=null){db.view='sheet';const n=ready(JSON.parse(JSON.stringify(READY[+d.ready])));n.resolve=4;n._fresh=true;db.chars.push(n);db.cur=n.id;db.tab='play';location.hash='play';save();render();return;}
 if(d.act==='new'){db.draft=db.draft||newDraft();db.view='build';save();render();scrollTo(0,0);return;}
 if(d.act==='blank'){const n=blank();n.setup=true;db.chars.push(n);db.cur=n.id;db.tab='sheet';save();render();return;}
 if(d.mode){db.mode=d.mode;save();render();return;}
 if(b.closest('.tech summary')&&!d.use&&!d.gu&&!d.hbuse)return;
 if(d.roll!=null&&!d.dmg&&d.flat==null){d20(d.roll,+d.b);return;}
 if(d.dmg){dmg(d.roll,d.dmg,+d.b);return;}
 if(d.flat!=null){push(d.roll,+d.flat,'unarmed: 1 + STR');return;}
 if(d.help){help(d.help);return;}
 if(d.open){db.cur=d.open;db.view='sheet';db.tab='play';location.hash='play';save();render();scrollTo(0,0);return;}
 if(d.delchar){askDelete(db.chars.find(x=>x.id===d.delchar));return;}
 if(d.unfresh!=null&&c){delete c._fresh;save();render();return;}
 if(d.catadd!=null&&c){const r=(window._cat||[])[+d.catadd];if(!r)return;if(r.kind==='w'){const w=WEAPONS.find(w=>w[0]===r.n);c.weapons.push({name:w[0],die:w[1],type:w[2],ability:w[3],props:w[4],bonus:0});push(r.n,'+','added to your attacks (Sheet tab)');}else if(r.kind==='a'){c.armor=r.k;push(r.n,'⛨','now worn: AC '+ac(c));}else if(r.kind==='s'){c.shield=true;push('Shield','⛨','held: AC '+ac(c));}else{const g=c.gear.find(g=>g.item===r.n);if(g)g.qty=(+g.qty||0)+1;else c.gear.push({item:r.n,qty:1,uses:'',loc:''});push(r.n,'+','added to your gear');}save();const y=scrollY;const q=$('#f-catq')?.value,cc=$('#f-catc')?.value;render();scrollTo(0,y);if(q||cc){$('#f-catq').value=q||'';$('#f-catc').value=cc||'';$('#f-catq').dispatchEvent(new Event('input',{bubbles:true}));}return;}
 if(d.finishsetup!=null&&c){const bad=[];if(c.saves.length!==2)bad.push('choose two saving throws');c.disciplines.forEach(d=>{const D=discOf(d.name);if(D&&!rankOK(c,D,d,+d.rank||1))bad.push(`${d.name}: rank needs level ${ULVL[+d.rank||1]} and every earlier technique`);});if(bad.length){const dl=$('#dlg');dl.innerHTML=`<form method="dialog"><h2>Not quite ready</h2><ul class="plain">${bad.map(b=>`<li>${esc(b)}</li>`).join('')}</ul><div class="row"><button value="ok" class="primary">Back to the sheet</button></div></form>`;dl.onclose=null;dl.showModal();return;}ask('Finish setup? After this, level, scores, skills, training and ranks change only through Level up and What did I learn?.',()=>{delete c.setup;c.resolve=Math.min(c.resolve,rCap(c));save();render();});return;}
 if(d.editchar!=null&&c){openEditor(c,d.editchar===''?null:+d.editchar);return;}
 if(d.figure!=null&&c){openMyFigure(c);return;}
 if(d.levelup!=null){openLevelUp();return;}
 if(d.learnwiz!=null){openLearn();return;}
 if(d.portrait!=null){const f=document.createElement('input');f.type='file';f.accept='image/*';f.onchange=()=>{const file=f.files[0];if(!file)return;const img=new Image();img.onload=()=>{const cv=document.createElement('canvas');cv.width=240;cv.height=300;const s=Math.max(240/img.width,300/img.height);const w=img.width*s,h=img.height*s;cv.getContext('2d').drawImage(img,(240-w)/2,0,w,h);c.portrait=cv.toDataURL('image/jpeg',.8);URL.revokeObjectURL(img.src);save();render();};img.src=URL.createObjectURL(file);};f.click();return;}
 if(d.death!=null){const r=1+Math.floor(Math.random()*20);if(r===20){c.hp=1;c.death={s:0,f:0};push('Death save',r,'natural 20: back with 1 HP');}else if(r===1){c.death.f=Math.min(3,c.death.f+2);push('Death save',r,'natural 1: two failures');}else if(r>=10){c.death.s=Math.min(3,c.death.s+1);push('Death save',r,'success');}else{c.death.f=Math.min(3,c.death.f+1);push('Death save',r,'failure');}save();render();return;}
 if(!c&&d.act!=='new')return;
 const pool=(k,cap,dv)=>{c[k]=Math.max(0,Math.min(cap,c[k]+dv));};
 switch(d.act){
  case 'dmg':{let a=amount();if(!a)return;const t=Math.min(c.temp,a);c.temp-=t;a-=t;const was=c.hp;c.hp=Math.max(0,c.hp-a);if(was<=0&&a>0)c.death.f=Math.min(3,c.death.f+1);if(a-Math.max(0,was)>=hpMax(c))push('Instant death','!','damage left over after 0 HP equals your max HP');break;}
  case 'heal':{const a=amount();if(!a)return;c.hp=Math.min(hpMax(c),Math.max(0,c.hp)+a);c.death={s:0,f:0};break;}
  case 'temp':{const a=amount();c.temp=Math.max(c.temp,a);break;}
  case 'r-':if(c.resolve>0){pool('resolve',rCap(c),-1);c.rUndo=(c.rUndo||0)+1;}break;case 'r+':if(LK(c)&&!(c.rUndo>0)){push('Resolve','—','comes back with a short or long rest');return;}if(c.resolve<rCap(c)){pool('resolve',rCap(c),1);c.rUndo=Math.max(0,(c.rUndo||0)-1);}break;
  case 'd-':if(c.reserve>0){pool('reserve',dCap(c),-1);c.dUndo=(c.dUndo||0)+1;}break;case 'd+':if(LK(c)&&!(c.dUndo>0)){push('Divine Reserve','—','comes back with a short or long rest');return;}if(c.reserve<dCap(c)){pool('reserve',dCap(c),1);c.dUndo=Math.max(0,(c.dUndo||0)-1);}break;
  case 'ds':c.death.s=+d.i+1===c.death.s?+d.i:+d.i+1;break;case 'df':c.death.f=+d.i+1===c.death.f?+d.i:+d.i+1;break;
  case 'prog':c.ambition.progress=+d.i+1===+c.ambition.progress?+d.i:+d.i+1;break;
  case 'short':openRest('short');return;case 'long':openRest('long');return;
  case 'addgear':c.gear.push({item:'',qty:1,uses:'',loc:''});break;
  case 'addlearn':c.learning.push({session:(c.learning.length+1),level:c.level,practice:'',choice:'Learn a technique',gained:'',done:false});break;
  case 'addg':c.godshard.techs.push({name:'',rank:1,cost:0,kind:'Ordinary',action:'',text:'',_open:true});break;
  default:
   if(d.del){getPath(c,d.del).splice(+d.i,1);break;}
   if(d.deldisc!=null){ask(`Remove ${c.disciplines[+d.deldisc].name} and its learned techniques?`,()=>{c.disciplines.splice(+d.deldisc,1);c.resolve=Math.min(c.resolve,rCap(c));save();render();});return;}
   if(d.skill){c.skills[d.skill]=((c.skills[d.skill]||0)+1)%3;break;}
   if(d.cond){c.conditions=c.conditions.includes(d.cond)?c.conditions.filter(x=>x!==d.cond):[...c.conditions,d.cond];break;}
   if(d.step){const v=+getPath(c,d.step)||0;setPath(c,d.step,Math.max(0,v+ +d.d));break;}
   if((d.use!=null||d.gu!=null||d.hbuse!=null)&&(c.hp<=0||c.conditions.some(x=>INCAP.includes(x)))){e.preventDefault();push(d.t||'Technique','—',c.hp<=0?'you are at 0 HP':'you are '+c.conditions.find(x=>INCAP.includes(x)).toLowerCase()+' and can’t act');return;}
   if(d.use!=null){e.preventDefault();if(!useUnbound(c,d.t,d.cost))return;break;}
   if(d.gu!=null){e.preventDefault();const t=c.godshard.techs[+d.gu];if(!useDivine(c,t.name||'Divine technique',d.cost,t.kind))return;break;}
   if(d.hbuse!=null){e.preventDefault();const t=brews(c).find(x=>x.id===d.hbuse);if(!t)return;const left=brewLeft(c,t);if(left===0){push(t.name,'—','no uses left'+(t.recharge==='never'?'':' until you rest'));return;}
     const spend=()=>{if(left!=null)brewSet(c,t.id,{used:(+brewSt(c,t).used||0)+1});};
     if(t.kind==='godshard'){if(!c.godshard.bound||!useDivine(c,t.name,d.cost,t.tier,spend))return;}else if(!useUnbound(c,t.name,d.cost))return;else spend();break;}
   if(d.hbspend){const t=brews(c).find(x=>x.id===d.hbspend);if(!t||!brewLeft(c,t))return;brewSet(c,t.id,{used:(+brewSt(c,t).used||0)+1});push(t.name,'used',`${brewLeft(c,t)} of ${+t.uses} left`);break;}
   if(d.hbback){const t=brews(c).find(x=>x.id===d.hbback);if(!t)return;brewSet(c,t.id,{used:Math.max(0,(+brewSt(c,t).used||0)-1)});break;}
   return;}
 save();render();});

// dialogs
function ask(msg,ok,yes='Confirm'){const dl=$('#dlg');dl.innerHTML=`<form method="dialog"><p>${esc(msg)}</p><div class="row"><button value="no">Cancel</button><button value="yes" class="primary">${yes}</button></div></form>`;dl.returnValue='';dl.onclose=()=>{if(dl.returnValue==='yes')ok();};dl.showModal();}
// Deleting a character. In an account the database keeps the last version, and the Characters page can bring it back.
async function askDelete(c){if(!c)return;const acc=CLOUDFIG()&&!!cloud.user;let plays=[];
 if(acc)try{const {data}=await cloud.sb.rpc('my_campaigns');plays=(data||[]).filter(x=>x.character?.id===c.id).map(x=>x.name);}catch(e){}
 ask(`Delete ${c.name||'this sailor'}?${plays.length?` They also leave ${plays.join(' and ')}, where you can then choose another character.`:''} ${acc?'If you change your mind, you can bring them back on the Characters page.':'This cannot be undone unless you exported a backup.'}`,()=>{
  if(acc)setGone([...new Set([...goneIds(),c.id])]);
  db.chars=db.chars.filter(x=>x.id!==c.id);if(db.cur===c.id||!db.cur)db.cur=db.chars[0]?.id||null;
  if(db.draft?._b?.editId===c.id){db.draft=db.draft._b.stash;if(db.view==='build')db.view=null;}
  save();render();},'Delete');}
function openRest(kind){const c=C();const dl=$('#dlg');const con=M(c,'CON');
 if(kind==='short'){dl.innerHTML=`<form method="dialog"><h2>Short rest</h2><p>At least one hour. Spend Hit Dice to heal (d10 ${sg(con)} each). You have ${c.level-c.hdSpent} left.</p><div id="hdres" class="note"></div>
  <div class="row"><button type="button" id="hd1">Spend a Hit Die</button></div>
  <label class="chk"><input type="checkbox" id="srpool" ${c.flags.sr?'disabled':''}> Restore 2 Resolve${c.godshard.bound?' and 2 Reserve':''} ${c.flags.sr?'(already used this long rest)':'(once per long rest)'}</label>
  <div class="row"><button value="no">Cancel</button><button value="yes" class="primary">Finish rest</button></div></form>`;
  dl.querySelector('#hd1').onclick=()=>{if(c.hdSpent>=c.level){dl.querySelector('#hdres').textContent='No Hit Dice left.';return;}const r=1+Math.floor(Math.random()*10);const h=Math.max(0,r+con);c.hdSpent++;c.hp=Math.min(hpMax(c),c.hp+h);dl.querySelector('#hdres').textContent=`Rolled ${r}${sg(con)}: healed ${h}. HP ${c.hp}/${hpMax(c)}. ${c.level-c.hdSpent} Hit Dice left.`;push('Hit Die',h,`d10 ${r} ${sg(con)}`);save();};
  dl.onclose=()=>{if(dl.returnValue==='yes'&&dl.querySelector('#srpool').checked&&!c.flags.sr){c.rUndo=0;c.dUndo=0;c.resolve=Math.min(rCap(c),c.resolve+2);c.reserve=Math.min(dCap(c),c.reserve+2);c.flags.sr=true;}if(dl.returnValue==='yes')brewRest(c,false);save();render();};}
 else{dl.innerHTML=`<form method="dialog"><h2>Long rest</h2><p>Eight hours, at most once per 24 hours. You regain all HP, up to ${Math.max(1,Math.floor(c.level/2))} spent Hit Dice, full Resolve${c.godshard.bound?' and Reserve':''}, and reset Strain, Burnout and once-per-long-rest uses.</p>
  <label class="chk"><input type="checkbox" id="fed" checked> Fed and watered (remove one Exhaustion)</label><div class="row"><button value="no">Cancel</button><button value="yes" class="primary">Take long rest</button></div></form>`;
  dl.onclose=()=>{if(dl.returnValue!=='yes')return;if(dl.querySelector('#fed').checked&&c.exhaustion>0)c.exhaustion--;c.hp=hpMax(c);c.temp=0;c.hdSpent=Math.max(0,c.hdSpent-Math.max(1,Math.floor(c.level/2)));c.resolve=rCap(c);c.reserve=dCap(c);c.rUndo=0;c.dUndo=0;c.strain=0;c.burnout=false;c.flags={sr:false,ultU:false,ultD:false};c.giftUsed=false;brewRest(c,true);c.death={s:0,f:0};c.learning.forEach(l=>l.done=true);push('Long rest','✓','HP, pools and once-per-rest uses restored');save();render();};}
 dl.showModal();}

// top bar actions
$('#bar').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const c=C();
 if(b.id==='bhome'){db.view=db.chars.length?'home':'sheet';save();render();scrollTo(0,0);return;}
 if(b.id==='bnew'){const dl=$('#dlg');dl.innerHTML=`<form method="dialog"><h2>New character</h2><p>Start blank, or copy one of the four ready sailors from page 17.</p><div class="starts">${'<button value="guided" class="primary"><b>Guided builder</b><small>Step by step</small></button><button value="blank"><b>Blank sheet</b><small>Fill it in yourself</small></button>'+READY.map((r,i)=>`<button value="r${i}"><b>${esc(r.name)}</b><small>${esc(r.disciplines[0].name)}</small></button>`).join('')}</div><div class="row"><button value="no">Cancel</button></div></form>`;
  dl.onclose=()=>{const v=dl.returnValue;let n;if(v==='guided'){db.draft=db.draft||newDraft();db.view='build';save();render();return;}if(v==='blank'){n=blank();n.setup=true;}else if(v&&v[0]==='r'){n=ready(JSON.parse(JSON.stringify(READY[+v.slice(1)])));}if(n){db.chars.push(n);db.cur=n.id;db.tab='sheet';save();render();}};dl.showModal();}
 if(b.id==='bdel'&&c)askDelete(c);
 if(b.id==='bdup'&&c){const n=JSON.parse(JSON.stringify(c));n.id=uid();n.name+=' (copy)';db.chars.push(n);db.cur=n.id;save();render();}
 if(b.id==='bexp'&&c){const txt=JSON.stringify(c,null,1);const dl=$('#dlg');dl.innerHTML=`<form method="dialog"><h2>Back up or share ${esc(c.name)}</h2><p>Save this file, or copy the text and send it to your GM. Import it on any device to load the character.</p><textarea rows="8" readonly id="exptxt"></textarea><div class="row"><button type="button" id="cpy">Copy text</button><button type="button" id="dlf">Download file</button><button value="no" class="primary">Done</button></div><p class="note" id="expmsg"></p></form>`;
  dl.querySelector('#exptxt').value=txt;
  dl.querySelector('#cpy').onclick=async()=>{try{await navigator.clipboard.writeText(txt);dl.querySelector('#expmsg').textContent='Copied.';}catch(_){dl.querySelector('#exptxt').select();dl.querySelector('#expmsg').textContent='Select the text above and copy it.';}};
  dl.querySelector('#dlf').onclick=async()=>{const fn=(c.name||'character').replace(/[^\w]+/g,'-')+'.json';try{const dw=await window.claude?.use?.('downloads');if(dw){await dw.save({filename:fn,data:new Blob([txt],{type:'application/json'})});push('Backup','✓','file saved');return;}}catch(e){}try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'application/json'}));a.download=(c.name||'character').replace(/[^\w ]/g,'')+'.7ds.json';document.body.appendChild(a);a.click();a.remove();dl.querySelector('#expmsg').textContent='If nothing downloaded, use Copy text instead.';}catch(_){dl.querySelector('#expmsg').textContent='Downloads are blocked here; use Copy text.';}};
  dl.showModal();}
 if(b.id==='bimp'){const dl=$('#dlg');dl.innerHTML=`<form method="dialog"><h2>Import a character</h2><p>Choose a saved .json file or paste the text.</p><input type="file" id="impf" accept=".json,application/json"><textarea rows="6" id="impt" placeholder="Paste character text here"></textarea><p class="note" id="impmsg"></p><div class="row"><button value="no">Cancel</button><button value="yes" class="primary">Import</button></div></form>`;
  dl.querySelector('#impf').onchange=async ev=>{const f=ev.target.files[0];if(f)dl.querySelector('#impt').value=await f.text();};
  dl.onclose=()=>{if(dl.returnValue!=='yes')return;try{const o=JSON.parse(dl.querySelector('#impt').value);const list=Array.isArray(o)?o:o.chars||[o];list.forEach(x=>{if(!x||typeof x!=='object'||!x.abilities)throw 0;const n=norm(x);n.id=uid();db.chars.push(n);db.cur=n.id;});save();render();}catch(_){push('Import','—','That text is not a 7 Deadly Seas character');}};dl.showModal();}
 if(b.id==='bprint'){try{window.print();}catch(_){}}
});

// ================= help, level up, learning =================
const GLOSS={
 HP:['Hit points','How much injury you can take. At 0 you fall unconscious and make death saves (page 56). Hit Dice are the dice you spend to recover HP during a rest.'],
 AC:['Armor Class','The total an attack must reach to hit you. Armor, shields and cover can change it.'],
 INIT:['Initiative','When a fight starts, everyone rolls this. Highest goes first.'],
 SPD:['Speed','How far you can move on your turn, in feet. One map square is 5 ft.'],
 PB:['Proficiency bonus','The bonus you add when your training applies: trained skills, saves, weapon attacks and technique DCs. It’s +2 at level 3 and rises at levels 5, 9, 13 and 17. Expertise doubles it for one skill.'],
 SLOTS:['Attack slots','One attack inside the Attack action. You have 1 slot at levels 1–4, 2 at levels 5–10 and 3 from level 11. A technique marked “Attack slot” replaces one of those attacks; a technique that takes a full action uses the whole action.'],
 HD:['Hit Dice','Your healing reserve. During a short rest, roll a d10 and add CON to heal. A long rest gives back half of them.'],
 R:['Resolve (R)','The points you share across all your Unbound disciplines. A cost of 1 R means you cross off one point. Your highest rank sets the maximum (4, 6, 8, then 10). One short rest per long rest restores 2; a long rest refills it.'],
 DR:['Divine Reserve (DR)','Points that power Godshard techniques. Keep them separate from Resolve. Your Godshard rank sets the maximum.'],
 SAVE:['Saving throw','A roll to resist danger, like dodging a blast (DEX) or shrugging off poison (CON). Add PB only if you are proficient in that save.'],
 SKILL:['Skills','Things you are trained at. Roll d20 + the skill bonus and try to meet the GM’s target number (DC).'],
 DC:['Difficulty Class (DC)','The number someone needs to reach on a check or saving throw. Your technique save DC is 8 + PB + your discipline’s ability modifier.'],
 STRAIN:['Strain and Burnout','If you push a Godshard technique without enough Reserve (Overchannel) you gain Strain. The 2nd and 3rd also add Exhaustion, and the 3rd causes Burnout: no divine powers until a long rest.'],
 EXH:['Exhaustion','Six levels of fatigue; each makes things worse, level 6 is death. A long rest with food and water removes one.'],
 RANK:['Ranks','Each discipline has five ranks: Initiate, Adept, Expert, Grandmaster, Legend. A rank needs a minimum level, all techniques of the earlier ranks, and a breakthrough in play.'],
 FOCUS:['Focus','An effect marked Focus demands your attention. You can maintain only one at a time. When you take damage, make a CON save (DC 10 or half the damage, whichever is higher) or the effect ends (page 93).'],
 REACT:['Reaction','A response to a particular trigger, even on another person’s turn. You get it back at the start of your turn.'],
 ADV:['Advantage','Roll two d20 and keep the higher. Disadvantage: keep the lower. If you have both, roll normally.']};
const qh=k=>`<button class="q" data-help="${k}" aria-label="What is ${GLOSS[k][0]}?">?</button>`;
function help(k){const g=GLOSS[k];const dl=$('#dlg');dl.innerHTML=`<form method="dialog" class="helpbox"><h2>${esc(g[0])}</h2><p>${esc(g[1])}</p><div class="row"><button value="ok" class="primary">Got it</button></div></form>`;dl.onclose=null;dl.showModal();}

// plain parts of a technique's timing line
function techParts(cost){const p=cost.split(';').map(x=>x.trim());const out=[];const tk=(p[1]||'').toLowerCase();
 const when=/reaction/.test(p[1]||p[0])?'Reaction':/bonus action/.test(tk)?'Bonus action':/attack slot/.test(tk)?'Uses an attack':/full action/.test(tk)?'Full action':/^action/.test(tk)?'Action':/passive/.test(cost.toLowerCase())?'Always on':/min|hour/.test(tk)?'Takes time: '+p[1]:p[1]||'';
 if(when)out.push(['When',when.replace(/^reaction/i,'Reaction')]);const rest=p.slice(2).join('; ');if(/reaction/i.test(p[1]||'')&&p[1].length>8)out.push(['Trigger',p[1].replace(/^reaction;?\s*/i,'')]);if(rest)out.push(['Target / range',rest]);return out;}

const NEXT=c=>c.level+1;
function snap(c){const pb=PB(c.level);const o={hp:hpMax(c),hd:c.level,pb,slots:SLOTS(c.level),ab:{...c.abilities},rc:rCap(c),dc:dCap(c),pp:10+skillBonus(c,SKILLS.find(s=>s[0]==='Perception')),exp:expAllowed(c),sv:{},sk:{},w:{},disc:{}};
 ABIL.forEach(a=>o.sv[a]=saveBonus(c,a));SKILLS.forEach(s=>o.sk[s[0]]=skillBonus(c,s));
 c.weapons.forEach((w,i)=>{const ab=w.ability==='DEX'?'DEX':w.ability==='STR'?'STR':(M(c,'DEX')>M(c,'STR')?'DEX':'STR');const dm=Math.max(0,M(c,ab))+(+w.bonus||0);o.w[i+'|'+w.name]=[sg(pb+M(c,ab)+(+w.bonus||0)),(w.die==='0'||!/d/.test(w.die))?String(1+M(c,'STR')):w.die+(dm?sg(dm):'')];});
 c.disciplines.forEach(d=>{const D=discOf(d.name);if(D){const a=d.ability||D.abilityOptions[0];o.disc[d.name]=8+pb+M(c,a);}});if(c.godshard.bound)o.disc['Godshard (divine)']=8+pb+M(c,c.godshard.ability);return o;}
function levelSummary(c,a,b,L,ch,picked){const L1=[];const ar=(k,x,y)=>{if(String(x)!==String(y))L1.push([k,`${x} → ${y}`]);};
 ar('Maximum HP',a.hp,b.hp);ar('Hit Dice (d10)',a.hd,b.hd);ar('Proficiency bonus',sg(a.pb),sg(b.pb));ar('Attacks per Attack action',a.slots,b.slots);
 ABIL.forEach(k=>{if(a.ab[k]!==b.ab[k])L1.push([ABNAME[k],`${a.ab[k]} → ${b.ab[k]} (modifier ${sg(mod(a.ab[k]))} → ${sg(mod(b.ab[k]))})`]);});
 const sv=ABIL.filter(k=>a.sv[k]!==b.sv[k]).map(k=>`${k} ${sg(a.sv[k])} → ${sg(b.sv[k])}`);if(sv.length)L1.push(['Saving throws',sv.join(', ')]);
 const sk=SKILLS.filter(s=>a.sk[s[0]]!==b.sk[s[0]]).map(s=>`${s[0]} ${sg(a.sk[s[0]])} → ${sg(b.sk[s[0]])}`);if(sk.length)L1.push(['Skills',sk.join(', ')]);
 ar('Passive Perception',a.pp,b.pp);
 Object.keys(b.w).forEach(k=>{const x=a.w[k],y=b.w[k];if(x&&(x[0]!==y[0]||x[1]!==y[1]))L1.push([k.split('|')[1],`attack ${x[0]} → ${y[0]}, damage ${x[1]} → ${y[1]}`]);});
 Object.keys(b.disc).forEach(k=>ar(`${k} save DC`,a.disc[k],b.disc[k]));
 ar('Resolve maximum',a.rc,b.rc);ar('Expertise you may hold',a.exp,b.exp);
 const lo=learnOptions(c);const now=[];
 ch.filter(x=>['rank','god','eff'].includes(x[0])).forEach(x=>now.push(`<b>${esc(x[1])}.</b> ${esc(x[2])}`));
 lo.adv.filter(x=>x.ok).forEach(x=>now.push(`<b>You can advance ${esc(x.disc)} to ${URANK[x.to]}</b> as your next learning choice, after a breakthrough in play. You’d start with ${x.first.map(t=>esc(t.name)).join(' or ')}.`));
 lo.adv.filter(x=>!x.ok&&c.level>=ULVL[x.to]).forEach(x=>now.push(`${esc(x.disc)} ${URANK[x.to]} is open by level, but first ${esc(x.why)}.`));
 if(b.exp>a.exp)now.push('<b>Expertise:</b> “Practice a skill” can now double your proficiency in one trained skill.');
 const dl=$('#dlg');dl.className='wide';
 dl.innerHTML=`<form method="dialog" class="lvl"><div class="lvl-top" style="background-image:linear-gradient(90deg,rgb(var(--veil)/.941),rgb(var(--veil)/.467)),url(${ART.veteran})"><span>Level ${L} summary</span><h2>${esc(c.name)} is now level ${L}</h2></div>
 ${picked?`<p class="note">Your choice: ${esc(picked)}.</p>`:''}
 <h3>What changed</h3><table class="stack sum"><tbody>${L1.map(r=>`<tr><th>${esc(r[0])}</th><td>${esc(r[1])}</td></tr>`).join('')}</tbody></table>
 <p class="note">Your current HP went up by the same amount as your maximum. This summary is saved in your Learning record.</p>
 ${now.length?`<h3>Now open to you</h3><ul class="plain">${now.map(x=>`<li>${x}</li>`).join('')}</ul>`:''}
 <p class="note">Leveling up never teaches a technique by itself. After each session, use “What did I learn?” to make your one learning choice.</p>
 <div class="row"><button value="ok" class="primary">Back to my sheet</button></div></form>`;
 dl.onclose=()=>{dl.className='';};dl.showModal();return L1;}
function levelChanges(c,L){const con=M(c,'CON');const ch=[];
 ch.push(['hp',`+${Math.max(1,6+con)} maximum HP`,`6 + your CON modifier (${sg(con)}), minimum 1. You also gain one more d10 Hit Die.`]);
 if(PB(L)!==PB(L-1))ch.push(['pb',`Proficiency bonus ${sg(PB(L-1))} → ${sg(PB(L))}`,'Every trained skill, save, weapon attack and technique DC goes up by 1.']);
 if(SLOTS(L)!==SLOTS(L-1))ch.push(['slots',`Attack slots ${SLOTS(L-1)} → ${SLOTS(L)}`,'The Attack action now lets you make one more attack.']);
 if([4,8,12,16,19].includes(L))ch.push(['abil','Ability increase','Add +2 to one score or +1 to two scores (maximum 20). Choose below.']);
 const u=ULVL.indexOf(L);if(u>0)ch.push(['rank',`${URANK[u]} rank is now possible`,`Your disciplines can advance to ${URANK[u]} once you know every earlier technique and have a breakthrough in play. It is not automatic.`]);
 const g=GLVL.indexOf(L);if(g>1&&c.godshard.bound)ch.push(['god',`${GRANK[g]} Godshard rank is now possible`,'Ask your GM; it still needs to be learned in play.']);
 if(Math.min(2,Math.floor(L/4))>Math.min(2,Math.floor((L-1)/4)))ch.push(['exp','Expertise opens up','“Practice a skill” can now give expertise in one trained skill (one per four levels, at most two).']);
 if(L===13||L===17)ch.push(['eff','Techniques get cheaper','Rank III and IV techniques cost 1 less Resolve (minimum 1, Major minimum 2).']);
 return ch;}

function learnOptions(c){const o={tech:[],adv:[],begin:[],train:[]};
 c.disciplines.forEach((d,di)=>{const D=discOf(d.name);if(!D)return;const r=+d.rank||1;
  const unk=D.techniques.filter(t=>t.rank<=r&&!d.known.includes(t.name));
  unk.forEach(t=>{if(t.ult&&unk.some(x=>!x.ult))return;o.tech.push({di,disc:D.name,t});});
  if(r<5){const need=D.techniques.filter(t=>t.rank<=r&&!d.known.includes(t.name)).length;const lv=ULVL[r+1];
   o.adv.push({di,disc:D.name,to:r+1,ok:need===0&&c.level>=lv,why:need?`learn ${need} more technique${need>1?'s':''} first`:c.level<lv?`needs level ${lv}`:'',first:D.techniques.filter(t=>t.rank===r+1&&!t.ult)});}});
 DISC.filter(D=>!c.disciplines.some(d=>d.name===D.name)).forEach(D=>o.begin.push({D,f:D.techniques.filter(t=>t.rank===1&&t.r===0)}));
 o.train=SKILLS.filter(s=>!c.skills[s[0]]).map(s=>s[0]);
 return o;}

function openLevelUp(){const c=C();if(!c||c.level>=20)return;const L=NEXT(c);const ch=levelChanges(c,L);const lo=learnOptions({...c,level:L});const abil=ch.some(x=>x[0]==='abil');
 const dl=$('#dlg');dl.className='wide';
 dl.innerHTML=`<form method="dialog" class="lvl"><div class="lvl-top" style="background-image:linear-gradient(90deg,rgb(var(--veil)/.941),rgb(var(--veil)/.467)),url(${ART.veteran})"><span>Level up</span><h2>${esc(c.name)} reaches level ${L}</h2></div>
 <h3>What changes</h3><ul class="changes">${ch.map(x=>`<li class="ch-${x[0]}"><b>${esc(x[1])}</b><span>${esc(x[2])}</span></li>`).join('')}</ul>
 ${abil?`<div class="abilpick"><div class="seg"><button type="button" class="on" data-lm="2">+2 to one</button><button type="button" data-lm="11">+1 to two</button></div><div class="fields"><label class="fld"><span id="la-l">+2 to</span><select id="la-a">${ABIL.map(a=>`<option value="${a}" ${c.abilities[a]>=20?'disabled':''}>${ABNAME[a]} (${c.abilities[a]})</option>`).join('')}</select></label><label class="fld" id="la-bw" hidden><span>+1 to</span><select id="la-b">${ABIL.map(a=>`<option value="${a}" ${c.abilities[a]>=20?'disabled':''}>${ABNAME[a]} (${c.abilities[a]})</option>`).join('')}</select></label></div><p class="note" id="la-msg"></p></div>`:''}
 <h3>What you could learn next</h3><p class="note">Leveling up never teaches a technique by itself. After each session you choose one thing to learn (Learning tab). At level ${L} these become possible:</p>
 <ul class="opts-l">${lo.adv.filter(a=>a.ok).map(a=>`<li><b>Advance ${esc(a.disc)} to ${URANK[a.to]}</b> and pick ${a.first.map(t=>esc(t.name)).join(' or ')}</li>`).join('')}
 ${lo.adv.filter(a=>!a.ok&&a.why.startsWith('learn')&&L>=ULVL[a.to]).map(a=>`<li><b>${esc(a.disc)} ${URANK[a.to]}</b>: ${esc(a.why)}</li>`).join('')}
 ${lo.tech.length?`<li><b>${lo.tech.length} technique${lo.tech.length>1?'s':''}</b> you can learn now: ${lo.tech.slice(0,6).map(x=>esc(x.t.name)).join(', ')}${lo.tech.length>6?'…':''}</li>`:''}
 <li><b>Try another discipline</b>: any of ${lo.begin.length} others, starting with one of its two Initiate fundamentals.</li><li><b>Practice a skill</b>: a new skill, tool, language or heavy armor.</li></ul>
 <div class="row"><button value="no">Not yet</button><button value="yes" class="primary">Level up to ${L}</button></div></form>`;
 let mode='2';
 dl.querySelectorAll('[data-lm]').forEach(b=>b.onclick=()=>{mode=b.dataset.lm;dl.querySelectorAll('[data-lm]').forEach(x=>x.classList.toggle('on',x===b));dl.querySelector('#la-l').textContent=mode==='2'?'+2 to':'+1 to';dl.querySelector('#la-bw').hidden=mode==='2';});
 dl.querySelector('form').addEventListener('submit',e=>{if(e.submitter?.value!=='yes'||!abil||mode!=='11')return;if(dl.querySelector('#la-a').value===dl.querySelector('#la-b').value){e.preventDefault();push('Ability increase','—','+1 must go to two different scores');}});
 dl.onclose=()=>{dl.className='';if(dl.returnValue!=='yes')return;const old=hpMax(c);const before=snap(c);let picked='';
  if(abil){const a=dl.querySelector('#la-a').value,b=dl.querySelector('#la-b').value;if(mode==='2'){c.abilities[a]=Math.min(20,c.abilities[a]+2);picked=`+2 ${ABNAME[a]}`;}else{c.abilities[a]=Math.min(20,c.abilities[a]+1);c.abilities[b]=Math.min(20,c.abilities[b]+1);picked=`+1 ${ABNAME[a]}, +1 ${ABNAME[b]}`;}}
  c.level=L;const gain=hpMax(c)-old;c.hp=Math.max(0,(c.hp??old)+gain);
  save();render();const rows=levelSummary(c,before,snap(c),L,ch,picked);
  c.learning.push({session:'',level:L,practice:`Reached level ${L}`,choice:'Level up',gained:[picked,...rows.map(r=>r[0]+' '+r[1])].filter(Boolean).join('; '),done:true});
  push(`Level ${L}!`,'★',`+${gain} max HP${abil?', ability increase':''}`);save();};
 dl.showModal();}

function openLearn(){const c=C();if(!c)return;if(LK(c)&&c.learning.some(l=>l.date===today()&&l.choice!=='Level up')){const dl=$('#dlg');dl.innerHTML=`<form method="dialog"><h2>Already chosen this session</h2><p>${esc(c.name)} already made a learning choice today. Everyone gets one choice per session. If this really is a new session, ask your GM to turn on GM edit.</p><div class="row"><button value="ok" class="primary">Got it</button></div></form>`;dl.onclose=null;dl.showModal();return;}const o=learnOptions(c);const dl=$('#dlg');dl.className='wide';
 const kinds=[['tech','Learn a technique',o.tech.length?`${o.tech.length} available`:'None available yet',o.tech.length>0],['adv','Advance a rank',o.adv.some(a=>a.ok)?'Ready':'Not yet',o.adv.some(a=>a.ok)],['begin','Try another discipline','Start with a fundamental',o.begin.length>0],['train','Practice a skill','Skill, tool, language, armor',true],['ref','Refine a technique','A variation or crew procedure',true]];
 const body=k=>{switch(k){
  case 'tech':return `<p class="note">Pick one technique you have trained toward. It works after your next long rest.</p><div class="lgrid">${o.tech.map((x,i)=>`<label class="lopt"><input type="radio" name="lp" value="${i}"><span><b>${esc(x.t.name)}</b><small>${esc(x.disc)} · ${URANK[x.t.rank]} · ${x.t.ult?'Ultimate':x.t.r?x.t.r+' R':'free'}</small><small>${esc(x.t.text.slice(0,140))}…</small></span></label>`).join('')}</div>`;
  case 'adv':return o.adv.map((a,i)=>`<div class="advrow ${a.ok?'':'dim'}"><b>${esc(a.disc)} → ${URANK[a.to]}</b> ${a.ok?'':`<small>(${esc(a.why)})</small>`}${a.ok?`<div class="lgrid">${a.first.map(t=>`<label class="lopt"><input type="radio" name="lp" value="${i}|${esc(t.name)}"><span><b>${esc(t.name)}</b><small>${t.r?t.r+' R':'free'} · ${esc(t.cost)}</small></span></label>`).join('')}</div>`:''}</div>`).join('')+'<p class="note">You must show a breakthrough in play. Learn the rank’s other technique in a later session; the Ultimate comes last.</p>';
  case 'begin':return `<div class="lgrid">${o.begin.flatMap(b=>b.f.map(t=>`<label class="lopt"><input type="radio" name="lp" value="${esc(b.D.name)}|${esc(t.name)}"><span>${emblem(b.D.name,'emb sm')} <b>${esc(b.D.name)}: ${esc(t.name)}</b><small>${esc(t.text.slice(0,120))}…</small></span></label>`)).join('')}</div>`;
  case 'train':return `<div class="fields"><label class="fld"><span>New skill proficiency</span><select id="lt-s"><option value="">—</option>${o.train.map(s=>`<option>${esc(s)}</option>`).join('')}</select></label><label class="fld"><span>Or expertise in a trained skill (${Object.values(c.skills).filter(v=>v===2).length} of ${expAllowed(c)} allowed at level ${c.level})</span><select id="lt-e"><option value="">—</option>${SKILLS.filter(s=>c.skills[s[0]]===1).map(s=>`<option>${esc(s[0])}</option>`).join('')}</select></label><label class="fld"><span>Or a tool / language / heavy armor</span><input id="lt-t" list="lt-list" placeholder="Choose or type"><datalist id="lt-list">${[...TOOLLIST,...LANGLIST,'Heavy armor'].map(x=>`<option value="${esc(x)}">${esc(optLab(x))}</option>`).join('')}</datalist></label></div>`;
  default:return `<label class="fld"><span>Describe the refinement</span><textarea id="lr-t" rows="3" placeholder="A named variant, noncombat use or crew procedure. No new damage, range or actions."></textarea></label>`;}};
 dl.innerHTML=`<form method="dialog" class="lvl"><div class="lvl-top" style="background-image:linear-gradient(90deg,rgb(var(--veil)/.941),rgb(var(--veil)/.467)),url(${ART.tavern})"><span>After the session</span><h2>What did ${esc(c.name)} learn?</h2></div>
 <label class="fld"><span>What did you practice, notice or break through on?</span><input id="lr-p" placeholder="e.g. Sparred with the bosun every morning"></label>
 <div class="kinds">${kinds.map(k=>`<button type="button" class="kind" data-kind="${k[0]}" ${k[3]?'':'disabled'}><b>${k[1]}</b><small>${k[2]}</small></button>`).join('')}</div><div id="kbody"></div>
 <div class="row"><button value="no">Cancel</button><button value="yes" class="primary" id="lr-ok" disabled>Record it</button></div></form>`;
 let kind='';dl.querySelectorAll('.kind').forEach(b=>b.onclick=()=>{kind=b.dataset.kind;dl.querySelectorAll('.kind').forEach(x=>x.classList.toggle('on',x===b));dl.querySelector('#kbody').innerHTML=body(kind);dl.querySelector('#lr-ok').disabled=false;});
 dl.onclose=()=>{dl.className='';if(dl.returnValue!=='yes'||!kind)return;const pick=dl.querySelector('input[name=lp]:checked')?.value;let gained='',choice=kinds.find(k=>k[0]===kind)[1];
  if(kind==='tech'&&pick!=null){const x=o.tech[+pick];c.disciplines[x.di].known.push(x.t.name);gained=x.t.name;}
  if(kind==='adv'&&pick){const[i,n]=pick.split('|');const a=o.adv[+i];const d=c.disciplines[a.di];d.rank=a.to;d.known.push(n);gained=`${a.disc} ${URANK[a.to]}: ${n}`;}
  if(kind==='begin'&&pick){const[dn,n]=pick.split('|');const D=discOf(dn);c.disciplines.push({name:D.name,ability:D.abilityOptions[0],rank:1,known:[n]});gained=`${dn}: ${n}`;}
  if(kind==='train'){const s=dl.querySelector('#lt-s').value,e=dl.querySelector('#lt-e').value,t=dl.querySelector('#lt-t').value.trim();
   if(s){c.skills[s]=1;gained=s+' proficiency';}else if(e){if(Object.values(c.skills).filter(v=>v===2).length<expAllowed(c)){c.skills[e]=2;gained=e+' expertise';}else{push('Expertise','—',`limit reached: ${expAllowed(c)} at level ${c.level}`);return;}}else if(t){if(LANGLIST.includes(t))c.languages=[...split(c.languages),t].join('; ');else c.tools=[...split(c.tools),t].join('; ');gained=t;}}
  if(kind==='ref')gained=dl.querySelector('#lr-t').value.trim();
  if(!gained){push('Learning','—','Nothing was chosen, so nothing was recorded');return;}
  c.learning.push({date:today(),session:c.learning.filter(l=>l.choice!=='Level up').length+1,level:c.level,practice:dl.querySelector('#lr-p').value,choice,gained,done:false});c.pending='';
  push(gained,'✓','learned; usable after your next long rest');save();render();};
 dl.showModal();}

// ================= guided builder =================
const STEPS=[['sea','Why go to sea?'],['abil','What comes naturally?'],['train','What have you practiced?'],['disc','Pick your three disciplines'],['equip','Pack for the voyage'],['review','Finish your sheet']];
const LAST=STEPS.length-1;
const mara=t=>`<aside class="mara"><b>Mara’s example</b><p>${t}</p></aside>`;
const bh=(n,pg,title,intro)=>`<div class="bhead"><span class="pg">Step ${n} of 6 · Player Handbook page ${pg}</span><h2>${title}</h2><p>${intro}</p></div>`;
const ABDESC={STR:'Lift, haul and swing a heavy weapon.',DEX:'Balance, move quietly and aim a bow.',CON:'Endure hardship and recover from injuries.',INT:'Recall a story or work out how a device works.',WIS:'Notice danger or read someone’s expression.',CHA:'Win someone over, deceive them or rally a crew.'};
const ARRAY=[15,14,13,12,10,8];
const armorAC=(dex,k)=>{const a=ARMOR[k];return a[1]+Math.min(dex,a[2]);};
const bestArmor=(c,K)=>{const dx=mod(c.abilities.DEX);return [...K.armorOpts].sort((x,y)=>armorAC(dx,y)-armorAC(dx,x)||ARMOR[x][3]-ARMOR[y][3])[0];};
const PBCOST={8:0,9:1,10:2,11:3,12:4,13:5,14:7,15:9};
const KITS=[
 {k:'Deckhand',art:'port',armor:'scale',shield:true,desc:'Scale mail, shield, a one-handed d8 weapon and a dagger. Sturdy on a rolling deck.',picks:[['Cutlass','Longsword','Battleaxe']],fixed:['Dagger']},
 {k:'Skirmisher',art:'d:Blade Mastery',armor:'chainshirt',armorOpts:['chainshirt','studded'],desc:'A chain shirt or studded leather, light blades and a shortbow with 20 arrows. Quick and flexible.',picks:[['Two light swords','Cutlass and dagger']],fixed:['Shortbow'],ammo:['Arrows',20]},
 {k:'Marksman',art:'d:Deadeye',armor:'chainshirt',armorOpts:['chainshirt','studded'],desc:'A chain shirt or studded leather, a longbow or crossbow with 20 shots, and a dagger.',picks:[['Longbow','Light crossbow']],fixed:['Dagger'],ammo:['Arrows or bolts',20]},
 {k:'Artisan',art:'d:Inventor',armor:'breast',desc:'A breastplate you fitted yourself, a d8 weapon or shortbow, a second tool kit and 15 Crowns of supply credit.',picks:[['Rapier','Cutlass','Shortbow']],fixed:[],extra:[['Second tool kit',1],['Supply credit (Crowns)',15]]}];
const TOOLS=['Water vehicles','Navigator tools','Cartographer tools','Carpenter tools','Smith tools','Cook utensils','Herbalism kit','Medicine kit','Thieves’ tools','Leatherworker tools','Woodcarver tools','Musical instrument','Disguise kit','Siege weapons'];

function newDraft(){const d=blank();d.name='';d.home='';d.origin='';d.people='';d.abilities={STR:8,DEX:8,CON:8,INT:8,WIS:8,CHA:8};d.weapons=[];d.gear=[];
 d._b={step:0,method:'array',assign:{},pb:{STR:8,DEX:8,CON:8,INT:8,WIS:8,CHA:8},inc:'21',incA:'',incB:'',incC:'',kit:'',kpick:'',tool1:'',tool2:'',disc:'',dab:''};return d;}
function editDraft(c){const d=JSON.parse(JSON.stringify(c));const ad=c.people==='Human'&&c.giftChoice&&!isSkill(c.giftChoice)?c.giftChoice:'';
 const picks=[...split(c.tools),...split(c.languages).filter(x=>x!=='Common')].filter(x=>x!==ad).slice(0,2);const D0=c.disciplines[0];
 d._b={step:0,method:'current',cur:{...c.abilities},assign:{},pb:{STR:8,DEX:8,CON:8,INT:8,WIS:8,CHA:8},inc:'none',incA:'',incB:'',incC:'',kit:'',kpick:'',keepGear:true,tool1:picks[0]||'',tool2:picks[1]||'',orig:[...picks,ad].filter(Boolean),disc:D0?.name||'',dab:D0?.ability||'',extra:c.disciplines.slice(1,3).map(x=>{const X=discOf(x.name);const f=X?X.techniques.find(t=>t.rank===1&&t.r===0&&x.known.includes(t.name)):null;return {n:x.name,f:f?f.name:'',ab:x.ability||''};}),origDisc:c.disciplines.slice(0,3).map(x=>x.name),editId:c.id,stash:db.draft||null};
 d._b.step=Math.max(0,STEPS.slice(0,-1).findIndex((_,i)=>!stepDone(d,i)));return d;}
function openEditor(c,step){db.draft=editDraft(c);if(step!=null)db.draft._b.step=step;db.view='build';save();render();scrollTo(0,0);}
function mergeEdit(d){const b=d._b;const o=db.chars.find(x=>x.id===b.editId);const n=assemble(d);if(!o)return null;
 const keep=['id','level','hp','temp','hdSpent','death','exhaustion','conditions','learning','pending','godshard','ship','notes','portrait','ambition','flags','strain','burnout','reserve','resolve','giftUsed','acBonus','speedBonus','gmLog'];
 if(b.keepGear)keep.push('armor','shield','weapons','gear','coins');keep.forEach(k=>{if(o[k]!==undefined)n[k]=o[k];});
 const tl=[...split(n.tools),...split(o.tools).filter(x=>!b.orig.includes(x))];n.tools=[...new Set(tl)].join('; ');
 const lg=[...split(n.languages),...split(o.languages).filter(x=>!b.orig.includes(x))];n.languages=[...new Set(lg)].join('; ');
 if(n.disciplines.length){const nl=n.disciplines.map(x=>{const od=o.disciplines.find(y=>y.name===x.name);return od?{...od,ability:x.ability,known:[...new Set([...od.known,...x.known])]}:x;});o.disciplines.forEach(y=>{if(!nl.some(x=>x.name===y.name)&&!b.origDisc.includes(y.name))nl.push(y);});n.disciplines=nl;}else n.disciplines=o.disciplines;
 n.abilities=finalScores(d);if(n.hp==null||n.hp>hpMax(n))n.hp=hpMax(n);n.resolve=o.disciplines.length?Math.min(+o.resolve||0,rCap(n)):rCap(n);
 Object.assign(o,n);return o;}
function base(d){const b=d._b;if(b.method==='current')return {...b.cur};if(b.method==='array'){const o={};ABIL.forEach(a=>o[a]=+b.assign[a]||0);return o;}return {...b.pb};}
function incs(d){const b=d._b,o={STR:0,DEX:0,CON:0,INT:0,WIS:0,CHA:0};if(b.inc==='none')return o;if(b.inc==='21'){if(b.incA)o[b.incA]+=2;if(b.incB&&b.incB!==b.incA)o[b.incB]+=1;}else{[b.incA,b.incB,b.incC].filter((x,i,a)=>x&&a.indexOf(x)===i).forEach(x=>o[x]+=1);}return o;}
function finalScores(d){const bs=base(d),ic=incs(d),o={};ABIL.forEach(a=>o[a]=Math.min(20,(bs[a]||8)+ic[a]));return o;}
function pbSpent(d){return ABIL.reduce((s,a)=>s+PBCOST[d._b.pb[a]],0);}
function stepDone(d,i){const b=d._b;switch(STEPS[i][0]){
 case 'sea':return !!d.name.trim()&&!!d.home&&!!d.origin&&!!d.people&&((!people(d).options&&d.people!=='Human')||!!d.giftChoice);
 case 'abil':{if(b.method==='current')return true;const ok=b.method==='array'?ABIL.every(a=>b.assign[a]):pbSpent(d)<=27;const ic=b.inc==='21'?(b.incA&&b.incB&&b.incA!==b.incB):(new Set([b.incA,b.incB,b.incC].filter(Boolean)).size===3);return ok&&!!ic;}
 case 'train':{const n=Object.keys(d.skills).filter(k=>d.skills[k]).length;const need=4+humanExtra(d);const phys=d.saves.some(s=>['STR','DEX','CON'].includes(s)),ment=d.saves.some(s=>['INT','WIS','CHA'].includes(s));return (d._b.editId?n>=need:n===need)&&d.saves.length===2&&phys&&ment;}
 case 'disc':return !!b.disc&&(b.extra||[]).length===2;
 case 'equip':return (!!b.editId&&b.keepGear)||(!!b.kit&&!!b.kpick);
 default:return STEPS.slice(0,-1).every((_,j)=>stepDone(d,j));}}

function bPeople(d){return `<h3 class="bsec">Choose a people and a natural gift</h3><p class="note">Pick one profile and copy its size, speed, gift and choices. If your family has mixed ancestry, choose one complete profile. Your people give you neither extra ability points nor spells.</p>
 <div class="pgrid">${PEOPLES.map(p=>`<button class="pcard ${d.people===p.n?'on':''}" data-bp="${p.n}"><img src="${ART[p.n]}" alt="${p.n}" loading="lazy"><span><b>${p.n}</b><small>${p.gift}</small></span></button>`).join('')}</div>
 ${d.people?`<div class="detail"><img src="${ART[d.people]}" alt=""><div><h3>${esc(d.people)} <small>${esc(people(d).size)} · 30 ft · ${esc(people(d).life)}</small></h3><p><b>${esc(people(d).gift)}.</b> ${esc(people(d).text)}</p>
  ${people(d).options?`<div class="opts">${people(d).options.map(o=>`<button class="opt ${d.giftChoice===o?'on':''}" data-bgift="${esc(o)}"><b>${esc(o)}</b>${ADAPT[o]?`<small>${esc(ADAPT[o])}</small>`:''}</button>`).join('')}</div>`:''}
  ${d.people==='Human'?`<label class="fld"><span>Adaptable: one extra skill, tool or language</span>${giftSel(d.giftChoice,'id="bg-adapt" data-bgiftsel')}</label><p class="note">${isSkill(d.giftChoice)?'You’ll mark it with your other skills in step 3 (five in total).':d.giftChoice?'It’s added to your tools and languages automatically.':'Pick a skill to take five skills in step 3, or a tool or language to add it to your sheet.'}</p>`:''}</div></div>`:''}`;}

// The island behind a home choice ("Hollowstone (GM approval)" is Hollowstone); undefined for a home the player made up.
const islandOf=h=>ISLANDS.find(i=>i.n===String(h||'').replace(/ \(GM approval\)$/,''));
const islandImg=i=>`<img src="../assets/islands/${i.n.toLowerCase().replace(/ /g,'-')}.jpg" alt="" loading="lazy" onerror="this.remove()">`;
const islandDays=i=>i.days?`${i.days} day${i.days>1?'s':''} from Bellhaven`:'Home harbor';
const islandInfo=i=>`<h3>${esc(i.n)} <small>${esc(i.region)} · ${islandDays(i)} · page ${i.page}</small></h3><p><b>Capital:</b> ${esc(i.cap.replace(/^No capital\./,'None.'))}</p><p>${esc(i.text)}</p><p><b>What makes it special:</b> ${esc(i.special)}</p><p class="note">Also heard here: ${esc(i.lang)}.${i.gm?' Ask your GM before choosing this as your home.':''}</p>`;
function bHome(d){const o=ORIGINS.find(o=>o[0]===d.origin);return `<h3 class="bsec">Where you come from</h3><p class="note">Choose a home island, or talk it over with the GM. Islands marked “GM approval” need their okay first.</p>
 <h4>Home island</h4><div class="pgrid igrid">${HOMES.map(h=>{const i=islandOf(h);return `<button class="pcard ${d.home===h?'on':''}" data-bhome="${esc(h)}" aria-pressed="${d.home===h}">${islandImg(i)}<span><b>${esc(i.n)}</b><small>${esc(i.region)}${i.gm?' · GM approval':''}</small></span></button>${d.home===h?`<div class="detail island">${islandImg(i)}<div>${islandInfo(i)}</div></div>`:''}`;}).join('')}</div>
 ${d.home?'':'<p class="note">Tap an island to read about it.</p>'}
 <h4>Origin</h4><p class="note">Origins suggest skills and a tool to guide steps 2 and 3. They cost the usual choices and grant no extra benefits.</p><div class="ogrid">${ORIGINS.map(x=>`<button class="ocard ${d.origin===x[0]?'on':''}" data-borigin="${esc(x[0])}"><b>${esc(x[0])}</b><small>${esc(x[1])}</small><small>${esc(x[2])}</small></button>`).join('')}<button class="ocard ${d.origin==='Custom'?'on':''}" data-borigin="Custom"><b>Make your own</b><small>Any four skills, any tools</small></button></div>
 ${o?`<p class="note">We’ll highlight ${esc(o[1])} in step 3.</p>`:''}`;}

function bAbil(d){const b=d._b;const fs=finalScores(d);const used=Object.values(b.assign).map(Number);
 return `${bh(2,11,'What comes naturally?','Picture your sailor in a squall. Do they wrestle the tiller back into place, spot the break in the clouds or calm the crew? Put your best score where it fits that picture. Use 15, 14, 13, 12, 10 and 8 once each, then add 2 to one score and 1 to a different score, or 1 to three different scores. No score can exceed 20.')}
 ${b.editId?`<p class="note">Editing an existing sailor: keep the scores you have and adjust any that were entered wrong (1 to 20), or redo them from scratch.</p>`:''}<div class="seg">${[...(b.editId?[['current','Keep current scores']]:[]),['array','Six starting numbers'],['buy','Optional: spend 27 points']].map(([k,l])=>`<button class="${b.method===k?'on':''}" data-bmeth="${k}">${l}</button>`).join('')}</div>
 ${b.method==='current'?`<div class="agrid">${ABIL.map(a=>`<div class="acard"><span class="lbl">${ABNAME[a]}</span><div class="stepper"><button data-bcur="${a}" data-d="-1" aria-label="Lower ${a}">−</button><b>${b.cur[a]}</b><button data-bcur="${a}" data-d="1" aria-label="Raise ${a}">+</button></div><div class="fin"><span>${sg(mod(b.cur[a]))}</span></div></div>`).join('')}</div>`:''}<div ${b.method==='current'?'hidden':''}>${b.method==='buy'?`<p class="budget">Points spent <b class="${pbSpent(d)>27?'over':''}">${pbSpent(d)}</b> of 27</p>`:`<p class="budget">Use each of 15, 14, 13, 12, 10 and 8 once.</p>`}
 <div class="agrid">${ABIL.map(a=>`<div class="acard"><span class="lbl">${ABNAME[a]}</span><small class="adesc">${ABDESC[a]}</small>
  ${b.method==='array'?`<select data-bassign="${a}" aria-label="${a} score" id="ba-${a}"><option value="">—</option>${ARRAY.map(v=>`<option value="${v}" ${+b.assign[a]===v?'selected':''} ${used.includes(v)&&+b.assign[a]!==v?'disabled':''}>${v}</option>`).join('')}</select>`
  :`<div class="stepper"><button data-bpb="${a}" data-d="-1" aria-label="Lower ${a}">−</button><b>${b.pb[a]}</b><button data-bpb="${a}" data-d="1" aria-label="Raise ${a}">+</button></div>`}
  <div class="fin"><b>${fs[a]}</b><span>${sg(mod(fs[a]))}</span></div>${incs(d)[a]?`<small class="inc">+${incs(d)[a]} increase</small>`:''}</div>`).join('')}</div>
 <h3>Ability increase</h3><div class="seg">${[['21','+2 and +1'],['111','+1 to three']].map(([k,l])=>`<button class="${b.inc===k?'on':''}" data-binc="${k}">${l}</button>`).join('')}</div>
 <div class="fields">${(b.inc==='21'?[['incA','+2 to'],['incB','+1 to']]:[['incA','+1 to'],['incB','+1 to'],['incC','+1 to']]).map(([k,l])=>fld(l,`<select data-binc2="${k}" id="bi-${k}"><option value="">Choose…</option>${ABIL.map(a=>`<option ${b[k]===a?'selected':''}>${a}</option>`).join('')}</select>`)).join('')}</div>
 </div><p class="note">The big number is your score. The small one is its modifier, the number you usually add to a roll. Your first discipline uses one ability (for example DEX for Deadeye, WIS for Medicine), and Constitution adds to everyone’s HP.</p>
 ${mara('Mara starts with 15, 14, 13, 10, 12, 8 (STR, DEX, CON, INT, WIS, CHA). She adds 2 to Strength and 1 to Constitution. Her final modifiers are +3, +2, +2, +0, +1 and −1.')}`;}

function bTrain(d){const o=ORIGINS.find(o=>o[0]===d.origin);const sug=o?o[1].split(', '):[];const need=4+humanExtra(d);const n=Object.keys(d.skills).filter(k=>d.skills[k]).length;const fs=finalScores(d);
 return `${bh(3,12,'What have you practiced?',`Your proficiency bonus starts at +2. Mark ${need} skills${d.people==='Human'&&humanExtra(d)?' (four, plus your Adaptable skill)':''}, two saving throws (one of Strength, Dexterity or Constitution and one of Intelligence, Wisdom or Charisma) and two tools or languages. You already speak Common and are trained with simple and martial weapons, light and medium armor, and shields.`)}
 
 <h3>Skills <small>${n} of ${need}</small></h3><div class="sgrid">${SKILLS.map(s=>{const on=!!d.skills[s[0]];const b=mod(fs[s[1]])+(on?2:0);return `<button class="scard ${on?'on':''} ${sug.includes(s[0])?'sug':''}" data-bskill="${esc(s[0])}" ${!on&&n>=need&&!d._b.editId?'disabled':''}><b>${esc(s[0])}</b><small>${s[1]}${sug.includes(s[0])?' · origin pick':''}</small><span>${sg(b)}</span></button>`}).join('')}</div>
 <h3>Saving throws <small>${d.saves.length} of 2</small></h3><div class="chips">${ABIL.map(a=>{const on=d.saves.includes(a);const grp=['STR','DEX','CON'].includes(a)?['STR','DEX','CON']:['INT','WIS','CHA'];const taken=d.saves.some(s=>grp.includes(s)&&s!==a);return `<button class="chip ${on?'on':''}" data-bsave="${a}" ${!on&&taken?'disabled':''}>${ABNAME[a]} ${sg(mod(fs[a])+(on?2:0))}</button>`}).join('')}</div>
 <h3>Tools and languages <small>pick two, in any mix</small></h3><div class="fields">${['tool1','tool2'].map((k,i)=>{const v=d._b[k];const other=d._b[k+'o'];const known=!v||TOOLLIST.includes(v)||LANGLIST.includes(v);return fld(`Choice ${i+1}`,`<select data-btool="${k}" id="bt-${k}"><option value="">Choose…</option><optgroup label="Tools">${TOOLLIST.map(t=>`<option ${v===t?'selected':''}>${esc(t)}</option>`).join('')}</optgroup><optgroup label="Languages (you already speak Common)">${LANGLIST.map(t=>`<option value="${esc(t)}" ${v===t?'selected':''}>${esc(optLab(t))}</option>`).join('')}</optgroup><option value="__other" ${(!known||other)?'selected':''}>Other (type your own)…</option></select>${(!known||other)?`<input data-btoolo="${k}" id="bto-${k}" value="${esc(known?'':v)}" placeholder="Type a tool or language" style="margin-top:6px">`:''}`)}).join('')}</div>${o?`<p class="note">Your origin suggests ${esc(o[2])}.</p>`:''}
 ${mara('Mara chooses Athletics, Acrobatics, Perception and Intimidation, and Adaptable gives her History. Strength +3 plus training +2 means she writes +5 beside Athletics. Her saves are Strength (+5) and Wisdom (+3). She takes water vehicles and carpentry.')}`;}

function bDisc(d){const b=d._b;const D=discOf(b.disc);const fs=finalScores(d);
 return `${bh(4,13,'Pick your three disciplines','Think about what you want to do when trouble starts. Choose three disciplines and take all four Initiate techniques in each, twelve techniques in all. They share one pool of 4 Resolve, the energy you spend on trained techniques. You can learn more disciplines later, one session at a time.')}
 <h3 class="bsec">First discipline <small>all four Initiate techniques</small></h3><div class="dgrid">${DISC.map(x=>`<button class="dcard ${b.disc===x.name?'on':''}" data-bdisc="${esc(x.name)}">${emblem(x.name)}<b>${esc(x.name)}</b><small class="tagl">${esc(x.tag)}</small><small>${esc(x.ability)} · page ${x.page}</small></button>`).join('')}</div>
 ${D?`${ART['d:'+D.name]?`<div class="dban" style="background-image:linear-gradient(90deg,rgb(var(--veil)/.933) 25%,rgb(var(--veil)/.133)),url(${ART['d:'+D.name]})"><span>${esc(D.tag)}</span><small>Player Handbook page ${D.page}</small></div>`:''}<div class="detail disc-d">${emblem(D.name,'emb big')}<div><h3>${esc(D.name)}</h3><p>${esc(D.intro||D.blurb)}</p>
  ${D.abilityOptions.length>1?`<div class="seg">${D.abilityOptions.map(a=>`<button class="${(b.dab||D.abilityOptions[0])===a?'on':''}" data-bdab="${a}">${ABNAME[a]} ${sg(mod(fs[a]))}</button>`).join('')}</div>`:''}
  <p class="note">${D.abilityOptions.length>1?'Choose the ability now and keep it for later rolls. ':''}Your technique save DC will be ${8+2+mod(fs[b.dab||D.abilityOptions[0]])} (8 + proficiency 2 + ability modifier).</p>
  <div class="techs">${D.techniques.filter(t=>t.rank===1).map(t=>`<details class="tech known"><summary><span class="tn">${esc(t.name)}</span><span class="tc">${t.r?t.r+' R':'free'}</span></summary><p class="meta">${esc(t.cost)}</p><p>${esc(t.text)}</p></details>`).join('')}</div></div></div>`:''}
 ${D?extraPick(d,fs):''}
 ${mara('Mara chooses Blade Mastery and Strength. She writes Edge Inspection, Measured Footwork, Precision Cut and Flowing Guard, and can already use all four. Her two other disciplines add four techniques each.')}`;}
function extraPick(d,fs){const b=d._b;b.extra=b.extra||[];const ex=b.extra;
 return `<h3 class="bsec">Two more disciplines <small>${ex.length} of 2 chosen · all four Initiate techniques each</small></h3>
 <div class="dgrid sm">${DISC.filter(x=>x.name!==b.disc).map(x=>{const on=ex.some(e=>e.n===x.name);return `<button class="dcard ${on?'on':''}" data-bex="${esc(x.name)}" ${!on&&ex.length>=2?'disabled':''}>${emblem(x.name)}<b>${esc(x.name)}</b><small class="tagl">${esc(x.tag)}</small></button>`}).join('')}</div>
 ${ex.map((e,i)=>{const X=discOf(e.n);if(!X)return'';const fu=X.techniques.filter(t=>t.rank===1&&t.r===0);return `<div class="detail exd">${emblem(X.name,'emb big')}<div><h3>${esc(X.name)} <small>Initiate techniques</small></h3>
  ${X.abilityOptions.length>1?`<div class="seg">${X.abilityOptions.map(a=>`<button class="${(e.ab||X.abilityOptions[0])===a?'on':''}" data-bexab="${i}" data-a="${a}">${ABNAME[a]} ${sg(mod(fs[a]))}</button>`).join('')}</div>`:''}
  <div class="techs">${X.techniques.filter(t=>t.rank===1).map(t=>`<details class="tech known"><summary><span class="tn">${esc(t.name)}</span><span class="tc">${t.r?t.r+' R':'free'}</span></summary><p class="meta">${esc(t.cost)}</p><p>${esc(t.text)}</p></details>`).join('')}</div></div></div>`}).join('')}`;}

function bEquip(d){const b=d._b;const K=KITS.find(k=>k.k===b.kit);
 return `${bh(5,14,'Pack for the voyage','Every sailor starts with 50 Crowns and one kit. Pick a kit for the way you imagine fighting or helping the crew. Everyone also gets clothes, a pack, a bedroll, a waterskin, three days of rations, 50 feet of rope, a tinderbox and a kit for one tool you’re trained to use (or a healer’s kit instead).')}
 ${b.editId?`<label class="chk"><input type="checkbox" data-bkeep ${b.keepGear?'checked':''}> Keep my current gear, weapons, armor and money</label>`:''}<div class="kgrid" ${b.editId&&b.keepGear?'hidden':''}>${KITS.map(k=>`<button class="kcard ${b.kit===k.k?'on':''}" data-bkit="${k.k}"><img src="${ART[k.art]}" alt="" loading="lazy"><span><b>${k.k}</b><small>${esc(k.desc)}</small></span></button>`).join('')}</div>
 ${K&&K.armorOpts?`<h3>${K.k}: choose your armor</h3><div class="chips">${K.armorOpts.map(k=>{const dx=mod(finalScores(d).DEX);const on=(b.karmor||bestArmor({abilities:finalScores(d)},K))===k;return `<button class="chip ${on?'on':''}" data-barmor="${k}">${esc(ARMOR[k][0])} · AC ${armorAC(dx,k)}${ARMOR[k][3]?' · Stealth disadvantage':''}</button>`}).join('')}</div><p class="note">AC shown with your Dexterity. The better option is picked for you unless you choose.</p>`:K?`<p class="note">${esc(ARMOR[K.armor][0])}: AC ${armorAC(mod(finalScores(d).DEX),K.armor)+(K.shield?2:0)}${K.shield?' with the shield':''}.</p>`:''}
 ${K?`<h3>${K.k}: choose your weapon</h3><div class="chips">${K.picks[0].map(p=>`<button class="chip ${b.kpick===p?'on':''}" data-bpick="${esc(p)}">${esc(p)}</button>`).join('')}</div>`:''}
 <p class="note">Heavy armor takes a later learning choice. There are no separate weapon mastery bonuses; weapons use the properties on page 55.</p>${mara('Mara takes the Deckhand kit with a longsword and packs carpenter’s tools. With her shield in one hand and sword in the other, she’ll have to free a hand to grab a rope.')}`;}

function bSea(d){return `${bh(1,10,'Why go to sea?','Start with someone you care about. Give your sailor a name, a home and a trade. Who would come looking if you didn’t return? Tell another player why you want their sailor beside you.')}
 ${mara('Mara Tideward can still mend a net in the dark. The family who taught her has lost two boats this season. She’s taken a berth on a larger ship to find out why.')}
 <div class="fields">${fld('Character name',inp('name',d.name,{ph:'What do people call you?'}))}${fld('Player',inp('player',d.player))}${fld('Trade',inp('occupation',d.occupation,{ph:'Net mender, cook, cartographer…'}))}${fld('Crew role',sel('crewRole',d.crewRole,[['','Decide later'],...ROLES]))}</div>
 <h3 class="bsec">Dreams worth chasing</h3><p class="note">Any of these can change after a meaningful turning point. Mara wants to find a missing boat, keep her family safe and become a blade master.</p>
 <div class="fields3">${storyQs(d,DREAMS)}</div>
 ${bHome(d)}${bPeople(d)}`;}
function assemble(d){const c=JSON.parse(JSON.stringify(d));const b=c._b;delete c._b;
 c.abilities=finalScores(d);c.level=3;{const ch=[b.tool1,b.tool2].filter(Boolean);if(c.people==='Human'&&c.giftChoice&&!isSkill(c.giftChoice))ch.push(c.giftChoice);c.tools=ch.filter(x=>!LANGLIST.includes(x)).join('; ');c.languages=['Common',...ch.filter(x=>LANGLIST.includes(x))].join('; ');}
 const D=discOf(b.disc);if(D)c.disciplines=[{name:D.name,ability:b.dab||D.abilityOptions[0],rank:1,known:D.techniques.filter(t=>t.rank===1).map(t=>t.name)},...(b.extra||[]).filter(e=>discOf(e.n)).map(e=>{const X=discOf(e.n);return {name:X.name,ability:e.ab||X.abilityOptions[0],rank:1,known:X.techniques.filter(t=>t.rank===1).map(t=>t.name)};})];
 if(c.people==='Human'){const extra=Object.keys(c.skills).find(k=>c.skills[k]&&!(ORIGINS.find(o=>o[0]===c.origin)||['',''])[1].includes(k));}
 const K=KITS.find(k=>k.k===b.kit);const W=n=>{const w=WEAPONS.find(w=>w[0]===n);return {name:w[0],die:w[1],type:w[2],ability:w[3],props:w[4],bonus:0};};
 if(K){c.armor=K.armor;c.shield=!!K.shield;c.weapons=[];const p=b.kpick;
  if(p==='Two light swords')c.weapons.push(W('Light sword'),W('Light sword'));else if(p==='Cutlass and dagger')c.weapons.push(W('Cutlass'),W('Dagger'));else c.weapons.push(W(p));
  K.fixed.forEach(f=>c.weapons.push(W(f)));
  const tl=split(c.tools);c.gear=ESSENTIALS.map(([n,q])=>({item:n,qty:q,uses:'',loc:'Pack'}));c.gear.push({item:tl[0]?toolItem(tl[0]):'Healer kit',qty:1,uses:tl[0]?'':'10',loc:'Pack'});
  if(K.ammo)c.gear.push({item:K.ammo[0]==='Arrows or bolts'?(p==='Light crossbow'?'Crossbow bolts':'Arrows'):K.ammo[0],qty:K.ammo[1],uses:'',loc:'Quiver'});if(K.ammo)c.gear.push({item:'Quiver',qty:1,uses:'',loc:'Belt'});
  (K.extra||[]).forEach(e=>c.gear.push({item:e[0]==='Second tool kit'?(tl[1]?toolItem(tl[1]):'Second tool kit (your choice)'):e[0],qty:e[1],uses:'',loc:e[0].startsWith('Supply')?'—':'Pack'}));
  if(K.armorOpts)c.armor=b.karmor&&K.armorOpts.includes(b.karmor)?b.karmor:bestArmor(c,K);}
 c.coins={star:0,crown:50,sail:0,shell:0};c.hp=null;c.resolve=4;c.name=c.name.trim()||'Unnamed sailor';c.id=uid();
 if(c.origin==='Custom')c.origin='Custom';return c;}

function bReview(d){const c=assemble(d);const p=people(c);const ok=STEPS.slice(0,-1).map((s,i)=>[s[1],stepDone(d,i),i]);
 return `${bh(6,15,'Finish your sheet','Here are the numbers you’ll reach for most often. The sheet works them out for you: check them over, answer the questions from Before the Horizon (page 106), and you’re ready for Session One. You can change anything later.')}
 ${ok.some(x=>!x[1])?`<div class="warnbox">Still to finish: ${ok.filter(x=>!x[1]).map(x=>`<button class="linkish" data-bgo="${x[2]}">${x[0]}</button>`).join(', ')}</div>`:''}
 <div class="review"><img src="${ART[c.people]||ART.hero}" alt=""><div>
 <h3>${esc(c.name)}</h3><p>${esc(c.people)} · ${esc(p.gift)}${c.giftChoice?` (${esc(c.giftChoice)})`:''} · ${esc(c.home||'—')} · ${esc(c.origin||'—')}</p>
 <div class="rv">${[['HP',hpMax(c)],['AC',ac(c)],['Speed',speed(c)+' ft'],['Initiative',sg(M(c,'DEX'))],['Resolve',4],['Hit Dice','3d10']].map(x=>`<div><span class="lbl">${x[0]}</span><b>${x[1]}</b></div>`).join('')}</div>
 <div class="rv">${ABIL.map(a=>`<div><span class="lbl">${a}</span><b>${c.abilities[a]}</b><small>${sg(M(c,a))}</small></div>`).join('')}</div>
 <p><b>Skills:</b> ${esc(Object.keys(c.skills).filter(k=>c.skills[k]).join(', ')||'—')}. <b>Saves:</b> ${esc(c.saves.join(', ')||'—')}. <b>Tools:</b> ${esc(c.tools||'—')}.</p>
 <p><b>Disciplines:</b> ${esc(c.disciplines[0]?.name||'—')}${c.disciplines[0]?` (${c.disciplines[0].ability}, DC ${8+2+M(c,c.disciplines[0].ability)}): ${esc(c.disciplines[0].known.join(', '))}`:''}${c.disciplines.slice(1).map(x=>`; ${esc(x.name)}: ${esc(x.known.join(', '))}`).join('')}.</p>
 <p><b>Gear:</b> ${esc(c.weapons.map(w=>w.name).join(', ')||'—')}; ${esc(ARMOR[c.armor][0])}${c.shield?', shield':''}; 50 Crowns.</p>
 ${c.story.dream1?`<p><b>First Dream:</b> ${esc(c.story.dream1)}</p>`:''}</div></div>
 <h3 class="bsec">Before the Horizon</h3>
 <p class="note">All of these are optional. The first four come from the choices you’ve made; go back a step to change one.${PEOPLEQ[d.people]?'':' Your people have a question of their own, which appears here once you choose them.'}</p>
 ${horizonWho(c)}<div class="qgrid">${horizonQs(d)}</div>
 ${mara('With Constitution +2, Mara starts with 12 HP and adds 8 twice, so she writes 28 for both current and maximum HP. Scale mail (14 + 2 Dexterity) and a shield give her AC 18. Her save DC is 8 + 2 + 3, or 13.')}
 <button class="primary huge" data-bfinish ${ok.some(x=>!x[1])?'disabled':''}>${d._b.editId?'Save changes to '+esc(c.name):'Create '+esc(c.name)}</button>`;}

function renderBuilder(app){const d=db.draft;const b=d._b;if(b.step>LAST)b.step=LAST;const i=b.step;
 const fs=finalScores(d);
 app.innerHTML=`<section class="bbanner" style="background-image:linear-gradient(90deg,rgb(var(--veil)/.949) 30%,rgb(var(--veil)/.333)),url(${ART.crowd})"><div><span class="kick">${b.editId?'Editing your sailor':'Character builder'}</span><h1>${esc(d.name||'A new sailor')}</h1><p>${esc([d.people,d.home,discOf(b.disc)?.name].filter(Boolean).join(' · ')||'Step by step, about ten minutes')}</p></div><button class="ghost" data-bexit>Save and exit</button></section>
 <div class="builder"><nav class="steps" aria-label="Builder steps">${STEPS.map((s,j)=>`<button class="${j===i?'on':''} ${stepDone(d,j)?'done':''}" data-bgo="${j}"><i>${stepDone(d,j)&&j<LAST?'✓':j+1}</i>${s[1]}</button>`).join('')}</nav>
 <section class="bmain card">${[bSea,bAbil,bTrain,bDisc,bEquip,bReview][i](d)}
 <div class="bnav"><button data-bstep="-1" ${i===0?'disabled':''}>Back</button><span>Step ${i+1} of ${STEPS.length}</span>${i<LAST?`<button class="primary" data-bstep="1">${stepDone(d,i)?'Next':'Skip for now'}</button>`:''}</div></section>
 <aside class="bside card">${d.people?`<img src="${ART[d.people]}" alt="">`:`<div class="ph">${emblem(b.disc||'Command','emb big')}</div>`}<h3>${esc(d.name||'Unnamed')}</h3><p>${esc(d.people||'People not chosen')}${d.giftChoice?' · '+esc(d.giftChoice):''}</p>
 <div class="mini">${ABIL.map(a=>`<div><span>${a}</span><b>${fs[a]}</b></div>`).join('')}</div>
 ${[b.disc,...(b.extra||[]).map(e=>e.n)].filter(Boolean).map(n=>`<p class="dline">${emblem(n,'emb sm')} ${esc(n)}</p>`).join('')}${b.kit?`<p>${esc(b.kit)} kit${b.kpick?' · '+esc(b.kpick):''}</p>`:''}</aside></div>`;
 drawLog();}

function bclick(e){const t=e.target.closest('button');if(!t||db.view!=='build')return false;const d=db.draft,b=d._b,x=t.dataset;let hit=true;
 if(x.bp){if(d.people!==x.bp){d.people=x.bp;d.giftChoice='';}}
 else if(x.bgift)d.giftChoice=x.bgift;
 else if(x.bhome)d.home=x.bhome;else if(x.borigin)d.origin=x.borigin;
 else if(x.bmeth)b.method=x.bmeth;
 else if(x.bpb){const v=b.pb[x.bpb]+ +x.d;if(v>=8&&v<=15)b.pb[x.bpb]=v;}
 else if(x.binc){b.inc=x.binc;b.incA=b.incB=b.incC='';}
 else if(x.bskill){d.skills[x.bskill]=d.skills[x.bskill]?0:1;if(!d.skills[x.bskill])delete d.skills[x.bskill];}
 else if(x.bsave){d.saves=d.saves.includes(x.bsave)?d.saves.filter(s=>s!==x.bsave):[...d.saves,x.bsave];}
 else if(x.bdisc){b.disc=x.bdisc;b.dab='';b.extra=(b.extra||[]).filter(e=>e.n!==x.bdisc);}else if(x.bdab)b.dab=x.bdab;
 else if(x.bex){b.extra=b.extra||[];const i=b.extra.findIndex(e=>e.n===x.bex);if(i>=0)b.extra.splice(i,1);else if(b.extra.length<2)b.extra.push({n:x.bex,f:'',ab:''});}
 else if(x.bexf!=null){b.extra[+x.bexf].f=x.t;}else if(x.bexab!=null){b.extra[+x.bexab].ab=x.a;}
 else if(x.bkit){if(b.kit!==x.bkit){b.kit=x.bkit;b.kpick='';b.karmor='';}}else if(x.barmor)b.karmor=x.barmor;else if(x.bpick)b.kpick=x.bpick;
 else if(x.bgo!=null){b.step=+x.bgo;scrollTo({top:0,behavior:'smooth'});}
 else if(x.bstep){b.step=Math.max(0,Math.min(LAST,b.step+ +x.bstep));scrollTo({top:0,behavior:'smooth'});}
 else if(x.bexit!=null){if(b.editId){db.draft=b.stash;}db.view='sheet';}
 else if(x.bcur){const v=b.cur[x.bcur]+ +x.d;if(v>=1&&v<=20)b.cur[x.bcur]=v;}
 else if(x.bfinish!=null&&b.editId){const o=mergeEdit(d);db.draft=b.stash;db.view='sheet';if(o){db.cur=o.id;push(o.name,'✓','changes saved');}scrollTo(0,0);}
 else if(x.bfinish!=null){const c=assemble(d);db.chars.push(c);db.cur=c.id;db.draft=null;c._fresh=true;db.view='sheet';db.tab='play';location.hash='play';push(c.name,'⚓','joins the crew');scrollTo(0,0);}
 else hit=false;
 if(hit){save();render();}return hit;}
function bchange(e){const t=e.target;if(db.view!=='build')return false;const b=db.draft._b;
 if(t.dataset.bkeep!=null){b.keepGear=t.checked;}else if(t.dataset.bgiftsel!=null){db.draft.giftChoice=t.value;}else if(t.dataset.bassign){b.assign[t.dataset.bassign]=t.value;}else if(t.dataset.binc2){b[t.dataset.binc2]=t.value;}else if(t.dataset.btool){const k=t.dataset.btool;if(t.value==='__other'){b[k]='';b[k+'o']=1;}else{b[k]=t.value;b[k+'o']=0;}}else if(t.dataset.btoolo){b[t.dataset.btoolo]=t.value;save();return true;}else return false;save();render();return true;}

/*CLOUD*/
// Figures need an account, so the copy without accounts has no button for them.
function CLOUDFIG(){return typeof cloud!=='undefined'&&cloud.on;}
cloudBoot();load();db.chars.forEach(norm);if(!db.chars.find(c=>c.id===db.cur))db.cur=db.chars[0]?.id||null;
const h=location.hash.slice(1);if(TABS.some(t=>t[0]===h))db.tab=h;
addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(TABS.some(t=>t[0]===h)&&h!==db.tab){db.tab=h;render();}});
const start=d=>{if(d&&d.chars&&d.chars.length&&!db.chars.length)db=Object.assign(db,d);
 if(EMBED)document.documentElement.classList.add('embed');
 const th=location.hash.slice(1);if(TABS.some(t=>t[0]===th))db.tab=th;
 if(PCHAR&&db.chars.some(c=>c.id===PCHAR)){db.cur=PCHAR;db.view=null;}
 if(QS.get('new')==='1'&&db.view!=='build'){db.draft=newDraft();db.view='build';}
 const bc=document.getElementById('bcamp');if(bc){bc.hidden=!window.supabase||window.claude;if(CAMP)bc.href='../campaigns/#/c/'+encodeURIComponent(CAMP)+'/character';}
 render();cbtn();};
window.claude?.hot?.ready?window.claude.hot.ready(start):start(window.claude?.hot?.data);
}
