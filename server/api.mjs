import { iglesias } from './iglesias.mjs';
import { grupos, slug, section, ageOn, todayCR } from '../public/catalogo.js';
const churchIds = new Set(iglesias.map(slug));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const hex = a => [...new Uint8Array(a)].map(x=>x.toString(16).padStart(2,'0')).join('');
export const secret = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const digest = async s => hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const days = n => Date.now()+n*86400000;
const json = (data,status=200,headers={}) => Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
function fail(status,message){throw Object.assign(new Error(message),{status});}
async function readBody(req){
  if(!req.headers.get('content-type')?.startsWith('application/json')) fail(415,'Enviá los datos en formato JSON.');
  const reader=req.body?.getReader(); if(!reader) fail(400,'Faltan los datos.');
  const decoder=new TextDecoder(); let total=0,s='';
  for(;;){const {done,value}=await reader.read();if(done) break; total+=value.length;if(total>16384){await reader.cancel();fail(413,'La ficha es demasiado extensa.');}s+=decoder.decode(value,{stream:true});}
  try{const value=JSON.parse(s+decoder.decode());if(!value || typeof value!=='object' || Array.isArray(value)) throw Error();return value;}catch{fail(400,'Revisá los datos enviados.');}
}
function field(body,key,label,max,required=true){
  const v=body[key]??''; if(typeof v!=='string'||v.trim().length>max||(required&&!v.trim())) fail(422,'Revisá el campo «'+label+'».');return v.trim();
}
function ficha(body,day){
  const nombre=field(body,'nombre','Nombre completo',120), nacimiento=field(body,'nacimiento','Fecha de nacimiento',10);
  const edad=ageOn(nacimiento,day),retiro=body.retiro===true,grupo=section(edad,retiro);
  if(!grupo) fail(422,retiro?'El retiro se registra a partir de los 18 años.':'La edad al inscribirse debe estar entre 6 y 25 años.');
  const emergencia=field(body,'emergencia','Contacto de emergencia',120),telefono=field(body,'telefono','Teléfono de emergencia',32);
  if(!/^[\d+()\s.-]+$/.test(telefono)||telefono.replace(/\D/g,'').length<8) fail(422,'Revisá el teléfono de emergencia.');
  const permiso=field(body,'permiso','Permiso de participación',24);
  if(!['Pendiente','Recibido'].includes(permiso)) fail(422,'Seleccioná el estado del permiso.');
  const responsable=field(body,'responsable',edad<18?'Nombre del encargado legal':'Responsable del permiso',120,edad<18);
  const imagen=field(body,'imagen','Permiso de imagen',24);
  if(!['Pendiente','Autorizado','No autorizado'].includes(imagen)) fail(422,'Revisá el permiso de imagen.');
  return {nombre,nacimiento,edad,grupo,retiro,emergencia,telefono,responsable,permiso,imagen,notas:field(body,'notas','Indicaciones para el campamento',700,false)};
}
const cookieName='avance_sesion';
function cookie(req,v,seconds){return {'Set-Cookie':cookieName+'='+v+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+seconds+(new URL(req.url).protocol==='https:'?'; Secure':'')};}
async function login(req,db,grant){
  const token=secret();
  await db.put('system','session/'+await digest(token),{grant,exp:days(30)});
  return json({ok:true},200,cookie(req,token,30*86400));
}
// All access-key lookups use a deployment-specific salt and a slow derivation.
async function keyIndex(db,code){
  let salt=(await db.get('system','config/login-salt'))?.value;
  if(!salt){
    await db.put('system','config/login-salt',secret(),null);
    salt=(await db.get('system','config/login-salt')).value;
  }
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',enc.encode(code),'PBKDF2',false,['deriveBits']);
  return 'key/'+hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:100000,salt:enc.encode(salt)},key,256));
}
export async function issueKey(db,grant,code){
  if(typeof code!=='string'||code.length<12||code.length>128||code!==code.trim()) fail(422,'Usá una clave de 12 a 128 caracteres, sin espacios al principio o al final.');
  const index=await keyIndex(db,code);
  // Reserve the key before exposing any grant. An incomplete reservation cannot log in.
  if(!await db.put('system',index,{grant:grant.id},null)) fail(409,'Esa clave ya se asignó. Elegí otra.');
  await db.put('system','grant/'+grant.id,grant);
}
async function countLogin(db,client){
  const key='rate/'+await digest(client||'local'),now=Date.now();
  for(let i=0;i<6;i++){
    const old=await db.get('system',key);
    const bucket=old?.value.until>now?old.value:{count:0,until:now+300000};
    if(bucket.count>=24) break;
    if(await db.put('system',key,{...bucket,count:bucket.count+1},old?.version??null)) return;
  }
  fail(429,'Hubo varios intentos seguidos. Probá de nuevo en cinco minutos.');
}
function allowedGroups(grant){
  if(!grant) return [];
  if(grant.role==='admin'||grant.role==='church') return grupos;
  return grant.role==='group' && Array.isArray(grant.groups)?grupos.filter(g=>grant.groups.includes(g)):[];
}
function sessionView(grant){
  const churches=grant?.role==='admin'?iglesias:iglesias.filter(n=>slug(n)===grant?.church);
  return {role:grant?.role??null,church:grant?.church??null,name:grant?.name??null,churches,
    groups:allowedGroups(grant),canWrite:!!grant && grant.canWrite!==false,day:todayCR()};
}
export async function api(req,db,options={}){
 try{
  const u=new URL(req.url), path=u.pathname.slice(4), method=req.method;
  if(!['GET','POST','PUT'].includes(method)) fail(405,'Método no disponible.');
  if(method!=='GET' && req.headers.get('origin')!==u.origin) fail(403,'Volvé a abrir el registro desde su sitio.');
  const token=(req.headers.get('cookie')||'').split(/;\s*/).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  const sessionKey=token&&/^[a-f0-9]{64}$/.test(token)?'session/'+await digest(token):null;
  const session=sessionKey?(await db.get('system',sessionKey))?.value:null;
  let grant=session?.exp>Date.now()?(await db.get('system','grant/'+session.grant))?.value:null;
  if(grant?.revoked || !['admin','church','group'].includes(grant?.role)) grant=null;
  if(path==='/owner-key' && method==='POST'){
    if(!options.owner) fail(403,'Este acceso requiere la cuenta propietaria.');
    const code=secret(),id=crypto.randomUUID();
    await issueKey(db,{id,role:'admin',name:'Administración general'},code);
    return json({code},201);
  }
  if(path==='/session' && method==='GET') return json({...sessionView(grant),canIssueAdminKey:!!options.owner});
  if(path==='/logout' && method==='POST'){if(sessionKey) await db.del('system',sessionKey);return json({ok:true},200,cookie(req,'',0));}
  if(path==='/login' && method==='POST'){
    const {code}=await readBody(req);
    await countLogin(db,options.client);
    if(typeof code!=='string'||code.length<1||code.length>128) fail(401,'Clave incorrecta o desactivada.');
    const entryKey=await db.get('system',await keyIndex(db,code));
    if(entryKey){
      const active=(await db.get('system','grant/'+entryKey.value.grant))?.value;
      if(!active||active.revoked) fail(401,'Clave incorrecta o desactivada.');
      return login(req,db,active.id);
    }
    // Previously issued one-time invitations retain their original expiry.
    if(!/^[a-f0-9]{64}$/.test(code)) fail(401,'Clave incorrecta o desactivada.');
    const key='invite/'+await digest(code),entry=await db.get('system',key),invite=entry?.value;
    if(!invite || invite.used || invite.exp<Date.now()) fail(401,'Clave incorrecta o desactivada.');
    const member=(await db.get('system','grant/'+invite.grant))?.value;
    if(!member||member.revoked) fail(401,'Esta invitación ya no está activa.');
    if(!await db.put('system',key,{...invite,used:true},entry.version)) fail(409,'El código ya se utilizó.');
    return login(req,db,invite.grant);
  }
  if(!grant) fail(401,'Ingresá con el código que te dio coordinación.');
  if(path==='/grants' && method==='GET' && grant.role==='admin') return json((await db.list('system','grant/')).map(x=>x.value).filter(g=>['group','church'].includes(g.role)&&!g.revoked).map(g=>({id:g.id,church:g.church,name:g.name,role:g.role,groups:allowedGroups(g),canWrite:g.canWrite!==false})));
  if(path==='/grants' && method==='POST' && grant.role==='admin'){
    const b=await readBody(req);if(!churchIds.has(b.church)) fail(422,'Elegí una iglesia.');
    const name=field(b,'name','Nombre del encargado',100),id=crypto.randomUUID();
    const role=b.role??'church';
    if(!['church','group'].includes(role)) fail(422,'Elegí el nivel de acceso.');
    if(role==='group' && (!Array.isArray(b.groups)||!b.groups.length||b.groups.some(g=>!grupos.includes(g)))) fail(422,'Seleccioná al menos un grupo válido.');
    if(b.canWrite!==undefined && typeof b.canWrite!=='boolean') fail(422,'Revisá la autorización.');
    const code=b.code??secret();
    await issueKey(db,{id,role,church:b.church,name,groups:role==='group'?[...new Set(b.groups)]:null,canWrite:b.canWrite!==false,revoked:false},code);
    return json({code},201);
  }
  if(path.startsWith('/revoke/') && method==='POST' && grant.role==='admin'){
    const id=path.slice(8); if(!uuid.test(id)) fail(404,'Acceso desconocido.');
    const entry=await db.get('system','grant/'+id);if(!['church','group'].includes(entry?.value.role)) fail(404,'Acceso desconocido.');
    await db.put('system','grant/'+id,{...entry.value,revoked:true});return json({ok:true});
  }
  const [empty,root,church,id,...extra]=path.split('/');
  if(root!=='campers'||extra.length||!churchIds.has(church)||(id&&!uuid.test(id))) fail(404,'Registro desconocido.');
  if(grant.role!=='admin' && grant.church!==church) fail(403,'Tu acceso corresponde a otra iglesia.');
  const permitted=allowedGroups(grant);
  if(!id && method==='GET') return json((await db.list(church,'camper/')).map(x=>x.value).filter(r=>permitted.includes(r.grupo)));
  if(id && method==='PUT'){
    if(grant.canWrite===false) fail(403,'Tu clave permite consultar las fichas.');
    const body=await readBody(req),entry=await db.get(church,'camper/'+id);
    if(entry && !permitted.includes(entry.value.grupo)) fail(403,'La ficha corresponde a otro grupo.');
    if(entry && body.revision!==entry.value.revision) fail(409,'La ficha cambió. Volvé a abrirla antes de guardar.');
    if(!entry && body.revision) fail(404,'La ficha no existe.');
    const day=entry?.value.fecha??todayCR(),record={...ficha(body,day),id,fecha:day,revision:crypto.randomUUID(),actualizado:new Date().toISOString()};
    if(!permitted.includes(record.grupo)) fail(403,'La edad o actividad corresponde a otro grupo.');
    if(!await db.put(church,'camper/'+id,record,entry?.version??null)) fail(409,'Se guardó otra versión de la ficha. Actualizá el registro.');
    return json(record,entry?200:201);
  }
  fail(404,'Operación desconocida.');
 }catch(e){return json({error:e.status?e.message:'No se pudo acceder al registro. Probá nuevamente.'},e.status||500);}
}
