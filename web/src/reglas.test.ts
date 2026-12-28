import { describe, expect, it } from 'vitest';
import {
  aFila, agregarItem, camposVisibles, campamentosElegibles, colones, costo, desdeFila, edadEn, fechaISO, fichaVacia,
  fueraDeRango, mensajeError, tiposDisponibles, validar, type Campamento, type Ficha, type Perfil,
} from './reglas';

const camp = (id: number, nombre: string, min: number | null, max: number | null, extra: Partial<Campamento> = {}): Campamento =>
  ({ id, nombre, edad_min: min, edad_max: max, es_grupal: false, tipos_permitidos: ['campista', 'lider', 'staff'], fecha_inicio: null, orden: id, activo: true, ...extra });
const C68 = camp(1, '6-8 años', 6, 8);
const C2025 = camp(7, '20-25 años', 20, 25);
const OBREROS = camp(8, 'Obreros y pastores', null, null, { es_grupal: true, tipos_permitidos: [] });
const perfil = (rol: Perfil['rol'], iglesia: number | null = 2, campamento: number | null = null): Perfil =>
  ({ user_id: 'u', usuario: 'x', rol, iglesia_id: iglesia, campamento_id: campamento });

function fichaValida(extra: Partial<Ficha> = {}): Ficha {
  return {
    ...fichaVacia(perfil('iglesia_general')), campamento_id: 1, tipo: 'campista',
    nombre: 'Ana', apellido: 'Pérez', segundo_apellido: 'Mora', telefono: '8888-1234', telefono_de: 'Madre', genero: 'mujer',
    dia: '15', mes: '3', anio: '2019', encargado_nombre: 'María Mora', cedula: '1-0234-0567',
    padecimientos: false, alergias: false, emergencia1_nombre: 'María Mora', emergencia1_telefono: '8888 1234',
    autoriza_traslado: true, retiro1_nombre: 'José Pérez', retiro1_telefono: '87654321', ...extra,
  };
}

describe('fecha y edad', () => {
  it('arma la fecha desde día, mes y año y rechaza fechas que no existen', () => {
    expect(fechaISO('5', '1', '2018')).toBe('2018-01-05');
    expect(fechaISO('29', '2', '2020')).toBe('2020-02-29');
    expect(fechaISO('29', '2', '2019')).toBeNull();
    expect(fechaISO('31', '4', '2019')).toBeNull();
    expect(fechaISO('', '4', '2019')).toBeNull();
  });
  it('cuenta años cumplidos igual que la base de datos', () => {
    expect(edadEn('2019-03-15', '2027-01-10')).toBe(7);
    expect(edadEn('2019-01-10', '2027-01-10')).toBe(8);
    expect(edadEn('2019-01-11', '2027-01-10')).toBe(7);
    expect(edadEn('2028-01-01', '2027-01-10')).toBeNull();
  });
  it('advierte solo a campistas fuera del rango del campamento', () => {
    expect(fueraDeRango(12, 'campista', C68)).toBe(true);
    expect(fueraDeRango(7, 'campista', C68)).toBe(false);
    expect(fueraDeRango(40, 'lider', C68)).toBe(false);
    expect(fueraDeRango(50, 'campista', OBREROS)).toBe(false);
  });
});

