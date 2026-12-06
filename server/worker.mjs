import { api } from './api.mjs';
class BucketStore {
  constructor(bucket){this.bucket=bucket;}
  async get(ns,key){const r=await this.bucket.get(ns+'/'+key);return r?{value:await r.json(),version:r.etag}:null;}
  async put(ns,key,value,version){
    const onlyIf=version===null?{etagDoesNotMatch:'*'}:version===undefined?undefined:{etagMatches:version};
    return !!await this.bucket.put(ns+'/'+key,JSON.stringify(value),{onlyIf});
  }
  async del(ns,key){await this.bucket.delete(ns+'/'+key);}
  async list(ns,prefix){
    const result=[];let cursor;
    do{const page=await this.bucket.list({prefix:ns+'/'+prefix,cursor,limit:150});
      for(let i=0;i<page.objects.length;i+=12){
        const rows=await Promise.all(page.objects.slice(i,i+12).map(o=>this.get(ns,o.key.slice(ns.length+1))));result.push(...rows.filter(Boolean));
      }
      cursor=page.truncated?page.cursor:null;
    }while(cursor);return result;
  }
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 if(path.startsWith('/api/')){
  const owner=!!env.ADMIN_EMAIL && !!req.headers.get('oai-authenticated-user-id') && env.ADMIN_EMAIL.toLowerCase()===req.headers.get('oai-authenticated-user-email')?.toLowerCase();
  return api(req,new BucketStore(env.BUCKET),{owner,client:req.headers.get('cf-connecting-ip')});
 }
 const item=assets[path==='/'?'/index.html':path];
 if(!item)return new Response('No encontrado',{status:404});
 return new Response(Uint8Array.from(atob(item[1]),c=>c.charCodeAt(0)),{headers:{'Content-Type':item[0],'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
}};
