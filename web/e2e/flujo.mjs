// Prueba de punta a punta del formulario contra el proyecto real de Supabase.
// Uso: E2E_CLAVES='{"usuario":"contraseña",...}' node e2e/flujo.mjs [carpeta-capturas]
// Necesita la app servida en http://localhost:5180 (npm run build && npm run preview).
// Crea registros con el apellido «Prueba-E2E»; bórralos después.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';

const BASE = process.env.E2E_URL ?? 'http://localhost:5180';
const claves = JSON.parse(process.env.E2E_CLAVES ?? '{}');
const capturas = process.argv[2];
const navegador = await chromium.launch();
let paso = '';
const log = t => { paso = t; console.log('·', t); };

async function descargar(p, accion) {
  const [d] = await Promise.all([p.waitForEvent('download'), accion()]);
  const datos = readFileSync(await d.path());
  return { nombre: d.suggestedFilename(), datos };
}
const textoXlsx = datos => Object.values(unzipSync(new Uint8Array(datos))).map(x => strFromU8(x)).join('\n');

async function entrar(pagina, usuario) {
  await pagina.goto(BASE + '/#/');
  await pagina.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await pagina.getByLabel('Usuario').fill(usuario);
  await pagina.getByLabel('Contraseña').fill(claves[usuario]);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await pagina.getByText(usuario, { exact: true }).waitFor();
}

async function elegir(pagina, grupo, opcion) {
  await pagina.locator(`[data-campo="${grupo}"] label`, { hasText: new RegExp(`^${opcion}$`) }).click();
}

async function llenarBase(pagina, { nombre, anio, mes = '3', dia = '15', tipo = 'Campista' }) {
  await elegir(pagina, 'tipo', tipo);
  await pagina.locator('#nombre').fill(nombre);
  await pagina.locator('#apellido').fill('Prueba-E2E');
  await pagina.locator('#segundo_apellido').fill('Mora');
  await pagina.locator('#telefono').fill('8888-1234');
  await elegir(pagina, 'genero', 'Mujer');
  await pagina.locator('#dia').selectOption(dia);
  await pagina.locator('#mes').selectOption(mes);
  await pagina.locator('#anio').selectOption(anio);
  if (await pagina.locator('[data-campo="telefono_de"]').count()) await elegir(pagina, 'telefono_de', 'Madre');
  await elegir(pagina, 'padecimientos', 'No');
  await elegir(pagina, 'alergias', 'No');
  await pagina.locator('#emergencia1_nombre').fill('María Mora');
  await pagina.locator('#emergencia1_telefono').fill('8888 4321');
  await elegir(pagina, 'autoriza_traslado', 'Sí');
}

