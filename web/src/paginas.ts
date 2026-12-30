/** Filas por consulta. Supabase corta cada respuesta en 1000 filas sin avisar; se pide menos para no rozar ese tope. */
export const BLOQUE = 500;

type Respuesta = PromiseLike<{ data: unknown; error: unknown }>;

/**
 * Trae todas las filas de una consulta, bloque por bloque. La consulta debe tener un orden único
 * (terminar en `id` o similar) para que ninguna fila se salte entre bloques. `clave` descarta las
 * que se repiten si alguien registra a otra persona mientras se carga.
 */
export async function traerTodo<T>(pedir: (desde: number, hasta: number) => Respuesta, clave: (fila: T) => string): Promise<T[]> {
  const filas = new Map<string, T>();
  for (let desde = 0; ; desde += BLOQUE) {
    const { data, error } = await pedir(desde, desde + BLOQUE - 1);
    if (error) throw error;
    const bloque = data as T[];
    for (const f of bloque) if (!filas.has(clave(f))) filas.set(clave(f), f);
    if (bloque.length < BLOQUE) return [...filas.values()];
  }
}
