require('dotenv').config();

const oracledb = require('oracledb');

const samples = [
  {
    name: 'Camisa Oxford Blanca',
    category: 'Camisas',
    description: 'Camisa blanca de algodón con cuello clásico y corte cómodo para combinar a diario.',
    image: 'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?auto=format&fit=crop&w=800&q=80',
    unit: 'S–XXL',
    price: 899
  },
  {
    name: 'Camisa de Lino Natural',
    category: 'Camisas',
    description: 'Camisa ligera de lino en tono natural, ideal para días cálidos y looks relajados.',
    image: 'https://images.unsplash.com/photo-1598033129183-c4f50c736f10?auto=format&fit=crop&w=800&q=80',
    unit: 'S–XXL',
    price: 1090
  },
  {
    name: 'Camisa Casual Azul',
    category: 'Camisas',
    description: 'Camisa azul versátil de manga larga, con una silueta sencilla y fácil de llevar.',
    image: 'https://images.unsplash.com/photo-1604695573706-53170668f6a6?auto=format&fit=crop&w=800&q=80',
    unit: 'S–XXL',
    price: 990
  },
  {
    name: 'Pantalón Chino Oliva',
    category: 'Pantalones',
    description: 'Pantalón chino de corte recto y tono oliva para un conjunto casual y cómodo.',
    image: 'https://images.unsplash.com/photo-1506629905607-d9f7a9a53414?auto=format&fit=crop&w=800&q=80',
    unit: '28–38',
    price: 1090
  },
  {
    name: 'Jeans Rectos Azul',
    category: 'Pantalones',
    description: 'Jeans de mezclilla azul con corte recto y diseño clásico para uso diario.',
    image: 'https://images.unsplash.com/photo-1714143136372-ddaf8b606da7?auto=format&fit=crop&w=800&q=80',
    unit: '28–38',
    price: 1190
  },
  {
    name: 'Pantalón Cargo Arena',
    category: 'Pantalones',
    description: 'Pantalón cargo de tono arena con bolsillos funcionales y ajuste relajado.',
    image: 'https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=800&q=80',
    unit: '28–38',
    price: 990
  },
  {
    name: 'Camiseta Básica Blanca',
    category: 'Camisetas',
    description: 'Camiseta blanca de cuello redondo en algodón suave, una pieza esencial.',
    image: 'https://images.unsplash.com/photo-1581655353564-df123a1eb820?auto=format&fit=crop&w=800&q=80',
    unit: 'S–XXL',
    price: 399
  },
  {
    name: 'Camiseta Básica Negra',
    category: 'Camisetas',
    description: 'Camiseta negra de corte regular que combina con cualquier pantalón.',
    image: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=800&q=80',
    unit: 'S–XXL',
    price: 399
  },
  {
    name: 'Camisa Azul Marino',
    category: 'Camisas',
    description: 'Camisa azul marino de manga larga, un básico versátil para un estilo casual.',
    image: 'https://images.unsplash.com/photo-1563389234808-52344934935c?auto=format&fit=crop&w=800&q=80',
    unit: 'S–XXL',
    price: 990
  },
  {
    name: 'Tenis Urbanos Blancos',
    category: 'Tenis',
    description: 'Tenis blancos de estilo urbano para acompañar tus conjuntos cotidianos.',
    image: 'https://images.unsplash.com/photo-1560769629-975ec94e6a86?auto=format&fit=crop&w=800&q=80',
    unit: '25–30',
    price: 999
  },
  {
    name: 'Tenis Retro Azul y Café',
    category: 'Tenis',
    description: 'Tenis casuales de piel en tonos azul y café con silueta retro.',
    image: 'https://images.unsplash.com/photo-1556774687-0e2fdd0116c0?auto=format&fit=crop&w=800&q=80',
    unit: '25–30',
    price: 1190
  },
  {
    name: 'Tenis Deportivos Negro',
    category: 'Tenis',
    description: 'Tenis deportivos en blanco y negro para moverte con comodidad.',
    image: 'https://images.unsplash.com/photo-1631087606988-a6be38fccaf6?auto=format&fit=crop&w=800&q=80',
    unit: '25–30',
    price: 1090
  },
  {
    name: 'Zapatos Casual Café',
    category: 'Zapatos casuales',
    description: 'Zapatos casuales en tono café para combinar con prendas de vestir o mezclilla.',
    image: 'https://images.unsplash.com/photo-1603808033192-082d6919d3e1?auto=format&fit=crop&w=800&q=80',
    unit: '25–30',
    price: 1290
  },
  {
    name: 'Zapatos Casual Negros',
    category: 'Zapatos casuales',
    description: 'Calzado casual negro de diseño sencillo para planes y salidas informales.',
    image: 'https://images.unsplash.com/photo-1668069226492-508742b03147?auto=format&fit=crop&w=800&q=80',
    unit: '25–30',
    price: 1390
  }
];

