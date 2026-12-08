import { supabase } from './supabase';
import type { Campamento, Costo, Iglesia, Perfil } from './reglas';

export interface Catalogo { iglesias: Iglesia[]; campamentos: Campamento[]; costos: Costo[] }

export async function cargarPerfil(userId: string): Promise<Perfil | null> {
  const { data } = await supabase.from('perfiles').select('user_id,usuario,rol,iglesia_id,campamento_id')
    .eq('user_id', userId).eq('activo', true).maybeSingle();
  return data as Perfil | null;
}

export async function cargarCatalogo(): Promise<Catalogo> {
  const [i, c, k] = await Promise.all([
    supabase.from('iglesias').select('id,nombre,activa,cuenta').order('nombre'),
    supabase.from('campamentos').select('id,nombre,edad_min,edad_max,es_grupal,tipos_permitidos,fecha_inicio,fecha_fin,orden,activo,cuenta').order('orden'),
    supabase.from('costos').select('campamento_id,tipo,monto'),
  ]);
  const error = i.error ?? c.error ?? k.error;
  if (error) throw error;
  return { iglesias: i.data as Iglesia[], campamentos: c.data as Campamento[], costos: k.data as Costo[] };
}

export interface FilaLista {
  id: string; codigo: string; nombre: string; apellido: string; segundo_apellido: string; tipo: 'campista' | 'lider' | 'staff';
  genero: 'hombre' | 'mujer'; edad: number; estado: 'aprobado' | 'pendiente_revision'; iglesia: string; iglesia_id: number;
  campamento: string; campamento_id: number; falta_permiso: boolean; falta_cedula: boolean;
}

export async function cargarRegistros(): Promise<FilaLista[]> {
  const { data, error } = await supabase.from('v_registros')
    .select('id,codigo,nombre,apellido,segundo_apellido,tipo,genero,edad,estado,iglesia,iglesia_id,campamento,campamento_id,falta_permiso,falta_cedula')
    .order('apellido').order('nombre');
  if (error) throw error;
  return data as FilaLista[];
}
