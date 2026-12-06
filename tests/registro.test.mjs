import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SqliteStore} from '../server/storage.mjs';
import {api} from '../server/api.mjs';
import {ageOn,section,grupos,iglesias} from '../public/catalogo.js';
test('grupos, cumpleaños y fechas imposibles',()=>{
 assert.equal(iglesias.length,31);
 for(const [lo,hi,index] of [[6,8,0],[9,10,1],[11,12,2],[13,14,3],[15,16,4],[17,19,5],[20,25,6]]) for(let n=lo;n<=hi;n++)assert.equal(section(n,false),grupos[index]);
 assert.equal(section(26,false),null);assert.equal(section(5,false),null);assert.equal(section(45,true),grupos[7]);
 assert.equal(ageOn('2010-12-07','2026-12-06'),15);assert.equal(ageOn('2010-12-06','2026-12-06'),16);assert.ok(Number.isNaN(ageOn('2010-02-29','2026-12-06')));
});
test('invitaciones, aislamiento, permisos, concurrencia y persistencia',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'avance-'));let db=new SqliteStore(dir);
 const target='https://campamentos.example';
 const call=(path,{method='GET',data,cookie='',owner=false,origin=target}={})=>api(new Request(target+'/api'+path,{method,headers:{origin,cookie,'content-type':'application/json'},body:data?JSON.stringify(data):undefined}),db,{owner});
 try{
  assert.equal((await readdir(dir)).filter(n=>n.endsWith('.sqlite')).length,32);
  assert.equal((await call('/campers/alajuela')).status,401);
  const invite=await call('/grants',{method:'POST',owner:true,data:{name:'Responsable ficticio',church:'alajuela'}});
  assert.equal(invite.status,201);const {code}=await invite.json();
  const login=await call('/login',{method:'POST',data:{code}});assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  assert.equal((await call('/login',{method:'POST',data:{code}})).status,401);
  const id=crypto.randomUUID(),path='/campers/alajuela/'+id;
  const data={nombre:'Ficha de prueba',nacimiento:'2015-05-01',emergencia:'Contacto de prueba',telefono:'88888888',permiso:'Pendiente',responsable:'Encargado de prueba',imagen:'No autorizado'};
  assert.equal((await call(path,{method:'PUT',data:{...data,responsable:''},cookie})).status,422);
  assert.equal((await call('/campers/pavas/'+id,{method:'PUT',data,cookie})).status,403);
  assert.equal((await call(path,{method:'PUT',data,cookie,origin:'https://otra.example'})).status,403);
  const created=await call(path,{method:'PUT',data,cookie});assert.equal(created.status,201);
  const record=await created.json();assert.equal(record.nombre,data.nombre);
  assert.equal((await call('/campers/pavas',{cookie})).status,403);
  assert.deepEqual(await (await call('/campers/pavas',{owner:true})).json(),[]);
  const changed=await call(path,{method:'PUT',data:{...record,permiso:'Recibido'},cookie});assert.equal(changed.status,200);
  assert.equal((await call(path,{method:'PUT',data:record,cookie})).status,409);
  db.close();db=new SqliteStore(dir);
  assert.equal((await (await call('/campers/alajuela',{cookie})).json())[0].permiso,'Recibido');
  const [grant]=await (await call('/grants',{owner:true})).json();await call('/revoke/'+grant.id,{owner:true,method:'POST',data:{}});
  assert.equal((await call('/campers/alajuela',{cookie})).status,401);
 }finally{db.close();await rm(dir,{recursive:true,force:true});}
});
