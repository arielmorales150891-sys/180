import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { traerTodo } from './paginas';
import { supabase } from './supabase';
import { cargarCupos, type Catalogo, type Cupo } from './datos';
import { colones, mensajeError, type Campamento, type Perfil, type Rol, type Tipo } from './reglas';
import {
  codigoCampamento, codigoIglesia, codigoValido, cuentasDeCampamento, cuentasDeIglesia, errorEdades, errorFechas, rangoFechas,
  type CuentaNueva,
} from './config';
import { leerMonto } from './resumen';
import { descargarXlsx } from './excel';

type Pestana = 'campamentos' | 'inscripcion' | 'iglesias' | 'cuentas' | 'temporada';
const PESTANAS: [Pestana, string][] = [['campamentos', 'Campamentos y costos'], ['inscripcion', 'Inscripción y cupos'], ['iglesias', 'Iglesias'], ['cuentas', 'Cuentas'], ['temporada', 'Cierre de temporada']];
const ROLES: Record<Rol, string> = {
  iglesia_general: 'Iglesia general', iglesia_campamento: 'Iglesia · campamento', admin: 'Admin 180',
  admin_config: 'Admin Configuración', enfermeria: 'Enfermería', enfermeria_admin: 'Admin Enfermería', director: 'Director de campamento',
};
const TIPOS: [Tipo, string][] = [['campista', 'Campista'], ['lider', 'Líder'], ['staff', 'Staff']];
interface Clave { usuario: string; contrasena: string }

