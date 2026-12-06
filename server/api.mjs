import { iglesias, slug, section, ageOn, todayCR } from '../public/catalogo.js';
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
export async function api(req,db,options={}){
 try{
  const u=new URL(req.url), path=u.pathname.slice(4), method=req.method;
  if(!['GET','POST','PUT'].includes(method)) fail(405,'Método no disponible.');
  if(method!=='GET' && req.headers.get('origin')!==u.origin) fail(403,'Volvé a abrir el registro desde su sitio.');
  const token=(req.headers.get('cookie')||'').split(/;\s*/).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  const sessionKey=token&&/^[a-f0-9]{64}$/.test(token)?'session/'+await digest(token):null;
  const session=sessionKey?(await db.get('system',sessionKey))?.value:null;
  let grant=session?.exp>Date.now()?(await db.get('system','grant/'+session.grant))?.value:null;
  if(grant?.revoked) grant=null;
  if(options.owner) grant={role:'admin',name:'Coordinación AVANCE'};
  if(path==='/session' && method==='GET') return json({role:grant?.role??null,church:grant?.church??null,name:grant?.name??null,day:todayCR(),hostOwner:!!options.owner});
  if(path==='/logout' && method==='POST'){if(sessionKey) await db.del('system',sessionKey);return json({ok:true},200,cookie(req,'',0));}
  if(path==='/login' && method==='POST'){
    const {code}=await readBody(req); if(typeof code!=='string'||!(/^[a-f0-9]{64}$/.test(code))) fail(401,'El código de invitación no es válido.');
    const key='invite/'+await digest(code),entry=await db.get('system',key),invite=entry?.value;
    if(!invite || invite.used || invite.exp<Date.now()) fail(401,'El código venció o ya se utilizó.');
    const member=(await db.get('system','grant/'+invite.grant))?.value;
    if(!member||member.revoked) fail(401,'Esta invitación ya no está activa.');
    if(!await db.put('system',key,{...invite,used:true},entry.version)) fail(409,'El código ya se utilizó.');
    return login(req,db,invite.grant);
  }
  if(!grant) fail(401,'Ingresá con el código que te dio coordinación.');
  if(path==='/grants' && method==='GET' && grant.role==='admin') return json((await db.list('system','grant/')).map(x=>x.value).filter(g=>g.role==='church'&&!g.revoked).map(({id,church,name})=>({id,church,name})));
  if(path==='/grants' && method==='POST' && grant.role==='admin'){
    const b=await readBody(req);if(!churchIds.has(b.church)) fail(422,'Elegí una iglesia.');
    const name=field(b,'name','Nombre del encargado',100),code=secret(),id=crypto.randomUUID();
    await db.put('system','grant/'+id,{id,role:'church',church:b.church,name,revoked:false});
    await db.put('system','invite/'+await digest(code),{grant:id,used:false,exp:days(7)});
    return json({code},201);
  }
  if(path.startsWith('/revoke/') && method==='POST' && grant.role==='admin'){
    const id=path.slice(8); if(!uuid.test(id)) fail(404,'Acceso desconocido.');
    const entry=await db.get('system','grant/'+id);if(entry?.value.role!=='church') fail(404,'Acceso desconocido.');
    await db.put('system','grant/'+id,{...entry.value,revoked:true});return json({ok:true});
  }
  const [empty,root,church,id,...extra]=path.split('/');
  if(root!=='campers'||extra.length||!churchIds.has(church)||(id&&!uuid.test(id))) fail(404,'Registro desconocido.');
  if(grant.role!=='admin' && grant.church!==church) fail(403,'Tu acceso corresponde a otra iglesia.');
  if(!id && method==='GET') return json((await db.list(church,'camper/')).map(x=>x.value));
  if(id && method==='PUT'){
    const body=await readBody(req),entry=await db.get(church,'camper/'+id);
    if(entry && body.revision!==entry.value.revision) fail(409,'La ficha cambió. Volvé a abrirla antes de guardar.');
    if(!entry && body.revision) fail(404,'La ficha no existe.');
    const day=entry?.value.fecha??todayCR(),record={...ficha(body,day),id,fecha:day,revision:crypto.randomUUID(),actualizado:new Date().toISOString()};
    if(!await db.put(church,'camper/'+id,record,entry?.version??null)) fail(409,'Se guardó otra versión de la ficha. Actualizá el registro.');
    return json(record,entry?200:201);
  }
  fail(404,'Operación desconocida.');
 }catch(e){return json({error:e.status?e.message:'No se pudo acceder al registro. Probá nuevamente.'},e.status||500);}
}
