# Peluquería Unisex Sonia

Aplicación web privada para la gestión diaria de una peluquería en España.

## Desarrollo local

1. Instalar dependencias:
   ```bash
   npm install
   ```
2. Crear el archivo de entorno y completar sus valores:
   ```bash
   copy .env.example .env.local
   ```
   Usa una URL de PostgreSQL de Neon, un `AUTH_SECRET` aleatorio y define `ADMIN_NAME`, `ADMIN_EMAIL` y `ADMIN_PASSWORD` para el alta inicial.
3. Aplicar las migraciones incluidas en `drizzle/`:
   ```bash
   npm run db:migrate
   ```
   Ejecuta `npm run db:generate` después de cambiar el esquema.
4. Crear el administrador inicial (solo funciona cuando la tabla de usuarios está vacía):
   ```bash
   npm run db:seed
   ```
5. Iniciar el servidor:
   ```bash
   npm run dev
   ```

El acceso se realiza en `/login`. No existe registro público. Nunca guardes `.env.local` en Git.

## Estado actual

El proyecto contiene autenticación privada con credenciales, gestión de clientes y servicios, agenda de citas con avisos de solapamiento, operaciones, cobros, inventario, caja, configuración, estadísticas y documentos internos de prueba. Incluye PDF y ticket imprimible para facturas completas, simplificadas y rectificativas. Estos documentos no tienen validez fiscal ni acreditan cumplimiento VERI*FACTU.

También incluye gestión avanzada de usuarios, historial de operaciones por cliente, cancelación de operaciones abiertas o pendientes con reversión de consumos, y combinaciones de servicios.

Desde la edición se pueden eliminar definitivamente clientes, productos y servicios sin datos relacionados. Si tienen citas, operaciones, movimientos de inventario o asociaciones, se ofrece desactivarlos para conservar el historial; los registros inactivos pueden reactivarse. El cliente genérico está protegido. La eliminación de productos y servicios requiere permisos de administrador.

Los listados ocultan los registros inactivos por defecto; marca **Mostrar inactivos** para incluirlos. En productos y servicios esta opción está disponible para administradores.

En productos y servicios se puede alternar entre tarjetas y listado. En el listado, pulsa **Nombre** para cambiar entre orden ascendente y descendente.

En **Agenda**, al confirmar una cita se crea su operación y se añade automáticamente el servicio reservado. Si ya existe una operación abierta, se reutiliza sin duplicar el servicio; si está pendiente de cobro o cobrada y no contiene ese servicio, hay que revisarla antes de confirmar. Cambiar después el servicio de la cita no modifica las líneas de la operación: hay que revisarlas manualmente. También se puede abrir una operación manualmente desde la cita y añadir otros servicios o productos. Desde **Operaciones en curso** se gestionan las operaciones anteriores, se finalizan y se cobran, incluso las que no proceden de una cita. Finalizar la cita sigue siendo una acción independiente.

La campana muestra, agrupados por cita, los avisos de citas programadas o confirmadas desde hoy en horario de Madrid: pendientes de confirmar, sin operación o cuya operación no contiene el servicio reservado. Una operación cancelada cuenta como ausente. Pulsa un aviso para editar la cita y confirmarla o revisar su operación. Los avisos se actualizan automáticamente y desaparecen al resolverlos.

La portada resume la semana en horario de Madrid, del lunes a hoy: las operaciones y clientes corresponden a servicios finalizados (pendientes de cobro o cobrados), mientras que los ingresos corresponden a pagos registrados en ese periodo. Los servicios se agrupan por descripción y cantidad.

## Datos de demostración

Para cargar una batería adicional e idempotente de clientes, servicios, productos y operaciones:

```bash
npm run db:seed-demo
```

El script usa el prefijo `PRUEBA` y no elimina datos existentes.

## Base de datos

El modelo usa importes PostgreSQL `numeric` y conserva copias de conceptos e impuestos en las líneas y snapshots de documentos. Revisa el SQL de `drizzle/` antes de aplicarlo, especialmente en bases con datos existentes. `DATABASE_URL` debe estar definida también al compilar la aplicación.

La migración `0001_furry_greymalkin.sql` añade el almacenamiento de citas. En instalaciones existentes, aplica las migraciones pendientes con `npm run db:migrate` antes de usar la agenda.

### Copias de seguridad e importación

