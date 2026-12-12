import { useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import { cargarCupos, type Catalogo, type Cupo } from './datos';
import { mensajeError, type Estado, type Tipo } from './reglas';
import { fechaCorta } from './resumen';

// Lista de espera: personas que una iglesia registró cuando el campamento ya estaba lleno.
// La administración decide a mano si entran (Aceptar) o no (No aceptar). El orden es el de llegada.

interface Fila {
  id: string; codigo: string; nombre: string; apellido: string; segundo_apellido: string; tipo: Tipo; edad: number;
  estado: Estado; iglesia: string; iglesia_id: number; campamento: string; campamento_id: number; creado_en: string; actualizado_en: string;
}
type Vista = 'en_espera' | 'rechazado';
const TIPOS: Record<Tipo, string> = { campista: 'Campista', lider: 'Líder', staff: 'Staff' };

/** Cantidad en lista de espera, para el contador del menú. */
export async function contarEnEspera(): Promise<number> {
  const { count } = await supabase.from('registros').select('id', { count: 'exact', head: true }).eq('estado', 'en_espera');
  return count ?? 0;
}

export function ListaEspera({ catalogo, abrir, alCambiar }: { catalogo: Catalogo; abrir: (id: string) => void; alCambiar: () => void }) {
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [cupos, setCupos] = useState<Cupo[]>([]);
  const [vista, setVista] = useState<Vista>('en_espera');
  const [campamento, setCampamento] = useState<number | 'todos'>('todos');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  async function cargar() {
    const [r, c] = await Promise.all([
      supabase.from('v_registros')
        .select('id,codigo,nombre,apellido,segundo_apellido,tipo,edad,estado,iglesia,iglesia_id,campamento,campamento_id,creado_en,actualizado_en')
        .in('estado', ['en_espera', 'rechazado']).order('creado_en'),
      cargarCupos().catch(() => [] as Cupo[]),
    ]);
    if (r.error) return setError('No se pudo cargar la lista de espera.');
    setFilas(r.data as Fila[]);
    setCupos(c);
  }
  useEffect(() => {
    cargar();
    const alVolver = () => { if (document.visibilityState === 'visible') cargar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, []);

  const visibles = useMemo(() => (filas ?? []).filter(f => f.estado === vista && (campamento === 'todos' || f.campamento_id === campamento)), [filas, vista, campamento]);
  const cuantos = (v: Vista) => (filas ?? []).filter(f => f.estado === v).length;
  const campamentosConLista = catalogo.campamentos.filter(c => (filas ?? []).some(f => f.campamento_id === c.id));

  async function decidir(f: Fila, estado: Estado) {
    const nombre = `${f.nombre} ${f.apellido}`;
    const cupo = cupos.find(c => c.campamento_id === f.campamento_id);
    if (estado === 'aprobado' && cupo?.disponibles === 0
        && !window.confirm(`${f.campamento} ya no tiene cupo disponible (${cupo.ocupados} de ${cupo.cupo}). ¿Aceptar igual a ${nombre}?`)) return;
    if (estado === 'rechazado' && !window.confirm(`¿No aceptar a ${nombre} en ${f.campamento}? La iglesia lo verá como «No aceptado».`)) return;
    setOcupado(true); setError(''); setAviso('');
    const { data, error } = await supabase.from('registros').update({ estado }).eq('id', f.id).eq('actualizado_en', f.actualizado_en).select('estado');
    setOcupado(false);
    if (error) return setError(mensajeError(error));
    if (!data?.length) { setError('Otra persona cambió este registro. Se actualizó la lista.'); return cargar(); }
    const final = (data[0] as { estado: Estado }).estado;
    setAviso(estado === 'rechazado' ? `${nombre} quedó como no aceptado.`
      : estado === 'en_espera' ? `${nombre} volvió a la lista de espera.`
      : `${nombre} entró a ${f.campamento}.${final === 'pendiente_revision' ? ' Su edad no corresponde al campamento: queda en Advertencias.' : ''}`);
    await cargar();
    alCambiar();
  }

  return (
    <section className="panel lista-espera">
      <div className="lista-encabezado"><h2>Lista de espera</h2></div>
      <p className="ayuda">Personas que una iglesia registró cuando el campamento ya estaba en su cupo. Aparecen en orden de llegada.
        Al aceptarlas entran al campamento (y a la asistencia) aunque pasen del cupo.</p>

      {cupos.some(c => c.cupo !== null) && (
        <ul className="cupos-resumen" aria-label="Cupos">
          {cupos.filter(c => c.cupo !== null).map(c => (
            <li key={c.campamento_id} className={c.disponibles === 0 ? 'lleno' : ''}>
              <strong>{catalogo.campamentos.find(x => x.id === c.campamento_id)?.nombre}</strong>
              <span>{c.ocupados} de {c.cupo} · {c.disponibles === 0 ? 'lleno' : `${c.disponibles} disponibles`}{c.en_espera ? ` · ${c.en_espera} en espera` : ''}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="filtros">
        <div className="segmentos" role="tablist">
          <button role="tab" aria-selected={vista === 'en_espera'} className={vista === 'en_espera' ? 'activa' : ''} onClick={() => { setVista('en_espera'); setAviso(''); }}>
            En espera <span className="contador">{cuantos('en_espera')}</span></button>
          <button role="tab" aria-selected={vista === 'rechazado'} className={vista === 'rechazado' ? 'activa' : ''} onClick={() => { setVista('rechazado'); setAviso(''); }}>
            No aceptados <span className="contador">{cuantos('rechazado')}</span></button>
        </div>
        <select aria-label="Campamento" value={campamento} onChange={e => setCampamento(e.target.value === 'todos' ? 'todos' : Number(e.target.value))}>
          <option value="todos">Todos los campamentos</option>
          {campamentosConLista.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </div>
      {error && <p className="resumen-errores" role="alert">{error}</p>}
      {aviso && <p className="exito" role="status">{aviso}</p>}
      {!filas && !error && <p className="cargando">Cargando…</p>}
      {filas && !visibles.length && <p className="vacio">{vista === 'en_espera' ? '✓ No hay nadie en lista de espera.' : 'No hay registros no aceptados.'}</p>}

      {visibles.length > 0 && (
        <ol className="lista-advertencias espera">
          {visibles.map((f, n) => (
            <li key={f.id} className={f.estado === 'en_espera' ? 'pendiente' : 'aceptada'}>
              {f.estado === 'en_espera' && <span className="turno" aria-label={`Turno ${n + 1}`}>{n + 1}</span>}
              <div className="advertencia-datos">
                <button className="enlace nombre" onClick={() => abrir(f.id)}>{f.apellido} {f.segundo_apellido}, {f.nombre}</button>
                <p className="detalle">{f.codigo} · {TIPOS[f.tipo]} · {f.edad} años · {f.iglesia} · {f.campamento}</p>
                <p className="detalle">Registrado el {fechaCorta(f.creado_en)}</p>
              </div>
              <div className="advertencia-acciones">
                <button className="primario chico" disabled={ocupado} onClick={() => decidir(f, 'aprobado')}>Aceptar</button>
                {f.estado === 'en_espera'
                  ? <button className="secundario chico" disabled={ocupado} onClick={() => decidir(f, 'rechazado')}>No aceptar</button>
                  : <button className="secundario chico" disabled={ocupado} onClick={() => decidir(f, 'en_espera')}>Devolver a espera</button>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