try {
  const anio = new Date().getFullYear();
  const pagina = await navegador.newPage({ viewport: { width: 1280, height: 900 } });

  log('login incorrecto');
  await pagina.goto(BASE);
  await pagina.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await pagina.getByLabel('Usuario').fill('alajuela.c0608');
  await pagina.getByLabel('Contraseña').fill('incorrecta');
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await pagina.getByText('Usuario o contraseña incorrectos.').waitFor();

  log('login de campamento específico (Alajuela 6-8)');
  await entrar(pagina, 'alajuela.c0608');
  await pagina.getByText('Alajuela · 6-8 años').waitFor();

  log('formulario vacío muestra errores');
  await pagina.getByRole('button', { name: '+ Nuevo registro' }).click();
  assert.equal(await pagina.locator('.fijo').first().textContent(), 'Alajuela');
  assert.equal(await pagina.locator('.fijo').nth(1).textContent(), '6-8 años');
  assert.equal(await pagina.locator('[data-campo="tipo"] label', { hasText: 'Staff' }).count(), 0, 'Staff no debe aparecer');
  await pagina.getByRole('button', { name: 'Guardar registro' }).click();
  await pagina.getByText(/Faltan o hay que corregir \d+ datos/).waitFor();
  assert.ok(await pagina.locator('.error-campo').count() >= 10);

  log('campista de 7 años: encargado, cédula y retiro visibles');
  await llenarBase(pagina, { nombre: 'Ana', anio: String(anio - 8) });
  await pagina.getByText('Edad: 7 años').or(pagina.getByText('Edad: 8 años')).waitFor();
  assert.equal(await pagina.getByLabel('Cédula del encargado legal').count(), 1);
  assert.equal(await pagina.locator('#retiro1_nombre').count(), 1);
  await pagina.getByRole('button', { name: 'Guardar registro' }).click();
  await pagina.getByText(/Faltan o hay que corregir/).waitFor();
  for (const id of ['encargado_nombre', 'cedula', 'retiro1_nombre', 'retiro1_telefono'])
    assert.equal(await pagina.locator(`[data-campo="${id}"].con-error`).count(), 1, `falta error en ${id}`);
  await pagina.locator('#encargado_nombre').fill('María Mora');
  await pagina.locator('#cedula').fill('1-0234-0567');
  await pagina.locator('#retiro1_nombre').fill('José Pérez');
  await pagina.locator('#retiro1_telefono').fill('87654321');

  log('alergias: lista editable');
  await elegir(pagina, 'alergias', 'Sí');
  await pagina.locator('#alergias_detalle').fill('Penicilina');
  await pagina.locator('#alergias_detalle').press('Enter');
  await pagina.locator('#alergias_detalle').fill('penicilina');
  await pagina.getByRole('button', { name: 'Agregar' }).first().click();
  await pagina.locator('#alergias_detalle').fill('Sulfas');
  await pagina.locator('#alergias_detalle').press('Enter');
  await pagina.getByText('2 medicamentos').waitFor();
  await pagina.locator('#limites_actividades').fill('Nadar');
  await pagina.locator('#limites_actividades').press('Enter');
  await elegir(pagina, 'padecimientos', 'Sí');
  await pagina.locator('#padecimientos_detalle').fill('Asma leve');
  await pagina.getByText('₡18 850').waitFor();
  if (capturas) await pagina.screenshot({ path: `${capturas}/formulario.png`, fullPage: true });

  log('guardar campista');
  await pagina.getByRole('button', { name: 'Guardar registro' }).click();
  await pagina.getByText('Registro guardado').waitFor();
  const codigo = await pagina.locator('.codigo strong').textContent();
  assert.match(codigo, /^APM\d{6}$/);
  if (capturas) await pagina.screenshot({ path: `${capturas}/guardado.png` });

  log('campista de 12 años en 6-8: advertencia y pendiente');
  await pagina.getByRole('button', { name: 'Registrar otra persona' }).click();
  await llenarBase(pagina, { nombre: 'Beatriz', anio: String(anio - 13) });
  await pagina.getByText(/no corresponde a 6-8 años/).waitFor();
  await pagina.locator('#encargado_nombre').fill('Carlos Mora');
  await pagina.locator('#cedula').fill('2-0345-0678');
  await pagina.locator('#retiro1_nombre').fill('Carlos Mora');
  await pagina.locator('#retiro1_telefono').fill('87654322');
  await pagina.getByRole('button', { name: 'Guardar registro' }).click();
  await pagina.getByText('pendiente de revisión').waitFor();

  log('líder: no pide encargado, cédula ni retiro');
  await pagina.getByRole('button', { name: 'Registrar otra persona' }).click();
  await llenarBase(pagina, { nombre: 'Carla', anio: String(anio - 35), tipo: 'Líder' });
  assert.equal(await pagina.locator('#encargado_nombre').count(), 0);
  assert.equal(await pagina.locator('#cedula').count(), 0);
  assert.equal(await pagina.locator('#retiro1_nombre').count(), 0);
  await pagina.getByRole('button', { name: 'Guardar registro' }).click();
  await pagina.getByText('Registro guardado').waitFor();

  log('lista: campistas, líderes y resaltado de pendiente');
  await pagina.getByRole('button', { name: 'Volver a la lista' }).click();
  await pagina.locator('.registros li').first().waitFor();
  // Solo los registros de esta prueba (la base puede tener inscripciones reales).
  await pagina.getByLabel('Buscar').fill('Prueba-E2E');
  assert.equal(await pagina.locator('.registros li').count(), 2);
  assert.equal(await pagina.locator('.registros li.pendiente').count(), 1);
  await pagina.getByRole('tab', { name: /Líderes/ }).click();
  assert.equal(await pagina.locator('.registros li').count(), 1);
  await pagina.getByRole('tab', { name: /Campistas/ }).click();
  await pagina.getByLabel('Buscar').fill('beatriz');
  assert.equal(await pagina.locator('.registros li').count(), 1);
  if (capturas) await pagina.screenshot({ path: `${capturas}/lista.png` });
  await pagina.getByLabel('Buscar').fill('');

  log('editar un registro');
  await pagina.getByRole('button', { name: /Ana/ }).click();
  await pagina.locator('#nombre').waitFor();
  assert.equal(await pagina.locator('#nombre').inputValue(), 'Ana');
  await pagina.getByText('Penicilina').waitFor();
  await pagina.locator('#nombre').fill('Ana Lucía');
  await pagina.getByRole('button', { name: 'Guardar cambios' }).click();
  await pagina.getByText('Registro guardado').waitFor();
  assert.equal(await pagina.locator('.codigo strong').textContent(), codigo, 'el ID no cambia al editar');

  log('celular: el formulario cabe sin desbordar');
  const movil = await navegador.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await entrar(movil, 'alajuela.c0608');
  await movil.goto(BASE + '/#/nuevo');
  await movil.locator('#nombre').waitFor();
  assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'hay desborde horizontal');
  if (capturas) await movil.screenshot({ path: `${capturas}/movil.png`, fullPage: true });

  log('otra iglesia (Aserrí) no ve los registros de Alajuela');
  const otra = await navegador.newPage();
  await entrar(otra, 'aserri.general');
  await otra.getByText('Todavía no hay registros.').waitFor();

  log('Alajuela general ve los de Alajuela y puede elegir campamento');
  const general = await navegador.newPage();
  await entrar(general, 'alajuela.general');
  await general.locator('.registros li').first().waitFor();
  await general.getByLabel('Buscar').fill('Prueba-E2E');
  assert.equal(await general.locator('.registros li').count(), 2);
  log('Alajuela general: exportar la lista a Excel, por campamento');
  const xg = await descargar(general, () => general.getByRole('button', { name: 'Exportar a Excel' }).click());
  assert.match(xg.nombre, /^Inscritos 180 - Alajuela - \d{4}-\d{2}-\d{2}\.xlsx$/);
  const tg = textoXlsx(xg.datos);
  assert.ok(tg.includes('Campamento 6-8 años') && tg.includes('Prueba-E2E') && tg.includes('Madre') && tg.includes('Penicilina'));
  assert.ok(!/ALAJUELA \(/.test(tg), 'las iglesias no llevan título por iglesia');
  await general.getByRole('button', { name: '+ Nuevo registro' }).click();
  const opciones = await general.locator('#campamento_id option').allTextContents();
  assert.ok(opciones.includes('20-25 años') && !opciones.includes('Obreros y pastores'));

  log('Enfermería: ve todo en solo lectura');
  const enf = await navegador.newPage();
  await entrar(enf, 'enfermeria180');
  await enf.locator('.registros li').first().waitFor();
  assert.equal(await enf.getByRole('button', { name: '+ Nuevo registro' }).count(), 0);
  assert.equal(await enf.getByRole('button', { name: 'Exportar a Excel' }).count(), 0);
  await enf.getByLabel('Buscar').fill('Ana Lucía');
  await enf.locator('.registros li button').first().click();
  await enf.locator('#nombre').waitFor();
  assert.ok(await enf.locator('#nombre').isDisabled());
  assert.equal(await enf.getByRole('button', { name: 'Guardar cambios' }).count(), 0);
  log('Enfermería: notas del historial médico');
  const notas = enf.locator('#nota_enfermeria');
  await enf.waitForFunction(() => document.querySelector('#nota_enfermeria')?.disabled === false);
  await notas.fill('Sábado 10:00: dolor de cabeza, acetaminofén 500 mg. E2E');
  await enf.getByRole('button', { name: 'Guardar nota' }).click();
  await enf.getByText('Nota guardada.').waitFor();
  await enf.reload();
  await enf.locator('#nombre').waitFor();
  await enf.getByText(/^Actualizada el /).waitFor();
  assert.equal(await notas.inputValue(), 'Sábado 10:00: dolor de cabeza, acetaminofén 500 mg. E2E');
  log('Enfermería: exportar la ficha como imagen, sin costo');
  assert.equal(await enf.locator('.costo').count(), 0, 'Enfermería no ve el costo');
  const img = await descargar(enf, () => enf.getByRole('button', { name: 'Exportar imagen' }).click());
  assert.match(img.nombre, /^Ficha [A-Z]{3}\d{6}\.png$/);
  assert.equal(img.datos.subarray(1, 4).toString(), 'PNG');
  if (capturas) await enf.screenshot({ path: `${capturas}/enfermeria-ficha.png` });
  if (capturas) (await import('node:fs')).writeFileSync(`${capturas}/ficha-enfermeria.png`, img.datos);

  log('Obreros y pastores: solo cantidad');
  const obreros = await navegador.newPage();
  await entrar(obreros, 'sierpe.obreros');
  await obreros.getByLabel('Cantidad').fill('5');
  await obreros.getByRole('button', { name: 'Guardar cantidad' }).click();
  await obreros.getByText('Cantidad guardada.').waitFor();

  log('admin ve Staff y elige iglesia');
  const admin = await navegador.newPage();
  await entrar(admin, 'admin180');
  log('admin no ve las notas de Enfermería');
  await admin.getByLabel('Buscar').fill('Ana Lucía');
  await admin.locator('.registros li button').first().click();
  await admin.locator('#nombre').waitFor();
  assert.equal(await admin.locator('#nota_enfermeria').count(), 0);
  assert.equal(await admin.getByText('Notas de Enfermería').count(), 0);
  await admin.getByRole('button', { name: 'Cancelar' }).click();
  await admin.getByLabel('Buscar').fill('');
  log('admin: exportar la lista por iglesia y campamento');
  await admin.locator('.registros li').first().waitFor();
  const xa = await descargar(admin, () => admin.getByRole('button', { name: 'Exportar a Excel' }).click());
  const ta = textoXlsx(xa.datos);
  assert.ok(ta.includes('ALAJUELA (') && ta.includes('   Campamento 6-8 años (') && ta.includes('Prueba-E2E'));
  await admin.getByRole('button', { name: '+ Nuevo registro' }).click();
  await admin.locator('#iglesia_id').waitFor();
  await admin.locator('#campamento_id').selectOption({ label: '6-8 años' });
  assert.equal(await admin.locator('[data-campo="tipo"] label', { hasText: 'Staff' }).count(), 1);

  console.log('\nTODO EL FLUJO FUNCIONA');
} catch (e) {
  console.error(`\nFALLÓ en «${paso}»:`, e.message);
  process.exitCode = 1;
} finally {
  await navegador.close();
}
