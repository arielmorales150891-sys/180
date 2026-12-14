import { useEffect, useRef, useState, type FormEvent } from 'react';
import { correoDe, supabase } from './supabase';
import { Logo180, Marca } from './Marca';

const INSTAGRAM = 'https://www.instagram.com/180gradoscr/';
const FACEBOOK = 'https://www.facebook.com/share/1JZgfWhrH4/';

const Ojo = ({ abierto }: { abierto: boolean }) => (
  <svg className="icono" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" />
    {!abierto && <path d="M4 20 20 4" />}
  </svg>
);

const Descarga = () => (
  <svg className="icono" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14" /></svg>
);

/** Portada: presentación de los campamentos y acceso para iglesias y administración. */
export function Login() {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [verClave, setVerClave] = useState(false);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const campoUsuario = useRef<HTMLInputElement>(null);
  const campoClave = useRef<HTMLInputElement>(null);
  const tarjeta = useRef<HTMLDivElement>(null);
  const botonIngresar = useRef<HTMLButtonElement>(null);

  function cerrar() { setAbierto(false); setError(''); botonIngresar.current?.focus(); }

  // Al abrir el acceso se enfoca el usuario; mientras está abierto no se desplaza la portada.
  useEffect(() => {
    if (!abierto) return;
    campoUsuario.current?.focus();
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = antes; };
  }, [abierto]);

  // Escape y Tab se escuchan en todo el documento: al enviar el formulario el botón se desactiva y el foco se pierde.
  useEffect(() => {
    if (!abierto) return;
    const alt = (e: KeyboardEvent) => teclas(e);
    document.addEventListener('keydown', alt);
    return () => document.removeEventListener('keydown', alt);
  });

  function teclas(e: KeyboardEvent) {
    if (e.key === 'Escape') return cerrar();
    if (e.key !== 'Tab') return;
    // El foco se queda dentro de la tarjeta.
    const items = tarjeta.current?.querySelectorAll<HTMLElement>('button, input, a[href]');
    if (!items?.length) return;
    const primero = items[0], ultimo = items[items.length - 1];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  }

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^[a-z0-9._-]{3,60}$/i.test(usuario.trim()) || !clave) return setError('Escribe tu usuario y tu contraseña.');
    setOcupado(true);
    const { error } = await supabase.auth.signInWithPassword({ email: correoDe(usuario), password: clave.trim() });
    setOcupado(false);
    if (error) campoClave.current?.focus();
    if (error) setError(error.status === 400 ? 'Usuario o contraseña incorrectos.' : error.status === 429
      ? 'Demasiados intentos. Espera unos minutos.' : 'No se pudo iniciar sesión. Revisa tu conexión.');
  }

  return (
    <div className="inicio">
      <header className="isla isla-portada">
        <Marca />
        <button ref={botonIngresar} className="isla-boton" onClick={() => setAbierto(true)} aria-haspopup="dialog">Ingresar</button>
      </header>

      <section className="heroe">
        <div className="heroe-difuso" aria-hidden="true" />
        <div className="heroe-lienzo">
          <h1 className="solo-lectores">Campamentos 180 · Sígueme (Lucas 5:27-28)</h1>
          <p className="heroe-lema">Dale un giro a tu vida.</p>
          <div className="heroe-registro">
            <p className="heroe-ceja"><span className="linea" />Campamentos 180</p>
            <h2>Registro de <em>campistas.</em></h2>
            <p className="heroe-detalle">Inscripción de campistas y líderes por campamento.</p>
            <div className="permisos" role="group" aria-label="Descargar el permiso para firmar">
              <a className="permiso" href="permisos/autorizacion-menores-de-edad.pdf" download="Autorizacion menores de edad - Campamentos 180.pdf">
                <Descarga /><span><small>Permiso</small>Menores de edad</span></a>
              <a className="permiso" href="permisos/autorizacion-mayores-de-edad.pdf" download="Autorizacion mayores de edad - Campamentos 180.pdf">
                <Descarga /><span><small>Permiso</small>Mayores de edad</span></a>
            </div>
          </div>
          {/* Enlaces colocados sobre los íconos que trae el arte de la temporada. */}
          <nav className="redes" aria-label="Redes sociales">
            <a className="red red-instagram" href={INSTAGRAM} target="_blank" rel="noopener noreferrer" aria-label="Instagram @180gradoscr" title="Instagram @180gradoscr" />
            <a className="red red-facebook" href={FACEBOOK} target="_blank" rel="noopener noreferrer" aria-label="Facebook 180 Grados" title="Facebook 180 Grados" />
          </nav>
        </div>
      </section>

      {abierto && (
        <div className="acceso-velo" onMouseDown={e => { if (e.target === e.currentTarget) cerrar(); }}>
          <div className="tarjeta-vidrio" ref={tarjeta} role="dialog" aria-modal="true" aria-labelledby="titulo-acceso">
            <button type="button" className="vidrio-cerrar" onClick={cerrar} aria-label="Cerrar">
              <svg className="icono" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
            <Logo180 className="vidrio-logo" />
            <h2 id="titulo-acceso">Iniciar sesión</h2>
            <form onSubmit={entrar} noValidate>
              <div className="campo"><label htmlFor="usuario">Usuario</label>
                <input id="usuario" ref={campoUsuario} value={usuario} onChange={e => setUsuario(e.target.value)} autoComplete="username"
                  autoCapitalize="none" spellCheck={false} placeholder="iglesia.general" /></div>
              <div className="campo"><label htmlFor="clave">Contraseña</label>
                <div className="con-boton">
                  <input id="clave" ref={campoClave} type={verClave ? 'text' : 'password'} value={clave} onChange={e => setClave(e.target.value)}
                    autoComplete="current-password" placeholder="Escribe tu clave" />
                  <button type="button" className="ver-clave" onClick={() => setVerClave(v => !v)} aria-pressed={verClave}
                    title={verClave ? 'Ocultar' : 'Mostrar'} aria-label={verClave ? 'Ocultar la clave' : 'Mostrar la clave'}><Ojo abierto={!verClave} /></button>
                </div></div>
              {error && <p className="vidrio-error" role="alert">{error}</p>}
              <button className="primario acento" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
            </form>
          </div>
        </div>
      )}

      <footer className="pie">
        <Logo180 className="pie-180" titulo="Campamentos 180" />
        <span className="pie-separador" />
        <span className="logo-avance" role="img" aria-label="Compañerismo AVANCE" />
      </footer>
    </div>
  );
}
