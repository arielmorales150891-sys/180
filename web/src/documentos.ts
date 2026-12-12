import { supabase } from './supabase';

// Permiso firmado y foto de cédula (hasta 2 archivos: frente y reverso, o un PDF/Word).
// Bucket privado «documentos»; ruta: <id del registro>/<prefijo>-<marca>.<ext>.
export type Clase = 'permiso' | 'cedula' | 'cedula2';
export type Columna = 'permiso_path' | 'cedula_foto_path' | 'cedula_foto2_path';
export const CLASES: Record<Clase, { titulo: string; columna: Columna; prefijo: 'permiso' | 'cedula'; opcional?: boolean }> = {
  permiso: { titulo: 'Permiso firmado', columna: 'permiso_path', prefijo: 'permiso' },
  cedula: { titulo: 'Foto de cédula', columna: 'cedula_foto_path', prefijo: 'cedula' },
  cedula2: { titulo: 'Foto de cédula (2.º archivo)', columna: 'cedula_foto2_path', prefijo: 'cedula', opcional: true },
};

const BUCKET = 'documentos';
export const MAXIMO_BYTES = 10 * 1024 * 1024;
const TIPOS: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
  pdf: 'application/pdf', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
export const ACEPTA = 'image/*,application/pdf,.pdf,.doc,.docx,.heic,.heif';

export function extension(nombre: string) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(nombre.trim());
  return m ? m[1].toLowerCase() : '';
}

/** Tipo de contenido y extensión con que se guardará; null si el archivo no es de un tipo permitido. */
export function tipoDeArchivo(nombre: string, tipo: string): { ext: string; tipo: string } | null {
  const ext = extension(nombre);
  if (TIPOS[ext]) return { ext: ext === 'jpeg' ? 'jpg' : ext, tipo: TIPOS[ext] };
  const porTipo = Object.entries(TIPOS).find(([, t]) => t === tipo.toLowerCase());
  return porTipo ? { ext: porTipo[0] === 'jpeg' ? 'jpg' : porTipo[0], tipo: porTipo[1] } : null;
}

const REDUCIBLE = /^image\/(jpeg|png|webp)$/;
const MAXIMO_FOTO_ORIGINAL = 40 * 1024 * 1024; // se reduce antes de subir, así que llega muy por debajo de 10 MB

export function revisarArchivo(a: { name: string; type: string; size: number }): string | null {
  if (!tipoDeArchivo(a.name, a.type)) return 'Ese tipo de archivo no se acepta. Usa una foto, un PDF o un documento de Word.';
  if (a.size === 0) return 'El archivo está vacío.';
  if (a.size > (REDUCIBLE.test(a.type) ? MAXIMO_FOTO_ORIGINAL : MAXIMO_BYTES))
    return 'El archivo pesa más de 10 MB. Toma la foto de nuevo o usa un PDF más liviano.';
  return null;
}

export function rutaNueva(registroId: string, clase: Clase, ext: string, ahora = Date.now()) {
  return `${registroId}/${CLASES[clase].prefijo}-${ahora.toString(36)}.${ext}`;
}

export function esImagen(rutaOTipo: string) {
  return /^image\/|\.(jpe?g|png|webp)$/i.test(rutaOTipo);
}

export function tamano(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

/** Medidas finales para reducir una foto a lo más `maximo` píxeles por lado. */
export function medidasReducidas(ancho: number, alto: number, maximo = 2000) {
  const factor = Math.min(1, maximo / Math.max(ancho, alto));
  return { ancho: Math.round(ancho * factor), alto: Math.round(alto * factor) };
}

/** Las fotos de celular pesan varios MB: se reducen a JPEG de 2000 px, que se lee bien y ocupa ~10 veces menos. */
async function reducirFoto(archivo: File): Promise<Blob | null> {
  if (!REDUCIBLE.test(archivo.type) || archivo.size < 700 * 1024) return null;
  try {
    const imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
    const { ancho, alto } = medidasReducidas(imagen.width, imagen.height);
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho; lienzo.height = alto;
    const ctx = lienzo.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, ancho, alto);
    ctx.drawImage(imagen, 0, 0, ancho, alto);
    imagen.close();
    const blob = await new Promise<Blob | null>(r => lienzo.toBlob(r, 'image/jpeg', 0.82));
    return blob && blob.size < archivo.size ? blob : null;
  } catch {
    return null;
  }
}

export async function subir(registroId: string, clase: Clase, archivo: File): Promise<string> {
  const reducida = await reducirFoto(archivo);
  const info = reducida ? { ext: 'jpg', tipo: 'image/jpeg' } : tipoDeArchivo(archivo.name, archivo.type);
  if (!info) throw new Error('mime type not supported');
  if ((reducida ?? archivo).size > MAXIMO_BYTES) throw new Error('exceeded the maximum allowed size');
  const ruta = rutaNueva(registroId, clase, info.ext);
  const { error } = await supabase.storage.from(BUCKET).upload(ruta, reducida ?? archivo, { contentType: info.tipo, upsert: false, cacheControl: '0' });
  if (error) throw error;
  return ruta;
}

/** Enlace temporal: los documentos nunca tienen una URL pública. */
export async function enlace(ruta: string, segundos = 120, descargar = false): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(ruta, segundos, descargar ? { download: true } : undefined);
  if (error || !data) throw error ?? new Error('Sin enlace');
  return data.signedUrl;
}

export async function borrar(rutas: (string | null | undefined)[]) {
  const lista = rutas.filter((r): r is string => !!r);
  if (!lista.length) return;
  const { error } = await supabase.storage.from(BUCKET).remove(lista);
  if (error) throw error;
}

export function mensajeSubida(err: unknown): string {
  const m = String((err as { message?: string })?.message ?? err ?? '');
  if (/exceeded|too large|payload/i.test(m)) return 'el archivo pesa más de 10 MB';
  if (/mime|type.*not supported|invalid.*type/i.test(m)) return 'ese tipo de archivo no se acepta';
  if (/row-level|security|unauthorized|403/i.test(m)) return 'tu usuario no tiene permiso para subirlo';
  if (/fetch|network|failed to/i.test(m)) return 'no hay conexión';
  return 'ocurrió un error al subirlo';
}
