import { describe, expect, it } from 'vitest';
import type { Campamento } from './reglas';
import { carga, choques, contenidoRol, diaLargo, diasDe, personasDe, semanas, separar, type Asignacion, type Persona } from './rol';

const camp = (id: number, fecha_inicio: string | null, fecha_fin: string | null = null, activo = true) =>
  ({ id, nombre: `C${id}`, fecha_inicio, fecha_fin, activo, es_grupal: false, orden: id } as Campamento);
const ana: Persona = { id: 'a', nombre: 'Ana', puesto: 'Enfermera' }, bea: Persona = { id: 'b', nombre: 'Bea', puesto: null };
const t = (campamento_id: number, fecha: string, turno: 'am' | 'pm', personal_id: string): Asignacion => ({ campamento_id, fecha, turno, personal_id });
const c1 = camp(1, '2027-01-14', '2027-01-16'), c2 = camp(2, '2027-01-16', '2027-01-17');

describe('rol de turnos', () => {
  it('días del campamento, incluso entre meses y de un solo día', () => {
    expect(diasDe(c1)).toEqual(['2027-01-14', '2027-01-15', '2027-01-16']);
    expect(diasDe(camp(3, '2027-01-31', '2027-02-01'))).toEqual(['2027-01-31', '2027-02-01']);
    expect(diasDe(camp(3, '2027-01-18'))).toEqual(['2027-01-18']);
    expect(diasDe(camp(3, null))).toEqual([]);
    expect(diaLargo('2027-01-18')).toBe('lunes 18 de enero');
  });
  it('semanas de lunes a domingo, con dos campamentos el mismo día', () => {
    const s = semanas([c1, c2]);
    expect(s).toHaveLength(1);
    expect(s[0].map(d => d.campamentos.map(c => c.id))).toEqual([[], [], [], [1], [1], [1, 2], [2]]);
    expect(s[0][0].fecha).toBe('2027-01-11');
    expect(semanas([c1, camp(3, '2027-01-25')])).toHaveLength(2);
  });
  it('personas, choques y horas (dos campamentos a la misma hora cuentan una vez)', () => {
    const a = [t(1, '2027-01-16', 'am', 'b'), t(1, '2027-01-16', 'am', 'a'), t(2, '2027-01-16', 'am', 'a'), t(2, '2027-01-17', 'pm', 'a')];
    expect(personasDe([bea, ana], a, 1, '2027-01-16', 'am').map(p => p.nombre)).toEqual(['Ana', 'Bea']);
    expect(choques(a, 'a', 1, '2027-01-16', 'am')).toEqual([2]);
    expect(choques(a, 'b', 1, '2027-01-16', 'am')).toEqual([]);
    expect(carga(a, 'a')).toEqual({ turnos: 2, horas: 13 });
  });
  it('separa lo que quedó fuera de las fechas', () => {
    const a = [t(1, '2027-01-14', 'am', 'a'), t(1, '2027-01-20', 'am', 'a'), t(9, '2027-01-14', 'am', 'a')];
    const r = separar([c1, camp(9, '2027-01-14', null, false)], a);
    expect(r.vigentes).toEqual([a[0]]);
    expect(r.fuera).toEqual([a[1], a[2]]);
  });
  it('el contenido cambia solo si cambia el rol, no el orden', () => {
    const a = [t(1, '2027-01-14', 'am', 'a'), t(1, '2027-01-14', 'am', 'b')];
    const base = contenidoRol([c1], [ana, bea], a);
    expect(contenidoRol([c1], [bea, ana], [...a].reverse())).toBe(base);
    expect(contenidoRol([c1], [ana, bea], a.slice(1))).not.toBe(base);
    expect(contenidoRol([c1], [ana, { ...bea, nombre: 'Beatriz' }], a)).not.toBe(base);
    expect(contenidoRol([{ ...c1, fecha_fin: '2027-01-17' }], [ana, bea], a)).not.toBe(base);
  });
});
