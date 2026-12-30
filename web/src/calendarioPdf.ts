// PDF del calendario completo de Enfermería: carta horizontal, turnos asignados y por asignar. Se carga solo al generarlo.
import { jsPDF } from 'jspdf';
import { logoBlanco } from './fichaImagen';
import type { DatosRol } from './rolPdf';
import { colorDe, conFechas, diaLargo, horasDe, mismasHoras, personasDe, semanas, textoHoras, TURNOS, turnosDe } from './rol';

type RGB = [number, number, number];
const ROJO: RGB = [208, 39, 25], TINTA: RGB = [29, 26, 24], GRIS: RGB = [107, 98, 92], BLANCO: RGB = [255, 255, 255], PENDIENTE: RGB = [138, 82, 0];
const MARGEN = 10, CABECERA = 18, PIE = 11, HUECO = 1.6, PUNTO = 0.3528; // mm por punto
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const oscuro = (c: RGB) => c.map(v => Math.round(v * 0.78)) as RGB;

interface Renglon { turno: string; lineas: string[]; pendiente: boolean; horas: string }
interface Bloque { nombre: string; color: string; renglones: Renglon[] }
interface Casilla { fecha: string; bloques: Bloque[] }
interface Caja { x: number; y: number; w: number; h: number; colores: string[] }

