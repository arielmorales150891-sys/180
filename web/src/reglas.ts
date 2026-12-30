// Reglas del formulario de registro. Sin dependencias de React ni de Supabase para poder probarlas.
// La base de datos aplica las mismas reglas; aquí solo se adelantan para avisar antes de guardar.

export type Rol = 'iglesia_general' | 'iglesia_campamento' | 'admin' | 'admin_config' | 'enfermeria' | 'enfermeria_admin' | 'director';
/** aprobado y pendiente_revision están en el campamento; en_espera: cupo lleno; rechazado: la administración no lo aceptó. */
export type Estado = 'aprobado' | 'pendiente_revision' | 'en_espera' | 'rechazado';
export type Tipo = 'campista' | 'lider' | 'staff';
export type Genero = 'hombre' | 'mujer';

export interface Perfil { user_id: string; usuario: string; rol: Rol; iglesia_id: number | null; campamento_id: number | null }
export interface Iglesia { id: number; nombre: string; activa: boolean; cuenta?: string | null }
export interface Campamento {
  id: number; nombre: string; edad_min: number | null; edad_max: number | null; es_grupal: boolean;
  tipos_permitidos: Tipo[]; fecha_inicio: string | null; fecha_fin?: string | null; orden: number; activo: boolean; cuenta?: string | null;
  /** Máximo de campistas y líderes; null = sin límite. */
  cupo?: number | null;
  /** Si está cerrada, las iglesias ya no agregan registros; los existentes se corrigen hasta la fecha de inicio. */
  inscripcion_abierta?: boolean;
  /** Se cerró sola al llenarse el cupo: se reabre sola si se libera un lugar. */
  cerrada_por_cupo?: boolean;
}
export interface Costo { campamento_id: number; tipo: Tipo; monto: number }

export type SiNo = boolean | null;
export interface Ficha {
  iglesia_id: number | null; campamento_id: number | null; tipo: Tipo | null;
  nombre: string; apellido: string; segundo_apellido: string; telefono: string; genero: Genero | null;
  /** Menores: de quién es el teléfono (una de DUENOS_TELEFONO) y, si es «Otra persona», quién. */
  telefono_de: string; telefono_de_otro: string;
  dia: string; mes: string; anio: string;
  encargado_nombre: string; cedula: string;
  limites_actividades: string[];
  padecimientos: SiNo; padecimientos_detalle: string;
  alergias: SiNo; alergias_detalle: string[];
  emergencia1_nombre: string; emergencia1_telefono: string; emergencia2_nombre: string; emergencia2_telefono: string;
  autoriza_traslado: SiNo;
  retiro1_nombre: string; retiro1_telefono: string; retiro2_nombre: string; retiro2_telefono: string;
}

export const esAdmin = (rol: Rol) => rol === 'admin' || rol === 'admin_config';
/** Enfermería y Admin Enfermería (que además planea el rol de turnos). */
export const esEnfermeria = (rol: Rol) => rol === 'enfermeria' || rol === 'enfermeria_admin';
export const puedeEscribir = (rol: Rol) => !esConsulta(rol);
/** Roles que consultan todo (o todo su campamento) sin editar: ven todas las iglesias y el Staff. */
export const esConsulta = (rol: Rol) => esEnfermeria(rol) || rol === 'director';
export const esIglesia = (rol: Rol) => rol === 'iglesia_general' || rol === 'iglesia_campamento';
/** Las iglesias solo agregan o cambian de campamento mientras la inscripción está abierta. */
export const inscripcionCerrada = (rol: Rol, c: Campamento | undefined) => esIglesia(rol) && c?.inscripcion_abierta === false;
/** Con la inscripción cerrada, las iglesias aún corrigen los datos hasta el día de inicio del campamento (inclusive). */
export const correccionCerrada = (rol: Rol, c: Campamento | undefined, hoy = hoyCR()) =>
  inscripcionCerrada(rol, c) && !(c?.fecha_inicio && hoy <= c.fecha_inicio);
/** Eliminar: con la inscripción abierta, o si se cerró sola por cupo lleno (la baja libera el lugar) hasta el día de inicio. */
export const puedeEliminar = (rol: Rol, c: Campamento | undefined, hoy = hoyCR()) =>
  puedeEscribir(rol) && (!inscripcionCerrada(rol, c) || (!!c?.cerrada_por_cupo && !correccionCerrada(rol, c, hoy)));
