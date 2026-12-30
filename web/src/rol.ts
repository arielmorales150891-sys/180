// Rol de turnos de Enfermería: cálculos del calendario, sin React ni Supabase para poder probarlos.
import { porFecha, type Campamento } from './reglas';

export type Turno = 'am' | 'pm';
export interface Persona { id: string; nombre: string; puesto: string | null; telefono?: string | null }
export interface Asignacion { campamento_id: number; fecha: string; turno: Turno; personal_id: string }
export const TURNOS: { id: Turno; nombre: string }[] = [{ id: 'am', nombre: 'AM' }, { id: 'pm', nombre: 'PM' }];

// ── Horarios ──
/** Sin campamento: general. Con campamento y sin fecha: todo ese campamento. Con fecha: solo ese día. */
export interface Horario { campamento_id: number | null; fecha: string | null; turno: Turno; inicio: string; fin: string }
export interface Horas { inicio: string; fin: string }
/** Los de siempre, mientras no se guarde otro horario general. */
export const HORAS_BASE: Record<Turno, Horas> = { am: { inicio: '07:00', fin: '14:00' }, pm: { inicio: '14:00', fin: '20:00' } };

/** Horario de un turno: el del día, si no el del campamento, si no el general. */
export function horasDe(horarios: Horario[], turno: Turno, campamentoId: number | null = null, fecha: string | null = null): Horas {
  const de = (c: number | null, f: string | null) => horarios.find(h => h.turno === turno && h.campamento_id === c && h.fecha === f);
  const h = (fecha && de(campamentoId, fecha)) || (campamentoId !== null && de(campamentoId, null)) || de(null, null) || HORAS_BASE[turno];
  return { inicio: h.inicio.slice(0, 5), fin: h.fin.slice(0, 5) };
}
const hora12 = (h: string) => { const [a, m] = h.split(':'); const n = Number(a); return `${n % 12 || 12}:${m} ${n < 12 ? 'a. m.' : 'p. m.'}`; };
/** «7:00 a. m. a 2:00 p. m.». */
export const textoHoras = (h: Horas) => `${hora12(h.inicio)} a ${hora12(h.fin)}`;
export const mismasHoras = (a: Horas, b: Horas) => a.inicio === b.inicio && a.fin === b.fin;
const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

// ── Teléfono ──
/** «88881234» → «8888-1234». */
export const telefonoLegible = (t: string) => /^\d{8}$/.test(t) ? `${t.slice(0, 4)}-${t.slice(4)}` : t;
/** Número para wa.me: con código de país (506 si son 8 dígitos). */
export const paraWhatsapp = (t: string) => { const n = t.replace(/\D/g, ''); return n.length === 8 ? '506' + n : n; };

/** Un color por campamento, en orden de fecha (los mismos en la pantalla y en el PDF). */
export const COLORES = ['#d9480f', '#1c7ed6', '#2f9e44', '#9c36b5', '#b7860b', '#0c8599', '#c2255c', '#495057'];
export const colorDe = (campamentos: Campamento[], id: number) => COLORES[Math.max(0, conFechas(campamentos).findIndex(c => c.id === id)) % COLORES.length];

