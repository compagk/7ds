// ---------- accounts & cloud saves (Supabase) ----------
const SB_URL=window.SEVENDS_CONFIG?.url||'https://dbsnltzoqgzkfahnxjcr.supabase.co',SB_KEY=window.SEVENDS_CONFIG?.key||'sb_publishable_o7ub4Zu_nK86y5ehW3fhTg_I-lYuSkx';
const SB_TOKEN='sb-'+new URL(SB_URL).hostname.split('.')[0]+'-auth-token';
const GUEST_KEY=KEY;
const cloud={on:!window.claude&&!!window.supabase,sb:null,user:null,state:'off',synced:{},pushT:null,pullT:null,pushes:0,busy:false,again:false};
const hsh=s=>{let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return h.toString(36)+':'+s.length;};
// The database hands objects back with their keys in another order, so everything is compared with sorted keys.
// Without this the sheet takes its own save for a change made elsewhere.
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const cjson=c=>JSON.stringify(canon(c));
const same=(a,b)=>cjson(a)===cjson(b);
// Puts new contents into the character that is already open, so that dialogs and fields holding it keep working.
function into(c,n){if(c!==n){for(const k in c)if(!(k in n))delete c[k];Object.assign(c,n);}return c;}
// Three-way merge, field by field and inside groups such as the story answers: keep what this device changed since the last sync, take everything else from the server
// (for example hit points or rewards changed by the Dungeon Master).
function baseOf(id){try{return (JSON.parse(localStorage.getItem(KEY+'-base')||'{}'))[id]||null;}catch(e){return null;}}
function setBase(id,data){try{const b=JSON.parse(localStorage.getItem(KEY+'-base')||'{}');if(data==null)delete b[id];else b[id]=data;localStorage.setItem(KEY+'-base',JSON.stringify(b));}catch(e){}}
const isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
function merge3(base,loc,rem){if(!base)return rem;const out={};const keys=new Set([...Object.keys(loc),...Object.keys(rem)]);
 for(const k of keys)out[k]=same(loc[k],base[k])?(k in rem?rem[k]:loc[k]):isObj(loc[k])&&isObj(rem[k])&&isObj(base[k])?merge3(base[k],loc[k],rem[k]):loc[k];return out;}
function cloudBoot(){if(!cloud.on)return;try{const t=JSON.parse(localStorage.getItem(SB_TOKEN)||'null');const id=t?.user?.id;if(id){cloud.user=t.user;KEY='7ds-cloud-'+id;}}catch(e){}
 try{cloud.sb=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});}catch(e){cloud.on=false;return;}
 const sm=JSON.parse(localStorage.getItem(KEY+'-synced')||'{}');cloud.synced=sm;
 cloud.sb.auth.onAuthStateChange((ev,ses)=>{setTimeout(()=>authChanged(ev,ses),0);});}
function cbtn(){const bk=$('#bbook');if(bk)bk.hidden=!window.supabase;const b=$('#bacct');if(!b)return;if(!cloud.on){b.hidden=true;return;}b.hidden=false;
 const lab={off:'Sign in',saving:'☁ Saving…',saved:'☁ Saved',offline:'☁ Offline',error:'☁ Not saved'}[cloud.user?cloud.state:'off']||'Account';b.textContent=cloud.user?lab:'Sign in';b.title=cloud.user?('Signed in as '+cloud.user.email):'Sign in to keep your sailors on every device';}
function setState(s){cloud.state=s;cbtn();}
function switchStore(key){clearTimeout(saveT);try{localStorage.setItem(KEY,JSON.stringify(db));localStorage.setItem(KEY+'-synced',JSON.stringify(cloud.synced));}catch(e){}
 KEY=key;db={chars:[],cur:null,tab:db.tab||'play',mode:'n'};load();db.chars.forEach(norm);cloud.synced=JSON.parse(localStorage.getItem(KEY+'-synced')||'{}');if(!db.chars.find(c=>c.id===db.cur))db.cur=db.chars[0]?.id||null;if(db.view==='build'&&!db.draft)db.view=null;}
