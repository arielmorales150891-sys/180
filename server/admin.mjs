import { SqliteStore } from './storage.mjs';
import { secret,digest } from './api.mjs';
const db=new SqliteStore(),code=secret(),id=crypto.randomUUID();
db.put('system','grant/'+id,{id,role:'admin',name:'Coordinación AVANCE'});
db.put('system','invite/'+await digest(code),{grant:id,used:false,exp:Date.now()+7*86400000});
db.close();
console.log('Abrí Mi acceso en el registro e ingresá este código privado de un solo uso:\n'+code);
