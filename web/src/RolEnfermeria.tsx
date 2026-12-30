import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { supabase } from './supabase';
import type { Catalogo } from './datos';
import { rangoFechas } from './config';
import { compartirArchivo } from './fichaImagen';
import { traerTodo } from './paginas';
import { mensajeError, soloTelefono, type Campamento } from './reglas';
import {
  carga, choques, colorDe, conFechas, contenidoRol, diaLargo, diasDe, horasDe, mismasHoras, mismoTurno, paraWhatsapp, personasDe, semanas, separar, turnosDe,
  telefonoLegible, textoHoras, TURNOS, type Asignacion, type Horario, type Horas, type Persona, type Turno,
} from './rol';

// Rol de turnos de Enfermería: calendario por campamento, vista por persona y PDF.
// Admin Enfermería lo edita (turnos, personal y horarios); Enfermería y la administración lo consultan y sacan PDF;
// el director de un campamento solo ve quién está en el suyo.

interface Version { numero: number; contenido: string; generado_en: string }
interface Datos { personal: Persona[]; asignaciones: Asignacion[]; horarios: Horario[]; version: Version | null }
interface Listo { url: string; blob: Blob; archivo: string; titulo: string; contenido: string }
interface Celda { campamento: Campamento; fecha: string; turno: Turno }

const COLUMNAS = 'campamento_id,fecha,turno,personal_id';
const clave = (a: Asignacion) => `${a.campamento_id}|${a.fecha}|${a.turno}|${a.personal_id}`;
const SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

