export const iglesias = ['Agua Caliente','Alajuela','Aserrí','Barranca','Bataan','Barva','Buenos Aires','Calle Fallas','Cañas','Ciudad Quesada','Escazú','Golfito','Gravilias','Guadalupe','Guápiles','La Aurora','León XIII','Liberia','Loto','Palmar Norte','Pavas','Pérez Zeledón','Quepos','San Miguel','San Rafael','San Ramón','San Sebastián','Santa Cruz','Santo Domingo','Tres Ríos','Zetillal'];
export const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,'-');
export const grupos = ['6–8','9–10','11–12','13–14','15–16','17–19','20–25','Obreros y pastores'];
export function todayCR(d = new Date()) { return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Costa_Rica',year:'numeric',month:'2-digit',day:'2-digit'}).format(d); }
export function ageOn(birth, day) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(birth) || birth>day) return NaN;
  const d = new Date(birth+'T12:00:00Z');
  if(isNaN(d) || d.toISOString().slice(0,10)!==birth) return NaN;
  return Number(day.slice(0,4))-Number(birth.slice(0,4))-(day.slice(5)<birth.slice(5)?1:0);
}
export function section(age,retreat) {
  if(!Number.isInteger(age) || age<0 || age>120) return null;
  if(retreat) return age>=18?grupos[7]:null;
  if(age<6 || age>25) return null;
  return grupos[[8,10,12,14,16,19,25].findIndex(max=>age<=max)];
}
