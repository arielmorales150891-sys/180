import { createClient } from '@supabase/supabase-js';

// Valores públicos por diseño: la seguridad la da RLS en la base de datos, no estas claves.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://ihqrkabganzuyzdpdiem.supabase.co';
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_Z3e6rW7TLfSkEf_0eAJ2kQ_MWaNKPGz';
export const DOMINIO_USUARIOS = 'usuarios.registro180.invalid';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});

export const correoDe = (usuario: string) => `${usuario.trim().toLowerCase()}@${DOMINIO_USUARIOS}`;
