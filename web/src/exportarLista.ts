import type { Catalogo, FilaLista } from './datos';
import type { Estado } from './reglas';
import type { Celda, Hoja } from './excel';

// Lista de inscritos para Excel: una tabla sencilla, una fila por persona, con filas de título
// (en negrita) por campamento o, para la administración, por iglesia y luego por campamento.

export interface RegistroCompleto {
  id: string; codigo: string; iglesia_id: number; campamento_id: number; tipo: 'campista' | 'lider' | 'staff';
  nombre: string; apellido: string; segundo_apellido: string | null; genero: 'hombre' | 'mujer';
  fecha_nacimiento: string; edad: number; telefono: string | null; telefono_de: string | null;
  encargado_nombre: string | null; cedula: string | null; limites_actividades: string[] | null;
  padecimientos: boolean | null; padecimientos_detalle: string | null; alergias: boolean | null; alergias_detalle: string[] | null;
  emergencia1_nombre: string | null; emergencia1_telefono: string | null; emergencia2_nombre: string | null; emergencia2_telefono: string | null;
  autoriza_traslado: boolean | null; retiro1_nombre: string | null; retiro1_telefono: string | null;
  retiro2_nombre: string | null; retiro2_telefono: string | null; estado: Estado;
}

const ESTADO: Record<Estado, string> = { aprobado: 'Aprobado', pendiente_revision: 'Edad en revisión', en_espera: 'Lista de espera', rechazado: 'No aceptado' };
const TIPO = { campista: 'Campista', lider: 'Líder', staff: 'Staff' } as const;
const ORDEN_TIPO = { campista: 0, lider: 1, staff: 2 } as const;

const COLUMNAS: Hoja['columnas'] = [
  { titulo: 'ID', ancho: 12 }, { titulo: 'Tipo', ancho: 10 }, { titulo: 'Nombre', ancho: 16 }, { titulo: 'Apellidos', ancho: 22 },
  { titulo: 'Género', ancho: 9 }, { titulo: 'Fecha de nacimiento', ancho: 12 }, { titulo: 'Edad', ancho: 6 },
  { titulo: 'Teléfono', ancho: 12 }, { titulo: 'Teléfono de', ancho: 14 }, { titulo: 'Encargado legal', ancho: 22 }, { titulo: 'Cédula del encargado', ancho: 14 },
  { titulo: 'Padecimientos', ancho: 24 }, { titulo: 'Alergias', ancho: 22 }, { titulo: 'Límites de actividades', ancho: 22 },
  { titulo: 'Emergencia 1', ancho: 22 }, { titulo: 'Emergencia 2', ancho: 22 }, { titulo: 'Autoriza traslado', ancho: 10 },
  { titulo: 'Retira 1', ancho: 22 }, { titulo: 'Retira 2', ancho: 22 }, { titulo: 'Estado', ancho: 14 }, { titulo: 'Documentos pendientes', ancho: 24 },
];

const fecha = (iso: string) => { const [a, m, d] = iso.split('-'); return `${d}/${m}/${a}`; };
const siNo = (v: boolean | null) => v === null ? '' : v ? 'Sí' : 'No';
const contacto = (n: string | null, t: string | null) => [n, t].filter(Boolean).join(' · ');
const sobre = (v: boolean | null, detalle: string) => v === null ? '' : v ? detalle || 'Sí' : 'No';

function fila(r: RegistroCompleto, lista?: FilaLista): Celda[] {
  const pendientes = [lista?.falta_permiso && 'Permiso firmado', lista?.falta_cedula && 'Foto de cédula'].filter(Boolean).join(', ');
  return [
    r.codigo, TIPO[r.tipo], r.nombre, [r.apellido, r.segundo_apellido].filter(Boolean).join(' '),
    r.genero === 'hombre' ? 'Hombre' : 'Mujer', fecha(r.fecha_nacimiento), r.edad,
    r.telefono, r.telefono_de, r.encargado_nombre, r.cedula,
    sobre(r.padecimientos, r.padecimientos_detalle ?? ''), sobre(r.alergias, (r.alergias_detalle ?? []).join(', ')),
    (r.limites_actividades ?? []).join(', '),
    contacto(r.emergencia1_nombre, r.emergencia1_telefono), contacto(r.emergencia2_nombre, r.emergencia2_telefono),
    siNo(r.autoriza_traslado), contacto(r.retiro1_nombre, r.retiro1_telefono), contacto(r.retiro2_nombre, r.retiro2_telefono),
    ESTADO[r.estado], pendientes,
  ];
}

/**
 * `porIglesia`: título por iglesia y, dentro, por campamento (administración).
 * Si no, solo por campamento (cuentas de iglesia).
 */
export function hojaInscritos(registros: RegistroCompleto[], catalogo: Catalogo, lista: FilaLista[], porIglesia: boolean): Hoja {
  const iglesia = new Map(catalogo.iglesias.map(i => [i.id, i.nombre]));
  const campamento = new Map(catalogo.campamentos.map(c => [c.id, c]));
  const deLista = new Map(lista.map(f => [f.id, f]));
  const nombreIglesia = (id: number) => iglesia.get(id) ?? `Iglesia ${id}`;
  const posicion = new Map(catalogo.campamentos.map((c, i) => [c.id, i]));
  const ordenCamp = (id: number) => posicion.get(id) ?? 9999;
  const ordenados = [...registros].sort((a, b) =>
    (porIglesia ? nombreIglesia(a.iglesia_id).localeCompare(nombreIglesia(b.iglesia_id), 'es') : 0)
    || ordenCamp(a.campamento_id) - ordenCamp(b.campamento_id) || a.campamento_id - b.campamento_id
    || ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo]
    || a.apellido.localeCompare(b.apellido, 'es') || a.nombre.localeCompare(b.nombre, 'es'));

  const filas: Celda[][] = [];
  const negritas: number[] = [];
  const titulo = (texto: string) => { negritas.push(filas.length); filas.push([texto]); };
  let igActual: number | null = null, campActual: number | null = null;
  for (const r of ordenados) {
    if (porIglesia && r.iglesia_id !== igActual) {
      if (filas.length) filas.push([]);
      const n = registros.filter(x => x.iglesia_id === r.iglesia_id).length;
      titulo(`${nombreIglesia(r.iglesia_id).toUpperCase()} (${n})`);
      igActual = r.iglesia_id; campActual = null;
    }
    if (r.campamento_id !== campActual) {
      if (filas.length && !porIglesia) filas.push([]);
      const n = registros.filter(x => x.campamento_id === r.campamento_id && (!porIglesia || x.iglesia_id === r.iglesia_id)).length;
      titulo(`${porIglesia ? '   ' : ''}Campamento ${campamento.get(r.campamento_id)?.nombre ?? r.campamento_id} (${n})`);
      campActual = r.campamento_id;
    }
    filas.push(fila(r, deLista.get(r.id)));
  }
  return { nombre: 'Inscritos', columnas: COLUMNAS, filas, negritas };
}
