// Metas de asistencia: cuántos campistas espera cada iglesia en cada campamento, contra los inscritos.
// Solo cuentan campistas (no líderes ni Staff) y solo campamentos con registro por persona (no Obreros).
// Funciones puras para poder probarlas sin Supabase.

export interface Meta { iglesia_id: number; campamento_id: number; meta: number }
/** Campistas inscritos (en el campamento, sin lista de espera) por iglesia y campamento. */
export interface Inscritos { iglesia_id: number; campamento_id: number; campistas: number }
export interface Avance { meta: number | null; campistas: number; porcentaje: number | null }

export const clave = (iglesia: number, campamento: number) => `${iglesia}-${campamento}`;

/** Porcentaje de alcance (entero); null si no hay meta o la meta es 0. */
export function porcentaje(campistas: number, meta: number | null): number | null {
  if (meta === null || meta <= 0) return null;
  return Math.round((campistas / meta) * 100);
}

/** Suma un conjunto de celdas: la meta total es null solo si ninguna celda tiene meta. */
export function sumarAvance(celdas: Avance[]): Avance {
  const conMeta = celdas.filter(c => c.meta !== null);
  const meta = conMeta.length ? conMeta.reduce((s, c) => s + (c.meta ?? 0), 0) : null;
  const campistas = celdas.reduce((s, c) => s + c.campistas, 0);
  return { meta, campistas, porcentaje: porcentaje(campistas, meta) };
}

/** Meta y campistas de cada celda iglesia × campamento. `metas` puede traer los valores aún sin guardar. */
export function avance(metas: Map<string, number | null>, inscritos: Inscritos[], iglesia: number, campamento: number): Avance {
  const meta = metas.get(clave(iglesia, campamento)) ?? null;
  const campistas = inscritos.filter(i => i.iglesia_id === iglesia && i.campamento_id === campamento).reduce((s, i) => s + i.campistas, 0);
  return { meta, campistas, porcentaje: porcentaje(campistas, meta) };
}

/** Texto escrito en la casilla de meta → número válido, null (vacía: sin meta) o undefined (no válido). */
export function leerMeta(texto: string): number | null | undefined {
  const t = texto.trim();
  if (!t) return null;
  if (!/^\d{1,4}$/.test(t)) return undefined;
  return Number(t);
}

/** Nivel para colorear el avance. */
export function nivel(p: number | null): 'sin-meta' | 'bajo' | 'medio' | 'alto' | 'logrado' {
  if (p === null) return 'sin-meta';
  if (p >= 100) return 'logrado';
  if (p >= 70) return 'alto';
  if (p >= 35) return 'medio';
  return 'bajo';
}
