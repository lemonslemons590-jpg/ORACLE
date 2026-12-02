# Luna Estudio — tienda de ropa

Tienda en línea y panel administrativo en español, conectados a Oracle Database (por ejemplo, FreeSQL o Oracle Autonomous Database Free). Incluye catálogo con filtros y búsqueda, bolsa de compra, registro de clientes, pedidos con inventario transaccional y administración de productos, clientes y administradores.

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
8. (Opcional) Carga el catálogo ilustrativo con `npm run seed:products`. Se inserta solo si la tabla de productos está vacía. Los productos de muestra y pedidos que los incluyan se marcan como demostración; revisa imágenes, precios e inventario antes de ofrecer prendas reales.
9. Inicia el sitio con `npm start`. La tienda queda en `http://localhost:3000` y el panel en `http://localhost:3000/admin`.

La aplicación acepta conexiones `TCPS` (TLS) en modo Thin de `node-oracledb`, sin Oracle Client. Usa Wallet solo si tu proveedor lo requiere. No guardes contraseñas, archivos Wallet o llaves en el código. En producción, configura `NODE_ENV=production` y sirve el sitio por HTTPS para habilitar las cookies seguras.

## Publicar desde GitHub en un VPS

El workflow `.github/workflows/deploy.yml` publica automáticamente cada cambio enviado a `main`. GitHub no aloja el servidor: necesitas un VPS Ubuntu/Debian encendido y un dominio para tener una URL permanente.

### Preparación única del VPS

Prepara Node.js 18 o posterior, npm, Nginx y PM2 en el VPS. Crea la carpeta de la aplicación para el mismo usuario que usarás en GitHub Actions:

```bash
sudo mkdir -p /var/www/luna
sudo chown "$USER":"$USER" /var/www/luna
sudo npm install -g pm2
```

Configura el DNS del dominio para apuntar a la IP del VPS y Nginx con un proxy inverso hacia `http://127.0.0.1:3000`. Habilita HTTPS (por ejemplo, con Certbot). No expongas directamente el puerto 3000.

### Secretos de GitHub

En el repositorio, ve a **Settings → Secrets and variables → Actions → New repository secret** y agrega:

- `VPS_HOST`: IP o nombre de host del VPS.
- `VPS_USER`: usuario SSH, dueño de `/var/www/luna`.
- `VPS_SSH_KEY`: clave privada SSH; instala su clave pública en el VPS para ese usuario.
- `VPS_KNOWN_HOSTS`: línea de clave de host SSH del VPS. Obténla con `ssh-keyscan -H VPS_HOST` y verifica la huella con tu proveedor antes de confiar en ella.
- `VPS_SSH_PORT` (opcional): puerto SSH si no es `22`. Si lo cambias, genera `VPS_KNOWN_HOSTS` usando `ssh-keyscan -p PUERTO -H VPS_HOST`.
- `APP_ENV_FILE`: contenido completo del `.env` de producción como texto de varias líneas. Incluye `ORACLE_USER`, `ORACLE_PASSWORD`, `ORACLE_DSN`, un `JWT_SECRET` aleatorio de al menos 32 caracteres, `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD` (mínimo 10 caracteres). También puedes incluir `ORACLE_WALLET_DIR` y `ORACLE_WALLET_PASSWORD` si FreeSQL te entregó un Wallet.

El secreto `APP_ENV_FILE` se escribe con permisos restringidos en `/var/www/luna/.env`; no se agrega al archivo de publicación. Usa credenciales nuevas y no pegues el contenido del `.env` en archivos del repositorio ni en mensajes.

### Publicar

Sube el repositorio a GitHub y envía el primer commit a la rama `main`. En **Actions** podrás ver el despliegue. El workflow instala dependencias, prepara las tablas, crea el administrador solo si aún no existe y reinicia la aplicación con PM2. También puedes volver a ejecutarlo manualmente desde **Actions → Deploy to VPS → Run workflow**.

Configura una vez el inicio automático de PM2 tras reiniciar el VPS, ejecutando `pm2 startup` como el usuario de despliegue y siguiendo las instrucciones que imprima. Una vez configurados el DNS y HTTPS en Nginx, visita `https://tu-dominio`; para comprobar la base de datos visita `https://tu-dominio/api/health`. Cada `git push` a `main` actualiza el sitio.

## Conexión Oracle

El driver oficial `oracledb` mantiene un pool de conexiones hacia Oracle. Las tablas `CLOTHING_USERS`, `CLOTHING_PRODUCTS`, `CLOTHING_ORDERS` y `CLOTHING_ORDER_ITEMS` se crean con `npm run setup`; el comando es repetible y conserva tablas ya existentes. Las operaciones de pedido bloquean el inventario mientras se valida y descuenta dentro de una transacción. Las sentencias usan variables bind y no concatenan valores del cliente.

`GET /api/health` comprueba la conexión activa con Oracle. Si el servicio está sin configurar o no está disponible, la API devuelve un error explícito en lugar de simular persistencia.

## Funcionalidad

- Catálogo adaptable a móvil, con búsqueda, filtros por categoría y bolsa persistida en el navegador.
- Registro e inicio de sesión de clientes; contraseñas protegidas con bcrypt y cookies `HttpOnly`.
- Confirmación de pedido con validación de stock y ajuste transaccional del inventario. No integra una pasarela de pago ni cobra tarjetas.
- Panel privado con resumen, productos, pedidos, clientes, bloqueo de cuentas y alta de administradores.
- Imágenes de catálogo propias opcionales bajo `public/images/` o enlaces HTTPS.
