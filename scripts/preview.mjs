import {readFile,writeFile} from 'node:fs/promises';
const get=f=>readFile('public/'+f,'utf8');
let html=await get('index.html'),css=await get('style.css');
const logo='data:image/png;base64,'+(await readFile('public/logo.png')).toString('base64');
const photo='data:image/jpeg;base64,'+(await readFile('public/paisaje.jpg')).toString('base64');
css=css.replace('paisaje.jpg',photo);
const embeddedForms=`document.addEventListener('click', event => {
  const button = event.target.closest('button[type="submit"]');
  if (!button?.form) return;
  event.preventDefault();
  if (button.form.reportValidity()) button.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}, true);`;
const inline=s=>s.replace(/^import .*?;$/gm,'').replace(/^export /gm,'');
const demoApi=[await readFile('server/iglesias.mjs','utf8'),await readFile('scripts/demo.mjs','utf8')].map(inline).join('\n');
const js=embeddedForms+'\n'+inline(await get('catalogo.js'))+'\n{\n'+demoApi+'\n}\n'+inline(await get('app.js'));
html=html.replaceAll('logo.png',logo).replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>').replace('<script type="module" src="app.js"></script>',()=>'<script type="module">'+js+'</script>');
await writeFile(process.argv[2],html);
