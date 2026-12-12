import { Fragment, useEffect, useMemo, useState } from 'react';
import type { Catalogo } from './datos';
import { colones } from './reglas';
import { agruparPorIglesia, posiciones, cargarAsistencia, COLUMNAS_ASISTENCIA, type FilaAsistencia } from './resumen';
import { descargarXlsx, type Celda } from './excel';

const ENCABEZADOS: Record<(typeof COLUMNAS_ASISTENCIA)[number], string> = {
  campistas_hombre: 'Campistas hombre', campistas_mujer: 'Campistas mujer', lideres_hombre: 'Líderes hombre',
  lideres_mujer: 'Líderes mujer', staff: 'Staff', cantidad_grupal: 'Obreros y pastores', total_sin_staff: 'Total sin Staff',
  total_general: 'Total general', costo_total: 'Costo total',
};

export function Asistencia({ catalogo, iglesiaId, ir }: { catalogo: Catalogo; iglesiaId: number | null; ir: (ruta: string) => void }) {
  const [filas, setFilas] = useState<FilaAsistencia[] | null>(null);
  const [error, setError] = useState('');
  const [campamento, setCampamento] = useState<number | 'todos'>('todos');

  useEffect(() => { cargarAsistencia().then(setFilas).catch(() => setError('No se pudo cargar la asistencia.')); }, []);

  const visibles = useMemo(() => (filas ?? []).filter(f =>
    (iglesiaId === null || f.iglesia_id === iglesiaId) && (campamento === 'todos' || f.campamento_id === campamento)), [filas, iglesiaId, campamento]);
  const { grupos, total } = useMemo(() => agruparPorIglesia(visibles, COLUMNAS_ASISTENCIA, posiciones(catalogo.campamentos)), [visibles, catalogo]);
  // La columna de Obreros y pastores solo aparece si hay alguno registrado.
  const columnas = COLUMNAS_ASISTENCIA.filter(c => c !== 'cantidad_grupal' || total.cantidad_grupal > 0);
  const iglesia = catalogo.iglesias.find(i => i.id === iglesiaId);
  const sinRegistros = iglesiaId === null ? catalogo.iglesias.filter(i => i.activa && !grupos.some(g => g.iglesia_id === i.id)) : [];
  const valor = (c: string, n: number) => c === 'costo_total' ? colones(n) : n;

  function exportar() {
    const filasXlsx: Celda[][] = [], negritas: number[] = [];
    for (const g of grupos) {
      for (const f of g.filas) filasXlsx.push([g.iglesia, f.campamento, ...columnas.map(c => f[c])]);
      negritas.push(filasXlsx.length);
      filasXlsx.push([`Total ${g.iglesia}`, '', ...columnas.map(c => g.subtotal[c])]);
    }
    negritas.push(filasXlsx.length);
    filasXlsx.push(['TOTAL', '', ...columnas.map(c => total[c])]);
    descargarXlsx(`Asistencia 180${iglesia ? ' - ' + iglesia.nombre : ''}.xlsx`, [{
      nombre: 'Asistencia', filas: filasXlsx, negritas,
      columnas: [{ titulo: 'Iglesia', ancho: 20 }, { titulo: 'Campamento', ancho: 18 },
        ...columnas.map(c => ({ titulo: ENCABEZADOS[c], ancho: c === 'costo_total' ? 14 : 11, moneda: c === 'costo_total' }))],
    }]);
  }

  return (
    <section className="panel">
      <div className="lista-encabezado">
        <div>
          {iglesia && <button className="enlace" onClick={() => ir('/asistencia')}>← Todas las iglesias</button>}
          <h2>Asistencia{iglesia ? ` · ${iglesia.nombre}` : ''}</h2>
        </div>
        <div className="acciones-panel">
          {iglesia && <button className="secundario" onClick={() => ir(`/campistas?iglesia=${iglesia.id}`)}>Ver campistas</button>}
          <button className="secundario" onClick={exportar} disabled={!grupos.length}>Exportar a Excel</button>
        </div>
      </div>
      <div className="filtros">
        <select aria-label="Campamento" value={campamento} onChange={e => setCampamento(e.target.value === 'todos' ? 'todos' : Number(e.target.value))}>
          <option value="todos">Todos los campamentos</option>
          {catalogo.campamentos.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </div>
      {error && <p className="resumen-errores">{error}</p>}
      {!filas && !error && <p className="cargando">Cargando…</p>}
      {filas && !grupos.length && <p className="vacio">Todavía no hay inscritos{iglesia ? ` en ${iglesia.nombre}` : ''}.</p>}
      {grupos.length > 0 && (
        <div className="tabla-contenedor">
          <table className="tabla" aria-label="Asistencia por iglesia y campamento">
            <thead><tr><th scope="col">Iglesia / campamento</th>{columnas.map(c => <th key={c} scope="col">{ENCABEZADOS[c]}</th>)}</tr></thead>
            {grupos.map(g => (
              <tbody key={g.iglesia_id}>
                <tr className="fila-iglesia">
                  <th scope="rowgroup" colSpan={columnas.length + 1}>
                    {iglesiaId === null ? <button className="enlace" onClick={() => ir(`/asistencia?iglesia=${g.iglesia_id}`)}>{g.iglesia}</button> : g.iglesia}
                  </th>
                </tr>
                {g.filas.map(f => (
                  <tr key={f.campamento_id}>
                    <th scope="row" className="sub">
                      {f.cantidad_grupal > 0 ? f.campamento
                        : <button className="enlace" onClick={() => ir(`/campistas?iglesia=${f.iglesia_id}&campamento=${f.campamento_id}`)}>{f.campamento}</button>}
                    </th>
                    {columnas.map(c => <td key={c} className={c.startsWith('total') ? 'fuerte' : ''}>{valor(c, f[c])}</td>)}
                  </tr>
                ))}
                {g.filas.length > 1 && (
                  <tr className="subtotal"><th scope="row">Total {g.iglesia}</th>{columnas.map(c => <td key={c}>{valor(c, g.subtotal[c])}</td>)}</tr>
                )}
              </tbody>
            ))}
            <tfoot>
              <tr className="total"><th scope="row">Total{iglesia ? '' : ' general'}</th>{columnas.map(c => <td key={c}>{valor(c, total[c])}</td>)}</tr>
            </tfoot>
          </table>
        </div>
      )}
      {filas && sinRegistros.length > 0 && campamento === 'todos' && (
        <details className="sin-registros">
          <summary>{sinRegistros.length} {sinRegistros.length === 1 ? 'iglesia sin inscritos' : 'iglesias sin inscritos'}</summary>
          <p>{sinRegistros.map((i, n) => <Fragment key={i.id}>{n > 0 && ', '}{i.nombre}</Fragment>)}</p>
        </details>
      )}
    </section>
  );
}