async function authChanged(ev,ses){const u=ses?.user||null;
 if(ev==='PASSWORD_RECOVERY'){acctDialog('newpw');}
 if(u&&(!cloud.user||cloud.user.id!==u.id||KEY===GUEST_KEY)){cloud.user=u;switchStore('7ds-cloud-'+u.id);render();await cpull(true);}
 else if(u){cloud.user=u;if(ev==='INITIAL_SESSION'||ev==='SIGNED_IN')await cpull(false);}
 else if(!u&&cloud.user){cloud.user=null;const old=KEY;switchStore(GUEST_KEY);if(old!==GUEST_KEY){localStorage.removeItem(old);localStorage.removeItem(old+'-synced');localStorage.removeItem(old+'-gone');}render();}
 if(u)cloudLive();cbtn();}
// Characters deleted here and not yet in the account (offline, say). Only these are ever deleted there: a character that
// is missing on this device for any other reason comes back from the account instead.
function goneIds(){try{return JSON.parse(localStorage.getItem(KEY+'-gone')||'[]');}catch(e){return [];}}
function setGone(l){try{if(l.length)localStorage.setItem(KEY+'-gone',JSON.stringify(l));else localStorage.removeItem(KEY+'-gone');}catch(e){}}
function saveSynced(){try{localStorage.setItem(KEY+'-synced',JSON.stringify(cloud.synced));}catch(e){}}
async function cpull(first){if(!cloud.user)return;setState('saving');const n=cloud.pushes,was=cjson(db.chars),cur=db.cur;
 const {data,error}=await cloud.sb.from('characters').select('id,data,updated_at').eq('owner',cloud.user.id).is('data->>system',null);
 if(error){setState(navigator.onLine?'error':'offline');return;}
 // A save ran while this was loading, so the answer may be older than what is on screen: ask again.
 if(cloud.busy||n!==cloud.pushes){clearTimeout(cloud.pullT);cloud.pullT=setTimeout(()=>cpull(first),400);return;}
 const dropping=goneIds(),remote=new Map(data.filter(r=>!dropping.includes(r.id)).map(r=>[r.id,r.data]));const out=[];const toPush=[];
 for(const [id,rd] of remote){const loc=db.chars.find(c=>c.id===id);const rh=hsh(cjson(rd));
  if(loc){const lh=hsh(cjson(loc));const localEdited=lh!==cloud.synced[id];const remoteSame=rh===cloud.synced[id];
   if(localEdited&&remoteSame){out.push(loc);toPush.push(id);}
   else if(localEdited){const mg=norm(merge3(baseOf(id),JSON.parse(cjson(loc)),rd));cloud.synced[id]=rh;setBase(id,rd);if(!same(mg,rd))toPush.push(id);out.push(into(loc,mg));}
   else{cloud.synced[id]=rh;setBase(id,rd);out.push(rh===lh?loc:into(loc,norm(JSON.parse(cjson(rd)))));}}
  else{out.push(norm(rd));cloud.synced[id]=rh;setBase(id,rd);}}
 for(const loc of db.chars){if(remote.has(loc.id))continue;if(cloud.synced[loc.id]){delete cloud.synced[loc.id];continue;}out.push(loc);toPush.push(loc.id);}
 const order=new Map(db.chars.map((c,i)=>[c.id,i]));out.sort((a,b)=>(order.get(a.id)??1e9)-(order.get(b.id)??1e9));
 const keepDraft=db.view==='build';db.chars=out;if(typeof PCHAR!=='undefined'&&PCHAR&&first&&db.chars.some(c=>c.id===PCHAR))db.cur=PCHAR;if(!db.chars.find(c=>c.id===db.cur))db.cur=db.chars[0]?.id||null;saveSynced();
 try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}if(!keepDraft&&(first||cur!==db.cur||was!==cjson(db.chars)))redraw();
 setState('saved');if(toPush.length||dropping.length)await cpush();
 if(first)offerGuest();}
function guestChars(){try{const s=JSON.parse(localStorage.getItem(GUEST_KEY)||'null');return (s&&s.chars)||[];}catch(e){return [];}}
function offerGuest(){const g=guestChars().filter(c=>!db.chars.some(x=>x.id===c.id));if(!g.length||!cloud.user)return;
 const seen=JSON.parse(localStorage.getItem('7ds-guest-offered')||'[]');if(seen.includes(cloud.user.id))return;
 localStorage.setItem('7ds-guest-offered',JSON.stringify([...seen,cloud.user.id]));
 ask(`This device has ${g.length} sailor${g.length>1?'s':''} saved without an account (${g.map(c=>c.name||'Unnamed').join(', ')}). Add ${g.length>1?'them':'it'} to your account?`,()=>uploadGuest());}
