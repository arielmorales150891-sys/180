document.querySelector('#demo-keys').insertAdjacentHTML('beforeend','<div>General de Alajuela <code>DEMO-IGLESIA-180</code></div><div>Alajuela · 11–12 años <code>DEMO-EDADES-11</code></div><div>Administrador general <code>DEMO-ADMIN-180</code></div>');
const demoProfiles=[
 ['DEMO-IGLESIA-180',{role:'church',name:'Encargado de Alajuela',church:'alajuela'}],
 ['DEMO-EDADES-11',{role:'group',name:'Encargado de 11–12',church:'alajuela',groups:['11–12']}],
 ['DEMO-ADMIN-180',{role:'admin',name:'Coordinación de muestra'}]
];

const grants=new Map(demoProfiles.map(([code,profile])=>[code,{id:crypto.randomUUID(),canWrite:true,...profile}]));
const rows=new Map();
let member=null;
globalThis.previewApi=async(path,method,data)=>{
  const groups=member?.role==='group'?member.groups:member?grupos:[];
  if(path==='/session')return {...member,role:member?.role??null,groups,day:todayCR(),churches:member?.role==='admin'?iglesias:iglesias.filter(n=>slug(n)===member?.church)};
  if(path==='/login'){
    const found=grants.get(data.code);
    if(!found)throw Error('Clave incorrecta o desactivada.');
    member=found;return {ok:true};
  }
  if(path==='/logout'){member=null;return {ok:true};}
  if(!member)throw Error('Ingresá con tu clave.');
  if(path==='/grants' && member.role==='admin'){
    if(method==='GET')return [...grants.values()].filter(g=>g.role!=='admin');
    if(data.role==='group'&&!data.groups.length)throw Error('Seleccioná al menos un grupo.');
    const code=data.code||crypto.randomUUID();
    if(grants.has(code))throw Error('Esa clave ya se asignó.');
    const {role,name,church,groups,canWrite}=data;
    grants.set(code,{id:crypto.randomUUID(),role,name,church,groups,canWrite});return {code};
  }
  if(path.startsWith('/revoke/') && member.role==='admin'){
    for(const [code,g] of grants)if(g.role!=='admin'&&g.id===path.slice(8))grants.delete(code);
    return {ok:true};
  }
  const [,resource,church,id]=path.split('/');
  if(resource!=='campers'||(member.role!=='admin'&&member.church!==church))throw Error('Acceso restringido.');
  const list=rows.get(church)||[];
  if(method==='GET')return list.filter(r=>groups.includes(r.grupo));
  const prev=list.find(r=>r.id===id),fecha=prev?.fecha||todayCR(),edad=ageOn(data.nacimiento,fecha),grupo=section(edad,data.retiro);
  if(!member.canWrite||!groups.includes(grupo)||(prev&&!groups.includes(prev.grupo)))throw Error('Revisá el grupo y los permisos asignados.');
  const record={...data,id,edad,grupo,fecha,revision:crypto.randomUUID()};
  rows.set(church,[...list.filter(r=>r.id!==id),record]);return record;
};
