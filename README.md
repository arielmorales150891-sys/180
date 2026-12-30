# 180

Base de datos 180 grados CR

## Campamentos 180° · Compañerismo AVANCE

Registro de campistas por iglesia. Incluye un directorio de 31 iglesias, siete grupos de edad y el retiro de obreros y pastores.

## Iniciar el servidor

Se requiere Node.js 22.13 o posterior. Ejecutar `npm start` y abrir la dirección que imprime el servidor. Para obtener una clave de administración general, ejecutar `node server/admin.mjs` en el mismo servidor e ingresar con esa clave en **Iniciar sesión**.

Cada iglesia tiene su propio archivo SQLite en el directorio privado `.data/`. El servidor de producción debe utilizar almacenamiento persistente, HTTPS y copias de seguridad privadas. Configurar `DATA_DIR`, `HOST`, `PORT` y `PUBLIC_ORIGIN` según el alojamiento. El directorio de datos debe quedar fuera de la raíz pública.

## Registro y permisos

El administrador general consulta todas las iglesias y crea claves desde **Administrar accesos**. Una clave general de iglesia abre todos sus grupos y su retiro. Una clave por edades abre únicamente los grupos asignados en esa iglesia. Cada clave puede permitir solo consulta o también inscripción y edición. Revocar un acceso desactiva sus sesiones y futuros ingresos. Las claves son reutilizables. Las invitaciones de la versión anterior conservan su vencimiento y canje único. La edad se calcula al inscribirse con la fecha de Costa Rica. El permiso de participación y el de uso de imagen se llevan por separado. La ficha registra lo recibido por el encargado y el ministerio custodia el consentimiento original.

## Verificar

`npm test` comprueba inscripción, límites de edad, aislamiento, invitaciones y edición concurrente. `npm run build` genera la versión para Sites. En Sites, los registros se conservan en almacenamiento privado con un espacio por iglesia y la cuenta propietaria identificada por `ADMIN_EMAIL` puede generar una clave de administración desde la pantalla de ingreso. Los datos y las claves se configuran en el servidor privado.

## Nueva versión sobre Supabase (en construcción)

La aplicación se está reconstruyendo sobre Supabase (Postgres, Auth y Storage). La versión anterior (`server/`, `public/`) se mantiene hasta que la nueva interfaz la reemplace.

- `supabase/migrations/`: esquema, datos iniciales (33 iglesias, 8 campamentos, costos) y bucket privado `documentos`. Toda la seguridad por iglesia, campamento y rol se aplica en la base de datos con RLS.
- `supabase/tests/rls.sql`: pruebas de aislamiento y reglas del formulario. Corren dentro de una transacción que se revierte, tanto en local como en el proyecto real.
- `npm run test:db`: levanta un Postgres temporal, aplica las migraciones y corre las pruebas (requiere los binarios de PostgreSQL y no se puede ejecutar como root).

Reglas principales: la edad se calcula a la fecha de inicio del campamento (o a la fecha de registro si no está definida); un campista fuera del rango de edad se guarda en estado `pendiente_revision` hasta que un admin lo acepte; Staff solo lo registra un admin y su costo es 0; el ID de registro son las iniciales de nombre y apellidos más un número de 6 dígitos.

La hoja de usuarios con contraseñas no se guarda en el repositorio (`*.xlsx` está en `.gitignore`).

### Cuentas de usuario

`scripts/crear-cuentas.py` genera las cuentas a partir de la hoja «Usuarios» del Excel original (solo la relación cuenta → iglesia/campamento; sus contraseñas se ignoran). Produce contraseñas nuevas aleatorias, un SQL con solo los hashes bcrypt y un Excel privado para entregar a los coordinadores. Ninguno de esos archivos va al repositorio. Los usuarios inician sesión con su nombre de usuario; internamente el correo es `usuario@usuarios.registro180.invalid`, un dominio reservado que nunca recibe correos.

### Aplicación web (`web/`)

Formulario de registro y lista de inscritos, hecha con Vite + React y conectada al proyecto de Supabase.

```bash
cd web && npm install && npm run dev      # http://localhost:5180
npm test                                  # reglas del formulario (vitest)
npm run build && npm run preview          # versión de producción
```

Prueba de punta a punta contra Supabase (crea registros con apellido «Prueba-E2E», que hay que borrar después):
`E2E_CLAVES='{"usuario":"contraseña",…}' node e2e/flujo.mjs [carpeta-capturas]`, con la app servida en el puerto 5180.
Las contraseñas salen del archivo privado de cuentas; nunca se guardan en el repositorio.

### Documentos (Permiso firmado y Foto de cédula)

- Se adjuntan desde el formulario del registro (foto, PDF o Word, máximo 10 MB). En el celular se puede tomar la foto directamente.
- Las fotos grandes se reducen en el navegador antes de subirlas (máximo 2000 px, JPEG), para que pesen ~10 veces menos.
- Van al bucket privado `documentos`, en la carpeta del registro. Solo se abren con enlaces firmados que vencen a los 10 minutos; el bucket no tiene URL pública.
- Quien puede ver el registro puede ver sus documentos (su iglesia o campamento, la administración y Enfermería); solo quien puede editarlo los sube, reemplaza o quita. Enfermería no puede cambiarlos.
- Si faltan en un campista, el registro se guarda igual y queda marcado en la lista.
- Al reemplazar, quitar o eliminar el registro, se borran los archivos anteriores.
- Prueba de punta a punta: `node e2e/documentos.mjs <carpeta-con-archivos-de-prueba> [carpeta-capturas]` (ver el encabezado del script).

### Panel de administración

Menú para Admin 180 y Admin Configuración:

