require('dotenv').config();

const bcrypt = require('bcryptjs');
const oracledb = require('oracledb');

async function main() {
  const { ORACLE_USER, ORACLE_PASSWORD } = process.env;
  const connectString = process.env.ORACLE_DSN || process.env.ORACLE_CONNECT_STRING;
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!ORACLE_USER || !ORACLE_PASSWORD || !connectString) {
    throw new Error('Configura ORACLE_USER, ORACLE_PASSWORD y ORACLE_DSN en .env.');
  }
  if (!email || typeof password !== 'string' || password.length < 10 || password.length > 128) {
    throw new Error('Configura SEED_ADMIN_EMAIL y una SEED_ADMIN_PASSWORD de 10 a 128 caracteres.');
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
    const result = await connection.execute(
      `UPDATE CLOTHING_USERS
       SET PASSWORD_HASH = :passwordHash
       WHERE EMAIL = :email AND ROLE = 'admin' AND ACTIVE = 1`,
      { passwordHash, email: email.trim().toLowerCase() }
    );
    if (!result.rowsAffected) {
      throw new Error(`No se encontró una cuenta de administrador activa para ${email}. Ejecuta npm run seed:admin primero.`);
    }
    await connection.commit();
    console.log(`Contraseña restablecida para ${email}.`);
  } finally {
    await connection.close();
    await pool.close(10);
  }
}

main().catch((error) => {
  console.error(`No se pudo restablecer la contraseña: ${error.message}`);
  process.exitCode = 1;
});