async function cargarDatos(): Promise<Datos> {
  const [p, asignaciones, v, h] = await Promise.all([
    supabase.from('personal_enfermeria').select('id,nombre,puesto,telefono').order('nombre'),
    traerTodo<Asignacion>((desde, hasta) => supabase.from('turnos_enfermeria').select(COLUMNAS)
      .order('fecha').order('campamento_id').order('turno').order('personal_id').range(desde, hasta), clave),
    supabase.from('rol_enfermeria_versiones').select('numero,contenido,generado_en').order('numero', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('horarios_enfermeria').select('campamento_id,fecha,turno,inicio,fin'),
  ]);
  const error = p.error ?? v.error ?? h.error;
  if (error) throw error;
  return { personal: p.data as Persona[], asignaciones, horarios: h.data as Horario[], version: v.data as Version | null };
}

/** Teléfono para llamar y WhatsApp. */
function Contacto({ persona }: { persona: Persona }) {
  if (!persona.telefono) return null;
  return (
    <span className="rol-contacto">
      <a href={`tel:${persona.telefono}`} aria-label={`Llamar a ${persona.nombre}`}>{telefonoLegible(persona.telefono)}</a>
      <a href={`https://wa.me/${paraWhatsapp(persona.telefono)}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${persona.nombre}`}>WhatsApp</a>
    </span>
  );
}

export function RolEnfermeria({ catalogo, editar: puedeEditar, soloCalendario = false, soloCampamento = null }: {
  catalogo: Catalogo; editar: boolean; /** Pestaña aparte: el calendario completo y nada más. */ soloCalendario?: boolean; soloCampamento?: number | null;
}) {
  const editar = puedeEditar && !soloCalendario;
  const [datos, setDatos] = useState<Datos | null>(null);
  const [vista, setVista] = useState<'calendario' | 'personal' | 'horarios'>('calendario');
  const [elegido, setElegido] = useState<number | 'todos'>('todos');
  const [personaId, setPersonaId] = useState('');
  const [celda, setCelda] = useState<Celda | null>(null);
  const [listo, setListo] = useState<Listo | null>(null);
  const [generando, setGenerando] = useState(false);
  const [error, setError] = useState('');

  const recargar = () => cargarDatos().then(d => { setDatos(d); return d; });
  useEffect(() => { recargar().catch(() => setError('No se pudo cargar el rol. Revisa tu conexión y recarga la página.')); }, []);
  // La pestaña aparte puede quedar abierta mucho rato: al volver a ella se actualiza.
  useEffect(() => {
    if (!soloCalendario) return;
    const alVolver = () => { if (document.visibilityState === 'visible') recargar().catch(() => {}); };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [soloCalendario]);
  useEffect(() => () => { if (listo) URL.revokeObjectURL(listo.url); }, [listo]);

  const todos = useMemo(() => conFechas(catalogo.campamentos).filter(c => soloCampamento === null || c.id === soloCampamento), [catalogo, soloCampamento]);
  const visibles = todos.filter(c => elegido === 'todos' || c.id === elegido);
  const { vigentes, fuera } = useMemo(() => separar(catalogo.campamentos, datos?.asignaciones ?? []), [catalogo, datos]);
  const contenido = useMemo(() => datos ? contenidoRol(todos, datos.personal, vigentes, datos.horarios) : '', [datos, todos, vigentes]);

  if (!datos) return error ? <p className="resumen-errores" role="alert">{error}</p> : <p className="cargando">Cargando…</p>;
  const { personal, version, horarios } = datos;
  const persona = personal.find(p => p.id === personaId);
  const desactualizado = editar && !!version && version.contenido !== contenido;
  const vacios = visibles.reduce((n, c) => n + diasDe(c).reduce((m, f) => m + turnosDe(catalogo.campamentos, c, f).filter(t => !vigentes.some(a => mismoTurno(a, c.id, f, t.id))).length, 0), 0);
  const color = (c: Campamento) => ({ '--camp': colorDe(catalogo.campamentos, c.id) }) as CSSProperties;
  const enVista = vigentes.filter(a => visibles.some(c => c.id === a.campamento_id));
  // Con una persona elegida, el calendario muestra solo sus turnos.
  const deLaPersona = (campamentoId: number, fecha: string, turno: Turno) => !persona || personasDe([persona], enVista, campamentoId, fecha, turno).length > 0;
  const resumen = persona && { ...carga(enVista, horarios, persona.id), campamentos: new Set(enVista.filter(a => a.personal_id === persona.id).map(a => a.campamento_id)).size };
  const filtro = [elegido === 'todos' ? '' : visibles[0]?.nombre, persona?.nombre].filter(Boolean).join(' · ');

  /**
   * Genera el PDF con lo que está guardado en este momento: del campamento elegido (o todos) y de una persona, de todo
   * el equipo o con una hoja por persona. Si el rol cambió y quien lo genera es Admin Enfermería, lleva una versión nueva;
   * Enfermería no crea versiones: si hay cambios sin versión, el PDF lleva la fecha de consulta.
   */
  async function generar(de: { personas?: Persona[]; campamentos: Campamento[]; nombre: string; calendario?: boolean }) {
    setGenerando(true); setError(''); setListo(null);
    try {
      const d = await recargar();
      const actuales = separar(catalogo.campamentos, d.asignaciones).vigentes;
      const texto = contenidoRol(todos, d.personal, actuales, d.horarios);
      let v = d.version;
      if (puedeEditar && v?.contenido !== texto) {
        const r = await supabase.from('rol_enfermeria_versiones').insert({ numero: (v?.numero ?? 0) + 1, contenido: texto }).select('numero,contenido,generado_en').single();
        if (r.error) throw r.error;
        v = r.data as Version;
        setDatos({ ...d, version: v });
      }
      const comun = { todos, personal: d.personal, asignaciones: actuales, horarios: d.horarios,
        version: v?.contenido === texto ? v.numero : null, generadoEn: v?.contenido === texto ? v.generado_en : new Date().toISOString() };
      const blob = de.calendario ? await (await import('./calendarioPdf')).calendarioPdf(comun) : await (await import('./rolPdf')).rolPdf({ ...comun, campamentos: de.campamentos,
        personas: de.personas && d.personal.filter(p => de.personas!.some(x => x.id === p.id)) });
      const titulo = `Rol de Enfermería${de.nombre && ` - ${de.nombre}`}`;
      setListo({ url: URL.createObjectURL(blob), blob, archivo: `${titulo}${v?.contenido === texto ? ` v${v.numero}` : ''}.pdf`, titulo, contenido: texto });
    } catch { setError('No se pudo generar el PDF. Revisa tu conexión e intenta de nuevo.'); }
    finally { setGenerando(false); }
  }

  const pdfCalendario = () => generar({ campamentos: todos, nombre: 'Calendario', calendario: true });

  async function asignar(c: Celda, persona: Persona, poner: boolean) {
    const a: Asignacion = { campamento_id: c.campamento.id, fecha: c.fecha, turno: c.turno, personal_id: persona.id };
    const { error } = poner ? await supabase.from('turnos_enfermeria').upsert(a, { ignoreDuplicates: true })
      : await supabase.from('turnos_enfermeria').delete().match(a);
    if (error) return mensajeError(error);
    setDatos(d => d && { ...d, asignaciones: [...d.asignaciones.filter(x => clave(x) !== clave(a)), ...(poner ? [a] : [])] });
  }

  /** Agrega a las personas de este turno al mismo turno de los demás días del campamento, sin quitar a nadie. */
  async function repetir(c: Celda) {
    const nuevas = diasDe(c.campamento).filter(f => f !== c.fecha && turnosDe(catalogo.campamentos, c.campamento, f).some(t => t.id === c.turno)).flatMap(fecha =>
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
        <h2>{soloCalendario ? 'Rol de turnos de Enfermería' : 'Rol de turnos'}</h2>
        {!soloCalendario && vista === 'calendario' && todos.length > 0 && (
          <a className="secundario" href="#/rol?ampliada=1" target="_blank" rel="noreferrer">Ver calendario en pestaña aparte ↗</a>)}
        {soloCalendario && soloCampamento === null && todos.length > 0 && (
          <button className="primario" disabled={generando} onClick={pdfCalendario}>{generando ? 'Generando…' : 'PDF del calendario'}</button>)}
      </div>
      <p className="ayuda">{TURNOS.map((t, i) => <span key={t.id}>{i > 0 && ' · '}Turno <strong>{t.nombre}</strong>: {textoHoras(horasDe(horarios, t.id, elegido === 'todos' ? soloCampamento : elegido))}</span>)}{editar && ' Toca un turno para asignar personas; se guarda al instante.'}</p>
      {error && <p className="resumen-errores" role="alert">{error}</p>}
      {desactualizado && <p className="aviso-edad" role="status">⚠ Hay cambios desde la <strong>versión {version.numero}</strong> del PDF. Vuelve a generarlo y compártelo para que el equipo tenga el rol actual.</p>}
      {editar && version && !desactualizado && !listo && <p className="ayuda">El PDF versión {version.numero} está al día.</p>}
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
      {editar && fuera.length > 0 && (
        <p className="aviso-edad">Hay {fuera.length} {fuera.length === 1 ? 'asignación' : 'asignaciones'} en turnos que ya no son de ese campamento ({[...new Set(fuera.map(a => diaLargo(a.fecha)))].join(', ')}). No salen en el calendario ni en el PDF. <button className="enlace" onClick={quitarFuera}>Quitar</button></p>
      )}

      {editar && <div className="segmentos" role="group" aria-label="Vista">
        <button className={vista === 'calendario' ? 'activa' : ''} aria-pressed={vista === 'calendario'} onClick={() => setVista('calendario')}>Calendario</button>
        <button className={vista === 'personal' ? 'activa' : ''} aria-pressed={vista === 'personal'} onClick={() => setVista('personal')}>Personal <span className="contador">{personal.length}</span></button>
        <button className={vista === 'horarios' ? 'activa' : ''} aria-pressed={vista === 'horarios'} onClick={() => setVista('horarios')}>Horarios</button>
      </div>}

      {vista === 'horarios' ? <Horarios horarios={horarios} campamentos={todos} recargar={recargar} />
        : vista === 'personal' ? <Personal personal={personal} vigentes={vigentes} horarios={horarios} recargar={recargar} generar={p => generar({ personas: [p], campamentos: todos, nombre: p.nombre })} generando={generando} /> : (
        <>
          {soloCampamento === null && !soloCalendario && <div className="tarjeta rol-reporte">
            <div className="campo"><label htmlFor="rol-persona">Ver las asignaciones de</label>
              <select id="rol-persona" value={persona ? personaId : ''} onChange={e => setPersonaId(e.target.value)}>
                <option value="">Todo el equipo</option>
                {personal.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select></div>
            <div className="campo"><label htmlFor="rol-campamento">Campamento</label>
              <select id="rol-campamento" value={elegido} onChange={e => setElegido(e.target.value === 'todos' ? 'todos' : Number(e.target.value))}>
                <option value="todos">Todos los campamentos</option>
                {todos.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select></div>
            <div className="acciones">
              <button className="primario" disabled={generando || !visibles.length} onClick={() => generar({ personas: persona && [persona], campamentos: visibles, nombre: filtro.replace(' · ', ' - ') })}>
                {generando ? 'Generando…' : `Generar PDF${filtro ? ` de ${filtro}` : ''}`}</button>
              <button className="secundario" disabled={generando || !todos.length} onClick={pdfCalendario}>PDF del calendario</button>
              {!persona && enVista.length > 0 && <button className="secundario" disabled={generando}
                onClick={() => generar({ personas: personal.filter(p => carga(enVista, horarios, p.id).turnos), campamentos: visibles, nombre: [filtro, 'por persona'].filter(Boolean).join(' - ') })}>PDF con una hoja por persona</button>}
            </div>
          </div>}
          {persona && resumen && (
            <div className="rol-resumen" role="status">
              <div><h3>{persona.nombre}</h3>{persona.puesto && <span>{persona.puesto}</span>}<Contacto persona={persona} /></div>
              <ul>
                <li><b>{resumen.turnos}</b> {resumen.turnos === 1 ? 'turno' : 'turnos'}</li><li><b>{resumen.horas}</b> horas</li>
                <li><b>{resumen.campamentos}</b> {resumen.campamentos === 1 ? 'campamento' : 'campamentos'}</li>
              </ul>
            </div>
          )}
          {soloCampamento === null && !soloCalendario && <nav className="pestanas" aria-label="Campamentos">
            <button className={elegido === 'todos' ? 'activa' : ''} onClick={() => setElegido('todos')}>Todos</button>
            {todos.map(c => <button key={c.id} className={elegido === c.id ? 'activa' : ''} onClick={() => setElegido(c.id)}><span className="rol-punto" style={color(c)} />{c.nombre}</button>)}
          </nav>}
          {!personal.length && !editar && <p className="vacio">Todavía no hay turnos asignados.</p>}
          {!personal.length && editar && <p className="aviso-edad">Primero agrega al personal de Enfermería. <button className="enlace" onClick={() => setVista('personal')}>Agregar personal</button></p>}
          {!todos.length && <p className="vacio">{soloCampamento === null ? 'Ningún campamento tiene fechas todavía.' : 'Tu campamento todavía no tiene fechas.'}</p>}
          {visibles.length > 0 && !persona && !soloCalendario && <p className="ayuda">{elegido !== 'todos' && <>{mayuscula(rangoFechas(visibles[0].fecha_inicio, visibles[0].fecha_fin))}. </>}{vacios ? `${vacios} ${vacios === 1 ? 'turno' : 'turnos'} sin asignar.` : '✓ Todos los turnos tienen a alguien.'}</p>}
          {persona && !resumen?.turnos && <p className="vacio">{persona.nombre} no tiene turnos{elegido === 'todos' ? '' : ' en este campamento'}.</p>}
          <div className={'rol-calendario' + (persona ? ' de-persona' : '')}>
            <div className="rol-semana rol-titulos" aria-hidden="true">{SEMANA.map(d => <span key={d}>{d}</span>)}</div>
            {semanas(visibles).map(s => (
              <div className="rol-semana" key={s[0].fecha}>
                {s.map(d => {
                  const suyos = d.campamentos.filter(c => turnosDe(catalogo.campamentos, c, d.fecha).some(t => deLaPersona(c.id, d.fecha, t.id)));
                  return (
                    <div key={d.fecha} className={'rol-dia' + (suyos.length ? '' : ' libre')}
                      style={suyos.length ? { '--dia': colorDe(catalogo.campamentos, suyos[0].id), '--dia2': colorDe(catalogo.campamentos, suyos.at(-1)!.id) } as CSSProperties : undefined}>
                      <span className="rol-fecha"><b>{Number(d.fecha.slice(8))} <small>{diaLargo(d.fecha).split(' ')[3].slice(0, 3)}</small></b><span>{mayuscula(diaLargo(d.fecha))}</span></span>
                      {suyos.map(c => (
                        <div key={c.id} className="rol-campamento" style={color(c)}>
                          <strong>{c.nombre}</strong>
                          {turnosDe(catalogo.campamentos, c, d.fecha).filter(t => deLaPersona(c.id, d.fecha, t.id)).map(t => {
                            const quienes = personasDe(personal, vigentes, c.id, d.fecha, t.id);
                            const horas = horasDe(horarios, t.id, c.id, d.fecha);
                            const especial = !persona && !mismasHoras(horas, horasDe(horarios, t.id));
                            const texto = persona ? <span className="rol-persona">{textoHoras(horas)}</span>
                              : quienes.length ? quienes.map(p => <span key={p.id} className="rol-persona">{p.nombre}{editar && choques(vigentes, horarios, p.id, c.id, d.fecha, t.id).length > 0 && ' ⚠'}{!editar && !soloCalendario && <Contacto persona={p} />}</span>)
                              : editar ? '+ Asignar' : 'Sin asignar';
                            const clase = 'rol-turno' + (quienes.length ? '' : ' vacio-turno');
                            return editar ? (
                              <button key={t.id} className={clase} onClick={() => setCelda({ campamento: c, fecha: d.fecha, turno: t.id })}
                                aria-label={`${c.nombre}, ${diaLargo(d.fecha)}, turno ${t.nombre}: ${quienes.map(p => p.nombre).join(', ') || 'sin asignar'}`}>
                                <b>{t.nombre}</b><span>{especial && <small className="rol-hora">{textoHoras(horas)}</small>}{texto}</span>
                              </button>
                            ) : <div key={t.id} className={clase}><b>{t.nombre}</b><span>{especial && <small className="rol-hora">{textoHoras(horas)}</small>}{texto}</span></div>;
                          })}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </>
      )}
      {celda && <Asignar celda={celda} personal={personal} vigentes={vigentes} horarios={horarios} campamentos={todos} asignar={asignar} repetir={repetir} cerrar={() => setCelda(null)}
        irPersonal={() => { setCelda(null); setVista('personal'); }} />}
    </section>
  );
}

function Asignar({ celda, personal, vigentes, horarios, campamentos, asignar, repetir, cerrar, irPersonal }: {
  celda: Celda; personal: Persona[]; vigentes: Asignacion[]; horarios: Horario[]; campamentos: Campamento[];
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
        <p className="ayuda">{textoHoras(horasDe(horarios, celda.turno, celda.campamento.id, celda.fecha))}</p>
        {!personal.length && <p>Todavía no hay personal. <button className="enlace" onClick={irPersonal}>Agregar personal</button></p>}
        <ul className="rol-lista">
          {personal.map(p => {
            const puesta = asignadas.some(x => x.id === p.id);
            const otros = choques(vigentes, horarios, p.id, celda.campamento.id, celda.fecha, celda.turno);
            return (
              <li key={p.id}><label className={puesta ? 'elegida' : ''}>
                <input type="checkbox" checked={puesta} disabled={ocupado} onChange={() => hacer(() => asignar(celda, p, !puesta))} />
                <span><strong>{p.nombre}</strong>{(p.puesto || p.telefono) && <small>{[p.puesto, p.telefono && telefonoLegible(p.telefono)].filter(Boolean).join(' · ')}</small>}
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

function Personal({ personal, vigentes, horarios, recargar, generar, generando }: {
  personal: Persona[]; vigentes: Asignacion[]; horarios: Horario[]; recargar: () => Promise<unknown>; generar: (p: Persona) => void; generando: boolean;
}) {
  const [editando, setEditando] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [telefono, setTelefono] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const limpiar = () => { setEditando(null); setNombre(''); setPuesto(''); setTelefono(''); setError(''); };

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    if (!nombre.trim()) return setError('Escribe el nombre.');
    const tel = soloTelefono(telefono);
    if (telefono.trim() && !/^\+?\d{8,15}$/.test(tel)) return setError('Escribe un teléfono de al menos 8 dígitos.');
    setOcupado(true); setError('');
    const fila = { nombre, puesto: puesto.trim() || null, telefono: tel || null };
    const { error } = editando ? await supabase.from('personal_enfermeria').update(fila).eq('id', editando) : await supabase.from('personal_enfermeria').insert(fila);
    setOcupado(false);
    if (error) return setError(error.code === '23505' ? 'Ya hay una persona con ese nombre.' : mensajeError(error));
    limpiar();
    await recargar().catch(() => setError('Se guardó, pero no se pudo actualizar la lista. Recarga la página.'));
  }

  async function eliminar(p: Persona) {
    const { turnos } = carga(vigentes, horarios, p.id);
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
        <div className="rejilla tres">
          <div className="campo"><label htmlFor="personal-nombre">Nombre completo</label>
            <input id="personal-nombre" value={nombre} maxLength={80} onChange={e => setNombre(e.target.value)} /></div>
          <div className="campo"><label htmlFor="personal-puesto">Puesto <span className="opcional">(opcional)</span></label>
            <input id="personal-puesto" value={puesto} maxLength={60} placeholder="Ej.: Enfermera, Auxiliar" onChange={e => setPuesto(e.target.value)} /></div>
          <div className="campo"><label htmlFor="personal-telefono">Teléfono <span className="opcional">(opcional)</span></label>
            <input id="personal-telefono" type="tel" inputMode="tel" value={telefono} maxLength={20} placeholder="Ej.: 8888-1234" onChange={e => setTelefono(e.target.value)} /></div>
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
          const c = carga(vigentes, horarios, p.id);
          return (
            <li key={p.id}>
              <span><strong>{p.nombre}</strong><small>{[p.puesto, c.turnos ? `${c.turnos} ${c.turnos === 1 ? 'turno' : 'turnos'} · ${c.horas} horas` : 'Sin turnos'].filter(Boolean).join(' · ')}</small>{p.telefono ? <Contacto persona={p} /> : <small>Sin teléfono</small>}</span>
              <span className="acciones">
                <button className="enlace" disabled={generando || !c.turnos} aria-label={`PDF de ${p.nombre}`} onClick={() => generar(p)}>PDF de sus turnos</button>
                <button className="enlace" aria-label={`Editar a ${p.nombre}`} onClick={() => { setEditando(p.id); setNombre(p.nombre); setPuesto(p.puesto ?? ''); setTelefono(p.telefono ? telefonoLegible(p.telefono) : ''); setError(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Editar</button>
                <button className="enlace" aria-label={`Eliminar a ${p.nombre}`} onClick={() => eliminar(p)}>Eliminar</button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Horarios de AM y PM: general, de un campamento o de un día. Vale el más específico. */
function Horarios({ horarios, campamentos, recargar }: { horarios: Horario[]; campamentos: Campamento[]; recargar: () => Promise<unknown> }) {
  const [campamentoId, setCampamentoId] = useState<number | null>(null);
  const [fecha, setFecha] = useState<string | null>(null);
  const [borrador, setBorrador] = useState<Partial<Record<Turno, Horas>>>({});
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const campamento = campamentos.find(c => c.id === campamentoId);
  // El día del relevo, cada campamento tiene un solo turno.
  const turnos = campamento && fecha ? turnosDe(campamentos, campamento, fecha) : TURNOS;
  const nombreDe = (c: number | null, f: string | null) => c === null ? 'Horario general'
    : `${campamentos.find(x => x.id === c)?.nombre ?? 'Campamento sin fechas'} · ${f ? diaLargo(f) : 'todos los días'}`;
  const valor = (t: Turno) => borrador[t] ?? horasDe(horarios, t, campamentoId, fecha);
  const elegir = (c: number | null, f: string | null) => { setCampamentoId(c); setFecha(f); setBorrador({}); setError(''); setAviso(''); };
  const especificos = horarios.filter(h => h.campamento_id !== null)
    .sort((a, b) => campamentos.findIndex(c => c.id === a.campamento_id) - campamentos.findIndex(c => c.id === b.campamento_id)
      || (a.fecha ?? '').localeCompare(b.fecha ?? '') || a.turno.localeCompare(b.turno));

  const quitar = (c: number | null, f: string | null, turno: Turno) => {
    let q = supabase.from('horarios_enfermeria').delete().eq('turno', turno);
    q = c === null ? q.is('campamento_id', null) : q.eq('campamento_id', c);
    return f === null ? q.is('fecha', null) : q.eq('fecha', f);
  };
  async function terminar(falla: { code?: string; message?: string } | null, texto: string) {
    await recargar().catch(() => setError('No se pudo actualizar la pantalla. Recarga la página.'));
    setOcupado(false);
    if (falla) setError(mensajeError(falla)); else { setBorrador({}); setAviso(texto); }
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    setError(''); setAviso('');
    for (const t of turnos) {
      const h = valor(t.id);
      if (!h.inicio || !h.fin) return setError(`Completa el horario de ${t.nombre}.`);
      if (h.fin <= h.inicio) return setError(`En ${t.nombre}, la salida debe ser después de la entrada.`);
    }
    setOcupado(true);
    let falla = null;
    for (const t of turnos) {
      if (!borrador[t.id] || falla) continue;
      const h = valor(t.id);
      // Si queda igual a lo que ya le toca, no se guarda aparte: así sigue los cambios del horario general o del campamento.
      const otros = horarios.filter(x => !(x.turno === t.id && x.campamento_id === campamentoId && x.fecha === fecha));
      const { error } = mismasHoras(h, horasDe(otros, t.id, campamentoId, fecha)) ? await quitar(campamentoId, fecha, t.id)
        : await supabase.from('horarios_enfermeria').upsert({ campamento_id: campamentoId, fecha, turno: t.id, ...h }, { onConflict: 'campamento_id,fecha,turno' });
      falla = error;
    }
    await terminar(falla, `${nombreDe(campamentoId, fecha)}: horario guardado.`);
  }

  async function borrar(h: Horario) {
    setOcupado(true); setError(''); setAviso('');
    const { error } = await quitar(h.campamento_id, h.fecha, h.turno);
    await terminar(error, `${nombreDe(h.campamento_id, h.fecha)}: se quitó el horario especial de ${h.turno.toUpperCase()}.`);
  }

  return (
    <div className="rol-personal">
      <form className="tarjeta form-config" onSubmit={guardar} noValidate aria-label="Horarios de los turnos">
        <h3>Horarios de los turnos</h3>
        <p className="ayuda">El horario general vale para todos los campamentos. Si un campamento o un día es distinto, elígelo y cambia solo ese.</p>
        <div className="rejilla">
          <div className="campo"><label htmlFor="horario-campamento">Aplica a</label>
            <select id="horario-campamento" value={campamentoId ?? ''} onChange={e => elegir(e.target.value ? Number(e.target.value) : null, null)}>
              <option value="">General (todos los campamentos)</option>
              {campamentos.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select></div>
          {campamento && <div className="campo"><label htmlFor="horario-dia">Día</label>
            <select id="horario-dia" value={fecha ?? ''} onChange={e => elegir(campamentoId, e.target.value || null)}>
              <option value="">Todos los días</option>
              {diasDe(campamento).map(d => <option key={d} value={d}>{mayuscula(diaLargo(d))}</option>)}
            </select></div>}
        </div>
        {turnos.map(t => (
          <fieldset key={t.id} className="campo rol-horas">
            <legend>Turno {t.nombre}</legend>
            {(['inicio', 'fin'] as const).map(k => (
              <label key={k}>{k === 'inicio' ? 'Entrada' : 'Salida'}
                <input type="time" value={valor(t.id)[k]} aria-label={`${k === 'inicio' ? 'Entrada' : 'Salida'} ${t.nombre}`}
                  onChange={e => { const v = e.target.value; setAviso(''); setBorrador(b => ({ ...b, [t.id]: { ...valor(t.id), [k]: v } })); }} /></label>
            ))}
          </fieldset>
        ))}
        {error && <p className="resumen-errores" role="alert">{error}</p>}
        {aviso && <p className="exito" role="status">{aviso}</p>}
        <div className="acciones"><button className="primario" disabled={ocupado || !Object.keys(borrador).length}>{ocupado ? 'Guardando…' : 'Guardar horario'}</button></div>
      </form>
      <h3>Horarios especiales</h3>
      {!especificos.length && <p className="ayuda">Ninguno: todos los campamentos usan el horario general.</p>}
      <ul className="rol-equipo">
        {especificos.map(h => (
          <li key={`${h.campamento_id}|${h.fecha}|${h.turno}`}>
            <span><strong>{nombreDe(h.campamento_id, h.fecha)}</strong><small>{h.turno.toUpperCase()}: {textoHoras(h)}</small></span>
            <button className="enlace" disabled={ocupado} aria-label={`Quitar ${h.turno.toUpperCase()} de ${nombreDe(h.campamento_id, h.fecha)}`} onClick={() => borrar(h)}>Quitar</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
