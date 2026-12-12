import { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import type { Catalogo } from './datos';
import { mensajeError } from './reglas';
import { cargarAsistencia } from './resumen';
import { descargarXlsx, type Celda } from './excel';
import { avance, clave, leerMeta, nivel, sumarAvance, type Avance, type Inscritos, type Meta } from './metas';

type Vista = 'iglesia' | 'campamento';
const pct = (a: Avance) => a.porcentaje === null ? '' : `${a.porcentaje}%`;

/** Administración: meta de campistas por iglesia y campamento, inscritos y porcentaje de alcance. */
export function Metas({ catalogo }: { catalogo: Catalogo }) {
  const [guardadas, setGuardadas] = useState<Map<string, number> | null>(null);
  const [inscritos, setInscritos] = useState<Inscritos[]>([]);
  const [borradores, setBorradores] = useState<Map<string, string>>(new Map());
  const [vista, setVista] = useState<Vista>('iglesia');
  const [eleccion, setEleccion] = useState<number | 'todas'>('todas');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const campamentos = catalogo.campamentos.filter(c => !c.es_grupal && c.activo);
  const iglesias = catalogo.iglesias.filter(i => i.activa);

  async function cargar() {
    try {
      const [m, a] = await Promise.all([supabase.from('metas').select('iglesia_id,campamento_id,meta'), cargarAsistencia()]);
      if (m.error) throw m.error;
      setGuardadas(new Map((m.data as Meta[]).map(x => [clave(x.iglesia_id, x.campamento_id), x.meta])));
      setInscritos(a.map(f => ({ iglesia_id: f.iglesia_id, campamento_id: f.campamento_id, campistas: f.campistas_hombre + f.campistas_mujer })));
    } catch { setError('No se pudieron cargar las metas.'); }
  }
  useEffect(() => { cargar(); }, []);

  // Metas vigentes: lo guardado con los cambios escritos encima (los no válidos no cuentan).
  const vigentes = useMemo(() => {
    const m = new Map<string, number | null>(guardadas ?? []);
    for (const [k, t] of borradores) { const v = leerMeta(t); if (v !== undefined) m.set(k, v); }
    return m;
  }, [guardadas, borradores]);
  const cambios = [...borradores].filter(([k, t]) => { const v = leerMeta(t); return v !== undefined && v !== (guardadas?.get(k) ?? null); });
  const invalidos = [...borradores].filter(([, t]) => leerMeta(t) === undefined).length;

  const celda = (i: number, c: number) => avance(vigentes, inscritos, i, c);
  const deIglesia = (i: number) => sumarAvance(campamentos.map(c => celda(i, c.id)));
  const deCampamento = (c: number) => sumarAvance(iglesias.map(i => celda(i.id, c)));

  async function guardar() {
    setOcupado(true); setError(''); setAviso('');
    const poner = cambios.filter(([, t]) => leerMeta(t) !== null).map(([k, t]) => {
      const [iglesia_id, campamento_id] = k.split('-').map(Number);
      return { iglesia_id, campamento_id, meta: leerMeta(t) as number };
    });
    const quitar = cambios.filter(([, t]) => leerMeta(t) === null).map(([k]) => k.split('-').map(Number));
    try {
      if (poner.length) {
        const { error } = await supabase.from('metas').upsert(poner, { onConflict: 'iglesia_id,campamento_id' });
        if (error) throw error;
      }
      for (const [iglesia_id, campamento_id] of quitar) {
        const { error } = await supabase.from('metas').delete().eq('iglesia_id', iglesia_id).eq('campamento_id', campamento_id);
        if (error) throw error;
      }
      setBorradores(new Map());
      setAviso(`${cambios.length === 1 ? 'Se guardó 1 meta' : `Se guardaron ${cambios.length} metas`}.`);
      await cargar();
    } catch (e) { setError(mensajeError(e as { code?: string; message?: string }).replace('No se pudo guardar', 'No se pudieron guardar las metas')); }
    setOcupado(false);
  }

  function exportar() {
    const filas: Celda[][] = [], negritas: number[] = [];
    for (const i of iglesias) {
      const conDatos = campamentos.map(c => [c, celda(i.id, c.id)] as const).filter(([, a]) => a.meta !== null || a.campistas > 0);
      if (!conDatos.length) continue;
      for (const [c, a] of conDatos) filas.push([i.nombre, c.nombre, a.meta, a.campistas, pct(a)]);
      const t = deIglesia(i.id);
      negritas.push(filas.length);
      filas.push([`Total ${i.nombre}`, '', t.meta, t.campistas, pct(t)]);
    }
    const g = sumarAvance(iglesias.map(i => deIglesia(i.id)));
    negritas.push(filas.length);
    filas.push(['TOTAL', '', g.meta, g.campistas, pct(g)]);
    descargarXlsx(`Metas 180 ${new Date().toISOString().slice(0, 10)}.xlsx`, [{
      nombre: 'Metas', filas, negritas,
      columnas: [{ titulo: 'Iglesia', ancho: 22 }, { titulo: 'Campamento', ancho: 18 }, { titulo: 'Meta de campistas', ancho: 12 },
        { titulo: 'Campistas inscritos', ancho: 12 }, { titulo: 'Alcance', ancho: 10 }],
    }]);
  }

  const cambiarVista = (v: Vista) => { setVista(v); setEleccion('todas'); };
  const opciones = vista === 'iglesia' ? iglesias : campamentos;
  const elegida = eleccion === 'todas' ? null : opciones.find(o => o.id === eleccion);
  const total = sumarAvance(iglesias.map(i => deIglesia(i.id)));

  // Filas de la tabla según la vista: resumen (todas) o detalle editable (una iglesia / un campamento).
  const filas: { id: number; nombre: string; a: Avance; editar?: string; abrir?: () => void }[] = !elegida
    ? opciones.map(o => ({ id: o.id, nombre: o.nombre, a: vista === 'iglesia' ? deIglesia(o.id) : deCampamento(o.id), abrir: () => setEleccion(o.id) }))
    : vista === 'iglesia'
      ? campamentos.map(c => ({ id: c.id, nombre: c.nombre, a: celda(elegida.id, c.id), editar: clave(elegida.id, c.id) }))
      : iglesias.map(i => ({ id: i.id, nombre: i.nombre, a: celda(i.id, elegida.id), editar: clave(i.id, elegida.id) }));
  const totalTabla = elegida ? sumarAvance(filas.map(f => f.a)) : total;

  return (
    <section className="panel metas">
      <div className="lista-encabezado">
        <div>
          {elegida && <button className="enlace" onClick={() => setEleccion('todas')}>← {vista === 'iglesia' ? 'Todas las iglesias' : 'Todos los campamentos'}</button>}
          <h2>Metas de campistas{elegida ? ` · ${elegida.nombre}` : ''}</h2>
        </div>
        <div className="acciones-panel">
          <button className="secundario" onClick={exportar} disabled={!guardadas}>Exportar a Excel</button>
        </div>
      </div>
      <p className="ayuda">La meta cuenta solo campistas (no líderes ni Staff) y no incluye Obreros y pastores.
        Los inscritos no incluyen la lista de espera. Elige una iglesia o un campamento para escribir sus metas.</p>
      <div className="filtros">
        <div className="segmentos" role="tablist" aria-label="Ver por">
          <button role="tab" aria-selected={vista === 'iglesia'} className={vista === 'iglesia' ? 'activa' : ''} onClick={() => cambiarVista('iglesia')}>Por iglesia</button>
          <button role="tab" aria-selected={vista === 'campamento'} className={vista === 'campamento' ? 'activa' : ''} onClick={() => cambiarVista('campamento')}>Por campamento</button>
        </div>
        <select aria-label={vista === 'iglesia' ? 'Iglesia' : 'Campamento'} value={eleccion} onChange={e => setEleccion(e.target.value === 'todas' ? 'todas' : Number(e.target.value))}>
          <option value="todas">{vista === 'iglesia' ? 'Todas las iglesias' : 'Todos los campamentos'}</option>
          {opciones.map(o => <option key={o.id} value={o.id}>{o.nombre}</option>)}
        </select>
        <p className="resumen-meta">Total: <strong>{total.campistas}</strong> de {total.meta ?? '—'} campistas{total.porcentaje !== null && <> · <strong>{total.porcentaje}%</strong></>}</p>
      </div>
      {error && <p className="resumen-errores" role="alert">{error}</p>}
      {aviso && <p className="exito" role="status">{aviso}</p>}
      {!guardadas && !error && <p className="cargando">Cargando…</p>}
      {guardadas && (
        <div className="tabla-contenedor">
          <table className="tabla tabla-metas">
            <thead><tr>
              <th scope="col">{!elegida ? (vista === 'iglesia' ? 'Iglesia' : 'Campamento') : vista === 'iglesia' ? 'Campamento' : 'Iglesia'}</th>
              <th scope="col">Meta de campistas</th><th scope="col">Campistas inscritos</th><th scope="col" className="texto">Alcance</th>
            </tr></thead>
            <tbody>
              {filas.map(f => (
                <tr key={f.id}>
                  <th scope="row">{f.abrir ? <button className="enlace" onClick={f.abrir}>{f.nombre}</button> : f.nombre}</th>
                  <td>{f.editar ? (
                    <input className={'entrada-meta' + (leerMeta(borradores.get(f.editar) ?? '') === undefined ? ' con-error' : '')} inputMode="numeric" maxLength={4}
                      aria-label={`Meta de ${f.nombre}`} placeholder="—"
                      value={borradores.get(f.editar) ?? (guardadas.get(f.editar)?.toString() ?? '')}
                      onChange={e => { const k = f.editar!; const v = e.target.value.replace(/[^\d]/g, ''); setAviso(''); setBorradores(b => new Map(b).set(k, v)); }} />
                  ) : f.a.meta ?? '—'}</td>
                  <td className="fuerte">{f.a.campistas}</td>
                  <td className="texto"><Barra a={f.a} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="total"><th scope="row">Total</th><td>{totalTabla.meta ?? '—'}</td><td>{totalTabla.campistas}</td><td className="texto"><Barra a={totalTabla} /></td></tr></tfoot>
          </table>
        </div>
      )}
      {elegida && (
        <div className="acciones barra">
          <button className="primario" disabled={!cambios.length || invalidos > 0 || ocupado} onClick={guardar}>
            {ocupado ? 'Guardando…' : `Guardar metas${cambios.length ? ` (${cambios.length})` : ''}`}</button>
          {borradores.size > 0 && <button className="secundario" onClick={() => setBorradores(new Map())} disabled={ocupado}>Descartar cambios</button>}
          {invalidos > 0 && <span className="peligro-texto">Escribe solo números (0 a 9999).</span>}
        </div>
      )}
    </section>
  );
}

function Barra({ a }: { a: Avance }) {
  const n = nivel(a.porcentaje);
  if (a.porcentaje === null) return <span className="avance sin-meta">Sin meta</span>;
  return (
    <span className={'avance ' + n}>
      <span className="avance-barra" aria-hidden="true"><span style={{ width: `${Math.min(100, a.porcentaje)}%` }} /></span>
      <strong>{a.porcentaje}%</strong>
    </span>
  );
}
