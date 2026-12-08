import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { supabase } from './supabase';
import type { Catalogo } from './datos';
import { colones, hoyCR, mensajeError, montoPago } from './reglas';
import { cargarFinanzas, fechaCorta, leerMonto, type Pago } from './resumen';

const CAMPOS_PAGO = 'id,iglesia_id,campamento_id,monto,fecha,detalle,creado_en';

/** Formulario de pago: iglesia, campamento, monto, fecha (hoy por defecto) y detalle libre.
 *  Con `pago`, edita ese pago (todos sus datos) en lugar de registrar uno nuevo. */
export function FormPago({ catalogo, iglesiaId, campamentoId, pago, alGuardar, alCancelar, compacto }: {
  catalogo: Catalogo; iglesiaId?: number; campamentoId?: number; pago?: Pago; alGuardar: (p: Pago) => void; alCancelar?: () => void; compacto?: boolean;
}) {
  const [iglesia, setIglesia] = useState(String(pago?.iglesia_id ?? iglesiaId ?? ''));
  const [campamento, setCampamento] = useState(String(pago?.campamento_id ?? campamentoId ?? ''));
  const [monto, setMonto] = useState(pago?.monto != null ? String(pago.monto) : '');
  const [fecha, setFecha] = useState(pago?.fecha ?? hoyCR());
  const [detalle, setDetalle] = useState(pago?.detalle ?? '');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const fijo = !pago && iglesiaId !== undefined && campamentoId !== undefined;
  // Los id deben ser únicos aunque haya varios formularios en la misma página.
  const sufijo = pago ? `-e${pago.id}` : fijo ? `-${iglesiaId}-${campamentoId}` : '';

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    // El monto es opcional, pero un pago necesita al menos el monto o el detalle.
    const n = monto.trim() ? leerMonto(monto) : null;
    if (!iglesia || !campamento) return setError('Elige la iglesia y el campamento.');
    if (monto.trim() && n === null) return setError('Escribe el monto en colones, por ejemplo 25000.');
    if (n === null && !detalle.trim()) return setError('Escribe el monto o, si todavía no lo sabes, un detalle del pago.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return setError('La fecha no es válida.');
    setOcupado(true); setError('');
    const valores = { iglesia_id: Number(iglesia), campamento_id: Number(campamento), monto: n, fecha, detalle: detalle.trim() || null };
    const { data, error } = await (pago
      ? supabase.from('pagos').update(valores).eq('id', pago.id).select(CAMPOS_PAGO).maybeSingle()
      : supabase.from('pagos').insert(valores).select(CAMPOS_PAGO).single());
    setOcupado(false);
    if (error) return setError(mensajeError(error));
    if (!data) return setError('Este pago ya no existe: otra persona lo eliminó. Recarga la página.');
    if (!pago) { setMonto(''); setDetalle(''); setFecha(hoyCR()); }
    alGuardar(data as Pago);
  }

  return (
    <form className={'form-pago' + (compacto ? ' compacto' : '')} onSubmit={guardar} noValidate>
      {!fijo && (
        <div className="rejilla">
          <div className="campo"><label htmlFor={'pago-iglesia' + sufijo}>Iglesia</label>
            <select id={'pago-iglesia' + sufijo} value={iglesia} onChange={e => setIglesia(e.target.value)}>
              <option value="">Elige…</option>{catalogo.iglesias.map(i => <option key={i.id} value={i.id}>{i.nombre}</option>)}
            </select></div>
          <div className="campo"><label htmlFor={'pago-campamento' + sufijo}>Campamento</label>
            <select id={'pago-campamento' + sufijo} value={campamento} onChange={e => setCampamento(e.target.value)}>
              <option value="">Elige…</option>{catalogo.campamentos.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select></div>
        </div>
      )}
      <div className="rejilla tres">
        <div className="campo"><label htmlFor={'pago-monto' + sufijo}>Monto (₡) <span className="opcional">(opcional)</span></label>
          <input id={'pago-monto' + sufijo} inputMode="numeric" value={monto} onChange={e => setMonto(e.target.value)} placeholder="25000" autoFocus={compacto} /></div>
        <div className="campo"><label htmlFor={'pago-fecha' + sufijo}>Fecha</label>
          <input id={'pago-fecha' + sufijo} type="date" value={fecha} onChange={e => setFecha(e.target.value)} /></div>
        <div className="campo"><label htmlFor={'pago-detalle' + sufijo}>Detalle <span className="opcional">(obligatorio sin monto)</span></label>
          <input id={'pago-detalle' + sufijo} value={detalle} maxLength={500} onChange={e => setDetalle(e.target.value)} placeholder="Depósito, efectivo, comprobante…" /></div>
      </div>
      {error && <p className="resumen-errores" role="alert">{error}</p>}
      <div className="acciones">
        <button className="primario" disabled={ocupado}>{ocupado ? 'Guardando…' : pago ? 'Guardar cambios' : 'Registrar pago'}</button>
        {alCancelar && <button type="button" className="secundario" onClick={alCancelar}>Cancelar</button>}
      </div>
    </form>
  );
}

/** Lista de pagos con opción de corregirlos o anularlos (por error de digitación). */
export function ListaPagos({ catalogo, pagos, alBorrar, alEditar, mostrarIglesia = true }: {
  catalogo: Catalogo; pagos: Pago[]; alBorrar: (id: string) => void; alEditar: (p: Pago) => void; mostrarIglesia?: boolean;
}) {
  const [error, setError] = useState('');
  const [editando, setEditando] = useState<string | null>(null);
  const columnas = mostrarIglesia ? 6 : 5;
  const nombre = (lista: { id: number; nombre: string }[], id: number) => lista.find(x => x.id === id)?.nombre ?? '—';
  async function borrar(p: Pago) {
    if (!window.confirm(`¿Eliminar el pago ${p.monto === null ? 'sin monto' : 'de ' + colones(p.monto)} del ${fechaCorta(p.fecha)}?`)) return;
    const { error } = await supabase.from('pagos').delete().eq('id', p.id);
    if (error) setError(mensajeError(error)); else alBorrar(p.id);
  }
  if (!pagos.length) return <p className="vacio">Todavía no hay pagos registrados.</p>;
  return (
    <>
      {error && <p className="resumen-errores">{error}</p>}
      <div className="tabla-contenedor">
        <table className="tabla pagos">
          <thead><tr><th scope="col">Fecha</th>{mostrarIglesia && <th scope="col" className="texto">Iglesia</th>}<th scope="col" className="texto">Campamento</th><th scope="col">Monto</th><th scope="col" className="texto">Detalle</th><th scope="col"><span className="oculto">Acciones</span></th></tr></thead>
          <tbody>
            {pagos.map(p => (
              <Fragment key={p.id}>
              <tr>
                <td>{fechaCorta(p.fecha)}</td>
                {mostrarIglesia && <td className="texto">{nombre(catalogo.iglesias, p.iglesia_id)}</td>}
                <td className="texto">{nombre(catalogo.campamentos, p.campamento_id)}</td>
                <td className={p.monto === null ? 'sin-monto' : 'fuerte'}>{montoPago(p.monto)}</td>
                <td className="texto detalle-pago">{p.detalle ?? ''}</td>
                <td className="acciones-pago">
                  <button className="enlace" onClick={() => setEditando(editando === p.id ? null : p.id)} aria-expanded={editando === p.id}
                    aria-label={`Editar pago de ${montoPago(p.monto)}`}>Editar</button>
                  <button className="enlace peligro-texto" onClick={() => borrar(p)} aria-label={`Eliminar pago de ${montoPago(p.monto)}`}>Eliminar</button>
                </td>
              </tr>
              {editando === p.id && (
                <tr className="fila-form"><td colSpan={columnas}>
                  <p className="ayuda">Corregir el pago del {fechaCorta(p.fecha)}</p>
                  <FormPago compacto catalogo={catalogo} pago={p} alCancelar={() => setEditando(null)}
                    alGuardar={nuevo => { setEditando(null); alEditar(nuevo); }} />
                </td></tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Sección «Registrar pago». */
export function RegistrarPago({ catalogo }: { catalogo: Catalogo }) {
  const [pagos, setPagos] = useState<Pago[] | null>(null);
  const [aviso, setAviso] = useState('');
  useEffect(() => { cargarFinanzas().then(r => setPagos(r.pagos)).catch(() => setPagos([])); }, []);
  return (
    <section className="panel">
      <div className="lista-encabezado"><h2>Registrar pago</h2></div>
      <div className="tarjeta">
        <FormPago catalogo={catalogo} alGuardar={p => {
          setPagos(ps => [p, ...(ps ?? [])]);
          setAviso(`Pago ${p.monto === null ? 'sin monto' : 'de ' + colones(p.monto)} registrado para ${catalogo.iglesias.find(i => i.id === p.iglesia_id)?.nombre} · ${catalogo.campamentos.find(c => c.id === p.campamento_id)?.nombre}.`);
        }} />
        {aviso && <p className="exito" role="status">{aviso}</p>}
      </div>
      <h3 className="subtitulo">Pagos registrados</h3>
      {!pagos ? <p className="cargando">Cargando…</p>
        : <ListaPagos catalogo={catalogo} pagos={pagos} alBorrar={id => setPagos(ps => ps!.filter(p => p.id !== id))}
            alEditar={nuevo => { setPagos(ps => ps!.map(p => p.id === nuevo.id ? nuevo : p)); setAviso(`Pago ${nuevo.monto === null ? 'sin monto' : 'de ' + colones(nuevo.monto)} actualizado.`); }} />}
    </section>
  );
}
