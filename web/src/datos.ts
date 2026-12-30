import { supabase } from './supabase';
import type { Campamento, Costo, Estado, Iglesia, Perfil } from './reglas';
import { porFecha } from './reglas';
import { traerTodo } from './paginas';
import type { RegistroCompleto } from './exportarLista';

export interface Catalogo { iglesias: Iglesia[]; campamentos: Campamento[]; costos: Costo[] }

export async function cargarPerfil(userId: string): Promise<Perfil | null> {
  const { data } = await supabase.from('perfiles').select('user_id,usuario,rol,iglesia_id,campamento_id')
    .eq('user_id', userId).eq('activo', true).maybeSingle();
  return data as Perfil | null;
}

export async function cargarCatalogo(): Promise<Catalogo> {
  const [i, c, k] = await Promise.all([
    supabase.from('iglesias').select('id,nombre,activa,cuenta').order('nombre'),
    supabase.from('campamentos').select('id,nombre,edad_min,edad_max,es_grupal,tipos_permitidos,fecha_inicio,fecha_fin,orden,activo,cuenta,cupo,inscripcion_abierta,cerrada_por_cupo').order('orden'),
    supabase.from('costos').select('campamento_id,tipo,monto'),
  ]);
  const error = i.error ?? c.error ?? k.error;
  if (error) throw error;
  return { iglesias: i.data as Iglesia[], campamentos: (c.data as Campamento[]).sort(porFecha), costos: k.data as Costo[] };
}

export interface FilaLista {
  id: string; codigo: string; nombre: string; apellido: string; segundo_apellido: string; tipo: 'campista' | 'lider' | 'staff';
  genero: 'hombre' | 'mujer'; edad: number; estado: Estado; iglesia: string; iglesia_id: number;
  campamento: string; campamento_id: number; falta_permiso: boolean; falta_cedula: boolean;
}

export async function cargarRegistros(): Promise<FilaLista[]> {
  return traerTodo<FilaLista>((desde, hasta) => supabase.from('v_registros')
    .select('id,codigo,nombre,apellido,segundo_apellido,tipo,genero,edad,estado,iglesia,iglesia_id,campamento,campamento_id,falta_permiso,falta_cedula')
    .order('apellido').order('nombre').order('id').range(desde, hasta), f => f.id);
}

/** Todos los datos de los registros que la cuenta puede ver (la seguridad de la base filtra por iglesia y campamento). */
export async function cargarInscritos(): Promise<RegistroCompleto[]> {
  return traerTodo<RegistroCompleto>((desde, hasta) => supabase.from('registros').select(
    'id,codigo,iglesia_id,campamento_id,tipo,nombre,apellido,segundo_apellido,genero,fecha_nacimiento,edad,telefono,telefono_de,' +
    'encargado_nombre,cedula,limites_actividades,padecimientos,padecimientos_detalle,alergias,alergias_detalle,' +
    'emergencia1_nombre,emergencia1_telefono,emergencia2_nombre,emergencia2_telefono,autoriza_traslado,' +
    'retiro1_nombre,retiro1_telefono,retiro2_nombre,retiro2_telefono,estado')
    .order('id').range(desde, hasta), f => f.id);
}

export interface Cupo { campamento_id: number; cupo: number | null; ocupados: number; disponibles: number | null; en_espera: number | null }

/** Cupo de cada campamento (cantidades globales, sin datos de nadie). */
export async function cargarCupos(): Promise<Cupo[]> {
  const { data, error } = await supabase.rpc('cupos');
  if (error) throw error;
  return data as Cupo[];
}
