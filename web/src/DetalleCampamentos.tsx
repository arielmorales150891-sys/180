import { useEffect, useState } from 'react';
import { cargarCupos, type Cupo } from './datos';
import { rangoFechas } from './config';
import type { Campamento } from './reglas';

/** Detalle de cada campamento para todos los usuarios: fechas, estado de la inscripción y cupo disponible. */
export function DetalleCampamentos({ campamentos, elegido }: { campamentos: Campamento[]; elegido: number | 'todos' }) {
  const [cupos, setCupos] = useState<Cupo[] | null>(null);
  useEffect(() => { cargarCupos().then(setCupos).catch(() => setCupos([])); }, []);
  const lista = campamentos.filter(c => elegido === 'todos' || c.id === elegido);
  if (!lista.length) return null;
  return (
    <ul className={'detalle-campamentos' + (lista.length === 1 ? ' uno' : '')} aria-label="Detalle de los campamentos">
      {lista.map(c => {
        const k = cupos?.find(x => x.campamento_id === c.id);
        const cerrada = c.inscripcion_abierta === false;
        const lleno = k?.cupo != null && k.disponibles === 0;
        const estado = cerrada ? 'cerrada' : lleno ? 'lleno' : 'abierta';
        return (
          <li key={c.id} className={estado}>
            <div className="detalle-cabeza">
              <strong className="detalle-nombre">{c.nombre}</strong>
              <span className={'estado-inscripcion ' + (cerrada ? 'cerrada' : 'abierta')}>{cerrada ? '🔒 Cerrada' : 'Abierta'}</span>
            </div>
            <div className="detalle-cifra">
              {!cupos ? <span className="detalle-numero">…</span>
                : k?.cupo == null ? <><span className="detalle-numero sin-limite">Sin límite</span><span className="detalle-etiqueta">{k?.ocupados ?? 0} {(k?.ocupados ?? 0) === 1 ? 'inscrito' : 'inscritos'}</span></>
                : <><span className="detalle-numero">{k.disponibles}</span><span className="detalle-etiqueta">{lleno ? cerrada ? 'cupo lleno' : 'cupo lleno · nuevos van a lista de espera' : <>{k.disponibles === 1 ? 'cupo disponible' : 'cupos disponibles'} de {k.cupo}</>}</span></>}
            </div>
            {k?.cupo != null && cupos && <span className="detalle-barra" aria-hidden="true"><span style={{ width: Math.min(100, Math.round(k.ocupados / Math.max(1, k.cupo) * 100)) + '%' }} /></span>}
            <span className="detalle-fechas">{rangoFechas(c.fecha_inicio, c.fecha_fin)}</span>
          </li>
        );
      })}
    </ul>
  );
}
