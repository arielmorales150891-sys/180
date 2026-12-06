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