describe('campos condicionales', () => {
  it('encargado y cédula solo para campistas; retiro solo para campistas menores', () => {
    expect(camposVisibles('campista', 7)).toEqual({ cedula: true, encargado: true, retiro: true, cedulaDelEncargado: true, telefonoDe: true });
    expect(camposVisibles('campista', 22)).toEqual({ cedula: true, encargado: false, retiro: false, cedulaDelEncargado: false, telefonoDe: false });
    expect(camposVisibles('lider', 30)).toEqual({ cedula: false, encargado: false, retiro: false, cedulaDelEncargado: false, telefonoDe: false });
    expect(camposVisibles('staff', 16)).toEqual({ cedula: false, encargado: false, retiro: false, cedulaDelEncargado: false, telefonoDe: true });
    expect(camposVisibles('campista', null).telefonoDe).toBe(true);
    expect(camposVisibles('lider', null).telefonoDe).toBe(false);
  });
  it('menores: hay que indicar de quién es el teléfono', () => {
    expect(validar(fichaValida({ telefono_de: '' }), C68, '2027-01-10').telefono_de).toMatch(/de quién/);
    expect(validar(fichaValida({ telefono_de: 'Otra persona' }), C68, '2027-01-10').telefono_de_otro).toMatch(/de quién/);
    expect(validar(fichaValida({ telefono_de: 'Otra persona', telefono_de_otro: 'Abuela' }), C68, '2027-01-10')).toEqual({});
    expect(aFila(fichaValida({ telefono_de: 'Otra persona', telefono_de_otro: ' Abuela  materna ' }), 7).telefono_de).toBe('Abuela materna');
    expect(aFila(fichaValida({ tipo: 'lider', anio: '1990' }), 36).telefono_de).toBeNull();
    expect(validar(fichaValida({ tipo: 'lider', anio: '1990', telefono_de: '' }), C68, '2027-01-10')).toEqual({});
  });
  it('Staff solo aparece para la administración', () => {
    expect(tiposDisponibles('iglesia_general', C68)).toEqual(['campista', 'lider']);
    expect(tiposDisponibles('admin', C68)).toEqual(['campista', 'lider', 'staff']);
    expect(tiposDisponibles('admin_config', C68)).toEqual(['campista', 'lider', 'staff']);
  });
  it('campamentos según el usuario', () => {
    const todos = [C2025, OBREROS, C68];
    expect(campamentosElegibles(perfil('iglesia_general'), todos).map(c => c.id)).toEqual([1, 7]);
    expect(campamentosElegibles(perfil('iglesia_campamento', 2, 7), todos).map(c => c.id)).toEqual([7]);
    expect(campamentosElegibles(perfil('admin', null), todos).map(c => c.id)).toEqual([1, 7, 8]);
  });
});

describe('costo', () => {
  const costos = [{ campamento_id: 1, tipo: 'campista' as const, monto: 18850 }, { campamento_id: 1, tipo: 'lider' as const, monto: 18850 }];
  it('usa el costo del campamento y Staff siempre es 0', () => {
    expect(costo(costos, 1, 'campista')).toBe(18850);
    expect(costo(costos, 1, 'staff')).toBe(0);
    expect(costo(costos, null, 'campista')).toBeNull();
    expect(colones(18850)).toBe('₡18 850');
  });
});

describe('validación', () => {
  it('una ficha completa no tiene errores', () => {
    expect(validar(fichaValida(), C68, '2027-01-10')).toEqual({});
  });
  it('pide lo obligatorio', () => {
    const e = validar(fichaVacia(perfil('iglesia_general')), C68, '2027-01-10');
    for (const k of ['campamento_id', 'tipo', 'nombre', 'apellido', 'segundo_apellido', 'telefono', 'genero', 'fecha',
      'padecimientos', 'alergias', 'emergencia1_nombre', 'emergencia1_telefono', 'autoriza_traslado']) expect(e).toHaveProperty(k);
  });
  it('campista menor requiere encargado, cédula y contacto de retiro', () => {
    const e = validar(fichaValida({ encargado_nombre: '', cedula: '', retiro1_nombre: '', retiro1_telefono: '' }), C68, '2027-01-10');
    expect(Object.keys(e).sort()).toEqual(['cedula', 'encargado_nombre', 'retiro1_nombre', 'retiro1_telefono']);
  });
  it('adulto no requiere contacto de retiro; líder no requiere encargado ni cédula', () => {
    expect(validar(fichaValida({ anio: '2004', campamento_id: 7, retiro1_nombre: '', retiro1_telefono: '' }), C2025, '2027-01-10')).toEqual({});
    expect(validar(fichaValida({ tipo: 'lider', anio: '1990', encargado_nombre: '', cedula: '', retiro1_nombre: '' }), C68, '2027-01-10')).toEqual({});
  });
  it('mayor de edad: no se pide el nombre del encargado, pero sí su propia cédula', () => {
    // Nació el 14 de marzo de 2007: al 8 de enero de 2027 tiene 19 años.
    const adulto = fichaValida({ dia: '14', mes: '3', anio: '2007', campamento_id: 7, encargado_nombre: '', retiro1_nombre: '', retiro1_telefono: '' });
    expect(validar(adulto, C2025, '2027-01-08')).toEqual({});
    expect(Object.keys(validar({ ...adulto, cedula: '' }, C2025, '2027-01-08'))).toEqual(['cedula']);
    // Con 17 años sí se pide.
    expect(Object.keys(validar(fichaValida({ dia: '14', mes: '3', anio: '2009', encargado_nombre: '', retiro1_nombre: '', retiro1_telefono: '' }), C2025, '2027-01-08')))
      .toContain('encargado_nombre');
  });
  it('detalles condicionales de salud', () => {
    expect(validar(fichaValida({ padecimientos: true }), C68, '2027-01-10')).toHaveProperty('padecimientos_detalle');
    expect(validar(fichaValida({ alergias: true }), C68, '2027-01-10')).toHaveProperty('alergias_detalle');
    expect(validar(fichaValida({ alergias: true, alergias_detalle: ['Penicilina'] }), C68, '2027-01-10')).toEqual({});
  });
  it('contactos opcionales van completos o vacíos, con teléfono válido', () => {
    expect(validar(fichaValida({ emergencia2_nombre: 'Luis' }), C68, '2027-01-10')).toHaveProperty('emergencia2_telefono');
    expect(validar(fichaValida({ retiro2_telefono: '88880000' }), C68, '2027-01-10')).toHaveProperty('retiro2_nombre');
    expect(validar(fichaValida({ telefono: '123' }), C68, '2027-01-10')).toHaveProperty('telefono');
  });
  it('fechas imposibles o futuras', () => {
    expect(validar(fichaValida({ dia: '31', mes: '2' }), C68, '2027-01-10').fecha).toBe('Esa fecha no existe.');
    expect(validar(fichaValida({ anio: '2030' }), C68, '2027-01-10').fecha).toMatch(/futura/);
  });
});

