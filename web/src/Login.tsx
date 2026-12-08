import { useState, type FormEvent } from 'react';
import { correoDe, supabase } from './supabase';

export function Login() {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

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
    <main className="portada">
      <div className="portada-texto">
        <p className="ceja"><span className="linea" /> MINISTERIO 180 GRADOS</p>
        <h1>Registro de<br /><em>campistas<span>.</span></em></h1>
        <p>Compañerismo AVANCE</p>
      </div>
      <form className="tarjeta login" onSubmit={entrar}>
        <h2>Iniciar sesión</h2>
        <div className="campo"><label htmlFor="usuario">Usuario</label>
          <input id="usuario" value={usuario} onChange={e => setUsuario(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="iglesia.general" /></div>
        <div className="campo"><label htmlFor="clave">Contraseña</label>
          <input id="clave" type="password" value={clave} onChange={e => setClave(e.target.value)} autoComplete="current-password" /></div>
        {error && <p className="resumen-errores" role="alert">{error}</p>}
        <button className="primario" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </main>
  );
}
