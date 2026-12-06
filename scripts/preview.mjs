import {readFile,writeFile} from 'node:fs/promises';
const get=f=>readFile('public/'+f,'utf8');
let html=await get('index.html'),css=await get('style.css');
const logo='data:image/png;base64,'+(await readFile('public/logo.png')).toString('base64');
const photo='data:image/jpeg;base64,'+(await readFile('public/paisaje.jpg')).toString('base64');
css=css.replace('paisaje.jpg',photo);
const js='globalThis.AVANCE_PREVIEW=true;\n'+(await get('catalogo.js')).replace(/^export /gm,'')+'\n'+(await get('app.js')).replace(/^import .*?;$/gm,'');
html=html.replaceAll('logo.png',logo).replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>').replace('<script type="module" src="app.js"></script>',()=>'<script type="module">'+js+'</script>');
await writeFile(process.argv[2],html);
