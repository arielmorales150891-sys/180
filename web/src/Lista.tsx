import { useEffect, useMemo, useState } from 'react';
import { cargarInscritos, cargarRegistros, type Catalogo, type FilaLista } from './datos';
import { descargarXlsx } from './excel';
import { hojaInscritos } from './exportarLista';
import { esAdmin, puedeEscribir, type Perfil } from './reglas';

const normal = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const TIPOS = [['campista', 'Campistas'], ['lider', 'Líderes'], ['staff', 'Staff']] as const;

export function Lista({ perfil, catalogo, abrir, nuevo, iglesiaInicial, campamentoInicial }: {
  perfil: Perfil; catalogo: Catalogo; abrir: (id: string) => void; nuevo: () => void;
  iglesiaInicial?: number | null; campamentoInicial?: number | null;
}) {
  const [filas, setFilas] = useState<FilaLista[] | null>(null);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [campamento, setCampamento] = useState<number | 'todos'>(perfil.campamento_id ?? campamentoInicial ?? 'todos');
  const [tipo, setTipo] = useState<string>('campista');
  const [iglesia, setIglesia] = useState<number | 'todas'>(iglesiaInicial ?? 'todas');

  useEffect(() => { cargarRegistros().then(setFilas).catch(() => setError('No se pudieron cargar los registros.')); }, []);

  const campamentos = catalogo.campamentos.filter(c => !c.es_grupal && (perfil.campamento_id == null || c.id === perfil.campamento_id));
  const visibles = useMemo(() => {
    const q = normal(busqueda.trim());
    return (filas ?? []).filter(f =>
      (campamento === 'todos' || f.campamento_id === campamento) && f.tipo === tipo && (iglesia === 'todas' || f.iglesia_id === iglesia) &&
      (!q || normal(`${f.nombre} ${f.apellido} ${f.segundo_apellido} ${f.codigo}`).includes(q)));
  }, [filas, busqueda, campamento, tipo, iglesia]);
  const [exportando, setExportando] = useState(false);
  const puedeExportar = perfil.rol !== 'enfermeria';
  async function exportar() {
    setExportando(true); setError('');
    try {
      const inscritos = await cargarInscritos();
      const iglesiaNombre = perfil.iglesia_id ? catalogo.iglesias.find(i => i.id === perfil.iglesia_id)?.nombre : null;
      const campNombre = perfil.campamento_id ? catalogo.campamentos.find(c => c.id === perfil.campamento_id)?.nombre : null;
      const nombre = ['Inscritos 180', iglesiaNombre, campNombre, new Date().toISOString().slice(0, 10)].filter(Boolean).join(' - ');
      descargarXlsx(`${nombre}.xlsx`, [hojaInscritos(inscritos, catalogo, filas ?? [], esAdmin(perfil.rol))]);
    } catch { setError('No se pudo exportar la lista. Revisa tu conexión.'); }
    setExportando(false);
  }
  const cuenta = (t: string) => (filas ?? []).filter(f => f.tipo === t && (campamento === 'todos' || f.campamento_id === campamento) && (iglesia === 'todas' || f.iglesia_id === iglesia)).length;

  return (
    <section className="lista">
      <div className="lista-encabezado">
        <h2>{esAdmin(perfil.rol) || perfil.rol === 'enfermeria' ? 'Campistas' : 'Registros'}</h2>
        <div className="acciones-lista">
          {puedeExportar && <button className="secundario" onClick={exportar} disabled={exportando || !filas?.length}>
            {exportando ? 'Exportando…' : 'Exportar a Excel'}</button>}
          {puedeEscribir(perfil.rol) && <button className="primario naranja" onClick={nuevo}>+ Nuevo registro</button>}
        </div>
      </div>
      {campamentos.length > 1 && (
        <nav className="pestanas" aria-label="Campamentos">
          <button className={campamento === 'todos' ? 'activa' : ''} onClick={() => setCampamento('todos')}>Todos</button>
          {campamentos.map(c => <button key={c.id} className={campamento === c.id ? 'activa' : ''} onClick={() => setCampamento(c.id)}>{c.nombre}</button>)}
        </nav>
      )}
      <div className="filtros">
        <div className="segmentos" role="tablist">
          {TIPOS.filter(([t]) => t !== 'staff' || esAdmin(perfil.rol) || perfil.rol === 'enfermeria').map(([t, nombre]) => (
            <button key={t} role="tab" aria-selected={tipo === t} className={tipo === t ? 'activa' : ''} onClick={() => setTipo(t)}>
              {nombre} <span className="contador">{cuenta(t)}</span>
            </button>
          ))}
        </div>
        {(esAdmin(perfil.rol) || perfil.rol === 'enfermeria') && (
          <select aria-label="Iglesia" value={iglesia} onChange={e => setIglesia(e.target.value === 'todas' ? 'todas' : Number(e.target.value))}>
            <option value="todas">Todas las iglesias</option>
            {catalogo.iglesias.map(i => <option key={i.id} value={i.id}>{i.nombre}</option>)}
          </select>
        )}
        <input type="search" placeholder="Buscar por nombre o ID" aria-label="Buscar" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
      </div>
      {error && <p className="resumen-errores">{error}</p>}
      {!filas && !error && <p className="cargando">Cargando…</p>}
      {filas && visibles.length === 0 && <p className="vacio">{filas.length ? 'No hay registros con estos filtros.' : 'Todavía no hay registros.'}</p>}
      {visibles.length > 0 && (
        <ul className="registros">
          {visibles.map(f => (
            <li key={f.id} className={f.estado === 'pendiente_revision' ? 'pendiente' : ''}>
              <button onClick={() => abrir(f.id)}>
                <span className="nombre">{f.apellido} {f.segundo_apellido}, {f.nombre}</span>
                <span className="detalle">{f.codigo} · {f.edad} años · {f.genero === 'hombre' ? 'Hombre' : 'Mujer'}{campamento === 'todos' ? ` · ${f.campamento}` : ''}{iglesia === 'todas' && esAdmin(perfil.rol) ? ` · ${f.iglesia}` : ''}</span>
                <span className="marcas">
                  {f.estado === 'pendiente_revision' && <span className="marca advertencia">⚠ Edad pendiente de revisión</span>}
                  {f.falta_permiso && <span className="marca">Falta permiso firmado</span>}
                  {f.falta_cedula && <span className="marca">Falta foto de cédula</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
