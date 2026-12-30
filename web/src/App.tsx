import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { cargarCatalogo, cargarPerfil, type Catalogo } from './datos';
import { esAdmin, esEnfermeria, type Perfil } from './reglas';
import { Login } from './Login';
import { Lista } from './Lista';
import { Formulario } from './Formulario';
import { Grupal } from './Grupal';
import { Asistencia } from './Asistencia';
import { Finanzas } from './Finanzas';
import { RegistrarPago } from './Pagos';
import { Configuracion } from './Configuracion';
import { Advertencias, contarPendientes } from './Advertencias';
import { ListaEspera, contarEnEspera } from './ListaEspera';
import { Metas } from './Metas';
import { Atendidos } from './Atendidos';
import { RolEnfermeria } from './RolEnfermeria';
import { Logo180, Marca } from './Marca';

const ROLES = { iglesia_general: 'Iglesia', iglesia_campamento: 'Iglesia · campamento', admin: 'Admin 180', admin_config: 'Admin Configuración', enfermeria: 'Enfermería (solo lectura)', enfermeria_admin: 'Admin Enfermería', director: 'Director (solo lectura)' };

/** Ruta del hash: «#/finanzas?iglesia=3» → { ruta: '/finanzas', params }. */
function useRuta() {
  const leer = () => {
    const [ruta, consulta = ''] = (location.hash.slice(1) || '/').split('?');
    return { ruta: ruta || '/', params: new URLSearchParams(consulta), completa: location.hash };
  };
  const [estado, setEstado] = useState(leer);
  useEffect(() => {
    const cambio = () => { setEstado(leer()); window.scrollTo(0, 0); };
    addEventListener('hashchange', cambio);
    return () => removeEventListener('hashchange', cambio);
  }, []);
  return estado;
}
const ir = (ruta: string) => { location.hash = ruta; };
const numero = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null);

