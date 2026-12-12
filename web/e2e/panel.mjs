// Prueba de punta a punta del panel de administración contra el proyecto real de Supabase.
// Uso: E2E_CLAVES='{"usuario":"contraseña",...}' node e2e/panel.mjs <carpeta-archivos> [carpeta-capturas]
// Cuentas usadas: alajuela.c0608, aserri.general, admin180, admin180.config, enfermeria180.
// <carpeta-archivos> debe tener permiso.pdf. Crea datos con «Prueba-E2E» / «E2E»: hay que limpiarlos después (ver e2e/limpiar.sql).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { unzipSync, strFromU8 } = require('fflate');

const BASE = process.env.E2E_URL ?? 'http://localhost:5180';
const SUPABASE = 'https://ihqrkabganzuyzdpdiem.supabase.co';
const CLAVE_PUBLICA = 'sb_publishable_Z3e6rW7TLfSkEf_0eAJ2kQ_MWaNKPGz';
const claves = JSON.parse(process.env.E2E_CLAVES ?? '{}');
const [archivos, capturas] = process.argv.slice(2);
const navegador = await chromium.launch();
let paso = '';
const log = t => { paso = t; console.log('·', t); };
const digitos = t => (t ?? '').replace(/[^\d-]/g, '');

async function pagina(ancho = 1280) {
  const p = await navegador.newPage({ viewport: { width: ancho, height: 900 } });
  p.on('dialog', d => d.accept());
  return p;
}
async function entrar(p, usuario, clave = claves[usuario]) {
  await p.goto(BASE + '/#/');
  await p.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await p.getByLabel('Usuario').fill(usuario);
  await p.getByLabel('Contraseña').fill(clave);
  await p.getByRole('button', { name: 'Entrar' }).click();
  await p.getByText(usuario, { exact: true }).waitFor();
}
/** Llama a la API REST con la sesión de la página (así pasa por las mismas reglas RLS que la app). */
async function api(p, metodo, ruta, cuerpo, extra = {}) {
  const r = await p.evaluate(async ({ SUPABASE, CLAVE_PUBLICA, metodo, ruta, cuerpo, extra }) => {
    const clave = Object.keys(localStorage).find(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
    const token = JSON.parse(localStorage.getItem(clave)).access_token;
    const res = await fetch(SUPABASE + '/rest/v1/' + ruta, { method: metodo, body: cuerpo && JSON.stringify(cuerpo),
      headers: { authorization: 'Bearer ' + token, apikey: CLAVE_PUBLICA, 'content-type': 'application/json', prefer: 'return=representation', ...extra } });
    return { estado: res.status, cuerpo: await res.text() };
  }, { SUPABASE, CLAVE_PUBLICA, metodo, ruta, cuerpo, extra });
  if (r.estado >= 300) throw new Error(`${metodo} ${ruta}: ${r.estado} ${r.cuerpo}`);
  return JSON.parse(r.cuerpo || 'null');
}
async function id(p, tabla, nombre) { return (await api(p, 'GET', `${tabla}?select=id&nombre=eq.${encodeURIComponent(nombre)}`))[0].id; }
const ficha = (iglesia_id, campamento_id, nombre, extra = {}) => ({
  iglesia_id, campamento_id, tipo: 'campista', nombre, apellido: 'Prueba-E2E', segundo_apellido: 'Mora', telefono: '88881234', telefono_de: 'Madre',
  genero: 'mujer', fecha_nacimiento: '2019-06-01', encargado_nombre: 'María Mora', cedula: '101110111', limites_actividades: [],
  padecimientos: false, alergias: false, alergias_detalle: [], emergencia1_nombre: 'María Mora', emergencia1_telefono: '88884321',
  autoriza_traslado: true, retiro1_nombre: 'José Mora', retiro1_telefono: '88884322', ...extra,
});
/** Textos de las celdas de una fila de tabla, identificada por su encabezado y, opcional, el grupo (tbody) de la iglesia. */
async function celdas(p, fila, grupo) {
  const ambito = grupo ? p.locator('tbody', { has: p.locator('.fila-iglesia', { hasText: grupo }) }) : p.locator('table');
  const tr = ambito.locator(grupo ? 'tr' : 'tbody tr, tfoot tr').filter({ has: p.locator('th', { hasText: new RegExp(`^${fila}$`) }) }).first();
  await tr.waitFor();
  return tr.locator('td').allTextContents();
}
async function descargar(p, accion) {
  const [d] = await Promise.all([p.waitForEvent('download'), accion()]);
  const libro = unzipSync(new Uint8Array(readFileSync(await d.path())));
  return { nombre: d.suggestedFilename(), libro, texto: Object.values(libro).map(x => strFromU8(x)).join('\n') };
}

try {
  log('limpieza previa (con Admin Configuración)');
  const cfg = await pagina();
  await entrar(cfg, 'admin180.config');
  // Esta prueba cambia costos y rangos y hace el «Cierre de temporada» (borra TODOS los documentos):
  // solo se corre contra una base sin inscripciones reales.
  if ((await api(cfg, 'GET', 'registros?select=id&apellido=neq.Prueba-E2E&limit=1')).length)
    throw new Error('Hay inscripciones reales en la base: esta prueba no se corre en producción.');
  const restos = await api(cfg, 'GET', 'perfiles?select=usuario&or=(usuario.like.*.c3040,usuario.like.pruebae2e.*,usuario.like.prueba.e2e.*)');
  if (restos.length) throw new Error('Quedaron cuentas de una corrida anterior: corre e2e/limpiar.sql en Supabase.');
  await api(cfg, 'DELETE', 'pagos?detalle=like.*E2E*');
  await api(cfg, 'DELETE', 'registros?apellido=eq.Prueba-E2E');
  await api(cfg, 'DELETE', 'registros_grupales?cantidad=gte.0');
  const c68 = (await api(cfg, 'GET', 'campamentos?select=id&nombre=eq.6-8%20a%C3%B1os'))[0].id;
  await api(cfg, 'PATCH', `campamentos?id=eq.${c68}`, { edad_min: 6, edad_max: 8 });
  await api(cfg, 'PATCH', `costos?campamento_id=eq.${c68}&tipo=in.(campista,lider)`, { monto: 18850 });

  // ── Datos de prueba, creados por cada cuenta con sus propios permisos ──
  log('datos: Alajuela 6-8 (2 campistas, 1 líder), Alajuela 9-10, Aserrí 6-8, Staff y Obreros');
  const ala = await pagina();
  await entrar(ala, 'alajuela.c0608');
  const ALA = await id(ala, 'iglesias', 'Alajuela'), C68 = await id(ala, 'campamentos', '6-8 años');
  const [ana] = await api(ala, 'POST', 'registros', ficha(ALA, C68, 'Ana'));
  await api(ala, 'POST', 'registros', ficha(ALA, C68, 'Bruno', { genero: 'hombre' }));
  await api(ala, 'POST', 'registros', ficha(ALA, C68, 'Carla', { tipo: 'lider', fecha_nacimiento: '1990-02-02', encargado_nombre: null, cedula: null,
    retiro1_nombre: null, retiro1_telefono: null }));
  const ase = await pagina();
  await entrar(ase, 'aserri.general');
  const ASE = await id(ase, 'iglesias', 'Aserrí'), C910 = await id(ase, 'campamentos', '9-10 años');
  await api(ase, 'POST', 'registros', ficha(ASE, C68, 'Diana'));
  const admin = await pagina();
  await entrar(admin, 'admin180');
  const SIE = await id(admin, 'iglesias', 'Sierpe'), OBR = await id(admin, 'campamentos', 'Obreros y pastores');
  await api(admin, 'POST', 'registros', ficha(ALA, C910, 'Elena', { fecha_nacimiento: '2016-06-01' }));
  await api(admin, 'POST', 'registros', ficha(ALA, C68, 'Fabio', { tipo: 'staff', genero: 'hombre', fecha_nacimiento: '1985-01-01',
    encargado_nombre: null, cedula: null, retiro1_nombre: null, retiro1_telefono: null }));
  await api(admin, 'POST', 'registros_grupales', { iglesia_id: SIE, campamento_id: OBR, cantidad: 5 });
  assert.equal(ana.edad, 7, 'la edad se calcula al 18 de enero de 2027');

  // ── Asistencia ──
  log('Asistencia: columnas, subtotales y total general');
  await admin.goto(BASE + '/#/asistencia');
  await admin.getByRole('heading', { name: 'Asistencia' }).waitFor();
  await admin.locator('table').waitFor();
  assert.deepEqual((await admin.locator('thead th').allTextContents()).slice(1), ['Campistas hombre', 'Campistas mujer', 'Líderes hombre',
    'Líderes mujer', 'Staff', 'Obreros y pastores', 'Total sin Staff', 'Total general', 'Costo total']);
  assert.deepEqual((await celdas(admin, '6-8 años', 'Alajuela')).map(digitos), ['1', '1', '0', '1', '1', '0', '3', '4', '56550']);
  assert.deepEqual((await celdas(admin, '9-10 años', 'Alajuela')).map(digitos), ['0', '1', '0', '0', '0', '0', '1', '1', '27950']);
  assert.deepEqual((await celdas(admin, 'Total Alajuela')).map(digitos), ['1', '2', '0', '1', '1', '0', '4', '5', '84500']);
  assert.deepEqual((await celdas(admin, 'Obreros y pastores', 'Sierpe')).map(digitos), ['0', '0', '0', '0', '0', '5', '5', '5', '0']);
  assert.deepEqual((await celdas(admin, 'Total general')).map(digitos), ['1', '3', '0', '1', '1', '5', '10', '11', '103350']);
  if (capturas) await admin.screenshot({ path: `${capturas}/asistencia.png`, fullPage: true });

  log('Asistencia: exportar a Excel');
  const xa = await descargar(admin, () => admin.getByRole('button', { name: 'Exportar a Excel' }).click());
  assert.match(xa.nombre, /^Asistencia 180\.xlsx$/);
  assert.ok(xa.texto.includes('Total Alajuela') && xa.texto.includes('<v>84500</v>') && xa.texto.includes('<v>103350</v>'));

  log('Asistencia: detalle de Alajuela y enlace a sus campistas');
  await admin.getByRole('button', { name: 'Alajuela', exact: true }).click();
  await admin.getByRole('heading', { name: 'Asistencia · Alajuela' }).waitFor();
  await admin.locator('.fila-iglesia').first().waitFor();
  assert.equal(await admin.locator('.fila-iglesia').count(), 1);
  await admin.getByRole('button', { name: '6-8 años', exact: true }).click();
  await admin.getByRole('heading', { name: 'Campistas' }).waitFor();
  await admin.locator('.registros li').first().waitFor();
  assert.equal(await admin.locator('.registros li').count(), 2, 'Ana y Bruno');
  assert.equal(await admin.getByLabel('Iglesia').inputValue(), String(ALA));

  // ── Finanzas ──
  log('Finanzas: resumen por iglesia');
  await admin.goto(BASE + '/#/finanzas');
  await admin.getByRole('heading', { name: 'Finanzas' }).waitFor();
  await admin.locator('table').waitFor();
  assert.deepEqual((await celdas(admin, 'Alajuela')).map(digitos), ['3', '1', '1', '5', '84500', '0', '84500']);
  assert.deepEqual((await celdas(admin, 'Total general')).map(digitos), ['9', '1', '1', '11', '103350', '0', '103350']);

  log('Finanzas: pago en la línea Alajuela · 6-8 años');
  await admin.getByRole('button', { name: 'Alajuela', exact: true }).click();
  await admin.getByRole('heading', { name: 'Finanzas · Alajuela' }).waitFor();
  const fila68 = admin.locator('tr', { has: admin.locator('th', { hasText: /^6-8 años$/ }) });
  await fila68.getByRole('button', { name: '+ Pago' }).click();
  await admin.getByLabel('Monto (₡)').fill('₡20.000');
  await admin.getByLabel(/Detalle/).fill('Depósito E2E 123');
  await admin.getByRole('button', { name: 'Registrar pago' }).click();
  await admin.getByText('Pago de ₡20').waitFor();
  await admin.getByText('Depósito E2E 123').waitFor();
  assert.deepEqual((await celdas(admin, '6-8 años')).map(digitos).slice(4, 7), ['56550', '20000', '36550']);
  assert.ok((await fila68.locator('td.saldo').getAttribute('class')).includes('debe'));
  if (capturas) await admin.screenshot({ path: `${capturas}/finanzas-detalle.png`, fullPage: true });

  log('Finanzas: exportar (3 hojas) y pestaña ampliada');
  const xf = await descargar(admin, () => admin.getByRole('button', { name: 'Exportar a Excel' }).click());
  assert.match(xf.nombre, /^Finanzas 180 - Alajuela/);
  assert.ok(['Resumen por iglesia', 'Detalle por campamento', 'Pagos'].every(h => xf.texto.includes(`name="${h}"`)));
  assert.ok(xf.texto.includes('Depósito E2E 123') && xf.texto.includes('<v>36550</v>'));
  const [ampliada] = await Promise.all([admin.waitForEvent('popup'), admin.getByRole('button', { name: /pestaña ampliada/ }).click()]);
  await ampliada.getByRole('heading', { name: 'Finanzas · Alajuela' }).waitFor();
  assert.equal(await ampliada.locator('.barra-superior').count(), 0, 'la pestaña ampliada no lleva la barra');
  assert.ok(await ampliada.locator('main.ampliada').count());
  await ampliada.close();
  await admin.getByRole('button', { name: '← Todas las iglesias' }).click();
  assert.deepEqual((await celdas(admin, 'Alajuela')).map(digitos).slice(4), ['84500', '20000', '64500']);

  log('Registrar pago: crear y eliminar');
  await admin.getByRole('link', { name: 'Registrar pago' }).click();
  await admin.getByRole('heading', { name: 'Registrar pago' }).waitFor();
  await admin.getByLabel('Iglesia', { exact: true }).selectOption({ label: 'Aserrí' });
  await admin.getByLabel('Campamento', { exact: true }).selectOption({ label: '6-8 años' });
  await admin.getByRole('button', { name: 'Registrar pago' }).click();
  await admin.getByText('Escribe el monto o, si todavía no lo sabes, un detalle').waitFor();
  await admin.getByLabel('Monto (₡)').fill('abc');
  await admin.getByRole('button', { name: 'Registrar pago' }).click();
  await admin.getByText('Escribe el monto en colones').waitFor();

  log('Registrar pago: sin monto, solo con detalle (no cambia el saldo)');
  await admin.getByLabel('Monto (₡)').fill('');
  await admin.getByLabel(/Detalle/).fill('Comprobante E2E pendiente');
  await admin.getByRole('button', { name: 'Registrar pago' }).click();
  await admin.getByText('Pago sin monto registrado para Aserrí · 6-8 años.').waitFor();
  const filaSinMonto = admin.locator('tr', { hasText: 'Comprobante E2E pendiente' });
  await filaSinMonto.locator('td.sin-monto', { hasText: 'sin monto' }).waitFor();
  const [aserri] = await api(admin, 'GET', 'v_finanzas?select=pagado&iglesia=eq.Aserr%C3%AD&campamento=eq.6-8%20a%C3%B1os');
  assert.equal(aserri?.pagado ?? 0, 0, 'un pago sin monto no suma');

  log('Editar pago: completar el monto y corregir el campamento');
  await filaSinMonto.getByRole('button', { name: 'Editar pago de sin monto' }).click();
  const edicion = admin.locator('tr.fila-form');
  assert.equal(await edicion.getByLabel('Detalle').inputValue(), 'Comprobante E2E pendiente');
  await edicion.getByLabel('Monto (₡)').fill('5000');
  await edicion.getByLabel('Campamento', { exact: true }).selectOption({ label: '9-10 años' });
  await edicion.getByLabel('Detalle').fill('Comprobante E2E recibido');
  await edicion.getByRole('button', { name: 'Guardar cambios' }).click();
  await admin.getByText(/^Pago de ₡5.000 actualizado\.$/).waitFor();
  await edicion.waitFor({ state: 'detached' });
  const filaEditada = admin.locator('tr', { hasText: 'Comprobante E2E recibido' });
  await filaEditada.getByText('9-10 años').waitFor();
  const [editado] = await api(admin, 'GET', 'v_finanzas?select=pagado&iglesia=eq.Aserr%C3%AD&campamento=eq.9-10%20a%C3%B1os');
  assert.equal(editado.pagado, 5000, 'el monto corregido ya suma');
  log('Editar pago: no se puede dejar sin monto ni detalle');
  await filaEditada.getByRole('button', { name: /Editar pago/ }).click();
  await edicion.getByLabel('Monto (₡)').fill('');
  await edicion.getByLabel('Detalle').fill('');
  await edicion.getByRole('button', { name: 'Guardar cambios' }).click();
  await edicion.getByText('Escribe el monto o, si todavía no lo sabes, un detalle').waitFor();
  await edicion.getByRole('button', { name: 'Cancelar' }).click();
  await filaEditada.getByRole('button', { name: /Eliminar pago/ }).click();
  await filaEditada.waitFor({ state: 'detached' });

  log('Registrar pago: con monto');
  await admin.getByLabel('Monto (₡)').fill('18850');
  await admin.getByLabel(/Detalle/).fill('Efectivo E2E');
  await admin.getByRole('button', { name: 'Registrar pago' }).click();
  await admin.getByText(/registrado para Aserrí · 6-8 años/).waitFor();
  const filaPago = admin.locator('tr', { hasText: 'Efectivo E2E' });
  await filaPago.getByRole('button', { name: /Eliminar pago/ }).click();
  await filaPago.waitFor({ state: 'detached' });

  log('Admin 180 no tiene Configuración');
  assert.equal(await admin.getByRole('link', { name: 'Configuración' }).count(), 0);
  await admin.goto(BASE + '/#/configuracion');
  await admin.getByRole('heading', { name: 'Campistas' }).waitFor();

  log('Enfermería e iglesias no ven el panel');
  const enf = await pagina();
  await entrar(enf, 'enfermeria180');
  assert.equal(await enf.locator('nav.menu').count(), 0);
  await enf.goto(BASE + '/#/finanzas');
  await enf.getByRole('heading', { name: 'Campistas' }).waitFor();
  await ala.goto(BASE + '/#/asistencia');
  await ala.getByRole('heading', { name: 'Registros' }).waitFor();
  assert.equal((await api(ala, 'GET', 'pagos?select=id')).length, 0, 'una iglesia no ve pagos');

  // ── Configuración ──
  await cfg.goto(BASE + '/#/');
  await cfg.getByRole('link', { name: 'Configuración' }).click();
  await cfg.getByRole('heading', { name: 'Configuración' }).waitFor();

  log('Configuración: fechas cargadas');
  await cfg.getByText('11 al 13 de enero de 2027').waitFor();
  await cfg.getByText('18 de enero de 2027 · 6 a 8 años').waitFor();
  if (capturas) await cfg.screenshot({ path: `${capturas}/configuracion.png`, fullPage: true });

  log('Configuración: cambiar costo y rango de 6-8 recalcula');
  const item68 = cfg.locator('.config-lista li', { hasText: /^6-8 años/ });
  await item68.getByRole('button', { name: 'Editar' }).click();
  await cfg.getByLabel('Edad máxima').fill('6');
  await cfg.getByLabel('Costo campista (₡)').fill('20000');
  await cfg.getByRole('button', { name: 'Guardar cambios' }).click();
  await cfg.getByText(/Las edades de sus registros se recalcularon/).waitFor();
  await cfg.getByText('Campista ₡20').waitFor();
  const estados = await api(cfg, 'GET', `registros?select=nombre,estado&apellido=eq.Prueba-E2E&campamento_id=eq.${C68}&tipo=eq.campista&order=nombre`);
  assert.deepEqual(estados.map(r => r.estado), ['pendiente_revision', 'pendiente_revision', 'pendiente_revision'], 'Ana, Bruno y Diana quedan pendientes');
  const [f68] = await api(cfg, 'GET', `v_finanzas?select=costo_total&iglesia_id=eq.${ALA}&campamento_id=eq.${C68}`);
  assert.equal(f68.costo_total, 2 * 20000 + 18850, 'el costo nuevo aplica a los ya inscritos (el líder sigue en 18850)');
  await item68.getByRole('button', { name: 'Editar' }).click();
  await cfg.getByLabel('Edad máxima').fill('8');
  await cfg.getByLabel('Costo campista (₡)').fill('18850');
  await cfg.getByRole('button', { name: 'Guardar cambios' }).click();
  await cfg.getByText(/recalcularon/).waitFor();
  const estados2 = await api(cfg, 'GET', `registros?select=estado&apellido=eq.Prueba-E2E&campamento_id=eq.${C68}&tipo=eq.campista`);
  assert.ok(estados2.every(r => r.estado === 'aprobado'), 'al volver al rango quedan aprobados');

  log('Configuración: nuevo campamento con cuentas para cada iglesia');
  await cfg.getByRole('button', { name: '+ Nuevo campamento o actividad' }).click();
  await cfg.getByLabel('Nombre').fill('30-40 años E2E');
  assert.equal(await cfg.getByLabel('Código para usuarios').inputValue(), 'c3040');
  await cfg.getByLabel('Edad mínima').fill('30');
  await cfg.getByLabel('Edad máxima').fill('40');
  await cfg.getByLabel('Fecha de inicio').fill('2027-02-05');
  await cfg.getByLabel('Fecha de fin').fill('2027-02-07');
  await cfg.getByLabel('Costo campista (₡)').fill('15000');
  await cfg.getByLabel('Costo líder (₡)').fill('10000');
  await cfg.getByRole('button', { name: 'Crear' }).click();
  await cfg.getByRole('heading', { name: 'Cuentas del campamento nuevo' }).waitFor({ timeout: 60_000 });
  const filasClaves = cfg.locator('.claves-nuevas tbody tr');
  assert.equal(await filasClaves.count(), 33, 'una cuenta por iglesia');
  const claveAlajuela = await cfg.locator('.claves-nuevas tr', { hasText: 'alajuela.c3040' }).locator('td.clave').textContent();
  assert.match(claveAlajuela, /^[a-zA-Z2-9]{4}(-[a-zA-Z2-9]{4}){3}$/);
  const xc = await descargar(cfg, () => cfg.getByRole('button', { name: 'Descargar Excel' }).click());
  assert.ok(xc.texto.includes('alajuela.c3040') && xc.texto.includes(claveAlajuela));
  await cfg.getByRole('button', { name: 'Listo, ya las guardé' }).click();
  await cfg.getByText('Se creó «30-40 años E2E» con 33 cuentas.').waitFor();
  await cfg.getByText('5 al 7 de febrero de 2027 · 30 a 40 años').waitFor();

  log('la cuenta nueva entra y solo ve su campamento');
  const nueva = await pagina();
  await entrar(nueva, 'alajuela.c3040', claveAlajuela);
  await nueva.getByText('Alajuela · 30-40 años E2E').waitFor();
  await nueva.getByRole('button', { name: '+ Nuevo registro' }).click();
  assert.equal(await nueva.locator('.fijo').nth(1).textContent(), '30-40 años E2E');
  await nueva.locator('[data-campo="tipo"] label', { hasText: /^Campista$/ }).click();
  await nueva.locator('.costo', { hasText: /15/ }).waitFor();

  log('Configuración: nueva iglesia con sus cuentas');
  await cfg.getByRole('button', { name: 'Iglesias' }).click();
  await cfg.getByLabel('Nombre').fill('Iglesia Prueba E2E');
  assert.equal(await cfg.getByLabel('Código para usuarios').inputValue(), 'iglesiapruebae2e');
  await cfg.getByLabel('Código para usuarios').fill('pruebae2e');
  await cfg.getByRole('button', { name: 'Agregar iglesia' }).click();
  await cfg.getByRole('heading', { name: 'Cuentas de Iglesia Prueba E2E' }).waitFor({ timeout: 60_000 });
  assert.equal(await filasClaves.count(), 10, 'general + 9 campamentos activos');
  const claveGeneral = await cfg.locator('.claves-nuevas tr', { hasText: 'pruebae2e.general' }).locator('td.clave').textContent();
  await cfg.getByRole('button', { name: 'Listo, ya las guardé' }).click();

  log('Configuración: restablecer contraseña cierra la anterior');
  await cfg.getByRole('button', { name: 'Cuentas' }).click();
  await cfg.getByLabel('Buscar cuenta').fill('pruebae2e.general');
  await cfg.locator('tr', { hasText: 'pruebae2e.general' }).getByRole('button', { name: 'Nueva contraseña' }).click();
  await cfg.getByRole('heading', { name: 'Contraseña nueva de pruebae2e.general' }).waitFor();
  const claveNueva = await cfg.locator('.claves-nuevas td.clave').textContent();
  assert.notEqual(claveNueva, claveGeneral);
  await cfg.getByRole('button', { name: 'Listo, ya las guardé' }).click();
  const vieja = await pagina();
  await vieja.goto(BASE + '/#/');
  await vieja.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await vieja.getByLabel('Usuario').fill('pruebae2e.general');
  await vieja.getByLabel('Contraseña').fill(claveGeneral);
  await vieja.getByRole('button', { name: 'Entrar' }).click();
  await vieja.getByText('Usuario o contraseña incorrectos.').waitFor();
  await entrar(vieja, 'pruebae2e.general', claveNueva);
  await vieja.getByText('Todavía no hay registros.').waitFor();

  log('Configuración: desactivar una cuenta le quita el acceso');
  await cfg.locator('tr', { hasText: 'pruebae2e.general' }).getByRole('button', { name: 'Desactivar' }).click();
  await cfg.getByText('pruebae2e.general quedó desactivada.').waitFor();
  await vieja.reload();
  await vieja.getByText(/no tiene un acceso asignado o fue desactivado/).waitFor();

  log('Configuración: nueva cuenta de Enfermería');
  await cfg.getByRole('button', { name: '+ Nueva cuenta' }).click();
  const formCuenta = cfg.getByRole('form', { name: 'Nueva cuenta' });
  await formCuenta.getByLabel('Rol').selectOption('enfermeria');
  await formCuenta.getByLabel('Usuario').fill('prueba.e2e.enf');
  await cfg.getByRole('button', { name: 'Crear cuenta' }).click();
  await cfg.getByRole('heading', { name: 'Cuenta nueva: prueba.e2e.enf' }).waitFor();
  await cfg.getByRole('button', { name: 'Listo, ya las guardé' }).click();

  log('Cierre de temporada: borra los documentos y los registros vuelven a marcar que faltan');
  await ala.goto(BASE + `/#/registro/${ana.id}`);
  await ala.locator('#doc-permiso').setInputFiles(`${archivos}/permiso.pdf`);
  await ala.getByRole('button', { name: 'Guardar cambios' }).click();
  await ala.getByText('Registro guardado').waitFor();
  await cfg.getByRole('button', { name: 'Cierre de temporada' }).click();
  await cfg.getByText(/^1 documentos guardados de 1 registros\.$/).waitFor();
  await cfg.getByText(/El último campamento termina/).waitFor();
  const botonBorrar = cfg.getByRole('button', { name: 'Borrar 1 documentos' });
  assert.ok(await botonBorrar.isDisabled());
  await cfg.getByLabel('Para confirmar, escribe BORRAR').fill('BORRAR');
  await botonBorrar.click();
  await cfg.getByText('Se borraron 1 de 1 documentos y se actualizaron 1 registros.').waitFor();
  const [anaDespues] = await api(ala, 'GET', `v_registros?select=falta_permiso&id=eq.${ana.id}`);
  assert.equal(anaDespues.falta_permiso, true);

  log('celular: el panel no desborda la pantalla');
  const movil = await navegador.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await entrar(movil, 'admin180');
  for (const ruta of ['/asistencia', '/finanzas', '/pago']) {
    await movil.goto(BASE + '/#' + ruta);
    await movil.locator('main h2').first().waitFor();
    await movil.waitForTimeout(400);
    assert.ok(await movil.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `desborde en ${ruta}`);
  }
  await movil.goto(BASE + '/#/asistencia');
  await movil.locator('table').waitFor();
  if (capturas) await movil.screenshot({ path: `${capturas}/asistencia-movil.png` });

  console.log('\nEL PANEL FUNCIONA');
} catch (e) {
  console.error(`\nFALLÓ en «${paso}»:`, e.message);
  process.exitCode = 1;
} finally {
  await navegador.close();
}
