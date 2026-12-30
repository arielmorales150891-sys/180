import { describe, expect, it } from 'vitest';
import { BLOQUE, traerTodo } from './paginas';

const TOPE = 1000; // lo que Supabase devuelve como máximo por consulta
const tabla = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i}` }));
const servidor = (filas: { id: string }[]) => {
  const pedidos: [number, number][] = [];
  const pedir = async (desde: number, hasta: number) => {
    pedidos.push([desde, hasta]);
    return { data: filas.slice(desde, Math.min(hasta + 1, desde + TOPE)), error: null };
  };
  return { pedidos, pedir };
};

describe('traerTodo', () => {
  it.each([0, 1, BLOQUE - 1, BLOQUE, BLOQUE + 1, 1000, 1010, 2503])('trae las %i filas, en orden', async n => {
    const filas = tabla(n);
    expect(await traerTodo<{ id: string }>(servidor(filas).pedir, f => f.id)).toEqual(filas);
  });

  it('hace una sola consulta cuando todo cabe en un bloque', async () => {
    const s = servidor(tabla(160));
    await traerTodo<{ id: string }>(s.pedir, f => f.id);
    expect(s.pedidos).toEqual([[0, BLOQUE - 1]]);
  });

  it('no repite una fila que se corrió de bloque por un registro nuevo', async () => {
    const filas = tabla(BLOQUE + 10);
    const res = await traerTodo<{ id: string }>(async (desde, hasta) => {
      const data = filas.slice(desde, hasta + 1);
      if (desde === 0) filas.unshift({ id: 'nuevo' });
      return { data, error: null };
    }, f => f.id);
    expect(res.map(f => f.id)).toEqual(tabla(BLOQUE + 10).map(f => f.id));
  });

  it('falla si falla cualquier bloque, en vez de devolver una lista incompleta', async () => {
    const { pedir } = servidor(tabla(1010));
    await expect(traerTodo(async (d, h) => d === 0 ? pedir(d, h) : { data: null, error: new Error('red') }, () => '')).rejects.toThrow('red');
  });
});
