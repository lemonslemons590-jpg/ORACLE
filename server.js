require('dotenv').config();

const bcrypt = require('bcryptjs');
const cookieParser = require('cookie-parser');
const express = require('express');
const jwt = require('jsonwebtoken');
const oracledb = require('oracledb');
const path = require('path');

const app = express();
const port = Number(process.env.PORT) || 3000;
let pool;

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; font-src 'self' data:; connect-src 'self'"
  );
  next();
});
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'store.html')));
app.get('/tienda', (req, res) => res.sendFile(path.join(__dirname, 'public', 'store.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function requireText(value, label, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw httpError(400, `${label} es obligatorio y debe tener máximo ${maxLength} caracteres.`);
  }
  return value.trim();
}

function validEmail(value) {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function validId(value) {
  return /^\d+$/.test(String(value)) && Number(value) > 0;
}

function validImage(value) {
  if (typeof value !== 'string' || value.length > 1000) return false;
  if (/^\/images\/[A-Za-z0-9._/-]+$/.test(value)) return !value.split('/').includes('..');
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

async function getPool() {
  const connectString = process.env.ORACLE_DSN || process.env.ORACLE_CONNECT_STRING;
  if (!process.env.ORACLE_USER || !process.env.ORACLE_PASSWORD || !connectString) {
    throw httpError(503, 'Oracle no está configurado. Completa ORACLE_USER, ORACLE_PASSWORD y ORACLE_DSN en .env.');
  }
  if (!pool) {
    const walletDir = process.env.ORACLE_WALLET_DIR;
    pool = oracledb.createPool({
      user: process.env.ORACLE_USER,
      password: process.env.ORACLE_PASSWORD,
      connectString,
      ...(walletDir ? { configDir: walletDir, walletLocation: walletDir } : {}),
      ...(process.env.ORACLE_WALLET_PASSWORD ? { walletPassword: process.env.ORACLE_WALLET_PASSWORD } : {}),
      poolMin: 0,
      poolMax: 5,
      poolIncrement: 1
    });
  }
  return pool;
}

async function withConnection(callback) {
  const connection = await (await getPool()).getConnection();
  try {
    return await callback(connection);
  } finally {
    await connection.close();
  }
}

function setSessionCookie(res, token, role) {
  res.cookie(role === 'admin' ? 'admin_session' : 'customer_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: role === 'admin' ? 8 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000
  });
}

function clearSessionCookie(res, role) {
  res.clearCookie(role === 'admin' ? 'admin_session' : 'customer_session', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production'
  });
}

function authenticate(role) {
  return async (req, res, next) => {
    try {
      const token = req.cookies[role === 'admin' ? 'admin_session' : 'customer_session'];
      if (!token) throw httpError(401, 'Inicia sesión para continuar.');
      if (!process.env.JWT_SECRET) throw httpError(503, 'Configura JWT_SECRET en .env.');
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      if (payload.role !== role || !validId(payload.sub)) throw httpError(401, 'La sesión no es válida.');
      const result = await withConnection((connection) => connection.execute(
        `SELECT USER_ID AS "id", FULL_NAME AS "name", EMAIL AS "email", ROLE AS "role"
         FROM CLOTHING_USERS WHERE USER_ID = :id AND ACTIVE = 1 AND ROLE = :role`,
        { id: Number(payload.sub), role },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      ));
      if (!result.rows.length) throw httpError(401, 'La cuenta no está disponible.');
      req.account = result.rows[0];
      next();
    } catch (error) {
      if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
        return res.status(401).json({ error: 'La sesión venció. Inicia sesión nuevamente.' });
      }
      next(error);
    }
  };
}

const requireAdmin = authenticate('admin');
const requireCustomer = authenticate('customer');

app.get('/api/health', async (req, res, next) => {
  try {
    await withConnection((connection) => connection.execute('SELECT 1 FROM DUAL'));
    res.json({ database: 'connected', provider: 'Oracle Cloud' });
  } catch (error) {
    next(error);
  }
});

