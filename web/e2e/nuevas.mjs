// Prueba de punta a punta de: cupos y lista de espera, cierre de inscripción, segunda foto de cédula,
// metas, cuenta de Director y Atendidos de Enfermería.
// No toca inscripciones reales: crea un campamento temporal «Prueba E2E» (cupo 1) con dos registros
// de la iglesia Sierpe (apellido «Prueba-E2E») y al final borra registros, archivos y campamento.
// Uso: E2E_CLAVES='{"sierpe.general":"…","admin180":"…","admin180.config":"…","director.c0608":"…","enfermeria180":"…"}'
//      node e2e/nuevas.mjs [carpeta-capturas]        (con la app en http://localhost:5180)
import { createRequire } from 'node:module';
const requerir = createRequire(import.meta.url);
const { chromium } = requerir('playwright');
const { createClient } = requerir('@supabase/supabase-js');
import assert from 'node:assert/strict';

const BASE = process.env.E2E_URL ?? 'http://localhost:5180';
const URL_SB = 'https://ihqrkabganzuyzdpdiem.supabase.co', CLAVE_SB = 'sb_publishable_Z3e6rW7TLfSkEf_0eAJ2kQ_MWaNKPGz';
const claves = JSON.parse(process.env.E2E_CLAVES ?? '{}');
const capturas = process.argv[2];
const NOMBRE = 'Prueba E2E';
let paso = '';
const log = t => { paso = t; console.log('·', t); };

async function api(usuario) {
  const sb = createClient(URL_SB, CLAVE_SB, { auth: { persistSession: false } });
  const { error } = await sb.auth.signInWithPassword({ email: `${usuario}@usuarios.registro180.invalid`, password: claves[usuario] });
  if (error) throw new Error(`No entra ${usuario}: ${error.message}`);
  return sb;
}
async function entrar(navegador, usuario, opciones = {}) {
  const p = await navegador.newPage({ viewport: { width: 1280, height: 900 }, ...opciones });
  p.on('dialog', d => d.accept());
  await p.goto(BASE + '/#/');
  await p.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await p.getByLabel('Usuario').fill(usuario);
  await p.getByLabel('Contraseña').fill(claves[usuario]);
  await p.getByRole('button', { name: 'Entrar' }).click();
  await p.getByText(usuario, { exact: true }).waitFor();
  return p;
}
const foto = async (p, nombre) => { if (capturas) await p.screenshot({ path: `${capturas}/${nombre}.png`, fullPage: true }); };

const config = await api('admin180.config');
const admin = await api('admin180');
const sierpe = await api('sierpe.general');
const navegador = await chromium.launch();
let campId = null;

async function limpiar() {
  const { data: c } = await config.from('campamentos').select('id').eq('nombre', NOMBRE).maybeSingle();
  if (!c) return;
  const { data: regs } = await admin.from('registros').select('id,permiso_path,cedula_foto_path,cedula_foto2_path').eq('campamento_id', c.id);
  const rutas = (regs ?? []).flatMap(r => [r.permiso_path, r.cedula_foto_path, r.cedula_foto2_path]).filter(Boolean);
  if (rutas.length) await admin.storage.from('documentos').remove(rutas);
  if (regs?.length) await admin.from('registros').delete().in('id', regs.map(r => r.id));
  await config.from('costos').delete().eq('campamento_id', c.id);
  const { error } = await config.from('campamentos').delete().eq('id', c.id);
  if (error) throw new Error('No se pudo borrar el campamento de prueba: ' + error.message);
}