async function uploadGuest(){const g=guestChars().filter(c=>!db.chars.some(x=>x.id===c.id));g.forEach(c=>{norm(c);db.chars.push(c);});if(g.length){db.cur=g[0].id;save();render();}
 await cpush();if(cloud.state==='saved'){try{const s=JSON.parse(localStorage.getItem(GUEST_KEY)||'null');if(s){s.chars=s.chars.filter(c=>!g.some(x=>x.id===c.id));s.cur=null;localStorage.setItem(GUEST_KEY,JSON.stringify(s));}}catch(e){}}}
function cloudDirty(){if(!cloud.user)return;clearTimeout(cloud.pushT);setState('saving');cloud.pushT=setTimeout(cpush,1200);}
async function cpush(){if(!cloud.user)return;if(cloud.busy){cloud.again=true;return;}cloud.busy=true;cloud.again=false;cloud.pushes++;setState('saving');
 try{const rows=[];const hs={};for(const c of db.chars){const j=cjson(c);const h=hsh(j);if(cloud.synced[c.id]!==h){rows.push({owner:cloud.user.id,id:c.id,name:c.name||'',data:JSON.parse(j),updated_at:new Date().toISOString()});hs[c.id]=h;}}
  const gone=goneIds();
  if(rows.length){const {data:cur,error:e0}=await cloud.sb.from('characters').select('id,data').eq('owner',cloud.user.id).in('id',rows.map(r=>r.id));if(e0)throw e0;
   // Deleted on another device since: leave it out here, and the next load takes it off this one.
   const lost=rows.filter(r=>cloud.synced[r.id]&&!cur.some(x=>x.id===r.id));if(lost.length){for(const r of lost){rows.splice(rows.indexOf(r),1);delete hs[r.id];}clearTimeout(cloud.pullT);cloud.pullT=setTimeout(()=>cpull(false),50);}
   let merged=false;for(const r of rows){const rem=cur.find(x=>x.id===r.id);if(rem&&cloud.synced[r.id]&&hsh(cjson(rem.data))!==cloud.synced[r.id]){const c=db.chars.find(c=>c.id===r.id);const mg=norm(merge3(baseOf(r.id),JSON.parse(cjson(c||r.data)),rem.data));r.data=JSON.parse(cjson(mg));r.name=mg.name||'';hs[r.id]=hsh(cjson(mg));if(c)into(c,mg);merged=true;}}
   if(rows.length){const {error}=await cloud.sb.from('characters').upsert(rows,{onConflict:'owner,id'});if(error)throw error;}Object.assign(cloud.synced,hs);rows.forEach(r=>setBase(r.id,r.data));if(merged){try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}if(db.view!=='build')redraw();}}
  if(gone.length){const {error}=await cloud.sb.from('characters').delete().eq('owner',cloud.user.id).in('id',gone);if(error)throw error;gone.forEach(id=>{delete cloud.synced[id];setBase(id,null);});setGone(goneIds().filter(id=>!gone.includes(id)));}
  saveSynced();setState('saved');}
 catch(e){console.warn('cloud save',e);setState(navigator.onLine?'error':'offline');}
 finally{cloud.busy=false;if(cloud.again)cpush();}}
