import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {extname} from 'node:path';
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.png':'image/png','.jpg':'image/jpeg'};
const assets={};
for(const file of await readdir('public')) if(types[extname(file)]) assets['/'+file]=[types[extname(file)],(await readFile('public/'+file)).toString('base64')];
const parts=[];
for(const file of ['public/catalogo.js','server/iglesias.mjs','server/api.mjs','server/worker.mjs']){
 const content=await readFile(file,'utf8');parts.push(content.replace(/^import .*;$/gm,'').replace(/^export (?=(const|function|async function) )/gm,''));
}
await mkdir('dist/server',{recursive:true});await writeFile('dist/server/index.js','const assets='+JSON.stringify(assets)+';\n'+parts.join('\n'));
