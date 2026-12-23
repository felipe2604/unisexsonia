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
3. Aplicar la migración inicial incluida en `drizzle/`:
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

El proyecto contiene la estructura y pantallas de gestión, autenticación privada con credenciales, gestión de clientes, catálogo, operaciones, cobros, inventario, caja, configuración y estadísticas. La migración PostgreSQL inicial está generada, pero todavía debe aplicarse a una base de datos real. La aplicación requiere dependencias instaladas, variables de entorno válidas y una conexión a PostgreSQL para ejecutarse; las pruebas de extremo a extremo y la conexión a Neon aún no se han validado.

## Base de datos

El modelo usa importes PostgreSQL `numeric` y conserva copias de conceptos e impuestos en las líneas y snapshots de documentos. Revisa el SQL de `drizzle/` antes de aplicarlo, especialmente en bases con datos existentes. `DATABASE_URL` debe estar definida también al compilar la aplicación.

## Despliegue

El proyecto está preparado para alojarse en Vercel con `DATABASE_URL` y `AUTH_SECRET` (o el alias compatible `NEXTAUTH_SECRET`) configurados como variables de entorno. Configura ambos nombres solo si usas una configuración separada para NextAuth; el valor debe ser el mismo secreto largo. No se ha creado ni desplegado ningún recurso. Los límites, disponibilidad y condiciones comerciales del plan gratuito de Vercel pueden cambiar; verifica las condiciones oficiales vigentes antes de depender de él en producción.

**Facturación fiscal pendiente:** aún no se emiten facturas, facturas rectificativas, PDF ni tickets fiscales. El cobro solo registra el pago y avisa que no genera un documento fiscal. No se declara cumplimiento de VERI*FACTU ni de otros requisitos fiscales; valida normativa y certificación antes de usarlo con operaciones reales.
