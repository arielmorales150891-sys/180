import { useEffect, useRef, useState, type DragEvent } from 'react';
import { ACEPTA, CLASES, enlace, esImagen, revisarArchivo, tamano, type Clase } from './documentos';

/** Lo que el formulario sabe de cada documento: el guardado, uno nuevo por subir, o la orden de quitarlo. */
export interface EstadoDoc { actual: string | null; nuevo: File | null; quitar: boolean }
export const docVacio = (actual: string | null = null): EstadoDoc => ({ actual, nuevo: null, quitar: false });

const VIGENCIA = 600; // segundos que dura el enlace temporal

export function Documento({ clase, estado, cambiar, soloLectura, advertir }: {
  clase: Clase; estado: EstadoDoc; cambiar: (e: EstadoDoc) => void; soloLectura: boolean; advertir: boolean;
}) {
  const { titulo } = CLASES[clase];
  const entrada = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [arrastrando, setArrastrando] = useState(false);
  const [firmado, setFirmado] = useState<{ url: string; hasta: number } | null>(null);
  const [vistaNuevo, setVistaNuevo] = useState<string | null>(null);
  const id = `doc-${clase}`;

  // Enlace temporal del documento guardado (para la miniatura y el botón Ver).
  useEffect(() => {
    setFirmado(null);
    if (!estado.actual) return;
    let vigente = true;
    enlace(estado.actual, VIGENCIA).then(url => vigente && setFirmado({ url, hasta: Date.now() + (VIGENCIA - 30) * 1000 })).catch(() => {});
    return () => { vigente = false; };
  }, [estado.actual]);

  useEffect(() => {
    if (!estado.nuevo || !esImagen(estado.nuevo.type)) return setVistaNuevo(null);
    const url = URL.createObjectURL(estado.nuevo);
    setVistaNuevo(url);
    return () => URL.revokeObjectURL(url);
  }, [estado.nuevo]);

  function elegir(archivo: File | undefined) {
    if (!archivo) return;
    const problema = revisarArchivo(archivo);
    setError(problema ?? '');
    if (!problema) cambiar({ ...estado, nuevo: archivo, quitar: false });
    if (entrada.current) entrada.current.value = '';
  }

  async function ver() {
    if (!estado.actual) return;
    if (firmado && Date.now() < firmado.hasta) return void window.open(firmado.url, '_blank', 'noopener');
    const ventana = window.open('about:blank', '_blank');
    try {
      const url = await enlace(estado.actual, VIGENCIA);
      setFirmado({ url, hasta: Date.now() + (VIGENCIA - 30) * 1000 });
      if (ventana) ventana.location.href = url; else window.open(url, '_blank', 'noopener');
    } catch {
      ventana?.close();
      setError('No se pudo abrir el documento. Revisa tu conexión.');
    }
  }

  const soltar = (ev: DragEvent) => { ev.preventDefault(); setArrastrando(false); if (!soloLectura) elegir(ev.dataTransfer.files[0]); };
  const guardado = estado.actual && !estado.quitar;
  const falta = !estado.nuevo && !guardado;

  return (
    <div className={'documento' + (falta && advertir ? ' falta' : '')} data-campo={id}>
      <div className="documento-cabeza">
        <span className="etiqueta" id={id + '-titulo'}>{titulo}</span>
        {estado.nuevo ? <span className="estado-doc nuevo">Se subirá al guardar</span>
          : estado.quitar ? <span className="estado-doc quitar">Se quitará al guardar</span>
          : guardado ? <span className="estado-doc listo">✓ Adjunto</span>
          : advertir ? <span className="estado-doc falta">Falta</span> : null}
      </div>

      {estado.nuevo ? (
        <div className="doc-archivo">
          {vistaNuevo ? <img src={vistaNuevo} alt={`Vista previa: ${titulo}`} /> : <span className="doc-icono" aria-hidden>{extensionVisible(estado.nuevo.name)}</span>}
          <div className="doc-datos"><strong>{estado.nuevo.name}</strong><span>{tamano(estado.nuevo.size)}</span></div>
          <button type="button" className="secundario" onClick={() => cambiar({ ...estado, nuevo: null })}>Quitar</button>
        </div>
      ) : guardado ? (
        <div className="doc-archivo">
          {esImagen(estado.actual!) && firmado ? <img src={firmado.url} alt={titulo} /> : <span className="doc-icono" aria-hidden>{extensionVisible(estado.actual!)}</span>}
          <div className="doc-datos"><strong>{titulo}</strong><span>Enlace privado y temporal</span></div>
          <div className="doc-botones">
            <button type="button" className="secundario" onClick={ver}>Ver</button>
            {!soloLectura && <>
              <button type="button" className="secundario" onClick={() => entrada.current?.click()}>Reemplazar</button>
              <button type="button" className="secundario" onClick={() => cambiar({ ...estado, quitar: true })}>Quitar</button>
            </>}
          </div>
        </div>
      ) : soloLectura ? (
        <p className="ayuda">No se ha adjuntado.</p>
      ) : (
        <label htmlFor={id} className={'zona-subida' + (arrastrando ? ' arrastrando' : '')}
          onDragOver={ev => { ev.preventDefault(); setArrastrando(true); }} onDragLeave={() => setArrastrando(false)} onDrop={soltar}>
          <span className="zona-titulo">📎 Tomar foto o elegir archivo</span>
          <span className="ayuda">Foto, PDF o Word · máximo 10 MB</span>
        </label>
      )}

      {!soloLectura && (
        <input ref={entrada} id={id} type="file" accept={ACEPTA} className="oculto" aria-labelledby={id + '-titulo'}
          onChange={ev => elegir(ev.target.files?.[0])} />
      )}
      {estado.quitar && !estado.nuevo && <button type="button" className="enlace" onClick={() => cambiar({ ...estado, quitar: false })}>Deshacer</button>}
      {error && <p className="error-campo" role="alert">{error}</p>}
    </div>
  );
}

function extensionVisible(nombre: string) {
  return (/\.([a-z0-9]{1,5})$/i.exec(nombre)?.[1] ?? 'doc').toUpperCase();
}
