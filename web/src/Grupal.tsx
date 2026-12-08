import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from './supabase';
import { esAdmin, mensajeError, type Perfil } from './reglas';
import type { Catalogo } from './datos';

/** Obreros y pastores: solo se registra iglesia y cantidad. */
export function Grupal({ perfil, catalogo }: { perfil: Perfil; catalogo: Catalogo }) {
  const grupales = catalogo.campamentos.filter(c => c.es_grupal && c.activo);
  const [iglesia, setIglesia] = useState<number | null>(perfil.iglesia_id);
  const [campamento, setCampamento] = useState<number | null>(perfil.campamento_id ?? grupales[0]?.id ?? null);
  const [cantidad, setCantidad] = useState('');
  const [guardada, setGuardada] = useState<number | null>(null);
  const [mensaje, setMensaje] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    setMensaje(''); setGuardada(null); setCantidad('');
    if (iglesia == null || campamento == null) return;
    supabase.from('registros_grupales').select('cantidad').eq('iglesia_id', iglesia).eq('campamento_id', campamento).maybeSingle()
      .then(({ data }) => { if (data) { setGuardada(data.cantidad); setCantidad(String(data.cantidad)); } });
  }, [iglesia, campamento]);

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
    setGuardada(n); setMensaje('Cantidad guardada.');
  }

  const nombreCampamento = catalogo.campamentos.find(c => c.id === campamento)?.nombre ?? 'Obreros y pastores';
  return (
    <form className="formulario tarjeta angosta" onSubmit={guardar}>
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
    </form>
  );
}
