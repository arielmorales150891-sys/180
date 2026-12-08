import type { Campamento, Iglesia, Rol } from './reglas';

// Nombres de usuario con el mismo patrón que las cuentas ya entregadas:
// <iglesia>.general (toda la iglesia) y <iglesia>.<campamento> (un campamento), p. ej. alajuela.c0608.

export interface CuentaNueva { usuario: string; rol: Rol; iglesia_id: number | null; campamento_id: number | null }

/** «Pérez Zeledón» → «perezzeledon». */
export function codigoIglesia(nombre: string): string {
  return nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30);
}

/** «6-8 años» → «c0608»; «Obreros y pastores» → «obreros»; «Retiro de jóvenes» → «retiro». */
export function codigoCampamento(nombre: string): string {
  const rango = /^(\d{1,2})\s*[-–a]\s*(\d{1,2})\b/.exec(nombre.trim());
  if (rango) return 'c' + rango[1].padStart(2, '0') + rango[2].padStart(2, '0');
  const palabra = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).find(p => p.length >= 2) ?? '';
  return palabra.slice(0, 20);
}

export const codigoValido = (c: string, max = 30) => new RegExp(`^[a-z0-9]{2,${max}}$`).test(c);

export function cuentasDeIglesia(iglesia: Pick<Iglesia, 'id'> & { cuenta: string }, campamentos: Campamento[]): CuentaNueva[] {
  return [
    { usuario: `${iglesia.cuenta}.general`, rol: 'iglesia_general', iglesia_id: iglesia.id, campamento_id: null },
    ...campamentos.filter(c => c.activo && c.cuenta).map(c => ({
      usuario: `${iglesia.cuenta}.${c.cuenta}`, rol: 'iglesia_campamento' as Rol, iglesia_id: iglesia.id, campamento_id: c.id,
    })),
  ];
}

export function cuentasDeCampamento(campamento: Pick<Campamento, 'id'> & { cuenta: string }, iglesias: Iglesia[]): CuentaNueva[] {
  return iglesias.filter(i => i.activa && i.cuenta).map(i => ({
    usuario: `${i.cuenta}.${campamento.cuenta}`, rol: 'iglesia_campamento' as Rol, iglesia_id: i.id, campamento_id: campamento.id,
  }));
}

/** Validación de las fechas de un campamento (texto ISO de <input type="date">). */
export function errorFechas(inicio: string, fin: string): string | null {
  if (!inicio && fin) return 'Falta la fecha de inicio.';
  if (inicio && fin && fin < inicio) return 'La fecha de fin no puede ser antes del inicio.';
  return null;
}

export function errorEdades(min: string, max: string): string | null {
  if (!min && !max) return null;
  if (!/^\d{1,2}$/.test(min) || !/^\d{1,2}$/.test(max)) return 'Escribe la edad mínima y la máxima.';
  if (Number(max) < Number(min)) return 'La edad máxima no puede ser menor que la mínima.';
  return null;
}

/** Texto de un rango de fechas: «11 al 13 de enero de 2027», «18 de enero de 2027». */
export function rangoFechas(inicio?: string | null, fin?: string | null): string {
  if (!inicio) return 'Sin fecha';
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const p = (iso: string) => iso.split('-').map(Number);
  const [a1, m1, d1] = p(inicio);
  if (!fin || fin === inicio) return `${d1} de ${MESES[m1 - 1]} de ${a1}`;
  const [a2, m2, d2] = p(fin);
  if (a1 === a2 && m1 === m2) return `${d1} al ${d2} de ${MESES[m1 - 1]} de ${a1}`;
  if (a1 === a2) return `${d1} de ${MESES[m1 - 1]} al ${d2} de ${MESES[m2 - 1]} de ${a1}`;
  return `${d1} de ${MESES[m1 - 1]} de ${a1} al ${d2} de ${MESES[m2 - 1]} de ${a2}`;
}
