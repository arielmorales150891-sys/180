// Prueba de punta a punta de «Obreros y pastores»: registrar, editar y eliminar la cantidad.
// Solo toca la cantidad de la iglesia Sierpe (cuenta sierpe.obreros), así que es segura aunque ya haya inscripciones reales.
// Uso: E2E_CLAVES='{"sierpe.obreros":"..."}' node e2e/obreros.mjs   (con la app en http://localhost:5180)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';

const BASE = process.env.E2E_URL ?? 'http://localhost:5180';
const claves = JSON.parse(process.env.E2E_CLAVES ?? '{}');
const navegador = await chromium.launch();
let paso = '';
const log = t => { paso = t; console.log('·', t); };

try {
  const p = await navegador.newPage();
  await p.goto(BASE + '/#/');
  await p.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await p.getByLabel('Usuario').fill('sierpe.obreros');
  await p.getByLabel('Contraseña').fill(claves['sierpe.obreros']);
  await p.getByRole('button', { name: 'Entrar' }).click();
  await p.getByText('sierpe.obreros', { exact: true }).waitFor();

  log('estado inicial: sin cantidad registrada');
  const guardado = p.locator('.guardados li');
  await p.getByText('Todavía no hay cantidades registradas.').waitFor();

  log('registrar la cantidad');
  await p.getByLabel('Cantidad').fill('5');
  await p.getByRole('button', { name: 'Guardar cantidad' }).click();
  await p.getByText('Cantidad guardada.').waitFor();
  await guardado.getByText(/5 personas/).waitFor();
  assert.equal(await guardado.count(), 1);

  log('editar la cantidad');
  await p.getByLabel('Cantidad').fill('');
  await guardado.getByRole('button', { name: 'Editar' }).click();
  assert.equal(await p.getByLabel('Cantidad').inputValue(), '5');
  await p.getByLabel('Cantidad').fill('7');
  await p.getByRole('button', { name: 'Guardar cantidad' }).click();
  await guardado.getByText(/7 personas/).waitFor();
  await p.reload();
  await guardado.getByText(/7 personas/).waitFor();

  log('eliminar: cancelar el aviso no borra');
  p.once('dialog', d => d.dismiss());
  await guardado.getByRole('button', { name: /Eliminar/ }).click();
  await p.waitForTimeout(500);
  assert.equal(await guardado.count(), 1);

  log('eliminar: aceptar el aviso borra el registro');
  p.once('dialog', d => d.accept());
  await guardado.getByRole('button', { name: /Eliminar/ }).click();
  await p.getByText('Todavía no hay cantidades registradas.').waitFor();
  assert.equal(await p.getByLabel('Cantidad').inputValue(), '');
  await p.reload();
  await p.getByText('Todavía no hay cantidades registradas.').waitFor();

  console.log('\nOBREROS: EDITAR Y ELIMINAR FUNCIONAN');
} catch (e) {
  console.error(`\nFALLÓ en «${paso}»:`, e.message);
  process.exitCode = 1;
} finally { await navegador.close(); }