app.get('/api/store/products', async (req, res, next) => {
  try {
    const result = await withConnection((connection) => connection.execute(
      `SELECT PRODUCT_ID AS "id", NAME AS "name", CATEGORY AS "category",
              DESCRIPTION AS "description", IMAGE_URL AS "image", UNIT_LABEL AS "unit",
              PRICE AS "price", STOCK AS "stock", IS_DEMO AS "demo"
       FROM CLOTHING_PRODUCTS WHERE ACTIVE = 1 ORDER BY CREATED_AT DESC FETCH FIRST 500 ROWS ONLY`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    ));
    res.json({ products: result.rows });
  } catch (error) {
    next(error);
  }
});

app.get('/api/store/reviews', async (req, res, next) => {
  try {
    const data = await withConnection(async (connection) => {
      const summary = await connection.execute(
        `SELECT COUNT(*) AS "count", NVL(AVG(R.RATING), 0) AS "average"
         FROM CLOTHING_REVIEWS R
         JOIN CLOTHING_PRODUCTS P ON P.PRODUCT_ID = R.PRODUCT_ID AND P.ACTIVE = 1
         JOIN CLOTHING_USERS U ON U.USER_ID = R.USER_ID AND U.ACTIVE = 1`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      const reviews = await connection.execute(
        `SELECT R.REVIEW_ID AS "id", P.NAME AS "productName",
                SUBSTR(U.FULL_NAME, 1, INSTR(U.FULL_NAME || ' ', ' ') - 1) AS "customerName",
                R.RATING AS "rating", R.REVIEW_TEXT AS "comment", R.CREATED_AT AS "createdAt"
         FROM CLOTHING_REVIEWS R
         JOIN CLOTHING_PRODUCTS P ON P.PRODUCT_ID = R.PRODUCT_ID AND P.ACTIVE = 1
         JOIN CLOTHING_USERS U ON U.USER_ID = R.USER_ID AND U.ACTIVE = 1
         ORDER BY R.CREATED_AT DESC FETCH FIRST 50 ROWS ONLY`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      return { summary: summary.rows[0], reviews: reviews.rows };
    });
    res.json(data);
  } catch (error) {
    next(error);
  }
});

app.post('/api/store/reviews', requireCustomer, async (req, res, next) => {
  try {
    const productId = Number(req.body.productId);
    const rating = Number(req.body.rating);
    const comment = requireText(req.body.comment, 'El comentario', 1000);
    if (!validId(productId)) throw httpError(400, 'Selecciona una prenda válida.');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw httpError(400, 'La calificación debe ser de 1 a 5 estrellas.');
    }
    if (comment.length < 5) throw httpError(400, 'El comentario debe tener al menos 5 caracteres.');

    await withConnection(async (connection) => {
      const result = await connection.execute(
        `MERGE INTO CLOTHING_REVIEWS target
         USING (
           SELECT PRODUCT_ID FROM CLOTHING_PRODUCTS
           WHERE PRODUCT_ID = :productId AND ACTIVE = 1
         ) source
         ON (target.USER_ID = :userId AND target.PRODUCT_ID = source.PRODUCT_ID)
         WHEN MATCHED THEN UPDATE SET
           target.RATING = :rating, target.REVIEW_TEXT = :comment, target.CREATED_AT = CURRENT_TIMESTAMP
         WHEN NOT MATCHED THEN INSERT (USER_ID, PRODUCT_ID, RATING, REVIEW_TEXT)
           VALUES (:userId, source.PRODUCT_ID, :rating, :comment)`,
        { userId: req.account.id, productId, rating, comment }
      );
      if (!result.rowsAffected) throw httpError(404, 'La prenda seleccionada no está disponible.');
      await connection.commit();
    });
    res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.post('/api/store/register', async (req, res, next) => {
  try {
    const name = requireText(req.body.name, 'El nombre', 100);
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = req.body.password;
    if (!validEmail(email)) throw httpError(400, 'Ingresa un correo electrónico válido.');
    if (typeof password !== 'string' || password.length < 10 || password.length > 128) {
      throw httpError(400, 'La contraseña debe tener entre 10 y 128 caracteres.');
    }
    if (!process.env.JWT_SECRET) throw httpError(503, 'Configura JWT_SECRET en .env.');
    const passwordHash = await bcrypt.hash(password, 12);
    const account = await withConnection(async (connection) => {
      const result = await connection.execute(
        `INSERT INTO CLOTHING_USERS (FULL_NAME, EMAIL, PASSWORD_HASH, ROLE)
         VALUES (:name, :email, :passwordHash, 'customer')
         RETURNING USER_ID INTO :id`,
        {
          name,
          email,
          passwordHash,
          id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
        }
      );
      await connection.commit();
      return { id: result.outBinds.id[0], name, email, role: 'customer' };
    });
    const token = jwt.sign({ sub: String(account.id), role: account.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
    setSessionCookie(res, token, 'customer');
    res.status(201).json({ user: account });
  } catch (error) {
    if (error.errorNum === 1) return res.status(409).json({ error: 'Ya existe una cuenta con ese correo.' });
    next(error);
  }
});

async function signIn(req, res, next, role) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = req.body.password;
    if (!validEmail(email) || typeof password !== 'string') throw httpError(400, 'Correo o contraseña incorrectos.');
    if (!process.env.JWT_SECRET) throw httpError(503, 'Configura JWT_SECRET en .env.');
    const result = await withConnection((connection) => connection.execute(
      `SELECT USER_ID AS "id", FULL_NAME AS "name", EMAIL AS "email",
              PASSWORD_HASH AS "passwordHash", ROLE AS "role"
       FROM CLOTHING_USERS WHERE EMAIL = :email AND ACTIVE = 1 AND ROLE = :role`,
      { email, role },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    ));
    const account = result.rows[0];
    if (!account || !(await bcrypt.compare(password, account.passwordHash))) {
      throw httpError(401, 'Correo o contraseña incorrectos.');
    }
    const token = jwt.sign({ sub: String(account.id), role }, process.env.JWT_SECRET, {
      expiresIn: role === 'admin' ? '8h' : '7d'
    });
    setSessionCookie(res, token, role);
    delete account.passwordHash;
    res.json({ [role === 'admin' ? 'admin' : 'user']: account });
  } catch (error) {
    next(error);
  }
}

app.post('/api/store/login', (req, res, next) => signIn(req, res, next, 'customer'));
app.post('/api/login', (req, res, next) => signIn(req, res, next, 'admin'));
app.post('/api/store/logout', (req, res) => {
  clearSessionCookie(res, 'customer');
  res.json({ ok: true });
});
app.post('/api/logout', (req, res) => {
  clearSessionCookie(res, 'admin');
  res.json({ ok: true });
});
app.get('/api/store/me', (req, res, next) => {
  if (!req.cookies.customer_session) return res.json({ user: null });
  return requireCustomer(req, res, () => res.json({ user: req.account }));
});
app.get('/api/me', (req, res, next) => {
  if (!req.cookies.admin_session) return res.json({ admin: null });
  return requireAdmin(req, res, () => res.json({ admin: req.account }));
});

app.post('/api/store/orders', requireCustomer, async (req, res, next) => {
  let connection;
  try {
    const lines = req.body.items;
    if (!Array.isArray(lines) || lines.length < 1 || lines.length > 30) {
      throw httpError(400, 'El carrito debe tener entre 1 y 30 productos.');
    }
    const quantities = new Map();
    for (const line of lines) {
      if (!validId(line.productId) || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 99) {
        throw httpError(400, 'El carrito contiene un producto o cantidad inválidos.');
      }
      const productId = Number(line.productId);
      quantities.set(productId, (quantities.get(productId) || 0) + line.quantity);
    }

    connection = await (await getPool()).getConnection();
    let total = 0;
    let demo = 0;
    const items = [];
    for (const [productId, quantity] of quantities) {
      const result = await connection.execute(
        `SELECT NAME AS "name", PRICE AS "price", STOCK AS "stock", IS_DEMO AS "demo"
         FROM CLOTHING_PRODUCTS WHERE PRODUCT_ID = :productId AND ACTIVE = 1 FOR UPDATE`,
        { productId },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      const product = result.rows[0];
      if (!product) throw httpError(400, 'Uno de los productos ya no está disponible.');
      if (product.stock < quantity) throw httpError(409, `Inventario insuficiente para ${product.name}.`);
      total += Number(product.price) * quantity;
      if (product.demo) demo = 1;
      items.push({ productId, quantity, name: product.name, price: product.price });
    }
    const orderResult = await connection.execute(
      `INSERT INTO CLOTHING_ORDERS (USER_ID, STATUS, TOTAL, IS_DEMO)
       VALUES (:userId, 'Pendiente', :total, :demo)
       RETURNING ORDER_ID INTO :id`,
      {
        userId: req.account.id,
        total,
        demo,
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
      }
    );
    const orderId = orderResult.outBinds.id[0];
    for (const item of items) {
      await connection.execute(
        `INSERT INTO CLOTHING_ORDER_ITEMS (ORDER_ID, PRODUCT_ID, PRODUCT_NAME, UNIT_PRICE, QUANTITY)
         VALUES (:orderId, :productId, :name, :price, :quantity)`,
        { orderId, ...item }
      );
      await connection.execute(
        'UPDATE CLOTHING_PRODUCTS SET STOCK = STOCK - :quantity WHERE PRODUCT_ID = :productId',
        { quantity: item.quantity, productId: item.productId }
      );
    }
    await connection.commit();
    res.status(201).json({ order: { id: orderId, total, status: 'Pendiente', demo: Boolean(demo) } });
  } catch (error) {
    if (connection) await connection.rollback();
    next(error);
  } finally {
    if (connection) await connection.close();
  }
});

app.get('/api/dashboard', requireAdmin, async (req, res, next) => {
  try {
    const data = await withConnection(async (connection) => {
      const counts = await connection.execute(
        `SELECT
          (SELECT COUNT(*) FROM CLOTHING_USERS WHERE ROLE = 'customer') AS "users",
          (SELECT COUNT(*) FROM CLOTHING_ORDERS) AS "orders",
          (SELECT COUNT(*) FROM CLOTHING_PRODUCTS WHERE ACTIVE = 1) AS "products",
          (SELECT COUNT(*) FROM CLOTHING_USERS WHERE ROLE = 'admin' AND ACTIVE = 1) AS "admins"
         FROM DUAL`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      const recentOrders = await connection.execute(
        `SELECT O.ORDER_ID AS "id", U.FULL_NAME AS "customerName", U.EMAIL AS "email",
                O.STATUS AS "status", O.TOTAL AS "total", O.IS_DEMO AS "demo", O.CREATED_AT AS "createdAt"
         FROM CLOTHING_ORDERS O JOIN CLOTHING_USERS U ON U.USER_ID = O.USER_ID
         ORDER BY O.CREATED_AT DESC FETCH FIRST 8 ROWS ONLY`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      return { counts: counts.rows[0], recentOrders: recentOrders.rows };
    });
    res.json(data);
  } catch (error) {
    next(error);
  }
});

app.get('/api/users', requireAdmin, async (req, res, next) => {
  try {
    const result = await withConnection((connection) => connection.execute(
      `SELECT USER_ID AS "id", FULL_NAME AS "name", EMAIL AS "email", ACTIVE AS "active", CREATED_AT AS "createdAt"
       FROM CLOTHING_USERS WHERE ROLE = 'customer' ORDER BY CREATED_AT DESC FETCH FIRST 500 ROWS ONLY`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    ));
    res.json({ users: result.rows });
  } catch (error) {
    next(error);
  }
});

app.patch('/api/users/:id/active', requireAdmin, async (req, res, next) => {
  try {
    if (!validId(req.params.id) || ![0, 1].includes(req.body.active)) throw httpError(400, 'Solicitud inválida.');
    const result = await withConnection(async (connection) => {
      const updated = await connection.execute(
        `UPDATE CLOTHING_USERS SET ACTIVE = :active
         WHERE USER_ID = :id AND ROLE = 'customer'`,
        { active: req.body.active, id: Number(req.params.id) }
      );
      await connection.commit();
      return updated.rowsAffected;
    });
    if (!result) throw httpError(404, 'No se encontró el cliente.');
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/api/orders', requireAdmin, async (req, res, next) => {
  try {
    const result = await withConnection((connection) => connection.execute(
      `SELECT O.ORDER_ID AS "id", U.FULL_NAME AS "customerName", U.EMAIL AS "email",
              O.STATUS AS "status", O.TOTAL AS "total", O.IS_DEMO AS "demo", O.CREATED_AT AS "createdAt",
              (SELECT LISTAGG(I.PRODUCT_NAME || ' × ' || I.QUANTITY, ', ')
                 WITHIN GROUP (ORDER BY I.ITEM_ID)
               FROM CLOTHING_ORDER_ITEMS I WHERE I.ORDER_ID = O.ORDER_ID) AS "items"
       FROM CLOTHING_ORDERS O JOIN CLOTHING_USERS U ON U.USER_ID = O.USER_ID
       ORDER BY O.CREATED_AT DESC FETCH FIRST 500 ROWS ONLY`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    ));
    res.json({ orders: result.rows });
  } catch (error) {
    next(error);
  }
});

app.get('/api/products', requireAdmin, async (req, res, next) => {
  try {
    const result = await withConnection((connection) => connection.execute(
      `SELECT PRODUCT_ID AS "id", NAME AS "name", CATEGORY AS "category",
              DESCRIPTION AS "description", IMAGE_URL AS "image", UNIT_LABEL AS "unit",
              PRICE AS "price", STOCK AS "stock", ACTIVE AS "active", IS_DEMO AS "demo",
              CREATED_AT AS "createdAt"
       FROM CLOTHING_PRODUCTS ORDER BY CREATED_AT DESC FETCH FIRST 500 ROWS ONLY`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    ));
    res.json({ products: result.rows });
  } catch (error) {
    next(error);
  }
});

app.post('/api/products', requireAdmin, async (req, res, next) => {
  try {
    const name = requireText(req.body.name, 'El nombre', 120);
    const category = requireText(req.body.category, 'La categoría', 80);
    const unit = typeof req.body.unit === 'string' ? req.body.unit.trim().slice(0, 40) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 1000) : '';
    const image = typeof req.body.image === 'string' && req.body.image ? req.body.image.trim() : '/images/prenda.svg';
    const price = Number(req.body.price);
    const stock = Number(req.body.stock);
    if (!validImage(image)) throw httpError(400, 'La imagen debe ser una URL HTTPS o una ruta local /images/.');
    if (!Number.isFinite(price) || price <= 0 || price > 99999999) throw httpError(400, 'Ingresa un precio válido mayor que cero.');
    if (!Number.isInteger(stock) || stock < 0 || stock > 99999999) throw httpError(400, 'Ingresa un inventario válido.');
    const product = await withConnection(async (connection) => {
      const result = await connection.execute(
        `INSERT INTO CLOTHING_PRODUCTS (NAME, CATEGORY, DESCRIPTION, IMAGE_URL, UNIT_LABEL, PRICE, STOCK)
         VALUES (:name, :category, :description, :image, :unit, :price, :stock)
         RETURNING PRODUCT_ID INTO :id`,
        {
          name, category, description, image, unit, price, stock,
          id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
        }
      );
      await connection.commit();
      return { id: result.outBinds.id[0], name, category, price, stock };
    });
    res.status(201).json({ product });
  } catch (error) {
    next(error);
  }
});

app.patch('/api/products/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!validId(req.params.id)) throw httpError(400, 'Producto inválido.');
    const price = Number(req.body.price);
    const image = typeof req.body.image === 'string' ? req.body.image.trim() : '';
    if (!Number.isFinite(price) || price <= 0 || price > 99999999) {
      throw httpError(400, 'Ingresa un precio válido mayor que cero.');
    }
    if (!validImage(image)) throw httpError(400, 'La imagen debe ser una URL HTTPS o una ruta local /images/.');

    const rowsAffected = await withConnection(async (connection) => {
      const result = await connection.execute(
        `UPDATE CLOTHING_PRODUCTS SET PRICE = :price, IMAGE_URL = :image
         WHERE PRODUCT_ID = :id`,
        { price, image, id: Number(req.params.id) }
      );
      if (result.rowsAffected) await connection.commit();
      return result.rowsAffected;
    });
    if (!rowsAffected) throw httpError(404, 'No se encontró el producto.');
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/products/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!validId(req.params.id)) throw httpError(400, 'Producto inválido.');
    const rowsAffected = await withConnection(async (connection) => {
      const result = await connection.execute(
        `UPDATE CLOTHING_PRODUCTS SET ACTIVE = 0
         WHERE PRODUCT_ID = :id AND ACTIVE = 1`,
        { id: Number(req.params.id) }
      );
      if (result.rowsAffected) await connection.commit();
      return result.rowsAffected;
    });
    if (!rowsAffected) throw httpError(404, 'No se encontró un producto disponible para eliminar.');
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.patch('/api/products/:id/active', requireAdmin, async (req, res, next) => {
  try {
    if (!validId(req.params.id) || ![0, 1].includes(req.body.active)) throw httpError(400, 'Solicitud inválida.');
    const rowsAffected = await withConnection(async (connection) => {
      const result = await connection.execute(
        'UPDATE CLOTHING_PRODUCTS SET ACTIVE = :active WHERE PRODUCT_ID = :id',
        { active: req.body.active, id: Number(req.params.id) }
      );
      if (result.rowsAffected) await connection.commit();
      return result.rowsAffected;
    });
    if (!rowsAffected) throw httpError(404, 'No se encontró el producto.');
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/api/admins', requireAdmin, async (req, res, next) => {
  try {
    const result = await withConnection((connection) => connection.execute(
      `SELECT USER_ID AS "id", FULL_NAME AS "name", EMAIL AS "email", ACTIVE AS "active", CREATED_AT AS "createdAt"
       FROM CLOTHING_USERS WHERE ROLE = 'admin' ORDER BY CREATED_AT DESC`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    ));
    res.json({ admins: result.rows });
  } catch (error) {
    next(error);
  }
});

app.post('/api/admins', requireAdmin, async (req, res, next) => {
  try {
    const name = requireText(req.body.name, 'El nombre', 100);
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = req.body.password;
    if (!validEmail(email)) throw httpError(400, 'Ingresa un correo electrónico válido.');
    if (typeof password !== 'string' || password.length < 10 || password.length > 128) {
      throw httpError(400, 'La contraseña debe tener entre 10 y 128 caracteres.');
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const admin = await withConnection(async (connection) => {
      const result = await connection.execute(
        `INSERT INTO CLOTHING_USERS (FULL_NAME, EMAIL, PASSWORD_HASH, ROLE)
         VALUES (:name, :email, :passwordHash, 'admin')
         RETURNING USER_ID INTO :id`,
        { name, email, passwordHash, id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER } }
      );
      await connection.commit();
      return { id: result.outBinds.id[0], name, email, active: 1 };
    });
    res.status(201).json({ admin });
  } catch (error) {
    if (error.errorNum === 1) return res.status(409).json({ error: 'Ya existe una cuenta con ese correo.' });
    next(error);
  }
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.errorNum === 1) return res.status(409).json({ error: 'Ya existe un registro con esos datos.' });
  if (error.errorNum === 1400) return res.status(400).json({ error: 'Faltan datos obligatorios.' });
  if (error.errorNum) console.error(`Oracle DB ${error.errorNum}: ${error.message}`);
  else if (!error.status) console.error(error);
  res.status(error.status || 500).json({
    error: error.status ? error.message : 'Ocurrió un error interno. Revisa los registros del servidor.'
  });
});

function start() {
  return new Promise((resolve) => {
    const server = app.listen(port, () => {
      console.log(`Tienda de ropa disponible en http://localhost:${port}`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  start();
  process.on('SIGINT', async () => {
    if (pool) await (await pool).close(10);
    process.exit(0);
  });
}

module.exports = { app, start };
