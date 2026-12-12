// Prueba de punta a punta de la subida de documentos contra el proyecto real de Supabase.
// Uso: E2E_CLAVES='{"usuario":"contraseña",...}' node e2e/documentos.mjs <carpeta-archivos> [carpeta-capturas]
// <carpeta-archivos> debe tener: permiso.pdf, cedula-grande.jpg (>10 MB), cedula-nueva.png, programa.exe.
// Necesita la app servida en http://localhost:5180. Crea un registro con apellido «Prueba-E2E» y lo borra al final.
import { createRequire } from 'node:module';
import { statSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.env.E2E_URL ?? 'http://localhost:5180';
const SUPABASE = 'https://ihqrkabganzuyzdpdiem.supabase.co';
const claves = JSON.parse(process.env.E2E_CLAVES ?? '{}');
const [archivos, capturas] = process.argv.slice(2);
const archivo = n => `${archivos}/${n}`;
const navegador = await chromium.launch();
let paso = '';
const log = t => { paso = t; console.log('·', t); };

async function entrar(pagina, usuario) {
  await pagina.goto(BASE + '/#/');
  await pagina.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await pagina.getByLabel('Usuario').fill(usuario);
  await pagina.getByLabel('Contraseña').fill(claves[usuario]);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await pagina.getByText(usuario, { exact: true }).waitFor();
}
const elegir = (pagina, grupo, opcion) => pagina.locator(`[data-campo="${grupo}"] label`, { hasText: new RegExp(`^${opcion}$`) }).click();
const doc = (pagina, clase) => pagina.locator(`[data-campo="doc-${clase}"]`);

/** Llama a la API de Storage con la sesión del usuario que tiene abierta la página. */
async function storage(pagina, metodo, ruta, cuerpo) {
  return pagina.evaluate(async ({ SUPABASE, metodo, ruta, cuerpo }) => {
    const clave = Object.keys(localStorage).find(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
    const token = clave ? JSON.parse(localStorage.getItem(clave)).access_token : '';
    const r = await fetch(SUPABASE + '/storage/v1/' + ruta, {
      method: metodo, body: cuerpo && JSON.stringify(cuerpo),
      headers: { authorization: 'Bearer ' + token, apikey: 'sb_publishable_Z3e6rW7TLfSkEf_0eAJ2kQ_MWaNKPGz', 'content-type': 'application/json' },
    });
    return { estado: r.status, texto: await r.text() };
  }, { SUPABASE, metodo, ruta, cuerpo });
}

async function abrirRegistro(pagina, nombre) {
  await pagina.goto(BASE + '/#/');
  await pagina.getByRole('button', { name: new RegExp(nombre) }).click();
  await pagina.locator('#nombre').waitFor();
}

try {
  const anio = new Date().getFullYear();
  const pagina = await navegador.newPage({ viewport: { width: 1280, height: 900 } });
  pagina.on('dialog', d => d.accept());

  log('limpia restos de corridas anteriores (registro y archivos)');
  await entrar(pagina, 'alajuela.c0608');
  await pagina.locator('.registros, .vacio').first().waitFor();
  while (await pagina.locator('.registros li', { hasText: 'Prueba-E2E' }).count()) {
    await pagina.locator('.registros li', { hasText: 'Prueba-E2E' }).first().getByRole('button').first().click();
    await pagina.getByRole('button', { name: 'Eliminar' }).click();
    await pagina.getByRole('button', { name: '+ Nuevo registro' }).waitFor();
    await pagina.waitForTimeout(800);
  }

  log('Alajuela 6-8: nuevo campista con permiso (PDF) y cédula (foto de 12 MB)');
  await pagina.getByRole('button', { name: '+ Nuevo registro' }).click();
  await elegir(pagina, 'tipo', 'Campista');
  assert.equal(await doc(pagina, 'permiso').getByText('Falta').count(), 1, 'debe advertir que falta');
  await pagina.locator('#nombre').fill('Dana');
  await pagina.locator('#apellido').fill('Prueba-E2E');
  await pagina.locator('#segundo_apellido').fill('Solís');
  await pagina.locator('#telefono').fill('88881234');
  await elegir(pagina, 'genero', 'Mujer');
  await pagina.locator('#dia').selectOption('2');
  await pagina.locator('#mes').selectOption('5');
  await pagina.locator('#anio').selectOption(String(anio - 8));
  await elegir(pagina, 'telefono_de', 'Madre');
  await pagina.locator('#encargado_nombre').fill('Laura Solís');
  await pagina.locator('#cedula').fill('1-1111-1111');
  await elegir(pagina, 'padecimientos', 'No');
  await elegir(pagina, 'alergias', 'No');
  await pagina.locator('#emergencia1_nombre').fill('Laura Solís');
  await pagina.locator('#emergencia1_telefono').fill('88884321');
  await elegir(pagina, 'autoriza_traslado', 'Sí');
  await pagina.locator('#retiro1_nombre').fill('Laura Solís');
  await pagina.locator('#retiro1_telefono').fill('88884321');

  log('rechaza un archivo que no es foto, PDF ni Word');
  await pagina.locator('#doc-permiso').setInputFiles(archivo('programa.exe'));
  await doc(pagina, 'permiso').getByText('Ese tipo de archivo no se acepta').waitFor();

  await pagina.locator('#doc-permiso').setInputFiles(archivo('permiso.pdf'));
  await pagina.locator('#doc-cedula').setInputFiles(archivo('cedula-grande.jpg'));
  await doc(pagina, 'cedula').getByText('Se subirá al guardar').waitFor();
  assert.equal(await doc(pagina, 'permiso').getByText('Ese tipo de archivo').count(), 0, 'el error se limpia');
  await doc(pagina, 'cedula').locator('img').waitFor();
  if (capturas) await pagina.locator('.seccion.documentos').screenshot({ path: `${capturas}/documentos-nuevos.png` });

  await pagina.getByRole('button', { name: 'Guardar registro' }).click();
  await pagina.getByText('Registro guardado').waitFor({ timeout: 60_000 });
  assert.equal(await pagina.locator('.resultado .resumen-errores').count(), 0, 'no debe haber aviso de documentos');

  log('la lista ya no marca que falten documentos');
  await pagina.getByRole('button', { name: 'Volver a la lista' }).click();
  const fila = pagina.locator('.registros li', { hasText: 'Dana' });
  await fila.waitFor();
  assert.equal(await fila.getByText(/Falta/).count(), 0);

  log('al abrirlo: ambos adjuntos, miniatura con enlace firmado y la foto reducida');
  await abrirRegistro(pagina, 'Dana');
  await doc(pagina, 'permiso').getByText('✓ Adjunto').waitFor();
  await doc(pagina, 'cedula').getByText('✓ Adjunto').waitFor();
  const miniatura = doc(pagina, 'cedula').locator('img');
  await miniatura.waitFor();
  const src = await miniatura.getAttribute('src');
  assert.match(src, /\/storage\/v1\/object\/sign\/documentos\/[0-9a-f-]{36}\/cedula-/);
  const rutaCedula = decodeURIComponent(src.split('/object/sign/documentos/')[1].split('?')[0]);
  const foto = await pagina.evaluate(async u => { const r = await fetch(u); const b = await r.blob(); return { tipo: b.type, bytes: b.size }; }, src);
  assert.equal(foto.tipo, 'image/jpeg');
  assert.ok(foto.bytes < statSync(archivo('cedula-grande.jpg')).size / 3, `la foto no se redujo (${foto.bytes} bytes)`);
  console.log(`  foto de ${(statSync(archivo('cedula-grande.jpg')).size / 1048576).toFixed(1)} MB guardada en ${(foto.bytes / 1048576).toFixed(2)} MB`);

  log('Ver abre el PDF con un enlace temporal');
  const [respuesta] = await Promise.all([
    pagina.context().waitForEvent('response', r => /\/storage\/v1\/object\/sign\/documentos\/.*permiso-.*\.pdf\?token=/.test(r.url())),
    doc(pagina, 'permiso').getByRole('button', { name: 'Ver' }).click(),
  ]);
  assert.equal(respuesta.status(), 200);
  assert.equal(respuesta.headers()['content-type'], 'application/pdf');
  for (const p of pagina.context().pages()) if (p !== pagina) await p.close();

  log('el bucket no es público');
  const publico = await pagina.evaluate(async u => (await fetch(u)).status, `${SUPABASE}/storage/v1/object/public/documentos/${rutaCedula}`);
  assert.ok(publico >= 400, `la URL pública respondió ${publico}`);

  log('otra iglesia (Aserrí) no puede firmar ni descargar el documento');
  const otra = await navegador.newPage();
  await entrar(otra, 'aserri.general');
  const firma = await storage(otra, 'POST', `object/sign/documentos/${rutaCedula}`, { expiresIn: 60 });
  assert.ok(firma.estado >= 400, `Aserrí obtuvo enlace: ${firma.estado} ${firma.texto}`);
  const descarga = await storage(otra, 'GET', `object/authenticated/documentos/${rutaCedula}`);
  assert.ok(descarga.estado >= 400, `Aserrí descargó: ${descarga.estado}`);
  const borrado = await storage(otra, 'DELETE', 'object/documentos', { prefixes: [rutaCedula] });
  assert.equal(JSON.parse(borrado.texto).length ?? 0, 0, `Aserrí borró: ${borrado.texto}`);

  log('Enfermería ve los documentos pero no puede cambiarlos');
  const enf = await navegador.newPage();
  await entrar(enf, 'enfermeria180');
  await abrirRegistro(enf, 'Dana');
  await doc(enf, 'cedula').locator('img').waitFor();
  assert.equal(await doc(enf, 'permiso').getByRole('button', { name: 'Ver' }).count(), 1);
  assert.equal(await enf.getByRole('button', { name: /Reemplazar|Quitar/ }).count(), 0);
  assert.equal(await enf.locator('input[type=file]').count(), 0);

  log('reemplazar la cédula y quitar el permiso');
  await abrirRegistro(pagina, 'Dana');
  await doc(pagina, 'cedula').getByText('✓ Adjunto').waitFor();
  await pagina.locator('#doc-cedula').setInputFiles(archivo('cedula-nueva.png'));
  await doc(pagina, 'cedula').getByText('Se subirá al guardar').waitFor();
  await doc(pagina, 'permiso').getByRole('button', { name: 'Quitar' }).click();
  await doc(pagina, 'permiso').getByText('Se quitará al guardar').waitFor();
  await pagina.getByRole('button', { name: 'Guardar cambios' }).click();
  await pagina.getByText('Registro guardado').waitFor({ timeout: 60_000 });
  assert.equal(await pagina.locator('.resultado .resumen-errores').count(), 0);
  const viejo = await storage(pagina, 'POST', `object/sign/documentos/${rutaCedula}`, { expiresIn: 60 });
  assert.ok(viejo.estado >= 400, 'la cédula anterior debió borrarse');
  await pagina.getByRole('button', { name: 'Volver a la lista' }).click();
  await pagina.locator('.registros li', { hasText: 'Dana' }).getByText('Falta permiso firmado').waitFor();
  assert.equal(await pagina.locator('.registros li', { hasText: 'Dana' }).getByText('Falta foto de cédula').count(), 0);

  log('celular: la sección de documentos cabe en la pantalla');
  const movil = await navegador.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await entrar(movil, 'alajuela.c0608');
  await abrirRegistro(movil, 'Dana');
  await doc(movil, 'cedula').getByText('✓ Adjunto').waitFor();
  await movil.locator('.seccion.documentos').scrollIntoViewIfNeeded();
  assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'hay desborde horizontal');
  if (capturas) await movil.locator('.seccion.documentos').screenshot({ path: `${capturas}/documentos-movil.png` });

  log('eliminar el registro borra también sus documentos');
  await abrirRegistro(pagina, 'Dana');
  const src2 = await doc(pagina, 'cedula').locator('img').getAttribute('src');
  const rutaNueva = decodeURIComponent(src2.split('/object/sign/documentos/')[1].split('?')[0]);
  await pagina.getByRole('button', { name: 'Eliminar' }).click();
  await pagina.getByRole('button', { name: '+ Nuevo registro' }).waitFor();
  const resto = await storage(pagina, 'POST', 'object/list/documentos', { prefix: rutaNueva.split('/')[0] + '/', limit: 10 });
  assert.deepEqual(JSON.parse(resto.texto), [], `quedaron archivos: ${resto.texto}`);

  console.log('\nLA SUBIDA DE DOCUMENTOS FUNCIONA');
} catch (e) {
  console.error(`\nFALLÓ en «${paso}»:`, e.message);
  process.exitCode = 1;
} finally {
  await navegador.close();
}
