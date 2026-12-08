import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { agregarItem } from './reglas';

export function Campo({ id, etiqueta, error, ayuda, opcional, children }: {
  id: string; etiqueta: string; error?: string; ayuda?: ReactNode; opcional?: boolean; children: ReactNode;
}) {
  return (
    <div className={'campo' + (error ? ' con-error' : '')} data-campo={id}>
      <label htmlFor={id}>{etiqueta}{opcional && <span className="opcional"> (opcional)</span>}</label>
      {children}
      {ayuda && !error && <p className="ayuda">{ayuda}</p>}
      {error && <p className="error-campo" id={id + '-error'} role="alert">{error}</p>}
    </div>
  );
}

export function Texto({ id, valor, cambiar, error, ...resto }: {
  id: string; valor: string; cambiar: (v: string) => void; error?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'id'>) {
  return <input id={id} value={valor} onChange={e => cambiar(e.target.value)} aria-invalid={!!error}
    aria-describedby={error ? id + '-error' : undefined} {...resto} />;
}

/** Elección entre opciones con botones grandes (fáciles en el celular). */
export function Opciones<T extends string | boolean>({ id, etiqueta, valor, opciones, cambiar, error, deshabilitado }: {
  id: string; etiqueta: string; valor: T | null; opciones: { valor: T; texto: string }[];
  cambiar: (v: T) => void; error?: string; deshabilitado?: boolean;
}) {
  return (
    <fieldset className={'campo opciones' + (error ? ' con-error' : '')} data-campo={id} disabled={deshabilitado}>
      <legend>{etiqueta}</legend>
      <div className="botones-opcion">
        {opciones.map(o => (
          <label key={String(o.valor)} className={valor === o.valor ? 'elegida' : ''}>
            <input type="radio" name={id} id={`${id}-${o.valor}`} checked={valor === o.valor} onChange={() => cambiar(o.valor)} />
            {o.texto}
          </label>
        ))}
      </div>
      {error && <p className="error-campo" role="alert">{error}</p>}
    </fieldset>
  );
}

export const SI_NO = [{ valor: true, texto: 'Sí' }, { valor: false, texto: 'No' }];

/** Lista de ítems sueltos (actividades, medicamentos): se agregan uno por uno. */
export function ListaEditable({ id, etiqueta, items, cambiar, ejemplo, unidad, error, opcional, deshabilitado }: {
  id: string; etiqueta: string; items: string[]; cambiar: (items: string[]) => void; ejemplo: string;
  unidad: [string, string]; error?: string; opcional?: boolean; deshabilitado?: boolean;
}) {
  const [texto, setTexto] = useState('');
  const agregar = () => { cambiar(agregarItem(items, texto)); setTexto(''); };
  return (
    <Campo id={id} etiqueta={etiqueta} error={error} opcional={opcional}
      ayuda={items.length ? `${items.length} ${items.length === 1 ? unidad[0] : unidad[1]}` : `Escribe uno y presiona Agregar. Por ejemplo: ${ejemplo}.`}>
      {!deshabilitado && (
        <div className="agregar">
          <input id={id} value={texto} maxLength={80} onChange={e => setTexto(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } }} aria-invalid={!!error} />
          <button type="button" className="secundario" onClick={agregar} disabled={!texto.trim()}>Agregar</button>
        </div>
      )}
      {items.length > 0 && (
        <ul className="chips">
          {items.map(i => (
            <li key={i}>{i}{!deshabilitado && (
              <button type="button" aria-label={`Quitar ${i}`} onClick={() => cambiar(items.filter(x => x !== i))}>×</button>
            )}</li>
          ))}
        </ul>
      )}
    </Campo>
  );
}

export function IconoEnfermeria() {
  return (
    <svg className="icono-enfermeria" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" />
      <path d="M10 6h4v4h4v4h-4v4h-4v-4H6v-4h4z" />
    </svg>
  );
}
