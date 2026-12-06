# 180

Base de datos 180 grados CR

## Campamentos 180° · Compañerismo AVANCE

Registro de campistas por iglesia. Incluye un directorio de 31 iglesias, siete grupos de edad y el retiro de obreros y pastores.

## Iniciar el servidor

Se requiere Node.js 22.13 o posterior. Ejecutar `npm start` y abrir la dirección que imprime el servidor. Para obtener una invitación de coordinación, ejecutar `node server/admin.mjs` en el mismo servidor y canjear el código en **Mi acceso**. El código vence en siete días y admite un solo uso.

Cada iglesia tiene su propio archivo SQLite en el directorio privado `.data/`. El servidor de producción debe utilizar almacenamiento persistente, HTTPS y copias de seguridad privadas. Configurar `DATA_DIR`, `HOST`, `PORT` y `PUBLIC_ORIGIN` según el alojamiento. El directorio de datos debe quedar fuera de la raíz pública.

## Registro y permisos

Coordinación crea y revoca invitaciones desde **Accesos**. Cada invitación corresponde a una sola iglesia. La edad se calcula al inscribirse con la fecha de Costa Rica. El permiso de participación y el de uso de imagen se llevan por separado. La ficha registra lo recibido por el encargado y el ministerio custodia el consentimiento original.

## Verificar

`npm test` comprueba inscripción, límites de edad, aislamiento, invitaciones y edición concurrente. `npm run build` genera la versión para Sites. En Sites, los registros se conservan en almacenamiento privado con un espacio por iglesia y la coordinación se identifica con la variable de servidor `ADMIN_EMAIL`.
