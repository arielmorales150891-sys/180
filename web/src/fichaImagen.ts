// Ficha de Enfermería como imagen PNG, para compartirla (p. ej. por WhatsApp) con personal de salud.
// Solo lleva los datos que ve Enfermería; nunca el costo ni pagos.

export interface DatosFicha {
  nombre: string; codigo: string; tipo: string; campamento: string; iglesia: string;
  secciones: { titulo: string; filas: [string, string][] }[];
}

const ROJO = '#ee3525', TINTA = '#1d1a18', GRIS = '#6b625c', LINEA = '#e8e2dc';
const ANCHO = 1080, MARGEN = 64;
const FUENTE = '"Montserrat Variable", Montserrat, "Helvetica Neue", Arial, sans-serif';

function partir(ctx: CanvasRenderingContext2D, texto: string, ancho: number): string[] {
  const lineas: string[] = [];
  for (const parrafo of texto.split('\n')) {
    let actual = '';
    for (const palabra of parrafo.split(/\s+/)) {
      const prueba = actual ? `${actual} ${palabra}` : palabra;
      if (ctx.measureText(prueba).width <= ancho || !actual) actual = prueba;
      else { lineas.push(actual); actual = palabra; }
    }
    lineas.push(actual);
  }
  return lineas;
}

/** Dibuja la ficha. Con `ctx` nulo solo mide la altura necesaria. */
/** Logo cargado de /public y pintado de blanco (se usa su transparencia como máscara). */
export async function logoBlanco(archivo: string): Promise<HTMLCanvasElement | null> {
  const img = new Image();
  img.src = import.meta.env.BASE_URL + archivo;
  try { await img.decode(); } catch { return null; }
  const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
  const x = c.getContext('2d')!;
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  return c;
}
type Logos = { l180: HTMLCanvasElement | null; avance: HTMLCanvasElement | null };

function dibujar(ctx: CanvasRenderingContext2D, d: DatosFicha, pintar: boolean, logos: Logos): number {
  const texto = (t: string, x: number, y: number, fuente: string, color: string) => {
    ctx.font = fuente; if (pintar) { ctx.fillStyle = color; ctx.fillText(t, x, y); }
  };
  if (pintar) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, ANCHO, ctx.canvas.height); ctx.fillStyle = ROJO; ctx.fillRect(0, 0, ANCHO, 150); }
  ctx.textBaseline = 'alphabetic';
  texto('FICHA DE ENFERMERÍA', MARGEN, 85, `700 28px ${FUENTE}`, '#fff');
  // Logos de 180 y AVANCE en blanco, a la derecha de la franja roja.
  if (pintar) {
    let x = ANCHO - MARGEN;
    if (logos.avance) { const w = 84 * logos.avance.width / logos.avance.height; x -= w; ctx.drawImage(logos.avance, x, 33, w, 84); }
    if (logos.avance && logos.l180) { x -= 26; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(x, 45, 2, 60); x -= 26; }
    if (logos.l180) { const w = 58 * logos.l180.width / logos.l180.height; x -= w; ctx.drawImage(logos.l180, x, 46, w, 58); }
  }

  let y = 220;
  ctx.font = `800 46px ${FUENTE}`;
  for (const l of partir(ctx, d.nombre, ANCHO - 2 * MARGEN)) { texto(l, MARGEN, y, `800 46px ${FUENTE}`, TINTA); y += 56; }
  texto(`${d.codigo} · ${d.tipo} · ${d.campamento}`, MARGEN, y, `600 26px ${FUENTE}`, ROJO); y += 38;
  texto(d.iglesia, MARGEN, y, `500 26px ${FUENTE}`, GRIS); y += 30;

  const colEtiqueta = 300, colValor = MARGEN + colEtiqueta;
  for (const s of d.secciones) {
    y += 44;
    texto(s.titulo.toUpperCase(), MARGEN, y, `700 22px ${FUENTE}`, ROJO); y += 14;
    if (pintar) { ctx.fillStyle = LINEA; ctx.fillRect(MARGEN, y, ANCHO - 2 * MARGEN, 2); }
    y += 10;
    for (const [etiqueta, valor] of s.filas) {
      y += 34;
      // Sin etiqueta: el texto ocupa todo el ancho (p. ej. las notas de Enfermería).
      const x = etiqueta ? colValor : MARGEN;
      if (etiqueta) texto(etiqueta, MARGEN, y, `600 24px ${FUENTE}`, GRIS);
      ctx.font = `500 26px ${FUENTE}`;
      const lineas = partir(ctx, valor || '—', ANCHO - MARGEN - x);
      lineas.forEach((l, i) => texto(l, x, y + i * 34, `500 26px ${FUENTE}`, TINTA));
      y += (lineas.length - 1) * 34 + 8;
    }
  }
  y += 56;
  if (pintar) { ctx.fillStyle = '#fdf1ef'; ctx.fillRect(MARGEN, y - 38, ANCHO - 2 * MARGEN, 92); }
  texto('Información confidencial de salud (Ley 8968).', MARGEN + 24, y, `700 22px ${FUENTE}`, TINTA);
  texto(`Compartir solo con personal de salud. Generada el ${new Date().toLocaleDateString('es-CR')}.`, MARGEN + 24, y + 32, `500 22px ${FUENTE}`, GRIS);
  return y + 90;
}

export async function fichaPng(d: DatosFicha): Promise<Blob> {
  // Las variantes de Montserrat se cargan solo cuando se usan; se piden antes de dibujar.
  await Promise.allSettled(['500', '600', '700', '800'].map(w => document.fonts.load(`${w} 26px "Montserrat Variable"`)));
  const lienzo = document.createElement('canvas');
  lienzo.width = ANCHO; lienzo.height = 10;
  const ctx = lienzo.getContext('2d')!;
  const [l180, avance] = await Promise.all([logoBlanco('logo.png'), logoBlanco('avance.png')]);
  lienzo.height = dibujar(ctx, d, false, { l180, avance });
  dibujar(ctx, d, true, { l180, avance });
  return new Promise((ok, mal) => lienzo.toBlob(b => b ? ok(b) : mal(new Error('No se pudo crear la imagen')), 'image/png'));
}

/** Abre el menú de compartir del celular (WhatsApp, etc.) o, si no hay, descarga el archivo. */
export async function compartirArchivo(blob: Blob, nombreArchivo: string, titulo: string) {
  const archivo = new File([blob], nombreArchivo, { type: blob.type });
  if (navigator.canShare?.({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo], title: titulo }); return; }
    catch (e) { if ((e as Error).name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nombreArchivo });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
