import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from './supabase';
import { esAdmin, inscripcionCerrada, mensajeError, puedeEscribir, type Perfil } from './reglas';
import type { Catalogo } from './datos';

interface Guardado { id: string; iglesia_id: number; cantidad: number; actualizado_en: string }
const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-CR', { day: 'numeric', month: 'short', year: 'numeric' });

/** Obreros y pastores: solo se registra iglesia y cantidad; los registros guardados se pueden editar o eliminar. */
export function Grupal({ perfil, catalogo }: { perfil: Perfil; catalogo: Catalogo }) {
  const grupales = catalogo.campamentos.filter(c => c.es_grupal && c.activo);
  const [iglesia, setIglesia] = useState<number | null>(perfil.iglesia_id);
  const [campamento, setCampamento] = useState<number | null>(perfil.campamento_id ?? grupales[0]?.id ?? null);
  const [cantidad, setCantidad] = useState('');
  const [guardada, setGuardada] = useState<number | null>(null);
  const [mensaje, setMensaje] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [lista, setLista] = useState<Guardado[] | null>(null);
  const [version, setVersion] = useState(0);
  const recargar = () => setVersion(v => v + 1);
  const formulario = useRef<HTMLFormElement>(null);

  // Todos los registros de cantidad de este campamento que la cuenta puede ver (la base filtra por iglesia).
  useEffect(() => {
    if (campamento == null) return;
    supabase.from('registros_grupales').select('id,iglesia_id,cantidad,actualizado_en').eq('campamento_id', campamento)
      .then(({ data }) => setLista((data ?? []) as Guardado[]));
  }, [campamento, version]);

  useEffect(() => {
    setMensaje(''); setGuardada(null); setCantidad('');
    if (iglesia == null || campamento == null) return;
    supabase.from('registros_grupales').select('cantidad').eq('iglesia_id', iglesia).eq('campamento_id', campamento).maybeSingle()
      .then(({ data }) => { if (data) { setGuardada(data.cantidad); setCantidad(String(data.cantidad)); } });
  }, [iglesia, campamento]);

  function editar(g: Guardado) {
    setIglesia(g.iglesia_id); setCantidad(String(g.cantidad)); setGuardada(g.cantidad); setMensaje('');
    formulario.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.getElementById('g-cantidad')?.focus({ preventScroll: true });
  }

  async function eliminar(g: Guardado) {
    const nombre = catalogo.iglesias.find(i => i.id === g.iglesia_id)?.nombre ?? 'esta iglesia';
    if (!window.confirm(`¿Eliminar el registro de ${g.cantidad} ${g.cantidad === 1 ? 'persona' : 'personas'} de ${nombre}? Esta acción no se puede deshacer.`)) return;
    const { error } = await supabase.from('registros_grupales').delete().eq('id', g.id);
    if (error) return setMensaje(mensajeError(error));
    if (g.iglesia_id === iglesia) { setGuardada(null); setCantidad(''); }
    setMensaje(`Registro de ${nombre} eliminado.`);
    recargar();
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault();
    const n = Number(cantidad);
    if (iglesia == null || campamento == null) return setMensaje('Elige la iglesia.');
    if (!/^\d{1,4}$/.test(cantidad)) return setMensaje('Escribe una cantidad entre 0 y 9999.');
    setOcupado(true);
    const { error } = await supabase.from('registros_grupales')
      .upsert({ iglesia_id: iglesia, campamento_id: campamento, cantidad: n }, { onConflict: 'iglesia_id,campamento_id' });
    setOcupado(false);
    if (error) return setMensaje(mensajeError(error));
    setGuardada(n); setMensaje('Cantidad guardada.'); recargar();
  }

  const campamentoElegido = catalogo.campamentos.find(c => c.id === campamento);
  const nombreCampamento = campamentoElegido?.nombre ?? 'Obreros y pastores';
  // Director: solo consulta. Iglesias: no modifican si la inscripción está cerrada.
  const cerrada = inscripcionCerrada(perfil.rol, campamentoElegido);
  const soloVer = !puedeEscribir(perfil.rol) || cerrada;
  const orden = [...(lista ?? [])].sort((a, b) => (catalogo.iglesias.find(i => i.id === a.iglesia_id)?.nombre ?? '').localeCompare(catalogo.iglesias.find(i => i.id === b.iglesia_id)?.nombre ?? '', 'es'));
  return (
    <>
    {cerrada && <p className="aviso-cerrado tarjeta angosta">🔒 La inscripción de {nombreCampamento} está cerrada. Ya no se pueden agregar ni modificar cantidades.</p>}
    {!soloVer && <form ref={formulario} className="formulario tarjeta angosta" onSubmit={guardar}>
      <header className="encabezado-form"><div><p className="sello">Registro por cantidad</p><h2>{nombreCampamento}</h2></div><p className="costo">Costo <strong>₡0</strong></p></header>
      <p className="ayuda">Para este campamento no se registra a cada persona: solo la iglesia y cuántos asistirán.</p>
      {esAdmin(perfil.rol) ? (
        <div className="campo"><label htmlFor="g-iglesia">Iglesia</label>
          <select id="g-iglesia" value={iglesia ?? ''} onChange={e => setIglesia(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Elige…</option>{catalogo.iglesias.filter(i => i.activa).map(i => <option key={i.id} value={i.id}>{i.nombre}</option>)}
          </select></div>
      ) : (
        <div className="campo"><span className="etiqueta">Iglesia</span><p className="fijo">{catalogo.iglesias.find(i => i.id === iglesia)?.nombre}</p></div>
      )}
      {esAdmin(perfil.rol) && grupales.length > 1 && (
        <div className="campo"><label htmlFor="g-campamento">Campamento</label>
          <select id="g-campamento" value={campamento ?? ''} onChange={e => setCampamento(Number(e.target.value))}>
            {grupales.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select></div>
      )}
      <div className="campo"><label htmlFor="g-cantidad">Cantidad</label>
        <input id="g-cantidad" inputMode="numeric" value={cantidad} maxLength={4} onChange={e => setCantidad(e.target.value.replace(/\D/g, ''))} />
        {guardada !== null && <p className="ayuda">Guardado actualmente: {guardada}</p>}
      </div>
      {mensaje && <p className={mensaje === 'Cantidad guardada.' ? 'exito' : 'resumen-errores'} role="status">{mensaje}</p>}
      <div className="acciones"><button className="primario" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar cantidad'}</button></div>
    </form>}

    <section className="tarjeta angosta registros-guardados" aria-labelledby="titulo-guardados">
      <h3 id="titulo-guardados">Registros guardados{lista ? ` (${lista.length})` : ''}</h3>
      {lista && lista.length === 0 && <p className="ayuda">Todavía no hay cantidades registradas.</p>}
      {orden.length > 0 && (
        <ul className="guardados">
          {orden.map(g => (
            <li key={g.id} className={g.iglesia_id === iglesia ? 'actual' : ''}>
              <div className="guardado-datos">
                <strong>{catalogo.iglesias.find(i => i.id === g.iglesia_id)?.nombre}</strong>
                <span className="ayuda">{g.cantidad} {g.cantidad === 1 ? 'persona' : 'personas'} · actualizado el {fecha(g.actualizado_en)}</span>
              </div>
              {!soloVer && <div className="guardado-acciones">
                <button type="button" className="secundario chico" onClick={() => editar(g)}>Editar</button>
                <button type="button" className="peligro chico sin-margen" onClick={() => eliminar(g)}
                  aria-label={`Eliminar el registro de ${catalogo.iglesias.find(i => i.id === g.iglesia_id)?.nombre}`}>Eliminar</button>
              </div>}
            </li>
          ))}
        </ul>
      )}
    </section>
    </>
  );
}
