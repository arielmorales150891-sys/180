import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from './supabase';
import type { Catalogo } from './datos';
import { colones, hoyCR, mensajeError, montoPago } from './reglas';
import { cargarFinanzas, fechaCorta, leerMonto, type Pago } from './resumen';

/** Formulario de pago: iglesia, campamento, monto, fecha (hoy por defecto) y detalle libre. */
export function FormPago({ catalogo, iglesiaId, campamentoId, alGuardar, alCancelar, compacto }: {
  catalogo: Catalogo; iglesiaId?: number; campamentoId?: number; alGuardar: (p: Pago) => void; alCancelar?: () => void; compacto?: boolean;
}) {
  const [iglesia, setIglesia] = useState(iglesiaId ? String(iglesiaId) : '');
  const [campamento, setCampamento] = useState(campamentoId ? String(campamentoId) : '');
  const [monto, setMonto] = useState('');
  const [fecha, setFecha] = useState(hoyCR());
  const [detalle, setDetalle] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const fijo = iglesiaId !== undefined && campamentoId !== undefined;
  const sufijo = fijo ? `-${iglesiaId}-${campamentoId}` : '';

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    // El monto es opcional, pero un pago necesita al menos el monto o el detalle.
    const n = monto.trim() ? leerMonto(monto) : null;
    if (!iglesia || !campamento) return setError('Elige la iglesia y el campamento.');
    if (monto.trim() && n === null) return setError('Escribe el monto en colones, por ejemplo 25000.');
    if (n === null && !detalle.trim()) return setError('Escribe el monto o, si todavía no lo sabes, un detalle del pago.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return setError('La fecha no es válida.');
    setOcupado(true); setError('');
    const { data, error } = await supabase.from('pagos')
      .insert({ iglesia_id: Number(iglesia), campamento_id: Number(campamento), monto: n, fecha, detalle: detalle.trim() || null })
      .select('id,iglesia_id,campamento_id,monto,fecha,detalle,creado_en').single();
    setOcupado(false);
    if (error) return setError(mensajeError(error));
    setMonto(''); setDetalle(''); setFecha(hoyCR());
    alGuardar(data as Pago);
  }

  return (
    <form className={'form-pago' + (compacto ? ' compacto' : '')} onSubmit={guardar} noValidate>
      {!fijo && (
        <div className="rejilla">
          <div className="campo"><label htmlFor="pago-iglesia">Iglesia</label>
            <select id="pago-iglesia" value={iglesia} onChange={e => setIglesia(e.target.value)}>
              <option value="">Elige…</option>{catalogo.iglesias.map(i => <option key={i.id} value={i.id}>{i.nombre}</option>)}
            </select></div>
          <div className="campo"><label htmlFor="pago-campamento">Campamento</label>
            <select id="pago-campamento" value={campamento} onChange={e => setCampamento(e.target.value)}>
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
        <button className="primario" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Registrar pago'}</button>
        {alCancelar && <button type="button" className="secundario" onClick={alCancelar}>Cancelar</button>}
      </div>
    </form>
  );
}

/** Lista de pagos con opción de anularlos (por error de digitación). */
export function ListaPagos({ catalogo, pagos, alBorrar, mostrarIglesia = true }: {
  catalogo: Catalogo; pagos: Pago[]; alBorrar: (id: string) => void; mostrarIglesia?: boolean;
}) {
  const [error, setError] = useState('');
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
              <tr key={p.id}>
                <td>{fechaCorta(p.fecha)}</td>
                {mostrarIglesia && <td className="texto">{nombre(catalogo.iglesias, p.iglesia_id)}</td>}
                <td className="texto">{nombre(catalogo.campamentos, p.campamento_id)}</td>
                <td className={p.monto === null ? 'sin-monto' : 'fuerte'}>{montoPago(p.monto)}</td>
                <td className="texto detalle-pago">{p.detalle ?? ''}</td>
                <td><button className="enlace peligro-texto" onClick={() => borrar(p)} aria-label={`Eliminar pago de ${montoPago(p.monto)}`}>Eliminar</button></td>
              </tr>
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
        : <ListaPagos catalogo={catalogo} pagos={pagos} alBorrar={id => setPagos(ps => ps!.filter(p => p.id !== id))} />}
    </section>
  );
}
