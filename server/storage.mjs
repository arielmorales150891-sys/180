import { iglesias } from './iglesias.mjs';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { slug } from '../public/catalogo.js';
export class SqliteStore {
  constructor(dir=process.env.DATA_DIR||'.data'){
    this.handles=new Map(); mkdirSync(resolve(dir),{recursive:true,mode:0o700});
    for(const name of ['system',...iglesias.map(slug)]){
      const db=new DatabaseSync(join(resolve(dir),name+'.sqlite'));
      db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS entries (key TEXT PRIMARY KEY, data TEXT NOT NULL, version TEXT NOT NULL)');
      this.handles.set(name,db);
    }
  }
  get(ns,key){const row=this.handles.get(ns).prepare('SELECT data,version FROM entries WHERE key=?').get(key);return row?{version:row.version,value:JSON.parse(row.data)}:null;}
  list(ns,prefix){return this.handles.get(ns).prepare('SELECT data,version FROM entries WHERE substr(key,1,?)=? ORDER BY key').all(prefix.length,prefix).map(r=>({value:JSON.parse(r.data),version:r.version}));}
  put(ns,key,value,expected){const db=this.handles.get(ns),v=JSON.stringify(value),revision=crypto.randomUUID();
    if(expected===null) return db.prepare('INSERT OR IGNORE INTO entries VALUES (?,?,?)').run(key,v,revision).changes===1;
    if(expected!==undefined) return db.prepare('UPDATE entries SET data=?,version=? WHERE key=? AND version=?').run(v,revision,key,expected).changes===1;
    db.prepare('INSERT INTO entries VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET data=excluded.data,version=excluded.version').run(key,v,revision);return true;
  }
  del(ns,key){this.handles.get(ns).prepare('DELETE FROM entries WHERE key=?').run(key);}
  close(){for(const db of this.handles.values())db.close();}
}
