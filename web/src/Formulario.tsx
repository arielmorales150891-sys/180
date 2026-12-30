import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { supabase } from './supabase';
import { Campo, IconoEnfermeria, ListaEditable, Opciones, SI_NO, Texto } from './controles';
import {
  aFila, campamentosElegibles, camposVisibles, colones, correccionCerrada, costo, desdeFila, DUENOS_TELEFONO, edadEn, esAdmin, esEnfermeria, fechaISO, fechaReferencia, inscripcionCerrada,
  OTRA_PERSONA, fichaVacia, fueraDeRango, mensajeError, puedeEliminar, puedeEscribir, tiposDisponibles, validar,
  type Campamento, type Estado, type Ficha, type Fila, type Perfil, type Tipo,
} from './reglas';
import { cargarCupos, type Catalogo, type Cupo } from './datos';
import { Documento, docVacio, type EstadoDoc } from './Adjunto';
import { borrar, CLASES, mensajeSubida, subir, type Clase, type Columna } from './documentos';
import { compartirArchivo, fichaPng } from './fichaImagen';
import { NotasEnfermeria, notaVacia, type Nota } from './NotasEnfermeria';

const fechaLarga = (iso: string) => { const [a, m, d] = iso.split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${a}`; };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const TIPOS: Record<Tipo, string> = { campista: 'Campista', lider: 'Líder', staff: 'Staff' };

interface Guardado { id: string; codigo: string; estado: Estado; avisoDocs?: string }
type Docs = Record<Clase, EstadoDoc>;
const docsVacios = (): Docs => ({ permiso: docVacio(), cedula: docVacio(), cedula2: docVacio() });
const DOCS: Clase[] = ['permiso', 'cedula', 'cedula2'];
interface Original { actualizado_en: string; creado_en: string; codigo: string; estado: Estado; revisado_en: string | null; campamento_id: number }

export function Formulario({ perfil, catalogo, recargar, registroId, alTerminar }: {
  perfil: Perfil; catalogo: Catalogo; recargar: () => Promise<void>; registroId?: string; alTerminar: () => void;
}) {
  const [ficha, setFicha] = useState<Ficha>(() => {
    const f = fichaVacia(perfil);
    const elegibles = campamentosElegibles(perfil, catalogo.campamentos).filter(c => !c.es_grupal);
    if (elegibles.length === 1) f.campamento_id = elegibles[0].id;
    return f;
  });
  const [original, setOriginal] = useState<Original | null>(null);
  const [cargando, setCargando] = useState(!!registroId);
  const [intentado, setIntentado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [falla, setFalla] = useState('');
  const [guardado, setGuardado] = useState<Guardado | null>(null);
  const [docs, setDocs] = useState<Docs>(docsVacios);
  const [paso, setPaso] = useState('');
  const [nota, setNota] = useState<Nota>(notaVacia);
  const [verSegunda, setSegundaCedula] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);
  const [cupos, setCupos] = useState<Cupo[]>([]);
  const actualizarCupos = () => cargarCupos().then(setCupos).catch(() => {});
  useEffect(() => { actualizarCupos(); }, []);
  // Inscripción cerrada: las iglesias solo corrigen datos (sin eliminar ni cambiar de campamento) hasta el día de inicio.
  const campamentoGuardado = catalogo.campamentos.find(c => c.id === original?.campamento_id);
  const cerrado = correccionCerrada(perfil.rol, campamentoGuardado);
  const soloCorregir = !cerrado && inscripcionCerrada(perfil.rol, campamentoGuardado);
  const soloLectura = !puedeEscribir(perfil.rol) || cerrado;

  useEffect(() => {
    if (!registroId) return;
    supabase.from('registros').select('*').eq('id', registroId).single().then(({ data, error }) => {
      if (error || !data) setFalla('No se encontró el registro o no tienes acceso a él.');
      else {
        setFicha(desdeFila(data as Fila));
        setOriginal({ actualizado_en: data.actualizado_en, creado_en: data.creado_en, codigo: data.codigo, estado: data.estado, revisado_en: data.revisado_en, campamento_id: data.campamento_id });
        setDocs({ permiso: docVacio(data.permiso_path), cedula: docVacio(data.cedula_foto_path), cedula2: docVacio(data.cedula_foto2_path) });
      }
      setCargando(false);
    });
  }, [registroId]);

  const cambiar = <K extends keyof Ficha>(k: K) => (v: Ficha[K]) => setFicha(f => ({ ...f, [k]: v }));
  const campamento = catalogo.campamentos.find(c => c.id === ficha.campamento_id);
  const referencia = fechaReferencia(campamento, original?.creado_en);
  const nacimiento = fechaISO(ficha.dia, ficha.mes, ficha.anio);
  const edad = nacimiento ? edadEn(nacimiento, referencia) : null;
  const ver = camposVisibles(ficha.tipo, edad);
  const errores = useMemo(() => validar(ficha, campamento, referencia), [ficha, campamento, referencia]);
  const e = intentado ? errores : {};
  const tipos = tiposDisponibles(perfil.rol, campamento);
  const precio = costo(catalogo.costos, ficha.campamento_id, ficha.tipo);
  const advertenciaEdad = fueraDeRango(edad, ficha.tipo, campamento);
  const campamentos = campamentosElegibles(perfil, catalogo.campamentos).filter(c => !c.es_grupal);
  const cerradoElegido = !cerrado && !soloCorregir && inscripcionCerrada(perfil.rol, campamento);
  const cupo = cupos.find(c => c.campamento_id === ficha.campamento_id);
  // El cupo se revisa al entrar al campamento (registro nuevo o cambio de campamento); Staff no ocupa cupo.
  const entraAlCampamento = !original || original.campamento_id !== ficha.campamento_id;
  const cupoLleno = entraAlCampamento && ficha.tipo !== 'staff' && cupo?.disponibles === 0;
  const iglesiaFija = !esAdmin(perfil.rol);
  const anioActual = Number(referencia.slice(0, 4));
  const anios = Array.from({ length: 86 }, (_, i) => String(anioActual - 3 - i));

  // Si cambia el campamento y el tipo ya no aplica, se limpia.
  useEffect(() => {
    if (ficha.tipo && !tipos.includes(ficha.tipo) && !(original && ficha.tipo === 'staff')) setFicha(f => ({ ...f, tipo: null }));
  }, [ficha.campamento_id]);

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    setIntentado(true);
    setFalla('');
    if (cerradoElegido) return setFalla(`La inscripción de ${campamento?.nombre} está cerrada. Ya no se pueden agregar registros.`);
    if (Object.keys(errores).length) {
      const primero = formulario.current?.querySelector('.con-error input, .con-error select, .con-error textarea') as HTMLElement | null;
      primero?.focus();
      primero?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    setGuardando(true);
    setPaso('Guardando…');
    const fila = aFila(ficha, edad);
    const campos = 'id,codigo,estado,actualizado_en';
    const consulta = registroId && original
      ? supabase.from('registros').update(fila).eq('id', registroId).eq('actualizado_en', original.actualizado_en).select(campos)
      : supabase.from('registros').insert(fila).select(campos);
    const { data, error } = await consulta;
    // Este registro (o el de otra persona) pudo ocupar el último cupo y cerrar la inscripción.
    actualizarCupos();
    recargar().catch(() => {});
    if (error || !data?.length) {
      setGuardando(false);
      return setFalla(error ? mensajeError(error) : 'Otra persona modificó este registro mientras lo editabas. Vuelve a abrirlo para ver los cambios.');
    }
    const fila0 = data[0] as Guardado & { actualizado_en: string };
    const avisoDocs = await guardarDocumentos(fila0.id, fila0.actualizado_en, n => setPaso(n));
    setGuardando(false);
    setPaso('');
    setGuardado({ ...fila0, avisoDocs });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Sube los documentos nuevos, enlaza las rutas al registro y borra los que se reemplazaron o quitaron.
   *  Devuelve un aviso si algo no se pudo hacer (el registro ya quedó guardado). */
  async function guardarDocumentos(id: string, actualizadoEn: string, avisar: (t: string) => void): Promise<string | undefined> {
    const cambios: Partial<Record<Columna, string | null>> = {};
    const subidos: string[] = [], viejos: string[] = [], fallas: string[] = [];
    for (const clase of DOCS) {
      const d = docs[clase];
      if (d.nuevo) {
        avisar(`Subiendo ${CLASES[clase].titulo.toLowerCase()}…`);
        try {
          const ruta = await subir(id, clase, d.nuevo);
          subidos.push(ruta);
          cambios[CLASES[clase].columna] = ruta;
          if (d.actual) viejos.push(d.actual);
        } catch (err) {
          fallas.push(`${CLASES[clase].titulo}: ${mensajeSubida(err)}`);
        }
      } else if (d.quitar && d.actual) {
        cambios[CLASES[clase].columna] = null;
        viejos.push(d.actual);
      }
    }
    if (Object.keys(cambios).length) {
      const { data, error } = await supabase.from('registros').update(cambios).eq('id', id).eq('actualizado_en', actualizadoEn).select('id');
      if (error || !data?.length) {
        await borrar(subidos).catch(() => {});
        return 'El registro se guardó, pero los documentos no se pudieron enlazar. Ábrelo de nuevo y vuelve a adjuntarlos.';
      }
      await borrar(viejos).catch(() => {}); // si falla, quedan archivos sueltos sin enlace, que nadie ve en la app
      setDocs(ds => {
        const n = { ...ds };
        for (const c of DOCS) if (CLASES[c].columna in cambios) n[c] = docVacio(cambios[CLASES[c].columna] ?? null);
        return n;
      });
    }
    if (fallas.length) return `El registro se guardó, pero no se pudo subir: ${fallas.join('; ')}. Ábrelo de nuevo para intentarlo otra vez.`;
  }

  /** Solo administración: acepta la advertencia de edad o decide sobre la lista de espera, sin tocar los demás datos. */
  async function cambiarEstado(estado: Estado = 'aprobado') {
    if (!registroId || !original) return;
    if (estado === 'rechazado' && !window.confirm('¿No aceptar a esta persona en el campamento? La iglesia lo verá como «No aceptado».')) return;
    setFalla('');
    const { data, error } = await supabase.from('registros').update({ estado })
      .eq('id', registroId).eq('actualizado_en', original.actualizado_en).select('actualizado_en,estado,revisado_en');
    if (error) return setFalla(mensajeError(error));
    if (!data?.length) return setFalla('Otra persona modificó este registro mientras lo veías. Vuelve a abrirlo.');
    setOriginal(o => o && { ...o, ...data[0] });
  }

  async function eliminar() {
    if (!registroId || !window.confirm('¿Eliminar este registro y sus documentos? Esta acción no se puede deshacer.')) return;
    // Si la inscripción se cerró a mano mientras tanto, la base no dejaría eliminar: se revisa antes de tocar los archivos.
    const { data: camp, error: sinEstado } = await supabase.from('campamentos').select('inscripcion_abierta,cerrada_por_cupo,fecha_inicio').eq('id', original!.campamento_id).single();
    if (sinEstado) return setFalla(mensajeError(sinEstado));
    if (!puedeEliminar(perfil.rol, camp as Campamento)) { recargar().catch(() => {}); return setFalla('La inscripción de este campamento está cerrada. Ya no se pueden eliminar registros.'); }
    // Primero los archivos: después de borrar el registro, nadie tendría permiso sobre ellos.
    try { await borrar(DOCS.map(c => docs[c].actual)); }
    catch { return setFalla('No se pudieron borrar los documentos del registro. Intenta de nuevo.'); }
    const { error } = await supabase.from('registros').delete().eq('id', registroId);
    if (error) setFalla(mensajeError(error)); else alTerminar();
  }

  if (cargando) return <p className="cargando">Cargando registro…</p>;

  if (guardado) return (
    <section className="tarjeta resultado" aria-live="polite">
      <p className="sello">Registro guardado</p>
      <h2>{ficha.nombre} {ficha.apellido} {ficha.segundo_apellido}</h2>
      <p className="codigo">ID de registro <strong>{guardado.codigo}</strong></p>
      {guardado.avisoDocs && <p className="resumen-errores" role="alert">{guardado.avisoDocs}</p>}
      {guardado.estado === 'en_espera' && (
        <p className="aviso-espera">⚠ El campamento llegó a su cupo. El registro quedó <strong>en lista de espera</strong>: la administración decidirá si entra.</p>
      )}
      {guardado.estado === 'pendiente_revision' && (
        <p className="aviso-edad">La edad no corresponde al campamento elegido. El registro quedó <strong>pendiente de revisión</strong> hasta que la administración lo acepte.</p>
      )}
      {!registroId && cerradoElegido && (
        <p className="aviso-cerrado">🔒 La inscripción de {campamento?.nombre} está cerrada{cupo?.disponibles === 0 ? ': se llenó el cupo' : ''}. Ya no se pueden agregar más registros.</p>
      )}
      <div className="acciones">
        {!registroId && !(cerradoElegido && perfil.rol === 'iglesia_campamento') && <button className="primario" onClick={() => { setGuardado(null); setIntentado(false); setDocs(docsVacios()); setSegundaCedula(false); setFicha({ ...fichaVacia(perfil), iglesia_id: ficha.iglesia_id, campamento_id: ficha.campamento_id }); }}>Registrar otra persona</button>}
        <button className="secundario" onClick={alTerminar}>Volver a la lista</button>
      </div>
    </section>
  );

  const nombreIglesia = catalogo.iglesias.find(i => i.id === ficha.iglesia_id)?.nombre;
  const enfermeria = esEnfermeria(perfil.rol);
  const sinCosto = enfermeria || perfil.rol === 'director';
  const admin = esAdmin(perfil.rol);

  async function exportarFicha() {
    const siNo = (v: boolean | null, detalle = '') => v === null ? '' : v ? detalle || 'Sí' : 'No';
    const contacto = (n: string, t: string) => [n, t].filter(Boolean).join(' · ');
    const telDe = ficha.telefono_de === OTRA_PERSONA ? ficha.telefono_de_otro
      : ficha.telefono_de === 'Propio' ? (ficha.tipo === 'campista' ? 'Del campista' : 'Propio') : ficha.telefono_de;
    const nombre = [ficha.nombre, ficha.apellido, ficha.segundo_apellido].filter(Boolean).join(' ');
    const genero = ficha.genero === 'hombre' ? 'Hombre' : ficha.genero === 'mujer' ? 'Mujer' : '';
    const filasEncargado: [string, string][] = [
      ...(ver.encargado || ficha.encargado_nombre.trim() ? [['Encargado legal', ficha.encargado_nombre] as [string, string]] : []),
      ...(ver.cedula ? [['Cédula', ficha.cedula] as [string, string]] : [])];
    try {
      const blob = await fichaPng({
        nombre, codigo: original?.codigo ?? '', tipo: ficha.tipo ? TIPOS[ficha.tipo] : '', campamento: campamento?.nombre ?? '', iglesia: nombreIglesia ?? '',
        secciones: [
          { titulo: 'Datos personales', filas: [
            ['Edad', edad !== null ? `${edad} años` : ''], ['Nacimiento', nacimiento ? fechaLarga(nacimiento) : ''], ['Género', genero],
            ['Teléfono', [ficha.telefono, telDe && `(${telDe})`].filter(Boolean).join(' ')], ...filasEncargado] },
          { titulo: 'Salud', filas: [
            ['Padecimientos', siNo(ficha.padecimientos, ficha.padecimientos_detalle)],
            ['Alergias', siNo(ficha.alergias, ficha.alergias_detalle.join(', '))],
            ['Límites', ficha.limites_actividades.join(', ') || 'Ninguno']] },
          { titulo: 'Emergencias', filas: [
            ['Contacto 1', contacto(ficha.emergencia1_nombre, ficha.emergencia1_telefono)],
            ...(ficha.emergencia2_nombre ? [['Contacto 2', contacto(ficha.emergencia2_nombre, ficha.emergencia2_telefono)] as [string, string]] : []),
            ['Autoriza traslado', siNo(ficha.autoriza_traslado)]] },
          ...(nota.texto.trim() ? [{ titulo: 'Notas de Enfermería', filas: [['', nota.texto.trim()] as [string, string]] }] : []),
        ],
      });
      await compartirArchivo(blob, `Ficha ${original?.codigo ?? nombre}.png`, `Ficha de ${nombre}`);
    } catch { setFalla('No se pudo crear la imagen de la ficha.'); }
  }
  const cantidadErrores = Object.keys(errores).length;
  // El 2.º archivo de la cédula aparece cuando ya hay uno, o si se pidió agregarlo.
  const segundaCedula = verSegunda || !!docs.cedula2.actual || !!docs.cedula2.nuevo;

  return (
    <form ref={formulario} className="formulario" onSubmit={guardar} noValidate>
      <header className="encabezado-form">
        <div>
          <p className="sello">{registroId ? `Registro ${original?.codigo ?? ''}` : 'Nuevo registro'}</p>
          <div className="titulo-con-accion">
            <h2>{registroId ? `${ficha.nombre} ${ficha.apellido}` : 'Inscribir a una persona'}</h2>
            {enfermeria && registroId && <button type="button" className="primario naranja chico" onClick={exportarFicha}>Exportar imagen</button>}
          </div>
        </div>
        {precio !== null && !sinCosto && <p className="costo">Costo <strong>{colones(precio)}</strong></p>}
      </header>
      {cerrado && (
        <p className="aviso-cerrado">🔒 La inscripción de <strong>{campamentoGuardado?.nombre}</strong> está cerrada. El registro se puede ver, pero ya no se puede modificar.</p>
      )}
      {soloCorregir && campamentoGuardado?.fecha_inicio && (
        <p className="aviso-cerrado">La inscripción de <strong>{campamentoGuardado.nombre}</strong> está cerrada, pero puedes corregir los datos de este registro hasta el {fechaLarga(campamentoGuardado.fecha_inicio)}, inicio del campamento.{campamentoGuardado.cerrada_por_cupo ? ' Se llenó el cupo: si alguien no va, elimínalo para liberar su lugar.' : ''}</p>
      )}
      {original?.estado === 'en_espera' && (
        <div className="aviso-espera con-accion">
          <p>⏳ Este registro está <strong>en lista de espera</strong>: el campamento llegó a su cupo.
            {admin ? ' Decide si entra al campamento.' : ' La administración decidirá si entra.'}</p>
          {admin && <div className="acciones-aviso">
            <button type="button" className="primario chico" onClick={() => cambiarEstado('aprobado')}>Aceptar en el campamento</button>
            <button type="button" className="secundario chico" onClick={() => cambiarEstado('rechazado')}>No aceptar</button>
          </div>}
        </div>
      )}
      {original?.estado === 'rechazado' && (
        <div className="aviso-espera rechazado con-accion">
          <p>✕ La administración <strong>no aceptó</strong> este registro en el campamento.</p>
          {admin && <button type="button" className="secundario chico" onClick={() => cambiarEstado('aprobado')}>Aceptar en el campamento</button>}
        </div>
      )}
      {original?.estado === 'pendiente_revision' && (
        <div className="aviso-edad con-accion">
          <p>⚠ Este registro está <strong>pendiente de revisión</strong>: la edad no corresponde al campamento.
            {!esAdmin(perfil.rol) && ' Solo la administración puede aceptarlo.'}</p>
          {esAdmin(perfil.rol) && <button type="button" className="primario chico" onClick={() => cambiarEstado('aprobado')}>Aceptar edad</button>}
        </div>
      )}
      {original?.estado === 'aprobado' && original.revisado_en && advertenciaEdad && (
        <p className="aviso-aceptado">✓ La administración aceptó la edad fuera de rango.</p>
      )}

      <fieldset className="seccion" disabled={soloLectura}>
        <legend>Inscripción</legend>
        <div className="rejilla">
          {iglesiaFija ? (
            <div className="campo"><span className="etiqueta">Iglesia</span><p className="fijo">{nombreIglesia}</p></div>
          ) : (
            <Campo id="iglesia_id" etiqueta="Iglesia" error={e.iglesia_id}>
              <select id="iglesia_id" value={ficha.iglesia_id ?? ''} onChange={ev => cambiar('iglesia_id')(ev.target.value ? Number(ev.target.value) : null)}>
                <option value="">Elige…</option>
                {catalogo.iglesias.filter(i => i.activa).map(i => <option key={i.id} value={i.id}>{i.nombre}</option>)}
              </select>
            </Campo>
          )}
          {perfil.rol === 'iglesia_campamento' || soloCorregir ? (
            <div className="campo"><span className="etiqueta">Campamento</span><p className="fijo">{campamento?.nombre}</p></div>
          ) : (
            <Campo id="campamento_id" etiqueta="Campamento" error={e.campamento_id}>
              <select id="campamento_id" value={ficha.campamento_id ?? ''} onChange={ev => cambiar('campamento_id')(ev.target.value ? Number(ev.target.value) : null)}>
                <option value="">Elige…</option>
                {campamentos.map(c => <option key={c.id} value={c.id} disabled={inscripcionCerrada(perfil.rol, c) && c.id !== original?.campamento_id}>
                  {c.nombre}{inscripcionCerrada(perfil.rol, c) ? ' (inscripción cerrada)' : ''}</option>)}
              </select>
            </Campo>
          )}
        </div>
        {cerradoElegido && <p className="aviso-cerrado">🔒 La inscripción de {campamento?.nombre} está cerrada. Ya no se pueden agregar registros.</p>}
        {!soloLectura && !cerradoElegido && cupo?.cupo != null && (
          <p className={'cupo-info' + (cupoLleno ? ' lleno' : '')} role="status">
            {cupoLleno
              ? admin ? <>⚠ <strong>Cupo lleno</strong> en {campamento?.nombre} ({cupo.cupo}). La administración puede registrar igual.</>
                : <>⚠ <strong>Cupo lleno</strong> en {campamento?.nombre}. Si guardas, el registro quedará <strong>en lista de espera</strong> hasta que la administración decida.</>
              : <>Cupo disponible en {campamento?.nombre}: <strong>{cupo.disponibles}</strong> de {cupo.cupo}.</>}
          </p>
        )}
        <Opciones id="tipo" etiqueta="Tipo de registro" valor={ficha.tipo} cambiar={cambiar('tipo')} error={e.tipo}
          opciones={(ficha.tipo === 'staff' && !tipos.includes('staff') ? [...tipos, 'staff' as Tipo] : tipos).map(t => ({ valor: t, texto: TIPOS[t] }))} />
      </fieldset>

      <fieldset className="seccion" disabled={soloLectura}>
        <legend>Datos personales</legend>
        <div className="rejilla tres">
          <Campo id="nombre" etiqueta="Nombre" error={e.nombre}><Texto id="nombre" valor={ficha.nombre} cambiar={cambiar('nombre')} error={e.nombre} maxLength={60} autoComplete="off" /></Campo>
          <Campo id="apellido" etiqueta="Apellido" error={e.apellido}><Texto id="apellido" valor={ficha.apellido} cambiar={cambiar('apellido')} error={e.apellido} maxLength={60} autoComplete="off" /></Campo>
          <Campo id="segundo_apellido" etiqueta="Segundo apellido" error={e.segundo_apellido}><Texto id="segundo_apellido" valor={ficha.segundo_apellido} cambiar={cambiar('segundo_apellido')} error={e.segundo_apellido} maxLength={60} autoComplete="off" /></Campo>
        </div>
        <div className="rejilla">
          <Campo id="telefono" etiqueta="Teléfono" error={e.telefono}><Texto id="telefono" valor={ficha.telefono} cambiar={cambiar('telefono')} error={e.telefono} inputMode="tel" maxLength={20} placeholder="8888-8888" /></Campo>
          <Opciones id="genero" etiqueta="Género" valor={ficha.genero} cambiar={cambiar('genero')} error={e.genero}
            opciones={[{ valor: 'hombre', texto: 'Hombre' }, { valor: 'mujer', texto: 'Mujer' }]} />
        </div>
        <fieldset className={'campo fecha' + (e.fecha ? ' con-error' : '')} data-campo="fecha">
          <legend>Fecha de nacimiento</legend>
          <div className="fecha-partes">
            <label><span>Día</span>
              <select id="dia" value={ficha.dia} onChange={ev => cambiar('dia')(ev.target.value)} aria-invalid={!!e.fecha}>
                <option value="">—</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={String(i + 1)}>{i + 1}</option>)}
              </select></label>
            <label><span>Mes</span>
              <select id="mes" value={ficha.mes} onChange={ev => cambiar('mes')(ev.target.value)} aria-invalid={!!e.fecha}>
                <option value="">—</option>{MESES.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
              </select></label>
            <label><span>Año</span>
              <select id="anio" value={ficha.anio} onChange={ev => cambiar('anio')(ev.target.value)} aria-invalid={!!e.fecha}>
                <option value="">—</option>{anios.map(a => <option key={a}>{a}</option>)}
              </select></label>
            <p className={'edad' + (advertenciaEdad ? ' fuera' : '')} aria-live="polite">
              {edad !== null ? <>Edad: <strong>{edad} {edad === 1 ? 'año' : 'años'}</strong></> : 'Edad: —'}
            </p>
          </div>
          {e.fecha && <p className="error-campo" role="alert">{e.fecha}</p>}
          {campamento?.fecha_inicio && <p className="ayuda">Edad calculada al {fechaLarga(campamento.fecha_inicio)}, inicio del campamento.</p>}
          {advertenciaEdad && (
            <p className="aviso-edad">⚠ {edad} años no corresponde a {campamento?.nombre}. Puedes guardar el registro, pero quedará <strong>pendiente de revisión</strong> hasta que la administración lo acepte.</p>
          )}
        </fieldset>
        {ver.telefonoDe && (
          <div className="telefono-de">
            <Opciones id="telefono_de" etiqueta="¿De quién es el teléfono que anotaste arriba?" valor={ficha.telefono_de || null} cambiar={cambiar('telefono_de')}
              error={e.telefono_de} opciones={DUENOS_TELEFONO.map(d => ({ valor: d as string, texto: d === 'Propio' ? `Del ${ficha.tipo === 'lider' ? 'líder' : 'campista'}` : d }))} />
            {ficha.telefono_de === OTRA_PERSONA && (
              <Campo id="telefono_de_otro" etiqueta="¿De quién es?" error={e.telefono_de_otro}>
                <Texto id="telefono_de_otro" valor={ficha.telefono_de_otro} cambiar={cambiar('telefono_de_otro')} error={e.telefono_de_otro} maxLength={60}
                  autoComplete="off" placeholder="Abuela, tía, hermano…" />
              </Campo>
            )}
          </div>
        )}
      </fieldset>

      {ver.cedula && (
        <fieldset className="seccion" disabled={soloLectura}>
          <legend>{ver.encargado ? 'Padre, madre o encargado legal' : 'Identificación'}</legend>
          <div className="rejilla">
            {ver.encargado && (
              <Campo id="encargado_nombre" etiqueta="Nombre completo" error={e.encargado_nombre}>
                <Texto id="encargado_nombre" valor={ficha.encargado_nombre} cambiar={cambiar('encargado_nombre')} error={e.encargado_nombre} maxLength={120} autoComplete="off" />
              </Campo>
            )}
            <Campo id="cedula" etiqueta={ver.cedulaDelEncargado ? 'Cédula del encargado legal' : 'Cédula del campista'} error={e.cedula}
              ayuda={ver.cedulaDelEncargado ? 'Al ser menor de edad, va la cédula del padre, madre o encargado.' : undefined}>
              <Texto id="cedula" valor={ficha.cedula} cambiar={cambiar('cedula')} error={e.cedula} maxLength={25} autoComplete="off" placeholder="1-2345-6789" />
            </Campo>
          </div>
        </fieldset>
      )}

      <fieldset className="seccion salud" disabled={soloLectura}>
        <legend><IconoEnfermeria /> Salud</legend>
        <Opciones id="padecimientos" etiqueta="¿Tiene padecimientos?" valor={ficha.padecimientos} cambiar={cambiar('padecimientos')} error={e.padecimientos} opciones={SI_NO} />
        {ficha.padecimientos && (
          <Campo id="padecimientos_detalle" etiqueta="Detalle de padecimientos" error={e.padecimientos_detalle}>
            <textarea id="padecimientos_detalle" value={ficha.padecimientos_detalle} maxLength={1000} rows={3}
              onChange={ev => cambiar('padecimientos_detalle')(ev.target.value)} aria-invalid={!!e.padecimientos_detalle} />
          </Campo>
        )}
        <Opciones id="alergias" etiqueta="¿Tiene alergias a medicamentos?" valor={ficha.alergias} cambiar={cambiar('alergias')} error={e.alergias} opciones={SI_NO} />
        {ficha.alergias && (
          <ListaEditable id="alergias_detalle" etiqueta="Medicamentos a los que es alérgico" items={ficha.alergias_detalle}
            cambiar={cambiar('alergias_detalle')} ejemplo="penicilina, sulfas" unidad={['medicamento', 'medicamentos']} error={e.alergias_detalle} deshabilitado={soloLectura} />
        )}
        <ListaEditable id="limites_actividades" etiqueta="Límite en actividades" opcional items={ficha.limites_actividades}
          cambiar={cambiar('limites_actividades')} ejemplo="correr, nadar" unidad={['actividad', 'actividades']} error={e.limites_actividades} deshabilitado={soloLectura} />
      </fieldset>

      {enfermeria && registroId && <NotasEnfermeria registroId={registroId} nota={nota} cambiar={setNota} />}

      <fieldset className="seccion" disabled={soloLectura}>
        <legend>Contactos de emergencia</legend>
        <div className="rejilla">
          <Campo id="emergencia1_nombre" etiqueta="Contacto 1: nombre" error={e.emergencia1_nombre}><Texto id="emergencia1_nombre" valor={ficha.emergencia1_nombre} cambiar={cambiar('emergencia1_nombre')} error={e.emergencia1_nombre} maxLength={120} autoComplete="off" /></Campo>
          <Campo id="emergencia1_telefono" etiqueta="Contacto 1: teléfono" error={e.emergencia1_telefono}><Texto id="emergencia1_telefono" valor={ficha.emergencia1_telefono} cambiar={cambiar('emergencia1_telefono')} error={e.emergencia1_telefono} inputMode="tel" maxLength={20} /></Campo>
          <Campo id="emergencia2_nombre" etiqueta="Contacto 2: nombre" opcional error={e.emergencia2_nombre}><Texto id="emergencia2_nombre" valor={ficha.emergencia2_nombre} cambiar={cambiar('emergencia2_nombre')} error={e.emergencia2_nombre} maxLength={120} autoComplete="off" /></Campo>
          <Campo id="emergencia2_telefono" etiqueta="Contacto 2: teléfono" opcional error={e.emergencia2_telefono}><Texto id="emergencia2_telefono" valor={ficha.emergencia2_telefono} cambiar={cambiar('emergencia2_telefono')} error={e.emergencia2_telefono} inputMode="tel" maxLength={20} /></Campo>
        </div>
      </fieldset>

      <fieldset className="seccion" disabled={soloLectura}>
        <legend>{ver.retiro ? 'Traslado y retiro' : 'Traslado'}</legend>
        <Opciones id="autoriza_traslado" etiqueta="¿Autoriza el traslado?" valor={ficha.autoriza_traslado} cambiar={cambiar('autoriza_traslado')} error={e.autoriza_traslado} opciones={SI_NO} />
        {ver.retiro && (
          <>
            <p className="ayuda">Personas autorizadas para retirar al menor del campamento.</p>
            <div className="rejilla">
              <Campo id="retiro1_nombre" etiqueta="Retiro 1: nombre" error={e.retiro1_nombre}><Texto id="retiro1_nombre" valor={ficha.retiro1_nombre} cambiar={cambiar('retiro1_nombre')} error={e.retiro1_nombre} maxLength={120} autoComplete="off" /></Campo>
              <Campo id="retiro1_telefono" etiqueta="Retiro 1: teléfono" error={e.retiro1_telefono}><Texto id="retiro1_telefono" valor={ficha.retiro1_telefono} cambiar={cambiar('retiro1_telefono')} error={e.retiro1_telefono} inputMode="tel" maxLength={20} /></Campo>
              <Campo id="retiro2_nombre" etiqueta="Retiro 2: nombre" opcional error={e.retiro2_nombre}><Texto id="retiro2_nombre" valor={ficha.retiro2_nombre} cambiar={cambiar('retiro2_nombre')} error={e.retiro2_nombre} maxLength={120} autoComplete="off" /></Campo>
              <Campo id="retiro2_telefono" etiqueta="Retiro 2: teléfono" opcional error={e.retiro2_telefono}><Texto id="retiro2_telefono" valor={ficha.retiro2_telefono} cambiar={cambiar('retiro2_telefono')} error={e.retiro2_telefono} inputMode="tel" maxLength={20} /></Campo>
            </div>
          </>
        )}
      </fieldset>

      {(ficha.tipo === 'campista' || docs.permiso.actual || docs.cedula.actual || docs.cedula2.actual) && (
        <section className="seccion documentos" aria-labelledby="titulo-documentos">
          <h3 className="leyenda" id="titulo-documentos">Documentos</h3>
          {ficha.tipo === 'campista' && !soloLectura && (
            <p className="ayuda">Puedes guardar sin ellos, pero el registro quedará marcado hasta que se adjunten. Se guardan en un espacio privado.</p>
          )}
          <div className="rejilla">
            {DOCS.filter(c => c !== 'cedula2' || segundaCedula).map(c => <Documento key={c} clase={c} estado={docs[c]} soloLectura={soloLectura}
              advertir={ficha.tipo === 'campista' && !CLASES[c].opcional} cambiar={d => setDocs(ds => ({ ...ds, [c]: d }))} />)}
          </div>
          {!soloLectura && !segundaCedula && (docs.cedula.actual || docs.cedula.nuevo) && (
            <button type="button" className="enlace" onClick={() => setSegundaCedula(true)}>+ Agregar otro archivo de la cédula (por ejemplo, el reverso)</button>
          )}
          <p className="ayuda">Foto de cédula: hasta 2 archivos (foto, PDF o Word).</p>
        </section>
      )}

      {intentado && cantidadErrores > 0 && (
        <p className="resumen-errores" role="alert">Faltan o hay que corregir {cantidadErrores} {cantidadErrores === 1 ? 'dato' : 'datos'}. Están marcados en rojo.</p>
      )}
      {falla && <p className="resumen-errores" role="alert">{falla}</p>}
      <div className="acciones barra">
        {!soloLectura && <button className="primario" type="submit" disabled={guardando || cerradoElegido}>
          {guardando ? paso || 'Guardando…' : registroId ? 'Guardar cambios' : cupoLleno && !admin ? 'Guardar en lista de espera' : 'Guardar registro'}</button>}
        <button className="secundario" type="button" onClick={alTerminar}>{soloLectura ? 'Volver' : 'Cancelar'}</button>
        {registroId && !soloLectura && puedeEliminar(perfil.rol, campamentoGuardado) && <button className="peligro" type="button" onClick={eliminar}>Eliminar</button>}
      </div>
    </form>
  );
}
