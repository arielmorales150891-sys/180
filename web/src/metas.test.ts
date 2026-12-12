import { describe, expect, it } from 'vitest';
import { avance, clave, leerMeta, nivel, porcentaje, sumarAvance } from './metas';
import { enCampamento, esConsulta, inscripcionCerrada, puedeEscribir, type Campamento } from './reglas';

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
  it('la lista de espera y los no aceptados no están en el campamento', () => {
    expect(enCampamento('aprobado')).toBe(true);
    expect(enCampamento('pendiente_revision')).toBe(true);
    expect(enCampamento('en_espera')).toBe(false);
    expect(enCampamento('rechazado')).toBe(false);
  });
});
