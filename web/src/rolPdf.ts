// PDF formal del rol de turnos de Enfermería (carta). Se carga solo al generarlo.
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { logoBlanco } from './fichaImagen';
import { rangoFechas } from './config';
import type { Campamento } from './reglas';
import { carga, colorDe, conFechas, diaLargo, diasDe, horasDe, mismasHoras, personasDe, relevo, semanas, textoHoras, TURNOS, type Asignacion, type Horario, type Persona } from './rol';

export interface DatosRol {
  /** Todos los del calendario (para los colores) y los que van en este PDF. */
  todos: Campamento[]; campamentos: Campamento[];
  personal: Persona[]; asignaciones: Asignacion[]; horarios: Horario[];
  /** Nulo: hay cambios que todavía no tienen versión; el PDF lleva solo la fecha. */
  version: number | null; generadoEn: string;
  /** Una hoja por persona con solo sus turnos. Sin esto, el rol completo por campamento. */
  personas?: Persona[];
}
const ROJO: [number, number, number] = [208, 39, 25], TINTA: [number, number, number] = [29, 26, 24], GRIS: [number, number, number] = [107, 98, 92];
const LINEA: [number, number, number] = [214, 207, 201], SUAVE: [number, number, number] = [250, 246, 243];
const MARGEN = 16, CABECERA = 26;
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const conPuesto = (p: Persona) => p.puesto ? `${p.nombre} (${p.puesto})` : p.nombre;
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

