import { SqliteStore } from './storage.mjs';
import { secret,issueKey } from './api.mjs';
const db=new SqliteStore(),code=secret(),id=crypto.randomUUID();
try {
  await issueKey(db,{id,role:'admin',name:'Coordinación AVANCE'},code);
  console.log('Clave privada de administración general (guardala en un lugar seguro):\n'+code);
} finally { db.close(); }