function acctDialog(mode){const dl=$('#dlg');const u=cloud.user;mode=mode||(u?'acct':'in');
 const msg='<p class="note" id="amsg" role="status"></p>';
 if(mode==='acct'){const g=guestChars().filter(c=>!db.chars.some(x=>x.id===c.id));
  dl.innerHTML=`<form method="dialog"><h2>Your account</h2><p>Signed in as <b>${esc(u.email)}</b>. Your sailors save to your account and appear on any device where you sign in.</p><p>Status: <b>${esc({saving:'saving…',saved:'everything saved',offline:'offline, changes will save when you reconnect',error:'last save failed, will retry'}[cloud.state]||cloud.state)}</b></p>${msg}<div class="row">${g.length?`<button type="button" id="aup">Add this device's ${g.length} other sailor${g.length>1?'s':''}</button>`:''}<button type="button" id="apw">Change password</button><button type="button" id="aout">Sign out</button><button value="ok" class="primary">Done</button></div></form>`;}
 else if(mode==='newpw'){dl.innerHTML=`<form method="dialog"><h2>Choose a new password</h2><label>New password<input id="apass" type="password" autocomplete="new-password" minlength="6"></label>${msg}<div class="row"><button value="no">Cancel</button><button type="button" id="aset" class="primary">Save password</button></div></form>`;}
 else{dl.innerHTML=`<form method="dialog"><h2>${mode==='up'?'Create an account':'Sign in'}</h2><p>${mode==='up'?'Make an account so your sailors are saved online and follow you to any device.':'Sign in to load your sailors on this device.'}</p><label>Email<input id="aemail" type="email" autocomplete="email"></label><label>Password<input id="apass" type="password" autocomplete="${mode==='up'?'new-password':'current-password'}" minlength="6"></label>${msg}<div class="row"><button value="no">Cancel</button>${mode==='up'?`<button type="button" id="aswap">I have an account</button><button type="button" id="ago" class="primary">Create account</button>`:`<button type="button" id="aforgot">Forgot password</button><button type="button" id="aswap">Create an account</button><button type="button" id="ago" class="primary">Sign in</button>`}</div><p class="note">Without an account, sailors are saved only in this browser.</p></form>`;}
 const M=t=>{const m=dl.querySelector('#amsg');if(m)m.textContent=t;};const v=id=>(dl.querySelector(id)?.value||'').trim();const back=location.origin+location.pathname;
 const on=(id,f)=>{const b=dl.querySelector(id);if(b)b.onclick=async()=>{b.disabled=true;try{await f();}catch(e){M(e.message||String(e));}finally{b.disabled=false;}};};
 on('#aswap',()=>acctDialog(mode==='up'?'in':'up'));
 on('#ago',async()=>{const email=v('#aemail'),password=dl.querySelector('#apass').value;if(!email||password.length<6){M('Enter your email and a password of at least 6 characters.');return;}
  if(mode==='up'){const {data,error}=await cloud.sb.auth.signUp({email,password,options:{emailRedirectTo:back}});if(error){M(error.message);return;}if(!data.session){M('Check your email and click the confirmation link, then sign in here.');return;}dl.close('ok');}
  else{const {error}=await cloud.sb.auth.signInWithPassword({email,password});if(error){M(error.message==='Invalid login credentials'?'That email and password do not match an account.':error.message);return;}dl.close('ok');}});
 on('#aforgot',async()=>{const email=v('#aemail');if(!email){M('Type your email above first.');return;}const {error}=await cloud.sb.auth.resetPasswordForEmail(email,{redirectTo:back});M(error?error.message:'If that email has an account, a reset link is on its way.');});
 on('#aset',async()=>{const p=dl.querySelector('#apass').value;if(p.length<6){M('Use at least 6 characters.');return;}const {error}=await cloud.sb.auth.updateUser({password:p});if(error){M(error.message);return;}M('Password saved.');setTimeout(()=>dl.close('ok'),800);});
 on('#apw',()=>acctDialog('newpw'));
 on('#aup',async()=>{await uploadGuest();acctDialog('acct');});
 on('#aout',async()=>{clearTimeout(cloud.pushT);await cpush();try{const r=await navigator.serviceWorker?.getRegistration(new URL('../campaigns/',location.href).href);const sub=await r?.pushManager?.getSubscription();if(sub){await cloud.sb.rpc('push_unsubscribe',{p_endpoint:sub.endpoint});await sub.unsubscribe();localStorage.removeItem('7ds-push-on');}}catch(e){}await cloud.sb.auth.signOut({scope:'local'});dl.close('ok');});
 dl.onclose=null;if(!dl.open)dl.showModal();}
document.addEventListener('click',e=>{if(e.target.closest('#bacct')&&cloud.on)acctDialog();});
// The character's figure for the 3D table (campaigns/js/figure.js). The character must be in the account first.
async function openMyFigure(c){if(!cloud.user)return acctDialog();
 try{const {openFigure}=await import(new URL('../campaigns/js/figure.js',location.href).href);
  await openFigure({sb:cloud.sb,uid:cloud.user.id,id:c.id,name:c.name,ready:async()=>{clearTimeout(cloud.pushT);for(let i=0;i<40&&(cloud.busy||!cloud.synced[c.id]);i++){if(!cloud.busy)await cpush();await new Promise(r=>setTimeout(r,250));}if(!cloud.synced[c.id])throw new Error('Your character is not saved online yet. Check your connection and try again.');}});}
 catch(e){console.warn(e);push('My figure','!',e.message);}}
let liveCh=null;function cloudLive(){if(!cloud.sb||!cloud.user)return;if(liveCh)cloud.sb.removeChannel(liveCh);
 liveCh=cloud.sb.channel('own-chars').on('postgres_changes',{event:'UPDATE',schema:'public',table:'characters',filter:'owner=eq.'+cloud.user.id},p=>{const id=p.new?.id;if(!id||!p.new.data)return;if(hsh(cjson(p.new.data))===cloud.synced[id])return;clearTimeout(cloudLive.t);cloudLive.t=setTimeout(()=>{if(!cloud.busy)cpull(false);},300);}).subscribe();}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&cloud.user&&!cloud.busy&&cloud.state!=='saving')cpull(false);});
