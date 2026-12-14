'use strict';
window.initHarvestDrive=({read,valid,key,apply})=>{
const $=id=>document.getElementById(id), K=key+'-drive', undo=K+'-undo',root='https://www.googleapis.com/drive/v3/',folder='application/vnd.google-apps.folder';
let cfg=JSON.parse(localStorage.getItem(K)||'null'),token='',until=0,busy=false,files=[],stale=false;
const msg=(s,w=false)=>{$('sync').textContent=s;$('sync').className=w?'warn':''};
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
 localStorage.setItem(K,JSON.stringify(c));cfg=c;paint();await compare(false)
}
const core=d=>({app:d.app,format:d.format,archive:d.archive,entries:d.entries,products:d.products,yearNotes:d.yearNotes||{}});
async function hash(d){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(core(d))))),n=>n.toString(16).padStart(2,'0')).join('')}
function save(){localStorage.setItem(K,JSON.stringify(cfg))}
async function list(){
 const q="'"+cfg.folder+"' in parents and trashed=false and appProperties has { key='harvest' and value='v15' }";
 let page='',rows=[];
 do{
 const p=await api('files?'+new URLSearchParams({q,fields:'nextPageToken,incompleteSearch,files(id,name,createdTime,appProperties)',orderBy:'createdTime desc',pageSize:100,...(page?{pageToken:page}:{})}));
 if(p.incompleteSearch)fail('Résultat Drive incomplet. Réessaie.');
 rows.push(...p.files);page=p.nextPageToken
 }while(page);
 files=rows;$('versions').replaceChildren(...rows.map(f=>new Option(new Date(f.createdTime).toLocaleString('fr-FR')+' · '+f.appProperties.device+' · '+f.appProperties.count+' pesées',f.id)));
 if(!rows.length)$('versions').add(new Option('Aucune sauvegarde de la version 1.5',''));
 $('take').disabled=!rows.length;
 const parents=new Set(rows.map(f=>f.appProperties.parent));
 return rows.filter(f=>!parents.has(f.id))
}
async function compare(send){
 const snap=read();if(!valid(snap))fail('Données locales invalides. Envoi interrompu.');const h=await hash(snap),heads=await list(),top=heads[0],base=cfg.base;
 if(heads.length>1||(!top&&files.length))return msg('Conflit entre versions Drive. Envoi bloqué. Conserve une copie locale et compare les fichiers dans Drive.',true);
 if(top&&top.appProperties.sha===h){cfg.base={id:top.id,sha:h};save();return msg('À jour avec Drive · '+snap.entries.length+' pesées.')}
 if(top&&top.id!==base?.id){
  if(base?.sha===h||(!base&&!snap.entries.length&&!Object.values(snap.yearNotes||{}).some(Boolean)))return msg('Version Drive disponible · '+top.appProperties.count+' pesées. Vérifie puis restaure si souhaité.',true);
  return msg('Les deux copies diffèrent. Envoi bloqué. Exporte ton JSON local avant de choisir la version à conserver.',true)
 }
 if(!top&&base)return msg('La sauvegarde de référence est introuvable. Vérifie le dossier Drive avant de continuer.',true);
 if(!send)return msg(top?'Modifications locales à sauvegarder.':'Aucune sauvegarde créée par cette version dans ce dossier. Les anciens JSON restent disponibles par restauration locale.');
 if(!top&&!confirm('Première sauvegarde de '+snap.entries.length+' pesées dans « '+cfg.name+' » sur '+cfg.email+' ?'))return msg('Envoi annulé.');
 const now=new Date(),properties={harvest:'v15',parent:top?.id||'root',sha:h,device:cfg.device,count:String(snap.entries.length)};
 const meta={name:'Recoltes_'+now.toISOString().replace(/[:.]/g,'-')+'_'+cfg.device.replace(/[^\w-]/g,'_')+'.json',parents:[cfg.folder],appProperties:properties};
 const boundary='harvest'+crypto.randomUUID();
 const part=d=>'--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(d)+'\r\n';
 if(stale||localStorage.getItem(K)!==JSON.stringify(cfg))fail('Configuration modifiée. Recharge la page.');
 const uploaded=await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,createdTime',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body:part(meta)+part({...core(snap),exportedAt:now.toISOString()})+'--'+boundary+'--'});
 cfg.base={id:uploaded.id,sha:h};cfg.last=new Date(uploaded.createdTime).toLocaleString('fr-FR');save();paint();
 const latest=await list();
 if(latest.length!==1||latest[0].id!==uploaded.id)return msg('Fichier envoyé. Vérifie les versions avant une nouvelle sauvegarde.',true);
 msg(await hash(read())===h?'Sauvegarde confirmée sur Drive · '+cfg.last:'Copie envoyée. De nouvelles modifications restent à sauvegarder.')
}
async function restore(){
 const id=$('versions').value,choice=files.find(f=>f.id===id);
 if(!choice)fail('Vérifie les versions avant de restaurer.');
 const heads=await list();if(!files.some(f=>f.id===id))fail('Version déplacée ou supprimée.');
 const d=await api('files/'+encodeURIComponent(id)+'?alt=media');
 if(!valid(d)||await hash(d)!==choice.appProperties.sha)fail('Fichier invalide ou modifié. Restauration bloquée.');
 if(stale)fail('Recharge la page avant de restaurer.');
 if(!confirm('Restaurer '+d.entries.length+' pesées de '+choice.appProperties.device+' du '+new Date(choice.createdTime).toLocaleString('fr-FR')+' ? Les '+read().entries.length+' pesées et les notes locales seront remplacées. Une copie de secours sera conservée sur cet appareil.'))return msg('Restauration annulée.');
 localStorage.setItem(undo,JSON.stringify(read()));
 if(heads.length===1){cfg.base={id:heads[0].id,sha:heads[0].appProperties.sha};save()}
 apply(core(d))
}
async function run(action){
 if(busy)return;
 if(stale)return msg('Une autre fenêtre a changé les données. Recharge cette page.',true);
 busy=true;msg('Communication avec Google…');
 try{await action()}catch(e){msg(e.name==='TypeError'||e.name==='TimeoutError'?'Opération non confirmée. Vérifie ta connexion puis les versions sur Drive.':e.message,true)}finally{busy=false}
}
for(const id of ['check','take','send'])$(id).onclick=()=>run(async()=>{await login(cfg);await verify(cfg.folder);if(id==='take')await restore();else await compare(id==='send')});
$('pick').onclick=()=>run(()=>setup(false));$('create').onclick=()=>run(()=>setup(true));
$('forget').onclick=()=>{if(!busy&&confirm('Oublier les réglages Drive ici ? Les fichiers resteront sur Drive.')){localStorage.removeItem(K);token='';cfg=null;paint()}};
$('undo').onclick=()=>{if(!busy&&!stale&&confirm('Revenir aux données précédant la restauration Drive ?')){const old=JSON.parse(localStorage.getItem(undo));if(valid(old)){localStorage.setItem(undo,JSON.stringify(read()));apply(core(old))}}};
window.addEventListener('storage',e=>{if([K,key,null].includes(e.key)){stale=true;msg('Données modifiées ailleurs. Recharge la page.',true)}});
document.querySelector('[data-view="donnees"]').addEventListener('click',()=>{if(cfg&&until>Date.now()&&token)$('check').click();else if(cfg)msg('Vérifie les versions pour actualiser le statut.')});
};
