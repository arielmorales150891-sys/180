import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { IconoEnfermeria } from './controles';

export interface Nota { texto: string; guardada: string; actualizadoEn: string | null }
export const notaVacia: Nota = { texto: '', guardada: '', actualizadoEn: null };
const MAXIMO = 4000;

const cuando = (iso: string) => new Date(iso).toLocaleString('es-CR', { dateStyle: 'long', timeStyle: 'short' });

/** Historial médico que solo Enfermería ve y edita (la base no se lo muestra a nadie más). */
export function NotasEnfermeria({ registroId, nota, cambiar }: { registroId: string; nota: Nota; cambiar: (n: Nota) => void }) {
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'guardando'>('cargando');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('notas_enfermeria').select('nota,actualizado_en').eq('registro_id', registroId).maybeSingle().then(({ data, error }) => {
      if (error) setError('No se pudieron cargar las notas de Enfermería.');
      else cambiar(data ? { texto: data.nota, guardada: data.nota, actualizadoEn: data.actualizado_en } : notaVacia);
      setEstado('listo');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registroId]);

  const pendiente = nota.texto.trim() !== nota.guardada;

  async function guardar() {
    setEstado('guardando'); setError(''); setMensaje('');
    const texto = nota.texto.trim();
    if (!texto) {
      const { error } = await supabase.from('notas_enfermeria').delete().eq('registro_id', registroId);
      if (error) setError('No se pudo borrar la nota. Revisa tu conexión.');
      else { cambiar(notaVacia); setMensaje('Nota borrada.'); }
    } else {
      const { data, error } = await supabase.from('notas_enfermeria').upsert({ registro_id: registroId, nota: texto })
        .select('nota,actualizado_en').single();
      if (error || !data) setError('No se pudo guardar la nota. Revisa tu conexión.');
      else { cambiar({ texto: data.nota, guardada: data.nota, actualizadoEn: data.actualizado_en }); setMensaje('Nota guardada.'); }
    }
    setEstado('listo');
  }

  return (
    <section className="seccion notas-enfermeria" aria-labelledby="titulo-notas">
      <h3 className="leyenda" id="titulo-notas"><IconoEnfermeria /> Notas de Enfermería</h3>
      <p className="ayuda">Historial médico durante el campamento: atenciones, medicamentos dados, observaciones. Solo Enfermería ve y edita estas notas.</p>
      <textarea id="nota_enfermeria" aria-label="Notas de Enfermería" rows={5} maxLength={MAXIMO} disabled={estado === 'cargando'}
        placeholder={estado === 'cargando' ? 'Cargando…' : 'Ej.: Sábado 10:00, dolor de cabeza, se dio acetaminofén 500 mg.'}
        value={nota.texto} onChange={ev => { cambiar({ ...nota, texto: ev.target.value }); setMensaje(''); }} />
      <div className="notas-pie">
        <button type="button" className="primario chico" onClick={guardar} disabled={estado !== 'listo' || !pendiente}>
          {estado === 'guardando' ? 'Guardando…' : 'Guardar nota'}</button>
        <span className="ayuda" role="status">
          {error ? <span className="peligro-texto">{error}</span>
            : pendiente ? 'Hay cambios sin guardar.'
            : mensaje || (nota.actualizadoEn ? `Actualizada el ${cuando(nota.actualizadoEn)}` : '')}
        </span>
        <span className="ayuda contador-nota">{nota.texto.length}/{MAXIMO}</span>
      </div>
    </section>
  );
}
