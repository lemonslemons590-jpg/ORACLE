require('dotenv').config();

const bcrypt = require('bcryptjs');
const oracledb = require('oracledb');

async function main() {
  const { ORACLE_USER, ORACLE_PASSWORD } = process.env;
  const connectString = process.env.ORACLE_DSN || process.env.ORACLE_CONNECT_STRING;
  const name = process.env.SEED_ADMIN_NAME;
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!ORACLE_USER || !ORACLE_PASSWORD || !connectString) {
    throw new Error('Configura ORACLE_USER, ORACLE_PASSWORD y ORACLE_DSN en .env.');
  }
  if (!name || !email || !password || password.length < 10) {
    throw new Error('Configura nombre, correo y contraseña de al menos 10 caracteres para el administrador.');
  }

  const pool = await oracledb.createPool({
    user: ORACLE_USER,
    password: ORACLE_PASSWORD,
    connectString,
    ...(process.env.ORACLE_WALLET_DIR
      ? { configDir: process.env.ORACLE_WALLET_DIR, walletLocation: process.env.ORACLE_WALLET_DIR }
      : {}),
    ...(process.env.ORACLE_WALLET_PASSWORD ? { walletPassword: process.env.ORACLE_WALLET_PASSWORD } : {}),
    poolMin: 0,
    poolMax: 1,
    poolIncrement: 1
  });
  const connection = await pool.getConnection();
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    await connection.execute(
      `INSERT INTO CLOTHING_USERS (FULL_NAME, EMAIL, PASSWORD_HASH, ROLE)
       VALUES (:name, :email, :passwordHash, 'admin')`,
      { name, email: email.trim().toLowerCase(), passwordHash }
    );
    await connection.commit();
    console.log(`Administrador creado: ${email}`);
  } catch (error) {
    if (error.errorNum === 1) {
      console.log(`La cuenta ${email} ya existe; no se modificó.`);
      return;
    }
    throw error;
  } finally {
    await connection.close();
    await pool.close(10);
  }
}

main().catch((error) => {
  console.error(`No se pudo crear el administrador: ${error.message}`);
  process.exitCode = 1;
});
