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
        return (
          <li key={c.id} className={(cerrada ? 'cerrada ' : '') + (lleno ? 'lleno' : '')}>
            <strong className="detalle-nombre">{c.nombre}</strong>
            <span className="detalle-fechas">{rangoFechas(c.fecha_inicio, c.fecha_fin)}</span>
            <span className={'estado-inscripcion ' + (cerrada ? 'cerrada' : 'abierta')}>{cerrada ? '🔒 Inscripción cerrada' : 'Inscripción abierta'}</span>
            <span className="detalle-cupo">
              {!cupos ? 'Cupo: …' : k?.cupo == null ? 'Cupo: sin límite'
                : lleno ? <>Cupo <strong>lleno</strong> ({k.cupo}) · nuevos registros van a lista de espera</>
                : <>Cupo disponible: <strong>{k.disponibles}</strong> de {k.cupo}</>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
