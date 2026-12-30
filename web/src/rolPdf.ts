// PDF formal del rol de turnos de Enfermería (carta). Se carga solo al generarlo.
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { logoBlanco } from './fichaImagen';
import { rangoFechas } from './config';
import type { Campamento } from './reglas';
import { carga, conFechas, diaLargo, diasDe, personasDe, TURNOS, type Asignacion, type Persona } from './rol';

export interface DatosRol {
  campamentos: Campamento[]; personal: Persona[]; asignaciones: Asignacion[];
  version: number; generadoEn: string;
  /** Solo los turnos de esta persona. */
  persona?: Persona;
}
const ROJO: [number, number, number] = [208, 39, 25], TINTA: [number, number, number] = [29, 26, 24], GRIS: [number, number, number] = [107, 98, 92];
const LINEA: [number, number, number] = [214, 207, 201], SUAVE: [number, number, number] = [250, 246, 243];
const MARGEN = 16, CABECERA = 26;
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const conPuesto = (p: Persona) => p.puesto ? `${p.nombre} (${p.puesto})` : p.nombre;
const cantidad = (c: { turnos: number; horas: number }) => `${c.turnos} ${c.turnos === 1 ? 'turno' : 'turnos'} · ${c.horas} horas`;

export async function rolPdf(d: DatosRol): Promise<Blob> {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const ancho = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight();
  const [l180, avance] = await Promise.all([logoBlanco('logo.png'), logoBlanco('avance.png')]);
  const fecha = new Date(d.generadoEn).toLocaleString('es-CR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Costa_Rica' }).replace(/\s/g, ' ');
  const campamentos = conFechas(d.campamentos);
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

  let y = CABECERA + 12;
  texto(d.persona ? 'Rol de turnos personal' : 'Rol de turnos de Enfermería', MARGEN, y, 18, 'bold', TINTA); y += 7;
  if (d.persona) { texto(conPuesto(d.persona), MARGEN, y, 13, 'bold', ROJO); y += 6; }
  texto(`Versión ${d.version} · ${fecha}`, MARGEN, y, 9.5, 'normal', GRIS); y += 5;
  texto(`Turno AM: ${TURNOS[0].horario}     Turno PM: ${TURNOS[1].horario}`, MARGEN, y, 9.5, 'normal', GRIS); y += 5;

  if (d.persona) {
    const p = d.persona;
    const filas = campamentos.flatMap(c => diasDe(c).flatMap(f => TURNOS
      .filter(t => personasDe([p], d.asignaciones, c.id, f, t.id).length).map(t => ({ f, t, c }))))
      .sort((a, b) => a.f < b.f ? -1 : a.f > b.f ? 1 : a.t.id < b.t.id ? -1 : a.t.id > b.t.id ? 1 : 0);
    autoTable(doc, { ...estilo, startY: y + 2, head: [['Día', 'Turno', 'Horario', 'Campamento']],
      body: filas.length ? filas.map(x => [mayuscula(diaLargo(x.f)), x.t.nombre, x.t.horario, x.c.nombre]) : [[{ content: 'Sin turnos asignados', colSpan: 4 }]] });
    y = lugar(final() + 8, 6);
    texto(`Total: ${cantidad(carga(d.asignaciones, p.id))}`, MARGEN, y, 10.5, 'bold', TINTA);
  } else {
    for (const c of campamentos) {
      y = lugar(y + 7, 32);
      texto(c.nombre, MARGEN, y, 13, 'bold', ROJO);
      const w = doc.getTextWidth(c.nombre);
      texto(rangoFechas(c.fecha_inicio, c.fecha_fin), MARGEN + w + 4, y, 9.5, 'normal', GRIS);
      autoTable(doc, { ...estilo, startY: y + 2.5,
        head: [['Día', ...TURNOS.map(t => `${t.nombre} · ${t.horario}`)]],
        body: diasDe(c).map(f => [mayuscula(diaLargo(f)), ...TURNOS.map(t => {
          const quienes = personasDe(d.personal, d.asignaciones, c.id, f, t.id);
          return quienes.length ? quienes.map(conPuesto).join('\n') : { content: 'Por asignar', styles: { textColor: GRIS, fontStyle: 'italic' as const } };
        })]),
        columnStyles: { 0: { cellWidth: 44, fontStyle: 'bold', fillColor: SUAVE }, 1: { cellWidth: (ancho - 2 * MARGEN - 44) / 2 }, 2: { cellWidth: (ancho - 2 * MARGEN - 44) / 2 } } });
      y = final();
    }
    const ids = new Set(campamentos.map(c => c.id));
    const propias = d.asignaciones.filter(a => ids.has(a.campamento_id));
    const conTurnos = d.personal.map(p => ({ p, c: carga(propias, p.id) })).filter(x => x.c.turnos).sort((a, b) => a.p.nombre.localeCompare(b.p.nombre, 'es'));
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
    texto(`Versión ${d.version} · ${fecha} · Una versión más nueva reemplaza a esta.`, MARGEN, alto - 8, 8, 'normal', GRIS);
    doc.text(`Página ${i} de ${paginas}`, ancho - MARGEN, alto - 8, { align: 'right' });
  }
  doc.setProperties({ title: d.persona ? `Rol de Enfermería de ${d.persona.nombre}` : 'Rol de turnos de Enfermería' });
  return doc.output('blob');
}
