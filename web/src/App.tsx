import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { cargarCatalogo, cargarPerfil, type Catalogo } from './datos';
import { esAdmin, type Perfil } from './reglas';
import { Login } from './Login';
import { Lista } from './Lista';
import { Formulario } from './Formulario';
import { Grupal } from './Grupal';

const ROLES = { iglesia_general: 'Iglesia', iglesia_campamento: 'Iglesia · campamento', admin: 'Admin 180', admin_config: 'Admin Configuración', enfermeria: 'Enfermería (solo lectura)' };

function useRuta() {
  const [ruta, setRuta] = useState(location.hash.slice(1) || '/');
  useEffect(() => {
    const cambio = () => { setRuta(location.hash.slice(1) || '/'); window.scrollTo(0, 0); };
    addEventListener('hashchange', cambio);
    return () => removeEventListener('hashchange', cambio);
  }, []);
  return ruta;
}
const ir = (ruta: string) => { location.hash = ruta; };

export function App() {
  const [sesion, setSesion] = useState<Session | null | undefined>(undefined);
  const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined);
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [falla, setFalla] = useState('');
  const ruta = useRuta();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSesion(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSesion(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = sesion?.user.id;
  useEffect(() => {
    setPerfil(undefined); setCatalogo(null); setFalla('');
    if (!userId) return;
    Promise.all([cargarPerfil(userId), cargarCatalogo()])
      .then(([p, c]) => { setPerfil(p); setCatalogo(c); })
      .catch(() => setFalla('No se pudo cargar la información. Revisa tu conexión y recarga la página.'));
  }, [userId]);

  if (sesion === undefined) return null;
  if (!sesion) return <Login />;
  const salir = () => { supabase.auth.signOut(); ir('/'); };
  if (falla) return <Aviso texto={falla} salir={salir} />;
  if (perfil === null) return <Aviso texto="Tu usuario no tiene un acceso asignado. Contacta a la coordinación." salir={salir} />;
  if (!perfil || !catalogo) return <p className="cargando">Cargando…</p>;

  const iglesia = catalogo.iglesias.find(i => i.id === perfil.iglesia_id)?.nombre;
  const campamento = catalogo.campamentos.find(c => c.id === perfil.campamento_id);
  const soloGrupal = !!campamento?.es_grupal;
  const alcance = [iglesia, campamento?.nombre].filter(Boolean).join(' · ') || 'Todas las iglesias';

  let contenido;
  if (soloGrupal || ruta === '/obreros') contenido = <Grupal perfil={perfil} catalogo={catalogo} />;
  else if (ruta === '/nuevo') contenido = <Formulario key="nuevo" perfil={perfil} catalogo={catalogo} alTerminar={() => ir('/')} />;
  else if (ruta.startsWith('/registro/')) contenido = <Formulario key={ruta} perfil={perfil} catalogo={catalogo} registroId={ruta.slice(10)} alTerminar={() => ir('/')} />;
  else contenido = <Lista perfil={perfil} catalogo={catalogo} abrir={id => ir('/registro/' + id)} nuevo={() => ir('/nuevo')} />;

  return (
    <>
      <header className="barra-superior">
        <a className="marca" href="#/"><img src="/logo.png" alt="180 grados" /><span>Registro de campistas</span></a>
        {esAdmin(perfil.rol) && (
          <nav className="menu">
            <a href="#/" className={ruta !== '/obreros' ? 'activo' : ''}>Registros</a>
            <a href="#/obreros" className={ruta === '/obreros' ? 'activo' : ''}>Obreros y pastores</a>
          </nav>
        )}
        <div className="usuario">
          <span><strong>{perfil.usuario}</strong><small>{ROLES[perfil.rol]} · {alcance}</small></span>
          <button className="secundario" onClick={salir}>Salir</button>
        </div>
      </header>
      <main className="contenido">{contenido}</main>
    </>
  );
}

function Aviso({ texto, salir }: { texto: string; salir: () => void }) {
  return <main className="contenido"><section className="tarjeta angosta"><p>{texto}</p><div className="acciones"><button className="secundario" onClick={salir}>Salir</button></div></section></main>;
}
