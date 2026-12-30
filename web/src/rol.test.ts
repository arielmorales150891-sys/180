import { describe, expect, it } from 'vitest';
import type { Campamento } from './reglas';
import { carga, choques, contenidoRol, diaLargo, diasDe, horasDe, paraWhatsapp, personasDe, semanas, separar, telefonoLegible, textoHoras, type Asignacion, type Horario, type Persona } from './rol';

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
    expect(choques(a, [], 'a', 1, '2027-01-16', 'am')).toEqual([2]);
    expect(choques(a, [], 'b', 1, '2027-01-16', 'am')).toEqual([]);
    expect(carga(a, [], 'a')).toEqual({ turnos: 2, horas: 13 });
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
  const h = (campamento_id: number | null, fecha: string | null, turno: 'am' | 'pm', inicio: string, fin: string): Horario => ({ campamento_id, fecha, turno, inicio, fin });
  it('vale el horario más específico', () => {
    const hs = [h(null, null, 'am', '06:30:00', '13:00:00'), h(1, null, 'am', '08:00', '13:00'), h(1, '2027-01-15', 'am', '09:00', '12:30')];
    expect(textoHoras(horasDe([], 'am'))).toBe('7:00 a. m. a 2:00 p. m.');
    expect(textoHoras(horasDe([], 'pm', 1, '2027-01-15'))).toBe('2:00 p. m. a 8:00 p. m.');
    expect(horasDe(hs, 'am', 2, '2027-01-16')).toEqual({ inicio: '06:30', fin: '13:00' });
    expect(horasDe(hs, 'am', 1, '2027-01-14').inicio).toBe('08:00');
    expect(horasDe(hs, 'am', 1, '2027-01-15').inicio).toBe('09:00');
  });
  it('horas y choques con horarios distintos', () => {
    const hs = [h(1, null, 'am', '07:00', '15:30')];
    const a = [t(1, '2027-01-16', 'am', 'a'), t(2, '2027-01-16', 'pm', 'a')];
    expect(carga(a, hs, 'a')).toEqual({ turnos: 2, horas: 13 });
    expect(carga(a.slice(0, 1), hs, 'a').horas).toBe(8.5);
    expect(choques(a, hs, 'a', 2, '2027-01-16', 'pm')).toEqual([1]);
    expect(choques(a, [], 'a', 2, '2027-01-16', 'pm')).toEqual([]);
  });
  it('el horario cambia el contenido solo si no es el de siempre', () => {
    const base = contenidoRol([c1], [ana], []);
    expect(contenidoRol([c1], [ana], [], [h(null, null, 'am', '07:00:00', '14:00:00')])).toBe(base);
    expect(contenidoRol([c1], [ana], [], [h(1, null, 'pm', '14:00', '21:00')])).not.toBe(base);
    expect(contenidoRol([c1], [{ ...ana, telefono: '88881234' }], [])).toBe(base);
  });
  it('teléfonos', () => {
    expect(telefonoLegible('88881234')).toBe('8888-1234');
    expect(telefonoLegible('+50688881234')).toBe('+50688881234');
    expect(paraWhatsapp('88881234')).toBe('50688881234');
    expect(paraWhatsapp('+15551234567')).toBe('15551234567');
  });
});
