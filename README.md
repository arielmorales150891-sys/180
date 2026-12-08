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
