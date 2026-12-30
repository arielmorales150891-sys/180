// Prueba en navegador del rol de turnos de Enfermería. No usa el sistema real: simula el servidor en memoria.
// Uso: LANG=C.UTF-8 node e2e/rol.mjs [carpeta-capturas]        (con la app en http://localhost:5180)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';

const BASE = process.env.E2E_URL ?? 'http://localhost:5180';
const capturas = process.argv[2];
const camp = (id, nombre, fecha_inicio, fecha_fin, es_grupal = false) => ({
  id, nombre, fecha_inicio, fecha_fin, es_grupal, orden: id, activo: true, tipos_permitidos: ['campista'], edad_min: null, edad_max: null,
  cuenta: 'c' + id, cupo: null, inscripcion_abierta: true, cerrada_por_cupo: false,
});
const bd = {
  campamentos: [
    camp(1, '6-8 años', '2027-01-18', '2027-01-18'), camp(2, '9-10 años', '2027-01-16', '2027-01-17'),
    camp(3, '11-12 años', '2027-01-14', '2027-01-16'), camp(4, '13-14 años', '2027-01-11', '2027-01-13'),
    camp(5, '15-16 años', '2027-01-19', '2027-01-21'), camp(6, '17-19 años', '2027-01-08', '2027-01-10'),
    camp(7, '20-25 años', '2027-01-22', '2027-01-24'), camp(8, 'Obreros y pastores', '2027-01-25', '2027-01-29', true),
  ],
  personal_enfermeria: [], turnos_enfermeria: [], rol_enfermeria_versiones: [], iglesias: [], costos: [],
};
const ID = '00000000-0000-4000-8000-000000000001';
const perfil = rol => ({ user_id: ID, usuario: 'prueba', rol, iglesia_id: null, campamento_id: null });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const claveTurno = t => [t.campamento_id, t.fecha, t.turno, t.personal_id].join('|');