try {
  await limpiar();
  log('Admin Configuración crea el campamento temporal con cupo 1');
  const { data: camp, error: e1 } = await config.from('campamentos').insert({
    nombre: NOMBRE, cuenta: 'pruebae2e', orden: 99, activo: true, es_grupal: false, tipos_permitidos: ['campista', 'lider', 'staff'], cupo: 1,
  }).select('id').single();
  if (e1) throw e1;
  campId = camp.id;
  const { data: ig } = await sierpe.from('iglesias').select('id').eq('nombre', 'Sierpe').single();
  const ficha = nombre => ({
    iglesia_id: ig.id, campamento_id: campId, tipo: 'campista', nombre, apellido: 'Prueba-E2E', segundo_apellido: 'Mora',
    telefono: '88881234', telefono_de: 'Madre', genero: 'mujer', fecha_nacimiento: `${new Date().getFullYear() - 10}-03-15`,
    encargado_nombre: 'María Mora', cedula: '1-0234-0567', padecimientos: false, alergias: false,
    emergencia1_nombre: 'María Mora', emergencia1_telefono: '88884321', autoriza_traslado: true,
    retiro1_nombre: 'José Pérez', retiro1_telefono: '87654321',
  });

  log('al ocuparse el único cupo se cierra sola; reabierta, la segunda persona queda en lista de espera');
  const r1 = await sierpe.from('registros').insert(ficha('Ana')).select('id,estado').single();
  const abierta = async () => (await config.from('campamentos').select('inscripcion_abierta').eq('id', campId).single()).data.inscripcion_abierta;
  assert.equal(await abierta(), false, 'se cierra al llenarse');
  assert.ok((await sierpe.from('registros').insert(ficha('Eva')).select('id')).error, 'cerrada: no se agrega');
  await config.from('campamentos').update({ inscripcion_abierta: true }).eq('id', campId);
  const r2 = await sierpe.from('registros').insert(ficha('Bea')).select('id,estado').single();
  assert.equal(r1.data?.estado, 'aprobado', r1.error?.message);
  assert.equal(r2.data?.estado, 'en_espera', r2.error?.message);

  log('la iglesia ve el cupo lleno, la marca de espera y el aviso al registrar');
  let p = await entrar(navegador, 'sierpe.general');
  await p.getByRole('navigation', { name: 'Campamentos' }).getByRole('button', { name: NOMBRE }).click();
  await p.locator('.detalle-campamentos').getByText('lleno').waitFor();
  await p.getByText('⏳ En lista de espera').waitFor();
  await foto(p, 'iglesia-lista');
  await p.getByRole('button', { name: '+ Nuevo registro' }).click();
  await p.locator('#campamento_id').selectOption({ label: NOMBRE });
  await p.getByText(/Si guardas, el registro quedará/).waitFor();
  await p.getByRole('button', { name: 'Guardar en lista de espera' }).waitFor();
  await foto(p, 'iglesia-cupo-lleno');

  log('segunda foto de cédula: se adjuntan 2 archivos');
  await p.goto(BASE + '/#/registro/' + r1.data.id);
  await p.getByText('Foto de cédula', { exact: true }).waitFor();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await p.locator('#doc-cedula').setInputFiles({ name: 'frente.png', mimeType: 'image/png', buffer: png });
  await p.getByRole('button', { name: /Agregar otro archivo de la cédula/ }).click();
  await p.locator('#doc-cedula2').setInputFiles({ name: 'reverso.png', mimeType: 'image/png', buffer: png });
  await p.getByRole('button', { name: 'Guardar cambios' }).click();
  await p.getByText('Registro guardado').waitFor();
  const { data: docs } = await sierpe.from('registros').select('cedula_foto_path,cedula_foto2_path').eq('id', r1.data.id).single();
  assert.ok(docs.cedula_foto_path && docs.cedula_foto2_path && docs.cedula_foto_path !== docs.cedula_foto2_path, 'se guardan los 2 archivos');
  await p.close();

  log('la administración acepta a quien estaba en espera');
  p = await entrar(navegador, 'admin180');
  await p.getByRole('link', { name: /Lista de espera/ }).click();
  const item = p.locator('.lista-advertencias li', { hasText: 'Bea' });
  await item.waitFor();
  await foto(p, 'admin-lista-espera');
  await item.getByRole('button', { name: 'Aceptar', exact: true }).click();
  await p.getByText(/Bea Prueba-E2E entró a Prueba E2E/).waitFor();
  assert.equal((await admin.from('registros').select('estado').eq('id', r2.data.id).single()).data.estado, 'aprobado');

  log('metas: la sección carga con iglesias y porcentajes');
  await p.getByRole('link', { name: 'Metas' }).click();
  await p.getByRole('heading', { name: 'Metas de campistas' }).waitFor();
  await p.locator('.tabla-metas tbody tr').first().waitFor();
  await foto(p, 'admin-metas');
  await p.close();

  log('al aceptarla se cerró de nuevo; Admin Configuración la abre y la cierra a mano');
  assert.equal(await abierta(), false, 'se cierra al aceptar');
  p = await entrar(navegador, 'admin180.config');
  await p.getByRole('link', { name: 'Configuración' }).click();
  await p.getByRole('button', { name: 'Inscripción y cupos' }).click();
  const fila = p.locator('.tabla.inscripcion tr', { hasText: NOMBRE });
  await fila.getByRole('button', { name: 'Abrir' }).click();
  await p.getByText(/quedó abierta\. El cupo está lleno/).waitFor();
  await fila.getByRole('button', { name: 'Cerrar' }).click();
  await p.getByText(`La inscripción de ${NOMBRE} quedó cerrada.`).waitFor();
  await foto(p, 'config-inscripcion');
  await p.close();

  log('con la inscripción cerrada la iglesia ve, pero no modifica');
  p = await entrar(navegador, 'sierpe.general');
  await p.goto(BASE + '/#/registro/' + r1.data.id);
  await p.getByText(/está cerrada\. El registro se puede ver/).waitFor();
  assert.equal(await p.getByRole('button', { name: 'Guardar cambios' }).count(), 0);
  assert.equal(await p.getByRole('button', { name: 'Eliminar' }).count(), 0);
  await foto(p, 'iglesia-cerrada');
  const intento = await sierpe.from('registros').update({ nombre: 'Zoe' }).eq('id', r1.data.id).select('id');
  assert.equal(intento.data?.length ?? 0, 0, 'la base de datos tampoco deja modificar');
  await p.close();

  log('Director: solo consulta su campamento');
  p = await entrar(navegador, 'director.c0608');
  await p.getByText('Director (solo lectura)', { exact: false }).waitFor();
  await p.locator('.detalle-campamentos').getByText('6-8 años').waitFor();
  assert.equal(await p.getByRole('button', { name: '+ Nuevo registro' }).count(), 0);
  const primero = p.locator('.registros li button').first();
  if (await primero.count()) {
    await primero.click();
    await p.getByRole('button', { name: 'Volver' }).waitFor();
    assert.equal(await p.getByRole('button', { name: 'Guardar cambios' }).count(), 0);
    assert.equal(await p.locator('#nota_enfermeria').count(), 0, 'no ve notas de Enfermería');
  }
  await p.close();

  log('Enfermería: sección de atendidos');
  p = await entrar(navegador, 'enfermeria180');
  await p.getByRole('link', { name: 'Atendidos' }).click();
  await p.getByRole('heading', { name: 'Atendidos por Enfermería' }).waitFor();
  await foto(p, 'enfermeria-atendidos');
  await p.close();

  console.log('\nNUEVAS FUNCIONES: TODO FUNCIONA');
} catch (e) {
  console.error(`\nFALLÓ en «${paso}»:`, e.message);
  process.exitCode = 1;
} finally {
  await limpiar().catch(e => { console.error('LIMPIEZA:', e.message); process.exitCode = 1; });
  await navegador.close();
}
