import { supabase } from './supabase';
import { traerTodo } from './paginas';

// Resúmenes del panel (Asistencia y Finanzas): vienen de las vistas v_asistencia y v_finanzas,
// que ya respetan el alcance de cada usuario. Aquí solo se agrupan por iglesia y se suman.

export interface FilaAsistencia {
  iglesia_id: number; iglesia: string; campamento_id: number; campamento: string; orden: number;
  campistas_hombre: number; campistas_mujer: number; lideres_hombre: number; lideres_mujer: number;
  staff: number; cantidad_grupal: number; total_sin_staff: number; total_general: number; costo_total: number;
}
export interface FilaFinanzas {
  iglesia_id: number; iglesia: string; campamento_id: number; campamento: string; orden: number;
  campistas: number; lideres: number; staff: number; total_general: number; costo_total: number; pagado: number; saldo: number;
}
export interface Pago {
  id: string; iglesia_id: number; campamento_id: number; monto: number | null; fecha: string; detalle: string | null; creado_en: string;
}

export const COLUMNAS_ASISTENCIA = ['campistas_hombre', 'campistas_mujer', 'lideres_hombre', 'lideres_mujer', 'staff',
  'cantidad_grupal', 'total_sin_staff', 'total_general', 'costo_total'] as const;
export const COLUMNAS_FINANZAS = ['campistas', 'lideres', 'staff', 'total_general', 'costo_total', 'pagado', 'saldo'] as const;

type Numericas<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T];
export interface Grupo<T> { iglesia_id: number; iglesia: string; filas: T[]; subtotal: Record<string, number> }

export function sumar<T>(filas: T[], columnas: readonly Numericas<T>[]): Record<string, number> {
  const total: Record<string, number> = {};
  for (const c of columnas) total[c as string] = filas.reduce((s, f) => s + Number(f[c] ?? 0), 0);
  return total;
}

/** Agrupa por iglesia (orden alfabético, sin importar tildes) y, dentro, por campamento: según `posicion` (la del catálogo, por fecha) o, si falta, por `orden`. */
export function agruparPorIglesia<T extends { iglesia_id: number; campamento_id: number; iglesia: string; orden: number }>(
  filas: T[], columnas: readonly Numericas<T>[], posicion?: ReadonlyMap<number, number>,
): { grupos: Grupo<T>[]; total: Record<string, number> } {
  const mapa = new Map<number, T[]>();
  for (const f of filas) mapa.set(f.iglesia_id, [...(mapa.get(f.iglesia_id) ?? []), f]);
  const grupos = [...mapa.values()]
    .map(fs => {
      const lugar = (f: T) => posicion?.get(f.campamento_id) ?? 1000 + f.orden;
      const ordenadas = [...fs].sort((a, b) => lugar(a) - lugar(b));
      return { iglesia_id: fs[0].iglesia_id, iglesia: fs[0].iglesia, filas: ordenadas, subtotal: sumar(ordenadas, columnas) };
    })
    .sort((a, b) => a.iglesia.localeCompare(b.iglesia, 'es'));
  return { grupos, total: sumar(filas, columnas) };
}

/** Monto escrito por una persona («₡25.000», «25 000», «25000,00») a colones enteros; null si no es válido. */
export function leerMonto(texto: string): number | null {
  const limpio = texto.replace(/[₡\s]/g, '').replace(/[.,](\d{2})$/, '').replace(/[.,]/g, '');
  if (!/^\d{1,9}$/.test(limpio)) return null;
  const n = Number(limpio);
  return n > 0 ? n : null;
}

export function fechaCorta(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'][m - 1]} ${a}`;
}

export async function cargarAsistencia(): Promise<FilaAsistencia[]> {
  const { data, error } = await supabase.from('v_asistencia').select('*');
  if (error) throw error;
  return data as FilaAsistencia[];
}

export async function cargarFinanzas(): Promise<{ filas: FilaFinanzas[]; pagos: Pago[] }> {
  const [f, pagos] = await Promise.all([
    supabase.from('v_finanzas').select('*'),
    traerTodo<Pago>((desde, hasta) => supabase.from('pagos').select('id,iglesia_id,campamento_id,monto,fecha,detalle,creado_en')
      .order('fecha', { ascending: false }).order('creado_en', { ascending: false }).order('id').range(desde, hasta), p => p.id),
  ]);
  if (f.error) throw f.error;
  return { filas: f.data as FilaFinanzas[], pagos };
}

/** Posición de cada campamento en el catálogo (que ya viene ordenado por fecha). */
export function posiciones(campamentos: readonly { id: number }[]): Map<number, number> {
  return new Map(campamentos.map((c, i) => [c.id, i]));
}
