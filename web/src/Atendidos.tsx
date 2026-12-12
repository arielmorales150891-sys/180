import { Fragment, useEffect, useMemo, useState } from 'react';
import { supabase } from './supabase';
import type { Catalogo } from './datos';
import type { Tipo } from './reglas';
import { fechaCorta } from './resumen';

// Enfermería: personas con notas de Enfermería (atendidas), por campamento y dentro por iglesia.
// Solo Enfermería ve las notas; la base de datos no se las muestra a nadie más.

interface Atendido {
  registro_id: string; nota: string; actualizado_en: string;
  registros: { codigo: string; nombre: string; apellido: string; segundo_apellido: string; tipo: Tipo; edad: number; iglesia_id: number; campamento_id: number } | null;
}
const TIPOS: Record<Tipo, string> = { campista: 'Campista', lider: 'Líder', staff: 'Staff' };
const normal = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function Atendidos({ catalogo, abrir }: { catalogo: Catalogo; abrir: (id: string) => void }) {
  const [filas, setFilas] = useState<Atendido[] | null>(null);
  const [error, setError] = useState('');
  const [campamento, setCampamento] = useState<number | 'todos'>('todos');
  const [busqueda, setBusqueda] = useState('');

  useEffect(() => {
    supabase.from('notas_enfermeria')
      .select('registro_id,nota,actualizado_en,registros(codigo,nombre,apellido,segundo_apellido,tipo,edad,iglesia_id,campamento_id)')
      .order('actualizado_en', { ascending: false })
      .then(({ data, error }) => error ? setError('No se pudieron cargar las atenciones.') : setFilas((data as unknown as Atendido[]).filter(f => f.registros)));
  }, []);

  const nombreIglesia = (id: number) => catalogo.iglesias.find(i => i.id === id)?.nombre ?? '—';
  const porCampamento = useMemo(() => {
    const q = normal(busqueda.trim());
    const lista = (filas ?? []).filter(f => !q || normal(`${f.registros!.nombre} ${f.registros!.apellido} ${f.registros!.segundo_apellido} ${f.registros!.codigo}`).includes(q));
    return catalogo.campamentos
      .map(c => {
        const deCamp = lista.filter(f => f.registros!.campamento_id === c.id);
        const iglesias = [...new Set(deCamp.map(f => f.registros!.iglesia_id))]
          .map(id => ({ id, nombre: nombreIglesia(id), personas: deCamp.filter(f => f.registros!.iglesia_id === id)
            .sort((a, b) => a.registros!.apellido.localeCompare(b.registros!.apellido, 'es')) }))
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
        return { campamento: c, total: deCamp.length, iglesias };
      })
      .filter(g => g.total > 0);
  }, [filas, busqueda, catalogo]);
  const visibles = porCampamento.filter(g => campamento === 'todos' || g.campamento.id === campamento);
  const total = (filas ?? []).length;

  return (
    <section className="panel atendidos">
      <div className="lista-encabezado"><h2>Atendidos por Enfermería</h2></div>
      <p className="ayuda">Campistas, líderes y Staff con notas de Enfermería, por campamento y luego por iglesia. Abre a una persona para ver o editar su nota.</p>
      {error && <p className="resumen-errores" role="alert">{error}</p>}
      {!filas && !error && <p className="cargando">Cargando…</p>}
      {filas && (
        <>
          <ul className="cupos-resumen" aria-label="Atendidos por campamento">
            <li className={campamento === 'todos' ? 'elegido' : ''}><button className="enlace" onClick={() => setCampamento('todos')}><strong>Todos</strong><span>{total} {total === 1 ? 'atendido' : 'atendidos'}</span></button></li>
            {porCampamento.map(g => (
              <li key={g.campamento.id} className={campamento === g.campamento.id ? 'elegido' : ''}>
                <button className="enlace" onClick={() => setCampamento(g.campamento.id)}><strong>{g.campamento.nombre}</strong><span>{g.total} {g.total === 1 ? 'atendido' : 'atendidos'}</span></button>
              </li>
            ))}
          </ul>
          <div className="filtros">
            <input type="search" placeholder="Buscar por nombre o ID" aria-label="Buscar" value={busqueda} onChange={e => setBusqueda(e.target.value)} />
          </div>
          {!visibles.length && <p className="vacio">{total ? 'No hay atendidos con estos filtros.' : 'Todavía no hay notas de Enfermería.'}</p>}
          {visibles.map(g => (
            <section key={g.campamento.id} className="tarjeta grupo-atendidos" aria-labelledby={`atendidos-${g.campamento.id}`}>
              <h3 id={`atendidos-${g.campamento.id}`}>{g.campamento.nombre} <span className="contador">{g.total}</span></h3>
              {g.iglesias.map(i => (
                <Fragment key={i.id}>
                  <h4>{i.nombre} <span className="contador">{i.personas.length}</span></h4>
                  <ul className="registros">
                    {i.personas.map(f => (
                      <li key={f.registro_id}>
                        <button onClick={() => abrir(f.registro_id)}>
                          <span className="nombre">{f.registros!.apellido} {f.registros!.segundo_apellido}, {f.registros!.nombre}</span>
                          <span className="detalle">{f.registros!.codigo} · {TIPOS[f.registros!.tipo]} · {f.registros!.edad} años · nota del {fechaCorta(f.actualizado_en)}</span>
                          <span className="extracto">{f.nota.length > 140 ? f.nota.slice(0, 140) + '…' : f.nota}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </Fragment>
              ))}
            </section>
          ))}
        </>
      )}
    </section>
  );
}
