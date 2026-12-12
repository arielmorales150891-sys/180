import { Fragment, useEffect, useMemo, useState } from 'react';
import type { Catalogo } from './datos';
import { colones } from './reglas';
import { agruparPorIglesia, posiciones, cargarFinanzas, COLUMNAS_FINANZAS, fechaCorta, type FilaFinanzas, type Pago } from './resumen';
import { descargarXlsx, type Celda } from './excel';
import { FormPago, ListaPagos } from './Pagos';

const ENCABEZADOS: Record<(typeof COLUMNAS_FINANZAS)[number], string> = {
  campistas: 'Campistas', lideres: 'Líderes', staff: 'Staff', total_general: 'Total general',
  costo_total: 'Costo total', pagado: 'Pagado', saldo: 'Saldo',
};
const MONEDA = new Set(['costo_total', 'pagado', 'saldo']);
const claseSaldo = (n: number) => n > 0 ? 'saldo debe' : n < 0 ? 'saldo favor' : 'saldo cero';

export function Finanzas({ catalogo, iglesiaId, ampliada, ir }: {
  catalogo: Catalogo; iglesiaId: number | null; ampliada: boolean; ir: (ruta: string) => void;
}) {
  const [datos, setDatos] = useState<{ filas: FilaFinanzas[]; pagos: Pago[] } | null>(null);
  const [error, setError] = useState('');
  const [pagando, setPagando] = useState<string | null>(null);  // «iglesia-campamento» con el formulario abierto
  const [aviso, setAviso] = useState('');

  const recargar = () => cargarFinanzas().then(setDatos).catch(() => setError('No se pudieron cargar las finanzas.'));
  useEffect(() => { recargar(); }, []);

  const filas = useMemo(() => (datos?.filas ?? []).filter(f => iglesiaId === null || f.iglesia_id === iglesiaId), [datos, iglesiaId]);
  const { grupos, total } = useMemo(() => agruparPorIglesia(filas, COLUMNAS_FINANZAS, posiciones(catalogo.campamentos)), [filas, catalogo]);
  const pagos = (datos?.pagos ?? []).filter(p => iglesiaId === null || p.iglesia_id === iglesiaId);
  const iglesia = catalogo.iglesias.find(i => i.id === iglesiaId);
  const celda = (c: string, n: number) => <td key={c} className={c === 'saldo' ? claseSaldo(n) : c === 'total_general' ? 'fuerte' : ''}>{MONEDA.has(c) ? colones(n) : n}</td>;
  const sufijo = ampliada ? '&ampliada=1' : '';

  function exportar() {
    const columnas = COLUMNAS_FINANZAS.map(c => ({ titulo: ENCABEZADOS[c], ancho: MONEDA.has(c) ? 14 : 11, moneda: MONEDA.has(c) }));
    const resumen: Celda[][] = grupos.map(g => [g.iglesia, ...COLUMNAS_FINANZAS.map(c => g.subtotal[c])]);
    const detalle: Celda[][] = [], negritas: number[] = [];
    for (const g of grupos) {
      for (const f of g.filas) detalle.push([g.iglesia, f.campamento, ...COLUMNAS_FINANZAS.map(c => f[c])]);
      negritas.push(detalle.length);
      detalle.push([`Total ${g.iglesia}`, '', ...COLUMNAS_FINANZAS.map(c => g.subtotal[c])]);
    }
    descargarXlsx(`Finanzas 180${iglesia ? ' - ' + iglesia.nombre : ''} ${new Date().toISOString().slice(0, 10)}.xlsx`, [
      { nombre: 'Resumen por iglesia', columnas: [{ titulo: 'Iglesia', ancho: 22 }, ...columnas],
        filas: [...resumen, ['TOTAL', ...COLUMNAS_FINANZAS.map(c => total[c])]], negritas: [resumen.length] },
      { nombre: 'Detalle por campamento', columnas: [{ titulo: 'Iglesia', ancho: 22 }, { titulo: 'Campamento', ancho: 18 }, ...columnas],
        filas: [...detalle, ['TOTAL', '', ...COLUMNAS_FINANZAS.map(c => total[c])]], negritas: [...negritas, detalle.length] },
      { nombre: 'Pagos', columnas: [{ titulo: 'Fecha', ancho: 12 }, { titulo: 'Iglesia', ancho: 22 }, { titulo: 'Campamento', ancho: 18 },
          { titulo: 'Monto', ancho: 14, moneda: true }, { titulo: 'Detalle', ancho: 40 }],
        filas: pagos.map(p => [fechaCorta(p.fecha), catalogo.iglesias.find(i => i.id === p.iglesia_id)?.nombre ?? '',
          catalogo.campamentos.find(c => c.id === p.campamento_id)?.nombre ?? '', p.monto, p.detalle ?? '']) },
    ]);
  }

  const abrirAmpliada = () => window.open(`${location.pathname}#/finanzas?ampliada=1${iglesiaId ? `&iglesia=${iglesiaId}` : ''}`, '_blank', 'noopener');

  return (
    <section className="panel">
      <div className="lista-encabezado">
        <div>
          {iglesia && <button className="enlace" onClick={() => ir(`/finanzas?${sufijo.slice(1)}`)}>← Todas las iglesias</button>}
          <h2>Finanzas{iglesia ? ` · ${iglesia.nombre}` : ''}</h2>
        </div>
        <div className="acciones-panel">
          <button className="secundario" onClick={exportar} disabled={!grupos.length && !pagos.length}>Exportar a Excel</button>
          {!ampliada && <button className="secundario" onClick={abrirAmpliada}>Abrir en pestaña ampliada ↗</button>}
        </div>
      </div>
      {error && <p className="resumen-errores">{error}</p>}
      {aviso && <p className="exito" role="status">{aviso}</p>}
      {!datos && !error && <p className="cargando">Cargando…</p>}
      {datos && !grupos.length && <p className="vacio">Todavía no hay inscritos ni pagos{iglesia ? ` de ${iglesia.nombre}` : ''}.</p>}

      {grupos.length > 0 && iglesiaId === null && (
        <div className="tabla-contenedor">
          <table className="tabla" aria-label="Finanzas por iglesia">
            <thead><tr><th scope="col">Iglesia</th>{COLUMNAS_FINANZAS.map(c => <th key={c} scope="col">{ENCABEZADOS[c]}</th>)}</tr></thead>
            <tbody>
              {grupos.map(g => (
                <tr key={g.iglesia_id}>
                  <th scope="row"><button className="enlace" onClick={() => ir(`/finanzas?iglesia=${g.iglesia_id}${sufijo}`)}>{g.iglesia}</button></th>
                  {COLUMNAS_FINANZAS.map(c => celda(c, g.subtotal[c]))}
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="total"><th scope="row">Total general</th>{COLUMNAS_FINANZAS.map(c => celda(c, total[c]))}</tr></tfoot>
          </table>
        </div>
      )}

      {grupos.length > 0 && iglesiaId !== null && (
        <div className="tabla-contenedor">
          <table className="tabla" aria-label={`Finanzas de ${iglesia?.nombre} por campamento`}>
            <thead><tr><th scope="col">Campamento</th>{COLUMNAS_FINANZAS.map(c => <th key={c} scope="col">{ENCABEZADOS[c]}</th>)}<th scope="col"><span className="oculto">Acciones</span></th></tr></thead>
            <tbody>
              {grupos[0].filas.map(f => {
                const clave = `${f.iglesia_id}-${f.campamento_id}`;
                return (
                  <Fragment key={clave}>
                    <tr>
                      <th scope="row">{f.campamento}</th>
                      {COLUMNAS_FINANZAS.map(c => celda(c, f[c]))}
                      <td><button className="secundario chico" onClick={() => { setAviso(''); setPagando(pagando === clave ? null : clave); }}
                        aria-expanded={pagando === clave}>+ Pago</button></td>
                    </tr>
                    {pagando === clave && (
                      <tr className="fila-form"><td colSpan={COLUMNAS_FINANZAS.length + 2}>
                        <p className="ayuda">Pago de {iglesia?.nombre} · {f.campamento}</p>
                        <FormPago compacto catalogo={catalogo} iglesiaId={f.iglesia_id} campamentoId={f.campamento_id} alCancelar={() => setPagando(null)}
                          alGuardar={p => { setPagando(null); setAviso(`Pago ${p.monto === null ? 'sin monto' : 'de ' + colones(p.monto)} registrado.`); recargar(); }} />
                      </td></tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
            {grupos[0].filas.length > 1 && (
              <tfoot><tr className="total"><th scope="row">Total {iglesia?.nombre}</th>{COLUMNAS_FINANZAS.map(c => celda(c, total[c]))}<td /></tr></tfoot>
            )}
          </table>
        </div>
      )}

      {iglesiaId !== null && datos && (
        <>
          <h3 className="subtitulo">Pagos de {iglesia?.nombre}</h3>
          <ListaPagos catalogo={catalogo} pagos={pagos} mostrarIglesia={false} alBorrar={() => { setAviso('Pago eliminado.'); recargar(); }}
            alEditar={() => { setAviso('Pago actualizado.'); recargar(); }} />
        </>
      )}
    </section>
  );
}