async function servidor(contexto, rol) {
  await contexto.route('**/auth/v1/**', r => {
    const user = { id: ID, aud: 'authenticated', role: 'authenticated', email: 'prueba@usuarios.registro180.invalid', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
    const exp = Math.floor(Date.now() / 1000) + 3600;
    return r.fulfill({ json: { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ID, exp })}.x`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'x', user } });
  });
  await contexto.route('**/rest/v1/**', r => {
    const q = r.request(), u = new URL(q.url()), tabla = u.pathname.split('/').pop(), metodo = q.method();
    const uno = (q.headers().accept ?? '').includes('vnd.pgrst.object');
    if (tabla === 'perfiles') return r.fulfill({ json: uno ? perfil(rol) : [perfil(rol)] });
    if (!bd[tabla]) return r.fulfill({ json: [] });
    const filtros = [...u.searchParams].filter(([, v]) => v.startsWith('eq.')).map(([k, v]) => [k, v.slice(3)]);
    const cumple = f => filtros.every(([k, v]) => String(f[k]) === v);
    if (metodo === 'POST') {
      const nuevas = [q.postDataJSON()].flat();
      if (tabla === 'personal_enfermeria') {
        if (bd[tabla].some(p => p.nombre.toLowerCase() === nuevas[0].nombre.toLowerCase())) return r.fulfill({ status: 409, json: { code: '23505', message: 'duplicate' } });
        nuevas[0].id = crypto.randomUUID();
      }
      if (tabla === 'rol_enfermeria_versiones') nuevas[0].generado_en = new Date().toISOString();
      for (const n of nuevas) if (tabla !== 'turnos_enfermeria' || !bd[tabla].some(t => claveTurno(t) === claveTurno(n))) bd[tabla].push(n);
      return r.fulfill({ status: 201, json: uno ? nuevas[0] : nuevas });
    }
    if (metodo === 'PATCH') { bd[tabla].filter(cumple).forEach(f => Object.assign(f, q.postDataJSON())); return r.fulfill({ status: 204 }); }
    if (metodo === 'DELETE') {
      const fuera = bd[tabla].filter(cumple);
      bd[tabla] = bd[tabla].filter(f => !cumple(f));
      if (tabla === 'personal_enfermeria') bd.turnos_enfermeria = bd.turnos_enfermeria.filter(t => !fuera.some(p => p.id === t.personal_id));
      return r.fulfill({ status: 204 });
    }
    let filas = bd[tabla].filter(cumple);
    if (tabla === 'rol_enfermeria_versiones') filas = [...filas].sort((a, b) => b.numero - a.numero).slice(0, 1);
    return r.fulfill({ json: uno ? filas[0] ?? null : filas });
  });
}

const erroresPagina = [];
async function entrar(navegador, rol, opciones) {
  const contexto = await navegador.newContext(opciones);
  await servidor(contexto, rol);
  const p = await contexto.newPage();
  p.setDefaultTimeout(8000);
  p.on('dialog', d => d.accept());
  p.on('pageerror', e => erroresPagina.push(e.message));
  await p.goto(BASE + '/#/');
  await p.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await p.getByLabel('Usuario').fill('prueba');
  await p.getByLabel('Contraseña').fill('prueba');
  await p.getByRole('button', { name: 'Entrar' }).click();
  await p.getByRole('link', { name: 'Atendidos' }).waitFor();
  return p;
}
const foto = async (p, n) => { if (capturas) await p.screenshot({ path: `${capturas}/${n}.png`, fullPage: true }); };
async function guardarPdf(p, n) {
  const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('link', { name: 'Descargar' }).click()]);
  if (capturas) await d.saveAs(`${capturas}/${n}.pdf`);
  return d.suggestedFilename();
}

const navegador = await chromium.launch();
try {
  let p = await entrar(navegador, 'enfermeria', { viewport: { width: 1280, height: 900 } });
  await p.getByRole('link', { name: 'Rol de turnos' }).click();
  await p.getByText('Todavía no hay turnos asignados.').waitFor();
  await p.context().close();

  p = await entrar(navegador, 'enfermeria_admin', { viewport: { width: 1360, height: 900 }, acceptDownloads: true });
  await p.getByRole('link', { name: 'Rol de turnos' }).click();
  await p.getByRole('button', { name: 'Agregar personal' }).click();
  for (const [n, x] of [['Ana Mora Jiménez', 'Enfermera'], ['Beatriz Solano', 'Auxiliar'], ['Carla Núñez Peña', '']]) {
    await p.getByLabel('Nombre completo').fill(n);
    await p.getByLabel(/Puesto/).fill(x);
    await p.getByRole('button', { name: 'Agregar', exact: true }).click();
    await p.locator('.rol-equipo').getByText(n).waitFor();
  }
  await p.getByLabel('Nombre completo').fill('ana mora jiménez');
  await p.getByRole('button', { name: 'Agregar', exact: true }).click();
  await p.getByText('Ya hay una persona con ese nombre.').waitFor();

  await p.getByRole('button', { name: 'Calendario' }).click();
  const turno = (c, d, t) => p.getByRole('button', { name: new RegExp(`^${c}, .*${d}, turno ${t}`) });
  const elegir = async n => {
    await p.getByRole('dialog').getByRole('checkbox', { name: new RegExp(n) }).click();
    await p.waitForFunction(() => ![...document.querySelectorAll('dialog input')].some(i => i.disabled));
  };
  await turno('11-12 años', '14 de enero', 'AM').click();
  await elegir('Ana');
  await elegir('Beatriz');
  await p.getByRole('button', { name: 'Repetir en todos los días' }).click();
  await p.getByText(/quedaron en el turno AM/).waitFor();
  await foto(p, 'dialogo');
  await p.getByRole('button', { name: 'Listo' }).click();
  assert.equal(bd.turnos_enfermeria.length, 6, 'repite en los 3 días');
  await turno('9-10 años', '16 de enero', 'AM').click();
  await p.getByText('A esta hora ya está en 11-12 años').first().waitFor();
  await elegir('Ana');
  await elegir('Carla');
  await p.keyboard.press('Escape');
  await p.getByRole('dialog').waitFor({ state: 'detached' });
  await foto(p, 'calendario');

  await p.getByRole('button', { name: 'Generar PDF', exact: true }).click();
  assert.match(await guardarPdf(p, 'rol-v1'), /Rol de Enfermería v1\.pdf/);
  await turno('17-19 años', '8 de enero', 'PM').click();
  await elegir('Carla');
  await p.getByRole('button', { name: 'Listo' }).click();
  await p.getByText(/Hay cambios desde la/).waitFor();
  await foto(p, 'cambios');
  await p.getByRole('button', { name: 'Generar PDF', exact: true }).click();
  await p.getByText('v2.pdf').waitFor();
  assert.match(await guardarPdf(p, 'rol-v2'), /v2\.pdf/);
  await p.getByRole('button', { name: 'Personal' }).click();
  await foto(p, 'personal');
  await p.getByRole('button', { name: 'PDF de Ana Mora Jiménez' }).click();
  await p.getByText('Ana Mora Jiménez v2.pdf').waitFor();
  assert.match(await guardarPdf(p, 'rol-ana'), /Ana Mora Jiménez v2\.pdf/);
  assert.equal(bd.rol_enfermeria_versiones.length, 2, 'sin cambios no sube la versión');

  // Reportes por campamento, por persona y con una hoja por persona.
  await p.getByRole('button', { name: 'Calendario' }).click();
  await p.getByLabel('Campamento', { exact: true }).selectOption({ label: '11-12 años' });
  await p.getByRole('button', { name: 'Generar PDF de 11-12 años' }).click();
  await p.getByText('Rol de Enfermería - 11-12 años v2.pdf').waitFor();
  await guardarPdf(p, 'rol-campamento');
  await p.getByRole('button', { name: 'PDF con una hoja por persona' }).click();
  await p.getByText('Rol de Enfermería - 11-12 años - por persona v2.pdf').waitFor();
  await guardarPdf(p, 'rol-por-persona');
  await p.getByLabel('Ver las asignaciones de').selectOption({ label: 'Carla Núñez Peña' });
  await p.getByText('Carla Núñez Peña no tiene turnos en este campamento.').waitFor();
  await p.getByLabel('Campamento', { exact: true }).selectOption('todos');
  assert.equal(await p.locator('.rol-turno').count(), 2, 'solo los turnos de Carla');
  await p.getByRole('button', { name: 'Personal' }).click();

  // Enfermería: consulta sin editar.
  const e = await entrar(navegador, 'enfermeria', { viewport: { width: 1360, height: 900 }, acceptDownloads: true });
  await e.getByRole('link', { name: 'Rol de turnos' }).click();
  await e.locator('.rol-turno').first().waitFor();
  await foto(e, 'consulta');
  assert.equal(await e.locator('button.rol-turno').count(), 0, 'los turnos no se pueden tocar');
  assert.equal(await e.getByRole('button', { name: 'Personal' }).count(), 0, 'no administra personal');
  await e.getByLabel('Ver las asignaciones de').selectOption({ label: 'Ana Mora Jiménez' });
  assert.equal(await e.locator('.rol-turno').count(), 4, 'solo los turnos de Ana');
  await foto(e, 'consulta-persona');
  await e.getByRole('button', { name: 'Generar PDF de Ana Mora Jiménez' }).click();
  assert.match(await guardarPdf(e, 'consulta-ana'), /Ana Mora Jiménez v2\.pdf/);
  const quitado = bd.turnos_enfermeria.pop();
  await e.getByRole('button', { name: 'Generar PDF de Ana Mora Jiménez' }).click();
  await e.getByText('Rol de Enfermería - Ana Mora Jiménez.pdf').waitFor();
  assert.equal(bd.rol_enfermeria_versiones.length, 2, 'Enfermería no crea versiones');
  bd.turnos_enfermeria.push(quitado);
  await e.setViewportSize({ width: 390, height: 844 });
  await foto(e, 'consulta-celular');
  await e.context().close();

  await p.getByRole('button', { name: 'Eliminar a Beatriz Solano' }).click();
  await p.getByText('Beatriz Solano').waitFor({ state: 'detached' });
  assert.equal(bd.turnos_enfermeria.length, 6, 'sus 3 turnos se quitan');
  await p.context().close();

  p = await entrar(navegador, 'enfermeria_admin', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await p.goto(BASE + '/#/rol');
  await p.locator('.rol-turno').first().waitFor();
  await foto(p, 'celular');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'en el celular no se sale de la pantalla');
  assert.deepEqual(erroresPagina, []);
  console.log('ROL DE TURNOS: TODO FUNCIONA');
} catch (e) {
  console.error('FALLÓ:', e.message);
  process.exitCode = 1;
} finally { await navegador.close(); }
