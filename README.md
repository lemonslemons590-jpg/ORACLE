# Luna Hombre — básicos y calzado para hombre

Tienda en línea para hombre, conectada a Oracle Database (por ejemplo, FreeSQL o Oracle Autonomous Database Free). Incluye catálogo con filtros, bolsa de compra, cuentas de clientes, pedidos, reseñas por producto y administración de productos (precio, imagen y disponibilidad).

## Requisitos

- Node.js 18 o posterior.
- Una base Oracle y sus datos de conexión (usuario, contraseña y DSN).
- Si el proveedor lo requiere, el archivo Wallet descargado desde el panel de la base.

## Configuración

1. Instala las dependencias: `npm install`.
2. Copia `.env.example` a `.env`.
3. Completa `ORACLE_USER`, `ORACLE_PASSWORD` y `ORACLE_DSN` con los datos del proveedor. Para una URL TCPS, conserva el formato `tcps://host:puerto/servicio` que te entrega el panel. Si el proveedor entrega un Wallet, guárdalo fuera del proyecto y configura `ORACLE_WALLET_DIR` y, si aplica, `ORACLE_WALLET_PASSWORD`. No subas el wallet ni `.env` al repositorio.
4. También se admite `ORACLE_CONNECT_STRING` para conexiones previas que usan un alias TNS; `ORACLE_DSN` tiene prioridad si ambos están definidos.
5. Genera un valor secreto aleatorio para `JWT_SECRET` (al menos 32 caracteres) y configura `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD`.
6. Prepara las tablas con `npm run setup`.
7. Crea el primer administrador con `npm run seed:admin`. El comando no modifica una cuenta existente.
   Si ya existe y necesitas sincronizar su contraseña con `SEED_ADMIN_PASSWORD`, ejecuta `npm run admin:reset-password`.
8. Carga o actualiza el catálogo ilustrativo con `npm run seed:products`: 4 camisas, 3 pantalones, 2 camisetas, 3 tenis y 2 zapatos casuales. El comando conserva el inventario existente, solo ajusta productos de muestra y omite la carga si ya hay productos reales. Los productos de muestra y pedidos que los incluyan se marcan como demostración.
9. Inicia el sitio con `npm start`. La tienda queda en `http://localhost:3000` y el panel en `http://localhost:3000/admin`.

Los clientes con cuenta pueden publicar una reseña de 1 a 5 estrellas por producto; pueden actualizarla y las reseñas se guardan en Oracle.

La aplicación acepta conexiones `TCPS` (TLS) en modo Thin de `node-oracledb`, sin Oracle Client. Usa Wallet solo si tu proveedor lo requiere. No guardes contraseñas, archivos Wallet o llaves en el código. En producción, configura `NODE_ENV=production` y sirve el sitio por HTTPS para habilitar las cookies seguras.

## Publicar desde GitHub en una laptop Windows

El workflow `.github/workflows/deploy.yml` despliega cada cambio enviado a `main` en una laptop Windows 11 x64 mediante un runner propio de GitHub Actions. La laptop debe estar encendida y conectada a Internet cuando corra el workflow. GitHub no aloja la página.

### Preparar la laptop una vez

1. Instala Node.js 18 o posterior para Windows x64 y comprueba que `node --version` y `npm --version` funcionen.
2. En el repositorio de GitHub abre **Settings → Actions → Runners → New self-hosted runner → Windows → x64**. Sigue las instrucciones de GitHub para descargar y configurar el runner. Instálalo como servicio de Windows con el mismo usuario de Windows que ejecutará la aplicación; inicia el servicio y confirma que aparezca como **Online** en GitHub.
3. En **Settings → Secrets and variables → Actions → New repository secret**, agrega `APP_ENV_FILE`. Su valor debe ser el contenido completo del `.env` de producción en varias líneas: `ORACLE_USER`, `ORACLE_PASSWORD`, `ORACLE_DSN`, `JWT_SECRET`, `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD`. La contraseña de administrador debe tener al menos 10 caracteres. Incluye `ORACLE_WALLET_DIR` y `ORACLE_WALLET_PASSWORD` solo si FreeSQL te entregó un Wallet.

El runner guardará la aplicación bajo `%USERPROFILE%\LunaTienda`, escribirá allí el `.env`, instalará dependencias, preparará tablas y creará el administrador solo si aún no existe. No subas `.env` ni credenciales al repositorio.

### Dar acceso desde otros dispositivos

Para una prueba rápida sin abrir puertos del router, instala `cloudflared` en la laptop (por ejemplo, con `winget install --id Cloudflare.cloudflared`) y ejecuta:

```powershell
cloudflared tunnel --url http://localhost:3000
```

La consola mostrará una URL HTTPS pública temporal `trycloudflare.com`. Déjala abierta junto con la laptop encendida y sin suspensión; la URL deja de funcionar al cerrar el túnel y puede cambiar al volver a ejecutarlo. La app se inicia automáticamente en cada despliegue.

Cada `git push` a `main` se despliega cuando el runner está Online. También puedes iniciarlo manualmente desde **Actions → Deploy to Windows laptop → Run workflow**. Después de reiniciar Windows, vuelve a ejecutar el workflow y abre de nuevo el túnel. Para comprobar la base de datos, abre `<URL-del-túnel>/api/health`.

El runner ejecuta workflows en tu laptop. Si el repositorio es público, considera hacerlo privado y no aceptes cambios de código no confiables.

## Conexión Oracle

El driver oficial `oracledb` mantiene un pool de conexiones hacia Oracle. Las tablas `CLOTHING_USERS`, `CLOTHING_PRODUCTS`, `CLOTHING_ORDERS` y `CLOTHING_ORDER_ITEMS` se crean con `npm run setup`; el comando es repetible y conserva tablas ya existentes. Las operaciones de pedido bloquean el inventario mientras se valida y descuenta dentro de una transacción. Las sentencias usan variables bind y no concatenan valores del cliente.

`GET /api/health` comprueba la conexión activa con Oracle. Si el servicio está sin configurar o no está disponible, la API devuelve un error explícito en lugar de simular persistencia.

## Funcionalidad

- Catálogo adaptable a móvil, con búsqueda, filtros por categoría y bolsa persistida en el navegador.
- Registro e inicio de sesión de clientes; contraseñas protegidas con bcrypt y cookies `HttpOnly`.
- Confirmación de pedido con validación de stock y ajuste transaccional del inventario. No integra una pasarela de pago ni cobra tarjetas.
- Panel privado con resumen, productos, pedidos, clientes, bloqueo de cuentas y alta de administradores.
- Imágenes de catálogo propias opcionales bajo `public/images/` o enlaces HTTPS.