describe('fila para guardar', () => {
  it('normaliza teléfonos y cédula y omite lo que no aplica', () => {
    const f = aFila(fichaValida({ tipo: 'lider', anio: '1990' }), 36);
    expect(f.telefono).toBe('88881234');
    expect(f.fecha_nacimiento).toBe('1990-03-15');
    expect(f.encargado_nombre).toBeNull();
    expect(f.cedula).toBeNull();
    expect(f.retiro1_nombre).toBeNull();
  });
  it('ida y vuelta entre ficha y fila', () => {
    const f = fichaValida({ limites_actividades: ['Correr'], alergias: true, alergias_detalle: ['Sulfas'] });
    const fila = aFila(f, 7);
    expect(aFila(desdeFila(fila), 7)).toEqual(fila);
    const otra = aFila(fichaValida({ telefono_de: 'Otra persona', telefono_de_otro: 'Abuela' }), 7);
    expect(desdeFila(otra)).toMatchObject({ telefono_de: 'Otra persona', telefono_de_otro: 'Abuela' });
    expect(aFila(desdeFila(otra), 7)).toEqual(otra);
  });
});

describe('listas editables y errores', () => {
  it('no repite ítems aunque cambien tildes o mayúsculas', () => {
    expect(agregarItem(['Penicilina'], ' penicilina ')).toEqual(['Penicilina']);
    expect(agregarItem(['Natación'], 'natacion')).toEqual(['Natación']);
    expect(agregarItem([], '  ')).toEqual([]);
    expect(agregarItem(['Correr'], 'Nadar')).toEqual(['Correr', 'Nadar']);
  });
  it('traduce errores de la base de datos', () => {
    expect(mensajeError({ code: '42501', message: 'new row violates row-level security policy' })).toMatch(/permiso/);
    expect(mensajeError({ code: '23514', message: 'new row for relation "registros" violates check constraint "menor_retiro"' })).toMatch(/retiro/);
    expect(mensajeError({ code: '23514', message: 'La fecha de nacimiento no es válida.' })).toBe('La fecha de nacimiento no es válida.');
  });
});

describe('diferenciaEdad', () => {
  it('dice cuánto se sale del rango', async () => {
    const { diferenciaEdad } = await import('./reglas');
    expect(diferenciaEdad(12, 6, 8)).toBe('4 años mayor');
    expect(diferenciaEdad(5, 6, 8)).toBe('1 año menor');
    expect(diferenciaEdad(7, 6, 8)).toBeNull();
    expect(diferenciaEdad(30, null, null)).toBeNull();
  });
});
