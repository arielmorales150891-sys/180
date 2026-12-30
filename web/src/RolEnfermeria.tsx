import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { supabase } from './supabase';
import type { Catalogo } from './datos';
import { rangoFechas } from './config';
import { compartirArchivo } from './fichaImagen';
import { traerTodo } from './paginas';
import { mensajeError, type Campamento } from './reglas';
import {
  carga, choques, conFechas, contenidoRol, diaLargo, diasDe, mismoTurno, personasDe, semanas, separar, TURNOS,
  type Asignacion, type Persona, type Turno,
} from './rol';

// Rol de turnos de Enfermería (solo Admin Enfermería): calendario por campamento, personal y PDF para compartir.

interface Version { numero: number; contenido: string; generado_en: string }
interface Datos { personal: Persona[]; asignaciones: Asignacion[]; version: Version | null }
interface Listo { url: string; blob: Blob; archivo: string; titulo: string; contenido: string }
interface Celda { campamento: Campamento; fecha: string; turno: Turno }

const COLUMNAS = 'campamento_id,fecha,turno,personal_id';
const clave = (a: Asignacion) => `${a.campamento_id}|${a.fecha}|${a.turno}|${a.personal_id}`;
const SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

async function cargarDatos(): Promise<Datos> {
  const [p, asignaciones, v] = await Promise.all([
    supabase.from('personal_enfermeria').select('id,nombre,puesto').order('nombre'),
    traerTodo<Asignacion>((desde, hasta) => supabase.from('turnos_enfermeria').select(COLUMNAS)
      .order('fecha').order('campamento_id').order('turno').order('personal_id').range(desde, hasta), clave),
    supabase.from('rol_enfermeria_versiones').select('numero,contenido,generado_en').order('numero', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const error = p.error ?? v.error;
  if (error) throw error;
  return { personal: p.data as Persona[], asignaciones, version: v.data as Version | null };
}

export function RolEnfermeria({ catalogo }: { catalogo: Catalogo }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [vista, setVista] = useState<'calendario' | 'personal'>('calendario');
  const [elegido, setElegido] = useState<number | 'todos'>('todos');
  const [celda, setCelda] = useState<Celda | null>(null);
  const [listo, setListo] = useState<Listo | null>(null);
  const [generando, setGenerando] = useState(false);
  const [error, setError] = useState('');

  const recargar = () => cargarDatos().then(d => { setDatos(d); return d; });
  useEffect(() => { recargar().catch(() => setError('No se pudo cargar el rol. Revisa tu conexión y recarga la página.')); }, []);
  useEffect(() => () => { if (listo) URL.revokeObjectURL(listo.url); }, [listo]);

  const todos = useMemo(() => conFechas(catalogo.campamentos), [catalogo]);
  const visibles = todos.filter(c => elegido === 'todos' || c.id === elegido);
  const { vigentes, fuera } = useMemo(() => separar(catalogo.campamentos, datos?.asignaciones ?? []), [catalogo, datos]);
  const contenido = useMemo(() => datos ? contenidoRol(todos, datos.personal, vigentes) : '', [datos, todos, vigentes]);

  if (!datos) return error ? <p className="resumen-errores" role="alert">{error}</p> : <p className="cargando">Cargando…</p>;
  const { personal, version } = datos;
  const desactualizado = !!version && version.contenido !== contenido;
  const vacios = visibles.reduce((n, c) => n + diasDe(c).reduce((m, f) => m + TURNOS.filter(t => !vigentes.some(a => mismoTurno(a, c.id, f, t.id))).length, 0), 0);
  const color = (c: Campamento) => 'color-' + todos.findIndex(x => x.id === c.id) % 8;

  /** Genera el PDF con lo que está guardado en este momento. Si el rol cambió, lleva una versión nueva. */
  async function generar(persona?: Persona) {
    setGenerando(true); setError(''); setListo(null);
    try {
      const d = await recargar();
      const actuales = separar(catalogo.campamentos, d.asignaciones).vigentes;
      const texto = contenidoRol(todos, d.personal, actuales);
      let v = d.version;
      if (v?.contenido !== texto) {
        const r = await supabase.from('rol_enfermeria_versiones').insert({ numero: (v?.numero ?? 0) + 1, contenido: texto }).select('numero,contenido,generado_en').single();
        if (r.error) throw r.error;
        v = r.data as Version;
        setDatos({ ...d, version: v });
      }
      const quien = persona && (d.personal.find(p => p.id === persona.id) ?? persona);
      const { rolPdf } = await import('./rolPdf');
      const blob = await rolPdf({ campamentos: quien ? todos : visibles, personal: d.personal, asignaciones: actuales, version: v.numero, generadoEn: v.generado_en, persona: quien });
      const de = quien ? ` - ${quien.nombre}` : elegido === 'todos' ? '' : ` - ${visibles[0]?.nombre ?? ''}`;
      setListo({ url: URL.createObjectURL(blob), blob, archivo: `Rol de Enfermería${de} v${v.numero}.pdf`, titulo: `Rol de Enfermería${de}`, contenido: texto });
    } catch { setError('No se pudo generar el PDF. Revisa tu conexión e intenta de nuevo.'); }
    finally { setGenerando(false); }
  }

  async function asignar(c: Celda, persona: Persona, poner: boolean) {
    const a: Asignacion = { campamento_id: c.campamento.id, fecha: c.fecha, turno: c.turno, personal_id: persona.id };
    const { error } = poner ? await supabase.from('turnos_enfermeria').upsert(a, { ignoreDuplicates: true })
      : await supabase.from('turnos_enfermeria').delete().match(a);
    if (error) return mensajeError(error);
    setDatos(d => d && { ...d, asignaciones: [...d.asignaciones.filter(x => clave(x) !== clave(a)), ...(poner ? [a] : [])] });
  }

  /** Agrega a las personas de este turno al mismo turno de los demás días del campamento, sin quitar a nadie. */
  async function repetir(c: Celda) {
    const nuevas = diasDe(c.campamento).filter(f => f !== c.fecha).flatMap(fecha =>
      personasDe(personal, vigentes, c.campamento.id, c.fecha, c.turno).map(p => ({ campamento_id: c.campamento.id, fecha, turno: c.turno, personal_id: p.id })));
    const { error } = await supabase.from('turnos_enfermeria').upsert(nuevas, { ignoreDuplicates: true });
    if (error) return mensajeError(error);
    setDatos(d => { if (!d) return d; const ya = new Set(d.asignaciones.map(clave)); return { ...d, asignaciones: [...d.asignaciones, ...nuevas.filter(n => !ya.has(clave(n)))] }; });
  }

  async function quitarFuera() {
    if (!window.confirm(`¿Quitar ${fuera.length === 1 ? 'esa asignación' : `esas ${fuera.length} asignaciones`}?`)) return;
    setError('');
    for (const a of fuera) {
      const { error } = await supabase.from('turnos_enfermeria').delete().match(a);
      if (error) { setError(mensajeError(error)); break; }
    }
    await recargar().catch(() => {});
  }

  return (
    <section className="panel rol">
      <div className="lista-encabezado">
        <h2>Rol de turnos</h2>
        <button className="primario" disabled={generando || !visibles.length} onClick={() => generar()}>
          {generando ? 'Generando…' : `${version ? 'Volver a generar' : 'Generar'} PDF${elegido === 'todos' ? '' : ` de ${visibles[0]?.nombre}`}`}</button>
      </div>
      <p className="ayuda">Turno <strong>AM</strong>: 7 a. m. a 2 p. m. · Turno <strong>PM</strong>: 2 p. m. a 8 p. m. Toca un turno para asignar personas; se guarda al instante.</p>
      {error && <p className="resumen-errores" role="alert">{error}</p>}
      {desactualizado && <p className="aviso-edad" role="status">⚠ Hay cambios desde la <strong>versión {version.numero}</strong> del PDF. Vuelve a generarlo y compártelo para que el equipo tenga el rol actual.</p>}
      {version && !desactualizado && !listo && <p className="ayuda">El PDF versión {version.numero} está al día.</p>}
      {listo && (
        <div className={'tarjeta rol-listo' + (listo.contenido !== contenido ? ' viejo' : '')} role="status">
          <span><strong>{listo.archivo}</strong>{listo.contenido !== contenido ? ' · quedó desactualizado, genera uno nuevo' : ' · listo'}</span>
          <div className="acciones">
            <button className="primario chico" onClick={() => compartirArchivo(listo.blob, listo.archivo, listo.titulo)}>Compartir</button>
            <a className="secundario chico" href={listo.url} download={listo.archivo}>Descargar</a>
            <a className="secundario chico" href={listo.url} target="_blank" rel="noreferrer">Ver</a>
          </div>
        </div>
      )}
      {fuera.length > 0 && (
        <p className="aviso-edad">Hay {fuera.length} {fuera.length === 1 ? 'asignación' : 'asignaciones'} en días que ya no son de campamento ({[...new Set(fuera.map(a => diaLargo(a.fecha)))].join(', ')}). No salen en el calendario ni en el PDF. <button className="enlace" onClick={quitarFuera}>Quitar</button></p>
      )}

      <div className="segmentos" role="group" aria-label="Vista">
        <button className={vista === 'calendario' ? 'activa' : ''} aria-pressed={vista === 'calendario'} onClick={() => setVista('calendario')}>Calendario</button>
        <button className={vista === 'personal' ? 'activa' : ''} aria-pressed={vista === 'personal'} onClick={() => setVista('personal')}>Personal <span className="contador">{personal.length}</span></button>
      </div>

      {vista === 'personal' ? <Personal personal={personal} vigentes={vigentes} recargar={recargar} generar={generar} generando={generando} /> : (
        <>
          <nav className="pestanas" aria-label="Campamentos">
            <button className={elegido === 'todos' ? 'activa' : ''} onClick={() => setElegido('todos')}>Todos</button>
            {todos.map(c => <button key={c.id} className={elegido === c.id ? 'activa' : ''} onClick={() => setElegido(c.id)}><span className={'rol-punto ' + color(c)} />{c.nombre}</button>)}
          </nav>
          {!personal.length && <p className="aviso-edad">Primero agrega al personal de Enfermería. <button className="enlace" onClick={() => setVista('personal')}>Agregar personal</button></p>}
          {!todos.length && <p className="vacio">Ningún campamento tiene fechas todavía.</p>}
          {visibles.length > 0 && <p className="ayuda">{elegido !== 'todos' && <>{mayuscula(rangoFechas(visibles[0].fecha_inicio, visibles[0].fecha_fin))}. </>}{vacios ? `${vacios} ${vacios === 1 ? 'turno' : 'turnos'} sin asignar.` : '✓ Todos los turnos tienen a alguien.'}</p>}
          <div className="rol-calendario">
            <div className="rol-semana rol-titulos" aria-hidden="true">{SEMANA.map(d => <span key={d}>{d}</span>)}</div>
            {semanas(visibles).map(s => (
              <div className="rol-semana" key={s[0].fecha}>
                {s.map(d => (
                  <div key={d.fecha} className={'rol-dia' + (d.campamentos.length ? '' : ' libre')}>
                    <span className="rol-fecha"><b>{Number(d.fecha.slice(8))} <small>{diaLargo(d.fecha).split(' ')[3].slice(0, 3)}</small></b><span>{mayuscula(diaLargo(d.fecha))}</span></span>
                    {d.campamentos.map(c => (
                      <div key={c.id} className={'rol-campamento ' + color(c)}>
                        <strong>{c.nombre}</strong>
                        {TURNOS.map(t => {
                          const quienes = personasDe(personal, vigentes, c.id, d.fecha, t.id);
                          return (
                            <button key={t.id} className={'rol-turno' + (quienes.length ? '' : ' vacio-turno')} onClick={() => setCelda({ campamento: c, fecha: d.fecha, turno: t.id })}
                              aria-label={`${c.nombre}, ${diaLargo(d.fecha)}, turno ${t.nombre}: ${quienes.map(p => p.nombre).join(', ') || 'sin asignar'}`}>
                              <b>{t.nombre}</b>
                              <span>{quienes.length ? quienes.map(p => (
                                <span key={p.id} className="rol-persona">{p.nombre}{choques(vigentes, p.id, c.id, d.fecha, t.id).length > 0 && ' ⚠'}</span>)) : '+ Asignar'}</span>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
      {celda && <Asignar celda={celda} personal={personal} vigentes={vigentes} campamentos={todos} asignar={asignar} repetir={repetir} cerrar={() => setCelda(null)}
        irPersonal={() => { setCelda(null); setVista('personal'); }} />}
    </section>
  );
}

function Asignar({ celda, personal, vigentes, campamentos, asignar, repetir, cerrar, irPersonal }: {
  celda: Celda; personal: Persona[]; vigentes: Asignacion[]; campamentos: Campamento[];
  asignar: (c: Celda, p: Persona, poner: boolean) => Promise<string | undefined>; repetir: (c: Celda) => Promise<string | undefined>;
  cerrar: () => void; irPersonal: () => void;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  useEffect(() => { const d = dialogo.current; d?.showModal(); return () => d?.close(); }, []);
  const turno = TURNOS.find(t => t.id === celda.turno)!;
  const asignadas = personasDe(personal, vigentes, celda.campamento.id, celda.fecha, celda.turno);
  const nombre = (id: number) => campamentos.find(c => c.id === id)?.nombre;

  async function hacer(accion: () => Promise<string | undefined>, exito = '') {
    setOcupado(true); setError(''); setAviso('');
    const falla = await accion();
    setOcupado(false);
    if (falla) setError(falla); else setAviso(exito);
  }

  return (
    <dialog ref={dialogo} className="rol-dialogo" aria-labelledby="titulo-turno" onCancel={e => { e.preventDefault(); cerrar(); }} onClick={e => { if (e.target === dialogo.current) cerrar(); }}>
      <div className="rol-dialogo-cuerpo">
        <p className="sello">{celda.campamento.nombre}</p>
        <h3 id="titulo-turno">{mayuscula(diaLargo(celda.fecha))} · {turno.nombre}</h3>
        <p className="ayuda">{turno.horario}</p>
        {!personal.length && <p>Todavía no hay personal. <button className="enlace" onClick={irPersonal}>Agregar personal</button></p>}
        <ul className="rol-lista">
          {personal.map(p => {
            const puesta = asignadas.some(x => x.id === p.id);
            const otros = choques(vigentes, p.id, celda.campamento.id, celda.fecha, celda.turno);
            return (
              <li key={p.id}><label className={puesta ? 'elegida' : ''}>
                <input type="checkbox" checked={puesta} disabled={ocupado} onChange={() => hacer(() => asignar(celda, p, !puesta))} />
                <span><strong>{p.nombre}</strong>{p.puesto && <small>{p.puesto}</small>}
                  {otros.length > 0 && <small className="rol-choque">⚠ A esta hora ya está en {otros.map(nombre).join(' y ')}</small>}</span>
              </label></li>
            );
          })}
        </ul>
        {error && <p className="resumen-errores" role="alert">{error}</p>}
        {aviso && <p className="exito" role="status">{aviso}</p>}
        <div className="acciones">
          <button className="primario" onClick={cerrar}>Listo</button>
          {asignadas.length > 0 && diasDe(celda.campamento).length > 1 && (
            <button className="secundario" disabled={ocupado} onClick={() => hacer(() => repetir(celda), `Las mismas personas quedaron en el turno ${turno.nombre} de todos los días de ${celda.campamento.nombre}.`)}>Repetir en todos los días</button>
          )}
        </div>
      </div>
    </dialog>
  );
}

function Personal({ personal, vigentes, recargar, generar, generando }: {
  personal: Persona[]; vigentes: Asignacion[]; recargar: () => Promise<unknown>; generar: (p: Persona) => void; generando: boolean;
}) {
  const [editando, setEditando] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const limpiar = () => { setEditando(null); setNombre(''); setPuesto(''); setError(''); };

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    if (!nombre.trim()) return setError('Escribe el nombre.');
    setOcupado(true); setError('');
    const fila = { nombre, puesto: puesto.trim() || null };
    const { error } = editando ? await supabase.from('personal_enfermeria').update(fila).eq('id', editando) : await supabase.from('personal_enfermeria').insert(fila);
    setOcupado(false);
    if (error) return setError(error.code === '23505' ? 'Ya hay una persona con ese nombre.' : mensajeError(error));
    limpiar();
    await recargar().catch(() => setError('Se guardó, pero no se pudo actualizar la lista. Recarga la página.'));
  }

  async function eliminar(p: Persona) {
    const { turnos } = carga(vigentes, p.id);
    if (!window.confirm(`¿Eliminar a ${p.nombre}?${turnos ? ` Se quitará también de sus ${turnos === 1 ? 'turno asignado' : `${turnos} turnos asignados`}.` : ''}`)) return;
    setError('');
    const { error } = await supabase.from('personal_enfermeria').delete().eq('id', p.id);
    if (error) return setError(mensajeError(error));
    if (editando === p.id) limpiar();
    await recargar().catch(() => setError('Se eliminó, pero no se pudo actualizar la lista. Recarga la página.'));
  }

  return (
    <div className="rol-personal">
      <form className="tarjeta form-config" onSubmit={guardar} noValidate aria-label={editando ? 'Editar persona' : 'Agregar persona'}>
        <h3>{editando ? 'Editar persona' : 'Agregar persona'}</h3>
        <div className="rejilla">
          <div className="campo"><label htmlFor="personal-nombre">Nombre completo</label>
            <input id="personal-nombre" value={nombre} maxLength={80} onChange={e => setNombre(e.target.value)} /></div>
          <div className="campo"><label htmlFor="personal-puesto">Puesto <span className="opcional">(opcional)</span></label>
            <input id="personal-puesto" value={puesto} maxLength={60} placeholder="Ej.: Enfermera, Auxiliar" onChange={e => setPuesto(e.target.value)} /></div>
        </div>
        {error && <p className="resumen-errores" role="alert">{error}</p>}
        <div className="acciones">
          <button className="primario" disabled={ocupado}>{ocupado ? 'Guardando…' : editando ? 'Guardar cambios' : 'Agregar'}</button>
          {editando && <button type="button" className="secundario" onClick={limpiar}>Cancelar</button>}
        </div>
      </form>
      {!personal.length && <p className="vacio">Todavía no hay personal.</p>}
      <ul className="rol-equipo">
        {personal.map(p => {
          const c = carga(vigentes, p.id);
          return (
            <li key={p.id}>
              <span><strong>{p.nombre}</strong><small>{[p.puesto, c.turnos ? `${c.turnos} ${c.turnos === 1 ? 'turno' : 'turnos'} · ${c.horas} horas` : 'Sin turnos'].filter(Boolean).join(' · ')}</small></span>
              <span className="acciones">
                <button className="enlace" disabled={generando || !c.turnos} aria-label={`PDF de ${p.nombre}`} onClick={() => generar(p)}>PDF de sus turnos</button>
                <button className="enlace" aria-label={`Editar a ${p.nombre}`} onClick={() => { setEditando(p.id); setNombre(p.nombre); setPuesto(p.puesto ?? ''); setError(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Editar</button>
                <button className="enlace" aria-label={`Eliminar a ${p.nombre}`} onClick={() => eliminar(p)}>Eliminar</button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