- **Asistencia**: tabla por iglesia y campamento (campistas y líderes por género, Staff, Obreros y pastores, totales y costo), con subtotal por iglesia y total general. Un clic en la iglesia abre su detalle; un clic en el campamento abre sus campistas. Se exporta a Excel.
- **Campistas**: la lista de registros, con filtros por campamento e iglesia.
- **Advertencias**: campistas cuya edad (a la fecha de inicio del campamento) no corresponde al rango. El menú muestra cuántas hay pendientes. Se aceptan una por una, varias a la vez o desde la ficha del registro, y se pueden devolver a pendiente. La pestaña «Aceptadas» dice quién aceptó cada una y cuándo. Si cambia la fecha de nacimiento, el campamento o el tipo, la advertencia se reabre. Las iglesias ven sus registros pendientes resaltados en amarillo, pero solo la administración puede aceptarlos; la base de datos lo impide aunque se intente por la API.
- **Finanzas**: por iglesia, costo total, pagado y saldo. En el detalle de una iglesia se agrega un pago a cada línea iglesia/campamento y se ven y anulan sus pagos. Exporta a Excel (resumen, detalle y pagos) y se abre en una pestaña ampliada.
- **Registrar pago**: iglesia, campamento, monto, fecha (hoy por defecto) y detalle libre. El monto es opcional: un pago se puede anotar solo con el detalle (por ejemplo, «comprobante pendiente»), y entonces no suma a lo pagado. Debe tener monto o detalle. Cada pago se puede editar (iglesia, campamento, monto, fecha y detalle) o eliminar, desde aquí o desde el detalle de la iglesia en Finanzas. Solo la administración ve, registra, edita y elimina pagos.
- **Configuración** (solo Admin Configuración):
  - Campamentos: fechas, rango de edad, costos por tipo y activo. Al cambiar la fecha de inicio o el rango, la edad y el estado de los registros se recalculan solos.
  - Campamentos nuevos: se crean opcionalmente con una cuenta por iglesia.
  - Inscripción y cupos: con la inscripción cerrada, las iglesias no agregan, eliminan ni cambian de campamento, pero corrigen datos y documentos hasta el día de inicio del campamento (inclusive). En Obreros y pastores la cantidad queda fija. Al ocuparse el último cupo la inscripción se cierra sola y se reabre sola si se libera un lugar o sube el cupo. La que se cierra a mano solo se reabre a mano. Si se cerró por cupo lleno, las iglesias sí pueden eliminar a los suyos hasta el día de inicio. Si se reabre con el cupo lleno, lo nuevo queda en lista de espera.
  - Iglesias: agregar, opcionalmente con sus cuentas; renombrar; desactivar.
  - Cuentas: crear, generar contraseña nueva (cierra las sesiones abiertas) y desactivar.
  - Cierre de temporada: borra todos los documentos.
  - Las contraseñas se generan en el servidor, se guardan solo como hash y se muestran una única vez, con descarga a Excel.

### Rol de turnos de Enfermería

La cuenta **Admin Enfermería** (rol `enfermeria_admin`, se crea en Configuración → Cuentas) ve lo mismo que Enfermería y además tiene **Rol de turnos**: un calendario con los días de cada campamento y dos turnos por día, AM y PM (de 7 a. m. a 2 p. m. y de 2 p. m. a 8 p. m., salvo que se cambien en **Horarios**: en general, para un campamento o para un solo día; vale el más específico). Si un campamento sale el mismo día que otro entra, AM es del que sale y PM del que entra. Ahí agrega al personal (con su teléfono, para llamar o escribir por WhatsApp; no sale en los PDF), asigna turnos y genera el PDF (de todos los campamentos, de uno o de una persona) para compartirlo. Cada PDF lleva número de versión; si el rol cambia, la app avisa y al generarlo de nuevo sube la versión. El PDF sale de lo que esté elegido arriba: todo el equipo o una persona, todos los campamentos o uno, o una hoja por persona. La cuenta de Enfermería consulta el mismo calendario y descarga los PDF, sin poder editar ni crear versiones. Lo consultan igual, en **Enfermería**, la administración y los directores de todos los campamentos; el director de un campamento solo ve quién está en el suyo y su teléfono, sin PDF. Las cuentas de iglesia no ven el rol. **Ver calendario en pestaña aparte** abre solo el calendario completo, sin menú ni filtros. **PDF del calendario** lo genera en una hoja horizontal, con los horarios arriba y los turnos asignados y por asignar.

Enfermería y las cuentas de iglesia no ven el panel. La base de datos también lo impide: los pagos y las funciones de cuentas están restringidos por rol.

Fechas 2027 cargadas (la edad se calcula a la fecha de inicio): 17-19 años 8–10 ene · 13-14 años 11–13 ene · 11-12 años 14–16 ene · 9-10 años 16–17 ene · 6-8 años 18 ene · 15-16 años 19–21 ene · 20-25 años 22–24 ene · Obreros y pastores 25–29 ene.

Prueba de punta a punta: `node e2e/panel.mjs <carpeta-con-archivos-de-prueba> [carpeta-capturas]`. Crea cuentas, un campamento y una iglesia de prueba: al terminar, corre `e2e/limpiar.sql` en el editor SQL de Supabase.

Prueba de las advertencias: `node e2e/advertencias.mjs [carpeta-capturas]`. Borra sus propios registros al terminar.

### Publicación (GitHub Pages)

La app se publica sola en https://arielmorales150891-sys.github.io/180/ cada vez que cambia `web/` en `main` (`.github/workflows/publicar-web.yml`: instala, corre las pruebas, construye y publica).
Se configura una sola vez en GitHub: Settings → Pages → Source: «GitHub Actions».
