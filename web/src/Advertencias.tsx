import { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import type { Catalogo } from './datos';
import { diferenciaEdad, mensajeError } from './reglas';
import { fechaCorta } from './resumen';

// Advertencias de edad: campistas cuya edad no corresponde al campamento. Se guardaron, pero quedan
// «pendiente de revisión» (resaltados en amarillo para todos) hasta que la administración los acepte.

interface Fila {
  id: string; codigo: string; nombre: string; apellido: string; segundo_apellido: string; edad: number; fecha_nacimiento: string;
  estado: 'aprobado' | 'pendiente_revision'; iglesia: string; iglesia_id: number; campamento: string; campamento_id: number;
  creado_en: string; revisado_por: string | null; revisado_en: string | null;
}
type Vista = 'pendientes' | 'aceptadas';

/** Cantidad de pendientes, para el contador del menú. */
export async function contarPendientes(): Promise<number> {
  const { count } = await supabase.from('registros').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente_revision');
  return count ?? 0;
}

export function Advertencias({ catalogo, abrir, alCambiar }: { catalogo: Catalogo; abrir: (id: string) => void; alCambiar: () => void }) {
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [revisores, setRevisores] = useState<Record<string, string>>({});
  const [vista, setVista] = useState<Vista>('pendientes');
  const [campamento, setCampamento] = useState<number | 'todos'>('todos');
  const [iglesia, setIglesia] = useState<number | 'todas'>('todas');
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  async function cargar() {
    const { data, error } = await supabase.from('v_registros')
      .select('id,codigo,nombre,apellido,segundo_apellido,edad,fecha_nacimiento,estado,iglesia,iglesia_id,campamento,campamento_id,creado_en,revisado_por,revisado_en')
      .eq('tipo', 'campista').or('estado.eq.pendiente_revision,revisado_por.not.is.null')
      .order('creado_en');
    if (error) return setError('No se pudieron cargar las advertencias.');
    const lista = data as Fila[];
    setFilas(lista);
    setElegidas(new Set());
    const ids = [...new Set(lista.map(f => f.revisado_por).filter((x): x is string => !!x))];
    if (ids.length) {
      const { data: perfiles } = await supabase.from('perfiles').select('user_id,usuario').in('user_id', ids);
      setRevisores(Object.fromEntries((perfiles ?? []).map(p => [p.user_id, p.usuario])));
    }
  }
  useEffect(() => {
    cargar();
    // Al volver a la pestaña del navegador, se actualiza (otra persona pudo cambiar registros).
    const alVolver = () => { if (document.visibilityState === 'visible') cargar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, []);

  const rango = (id: number) => catalogo.campamentos.find(c => c.id === id);
  const deVista = (v: Vista) => (filas ?? []).filter(f => v === 'pendientes' ? f.estado === 'pendiente_revision'
    // Aceptadas: aprobadas por un admin y todavía fuera de rango (si el rango cambió y ya cabe, dejan de ser advertencia).
    : f.estado === 'aprobado' && !!diferenciaEdad(f.edad, rango(f.campamento_id)?.edad_min ?? null, rango(f.campamento_id)?.edad_max ?? null));
  const visibles = useMemo(() => deVista(vista).filter(f =>
    (campamento === 'todos' || f.campamento_id === campamento) && (iglesia === 'todas' || f.iglesia_id === iglesia)),
  [filas, vista, campamento, iglesia, catalogo]);
  const pendientes = deVista('pendientes').length, aceptadas = deVista('aceptadas').length;

  async function cambiarEstado(ids: string[], estado: Fila['estado']) {
    if (!ids.length) return;
    setOcupado(true); setError(''); setAviso('');
    const desde = estado === 'aprobado' ? 'pendiente_revision' : 'aprobado';
    const { data, error } = await supabase.from('registros').update({ estado }).in('id', ids).eq('estado', desde).select('id');
    setOcupado(false);
    if (error) return setError(mensajeError(error));
    const n = data?.length ?? 0;
    setAviso(estado === 'aprobado'
      ? `${n === 1 ? 'Se aceptó 1 registro' : `Se aceptaron ${n} registros`}. Ya no aparecen resaltados.`
      : `${n === 1 ? '1 registro volvió' : `${n} registros volvieron`} a pendiente de revisión.`);
    await cargar();
    alCambiar();
  }

  const todasElegidas = vista === 'pendientes' && visibles.length > 0 && visibles.every(f => elegidas.has(f.id));
  const alternar = (id: string) => setElegidas(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const iglesiasConAviso = catalogo.iglesias.filter(i => (filas ?? []).some(f => f.iglesia_id === i.id));

  return (
    <section className="panel advertencias">
      <div className="lista-encabezado"><h2>Advertencias de edad</h2></div>
      <p className="ayuda">Campistas cuya edad, calculada a la fecha de inicio del campamento, no corresponde a su rango.
        Se guardaron igual, pero aparecen resaltados en amarillo para todos hasta que la administración los acepte.</p>
      <div className="filtros">
        <div className="segmentos" role="tablist">
          <button role="tab" aria-selected={vista === 'pendientes'} className={vista === 'pendientes' ? 'activa' : ''} onClick={() => { setVista('pendientes'); setAviso(''); }}>
            Pendientes <span className="contador">{pendientes}</span></button>
          <button role="tab" aria-selected={vista === 'aceptadas'} className={vista === 'aceptadas' ? 'activa' : ''} onClick={() => { setVista('aceptadas'); setAviso(''); }}>
            Aceptadas <span className="contador">{aceptadas}</span></button>
        </div>
        <select aria-label="Campamento" value={campamento} onChange={e => setCampamento(e.target.value === 'todos' ? 'todos' : Number(e.target.value))}>
          <option value="todos">Todos los campamentos</option>
          {catalogo.campamentos.filter(c => !c.es_grupal).map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        <select aria-label="Iglesia" value={iglesia} onChange={e => setIglesia(e.target.value === 'todas' ? 'todas' : Number(e.target.value))}>
          <option value="todas">Todas las iglesias</option>
          {iglesiasConAviso.map(i => <option key={i.id} value={i.id}>{i.nombre}</option>)}
        </select>
      </div>
      {error && <p className="resumen-errores" role="alert">{error}</p>}
      {aviso && <p className="exito" role="status">{aviso}</p>}
      {!filas && !error && <p className="cargando">Cargando…</p>}
      {filas && !visibles.length && (
        <p className="vacio">{vista === 'pendientes' ? '✓ No hay advertencias pendientes.' : 'No hay advertencias aceptadas.'}</p>
      )}

      {vista === 'pendientes' && visibles.length > 0 && (
        <div className="barra-seleccion">
          <label className="casilla"><input type="checkbox" checked={todasElegidas}
            onChange={e => setElegidas(e.target.checked ? new Set(visibles.map(f => f.id)) : new Set())} /> Elegir todas ({visibles.length})</label>
          <button className="primario" disabled={!elegidas.size || ocupado}
            onClick={() => window.confirm(`¿Aceptar ${elegidas.size} ${elegidas.size === 1 ? 'registro' : 'registros'} con edad fuera de rango?`)
              && cambiarEstado([...elegidas].filter(id => visibles.some(f => f.id === id)), 'aprobado')}>
            {ocupado ? 'Aceptando…' : `Aceptar seleccionadas (${[...elegidas].filter(id => visibles.some(f => f.id === id)).length})`}</button>
        </div>
      )}

      {visibles.length > 0 && (
        <ul className="lista-advertencias">
          {visibles.map(f => {
            const c = rango(f.campamento_id);
            const diferencia = diferenciaEdad(f.edad, c?.edad_min ?? null, c?.edad_max ?? null);
            return (
              <li key={f.id} className={f.estado === 'pendiente_revision' ? 'pendiente' : 'aceptada'}>
                {vista === 'pendientes' && (
                  <input type="checkbox" checked={elegidas.has(f.id)} onChange={() => alternar(f.id)} aria-label={`Elegir a ${f.nombre} ${f.apellido}`} />
                )}
                <div className="advertencia-datos">
                  <button className="enlace nombre" onClick={() => abrir(f.id)}>{f.apellido} {f.segundo_apellido}, {f.nombre}</button>
                  <p className="detalle">{f.codigo} · {f.iglesia} · {f.campamento}</p>
                  <p className="edad-fuera">
                    <strong>{f.edad} años</strong>
                    {c?.edad_min != null && <> · el campamento es de {c.edad_min} a {c.edad_max}</>}
                    {diferencia && <span className="marca advertencia">{diferencia}</span>}
                  </p>
                  <p className="detalle">Nació el {fechaCorta(f.fecha_nacimiento)} · registrado el {fechaCorta(f.creado_en)}
                    {f.revisado_en && <> · aceptado por {revisores[f.revisado_por!] ?? 'la administración'} el {fechaCorta(f.revisado_en)}</>}</p>
                </div>
                <div className="advertencia-acciones">
                  {f.estado === 'pendiente_revision'
                    ? <button className="primario chico" disabled={ocupado} onClick={() => cambiarEstado([f.id], 'aprobado')}>Aceptar</button>
                    : <button className="secundario chico" disabled={ocupado} onClick={() => cambiarEstado([f.id], 'pendiente_revision')}>Devolver a pendiente</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