// Leaving the page keeps what was typed in the last moment; the next visit saves it to the account.
addEventListener('pagehide',()=>{clearTimeout(saveT);try{localStorage.setItem(KEY,JSON.stringify(db));}catch(e){}});
addEventListener('online',()=>{if(cloud.user)cpush();});
// The Player Handbook in the site's reading window, at a printed page (the file has the cover before page 0).
// It opens for signed-in players of a campaign whose owner holds the books.
const bookUrl=p=>'../reader/?doc=player-handbook'+(new URLSearchParams(location.search).get('campaign')?'&c='+encodeURIComponent(new URLSearchParams(location.search).get('campaign')):'')+(p?'#page='+(p+1):'');
const bookWin=u=>{const w=Math.min(860,screen.availWidth),h=Math.round(screen.availHeight*.92),x=window.open(u,'7ds-read-handbook',`popup,width=${w},height=${h},left=${(screen.availLeft||0)+screen.availWidth-w},top=${screen.availTop||0}`);if(x)x.focus();else window.open(u,'_blank');};
document.addEventListener('click',e=>{if(e.target.closest('#bbook'))return bookWin(bookUrl());const a=e.target.closest('a.pgref');if(a&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){e.preventDefault();bookWin(a.href);}});
// Every "page 27" or "PH55" on the sheet opens the handbook there, and so do the page numbers in
// lists (data-pg). Words inside buttons and fields stay as they are.
(()=>{if(!window.supabase)return; // only the hosted site has the reading window
 const RE=/\b(?:Player Handbook[\s,(]{1,2})?(?:pages?|p\.)\s*(\d{1,3})(?:[–-]\d{1,3})?(?![\w-])|\bPH(\d{1,3})(?:[–-]\d{1,3})?(?![\w-])/gi,LAST=122;
 const link=(t,p)=>{const a=document.createElement('a');a.className='pgref';a.href=bookUrl(+p);a.target='_blank';a.rel='noopener';a.title='Open the Player Handbook at page '+p;a.textContent=t;return a;};
 const mark=root=>{if(!root.isConnected||(root.nodeType===1?root:root.parentElement)?.closest('a,button,input,textarea,select,script,style,svg,label'))return;
  const ns=[];if(root.nodeType===3)ns.push(root);else{const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);while(w.nextNode())if(/\d/.test(w.currentNode.data)&&!w.currentNode.parentElement.closest('a,button,textarea,select,script,style,svg,label'))ns.push(w.currentNode);}
  for(const n of ns){const t=n.data,el=n.parentElement;if(!el)continue;
   if(el.matches('[data-pg]')){if(/^\d+$/.test(t))n.replaceWith(link(t,t));continue;}
   const f=document.createDocumentFragment();let at=0;
   for(const m of t.matchAll(RE)){const p=+(m[1]||m[2]);if(p<1||p>LAST)continue;f.append(t.slice(at,m.index),link(m[0],p));at=m.index+m[0].length;}
   if(!at)continue;f.append(t.slice(at));if(/flex|grid/.test(getComputedStyle(el).display)){const s=document.createElement('span');s.append(f);n.replaceWith(s);}else n.replaceWith(f);}};
 new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.nodeType===1||n.nodeType===3)mark(n);}).observe(document.body,{childList:true,subtree:true});mark(document.body);
})();
