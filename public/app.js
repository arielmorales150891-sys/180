import { iglesias,grupos,slug,ageOn,section,todayCR } from './catalogo.js';
const $=s=>document.querySelector(s), dlg=$('#dialog'), panel=$('#panel');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={church:'<path d="M3 21h18M5 21v-9l7-5 7 5v9M12 7V2m-2 2h4m-5 17v-5a3 3 0 0 1 6 0v5"/><circle cx="12" cy="11" r="1"/>',users:'<circle cx="9" cy="8" r="3"/><path d="M2 20v-2a7 7 0 0 1 14 0v2m0-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 4 5"/>',user:'<circle cx="12" cy="8" r="3.5"/><path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2"/>',tent:'<path d="m2 20 10-16 10 16H2Zm6 0 4-7 4 7m-6-18 3 4m1-4-3 4"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',chev:'<path d="m9 5 7 7-7 7"/>',plus:'<path d="M12 4v16M4 12h16"/>'};
const icon=n=>'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">'+(paths[n]||'')+'</svg>';
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const churchName=id=>iglesias.find(n=>slug(n)===id)||'';
const options=a=>a.map(v=>'<option>'+esc(v)+'</option>').join('');
let session={role:null,day:todayCR()},page=0,current='',records=[],generation=0,toastTimer;
const demo=globalThis.AVANCE_PREVIEW===true,demoRows=new Map();
function notify(s){clearTimeout(toastTimer);$('#toast').textContent=s;toastTimer=setTimeout(()=>$('#toast').textContent='',3200);}
async function api(path,method='GET',data){
 if(demo){
   if(path==='/session')return {role:'admin',day:todayCR(),name:'Coordinación de muestra'};
   if(path.startsWith('/campers/')){
    const [, ,church,id]=path.split('/');const rows=demoRows.get(church)||[];
    if(method==='GET')return [...rows];
    const edad=ageOn(data.nacimiento,todayCR()),grupo=section(edad,data.retiro);
    if(!grupo)throw Error('Revisá la edad para el grupo seleccionado.');
    const record={...data,id,edad,grupo,revision:crypto.randomUUID(),fecha:todayCR()};demoRows.set(church,[...rows.filter(r=>r.id!==id),record]);return record;
   }
   throw Error('Las invitaciones se administran desde el servidor de la web.');
 }
 const response=await fetch('/api'+path,{method,headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});
 const value=await response.json();if(!response.ok)throw Error(value.error||'No se pudo completar la operación.');return value;
}
function modal(title,html){$('#modal-title').textContent=title;$('#modal-body').innerHTML=html;if(!dlg.open)dlg.showModal();}
$('#close').onclick=()=>dlg.close();dlg.onclick=e=>{if(e.target===dlg&&e.offsetX>=0&&e.offsetY>=0){const b=dlg.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dlg.close();}};
function directory(){
 const q=slug($('#search').value.trim()),matches=iglesias.filter(n=>slug(n).includes(q)),length=9,start=page*length;
 $('#churches').innerHTML=matches.slice(start,start+length).map(n=>'<button class="church" data-church="'+slug(n)+'"><span class="tile t'+iglesias.indexOf(n)%6+'">'+icon('church')+'</span><strong>'+esc(n)+'</strong><span class="chevron">'+icon('chev')+'</span></button>').join('')||'<p class="empty">No encontramos esa iglesia. Probá con otro nombre.</p>';
 $('#pages').innerHTML='<span>'+(matches.length?'Mostrando '+(start+1)+'–'+Math.min(start+length,matches.length)+' de '+matches.length+' iglesias':'0 iglesias')+'</span>'+(matches.length>length?'<div class="pager"><button class="iconbtn" id="prev" aria-label="Página anterior" '+(page?'':'disabled')+'><span class="prev">'+icon('chev')+'</span></button><button class="iconbtn" id="next" aria-label="Página siguiente" '+(start+length<matches.length?'':'disabled')+'>'+icon('chev')+'</button></div>':'');
 if($('#prev'))$('#prev').onclick=()=>{page--;directory();};if($('#next'))$('#next').onclick=()=>{page++;directory();};
}
$('#search').oninput=()=>{page=0;directory();};$('#churches').onclick=e=>{const btn=e.target.closest('[data-church]');if(btn)location.hash='iglesia/'+btn.dataset.church;};
$('#groupList').innerHTML=grupos.map((g,i)=>'<span>'+esc(i===7?'Retiro de obreros y pastores':g+' años')+'</span>').join('');
$('#choose').onclick=()=>{location.hash='iglesias';$('#search').focus({preventScroll:true});};
async function runForm(form,fn){const b=form.querySelector('[type=submit]'),error=form.querySelector('.error');b.disabled=true;error.textContent='';try{await fn(Object.fromEntries(new FormData(form)));}catch(e){error.textContent=e.message;}finally{b.disabled=false;}}
function access(){
 if(session.role){
  modal(demo?'Vista previa':'Mi acceso','<p class="modal-copy">'+esc(demo?'Podés probar la inscripción con datos ficticios. Las fichas de muestra se borran al cerrar o recargar la vista.':session.name)+'</p><div class="actions" style="margin-top:16px">'+(session.role==='admin'&&!demo?'<button class="primary" id="manage">Administrar accesos</button>':'')+(session.role==='church'?'<button id="mine" class="primary">Abrir mi iglesia</button>':'')+(!session.hostOwner&&!demo?'<button id="out" class="subtle">Cerrar sesión</button>':'')+'</div>');
  if($('#manage'))$('#manage').onclick=manage;if($('#mine'))$('#mine').onclick=()=>{dlg.close();location.hash='iglesia/'+session.church;};
  if($('#out'))$('#out').onclick=async()=>{try{await api('/logout','POST',{});await refresh();dlg.close();location.hash='inicio';}catch(e){notify(e.message);}};return;
 }
 modal('Ingresá a tu iglesia','<p class="modal-copy">Usá el código de invitación que te compartió coordinación.</p><form id="login"><label>Código de invitación<input name="code" required autocomplete="off" spellcheck="false" maxlength="90"></label><p class="error" role="alert"></p><button class="primary" type="submit">Ingresar</button></form>');
 $('#login').onsubmit=e=>{e.preventDefault();runForm(e.currentTarget,async b=>{await api('/login','POST',{code:b.code.trim()});await refresh();dlg.close();if(session.church)location.hash='iglesia/'+session.church;await route();});};
}
$('#access').onclick=access;
async function manage(){
 modal('Accesos por iglesia','<form id="invite"><label>Iglesia<select name="church">'+iglesias.map(n=>'<option value="'+slug(n)+'">'+n+'</option>').join('')+'</select></label><label>Nombre del encargado<input name="name" required maxlength="100"></label><p class="error" role="alert"></p><button class="primary" type="submit">Crear invitación</button></form><div id="inviteResult"></div><h3>Accesos vigentes</h3><div id="grantList">Cargando…</div>');
 const last=$('#grantList');
 async function members(){try{const list=await api('/grants');last.innerHTML=list.map(g=>'<div class="listrow"><span><strong>'+esc(g.name)+'</strong><small>'+esc(churchName(g.church))+'</small></span><button class="subtle" data-revoke="'+esc(g.id)+'">Revocar</button></div>').join('')||'<p class="help">Aún no hay invitaciones.</p>';}catch(e){last.textContent=e.message;}}
 last.onclick=async e=>{const b=e.target.closest('[data-revoke]');if(b&&confirm('¿Revocar el acceso de este encargado?')){try{await api('/revoke/'+b.dataset.revoke,'POST',{});await members();}catch(err){notify(err.message);}}};
 $('#invite').onsubmit=e=>{e.preventDefault();runForm(e.currentTarget,async b=>{const {code}=await api('/grants','POST',b);$('#inviteResult').innerHTML='<div class="notice"><label class="field">Código de un solo uso<input class="code" readonly value="'+esc(code)+'"></label><p class="help">Compartilo en privado con el encargado de '+esc(churchName(b.church))+'. Vence en siete días.</p></div>';await members();});};await members();
}
function edit(record){
 const r=record||{},f=(key,label,type='text',attrs='')=>'<label>'+label+'<input type="'+type+'" name="'+key+'" value="'+esc(r[key])+'" '+attrs+'></label>';
 modal(record?'Editar ficha':'Inscribir campista','<p class="modal-copy">'+esc(churchName(current))+'</p><form id="camper"><h3>Datos personales</h3>'+f('nombre','Nombre completo','text','required maxlength="120"')+'<div class="cols">'+f('nacimiento','Fecha de nacimiento','date','required max="'+session.day+'"')+'<label>Actividad<select name="actividad"><option>Campamento</option><option>Retiro de obreros y pastores</option></select></label></div><div id="assigned" class="help" aria-live="polite"></div><h3>Contacto y permisos</h3>'+f('responsable','Encargado legal','text','maxlength="120"')+'<div class="cols">'+f('emergencia','Contacto de emergencia','text','required maxlength="120"')+f('telefono','Teléfono de emergencia','tel','required minlength="8" maxlength="32"')+'</div><div class="cols"><label>Permiso de participación<select name="permiso">'+options(['Pendiente','Recibido'])+'</select></label><label>Uso de imagen<select name="imagen">'+options(['Pendiente','Autorizado','No autorizado'])+'</select></label></div><label>Indicaciones para el campamento (opcional)<textarea name="notas" maxlength="700" rows="2">'+esc(r.notas)+'</textarea></label><p class="help">Marcá «Recibido» cuando tengás la autorización correspondiente.</p><p class="error" role="alert"></p><div class="actions" style="margin-top:14px"><button class="primary" type="submit">Guardar ficha</button><button type="button" id="cancel" class="subtle">Cancelar</button></div></form>');
 const form=$('#camper'),input=form.elements,id=r.id||crypto.randomUUID(),church=current;
 if(r.retiro)input.actividad.selectedIndex=1;if(r.permiso)input.permiso.value=r.permiso;if(r.imagen)input.imagen.value=r.imagen;
 function assign(){const edad=ageOn(input.nacimiento.value,r.fecha||session.day),ret=input.actividad.selectedIndex===1,g=section(edad,ret);input.responsable.required=Number.isFinite(edad)&&edad<18;input.responsable.parentElement.hidden=Number.isFinite(edad)&&edad>=18;$('#assigned').textContent=g?(ret?'Retiro de obreros y pastores':'Grupo de '+g+' años')+' · '+edad+' años al inscribirse':(input.nacimiento.value?'Revisá la edad para la actividad elegida.':'El grupo aparecerá al elegir la fecha de nacimiento.');}
 input.nacimiento.oninput=assign;input.actividad.onchange=assign;assign();$('#cancel').onclick=()=>dlg.close();
 form.onsubmit=e=>{e.preventDefault();runForm(form,async b=>{const result=await api('/campers/'+church+'/'+id,'PUT',{...b,retiro:input.actividad.selectedIndex===1,revision:r.revision});records=[...records.filter(x=>x.id!==result.id),result];dlg.close();renderRows();notify('Ficha guardada.');});};
}
function renderRows(){
 if(!$('#rows'))return;const filter=$('#ageFilter').value,q=slug($('#camperSearch').value.trim());
 const rows=records.filter(r=>(!filter||r.grupo===filter)&&slug(r.nombre).includes(q)).sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
 $('#rows').innerHTML=rows.map(r=>'<div class="listrow"><span><strong>'+esc(r.nombre)+'</strong><small>'+esc(r.grupo)+(r.retiro?'':' años')+' · Permiso '+esc(r.permiso.toLowerCase())+'</small></span><button class="subtle" data-id="'+esc(r.id)+'">Ver ficha</button></div>').join('')||'<div class="empty">'+(records.length?'No hay fichas con estos filtros.':'Todavía no hay campistas inscritos en esta iglesia.')+'</div>';
}
async function route(){
 const gen=++generation,hash=decodeURI(location.hash.slice(1))||'inicio',church=hash.startsWith('iglesia/')?hash.slice(8):'';
 if(dlg.open)dlg.close();current=churchName(church)?church:'';records=[];panel.hidden=!current;$('#home').hidden=!!current;
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.hash==='#'+(current?'iglesias':hash)));
 if(!current){if(!['inicio','iglesias','grupos'].includes(hash))return;requestAnimationFrame(()=>{if(hash==='inicio')window.scrollTo(0,0);else document.getElementById(hash)?.scrollIntoView();});return;}
 window.scrollTo(0,0);
 panel.innerHTML='<a href="#iglesias" class="back"><span class="prev">'+icon('chev')+'</span>Volver al directorio</a><div class="eyebrow" style="margin-top:22px"><span class="line"></span>REGISTRO DE IGLESIA</div><div class="panel-head"><div><h1>'+esc(churchName(church))+'</h1><p>Campistas, grupos y permisos de la iglesia.</p></div><div id="panelAction"></div></div><div id="panelContent"></div>';
 if(!session.role||session.role==='church'&&session.church!==church){$('#panelContent').innerHTML='<div class="notice">'+(session.role?'Tu acceso corresponde a la iglesia de '+esc(churchName(session.church))+'.':'Ingresá con tu invitación para consultar o registrar campistas.')+'</div>';$('#panelAction').innerHTML='<button class="primary" id="insideAccess">Mi acceso</button>';$('#insideAccess').onclick=access;return;}
 $('#panelAction').innerHTML='<button class="primary" id="add">'+icon('plus')+'Inscribir campista</button>';$('#add').onclick=()=>edit(null);
 $('#panelContent').innerHTML='<div class="toolbar"><label class="search">'+icon('search')+'<input id="camperSearch" type="search" placeholder="Buscar campista…" aria-label="Buscar campista"></label><select style="width:auto" id="ageFilter" aria-label="Filtrar por grupo"><option value="">Todos los grupos</option>'+options(grupos)+'</select></div><div id="rows">Cargando fichas…</div>';
 $('#camperSearch').oninput=renderRows;$('#ageFilter').onchange=renderRows;$('#rows').onclick=e=>{const b=e.target.closest('[data-id]');if(b)edit(records.find(x=>x.id===b.dataset.id));};
 try{const data=await api('/campers/'+church);if(generation===gen){records=data;renderRows();}}catch(e){if(generation===gen)$('#rows').textContent=e.message;}
}
async function refresh(){session=await api('/session');$('#access span').textContent=demo?'Vista previa':session.role==='admin'?'Coordinación':session.role==='church'?'Mi iglesia':'Mi acceso';}
if(demo){const note=document.createElement('div');note.className='preview-note';note.textContent='Vista previa interactiva · Usá datos ficticios. Se borran al recargar.';document.body.prepend(note);}
directory();window.addEventListener('hashchange',route);refresh().catch(()=>notify('La conexión con el servidor no está disponible.')).finally(route);