En **Configuración → Copias de seguridad**, un administrador puede descargar una copia JSON o importar un archivo de confianza. Ambos endpoints (`POST /api/backups/export` y `POST /api/backups/import`) requieren sesión administrativa vigente y `Origin` del mismo origen. Las respuestas no se almacenan en caché.

Las copias **no están cifradas**: incluyen datos sensibles de clientes/negocio, usuarios, permisos y **hashes de contraseñas**. Guárdalas con acceso restringido y cifrado de disco, no las envíes por correo ni las añadas a Git. Un archivo modificado puede incorporar cuentas administrativas: importa exclusivamente copias de confianza. La huella del esquema sirve para compatibilidad, no como firma de autenticidad.

Se exportan únicamente las tablas propias de `public`, mediante una lista explícita (incluidas las preferencias de agenda); nunca `neon_auth` ni otras tablas del proveedor. Incluye versión del formato, fecha UTC, definición/huella del esquema e historial de migraciones aplicado. No incluye secretos de entorno, roles PostgreSQL, archivos externos, esquema SQL restaurable ni identidades gestionadas de Neon.

La importación exige exactamente el mismo esquema e historial aplicado (no transforma versiones). Es una transacción de inserción: conserva IDs, omite solo filas completamente idénticas y nunca modifica ni elimina registros existentes. Un mismo ID con datos diferentes, una colisión de índice único (incluidos correo, cliente genérico y configuración única), una referencia ausente o un dato inválido cancela toda la importación. No se reasignan IDs ni se concilian contadores, existencias o saldos. No es una restauración destructiva ni una herramienta para fusionar instalaciones independientes; ante conflictos revisa el origen de los datos, sin borrar datos actuales para forzarla. Exporta una copia actual antes de importar.

Límite por copia: **20 MiB y 100.000 filas**; sin compresión. La lectura de importación se limita aunque falte `Content-Length`. La exportación usa una instantánea consistente; la importación bloquea las escrituras sobre las tablas propias, por lo que debe hacerse en mantenimiento. Hay límites de tiempo de consulta/bloqueo y posibles límites menores del alojamiento/proxy (por ejemplo, tamaño de petición/respuesta y duración en Vercel). Para bases mayores hace falta una solución operativa diferente; no se ofrece carga fragmentada. La prueba de integración con PostgreSQL real debe ejecutarse en una base desechable antes de usar datos reales.

`npm run db:migrate` **primero** exporta la base indicada por `DATABASE_URL_UNPOOLED` o por la URL directa derivada de `DATABASE_URL` (igual que Drizzle) a una carpeta de datos local del usuario (`%LOCALAPPDATA%/peluqueria-unisex-sonia/backups` en Windows; `~/.local/state/peluqueria-unisex-sonia/backups` por defecto en otros sistemas). Define `APP_BACKUP_DIR` para elegir otra ubicación protegida. Solo inicia Drizzle si la exportación, escritura y sincronización a disco terminan bien. También funciona antes de la primera migración, guardando la lista vacía de tablas existentes. Las copias anteriores a cambios de esquema solo son importables en una instalación con aquel mismo esquema/historial. El archivo se conserva si Drizzle falla. No hay rotación automática: controla espacio y retención; en Windows se usan los permisos ACL heredados de la carpeta (los permisos POSIX 0600/0700 se aplican donde el sistema los admite). Conserva otra copia protegida fuera del equipo. No ejecutes `drizzle-kit migrate` directamente si necesitas esta protección.

## Despliegue

El proyecto está preparado para alojarse en Vercel con `DATABASE_URL` y `AUTH_SECRET` (o el alias compatible `NEXTAUTH_SECRET`) configurados como variables de entorno. Configura ambos nombres solo si usas una configuración separada para NextAuth; el valor debe ser el mismo secreto largo. No se ha creado ni desplegado ningún recurso. Los límites, disponibilidad y condiciones comerciales del plan gratuito de Vercel pueden cambiar; verifica las condiciones oficiales vigentes antes de depender de él en producción.

**Facturación fiscal pendiente:** aún no se emiten facturas, facturas rectificativas, PDF ni tickets fiscales. El cobro solo registra el pago y avisa que no genera un documento fiscal. No se declara cumplimiento de VERI*FACTU ni de otros requisitos fiscales; valida normativa y certificación antes de usarlo con operaciones reales.
