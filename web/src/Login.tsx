import { useRef, useState, type FormEvent } from 'react';
import { correoDe, supabase } from './supabase';
import { Logo180, Marca } from './Marca';

const INSTAGRAM = 'https://www.instagram.com/180gradoscr/';
const FACEBOOK = 'https://www.facebook.com/share/1JZgfWhrH4/';

const Llave = () => (
  <svg className="icono" viewBox="0 0 24 24" aria-hidden="true"><circle cx="7.5" cy="8.5" r="4.5" /><path d="m10.8 11.7 8.7 8.8M15.5 16.5l2-2M17.7 18.7l2-2" /></svg>
);
const Ojo = ({ abierto }: { abierto: boolean }) => (
  <svg className="icono" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" />
    {!abierto && <path d="M4 20 20 4" />}
  </svg>
);

/** Portada: presentación de los campamentos y acceso para iglesias y administración. */
export function Login() {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [verClave, setVerClave] = useState(false);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const acceso = useRef<HTMLElement>(null);
  const campoUsuario = useRef<HTMLInputElement>(null);

  // El enrutador usa el hash, así que se baja al formulario con desplazamiento, no con un enlace #ancla.
  function irAlAcceso() {
    acceso.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    campoUsuario.current?.focus({ preventScroll: true });
  }

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^[a-z0-9._-]{3,60}$/i.test(usuario.trim()) || !clave) return setError('Escribe tu usuario y tu contraseña.');
    setOcupado(true);
    const { error } = await supabase.auth.signInWithPassword({ email: correoDe(usuario), password: clave.trim() });
    setOcupado(false);
    if (error) setError(error.status === 400 ? 'Usuario o contraseña incorrectos.' : error.status === 429
      ? 'Demasiados intentos. Espera unos minutos.' : 'No se pudo iniciar sesión. Revisa tu conexión.');
  }

  return (
    <div className="inicio">
      <header className="isla isla-portada">
        <Marca />
        <button className="isla-boton" onClick={irAlAcceso}>Ingresar</button>
      </header>

      <section className="heroe">
        <div className="heroe-difuso" aria-hidden="true" />
        <div className="heroe-lienzo">
          <h1 className="solo-lectores">Campamentos 180 · Sígueme (Lucas 5:27-28)</h1>
          <p className="heroe-lema">Dale un giro a tu vida.</p>
          {/* Enlaces colocados sobre los íconos que trae el arte de la temporada. */}
          <nav className="redes" aria-label="Redes sociales">
            <a className="red red-instagram" href={INSTAGRAM} target="_blank" rel="noopener noreferrer" aria-label="Instagram @180gradoscr" title="Instagram @180gradoscr" />
            <a className="red red-facebook" href={FACEBOOK} target="_blank" rel="noopener noreferrer" aria-label="Facebook 180 Grados" title="Facebook 180 Grados" />
          </nav>
        </div>
      </section>

      <section className="acceso" ref={acceso}>
        <div className="acceso-texto">
          <p className="ceja"><span className="linea" />Campamentos 180</p>
          <h2>Registro de <em>campistas.</em></h2>
          <p>Inscripción de campistas y líderes por campamento.</p>
        </div>
        <form className="tarjeta-acceso" onSubmit={entrar} noValidate>
          <div className="tarjeta-acceso-titulo">
            <span className="mosaico"><Llave /></span>
            <div><h3>Iniciar sesión</h3><p>Ingresa con el usuario y la contraseña de tu iglesia o grupo.</p></div>
          </div>
          <div className="campo"><label htmlFor="usuario">Usuario</label>
            <input id="usuario" ref={campoUsuario} value={usuario} onChange={e => setUsuario(e.target.value)} autoComplete="username"
              autoCapitalize="none" spellCheck={false} placeholder="iglesia.general" /></div>
          <div className="campo"><label htmlFor="clave">Contraseña</label>
            <div className="con-boton">
              <input id="clave" type={verClave ? 'text' : 'password'} value={clave} onChange={e => setClave(e.target.value)}
                autoComplete="current-password" placeholder="Escribe tu clave" />
              <button type="button" className="ver-clave" onClick={() => setVerClave(v => !v)} aria-pressed={verClave}
                title={verClave ? 'Ocultar' : 'Mostrar'} aria-label={verClave ? 'Ocultar la clave' : 'Mostrar la clave'}><Ojo abierto={!verClave} /></button>
            </div></div>
          {error && <p className="resumen-errores" role="alert">{error}</p>}
          <button className="primario acento" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
        </form>
      </section>

      <footer className="pie">
        <Logo180 className="pie-180" titulo="Campamentos 180" />
        <span className="pie-separador" />
        <span className="logo-avance" role="img" aria-label="Compañerismo AVANCE" />
      </footer>
    </div>
  );
}
