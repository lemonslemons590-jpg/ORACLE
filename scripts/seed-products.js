require('dotenv').config();

const oracledb = require('oracledb');

const samples = [
  {
    name: 'Blusa Brisa de lino',
    category: 'Blusas',
    description: 'Silueta relajada, botones naturales y una textura ligera para días sin prisa.',
    image: 'https://images.unsplash.com/photo-1551163943-3f6a855d1153?auto=format&fit=crop&w=800&q=80',
    unit: 'XS–L',
    price: 799,
    stock: 12
  },
  {
    name: 'Vestido Sol de tarde',
    category: 'Vestidos',
    description: 'Un vestido fluido de líneas sencillas que acompaña todos tus planes.',
    image: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=800&q=80',
    unit: 'XS–L',
    price: 1290,
    stock: 8
  },
  {
    name: 'Pantalón Tierra',
    category: 'Pantalones',
    description: 'Corte recto y cintura cómoda; un básico que combina con todo.',
    image: 'https://images.unsplash.com/photo-1506629905607-d9f7a9a53414?auto=format&fit=crop&w=800&q=80',
    unit: 'XS–XL',
    price: 990,
    stock: 10
  },
  {
    name: 'Camisa Nube',
    category: 'Camisas',
    description: 'Una camisa blanca versátil con caída suave y pequeños detalles cuidados.',
    image: 'https://images.unsplash.com/photo-1598033129183-c4f50c736f10?auto=format&fit=crop&w=800&q=80',
    unit: 'XS–L',
    price: 890,
    stock: 9
  },
  {
    name: 'Suéter Arena',
    category: 'Prendas de punto',
    description: 'Tejido suave en tono neutro, pensado para acompañarte temporada tras temporada.',
    image: 'https://images.unsplash.com/photo-1576566588028-4147f3842f27?auto=format&fit=crop&w=800&q=80',
    unit: 'Unitalla',
    price: 1150,
    stock: 7
  },
  {
    name: 'Falda Horizonte',
    category: 'Faldas',
    description: 'Movimiento ligero y una silueta atemporal para combinar a tu manera.',
    image: 'https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?auto=format&fit=crop&w=800&q=80',
    unit: 'XS–L',
    price: 850,
    stock: 6
  }
];

async function main() {
  const { ORACLE_USER, ORACLE_PASSWORD } = process.env;
  const connectString = process.env.ORACLE_DSN || process.env.ORACLE_CONNECT_STRING;
  if (!ORACLE_USER || !ORACLE_PASSWORD || !connectString) {
    throw new Error('Configura ORACLE_USER, ORACLE_PASSWORD y ORACLE_DSN en .env.');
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
    const result = await connection.execute('SELECT COUNT(*) AS "count" FROM CLOTHING_PRODUCTS');
    if (Number(result.rows[0].count) > 0) {
      console.log('El catálogo ya tiene productos; no se modificó.');
      return;
    }
    for (const product of samples) {
      await connection.execute(
        `INSERT INTO CLOTHING_PRODUCTS
          (NAME, CATEGORY, DESCRIPTION, IMAGE_URL, UNIT_LABEL, PRICE, STOCK, IS_DEMO)
         VALUES (:name, :category, :description, :image, :unit, :price, :stock, 1)`,
        product
      );
    }
    await connection.commit();
    console.log(`Se añadieron ${samples.length} prendas de muestra. Ajusta precios, inventario e imágenes antes de vender.`);
  } finally {
    await connection.close();
    await pool.close(10);
  }
}

main().catch((error) => {
  console.error(`No se pudo cargar el catálogo de muestra: ${error.message}`);
  process.exitCode = 1;
});
