import { describe, expect, it } from 'vitest';
import { hojaInscritos, type RegistroCompleto } from './exportarLista';
import type { Catalogo, FilaLista } from './datos';

const catalogo = {
  iglesias: [{ id: 1, nombre: 'Heredia', activa: true }, { id: 2, nombre: 'Alajuela', activa: true }],
  campamentos: [{ id: 10, nombre: '9-10 años', orden: 2 }, { id: 20, nombre: '6-8 años', orden: 1 }],
  costos: [],
} as unknown as Catalogo;

const reg = (id: string, iglesia_id: number, campamento_id: number, apellido: string, extra: Partial<RegistroCompleto> = {}) => ({
  id, codigo: id.toUpperCase(), iglesia_id, campamento_id, tipo: 'campista', nombre: 'Ana', apellido, segundo_apellido: 'Mora',
  genero: 'mujer', fecha_nacimiento: '2018-03-15', edad: 8, telefono: '88881234', telefono_de: 'Madre', encargado_nombre: 'Rosa',
  cedula: '101110111', limites_actividades: [], padecimientos: false, padecimientos_detalle: null, alergias: true,
  alergias_detalle: ['Maní'], emergencia1_nombre: 'Rosa', emergencia1_telefono: '88884321', emergencia2_nombre: null,
  emergencia2_telefono: null, autoriza_traslado: true, retiro1_nombre: 'Rosa', retiro1_telefono: '88884321', retiro2_nombre: null,
  retiro2_telefono: null, estado: 'aprobado', ...extra,
}) as RegistroCompleto;

const registros = [reg('a', 1, 10, 'Zúñiga'), reg('b', 2, 10, 'Vargas'), reg('c', 1, 20, 'Arias'), reg('d', 1, 10, 'Brenes')];
const lista = [{ id: 'a', falta_permiso: true, falta_cedula: false }] as FilaLista[];

describe('exportar inscritos', () => {
  it('iglesia: agrupa por campamento en el orden del catálogo', () => {
    const h = hojaInscritos(registros.filter(r => r.iglesia_id === 1), catalogo, lista, false);
    expect(h.filas.map(f => f[0] ?? '')).toEqual(['Campamento 6-8 años (1)', 'C', '', 'Campamento 9-10 años (2)', 'D', 'A']);
    expect(h.negritas).toEqual([0, 3]);
    const a = h.filas[5];
    expect(a).toContain('Madre');
    expect(a).toContain('Maní');
    expect(a).toContain('15/03/2018');
    expect(a[a.length - 1]).toBe('Permiso firmado');
  });

  it('administración: por iglesia y luego por campamento', () => {
    const h = hojaInscritos(registros, catalogo, [], true);
    expect(h.filas.map(f => f[0] ?? '')).toEqual([
      'ALAJUELA (1)', '   Campamento 9-10 años (1)', 'B', '',
      'HEREDIA (3)', '   Campamento 6-8 años (1)', 'C', '   Campamento 9-10 años (2)', 'D', 'A',
    ]);
    expect(h.negritas).toEqual([0, 1, 4, 5, 7]);
  });
});