export async function rolPdf(d: DatosRol): Promise<Blob> {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const ancho = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight();
  const [l180, avance] = await Promise.all([logoBlanco('logo.png'), logoBlanco('avance.png')]);
  const fecha = new Date(d.generadoEn).toLocaleString('es-CR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Costa_Rica' }).replace(/\s/g, ' ');
  const campamentos = conFechas(d.campamentos);
  const asignaciones = d.asignaciones.filter(a => campamentos.some(c => c.id === a.campamento_id));
  const color = (id: number) => rgb(colorDe(d.todos, id));
  const vigencia = d.version ? `Versión ${d.version} · ${fecha}` : `Consultado el ${fecha}`;
  const alcance = campamentos.length < conFechas(d.todos).length ? campamentos.map(c => c.nombre).join(', ') : '';
  const texto = (t: string, x: number, y: number, tam: number, estilo: 'normal' | 'bold', color: [number, number, number]) => {
    doc.setFont('helvetica', estilo); doc.setFontSize(tam); doc.setTextColor(...color); doc.text(t, x, y);
  };
  const lugar = (y: number, necesita: number) => { if (y + necesita <= alto - 18) return y; doc.addPage(); return CABECERA + 10; };
  const final = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const estilo = {
    margin: { left: MARGEN, right: MARGEN, top: CABECERA + 8, bottom: 18 }, theme: 'grid' as const, rowPageBreak: 'avoid' as const,
    styles: { font: 'helvetica', fontSize: 9.5, textColor: TINTA, lineColor: LINEA, lineWidth: 0.2, cellPadding: 2.2, valign: 'middle' as const },
    headStyles: { fillColor: TINTA, textColor: 255, fontStyle: 'bold' as const, fontSize: 9 },
  };

  const intro = (titulo: string) => {
    let y = CABECERA + 12;
    texto(titulo, MARGEN, y, 18, 'bold', TINTA); y += 7;
    texto([vigencia, alcance && `Solo ${alcance}`].filter(Boolean).join(' · '), MARGEN, y, 9.5, 'normal', GRIS); y += 5;
    const unico = campamentos.length === 1 ? campamentos[0].id : null;
    texto(TURNOS.map(t => `Turno ${t.nombre}: ${textoHoras(horasDe(d.horarios, t.id, unico))}`).join('     '), MARGEN, y, 9.5, 'normal', GRIS);
    return y + 5;
  };

  /** Hoja de una persona: totales, calendario con sus turnos en color y lista. */
  function hoja(p: Persona) {
    let y = intro(p.nombre);
    if (p.puesto) { texto(p.puesto, MARGEN, y + 1, 11, 'bold', ROJO); y += 6; }
    const filas = campamentos.flatMap(c => diasDe(c).flatMap(f => TURNOS.filter(t => personasDe([p], asignaciones, c.id, f, t.id).length).map(t => ({ f, t, c }))))
      .sort((a, b) => a.f < b.f ? -1 : a.f > b.f ? 1 : a.t.id < b.t.id ? -1 : a.t.id > b.t.id ? 1 : 0);
    const c = carga(asignaciones, d.horarios, p.id), util = ancho - 2 * MARGEN;
    const suyos = new Set(filas.map(x => x.c.id)).size;
    const datos: [number, string][] = [[c.turnos, c.turnos === 1 ? 'turno' : 'turnos'], [c.horas, 'horas'], [suyos, suyos === 1 ? 'campamento' : 'campamentos']];
    datos.forEach(([n, t], i) => {
      const w = (util - 8) / 3, x = MARGEN + i * (w + 4);
      doc.setFillColor(...SUAVE); doc.roundedRect(x, y, w, 15, 2, 2, 'F');
      texto(String(n), x + 4, y + 10.2, 18, 'bold', ROJO);
      const ancla = x + 6 + doc.getTextWidth(String(n));
      texto(t, ancla, y + 9.8, 10, 'normal', TINTA);
    });
    y += 21;

    if (filas.length) {
      const w = util / 7;
      ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].forEach((dia, i) => { texto(dia, MARGEN + i * w + 1.5, y, 8.5, 'bold', GRIS); });
      y += 2;
      for (const semana of semanas(campamentos)) {
        const porDia = semana.map(dia => filas.filter(x => x.f === dia.fecha));
        const h = Math.max(13, 7 + 9.5 * Math.max(...porDia.map(x => x.length)));
        if (y + h > alto - 18) { doc.addPage(); y = CABECERA + 10; }
        semana.forEach((dia, i) => {
          const x = MARGEN + i * w, turnos = porDia[i];
          doc.setDrawColor(...LINEA); doc.setLineWidth(0.2); doc.setFillColor(...(turnos.length ? [255, 255, 255] as [number, number, number] : SUAVE));
          doc.rect(x, y, w, h, 'FD');
          texto(`${Number(dia.fecha.slice(8))} ${diaLargo(dia.fecha).split(' ')[3].slice(0, 3)}`, x + 1.5, y + 4.4, 8, turnos.length ? 'bold' : 'normal', turnos.length ? TINTA : GRIS);
          turnos.forEach((t, k) => {
            const yy = y + 6 + k * 9.5;
            doc.setFillColor(...color(t.c.id)); doc.roundedRect(x + 1, yy, w - 2, 8.6, 1, 1, 'F');
            texto(t.t.nombre, x + 2.2, yy + 3.6, 8, 'bold', [255, 255, 255]);
            doc.setFontSize(7);
            const nombre = doc.splitTextToSize(t.c.nombre, w - 4) as string[];
            texto(nombre.length > 1 ? nombre[0] + '…' : nombre[0], x + 2.2, yy + 7, 7, 'normal', [255, 255, 255]);
          });
        });
        y += h;
      }
      y += 7;
    }
    autoTable(doc, { ...estilo, startY: lugar(y, 24), head: [['Día', 'Turno', 'Horario', 'Campamento']],
      body: filas.length ? filas.map(x => [mayuscula(diaLargo(x.f)), x.t.nombre, textoHoras(horasDe(d.horarios, x.t.id, x.c.id, x.f)), { content: x.c.nombre, styles: { textColor: color(x.c.id), fontStyle: 'bold' as const } }])
        : [[{ content: 'Sin turnos asignados', colSpan: 4 }]] });
  }

  if (d.personas) d.personas.forEach((p, i) => { if (i) doc.addPage(); hoja(p); });
  else {
    let y = intro('Rol de turnos de Enfermería');
    for (const c of campamentos) {
      y = lugar(y + 7, 32);
      texto(c.nombre, MARGEN, y, 13, 'bold', color(c.id));
      const w = doc.getTextWidth(c.nombre);
      texto(rangoFechas(c.fecha_inicio, c.fecha_fin), MARGEN + w + 4, y, 9.5, 'normal', GRIS);
      const mitad = (ancho - 2 * MARGEN - 44) / 2;
      autoTable(doc, { ...estilo, startY: y + 2.5, headStyles: { ...estilo.headStyles, fillColor: color(c.id) },
        head: [['Día', ...TURNOS.map(t => `${t.nombre} · ${textoHoras(horasDe(d.horarios, t.id, c.id))}`)]],
        body: diasDe(c).map(f => [mayuscula(diaLargo(f)), ...TURNOS.map(t => {
          const otroCampamento = relevo(d.todos, c, f, t.id);
          if (otroCampamento) return { content: `Turno de ${otroCampamento.nombre}`, styles: { textColor: GRIS, fillColor: SUAVE } };
          const quienes = personasDe(d.personal, asignaciones, c.id, f, t.id);
          // Si ese día tiene otro horario, se escribe en la casilla.
          const h = horasDe(d.horarios, t.id, c.id, f);
          const otro = mismasHoras(h, horasDe(d.horarios, t.id, c.id)) ? '' : `Este día: ${textoHoras(h)}\n`;
          return quienes.length ? otro + quienes.map(conPuesto).join('\n') : { content: otro + 'Por asignar', styles: { textColor: GRIS, fontStyle: 'italic' as const } };
        })]),
        columnStyles: { 0: { cellWidth: 44, fontStyle: 'bold', fillColor: SUAVE }, 1: { cellWidth: mitad }, 2: { cellWidth: mitad } } });
      y = final();
    }
    const conTurnos = d.personal.map(p => ({ p, c: carga(asignaciones, d.horarios, p.id) })).filter(x => x.c.turnos).sort((a, b) => a.p.nombre.localeCompare(b.p.nombre, 'es'));
    if (conTurnos.length) {
      y = lugar(y + 9, 26);
      texto('Resumen por persona', MARGEN, y, 13, 'bold', TINTA);
      autoTable(doc, { ...estilo, startY: y + 2.5, head: [['Nombre', 'Puesto', 'Turnos', 'Horas']],
        body: conTurnos.map(x => [x.p.nombre, x.p.puesto ?? '', String(x.c.turnos), String(x.c.horas)]),
        columnStyles: { 2: { halign: 'center', cellWidth: 22 }, 3: { halign: 'center', cellWidth: 22 } } });
    }
  }

  // Encabezado y pie en todas las páginas.
  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFillColor(...ROJO); doc.rect(0, 0, ancho, CABECERA, 'F');
    texto('CAMPAMENTOS 180°', MARGEN, 12, 12, 'bold', [255, 255, 255]);
    texto('Compañerismo AVANCE · Enfermería', MARGEN, 18, 9.5, 'normal', [255, 255, 255]);
    let x = ancho - MARGEN;
    if (avance) { const w = 15 * avance.width / avance.height; x -= w; doc.addImage(avance, 'PNG', x, 5.5, w, 15, 'avance', 'FAST'); x -= 5; }
    if (l180) { const w = 10 * l180.width / l180.height; x -= w; doc.addImage(l180, 'PNG', x, 8, w, 10, 'l180', 'FAST'); }
    doc.setDrawColor(...LINEA); doc.line(MARGEN, alto - 13, ancho - MARGEN, alto - 13);
    texto(`${vigencia} · Una versión más nueva reemplaza a esta.`, MARGEN, alto - 8, 8, 'normal', GRIS);
    doc.text(`Página ${i} de ${paginas}`, ancho - MARGEN, alto - 8, { align: 'right' });
  }
  doc.setProperties({ title: d.personas?.length === 1 ? `Rol de Enfermería de ${d.personas[0].nombre}` : 'Rol de turnos de Enfermería' });
  return doc.output('blob');
}