export function App() {
  const [sesion, setSesion] = useState<Session | null | undefined>(undefined);
  const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined);
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [falla, setFalla] = useState('');
  const { ruta, params, completa } = useRuta();
  const [pendientes, setPendientes] = useState<number | null>(null);
  const [enEspera, setEnEspera] = useState<number | null>(null);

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
  const recargarCatalogo = useCallback(() => cargarCatalogo().then(setCatalogo), []);
  // La inscripción se puede cerrar sola al llenarse el cupo: al navegar se vuelve a leer el estado de los campamentos.
  const catalogoListo = !!catalogo;
  useEffect(() => { if (catalogoListo) recargarCatalogo().catch(() => {}); }, [completa]);
  // Contador de advertencias pendientes en el menú (se actualiza al navegar).
  const esAdminPerfil = !!perfil && esAdmin(perfil.rol);
  const contar = useCallback(() => {
    contarPendientes().then(setPendientes).catch(() => {});
    contarEnEspera().then(setEnEspera).catch(() => {});
  }, []);
  useEffect(() => { if (esAdminPerfil) contar(); }, [esAdminPerfil, completa, contar]);
  useEffect(() => {
    if (!esAdminPerfil) return;
    const alVolver = () => { if (document.visibilityState === 'visible') contar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [esAdminPerfil, contar]);

  if (sesion === undefined) return null;
  if (!sesion) return <Login />;
  const salir = () => { supabase.auth.signOut(); ir('/'); };
  if (falla) return <Aviso texto={falla} salir={salir} />;
  if (perfil === null) return <Aviso texto="Tu usuario no tiene un acceso asignado o fue desactivado. Contacta a la coordinación." salir={salir} />;
  if (!perfil || !catalogo) return <p className="cargando">Cargando…</p>;

  const iglesia = catalogo.iglesias.find(i => i.id === perfil.iglesia_id)?.nombre;
  const campamento = catalogo.campamentos.find(c => c.id === perfil.campamento_id);
  const soloGrupal = !!campamento?.es_grupal;
  const alcance = [iglesia, campamento?.nombre].filter(Boolean).join(' · ') || 'Todas las iglesias';
  const admin = esAdmin(perfil.rol);
  const config = perfil.rol === 'admin_config';
  const pIglesia = numero(params.get('iglesia')), pCampamento = numero(params.get('campamento'));

  const enfermeria = esEnfermeria(perfil.rol);
  const director = perfil.rol === 'director';
  const verRol = (enfermeria || admin || director) && ruta === '/rol';
  // Pestaña aparte, sin menú: Finanzas y el calendario de Enfermería.
  const ampliada = (admin || verRol) && params.get('ampliada') === '1';
  const menu: [string, string][] = admin ? [
    ['/asistencia', 'Asistencia'], ['/', 'Campistas'], ['/advertencias', 'Advertencias'], ['/espera', 'Lista de espera'], ['/metas', 'Metas'],
    ['/finanzas', 'Finanzas'], ['/pago', 'Registrar pago'],
    ['/obreros', 'Obreros y pastores'], ['/rol', 'Enfermería'], ...(config ? [['/configuracion', 'Configuración'] as [string, string]] : []),
  ] : enfermeria ? [['/', 'Campistas'], ['/atendidos', 'Atendidos'], ['/rol', 'Rol de turnos']]
    : director ? [['/', soloGrupal ? 'Obreros y pastores' : 'Campistas'], ['/rol', 'Enfermería']] : [];
  const insignias: Record<string, number | null> = { '/advertencias': pendientes, '/espera': enEspera };
  const activo = (r: string) => r === '/' ? ruta === '/' || ruta === '/campistas' || ruta.startsWith('/registro') || ruta === '/nuevo' : ruta === r;

  let contenido;
  if (verRol) contenido = <RolEnfermeria catalogo={catalogo} editar={perfil.rol === 'enfermeria_admin' && !ampliada} soloCalendario={ampliada} soloCampamento={director ? perfil.campamento_id : null} />;
  else if (soloGrupal || ruta === '/obreros') contenido = <Grupal perfil={perfil} catalogo={catalogo} />;
  else if (ruta === '/nuevo') contenido = <Formulario key="nuevo" perfil={perfil} catalogo={catalogo} recargar={recargarCatalogo} alTerminar={() => ir('/')} />;
  else if (ruta.startsWith('/registro/')) contenido = <Formulario key={ruta} perfil={perfil} catalogo={catalogo} recargar={recargarCatalogo} registroId={ruta.slice(10)} alTerminar={() => history.length > 1 ? history.back() : ir('/')} />;
  else if (admin && ruta === '/asistencia') contenido = <Asistencia key={completa} catalogo={catalogo} iglesiaId={pIglesia} ir={ir} />;
  else if (admin && ruta === '/finanzas') contenido = <Finanzas key={completa} catalogo={catalogo} iglesiaId={pIglesia} ampliada={ampliada} ir={ir} />;
  else if (admin && ruta === '/advertencias') contenido = <Advertencias catalogo={catalogo} abrir={id => ir('/registro/' + id)} alCambiar={contar} />;
  else if (admin && ruta === '/espera') contenido = <ListaEspera catalogo={catalogo} abrir={id => ir('/registro/' + id)} alCambiar={contar} />;
  else if (admin && ruta === '/metas') contenido = <Metas catalogo={catalogo} />;
  else if (enfermeria && ruta === '/atendidos') contenido = <Atendidos catalogo={catalogo} abrir={id => ir('/registro/' + id)} />;
  else if (admin && ruta === '/pago') contenido = <RegistrarPago catalogo={catalogo} />;
  else if (config && ruta === '/configuracion') contenido = <Configuracion perfil={perfil} catalogo={catalogo} recargar={recargarCatalogo} />;
  else contenido = <Lista key={completa} perfil={perfil} catalogo={catalogo} abrir={id => ir('/registro/' + id)} nuevo={() => ir('/nuevo')}
    iglesiaInicial={pIglesia} campamentoInicial={pCampamento} />;

  return (
    <>
      <div className="fondo-app" aria-hidden="true"><Logo180 className="marca-agua" /></div>
      {!ampliada && (
        <header className="barra-superior isla">
          <Marca href="#/" />
          {menu.length > 0 && (
            <nav className={'menu' + (menu.length > 6 ? ' largo' : '')} aria-label={admin ? 'Panel de administración' : 'Menú'}>
              {menu.map(([r, t]) => (
                <a key={r} href={'#' + r} className={activo(r) ? 'activo' : ''} aria-current={activo(r) ? 'page' : undefined}>
                  {t}{!!insignias[r] && <span className="insignia" aria-label={`${insignias[r]} pendientes`}>{insignias[r]}</span>}
                </a>
              ))}
            </nav>
          )}
          <div className="usuario">
            <span><strong>{perfil.usuario}</strong><small>{ROLES[perfil.rol]} · {alcance}</small></span>
            <button className="isla-boton" onClick={salir}>Salir</button>
          </div>
        </header>
      )}
      <main className={'contenido' + (ampliada || verRol ? ' ampliada' : '')}>{contenido}</main>
    </>
  );
}

function Aviso({ texto, salir }: { texto: string; salir: () => void }) {
  return <main className="contenido"><section className="tarjeta angosta"><p>{texto}</p><div className="acciones"><button className="secundario" onClick={salir}>Salir</button></div></section></main>;
}
