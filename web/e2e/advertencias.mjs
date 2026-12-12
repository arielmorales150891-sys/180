// Prueba de punta a punta de las advertencias de edad contra el proyecto real de Supabase.
// Uso: E2E_CLAVES='{"usuario":"contraseña",...}' node e2e/advertencias.mjs [carpeta-capturas]
// Cuentas usadas: alajuela.c0608, aserri.general, admin180, admin180.config, enfermeria180.
// Crea registros con apellido «Prueba-E2E» y los borra al final.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.env.E2E_URL ?? 'http://localhost:5180';
const SUPABASE = 'https://ihqrkabganzuyzdpdiem.supabase.co';
const CLAVE_PUBLICA = 'sb_publishable_Z3e6rW7TLfSkEf_0eAJ2kQ_MWaNKPGz';
const claves = JSON.parse(process.env.E2E_CLAVES ?? '{}');
const capturas = process.argv[2];
const navegador = await chromium.launch();
let paso = '';
const log = t => { paso = t; console.log('·', t); };

async function pagina(opciones = { viewport: { width: 1280, height: 900 } }) {
  const p = await navegador.newPage(opciones);
  p.on('dialog', d => d.accept());
  return p;
}
async function entrar(p, usuario) {
  await p.goto(BASE + '/#/');
  await p.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await p.getByLabel('Usuario').fill(usuario);
  await p.getByLabel('Contraseña').fill(claves[usuario]);
  await p.getByRole('button', { name: 'Entrar' }).click();
  await p.getByText(usuario, { exact: true }).waitFor();
}
async function api(p, metodo, ruta, cuerpo) {
  const r = await p.evaluate(async ({ SUPABASE, CLAVE_PUBLICA, metodo, ruta, cuerpo }) => {
    const clave = Object.keys(localStorage).find(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
    const token = JSON.parse(localStorage.getItem(clave)).access_token;
    const res = await fetch(SUPABASE + '/rest/v1/' + ruta, { method: metodo, body: cuerpo && JSON.stringify(cuerpo),
      headers: { authorization: 'Bearer ' + token, apikey: CLAVE_PUBLICA, 'content-type': 'application/json', prefer: 'return=representation' } });
    return { estado: res.status, cuerpo: await res.text() };
  }, { SUPABASE, CLAVE_PUBLICA, metodo, ruta, cuerpo });
  if (r.estado >= 300) throw new Error(`${metodo} ${ruta}: ${r.estado} ${r.cuerpo}`);
  return JSON.parse(r.cuerpo || 'null');
}
const idDe = async (p, tabla, nombre) => (await api(p, 'GET', `${tabla}?select=id&nombre=eq.${encodeURIComponent(nombre)}`))[0].id;
const ficha = (iglesia_id, campamento_id, nombre, fecha_nacimiento) => ({
  iglesia_id, campamento_id, tipo: 'campista', nombre, apellido: 'Prueba-E2E', segundo_apellido: 'Mora', telefono: '88881234', telefono_de: 'Madre',
  genero: 'mujer', fecha_nacimiento, encargado_nombre: 'María Mora', cedula: '101110111', limites_actividades: [],
  padecimientos: false, alergias: false, alergias_detalle: [], emergencia1_nombre: 'María Mora', emergencia1_telefono: '88884321',
  autoriza_traslado: true, retiro1_nombre: 'José Mora', retiro1_telefono: '88884322',
});
const insignia = p => p.getByRole('link', { name: /Advertencias/ }).locator('.insignia');
const fila = (p, nombre) => p.locator('.lista-advertencias li', { hasText: nombre });

let cfg;
try {
  log('limpieza previa');
  cfg = await pagina();
  await entrar(cfg, 'admin180.config');
  await api(cfg, 'DELETE', 'registros?apellido=eq.Prueba-E2E');

  log('datos: dos fuera de rango en Alajuela 6-8, uno en Aserrí 9-10 y uno en rango');
  const ala = await pagina();
  await entrar(ala, 'alajuela.c0608');
  const ALA = await idDe(ala, 'iglesias', 'Alajuela'), C68 = await idDe(ala, 'campamentos', '6-8 años');
  const [pablo] = await api(ala, 'POST', 'registros', ficha(ALA, C68, 'Pablo', '2014-06-01'));   // 12 años al 18 ene 2027
  const [rosa] = await api(ala, 'POST', 'registros', ficha(ALA, C68, 'Rosa', '2021-06-01'));     // 5 años
  const [ana] = await api(ala, 'POST', 'registros', ficha(ALA, C68, 'Ana', '2019-06-01'));       // 7 años
  const ase = await pagina();
  await entrar(ase, 'aserri.general');
  const [sofia] = await api(ase, 'POST', 'registros', ficha(await idDe(ase, 'iglesias', 'Aserrí'), await idDe(ase, 'campamentos', '9-10 años'), 'Sofía', '2011-06-01'));
  assert.deepEqual([pablo.estado, rosa.estado, ana.estado, sofia.estado], ['pendiente_revision', 'pendiente_revision', 'aprobado', 'pendiente_revision']);

  log('una iglesia no puede aceptar su propia advertencia');
  const [intento] = await api(ala, 'PATCH', `registros?id=eq.${pablo.id}`, { estado: 'aprobado' });
  assert.equal(intento.estado, 'pendiente_revision');

  log('admin: contador en el menú y lista de pendientes');
  const admin = await pagina();
  await entrar(admin, 'admin180');
  await insignia(admin).filter({ hasText: '3' }).waitFor();
  await admin.getByRole('link', { name: /Advertencias/ }).click();
  await admin.getByRole('heading', { name: 'Advertencias de edad' }).waitFor();
  await admin.locator('.lista-advertencias li').first().waitFor();
  assert.equal(await admin.locator('.lista-advertencias li').count(), 3);
  await fila(admin, 'Pablo').getByText('4 años mayor').waitFor();
  await fila(admin, 'Rosa').getByText('1 año menor').waitFor();
  await fila(admin, 'Sofía').getByText('5 años mayor').waitFor();
  await fila(admin, 'Pablo').getByText('el campamento es de 6 a 8').waitFor();
  assert.equal(await fila(admin, 'Ana').count(), 0, 'los que están en rango no aparecen');
  await admin.getByLabel('Iglesia').selectOption({ label: 'Aserrí' });
  assert.equal(await admin.locator('.lista-advertencias li').count(), 1);
  await admin.getByLabel('Iglesia').selectOption('todas');
  if (capturas) await admin.screenshot({ path: `${capturas}/advertencias.png`, fullPage: true });

  log('admin acepta una');
  await fila(admin, 'Pablo').getByRole('button', { name: 'Aceptar' }).click();
  await admin.getByText('Se aceptó 1 registro. Ya no aparecen resaltados.').waitFor();
  await insignia(admin).filter({ hasText: '2' }).waitFor();
  assert.equal(await fila(admin, 'Pablo').count(), 0);
  await admin.getByRole('tab', { name: /Aceptadas/ }).click();
  await fila(admin, 'Pablo').getByText(/aceptado por admin180/).waitFor();

  log('para la iglesia, el aceptado deja de estar resaltado y el otro sigue');
  await ala.goto(BASE + '/#/');
  await ala.reload();
  await ala.locator('.registros li').first().waitFor();
  assert.equal(await ala.locator('.registros li.pendiente', { hasText: 'Pablo' }).count(), 0);
  assert.equal(await ala.locator('.registros li.pendiente', { hasText: 'Rosa' }).count(), 1);

  log('la iglesia ve el aviso en la ficha pero no puede aceptar');
  await ala.goto(BASE + `/#/registro/${rosa.id}`);
  await ala.getByText(/Solo la administración puede aceptarlo/).waitFor();
  assert.equal(await ala.getByRole('button', { name: 'Aceptar edad' }).count(), 0);

  log('admin acepta varias a la vez');
  await admin.getByRole('tab', { name: /Pendientes/ }).click();
  await admin.getByLabel(/Elegir todas/).check();
  await admin.getByRole('button', { name: 'Aceptar seleccionadas (2)' }).click();
  await admin.getByText('Se aceptaron 2 registros. Ya no aparecen resaltados.').waitFor();
  await admin.getByText('✓ No hay advertencias pendientes.').waitFor();
  await insignia(admin).waitFor({ state: 'detached' });

  log('devolver a pendiente');
  await admin.getByRole('tab', { name: /Aceptadas/ }).click();
  assert.equal(await admin.locator('.lista-advertencias li').count(), 3);
  await fila(admin, 'Rosa').getByRole('button', { name: 'Devolver a pendiente' }).click();
  await admin.getByText('1 registro volvió a pendiente de revisión.').waitFor();
  await insignia(admin).filter({ hasText: '1' }).waitFor();

  log('aceptar desde la ficha del registro');
  await admin.getByRole('tab', { name: /Pendientes/ }).click();
  await fila(admin, 'Rosa').getByRole('button', { name: /Rosa/ }).click();
  await admin.getByRole('button', { name: 'Aceptar edad' }).click();
  await admin.getByText('✓ La administración aceptó la edad fuera de rango.').waitFor();
  await admin.locator('#nombre').fill('Rosa María');
  await admin.getByRole('button', { name: 'Guardar cambios' }).click();
  await admin.getByText('Registro guardado').waitFor();
  assert.equal(await admin.getByText('pendiente de revisión').count(), 0, 'guardar después de aceptar no la reabre');
  await admin.getByRole('button', { name: 'Volver a la lista' }).click();
  await insignia(admin).waitFor({ state: 'detached' });

  log('cambiar la fecha de nacimiento reabre la advertencia');
  const [pabloEditado] = await api(ala, 'PATCH', `registros?id=eq.${pablo.id}`, { fecha_nacimiento: '2014-05-31' });
  assert.equal(pabloEditado.estado, 'pendiente_revision');
  await admin.goto(BASE + '/#/advertencias');
  await admin.reload();
  await fila(admin, 'Pablo').waitFor();
  await insignia(admin).filter({ hasText: '1' }).waitFor();

  log('Enfermería no tiene la pestaña');
  const enf = await pagina();
  await entrar(enf, 'enfermeria180');
  await enf.goto(BASE + '/#/advertencias');
  await enf.getByRole('heading', { name: 'Campistas' }).waitFor();
  await enf.locator('.registros li.pendiente', { hasText: 'Pablo' }).waitFor();

  log('celular: la lista cabe en la pantalla');
  const movil = await pagina({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await entrar(movil, 'admin180');
  await movil.goto(BASE + '/#/advertencias');
  await movil.locator('.lista-advertencias li').first().waitFor();
  assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'hay desborde horizontal');
  if (capturas) await movil.screenshot({ path: `${capturas}/advertencias-movil.png` });

  log('limpieza');
  await api(cfg, 'DELETE', 'registros?apellido=eq.Prueba-E2E');
  console.log('\nLAS ADVERTENCIAS FUNCIONAN');
} catch (e) {
  console.error(`\nFALLÓ en «${paso}»:`, e.message);
  process.exitCode = 1;
} finally {
  await navegador.close();
}