export const enCampamento = (e: Estado) => e === 'aprobado' || e === 'pendiente_revision';

export function fichaVacia(perfil: Perfil): Ficha {
  return {
    iglesia_id: perfil.iglesia_id, campamento_id: perfil.campamento_id, tipo: null,
    nombre: '', apellido: '', segundo_apellido: '', telefono: '', telefono_de: '', telefono_de_otro: '', genero: null, dia: '', mes: '', anio: '',
    encargado_nombre: '', cedula: '', limites_actividades: [], padecimientos: null, padecimientos_detalle: '',
    alergias: null, alergias_detalle: [], emergencia1_nombre: '', emergencia1_telefono: '',
    emergencia2_nombre: '', emergencia2_telefono: '', autoriza_traslado: null,
    retiro1_nombre: '', retiro1_telefono: '', retiro2_nombre: '', retiro2_telefono: '',
  };
}

// ── Fechas y edad ──
export function hoyCR(d = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Fecha ISO (AAAA-MM-DD) a partir de día, mes y año, o null si no existe (31 de febrero, etc.). */
export function fechaISO(dia: string, mes: string, anio: string): string | null {
  if (!/^\d{1,2}$/.test(dia) || !/^\d{1,2}$/.test(mes) || !/^\d{4}$/.test(anio)) return null;
  const iso = `${anio}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
  const d = new Date(iso + 'T12:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

/** Años cumplidos en la fecha de referencia (mismo cálculo que la base de datos). */
export function edadEn(nacimiento: string, referencia: string): number | null {
  if (nacimiento > referencia) return null;
  const [an, mn, dn] = nacimiento.split('-').map(Number);
  const [ar, mr, dr] = referencia.split('-').map(Number);
  return ar - an - (mr < mn || (mr === mn && dr < dn) ? 1 : 0);
}

/** Fecha contra la que se calcula la edad: inicio del campamento, o la fecha del registro. */
export function fechaReferencia(c: Campamento | undefined, creadoEn?: string | null): string {
  if (c?.fecha_inicio) return c.fecha_inicio;
  return creadoEn ? hoyCR(new Date(creadoEn)) : hoyCR();
}

export function fueraDeRango(edad: number | null, tipo: Tipo | null, c: Campamento | undefined): boolean {
  return edad !== null && tipo === 'campista' && c?.edad_min != null && c.edad_max != null && (edad < c.edad_min || edad > c.edad_max);
}

// ── Qué se pregunta según tipo y edad ──
export function camposVisibles(tipo: Tipo | null, edad: number | null) {
  const campista = tipo === 'campista';
  const menor = campista && (edad === null || edad < 18);
  // De quién es el teléfono: cualquier menor de edad (o un campista sin fecha todavía).
  const telefonoDe = edad !== null ? edad < 18 : campista;
  // Campistas: siempre la cédula; el nombre del padre, madre o encargado solo para menores.
  return { cedula: campista, encargado: menor, retiro: menor, cedulaDelEncargado: menor, telefonoDe };
}

/** Opciones para «¿De quién es este teléfono?» (menores de edad). */
export const DUENOS_TELEFONO = ['Propio', 'Madre', 'Padre', 'Encargado legal', 'Otra persona'] as const;
export const OTRA_PERSONA = 'Otra persona';

export function tiposDisponibles(rol: Rol, c: Campamento | undefined): Tipo[] {
  const base: Tipo[] = c ? c.tipos_permitidos : ['campista', 'lider', 'staff'];
  return base.filter(t => t !== 'staff' || esAdmin(rol));
}

/** Orden de los campamentos en toda la app: por fecha de inicio; los que no tienen fecha (y Obreros) van al final. */
export function porFecha(a: Campamento, b: Campamento): number {
  if (a.es_grupal !== b.es_grupal) return a.es_grupal ? 1 : -1;
  const fa = a.fecha_inicio ?? '9999', fb = b.fecha_inicio ?? '9999';
  return fa < fb ? -1 : fa > fb ? 1 : a.orden - b.orden;
}

/** Campamentos que el usuario puede elegir en el formulario individual. */
export function campamentosElegibles(perfil: Perfil, campamentos: Campamento[]): Campamento[] {
  const activos = campamentos.filter(c => c.activo).sort(porFecha);
  if (perfil.rol === 'iglesia_campamento') return activos.filter(c => c.id === perfil.campamento_id);
  if (perfil.rol === 'iglesia_general') return activos.filter(c => !c.es_grupal);
  return activos;
}

export function costo(costos: Costo[], campamentoId: number | null, tipo: Tipo | null): number | null {
  if (campamentoId == null || !tipo) return null;
  if (tipo === 'staff') return 0;
  return costos.find(k => k.campamento_id === campamentoId && k.tipo === tipo)?.monto ?? null;
}

export const colones = (n: number) => '₡' + n.toLocaleString('es-CR').replace(/ | |,/g, ' ');
/** Monto de un pago para mostrar; el monto es opcional. */
export const montoPago = (n: number | null) => n === null ? 'sin monto' : colones(n);

// ── Normalización y validación ──
export const limpiar = (t: string) => t.replace(/\s+/g, ' ').trim();
export const soloTelefono = (t: string) => t.replace(/[^0-9+]/g, '');
const telefonoOk = (t: string) => /^\+?[0-9]{8,15}$/.test(soloTelefono(t));
const cedulaOk = (t: string) => /^[0-9A-Za-z-]{5,25}$/.test(t.replace(/\s/g, ''));

export type Errores = Partial<Record<keyof Ficha | 'fecha', string>>;

export function validar(f: Ficha, c: Campamento | undefined, referencia: string): Errores {
  const e: Errores = {};
  const requerido = (k: keyof Ficha, etiqueta: string, max = 120) => {
    const v = limpiar(String(f[k] ?? ''));
    if (!v) e[k] = `Falta ${etiqueta}.`;
    else if (v.length > max) e[k] = `Máximo ${max} caracteres.`;
  };
  if (f.iglesia_id == null) e.iglesia_id = 'Elige la iglesia.';
  if (f.campamento_id == null) e.campamento_id = 'Elige el campamento.';
  if (!f.tipo) e.tipo = 'Elige el tipo de registro.';
  requerido('nombre', 'el nombre', 60);
  requerido('apellido', 'el apellido', 60);
  requerido('segundo_apellido', 'el segundo apellido', 60);
  if (!telefonoOk(f.telefono)) e.telefono = 'Escribe un teléfono de al menos 8 dígitos.';
  if (!f.genero) e.genero = 'Elige el género.';

  const nacimiento = fechaISO(f.dia, f.mes, f.anio);
  const edad = nacimiento ? edadEn(nacimiento, referencia) : null;
  if (camposVisibles(f.tipo, edad).telefonoDe) {
    if (!f.telefono_de) e.telefono_de = 'Indica de quién es este teléfono.';
    else if (f.telefono_de === OTRA_PERSONA && !limpiar(f.telefono_de_otro)) e.telefono_de_otro = 'Escribe de quién es el teléfono.';
    else if (limpiar(f.telefono_de_otro).length > 60) e.telefono_de_otro = 'Máximo 60 caracteres.';
  }
  if (!f.dia || !f.mes || !f.anio) e.fecha = 'Completa día, mes y año de nacimiento.';
  else if (!nacimiento) e.fecha = 'Esa fecha no existe.';
  else if (edad === null) e.fecha = 'La fecha de nacimiento no puede ser futura.';
  else if (edad > 120) e.fecha = 'Revisa el año de nacimiento.';

  const ver = camposVisibles(f.tipo, edad);
  if (ver.encargado) requerido('encargado_nombre', 'el nombre del padre, madre o encargado legal');
  if (ver.cedula) {
    if (!cedulaOk(f.cedula)) e.cedula = f.cedula.trim() ? 'La cédula solo puede tener números, letras y guiones (5 a 25).' : 'Falta la cédula.';
  }
  if (f.padecimientos === null) e.padecimientos = 'Indica si tiene padecimientos.';
  else if (f.padecimientos) requerido('padecimientos_detalle', 'el detalle de los padecimientos', 1000);
  if (f.alergias === null) e.alergias = 'Indica si tiene alergias a medicamentos.';
  else if (f.alergias && f.alergias_detalle.length === 0) e.alergias_detalle = 'Agrega al menos un medicamento.';
  if (f.limites_actividades.length > 30) e.limites_actividades = 'Máximo 30 actividades.';
  if (f.alergias_detalle.length > 30) e.alergias_detalle = 'Máximo 30 medicamentos.';

  requerido('emergencia1_nombre', 'el nombre del contacto de emergencia');
  if (!telefonoOk(f.emergencia1_telefono)) e.emergencia1_telefono = 'Escribe un teléfono de al menos 8 dígitos.';
  par(e, f, 'emergencia2_nombre', 'emergencia2_telefono');
  if (f.autoriza_traslado === null) e.autoriza_traslado = 'Indica si autoriza el traslado.';
  if (ver.retiro) {
    requerido('retiro1_nombre', 'el nombre de quien retira');
    if (!telefonoOk(f.retiro1_telefono)) e.retiro1_telefono = 'Escribe un teléfono de al menos 8 dígitos.';
    par(e, f, 'retiro2_nombre', 'retiro2_telefono');
  }
  if (c?.es_grupal) e.campamento_id = 'Este campamento se registra solo por cantidad.';
  return e;
}

function par(e: Errores, f: Ficha, nombre: keyof Ficha, telefono: keyof Ficha) {
  const n = limpiar(String(f[nombre])), t = String(f[telefono]).trim();
  if (n && !t) e[telefono] = 'Falta el teléfono.';
  else if (!n && t) e[nombre] = 'Falta el nombre.';
  else if (t && !telefonoOk(t)) e[telefono] = 'Escribe un teléfono de al menos 8 dígitos.';
}

/** Fila para guardar en public.registros. Omite lo que no aplica, igual que la base de datos. */
export function aFila(f: Ficha, edad: number | null) {
  const ver = camposVisibles(f.tipo, edad);
  const o = (t: string) => limpiar(t) || null;
  const tel = (t: string) => soloTelefono(t) || null;
  return {
    iglesia_id: f.iglesia_id!, campamento_id: f.campamento_id!, tipo: f.tipo!,
    nombre: limpiar(f.nombre), apellido: limpiar(f.apellido), segundo_apellido: limpiar(f.segundo_apellido),
    telefono: soloTelefono(f.telefono), genero: f.genero!,
    telefono_de: ver.telefonoDe ? (f.telefono_de === OTRA_PERSONA ? limpiar(f.telefono_de_otro) : f.telefono_de) || null : null,
    fecha_nacimiento: fechaISO(f.dia, f.mes, f.anio)!,
    // Mayores de edad: no se pide, pero se conserva el que ya tuviera guardado.
    encargado_nombre: ver.cedula ? o(f.encargado_nombre) : null,
    cedula: ver.cedula ? f.cedula.replace(/\s/g, '').toUpperCase() : null,
    limites_actividades: f.limites_actividades,
    padecimientos: f.padecimientos!, padecimientos_detalle: f.padecimientos ? o(f.padecimientos_detalle) : null,
    alergias: f.alergias!, alergias_detalle: f.alergias ? f.alergias_detalle : [],
    emergencia1_nombre: limpiar(f.emergencia1_nombre), emergencia1_telefono: soloTelefono(f.emergencia1_telefono),
    emergencia2_nombre: o(f.emergencia2_nombre), emergencia2_telefono: tel(f.emergencia2_telefono),
    autoriza_traslado: f.autoriza_traslado!,
    retiro1_nombre: ver.retiro ? o(f.retiro1_nombre) : null, retiro1_telefono: ver.retiro ? tel(f.retiro1_telefono) : null,
    retiro2_nombre: ver.retiro ? o(f.retiro2_nombre) : null, retiro2_telefono: ver.retiro ? tel(f.retiro2_telefono) : null,
  };
}
export type Fila = ReturnType<typeof aFila>;

/** Ficha editable a partir de un registro guardado. */
export function desdeFila(r: Fila): Ficha {
  const [anio, mes, dia] = r.fecha_nacimiento.split('-');
  const s = (v: string | null) => v ?? '';
  return {
    iglesia_id: r.iglesia_id, campamento_id: r.campamento_id, tipo: r.tipo,
    nombre: r.nombre, apellido: r.apellido, segundo_apellido: r.segundo_apellido, telefono: r.telefono, genero: r.genero,
    ...telefonoDeGuardado(r.telefono_de),
    dia: String(Number(dia)), mes: String(Number(mes)), anio,
    encargado_nombre: s(r.encargado_nombre), cedula: s(r.cedula), limites_actividades: r.limites_actividades ?? [],
    padecimientos: r.padecimientos, padecimientos_detalle: s(r.padecimientos_detalle),
    alergias: r.alergias, alergias_detalle: r.alergias_detalle ?? [],
    emergencia1_nombre: r.emergencia1_nombre, emergencia1_telefono: r.emergencia1_telefono,
    emergencia2_nombre: s(r.emergencia2_nombre), emergencia2_telefono: s(r.emergencia2_telefono),
    autoriza_traslado: r.autoriza_traslado,
    retiro1_nombre: s(r.retiro1_nombre), retiro1_telefono: s(r.retiro1_telefono),
    retiro2_nombre: s(r.retiro2_nombre), retiro2_telefono: s(r.retiro2_telefono),
  };
}

/** Valor guardado de «telefono_de» → opción elegida y, si no es una de las fijas, el texto de «Otra persona». */
export function telefonoDeGuardado(v: string | null): Pick<Ficha, 'telefono_de' | 'telefono_de_otro'> {
  if (!v) return { telefono_de: '', telefono_de_otro: '' };
  return (DUENOS_TELEFONO as readonly string[]).includes(v) && v !== OTRA_PERSONA
    ? { telefono_de: v, telefono_de_otro: '' } : { telefono_de: OTRA_PERSONA, telefono_de_otro: v };
}

/** Lista editable (actividades, alergias): agrega un ítem sin duplicados (ignorando mayúsculas y tildes). */
export function agregarItem(lista: string[], texto: string): string[] {
  const v = limpiar(texto).slice(0, 80);
  const clave = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (!v || lista.some(x => clave(x) === clave(v))) return lista;
  return [...lista, v];
}

// ── Mensajes de error de la base de datos ──
const RESTRICCIONES: Record<string, string> = {
  campista_encargado: 'Falta la cédula o, para menores de edad, el nombre del encargado legal.',
  menor_retiro: 'Para menores de edad falta el contacto de retiro.',
  menor_telefono_de: 'Para menores de edad indica de quién es el teléfono.',
  retiro2_completo: 'El segundo contacto de retiro necesita nombre y teléfono.',
  emergencia2_completo: 'El segundo contacto de emergencia necesita nombre y teléfono.',
  padecimientos_detalle_requerido: 'Falta el detalle de los padecimientos.',
  alergias_detalle_requerido: 'Agrega al menos una alergia a medicamentos.',
};
export function mensajeError(err: { code?: string; message?: string } | null | undefined): string {
  if (!err) return 'No se pudo guardar. Intenta de nuevo.';
  if (err.code === '42501') return 'Tu usuario no tiene permiso para guardar en esa iglesia o campamento.';
  const restriccion = /constraint "([a-z0-9_]+)"/.exec(err.message ?? '')?.[1];
  if (restriccion && RESTRICCIONES[restriccion]) return RESTRICCIONES[restriccion];
  // Mensajes propios de la base de datos (en español, sin detalles técnicos).
  if ((err.code === '23514' || err.code === 'P0001') && err.message && !restriccion) return err.message;
  if (err.code === '23514') return 'Revisa los datos: alguno no tiene el formato esperado.';
  if (/fetch|network/i.test(err.message ?? '')) return 'Sin conexión. Revisa tu internet e intenta de nuevo.';
  return 'No se pudo guardar. Intenta de nuevo.';
}

/** Cuánto se sale una edad del rango del campamento: «2 años mayor», «1 año menor»; null si está dentro. */
export function diferenciaEdad(edad: number, min: number | null, max: number | null): string | null {
  const plural = (n: number) => `${n} ${n === 1 ? 'año' : 'años'}`;
  if (max !== null && edad > max) return `${plural(edad - max)} mayor`;
  if (min !== null && edad < min) return `${plural(min - edad)} menor`;
  return null;
}