/** Fondo de una página: degradado suave y casillas de vidrio con el color de cada campamento. El texto va aparte, nítido. */
function fondo(ancho: number, alto: number, cajas: Caja[]): HTMLCanvasElement {
  const e = 7; // píxeles por mm
  const lienzo = Object.assign(document.createElement('canvas'), { width: Math.round(ancho * e), height: Math.round(alto * e) });
  const c = lienzo.getContext('2d')!;
  c.scale(e, e);
  const mancha = (x: number, y: number, r: number, color: string, fuerza: number) => {
    const [a, b, d] = rgb(color), g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${a},${b},${d},${fuerza})`); g.addColorStop(1, `rgba(${a},${b},${d},0)`);
    c.fillStyle = g; c.fillRect(0, 0, ancho, alto);
  };
  c.fillStyle = '#fffaf6'; c.fillRect(0, 0, ancho, alto);
  mancha(0, 0, ancho * .55, '#ff8a3d', .3); mancha(ancho, alto, ancho * .5, '#ee3525', .2); mancha(ancho * .85, 20, ancho * .35, '#ffba78', .28);
  for (const b of cajas) {
    c.save();
    c.beginPath(); c.roundRect(b.x, b.y, b.w, b.h, 2.2);
    if (b.colores.length) { c.shadowColor = 'rgba(80,40,20,.16)'; c.shadowBlur = 1.4 * e; c.shadowOffsetY = .5 * e; }
    c.fillStyle = b.colores.length ? 'rgba(255,255,255,.93)' : 'rgba(255,255,255,.38)'; c.fill();
    c.shadowColor = 'transparent';
    c.clip();
    if (b.colores.length) {
      mancha(b.x, b.y, b.w * .95, b.colores[0], .24);
      mancha(b.x + b.w, b.y + b.h, b.w * .9, b.colores.at(-1)!, .16);
    }
    c.restore();
    c.beginPath(); c.roundRect(b.x, b.y, b.w, b.h, 2.2);
    c.strokeStyle = b.colores.length ? 'rgba(255,255,255,.95)' : 'rgba(150,130,120,.3)'; c.lineWidth = .3; c.stroke();
  }
  return lienzo;
}

export async function calendarioPdf(d: Omit<DatosRol, 'personas' | 'campamentos'>): Promise<Blob> {
  const doc = new jsPDF({ unit: 'mm', format: 'letter', orientation: 'landscape' });
  const ancho = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight();
  const [l180, avance] = await Promise.all([logoBlanco('logo.png'), logoBlanco('avance.png')]);
  const fecha = new Date(d.generadoEn).toLocaleString('es-CR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Costa_Rica' }).replace(/\s/g, ' ');
  const vigencia = d.version ? `Versión ${d.version} · ${fecha}` : `Consultado el ${fecha}`;
  const campamentos = conFechas(d.todos);
  const fuente = (tam: number, estilo: 'normal' | 'bold') => { doc.setFont('helvetica', estilo); doc.setFontSize(tam); };
  const texto = (t: string, x: number, y: number, tam: number, estilo: 'normal' | 'bold', color: RGB) => {
    fuente(tam, estilo); doc.setTextColor(...color); doc.text(t, x, y);
  };

  const w = (ancho - 2 * MARGEN - 6 * HUECO) / 7;
  const arriba = CABECERA + 27, util = alto - PIE - 2 - arriba;
  let asignados = 0, pendientes = 0, especiales = false;

  // Alto que necesita cada semana con un tamaño de letra; se achica hasta que el calendario quepa en una hoja.
  function armar(k: number) {
    asignados = pendientes = 0;
    const letra = 7.6 * k, renglon = letra * PUNTO * 1.18;
    const altoDe = (r: Renglon) => (r.lineas.length + (r.horas ? 1 : 0)) * renglon + 1.7 * k;
    const altoBloque = (b: Bloque) => 4.2 * k + b.renglones.reduce((n, r) => n + altoDe(r) + .6, 0) + 1;
    const filas = semanas(campamentos).map(semana => {
      const casillas: Casilla[] = semana.map(dia => ({ fecha: dia.fecha, bloques: dia.campamentos.map(c => ({
        nombre: c.nombre, color: colorDe(d.todos, c.id),
        renglones: turnosDe(d.todos, c, dia.fecha).map(t => {
          const quienes = personasDe(d.personal, d.asignaciones, c.id, dia.fecha, t.id);
          const h = horasDe(d.horarios, t.id, c.id, dia.fecha), especial = !mismasHoras(h, horasDe(d.horarios, t.id));
          if (quienes.length) asignados++; else pendientes++;
          if (especial) especiales = true;
          fuente(letra, 'bold');
          return { turno: t.nombre, pendiente: !quienes.length, horas: especial ? textoHoras(h) : '',
            lineas: quienes.length ? quienes.flatMap(p => doc.splitTextToSize(p.nombre, w - 10.5) as string[]) : ['Por asignar'] };
        }),
      })) }));
      return { casillas, necesita: Math.max(...casillas.map(x => 5.6 * k + x.bloques.reduce((n, b) => n + altoBloque(b), 0))) + 1 };
    });
    return { filas, letra, renglon, altoDe, k, total: filas.reduce((n, f) => n + f.necesita + HUECO, 0) };
  }
  let plan = armar(1.15);
  for (const k of [1.07, 1, .94, .88, .82, .76]) { if (plan.total <= util) break; plan = armar(k); }
  const cabe = plan.total <= util;
  const extra = cabe && plan.filas.length ? Math.min(12, (util - plan.total) / plan.filas.length) : 0;
  const paginas: (typeof plan.filas)[] = [[]];
  let usado = 0;
  for (const f of plan.filas) {
    if (usado + f.necesita > util && paginas.at(-1)!.length) { paginas.push([]); usado = 0; }
    paginas.at(-1)!.push(f); usado += f.necesita + HUECO;
  }

  paginas.forEach((filas, n) => {
    if (n) doc.addPage();
    let y = arriba;
    const cajas = filas.flatMap(f => {
      const h = f.necesita + extra, fila = f.casillas.map((c, i) => ({ x: MARGEN + i * (w + HUECO), y, w, h, colores: c.bloques.map(b => b.color), casilla: c }));
      y += h + HUECO;
      return fila;
    });
    doc.addImage(fondo(ancho, alto, cajas), 'JPEG', 0, 0, ancho, alto, 'fondo' + n, 'FAST');

    doc.setFillColor(...ROJO); doc.rect(0, 0, ancho, CABECERA, 'F');
    texto('CAMPAMENTOS 180°', MARGEN, 8.2, 12, 'bold', BLANCO);
    texto('Compañerismo AVANCE · Enfermería', MARGEN, 13.4, 9, 'normal', BLANCO);
    let x = ancho - MARGEN;
    if (avance) { const a = 11.5 * avance.width / avance.height; x -= a; doc.addImage(avance, 'PNG', x, 3.2, a, 11.5, 'avance', 'FAST'); x -= 4; }
    if (l180) { const a = 8 * l180.width / l180.height; x -= a; doc.addImage(l180, 'PNG', x, 5, a, 8, 'l180', 'FAST'); }

    // Título, avance y horarios de los turnos.
    texto('Calendario de turnos de Enfermería', MARGEN, CABECERA + 8.5, 16, 'bold', TINTA);
    const total = asignados + pendientes;
    texto(`${asignados} de ${total} turnos asignados · ${pendientes ? `${pendientes} por asignar` : 'todos cubiertos'}`, MARGEN, CABECERA + 14.5, 9.5, 'bold', pendientes ? PENDIENTE : [30, 110, 50]);
    if (especiales) texto('Si un turno tiene otro horario, está escrito en su casilla.', MARGEN, CABECERA + 19, 8, 'normal', GRIS);
    TURNOS.forEach((t, i) => {
      const pw = 62, px = ancho - MARGEN - (2 - i) * pw - (1 - i) * 3, py = CABECERA + 4;
      doc.setFillColor(255, 255, 255); doc.setDrawColor(...ROJO); doc.setLineWidth(.35); doc.roundedRect(px, py, pw, 12.5, 2.5, 2.5, 'FD');
      doc.setFillColor(...ROJO); doc.roundedRect(px + 2, py + 2.2, 13, 8.1, 1.8, 1.8, 'F');
      fuente(11, 'bold'); doc.setTextColor(...BLANCO); doc.text(t.nombre, px + 8.5, py + 7.7, { align: 'center' });
      texto(`Turno ${t.nombre}`, px + 18, py + 5, 8, 'normal', GRIS);
      texto(textoHoras(horasDe(d.horarios, t.id)), px + 18, py + 9.7, 10.5, 'bold', TINTA);
    });
    fuente(8.5, 'bold'); doc.setTextColor(...GRIS);
    ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].forEach((s, i) => doc.text(s, MARGEN + i * (w + HUECO) + w / 2, arriba - 1.8, { align: 'center' }));

    const { k, letra, renglon } = plan;
    for (const c of cajas) {
      const libre = !c.casilla.bloques.length;
      const [, numero, , mes] = diaLargo(c.casilla.fecha).split(' ');
      texto(numero, c.x + 2, c.y + 4.5 * k, 10.5 * k, 'bold', libre ? GRIS : TINTA);
      const nw = doc.getTextWidth(numero);
      texto(mes.slice(0, 3), c.x + 2.8 + nw, c.y + 4.5 * k, 7.5 * k, 'normal', GRIS);
      let by = c.y + 5.6 * k;
      for (const b of c.casilla.bloques) {
        const color = rgb(b.color);
        doc.setFillColor(...color); doc.roundedRect(c.x + 2, by + .5, 1.1, 3 * k, .5, .5, 'F');
        texto(b.nombre, c.x + 4, by + 3 * k, 8 * k, 'bold', oscuro(color));
        by += 4.2 * k;
        for (const r of b.renglones) {
          const h = plan.altoDe(r);
          doc.setFillColor(...(r.pendiente ? [255, 248, 228] as RGB : BLANCO)); doc.setDrawColor(...(r.pendiente ? [214, 160, 60] as RGB : color)); doc.setLineWidth(.2);
          doc.setLineDashPattern(r.pendiente ? [.8, .6] : [], 0);
          doc.roundedRect(c.x + 1.6, by, w - 3.2, h, 1, 1, 'FD');
          doc.setLineDashPattern([], 0);
          let ty = by + renglon * .82 + .85 * k;
          texto(r.turno, c.x + 2.6, ty, letra, 'bold', oscuro(color));
          if (r.horas) { texto(r.horas, c.x + 8, ty, 6.2 * k, 'bold', oscuro(color)); ty += renglon; }
          for (const l of r.lineas) { texto(l, c.x + 8, ty, letra, r.pendiente ? 'normal' : 'bold', r.pendiente ? PENDIENTE : TINTA); ty += renglon; }
          by += h + .6;
        }
        by += 1;
      }
    }
    texto(`${vigencia} · Una versión más nueva reemplaza a esta.`, MARGEN, alto - 5, 8, 'normal', GRIS);
    doc.text(`Página ${n + 1} de ${paginas.length}`, ancho - MARGEN, alto - 5, { align: 'right' });
  });
  doc.setProperties({ title: 'Calendario de turnos de Enfermería' });
  return doc.output('blob');
}
