'use strict';
window.initHarvestDrive=({read,valid,key,apply,ready,receive})=>{
const $=id=>document.getElementById(id), K=key+'-drive', undo=K+'-undo',root='https://www.googleapis.com/drive/v3/',folder='application/vnd.google-apps.folder';
let cfg=JSON.parse(localStorage.getItem(K)||'null'),token='',until=0,busy=false,files=[],stale=false;
let dirty=false;
function stamp(date){
 const t=new Date(date);
 if(!Number.isFinite(t.getTime()))return '';
 return (t.toDateString()===new Date().toDateString()?'':t.toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'})+' · ')+t.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
}
function light(color,title){
 const row=$('cloudLine');
 row.className='signal-'+color;
 $('cloudState').textContent=title;
 const last=cfg?.last;
 $('cloudTime').textContent=last?'Dernier envoi · '+last:'';
 row.title=$('sync').textContent;
}
function msg(s,w=false,kind=''){
 $('sync').textContent=s;$('sync').className=w?'warn':'';
 if(stale)return light('red','Page à recharger');
 if(!navigator.onLine)return light('amber',dirty?'Hors ligne · en attente':'Hors ligne');
 if(kind==='busy')return light('blue','Synchronisation…');
 if(kind==='error')return light('red',/Conflit/.test(s)?'Conflit · voir Sauvegarde':!token?'Connexion nécessaire':'Échec · voir Sauvegarde');
 if(kind==='ok'){
   dirty=false;light('green','Synchronisé à '+stamp(Date.now()));return;
 }
 if(kind==='pending')return light('amber','Sauvegarde en attente');
 if(/simultanés|simultanées|concurrents/.test(s))return light('red','Conflit · voir Sauvegarde');
 if(/Version Drive/.test(s))return light('amber','Mise à jour disponible');
 if(/Modifications locales|en attente|Première copie/.test(s))return light('amber','Sauvegarde en attente');
 if(/Connecte Drive|Connecter Drive/.test(s))return light('red',dirty?'Reconnecter · en attente':'Connexion nécessaire');
 light('amber',dirty?'Sauvegarde en attente':s.startsWith('Mode manuel')?'Mode manuel':'Vérification nécessaire');
}
const fail=s=>{throw Error(s)};
function paint(){
 $('remote').hidden=!cfg;$('forget').hidden=!cfg;$('undo').hidden=!localStorage.getItem(undo);
 $('target').textContent=cfg?[cfg.email,'Dossier · '+cfg.name,'Appareil · '+cfg.device,cfg.last?'Dernier envoi ici · '+cfg.last:''].join('\n'):'Choisis le compte commun et le dossier réservé aux récoltes.';
 $('settings').open=!cfg;$('origin').textContent=location.origin;
 $('cid').value=cfg?.id||'';$('device').value=cfg?.device||'';$('pickerKey').value=cfg?.picker||'';
 $('versions').replaceChildren(new Option('Vérifier les versions pour les afficher',''));$('take').disabled=true;
 msg(cfg?'Appuie sur « Vérifier les versions » pour comparer avec Drive.':'Connexion facultative. Les sauvegardes locales restent disponibles.');
}
paint();
const scripts={};
function load(src){return scripts[src]||=new Promise((resolve,reject)=>{
 const el=document.createElement('script');el.src=src;el.onload=resolve;el.onerror=()=>{delete scripts[src];reject(Error('Google inaccessible. Vérifie la connexion puis réessaie.'))};document.head.append(el);
})}
const gis='https://accounts.google.com/gsi/client';
function preload(){if(navigator.onLine)load(gis).catch(()=>{})}
document.querySelector('[data-view="donnees"]').addEventListener('click',preload);
async function login(c){
 if(!navigator.onLine)fail('Hors connexion. Tes données restent sur cet appareil.');
 if(!window.google?.accounts?.oauth2){await load(gis);if(!navigator.userActivation?.isActive)fail('Google est prêt. Appuie à nouveau pour te connecter.')}
 if(!token||until<Date.now()||login.client!==c.id){
  const auth=await new Promise((resolve,reject)=>{
   const bad=()=>reject(Error('Connexion annulée ou bloquée. Autorise les fenêtres Google puis réessaie.'));
   google.accounts.oauth2.initTokenClient({client_id:c.id,scope:'https://www.googleapis.com/auth/drive.file',include_granted_scopes:false,
    ...(c.email?{hint:c.email}:{}),callback:r=>r.access_token?resolve(r):bad(),error_callback:bad}).requestAccessToken({prompt:c.email?'':'select_account'});
  });
  login.client=c.id;token=auth.access_token;until=Date.now()+(Number(auth.expires_in)-60)*1000;
 }
 const {user}=await api('about?fields=user(emailAddress,permissionId)');
 if(!user?.permissionId||!user.emailAddress||(c.account&&c.account!==user.permissionId)){token='';fail('Compte incorrect ou non identifié. Aucun envoi. Reconnecte le compte commun.')}
 return user;
}
async function api(path,options={}){
 const res=await fetch(path.startsWith('https:')?path:root+path,{...options,cache:'no-store',headers:{...options.headers,Authorization:'Bearer '+token},signal:AbortSignal.timeout(45000)});
 if(res.status===401){token='';fail('Autorisation expirée. Réessaie pour te reconnecter.')}
 if(!res.ok)fail('Drive ('+res.status+'). Vérifie le compte, les autorisations et le dossier. Vérifie les versions avant de réessayer.');
 return res.json()
}
async function picker(c){
 if(!c.picker)fail('Renseigne la clé Google Picker pour sélectionner ton dossier.');
 await load('https://apis.google.com/js/api.js');
 await new Promise((resolve,reject)=>gapi.load('picker',{callback:resolve,onerror:()=>reject(Error('Google Picker indisponible.')),timeout:15000,ontimeout:()=>reject(Error('Délai Google Picker dépassé.'))}));
 return new Promise((resolve,reject)=>{
  const P=google.picker;
  const view=new P.DocsView(P.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes(folder);
  new P.PickerBuilder().setAppId(c.id.split('-')[0]).setDeveloperKey(c.picker).setOAuthToken(token).addView(view).setLocale('fr').setTitle('Choisir le dossier Récoltes').setCallback(r=>{
   if(r.action===P.Action.PICKED)resolve(r.docs[0].id);
   if(r.action===P.Action.CANCEL)reject(Error('Sélection annulée.'));
  }).build().setVisible(true)
 })
}
async function verify(id){
 if(!/^[A-Za-z0-9_-]+$/.test(id))fail('Identifiant de dossier incorrect.');
 const d=await api('files/'+id+'?fields=id,name,mimeType,trashed,capabilities(canAddChildren)');
 if(d.trashed||d.mimeType!==folder||!d.capabilities?.canAddChildren)fail('Dossier indisponible ou en lecture seule.');
 return d.name
}
async function setup(create){
 const c={id:$('cid').value.trim(),device:$('device').value.trim(),picker:$('pickerKey').value.trim()};
 if(!/^\d+-[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(c.id)||!c.device)fail('Renseigne le client OAuth Web et le nom de cet appareil.');
 if(!create&&!c.picker)fail('La clé Google Picker est nécessaire pour choisir un dossier existant.');
 token='';const user=await login(c);c.email=user.emailAddress;c.account=user.permissionId;
 if(create){
  if(!confirm('Créer un nouveau dossier « Récoltes » à la racine de '+c.email+' ? Sur le second appareil, choisis le dossier existant.'))return msg('Création annulée.');
  c.folder=(await api('files?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Récoltes',mimeType:folder})})).id;
 }else c.folder=await picker(c);
 c.name=await verify(c.folder);
 if(!confirm('Utiliser le dossier « '+c.name+' » de '+c.email+' sur '+c.device+' ?'))return msg('Configuration inchangée.');
 if(cfg?.folder===c.folder&&cfg.account===c.account&&cfg.id===c.id)Object.assign(c,{base:cfg.base,last:cfg.last});
 pause();localStorage.setItem(K,JSON.stringify(c));cfg=c;paint();await compare(false)
}
const core=d=>({app:d.app,format:d.format,archive:d.archive,entries:d.entries,products:d.products,yearNotes:d.yearNotes||{}});
async function hash(d){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(core(d))))),n=>n.toString(16).padStart(2,'0')).join('')}
function save(){if(stale)fail('Recharge la page.');localStorage.setItem(K,JSON.stringify(cfg))}
async function list(){
 const q="'"+cfg.folder+"' in parents and trashed=false and appProperties has { key='harvest' and value='v15' }";
 let page='',rows=[];
 do{
 const p=await api('files?'+new URLSearchParams({q,fields:'nextPageToken,incompleteSearch,files(id,name,createdTime,appProperties)',orderBy:'createdTime desc',pageSize:100,...(page?{pageToken:page}:{})}));
 if(p.incompleteSearch)fail('Résultat Drive incomplet. Réessaie.');
 rows.push(...p.files);page=p.nextPageToken
 }while(page);
 files=rows;$('versions').replaceChildren(...rows.map(f=>new Option(new Date(f.createdTime).toLocaleString('fr-FR')+' · '+f.appProperties.device+' · '+f.appProperties.count+' pesées',f.id)));
 if(!rows.length)$('versions').add(new Option('Aucune sauvegarde de Récoltes',''));
 $('take').disabled=!rows.length;
 const parents=new Set(rows.flatMap(f=>[f.appProperties.parent,f.appProperties.other]));
 const tips=rows.filter(f=>!parents.has(f.id));$('resolve16').hidden=tips.length!==2;return tips
}
function guard(){
 if(stale||localStorage.getItem(K)!==JSON.stringify(cfg))fail('Une autre fenêtre a modifié les données. Recharge cette page.');
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const conflict=()=>fail('Conflit de saisies. Envoi bloqué. Exporte ta copie locale puis compare les versions dans Sauvegarde.');
function reconcile(base,left,right){
 const choose=(x,y,z)=>same(y,z)||same(x,z)?y:same(x,y)?z:conflict();
 function rows(x,y,z){
  const maps=[x,y,z].map(r=>new Map(r.map(e=>[e.id,e])));
  if(maps.some((m,i)=>m.size!==[x,y,z][i].length))conflict();
  const added=new Set(y.filter(e=>e.date&&!maps[0].has(e.id)).map(e=>[e.date,e.product,e.grams].join(':')));
  if(z.some(e=>e.date&&!maps[0].has(e.id)&&!maps[1].has(e.id)&&added.has([e.date,e.product,e.grams].join(':'))))conflict();
  return [...new Set([...maps[2].keys(),...maps[1].keys(),...maps[0].keys()])].map(id=>choose(...maps.map(m=>m.get(id)))).filter(Boolean);
 }
 const out=core(right);
 for(const k of ['entries','products'])out[k]=rows(base[k],left[k],right[k]);
 out.archive=choose(base.archive,left.archive,right.archive);
 out.yearNotes={};
 for(const y of new Set([base,left,right].flatMap(d=>Object.keys(d.yearNotes||{})))){
   const n=choose(base.yearNotes?.[y],left.yearNotes?.[y],right.yearNotes?.[y]);
   if(n!==undefined)out.yearNotes[y]=n;
 }
 if(!valid(out))conflict();return out
}
async function getFile(f){
 if(!f)conflict();
 const d=await api('files/'+encodeURIComponent(f.id)+'?alt=media');
 if(!valid(d)||await hash(d)!==f.appProperties.sha)fail('Fichier invalide ou modifié. Transfert bloqué.');
 return core(d);
}
function follows(head,ancestor){
 const seen=new Set(),pending=[head.id],byId=new Map(files.map(f=>[f.id,f]));
 while(pending.length){
  const id=pending.pop();if(id===ancestor)return true;
  if(seen.has(id))continue;seen.add(id);
  const p=byId.get(id)?.appProperties;if(p)pending.push(p.parent,p.other);
 }
 return false
}
function replaceLocal(old,next){
 guard();
 if(document.hidden||!same(old,read())||!ready())fail('Saisie en cours. Synchronisation différée.');
 localStorage.setItem(undo,JSON.stringify(old));$('undo').hidden=false;receive(core(next))
}
async function compare(send,automatic=false,resolve=false){
 const generation=epoch;
 const initial=read();if(!valid(initial))fail('Données locales invalides. Transfert bloqué.');
 const h=await hash(initial),heads=await list(),top=heads[0],base=cfg.base;
 guard();if(generation!==epoch)return msg('Mode manuel. Vérifie les versions.');
 if(!same(initial,read()))fail('Nouvelles saisies en attente.');
 if(heads.length>1){
  if(heads.length!==2)return msg('Plusieurs versions simultanées. Envois suspendus. Garde les copies et compare les JSON.',true);
  if(!resolve)return msg('Deux envois simultanés. Ouvre Sauvegarde pour tenter une fusion sans écrasement.',true);
  const [one,two]=heads;
  const ancestor=files.find(f=>follows(one,f.id)&&follows(two,f.id));
  if(!ancestor)conflict();
  const [origin,x,y]=await Promise.all([ancestor,one,two].map(getFile));
  let merged=reconcile(origin,x,y);
  if(h!==one.appProperties.sha&&h!==two.appProperties.sha&&h!==ancestor.appProperties.sha){
    const ref=files.find(f=>f.id===base?.id&&f.appProperties.sha===base.sha);
    if(!ref||![ancestor,one,two].some(f=>f.id===ref.id))conflict();
    merged=reconcile(await getFile(ref),initial,merged);
  }
  if(!confirm('Fusionner les deux versions de '+one.appProperties.device+' et '+two.appProperties.device+' ? Résultat : '+merged.entries.length+' pesées. Les deux fichiers seront conservés.'))return msg('Fusion annulée.',true);
  if(!same(initial,read())||!ready())fail('Termine la saisie avant la fusion.');
  await upload(merged,await hash(merged),one,two,initial);return
 }
 if(resolve)return msg('Vérifie à nouveau les versions.');
 if(!top&&(files.length||base))fail('La version de référence est introuvable. Vérifie le dossier.');
 if(top&&top.appProperties.sha===h){
  cfg.base={id:top.id,sha:h};save();return msg('À jour avec Drive · '+initial.entries.length+' pesées.',false,'ok')
 }
 if(!top){
  if(!send||automatic)return msg('Première copie à confirmer avec « Sauvegarder sur Drive ».',true);
  if(!confirm('Première sauvegarde de '+initial.entries.length+' pesées dans « '+cfg.name+' » sur '+cfg.email+' ?'))return msg('Envoi annulé.');
 }else if(!base){
  return msg('Version Drive disponible · '+top.appProperties.count+' pesées. Vérifie les deux copies avant toute restauration.',true);
 }else if(top.id!==base.id){
  if(!follows(top,base.id))conflict();
  if(!automatic){
   if(base.sha!==h)conflict();
   return msg('Version Drive plus récente · '+top.appProperties.count+' pesées. Synchronise ou restaure cette version.',true);
  }
  const remote=await getFile(top);
  let next=remote;
  if(base.sha!==h){
   const ref=files.find(f=>f.id===base.id&&f.appProperties.sha===base.sha);
   next=reconcile(await getFile(ref),initial,remote)
  }
  const nextHash=await hash(next);
  if(generation!==epoch)return msg('Mode manuel. Vérifie les versions.');
  replaceLocal(initial,next);
  cfg.base={id:top.id,sha:top.appProperties.sha};save();
  if(nextHash===top.appProperties.sha)return msg('Mise à jour reçue · '+next.entries.length+' pesées.',false,'ok');
  return upload(next,nextHash,top)
 }else if(top.appProperties.sha!==base.sha)conflict();
 if(!send)return msg('Modifications locales à sauvegarder.',true);
 return upload(initial,h,top)
}
async function upload(snap,h,top,other=null,initial=null){
 guard();if(!same(initial||snap,read()))fail('Nouvelles saisies en attente.');
 const now=new Date(),properties={harvest:'v15',parent:top?.id||'root',sha:h,device:cfg.device,count:String(snap.entries.length)};
 if(other)properties.other=other.id;
 const meta={name:'Recoltes_'+now.toISOString().replace(/[:.]/g,'-')+'_'+cfg.device.replace(/[^\w-]/g,'_')+'.json',parents:[cfg.folder],appProperties:properties};
 const boundary='harvest'+crypto.randomUUID();
 const part=d=>'--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(d)+'\r\n';
 if(stale||localStorage.getItem(K)!==JSON.stringify(cfg))fail('Configuration modifiée. Recharge la page.');
 const uploaded=await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,createdTime',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body:part(meta)+part({...core(snap),exportedAt:now.toISOString()})+'--'+boundary+'--'});
 let current=read();
 guard();
 if(other){
  if(!same(current,initial)||!ready())fail('Fusion enregistrée sur Drive. Vérifie les versions avant de poursuivre.');
  replaceLocal(initial,snap);current=read()
 }
 cfg.base={id:uploaded.id,sha:h};cfg.last=new Date(uploaded.createdTime).toLocaleString('fr-FR');save();
 $('target').textContent=[cfg.email,'Dossier · '+cfg.name,'Appareil · '+cfg.device,'Dernier envoi ici · '+cfg.last].join('\n');
 const latest=await list();
 if(latest.length!==1||latest[0].id!==uploaded.id)return msg('Envois concurrents. Vérifie les versions dans Sauvegarde.',true);
 if(same(read(),snap))msg('Sauvegarde confirmée · '+snap.entries.length+' pesées · '+cfg.last,false,'ok');else msg('Nouvelles modifications en attente.',true,'pending')
}
async function restore(){
 const oldLocal=read();const id=$('versions').value,choice=files.find(f=>f.id===id);
 if(!choice)fail('Vérifie les versions avant de restaurer.');
 const heads=await list();if(!files.some(f=>f.id===id))fail('Version déplacée ou supprimée.');
 const d=await api('files/'+encodeURIComponent(id)+'?alt=media');
 if(!valid(d)||await hash(d)!==choice.appProperties.sha)fail('Fichier invalide ou modifié. Restauration bloquée.');
 if(stale)fail('Recharge la page avant de restaurer.');
 if(!confirm('Restaurer '+d.entries.length+' pesées de '+choice.appProperties.device+' du '+new Date(choice.createdTime).toLocaleString('fr-FR')+' ? Les '+read().entries.length+' pesées et les notes locales seront remplacées. Une copie de secours sera conservée sur cet appareil.'))return msg('Restauration annulée.');
 if(!same(oldLocal,read()))fail('Saisie modifiée. Restauration annulée.');pause();localStorage.setItem(undo,JSON.stringify(read()));
 if(heads.length===1){cfg.base={id:heads[0].id,sha:heads[0].appProperties.sha};save()}
 apply(core(d))
}
async function run(action){
 if(busy)return;
 if(stale)return msg('Une autre fenêtre a changé les données. Recharge cette page.',true);
 busy=true;refresh();msg('Communication avec Google…',false,'busy');
 try{await action()}catch(e){msg(e.name==='TypeError'||e.name==='TimeoutError'?'Opération non confirmée. Vérifie ta connexion puis les versions sur Drive.':e.message,true,/Saisie en cours|Nouvelles saisies/.test(e.message)?'pending':'error')}finally{busy=false;refresh();if(again){again=false;later(1000)}}
}
for(const id of ['check','take','send'])$(id).onclick=()=>run(async()=>{await login(cfg);await verify(cfg.folder);if(id==='take')await restore();else await compare(id==='send')});
$('pick').onclick=()=>run(()=>setup(false));$('create').onclick=()=>run(()=>setup(true));
$('forget').onclick=()=>{if(!busy&&confirm('Oublier les réglages Drive ici ? Les fichiers resteront sur Drive.')){pause();localStorage.removeItem(K);token='';cfg=null;dirty=false;paint();refresh()}};
$('undo').onclick=()=>{if(!busy&&!stale&&confirm('Revenir aux données précédant la restauration Drive ?')){const old=JSON.parse(localStorage.getItem(undo));if(valid(old)){pause();localStorage.setItem(undo,JSON.stringify(read()));apply(core(old))}}};
window.addEventListener('storage',e=>{if([K,key,autoKey,null].includes(e.key)){stale=true;msg('Données modifiées ailleurs. Recharge la page.',true)}});
const autoKey=K+'-automatic';
let timer=0,again=false,epoch=0;
const active=()=>cfg&&localStorage.getItem(autoKey)==='yes';
const session=()=>token&&until>Date.now()&&login.client===cfg?.id;
function refresh(){
 $('now').disabled=busy;
 $('cloudLine').hidden=!cfg;$('auto16').checked=!!active();
 $('now').textContent=session()?'Synchroniser':'Connecter Drive'
}
function pause(){
 epoch++;clearTimeout(timer);again=false;localStorage.setItem(autoKey,'no');refresh()
}
function later(ms=5000){
 clearTimeout(timer);if(!active()||stale)return;
 timer=setTimeout(()=>{if(active())sync(false)},ms)
}
async function sync(user){
 if(stale)return msg('Recharge cette page après modification dans une autre fenêtre.',true);
 if(!cfg||(!user&&(!active()||document.hidden)))return;
 if(busy){again=true;return}
 if(!navigator.onLine)return msg('Hors ligne · données conservées ici.',true);
 if(!user&&!session()){refresh();return msg('Appuie sur Connecter Drive pour reprendre la synchronisation.',true)}
 const before=epoch;
 await run(async()=>{
  await login(cfg);await verify(cfg.folder);
  if(epoch===before)await compare(true,true)
 })
}
function changed(){
 dirty=true;
 if(!cfg)return;
 msg(active()?'Enregistré ici · en attente de Drive':'Modifications locales · envoi manuel',true);later()
}
$('auto16').onchange=()=>{
 if($('auto16').checked){localStorage.setItem(autoKey,'yes');refresh();sync(true)}
 else{pause();msg('Mode manuel. Les envois déjà lancés peuvent se terminer.')}
};
$('now').onclick=()=>sync(true);
$('resolve16').onclick=()=>run(async()=>{await login(cfg);await verify(cfg.folder);await compare(true,false,true)});
window.addEventListener('harvestChange',changed);
window.addEventListener('pauseHarvest',pause);
window.addEventListener('online',()=>{if(cfg){preload();msg('Vérification nécessaire.');later(500)}});
window.addEventListener('offline',()=>{if(cfg)msg('Hors ligne · données conservées ici.',true)});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)later(300)});
window.addEventListener('pageshow',()=>later(300));
setInterval(()=>{if(active()&&!document.hidden&&!busy&&session()&&!$('versions').matches(':focus')&&$('view-donnees').hidden)sync(false);else{refresh();if(cfg&&!session()&&!busy&&!document.hidden&&(active()||$('cloudLine').className==='signal-green'))msg('Connecte Drive pour reprendre la synchronisation.',true)}},60000);
refresh();
if(cfg){preload();msg(active()?'Connecte Drive pour reprendre le mode automatique.':'Mode manuel · active le mode automatique dans Sauvegarde.');later(300)}
document.querySelector('[data-view="donnees"]').addEventListener('click',()=>{if(cfg&&session())$('check').click();else if(cfg)msg('Connecte Drive pour vérifier les versions.')});
};
