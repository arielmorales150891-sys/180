import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { codigoCampamento, codigoIglesia, cuentasDeCampamento, cuentasDeIglesia, errorEdades, errorFechas, rangoFechas } from './config';
import { agruparPorIglesia, fechaCorta, leerMonto } from './resumen';
import { letraColumna, libroXlsx, nombreHoja } from './excel';
import type { Campamento, Iglesia } from './reglas';

const camp = (id: number, nombre: string, cuenta: string, activo = true): Campamento => ({
  id, nombre, cuenta, activo, edad_min: null, edad_max: null, es_grupal: false, tipos_permitidos: ['campista'], fecha_inicio: null, orden: id,
});

describe('códigos de cuenta', () => {
  it('iglesias sin tildes ni espacios', () => {
    expect(codigoIglesia('Pérez Zeledón')).toBe('perezzeledon');
    expect(codigoIglesia('León XIII')).toBe('leonxiii');
    expect(codigoIglesia('Ujarrás')).toBe('ujarras');
  });
  it('campamentos por rango de edad o primera palabra', () => {
    expect(codigoCampamento('6-8 años')).toBe('c0608');
    expect(codigoCampamento('20-25 años')).toBe('c2025');
    expect(codigoCampamento('Obreros y pastores')).toBe('obreros');
    expect(codigoCampamento('Retiro de jóvenes')).toBe('retiro');
  });
  it('arma las cuentas de una iglesia nueva y de un campamento nuevo', () => {
    const c = [camp(1, '6-8 años', 'c0608'), camp(2, 'Viejo', 'viejo', false)];
    expect(cuentasDeIglesia({ id: 40, cuenta: 'nueva' }, c).map(x => x.usuario)).toEqual(['nueva.general', 'nueva.c0608']);
    const iglesias: Iglesia[] = [{ id: 1, nombre: 'A', activa: true, cuenta: 'a' }, { id: 2, nombre: 'B', activa: false, cuenta: 'b' }];
    expect(cuentasDeCampamento({ id: 9, cuenta: 'retiro' }, iglesias)).toEqual([
      { usuario: 'a.retiro', rol: 'iglesia_campamento', iglesia_id: 1, campamento_id: 9 }]);
  });
});

describe('validaciones de campamento', () => {
  it('fechas y edades', () => {
    expect(errorFechas('2027-01-11', '2027-01-13')).toBeNull();
    expect(errorFechas('2027-01-13', '2027-01-11')).toMatch(/antes/);
    expect(errorFechas('', '2027-01-11')).toMatch(/inicio/);
    expect(errorEdades('6', '8')).toBeNull();
    expect(errorEdades('', '')).toBeNull();
    expect(errorEdades('9', '6')).toMatch(/menor/);
  });
  it('rango de fechas legible', () => {
    expect(rangoFechas('2027-01-18', '2027-01-18')).toBe('18 de enero de 2027');
    expect(rangoFechas('2027-01-11', '2027-01-13')).toBe('11 al 13 de enero de 2027');
    expect(rangoFechas('2027-01-30', '2027-02-02')).toBe('30 de enero al 2 de febrero de 2027');
    expect(rangoFechas(null)).toBe('Sin fecha');
  });
});

describe('resúmenes', () => {
  const fila = (iglesia_id: number, iglesia: string, orden: number, costo_total: number, pagado: number) =>
    ({ iglesia_id, iglesia, orden, campamento: 'c' + orden, campamento_id: orden, costo_total, pagado, saldo: costo_total - pagado });
  it('agrupa por iglesia en orden alfabético y suma', () => {
    const { grupos, total } = agruparPorIglesia([fila(2, 'Zetillal', 2, 100, 0), fila(1, 'Álajuela', 3, 50, 20), fila(1, 'Álajuela', 1, 10, 0)],
      ['costo_total', 'pagado', 'saldo']);
    expect(grupos.map(g => g.iglesia)).toEqual(['Álajuela', 'Zetillal']);
    expect(grupos[0].filas.map(f => f.orden)).toEqual([1, 3]);
    expect(grupos[0].subtotal).toEqual({ costo_total: 60, pagado: 20, saldo: 40 });
    expect(total).toEqual({ costo_total: 160, pagado: 20, saldo: 140 });
  });
  it('lee montos como los escribe la gente', () => {
    expect(leerMonto('25000')).toBe(25000);
    expect(leerMonto('₡25.000')).toBe(25000);
    expect(leerMonto('25 000')).toBe(25000);
    expect(leerMonto('25000,00')).toBe(25000);
    expect(leerMonto('1.250.000')).toBe(1250000);
    expect(leerMonto('0')).toBeNull();
    expect(leerMonto('-5')).toBeNull();
    expect(leerMonto('abc')).toBeNull();
  });
  it('fecha corta', () => expect(fechaCorta('2027-01-08')).toBe('8 ene 2027'));
});

describe('excel', () => {
  it('columnas y nombres de hoja', () => {
    expect([0, 25, 26, 27, 701].map(letraColumna)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ']);
    const usados = new Set<string>();
    expect(nombreHoja('Pagos: enero/febrero', usados)).toBe('Pagos  enero febrero');
    expect(nombreHoja('Pagos', usados)).toBe('Pagos');
    expect(nombreHoja('pagos', usados)).toBe('pagos (2)');
  });
  it('genera un libro válido con texto escapado, números y negritas', () => {
    const libro = unzipSync(libroXlsx([{ nombre: 'Resumen', columnas: [{ titulo: 'Iglesia' }, { titulo: 'Monto', moneda: true }],
      filas: [['A & B <x>', 18850], ['TOTAL', 18850]], negritas: [1] }]));
    expect(Object.keys(libro)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']));
    const hoja = strFromU8(libro['xl/worksheets/sheet1.xml']);
    expect(hoja).toContain('A &amp; B &lt;x&gt;');
    expect(hoja).toContain('<c r="B2" s="2"><v>18850</v></c>');
    expect(hoja).toContain('<c r="B3" s="3"><v>18850</v></c>');
    expect(strFromU8(libro['xl/workbook.xml'])).toContain('name="Resumen"');
  });
});