export function sumarDias(iso: string, n: number): string {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const diaSemana = (iso: string) => (new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7; // 0 = lunes

const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** «viernes 8 de enero». */
export const diaLargo = (iso: string) => `${DIAS[diaSemana(iso)]} ${Number(iso.slice(8))} de ${MESES[Number(iso.slice(5, 7)) - 1]}`;

/** Días de un campamento, del inicio al fin inclusive. */
export function diasDe(c: Campamento): string[] {
  if (!c.fecha_inicio) return [];
  const fin = c.fecha_fin && c.fecha_fin > c.fecha_inicio ? c.fecha_fin : c.fecha_inicio;
  const dias: string[] = [];
  for (let d = c.fecha_inicio; d <= fin && dias.length < 60; d = sumarDias(d, 1)) dias.push(d);
  return dias;
}

/** Campamentos que van en el calendario: activos y con fecha, en orden de fecha. */
export const conFechas = (campamentos: Campamento[]) => campamentos.filter(c => c.activo && c.fecha_inicio)
  .sort((a, b) => a.fecha_inicio! < b.fecha_inicio! ? -1 : a.fecha_inicio! > b.fecha_inicio! ? 1 : porFecha(a, b));

const finDe = (c: Campamento) => diasDe(c).at(-1)!;
/**
 * Día de relevo: si un campamento sale el mismo día que otro entra, AM es del que sale y PM del que entra.
 * Devuelve el campamento que tiene ese turno en lugar de `c`, si lo hay.
 */
export function relevo(campamentos: Campamento[], c: Campamento, fecha: string, turno: Turno): Campamento | undefined {
  // `a` termina ese día y `b` empieza ese día; dos campamentos con las mismas fechas no se relevan.
  const releva = (a: Campamento, b: Campamento) => a.id !== b.id && finDe(a) === fecha && b.fecha_inicio === fecha
    && (a.fecha_inicio! < fecha || finDe(b) > fecha);
  return conFechas(campamentos).find(o => turno === 'am' ? releva(o, c) : releva(c, o));
}
/** Turnos que le tocan a un campamento en un día. */
export const turnosDe = (campamentos: Campamento[], c: Campamento, fecha: string) => TURNOS.filter(t => !relevo(campamentos, c, fecha, t.id));

/** Semanas (lunes a domingo) en las que hay campamento, con los campamentos de cada día. */
export function semanas(campamentos: Campamento[]): { fecha: string; campamentos: Campamento[] }[][] {
  const porDia = new Map<string, Campamento[]>();
  for (const c of campamentos) for (const d of diasDe(c)) porDia.set(d, [...(porDia.get(d) ?? []), c]);
  const lunes = [...new Set([...porDia.keys()].map(d => sumarDias(d, -diaSemana(d))))].sort();
  return lunes.map(l => Array.from({ length: 7 }, (_, i) => { const fecha = sumarDias(l, i); return { fecha, campamentos: porDia.get(fecha) ?? [] }; }));
}

export const mismoTurno = (a: Asignacion, campamentoId: number, fecha: string, turno: Turno) =>
  a.campamento_id === campamentoId && a.fecha === fecha && a.turno === turno;

/** Personas de un turno, por nombre. */
export const personasDe = (personal: Persona[], asignaciones: Asignacion[], campamentoId: number, fecha: string, turno: Turno) =>
  personal.filter(p => asignaciones.some(a => a.personal_id === p.id && mismoTurno(a, campamentoId, fecha, turno)))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

/** Asignaciones de días o turnos que ya no son del campamento (cambiaron las fechas) o de campamentos sin fecha o inactivos. */
export function separar(campamentos: Campamento[], asignaciones: Asignacion[]): { vigentes: Asignacion[]; fuera: Asignacion[] } {
  const validos = new Set(conFechas(campamentos).flatMap(c => diasDe(c).flatMap(d => turnosDe(campamentos, c, d).map(t => `${c.id}|${d}|${t.id}`))));
  const vigente = (a: Asignacion) => validos.has(`${a.campamento_id}|${a.fecha}|${a.turno}`);
  return { vigentes: asignaciones.filter(vigente), fuera: asignaciones.filter(a => !vigente(a)) };
}

/** Otros campamentos donde la persona ya está a esas horas (los horarios se cruzan, sea AM o PM). */
export function choques(asignaciones: Asignacion[], horarios: Horario[], personaId: string, campamentoId: number, fecha: string, turno: Turno): number[] {
  const mio = horasDe(horarios, turno, campamentoId, fecha);
  return [...new Set(asignaciones.filter(a => a.personal_id === personaId && a.fecha === fecha && a.campamento_id !== campamentoId).filter(a => {
    const otro = horasDe(horarios, a.turno, a.campamento_id, a.fecha);
    return otro.inicio < mio.fin && mio.inicio < otro.fin;
  }).map(a => a.campamento_id))];
}

export function carga(asignaciones: Asignacion[], horarios: Horario[], personaId: string): { turnos: number; horas: number } {
  // Dos campamentos en el mismo turno son un solo turno de trabajo, y las horas que se cruzan cuentan una vez.
  const propias = asignaciones.filter(a => a.personal_id === personaId);
  let total = 0;
  for (const fecha of new Set(propias.map(a => a.fecha))) {
    const tramos = propias.filter(a => a.fecha === fecha).map(a => horasDe(horarios, a.turno, a.campamento_id, fecha))
      .map(h => [minutos(h.inicio), minutos(h.fin)]).sort((a, b) => a[0] - b[0]);
    let hasta = 0;
    for (const [i, f] of tramos) { if (f > hasta) { total += f - Math.max(i, hasta); hasta = f; } }
  }
  return { turnos: new Set(propias.map(a => `${a.fecha}|${a.turno}`)).size, horas: Math.round(total / 6) / 10 };
}

/** Lo que dice el rol, en un texto comparable: si cambia, el PDF anterior quedó desactualizado. El horario va solo si no es el de siempre. */
export function contenidoRol(campamentos: Campamento[], personal: Persona[], asignaciones: Asignacion[], horarios: Horario[] = []): string {
  return JSON.stringify(conFechas(campamentos).map(c => [c.nombre, diasDe(c).map(d => [d, ...TURNOS.map(t => {
    if (relevo(campamentos, c, d, t.id)) return null;
    const h = horasDe(horarios, t.id, c.id, d);
    return [...personasDe(personal, asignaciones, c.id, d, t.id).map(p => p.puesto ? `${p.nombre} (${p.puesto})` : p.nombre),
      ...(mismasHoras(h, HORAS_BASE[t.id]) ? [] : [`@${h.inicio}-${h.fin}`])];
  })])]));
}
