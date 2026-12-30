import { describe, expect, it } from 'vitest';
import { avance, clave, leerMeta, nivel, porcentaje, sumarAvance } from './metas';
import { correccionCerrada, enCampamento, esConsulta, inscripcionCerrada, porFecha, puedeEliminar, puedeEscribir, type Campamento } from './reglas';
import { agruparPorIglesia, posiciones } from './resumen';

describe('metas de campistas', () => {
  it('calcula el porcentaje de alcance', () => {
    expect(porcentaje(15, 20)).toBe(75);
    expect(porcentaje(25, 20)).toBe(125);
    expect(porcentaje(1, 3)).toBe(33);
    expect(porcentaje(5, null)).toBeNull();
    expect(porcentaje(5, 0)).toBeNull();
  });

  it('suma la meta solo de las celdas que tienen meta, pero todos los campistas', () => {
    const t = sumarAvance([{ meta: 10, campistas: 4, porcentaje: 40 }, { meta: null, campistas: 3, porcentaje: null }, { meta: 10, campistas: 10, porcentaje: 100 }]);
    expect(t).toEqual({ meta: 20, campistas: 17, porcentaje: 85 });
    expect(sumarAvance([{ meta: null, campistas: 2, porcentaje: null }]).meta).toBeNull();
  });

  it('cruza metas e inscritos por iglesia y campamento', () => {
    const metas = new Map([[clave(1, 2), 8]]);
    const inscritos = [{ iglesia_id: 1, campamento_id: 2, campistas: 6 }, { iglesia_id: 1, campamento_id: 3, campistas: 9 }];
    expect(avance(metas, inscritos, 1, 2)).toEqual({ meta: 8, campistas: 6, porcentaje: 75 });
    expect(avance(metas, inscritos, 1, 3)).toEqual({ meta: null, campistas: 9, porcentaje: null });
    expect(avance(metas, inscritos, 2, 2).campistas).toBe(0);
  });

  it('lee lo escrito en la casilla de meta', () => {
    expect(leerMeta(' 40 ')).toBe(40);
    expect(leerMeta('')).toBeNull();
    expect(leerMeta('12345')).toBeUndefined();
    expect(leerMeta('-3')).toBeUndefined();
  });

  it('colorea según el avance', () => {
    expect(nivel(null)).toBe('sin-meta');
    expect(nivel(10)).toBe('bajo');
    expect(nivel(50)).toBe('medio');
    expect(nivel(80)).toBe('alto');
    expect(nivel(100)).toBe('logrado');
  });
});

describe('roles de consulta, inscripción cerrada y lista de espera', () => {
  const c = (inscripcion_abierta: boolean) => ({ id: 1, inscripcion_abierta } as Campamento);
  it('director y enfermería solo consultan', () => {
    expect(puedeEscribir('director')).toBe(false);
    expect(puedeEscribir('enfermeria')).toBe(false);
    expect(puedeEscribir('enfermeria_admin')).toBe(false);
    expect(esConsulta('director')).toBe(true);
    expect(puedeEscribir('iglesia_general')).toBe(true);
  });
  it('la inscripción cerrada solo frena a las iglesias', () => {
    expect(inscripcionCerrada('iglesia_general', c(false))).toBe(true);
    expect(inscripcionCerrada('iglesia_campamento', c(false))).toBe(true);
    expect(inscripcionCerrada('admin', c(false))).toBe(false);
    expect(inscripcionCerrada('iglesia_general', c(true))).toBe(false);
    expect(inscripcionCerrada('iglesia_general', undefined)).toBe(false);
  });
  it('con la inscripción cerrada las iglesias corrigen hasta el día de inicio', () => {
    const camp = (inscripcion_abierta: boolean, fecha_inicio: string | null) => ({ id: 1, inscripcion_abierta, fecha_inicio } as Campamento);
    expect(correccionCerrada('iglesia_general', camp(false, '2027-01-14'), '2027-01-13')).toBe(false);
    expect(correccionCerrada('iglesia_campamento', camp(false, '2027-01-14'), '2027-01-14')).toBe(false);
    expect(correccionCerrada('iglesia_general', camp(false, '2027-01-14'), '2027-01-15')).toBe(true);
    expect(correccionCerrada('iglesia_general', camp(false, null), '2027-01-13')).toBe(true);
    expect(correccionCerrada('iglesia_general', camp(true, '2027-01-14'), '2027-01-15')).toBe(false);
    expect(correccionCerrada('admin', camp(false, '2027-01-14'), '2027-01-15')).toBe(false);
  });
  it('las iglesias eliminan si está abierta o si se cerró por cupo lleno, no si se cerró a mano', () => {
    const camp = (inscripcion_abierta: boolean, cerrada_por_cupo: boolean) => ({ id: 1, inscripcion_abierta, cerrada_por_cupo, fecha_inicio: '2027-01-14' } as Campamento);
    expect(puedeEliminar('iglesia_general', camp(true, false), '2027-01-13')).toBe(true);
    expect(puedeEliminar('iglesia_campamento', camp(false, true), '2027-01-14')).toBe(true);
    expect(puedeEliminar('iglesia_general', camp(false, true), '2027-01-15')).toBe(false);
    expect(puedeEliminar('iglesia_general', camp(false, false), '2027-01-13')).toBe(false);
    expect(puedeEliminar('admin', camp(false, false), '2027-01-15')).toBe(true);
    expect(puedeEliminar('director', camp(true, false), '2027-01-13')).toBe(false);
  });
  it('la lista de espera y los no aceptados no están en el campamento', () => {
    expect(enCampamento('aprobado')).toBe(true);
    expect(enCampamento('pendiente_revision')).toBe(true);
    expect(enCampamento('en_espera')).toBe(false);
    expect(enCampamento('rechazado')).toBe(false);
  });
});

describe('orden de campamentos por fecha', () => {
  const base = { edad_min: 0, edad_max: 99, tipos_permitidos: [], activo: true, fecha_fin: null } as const;
  const camp = (id: number, nombre: string, fecha: string | null, orden: number, es_grupal = false) =>
    ({ ...base, id, nombre, fecha_inicio: fecha, orden, es_grupal, tipos_permitidos: [] }) as unknown as Campamento;
  it('ordena por fecha de inicio y deja sin fecha y Obreros al final', () => {
    const lista = [camp(1, '6-8', '2027-01-18', 1), camp(2, '17-19', '2027-01-08', 6), camp(3, 'Obreros', '2027-01-01', 8, true),
      camp(4, 'Sin fecha', null, 2), camp(5, '13-14', '2027-01-11', 4)];
    expect([...lista].sort(porFecha).map(c => c.nombre)).toEqual(['17-19', '13-14', '6-8', 'Sin fecha', 'Obreros']);
  });
  it('agruparPorIglesia sigue la posición del catálogo', () => {
    const filas = [{ iglesia_id: 1, iglesia: 'A', campamento_id: 1, orden: 1, n: 1 }, { iglesia_id: 1, iglesia: 'A', campamento_id: 2, orden: 6, n: 2 }];
    const { grupos } = agruparPorIglesia(filas, ['n'], posiciones([{ id: 2 }, { id: 1 }]));
    expect(grupos[0].filas.map(f => f.campamento_id)).toEqual([2, 1]);
  });
});
