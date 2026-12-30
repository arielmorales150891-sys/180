// Rol de turnos de Enfermería: cálculos del calendario, sin React ni Supabase para poder probarlos.
import { porFecha, type Campamento } from './reglas';

export type Turno = 'am' | 'pm';
export interface Persona { id: string; nombre: string; puesto: string | null }
export interface Asignacion { campamento_id: number; fecha: string; turno: Turno; personal_id: string }
export const TURNOS: { id: Turno; nombre: string; horario: string; horas: number }[] = [
  { id: 'am', nombre: 'AM', horario: '7:00 a. m. a 2:00 p. m.', horas: 7 },
  { id: 'pm', nombre: 'PM', horario: '2:00 p. m. a 8:00 p. m.', horas: 6 },
];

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

/** Asignaciones de días que ya no son del campamento (cambiaron las fechas) o de campamentos sin fecha o inactivos. */
export function separar(campamentos: Campamento[], asignaciones: Asignacion[]): { vigentes: Asignacion[]; fuera: Asignacion[] } {
  const validos = new Set(conFechas(campamentos).flatMap(c => diasDe(c).map(d => `${c.id}|${d}`)));
  const vigente = (a: Asignacion) => validos.has(`${a.campamento_id}|${a.fecha}`);
  return { vigentes: asignaciones.filter(vigente), fuera: asignaciones.filter(a => !vigente(a)) };
}

/** Otros campamentos donde la persona ya está a la misma hora. */
export const choques = (asignaciones: Asignacion[], personaId: string, campamentoId: number, fecha: string, turno: Turno) =>
  asignaciones.filter(a => a.personal_id === personaId && a.fecha === fecha && a.turno === turno && a.campamento_id !== campamentoId).map(a => a.campamento_id);

export function carga(asignaciones: Asignacion[], personaId: string): { turnos: number; horas: number } {
  // Dos campamentos a la misma hora son un solo turno de trabajo.
  const propios = new Set(asignaciones.filter(a => a.personal_id === personaId).map(a => `${a.fecha}|${a.turno}`));
  return { turnos: propios.size, horas: [...propios].reduce((n, k) => n + TURNOS.find(t => k.endsWith(t.id))!.horas, 0) };
}

/** Lo que dice el rol, en un texto comparable: si cambia, el PDF anterior quedó desactualizado. */
export function contenidoRol(campamentos: Campamento[], personal: Persona[], asignaciones: Asignacion[]): string {
  return JSON.stringify(conFechas(campamentos).map(c => [c.nombre, diasDe(c).map(d => [d, ...TURNOS.map(t =>
    personasDe(personal, asignaciones, c.id, d, t.id).map(p => p.puesto ? `${p.nombre} (${p.puesto})` : p.nombre))])]));
}