const legacyNames = {
  'Blusa Brisa de lino': 'Camisa de Lino Natural',
  'Vestido Sol de tarde': 'Camisa Casual Azul',
  'Camiseta Verde Olivo': 'Camisa Azul Marino',
  'Camisa Nube': 'Camisa Oxford Blanca',
  'Pantalón Tierra': 'Pantalón Chino Oliva',
  'Suéter Arena': 'Jeans Rectos Azul',
  'Falda Horizonte': 'Pantalón Cargo Arena'
};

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
    const result = await connection.execute(
      'SELECT COUNT(CASE WHEN IS_DEMO = 0 THEN 1 END) AS "realCount" FROM CLOTHING_PRODUCTS',
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (Number(result.rows[0].realCount) > 0) {
      console.log('El catálogo contiene productos reales; no se modificaron productos de muestra.');
      return;
    }

    for (const [legacyName, name] of Object.entries(legacyNames)) {
      const product = samples.find((sample) => sample.name === name);
      await connection.execute(
        `UPDATE CLOTHING_PRODUCTS
         SET NAME = :name, CATEGORY = :category, DESCRIPTION = :description,
             IMAGE_URL = :image, UNIT_LABEL = :unit, PRICE = :price
         WHERE NAME = :legacyName AND IS_DEMO = 1`,
        { ...product, legacyName }
      );
    }

    let inserted = 0;
    let updated = 0;
    for (const product of samples) {
      const existing = await connection.execute(
        `SELECT PRODUCT_ID AS "id" FROM CLOTHING_PRODUCTS
         WHERE NAME = :name AND IS_DEMO = 1 FETCH FIRST 1 ROWS ONLY`,
        { name: product.name },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      if (existing.rows.length) {
        await connection.execute(
          `UPDATE CLOTHING_PRODUCTS
           SET CATEGORY = :category, DESCRIPTION = :description, IMAGE_URL = :image,
               UNIT_LABEL = :unit, PRICE = :price
           WHERE PRODUCT_ID = :id`,
          {
            category: product.category,
            description: product.description,
            image: product.image,
            unit: product.unit,
            price: product.price,
            id: existing.rows[0].id
          }
        );
        updated++;
      } else {
        await connection.execute(
          `INSERT INTO CLOTHING_PRODUCTS
            (NAME, CATEGORY, DESCRIPTION, IMAGE_URL, UNIT_LABEL, PRICE, STOCK, IS_DEMO)
           VALUES (:name, :category, :description, :image, :unit, :price, 12, 1)`,
          product
        );
        inserted++;
      }
    }
    await connection.commit();
    console.log(`Catálogo demo listo: ${samples.length} prendas (${inserted} nuevas, ${updated} actualizadas).`);
  } finally {
    await connection.close();
    await pool.close(10);
  }
}

main().catch((error) => {
  console.error(`No se pudo cargar el catálogo de muestra: ${error.message}`);
  process.exitCode = 1;
});