export function Configuracion({ perfil, catalogo, recargar }: { perfil: Perfil; catalogo: Catalogo; recargar: () => Promise<void> }) {
  const [pestana, setPestana] = useState<Pestana>('campamentos');
  const [claves, setClaves] = useState<{ titulo: string; lista: Clave[] } | null>(null);
  const mostrarClaves = (titulo: string, lista: Clave[]) => { setClaves({ titulo, lista }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  return (
    <section className="panel">
      <div className="lista-encabezado"><h2>Configuración</h2></div>
      {claves && <ClavesNuevas {...claves} cerrar={() => setClaves(null)} />}
      <nav className="pestanas" aria-label="Secciones de configuración">
        {PESTANAS.map(([p, t]) => <button key={p} className={pestana === p ? 'activa' : ''} aria-current={pestana === p} onClick={() => setPestana(p)}>{t}</button>)}
      </nav>
      {pestana === 'campamentos' && <Campamentos catalogo={catalogo} recargar={recargar} mostrarClaves={mostrarClaves} />}
      {pestana === 'inscripcion' && <Inscripcion catalogo={catalogo} recargar={recargar} />}
      {pestana === 'iglesias' && <Iglesias catalogo={catalogo} recargar={recargar} mostrarClaves={mostrarClaves} />}
      {pestana === 'cuentas' && <Cuentas perfil={perfil} catalogo={catalogo} mostrarClaves={mostrarClaves} />}
      {pestana === 'temporada' && <Temporada catalogo={catalogo} />}
    </section>
  );
}

/** Contraseñas recién creadas: se muestran una sola vez. */
function ClavesNuevas({ titulo, lista, cerrar }: { titulo: string; lista: Clave[]; cerrar: () => void }) {
  const descargar = () => descargarXlsx(`Cuentas nuevas ${new Date().toISOString().slice(0, 10)}.xlsx`, [{
    nombre: 'Cuentas', columnas: [{ titulo: 'Usuario', ancho: 26 }, { titulo: 'Contraseña', ancho: 24 }],
    filas: lista.map(c => [c.usuario, c.contrasena]),
  }]);
  return (
    <div className="claves-nuevas tarjeta" role="alert">
      <h3>{titulo}</h3>
      <p><strong>Estas contraseñas se muestran una sola vez.</strong> Descárgalas o cópialas ahora y entrégalas por un medio privado.</p>
      <div className="tabla-contenedor">
        <table className="tabla"><thead><tr><th scope="col">Usuario</th><th scope="col" className="texto">Contraseña</th></tr></thead>
          <tbody>{lista.map(c => <tr key={c.usuario}><td className="texto">{c.usuario}</td><td className="texto clave">{c.contrasena}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="acciones">
        <button className="primario" onClick={descargar}>Descargar Excel</button>
        <button className="secundario" onClick={() => navigator.clipboard?.writeText(lista.map(c => `${c.usuario}\t${c.contrasena}`).join('\n'))}>Copiar</button>
        <button className="secundario" onClick={() => { if (window.confirm('¿Ya guardaste las contraseñas? No se podrán volver a ver.')) cerrar(); }}>Listo, ya las guardé</button>
      </div>
    </div>
  );
}

async function crearCuentas(cuentas: CuentaNueva[]): Promise<Clave[]> {
  if (!cuentas.length) return [];
  const { data, error } = await supabase.rpc('crear_cuentas', { cuentas });
  if (error) throw error;
  return data as Clave[];
}

// ───────────────────────── Campamentos y costos ─────────────────────────

function Campamentos({ catalogo, recargar, mostrarClaves }: { catalogo: Catalogo; recargar: () => Promise<void>; mostrarClaves: (t: string, l: Clave[]) => void }) {
  const [editando, setEditando] = useState<number | 'nuevo' | null>(null);
  const [aviso, setAviso] = useState('');
  const costo = (c: number, t: Tipo) => catalogo.costos.find(k => k.campamento_id === c && k.tipo === t)?.monto;
  return (
    <div className="config-seccion">
      {aviso && <p className="exito" role="status">{aviso}</p>}
      <div className="acciones"><button className="primario" onClick={() => { setAviso(''); setEditando('nuevo'); }} disabled={editando === 'nuevo'}>+ Nuevo campamento o actividad</button></div>
      {editando === 'nuevo' && <FormCampamento catalogo={catalogo} cerrar={() => setEditando(null)}
        listo={async (texto, claves) => { await recargar(); setEditando(null); setAviso(texto); if (claves.length) mostrarClaves('Cuentas del campamento nuevo', claves); }} />}
      <ul className="config-lista">
        {catalogo.campamentos.map(c => (
          <li key={c.id} className={c.activo ? '' : 'inactivo'}>
            {editando === c.id ? (
              <FormCampamento catalogo={catalogo} campamento={c} cerrar={() => setEditando(null)}
                listo={async texto => { await recargar(); setEditando(null); setAviso(texto); }} />
            ) : (
              <div className="config-item">
                <div>
                  <strong>{c.nombre}</strong>{!c.activo && <span className="marca">Inactivo</span>}
                  <p className="detalle">{rangoFechas(c.fecha_inicio, c.fecha_fin)}
                    {c.edad_min !== null && ` · ${c.edad_min} a ${c.edad_max} años`}
                    {c.es_grupal ? ' · Solo cantidad' : ` · ${c.tipos_permitidos.map(t => TIPOS.find(x => x[0] === t)?.[1]).join(', ')}`}
                    {c.cuenta && ` · usuarios «.${c.cuenta}»`}</p>
                  <p className="detalle">
                    {c.es_grupal ? `Costo por persona ${colones(costo(c.id, 'campista') ?? 0)}`
                      : c.tipos_permitidos.filter(t => t !== 'staff').map(t => `${TIPOS.find(x => x[0] === t)?.[1]} ${colones(costo(c.id, t) ?? 0)}`).join(' · ')}
                    {c.tipos_permitidos.includes('staff') && ' · Staff ₡0'}
                  </p>
                </div>
                <button className="secundario chico" onClick={() => { setAviso(''); setEditando(c.id); }}>Editar</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function FormCampamento({ catalogo, campamento: c, cerrar, listo }: {
  catalogo: Catalogo; campamento?: Campamento; cerrar: () => void; listo: (texto: string, claves: Clave[]) => Promise<void>;
}) {
  const monto = (t: Tipo) => String(catalogo.costos.find(k => k.campamento_id === c?.id && k.tipo === t)?.monto ?? '');
  const [nombre, setNombre] = useState(c?.nombre ?? '');
  const [cuenta, setCuenta] = useState(c?.cuenta ?? '');
  const [cuentaTocada, setCuentaTocada] = useState(!!c);
  const [grupal, setGrupal] = useState(c?.es_grupal ?? false);
  const [tipos, setTipos] = useState<Tipo[]>(c?.tipos_permitidos ?? ['campista', 'lider', 'staff']);
  const [edadMin, setEdadMin] = useState(c?.edad_min?.toString() ?? '');
  const [edadMax, setEdadMax] = useState(c?.edad_max?.toString() ?? '');
  const [inicio, setInicio] = useState(c?.fecha_inicio ?? '');
  const [fin, setFin] = useState(c?.fecha_fin ?? '');
  const [costoCampista, setCostoCampista] = useState(monto('campista'));
  const [costoLider, setCostoLider] = useState(monto('lider'));
  const [activo, setActivo] = useState(c?.activo ?? true);
  const [conCuentas, setConCuentas] = useState(true);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const nuevo = !c;
  const idf = (s: string) => `camp-${c?.id ?? 'nuevo'}-${s}`;

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    const n = nombre.trim().replace(/\s+/g, ' ');
    const tiposFinal: Tipo[] = grupal ? [] : tipos;
    const precio = (t: string) => t.trim() === '' || t.trim() === '0' ? 0 : leerMonto(t);
    const pc = precio(costoCampista), pl = precio(costoLider);
    const problema = n.length < 2 ? 'Escribe el nombre.'
      : nuevo && !codigoValido(cuenta, 20) ? 'El código para usuarios debe tener de 2 a 20 letras minúsculas o números, sin espacios.'
      : !grupal && !tiposFinal.length ? 'Elige al menos un tipo de registro.'
      : errorFechas(inicio, fin) ?? (grupal ? null : errorEdades(edadMin, edadMax))
      ?? (pc === null || (tiposFinal.includes('lider') && pl === null) ? 'Revisa los costos: escribe montos en colones.' : null);
    if (problema) return setError(problema);
    setOcupado(true); setError('');
    try {
      const datos = {
        nombre: n, es_grupal: grupal, tipos_permitidos: tiposFinal, activo,
        edad_min: grupal || !edadMin ? null : Number(edadMin), edad_max: grupal || !edadMax ? null : Number(edadMax),
        fecha_inicio: inicio || null, fecha_fin: fin || null,
      };
      let id = c?.id;
      if (nuevo) {
        const orden = Math.max(0, ...catalogo.campamentos.map(x => x.orden)) + 1;
        const { data, error } = await supabase.from('campamentos').insert({ ...datos, cuenta, orden }).select('id').single();
        if (error) throw error;
        id = data.id as number;
      } else {
        const { error } = await supabase.from('campamentos').update(datos).eq('id', id!);
        if (error) throw error;
      }
      // Grupal: el costo por persona va en «campista» (así lo usa el resumen). Staff siempre 0.
      const costos = [{ campamento_id: id, tipo: 'campista', monto: pc ?? 0 }];
      if (tiposFinal.includes('lider')) costos.push({ campamento_id: id, tipo: 'lider', monto: pl ?? 0 });
      if (tiposFinal.includes('staff')) costos.push({ campamento_id: id, tipo: 'staff', monto: 0 });
      const { error: errorCostos } = await supabase.from('costos').upsert(costos, { onConflict: 'campamento_id,tipo' });
      if (errorCostos) throw errorCostos;
      let claves: Clave[] = [];
      if (nuevo && conCuentas) claves = await crearCuentas(cuentasDeCampamento({ id: id!, cuenta }, catalogo.iglesias));
      const recalculo = !nuevo && (c!.fecha_inicio !== datos.fecha_inicio || c!.edad_min !== datos.edad_min || c!.edad_max !== datos.edad_max);
      await listo(nuevo ? `Se creó «${n}»${claves.length ? ` con ${claves.length} cuentas` : ''}.`
        : `Se guardó «${n}».${recalculo ? ' Las edades de sus registros se recalcularon con la nueva fecha o rango.' : ''}`, claves);
    } catch (e) {
      setError(mensajeError(e as { code?: string; message?: string }).replace('No se pudo guardar', 'No se pudo guardar el campamento')
        + (/duplicate|unique|23505/.test(JSON.stringify(e)) ? ' Ya existe un campamento con ese nombre o código.' : ''));
    } finally { setOcupado(false); }
  }

  return (
    <form className="tarjeta form-config" onSubmit={guardar} noValidate aria-label={nuevo ? 'Nuevo campamento' : `Editar ${c!.nombre}`}>
      <h3>{nuevo ? 'Nuevo campamento o actividad' : `Editar ${c!.nombre}`}</h3>
      <div className="rejilla">
        <div className="campo"><label htmlFor={idf('nombre')}>Nombre</label>
          <input id={idf('nombre')} value={nombre} maxLength={80} onChange={e => { setNombre(e.target.value); if (!cuentaTocada) setCuenta(codigoCampamento(e.target.value)); }} /></div>
        {nuevo ? (
          <div className="campo"><label htmlFor={idf('cuenta')}>Código para usuarios</label>
            <input id={idf('cuenta')} value={cuenta} maxLength={20} onChange={e => { setCuentaTocada(true); setCuenta(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '')); }} />
            <p className="ayuda">Los usuarios quedarán como «iglesia.{cuenta || 'codigo'}».</p></div>
        ) : <div className="campo"><span className="etiqueta">Código para usuarios</span><p className="fijo">{c!.cuenta ?? '—'}</p></div>}
      </div>
      {nuevo && (
        <fieldset className="campo"><legend>Tipo de actividad</legend>
          <div className="botones-opcion">
            <label className={!grupal ? 'elegida' : ''}><input type="radio" name={idf('grupal')} checked={!grupal} onChange={() => setGrupal(false)} />Registro por persona</label>
            <label className={grupal ? 'elegida' : ''}><input type="radio" name={idf('grupal')} checked={grupal} onChange={() => setGrupal(true)} />Solo cantidad (como Obreros)</label>
          </div></fieldset>
      )}
      {!grupal && (
        <>
          <fieldset className="campo"><legend>Tipos de registro que aplican</legend>
            <div className="casillas">
              {TIPOS.map(([t, txt]) => (
                <label key={t}><input type="checkbox" checked={tipos.includes(t)} disabled={!nuevo}
                  onChange={e => setTipos(ts => e.target.checked ? [...ts, t] : ts.filter(x => x !== t))} /> {txt}</label>
              ))}
            </div>
            {!nuevo && <p className="ayuda">Los tipos no se cambian en un campamento existente para no dejar registros sin tipo válido.</p>}
          </fieldset>
          <div className="rejilla">
            <div className="campo"><label htmlFor={idf('min')}>Edad mínima <span className="opcional">(opcional)</span></label>
              <input id={idf('min')} inputMode="numeric" maxLength={2} value={edadMin} onChange={e => setEdadMin(e.target.value.replace(/\D/g, ''))} /></div>
            <div className="campo"><label htmlFor={idf('max')}>Edad máxima <span className="opcional">(opcional)</span></label>
              <input id={idf('max')} inputMode="numeric" maxLength={2} value={edadMax} onChange={e => setEdadMax(e.target.value.replace(/\D/g, ''))} /></div>
          </div>
        </>
      )}
      <div className="rejilla">
        <div className="campo"><label htmlFor={idf('inicio')}>Fecha de inicio</label>
          <input id={idf('inicio')} type="date" value={inicio} onChange={e => setInicio(e.target.value)} />
          <p className="ayuda">La edad de los campistas se calcula a esta fecha.</p></div>
        <div className="campo"><label htmlFor={idf('fin')}>Fecha de fin</label>
          <input id={idf('fin')} type="date" value={fin} min={inicio || undefined} onChange={e => setFin(e.target.value)} /></div>
      </div>
      <div className="rejilla">
        <div className="campo"><label htmlFor={idf('costo-campista')}>{grupal ? 'Costo por persona (₡)' : 'Costo campista (₡)'}</label>
          <input id={idf('costo-campista')} inputMode="numeric" value={costoCampista} onChange={e => setCostoCampista(e.target.value)} placeholder="0" /></div>
        {!grupal && tipos.includes('lider') && (
          <div className="campo"><label htmlFor={idf('costo-lider')}>Costo líder (₡)</label>
            <input id={idf('costo-lider')} inputMode="numeric" value={costoLider} onChange={e => setCostoLider(e.target.value)} placeholder="0" /></div>
        )}
      </div>
      <p className="ayuda">Staff siempre cuesta ₡0. Un cambio de costo se aplica a todos los registros del campamento, también a los ya inscritos.</p>
      {!nuevo && <label className="casilla"><input type="checkbox" checked={activo} onChange={e => setActivo(e.target.checked)} /> Activo (aparece para inscribir)</label>}
      {nuevo && (
        <label className="casilla"><input type="checkbox" checked={conCuentas} onChange={e => setConCuentas(e.target.checked)} />
          Crear una cuenta de campamento específico para cada iglesia activa ({catalogo.iglesias.filter(i => i.activa && i.cuenta).length} cuentas).
          Las cuentas generales de cada iglesia ya ven todos los campamentos.</label>
      )}
      {error && <p className="resumen-errores" role="alert">{error}</p>}
      <div className="acciones">
        <button className="primario" disabled={ocupado}>{ocupado ? 'Guardando…' : nuevo ? 'Crear' : 'Guardar cambios'}</button>
        <button type="button" className="secundario" onClick={cerrar}>Cancelar</button>
      </div>
    </form>
  );
}

// ───────────────────────── Iglesias ─────────────────────────

function Iglesias({ catalogo, recargar, mostrarClaves }: { catalogo: Catalogo; recargar: () => Promise<void>; mostrarClaves: (t: string, l: Clave[]) => void }) {
  const [nombre, setNombre] = useState('');
  const [cuenta, setCuenta] = useState('');
  const [tocada, setTocada] = useState(false);
  const [conCuentas, setConCuentas] = useState(true);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const campamentosConCuenta = catalogo.campamentos.filter(c => c.activo && c.cuenta);

  async function agregar(ev: FormEvent) {
    ev.preventDefault();
    const n = nombre.trim().replace(/\s+/g, ' ');
    if (n.length < 2) return setError('Escribe el nombre de la iglesia.');
    if (!codigoValido(cuenta)) return setError('El código para usuarios debe tener de 2 a 30 letras minúsculas o números.');
    setOcupado(true); setError(''); setAviso('');
    try {
      const { data, error } = await supabase.from('iglesias').insert({ nombre: n, cuenta }).select('id').single();
      if (error) throw error;
      const claves = conCuentas ? await crearCuentas(cuentasDeIglesia({ id: data.id, cuenta }, catalogo.campamentos)) : [];
      await recargar();
      setNombre(''); setCuenta(''); setTocada(false);
      setAviso(`Se agregó la iglesia ${n}.`);
      if (claves.length) mostrarClaves(`Cuentas de ${n}`, claves);
    } catch (e) {
      setError(/duplicate|unique|23505/.test(JSON.stringify(e)) ? 'Ya existe una iglesia con ese nombre o código.' : mensajeError(e as { code?: string; message?: string }));
    } finally { setOcupado(false); }
  }

  async function cambiar(id: number, cambios: { nombre?: string; activa?: boolean }) {
    setError(''); setAviso('');
    const { error } = await supabase.from('iglesias').update(cambios).eq('id', id);
    if (error) return setError(/duplicate|unique|23505/.test(JSON.stringify(error)) ? 'Ya existe una iglesia con ese nombre.' : mensajeError(error));
    await recargar();
  }

  return (
    <div className="config-seccion">
      <form className="tarjeta form-config" onSubmit={agregar} noValidate aria-label="Agregar iglesia">
        <h3>Agregar iglesia</h3>
        <div className="rejilla">
          <div className="campo"><label htmlFor="iglesia-nombre">Nombre</label>
            <input id="iglesia-nombre" value={nombre} maxLength={80} onChange={e => { setNombre(e.target.value); if (!tocada) setCuenta(codigoIglesia(e.target.value)); }} /></div>
          <div className="campo"><label htmlFor="iglesia-cuenta">Código para usuarios</label>
            <input id="iglesia-cuenta" value={cuenta} maxLength={30} onChange={e => { setTocada(true); setCuenta(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '')); }} />
            <p className="ayuda">Usuarios: {cuenta || 'codigo'}.general, {cuenta || 'codigo'}.c0608…</p></div>
        </div>
        <label className="casilla"><input type="checkbox" checked={conCuentas} onChange={e => setConCuentas(e.target.checked)} />
          Crear sus cuentas: una general y una por cada campamento activo ({1 + campamentosConCuenta.length} cuentas).</label>
        {error && <p className="resumen-errores" role="alert">{error}</p>}
        {aviso && <p className="exito" role="status">{aviso}</p>}
        <div className="acciones"><button className="primario" disabled={ocupado}>{ocupado ? 'Agregando…' : 'Agregar iglesia'}</button></div>
      </form>
      <ul className="config-lista">
        {catalogo.iglesias.map(i => (
          <li key={i.id} className={i.activa ? '' : 'inactivo'}>
            <div className="config-item">
              <div><strong>{i.nombre}</strong>{!i.activa && <span className="marca">Inactiva</span>}<p className="detalle">Usuarios «{i.cuenta ?? '—'}.…»</p></div>
              <div className="doc-botones">
                <button className="secundario chico" onClick={() => { const n = window.prompt('Nuevo nombre de la iglesia:', i.nombre)?.trim(); if (n && n !== i.nombre) cambiar(i.id, { nombre: n }); }}>Renombrar</button>
                <button className="secundario chico" onClick={() => cambiar(i.id, { activa: !i.activa })}>{i.activa ? 'Desactivar' : 'Activar'}</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ───────────────────────── Cuentas ─────────────────────────

interface FilaPerfil { user_id: string; usuario: string; rol: Rol; iglesia_id: number | null; campamento_id: number | null; activo: boolean }

function Cuentas({ perfil, catalogo, mostrarClaves }: { perfil: Perfil; catalogo: Catalogo; mostrarClaves: (t: string, l: Clave[]) => void }) {
  const [perfiles, setPerfiles] = useState<FilaPerfil[] | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [rol, setRol] = useState<Rol | ''>('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [nueva, setNueva] = useState(false);

  const cargar = () => supabase.from('perfiles').select('user_id,usuario,rol,iglesia_id,campamento_id,activo').order('usuario')
    .then(({ data, error }) => error ? setError('No se pudieron cargar las cuentas.') : setPerfiles(data as FilaPerfil[]));
  useEffect(() => { cargar(); }, []);

  const nombreDe = (lista: { id: number; nombre: string }[], id: number | null) => lista.find(x => x.id === id)?.nombre;
  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    return (perfiles ?? []).filter(p => (!rol || p.rol === rol) && (!q || `${p.usuario} ${nombreDe(catalogo.iglesias, p.iglesia_id) ?? ''}`
      .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q)));
  }, [perfiles, busqueda, rol, catalogo]);

  async function restablecer(p: FilaPerfil) {
    if (!window.confirm(`¿Generar una contraseña nueva para ${p.usuario}? La anterior dejará de funcionar y se cerrarán sus sesiones abiertas.`)) return;
    setError(''); setAviso('');
    const { data, error } = await supabase.rpc('restablecer_contrasena', { p_usuario: p.usuario });
    if (error) return setError(mensajeError(error));
    mostrarClaves(`Contraseña nueva de ${p.usuario}`, [{ usuario: p.usuario, contrasena: data as string }]);
  }

  async function alternar(p: FilaPerfil) {
    if (p.activo && !window.confirm(`¿Desactivar ${p.usuario}? No podrá ver ni registrar nada hasta que se active de nuevo.`)) return;
    setError(''); setAviso('');
    const { error } = await supabase.from('perfiles').update({ activo: !p.activo }).eq('user_id', p.user_id);
    if (error) return setError(mensajeError(error));
    setAviso(`${p.usuario} quedó ${p.activo ? 'desactivada' : 'activa'}.`);
    cargar();
  }

  return (
    <div className="config-seccion">
      {error && <p className="resumen-errores" role="alert">{error}</p>}
      {aviso && <p className="exito" role="status">{aviso}</p>}
      <div className="filtros">
        <input type="search" aria-label="Buscar cuenta" placeholder="Buscar por usuario o iglesia" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
        <select aria-label="Rol" value={rol} onChange={e => setRol(e.target.value as Rol | '')}>
          <option value="">Todos los roles</option>{Object.entries(ROLES).map(([r, t]) => <option key={r} value={r}>{t}</option>)}
        </select>
        <button className="primario" onClick={() => setNueva(v => !v)} aria-expanded={nueva}>+ Nueva cuenta</button>
      </div>
      {nueva && <FormCuenta catalogo={catalogo} cerrar={() => setNueva(false)} creada={c => { setNueva(false); cargar(); mostrarClaves(`Cuenta nueva: ${c.usuario}`, [c]); }} />}
      {!perfiles && !error && <p className="cargando">Cargando…</p>}
      {perfiles && <p className="ayuda">{visibles.length} de {perfiles.length} cuentas</p>}
      {perfiles && (
        <div className="tabla-contenedor">
          <table className="tabla cuentas">
            <thead><tr><th scope="col">Usuario</th><th scope="col" className="texto">Rol</th><th scope="col" className="texto">Alcance</th><th scope="col" className="texto">Estado</th><th scope="col"><span className="oculto">Acciones</span></th></tr></thead>
            <tbody>
              {visibles.slice(0, 300).map(p => (
                <tr key={p.user_id} className={p.activo ? '' : 'inactivo'}>
                  <td className="texto">{p.usuario}</td>
                  <td className="texto">{ROLES[p.rol]}</td>
                  <td className="texto">{[nombreDe(catalogo.iglesias, p.iglesia_id), nombreDe(catalogo.campamentos, p.campamento_id)].filter(Boolean).join(' · ') || 'Todas'}</td>
                  <td className="texto">{p.activo ? 'Activa' : 'Desactivada'}</td>
                  <td className="acciones-fila">
                    <button className="enlace" onClick={() => restablecer(p)}>Nueva contraseña</button>
                    {p.user_id !== perfil.user_id && <button className="enlace" onClick={() => alternar(p)}>{p.activo ? 'Desactivar' : 'Activar'}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {visibles.length > 300 && <p className="ayuda">Se muestran las primeras 300. Usa la búsqueda para encontrar otras.</p>}
        </div>
      )}
    </div>
  );
}

function FormCuenta({ catalogo, cerrar, creada }: { catalogo: Catalogo; cerrar: () => void; creada: (c: Clave) => void }) {
  const [usuario, setUsuario] = useState('');
  const [rol, setRol] = useState<Rol>('iglesia_campamento');
  const [iglesia, setIglesia] = useState('');
  const [campamento, setCampamento] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const pideIglesia = rol === 'iglesia_general' || rol === 'iglesia_campamento';
  const pideCampamento = rol === 'iglesia_campamento' || rol === 'director';

  // Sugiere el usuario con el patrón de siempre.
  useEffect(() => {
    const i = catalogo.iglesias.find(x => x.id === Number(iglesia)), c = catalogo.campamentos.find(x => x.id === Number(campamento));
    if (rol === 'iglesia_general' && i?.cuenta) setUsuario(`${i.cuenta}.general`);
    if (rol === 'iglesia_campamento' && i?.cuenta && c?.cuenta) setUsuario(`${i.cuenta}.${c.cuenta}`);
    if (rol === 'enfermeria_admin') setUsuario('enfermeria180.admin');
    if (rol === 'director') setUsuario(c?.cuenta ? `director.${c.cuenta}` : 'director.todos');
  }, [rol, iglesia, campamento, catalogo]);

  async function crear(ev: FormEvent) {
    ev.preventDefault();
    const u = usuario.trim().toLowerCase();
    if (!/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(u) || u.length < 3) return setError('El usuario solo puede tener letras minúsculas, números y puntos.');
    if (pideIglesia && !iglesia) return setError('Elige la iglesia.');
    if (rol === 'iglesia_campamento' && !campamento) return setError('Elige el campamento.');
    setOcupado(true); setError('');
    try {
      const [c] = await crearCuentas([{ usuario: u, rol, iglesia_id: pideIglesia ? Number(iglesia) : null, campamento_id: pideCampamento && campamento ? Number(campamento) : null }]);
      creada(c);
    } catch (e) {
      const m = (e as { message?: string }).message ?? '';
      setError(/ya existe/.test(m) ? `El usuario ${u} ya existe.` : mensajeError(e as { code?: string; message?: string }));
    } finally { setOcupado(false); }
  }

  return (
    <form className="tarjeta form-config" onSubmit={crear} noValidate aria-label="Nueva cuenta">
      <h3>Nueva cuenta</h3>
      <div className="rejilla">
        <div className="campo"><label htmlFor="cuenta-rol">Rol</label>
          <select id="cuenta-rol" value={rol} onChange={e => setRol(e.target.value as Rol)}>
            {Object.entries(ROLES).map(([r, t]) => <option key={r} value={r}>{t}</option>)}
          </select></div>
        <div className="campo"><label htmlFor="cuenta-usuario">Usuario</label>
          <input id="cuenta-usuario" value={usuario} maxLength={60} autoCapitalize="none" spellCheck={false} onChange={e => setUsuario(e.target.value)} /></div>
        {pideIglesia && (
          <div className="campo"><label htmlFor="cuenta-iglesia">Iglesia</label>
            <select id="cuenta-iglesia" value={iglesia} onChange={e => setIglesia(e.target.value)}>
              <option value="">Elige…</option>{catalogo.iglesias.map(i => <option key={i.id} value={i.id}>{i.nombre}</option>)}
            </select></div>
        )}
        {pideCampamento && (
          <div className="campo"><label htmlFor="cuenta-campamento">Campamento</label>
            <select id="cuenta-campamento" value={campamento} onChange={e => setCampamento(e.target.value)}>
              <option value="">{rol === 'director' ? 'Todos los campamentos' : 'Elige…'}</option>{catalogo.campamentos.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select></div>
        )}
      </div>
      {rol === 'enfermeria_admin' && <p className="ayuda">Ve lo mismo que Enfermería y además edita el rol de turnos (Enfermería solo lo consulta): agrega personal, asigna AM y PM en el calendario, ajusta los horarios y genera el PDF.</p>}
      {rol === 'director' && <p className="ayuda">El director consulta los campistas, líderes y Staff de su campamento (de todas las iglesias) y quién está de turno en Enfermería, sin poder editar nada.</p>}
      {error && <p className="resumen-errores" role="alert">{error}</p>}
      <div className="acciones">
        <button className="primario" disabled={ocupado}>{ocupado ? 'Creando…' : 'Crear cuenta'}</button>
        <button type="button" className="secundario" onClick={cerrar}>Cancelar</button>
      </div>
    </form>
  );
}

// ───────────────────────── Inscripción y cupos ─────────────────────────

/** Estado de la inscripción (Abierta/Cerrada) y cupo de cada campamento. Solo Admin Configuración. */
function Inscripcion({ catalogo, recargar }: { catalogo: Catalogo; recargar: () => Promise<void> }) {
  const [cupos, setCupos] = useState<Cupo[]>([]);
  const [borradores, setBorradores] = useState<Record<number, string>>({});
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const cargar = () => cargarCupos().then(setCupos).catch(() => setError('No se pudieron cargar los cupos.'));
  useEffect(() => { cargar(); }, []);

  async function guardar(c: Campamento, cambios: { inscripcion_abierta?: boolean; cupo?: number | null }, texto: string) {
    setOcupado(c.id); setError(''); setAviso('');
    const { data, error } = await supabase.from('campamentos').update(cambios).eq('id', c.id).select('inscripcion_abierta').single();
    setOcupado(null);
    if (error) return setError(mensajeError(error));
    if (cambios.cupo !== undefined && !data.inscripcion_abierta) {
      texto += c.inscripcion_abierta !== false ? ' Ya está lleno: la inscripción se cerró.'
        : c.cerrada_por_cupo ? ' Sigue lleno: la inscripción continúa cerrada.' : ' La inscripción se cerró a mano y sigue cerrada; puedes abrirla con «Abrir».';
    } else if (cambios.cupo !== undefined && c.inscripcion_abierta === false) texto += ' Hay lugar: la inscripción se abrió de nuevo.';
    await recargar(); await cargar();
    setBorradores(b => { const n = { ...b }; delete n[c.id]; return n; });
    setAviso(texto);
  }

  function alternar(c: Campamento) {
    const abrir = c.inscripcion_abierta === false;
    if (!abrir && !window.confirm(`¿Cerrar la inscripción de ${c.nombre}? Las iglesias ya no podrán agregar ni modificar campistas o líderes en ese campamento.`)) return;
    guardar(c, { inscripcion_abierta: abrir }, `La inscripción de ${c.nombre} quedó ${abrir ? 'abierta' : 'cerrada'}.`
      + (abrir && cupos.find(x => x.campamento_id === c.id)?.disponibles === 0 ? ' El cupo está lleno: lo que registren las iglesias quedará en lista de espera.' : ''));
  }

  function guardarCupo(c: Campamento) {
    const t = (borradores[c.id] ?? '').trim();
    if (t && !/^\d{1,5}$/.test(t)) return setError('El cupo debe ser un número (o vacío para no tener límite).');
    const cupo = t ? Number(t) : null;
    guardar(c, { cupo }, cupo === null ? `${c.nombre} ya no tiene límite de cupo.` : `El cupo de ${c.nombre} es ahora ${cupo}.`);
  }

  return (
    <div className="config-seccion">
      <p className="ayuda">Con la inscripción <strong>cerrada</strong>, las iglesias ya no agregan ni eliminan registros de ese campamento (si se cerró por cupo lleno, sí pueden eliminar), pero pueden corregir los datos de los que ya tienen hasta la fecha de inicio. La administración puede hacer todo.
        El <strong>cupo</strong> cuenta campistas y líderes (no Staff); al llegar al límite, la inscripción <strong>se cierra sola</strong>. Si luego se libera un lugar o subes el cupo, <strong>se abre sola</strong>; la que cierras a mano solo se abre a mano. Si la abres con el cupo lleno, lo que registre una iglesia queda en lista de espera.
        Vacío = sin límite.</p>
      {error && <p className="resumen-errores" role="alert">{error}</p>}
      {aviso && <p className="exito" role="status">{aviso}</p>}
      <div className="tabla-contenedor">
        <table className="tabla inscripcion">
          <thead><tr><th scope="col">Campamento</th><th scope="col" className="texto">Inscripción</th><th scope="col">Cupo</th>
            <th scope="col">Ocupados</th><th scope="col">Disponibles</th><th scope="col">En espera</th></tr></thead>
          <tbody>
            {catalogo.campamentos.map(c => {
              const k = cupos.find(x => x.campamento_id === c.id);
              const cerrada = c.inscripcion_abierta === false;
              const borrador = borradores[c.id];
              const cambiado = borrador !== undefined && borrador.trim() !== (c.cupo?.toString() ?? '');
              return (
                <tr key={c.id} className={c.activo ? '' : 'inactivo'}>
                  <th scope="row">{c.nombre}{!c.activo && <span className="marca">Inactivo</span>}</th>
                  <td className="texto">
                    <span className={'estado-inscripcion ' + (cerrada ? 'cerrada' : 'abierta')}>{cerrada ? c.cerrada_por_cupo ? 'Cerrada · cupo lleno' : 'Cerrada' : 'Abierta'}</span>
                    <button className="enlace" disabled={ocupado === c.id} onClick={() => alternar(c)}>{cerrada ? 'Abrir' : 'Cerrar'}</button>
                  </td>
                  <td>{c.es_grupal ? <span className="ayuda">No aplica</span> : (
                    <span className="cupo-editar">
                      <input inputMode="numeric" maxLength={5} aria-label={`Cupo de ${c.nombre}`} placeholder="Sin límite"
                        value={borrador ?? (c.cupo?.toString() ?? '')} onChange={e => setBorradores(b => ({ ...b, [c.id]: e.target.value.replace(/[^\d]/g, '') }))} />
                      {cambiado && <button className="primario chico" disabled={ocupado === c.id} onClick={() => guardarCupo(c)}>Guardar</button>}
                    </span>
                  )}</td>
                  <td>{c.es_grupal ? '—' : k?.ocupados ?? '…'}</td>
                  <td className="fuerte">{c.es_grupal || k?.cupo == null ? '—' : k.disponibles}</td>
                  <td>{c.es_grupal ? '—' : k?.en_espera ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ───────────────────────── Cierre de temporada ─────────────────────────

function Temporada({ catalogo }: { catalogo: Catalogo }) {
  const [rutas, setRutas] = useState<string[] | null>(null);
  const [confirmacion, setConfirmacion] = useState('');
  const [progreso, setProgreso] = useState<{ hechos: number; total: number } | null>(null);
  const [resultado, setResultado] = useState('');
  const [error, setError] = useState('');

  // La función ya devuelve las rutas ordenadas por nombre, que es único.
  const cargar = () => traerTodo<string>((desde, hasta) => supabase.rpc('documentos_guardados').range(desde, hasta), r => r)
    .then(setRutas).catch(() => setError('No se pudo consultar cuántos documentos hay.'));
  useEffect(() => { cargar(); }, []);

  const ultimoDia = catalogo.campamentos.map(c => c.fecha_fin ?? c.fecha_inicio).filter(Boolean).sort().at(-1) ?? null;
  const antesDeTerminar = !!ultimoDia && new Date().toISOString().slice(0, 10) <= ultimoDia;
  const registros = new Set((rutas ?? []).map(r => r.split('/')[0])).size;

  async function borrarTodo() {
    if (!rutas?.length || confirmacion !== 'BORRAR') return;
    setError(''); setResultado('');
    const fallidas: string[] = [];
    setProgreso({ hechos: 0, total: rutas.length });
    for (let i = 0; i < rutas.length; i += 100) {
      const lote = rutas.slice(i, i + 100);
      const { data, error } = await supabase.storage.from('documentos').remove(lote);
      const borradas = new Set((data ?? []).map(o => o.name));
      if (error) fallidas.push(...lote); else fallidas.push(...lote.filter(r => !borradas.has(r)));
      setProgreso({ hechos: Math.min(i + 100, rutas.length), total: rutas.length });
    }
    const { data: desenlazados, error } = await supabase.rpc('desenlazar_documentos_borrados');
    setProgreso(null); setConfirmacion('');
    if (error) setError('Los archivos se borraron, pero no se pudieron actualizar los registros. Intenta de nuevo.');
    setResultado(`Se borraron ${rutas.length - fallidas.length} de ${rutas.length} documentos${typeof desenlazados === 'number' ? ` y se actualizaron ${desenlazados} registros` : ''}.`
      + (fallidas.length ? ` ${fallidas.length} no se pudieron borrar; vuelve a intentarlo.` : ''));
    cargar();
  }

  return (
    <div className="config-seccion">
      <div className="tarjeta form-config">
        <h3>Borrar los documentos de la temporada</h3>
        <p>Borra todos los permisos firmados y fotos de cédula guardados. La Ley 8968 pide no guardar datos personales más tiempo del necesario;
          una vez terminados los campamentos ya no hacen falta. Los registros se mantienen y volverán a mostrar «Falta permiso» y «Falta foto de cédula».</p>
        {rutas === null && !error ? <p className="cargando">Consultando…</p> : (
          <p className="cifra"><strong>{rutas?.length ?? 0}</strong> documentos guardados de <strong>{registros}</strong> registros.</p>
        )}
        {antesDeTerminar && rutas?.length ? (
          <p className="aviso-edad">⚠ El último campamento termina el {rangoFechas(ultimoDia)}. Normalmente esto se hace después de esa fecha.</p>
        ) : null}
        {!!rutas?.length && (
          <>
            <div className="campo"><label htmlFor="confirmar-borrado">Para confirmar, escribe BORRAR</label>
              <input id="confirmar-borrado" value={confirmacion} onChange={e => setConfirmacion(e.target.value)} autoComplete="off" disabled={!!progreso} /></div>
            <div className="acciones">
              <button className="peligro sin-margen" disabled={confirmacion !== 'BORRAR' || !!progreso} onClick={borrarTodo}>
                {progreso ? `Borrando… ${progreso.hechos} de ${progreso.total}` : `Borrar ${rutas.length} documentos`}</button>
            </div>
          </>
        )}
        {error && <p className="resumen-errores" role="alert">{error}</p>}
        {resultado && <p className="exito" role="status">{resultado}</p>}
        <p className="ayuda">Esto no se puede deshacer. Si necesitas conservar alguno, descárgalo antes desde la ficha del campista.</p>
      </div>
    </div>
  );
}
