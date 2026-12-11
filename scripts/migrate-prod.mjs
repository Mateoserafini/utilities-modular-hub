// Aplica las migraciones a Neon (rama production) con backup previo.
// Uso: pnpm db:migrate:prod [--dry-run]
// Requiere neonctl con sesión iniciada. La URL de conexión nunca se imprime.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const dryRun = process.argv.includes('--dry-run');
const projectId = process.env.NEON_PROJECT_ID ?? 'small-night-77247479';
const database = 'hub';
const role = 'hub_owner';
const sourceBranch = 'production';

if (!/^[a-z0-9-]+$/.test(projectId)) {
  console.error('NEON_PROJECT_ID inválido.');
  process.exit(1);
}

const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
const backupName = `backup-pre-migrate-${stamp}`;

const redact = (text) =>
  String(text).replace(/postgres(?:ql)?:\/\/\S+/gi, 'postgres://[redactado]');

const neonctl = (args) => {
  const result = spawnSync('npx', ['-y', 'neonctl@9.15.5', ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    throw new Error(`neonctl ${args[0]} ${args[1] ?? ''} falló: ${result.stderr || result.error}`);
  }
  return result.stdout;
};

async function countMigrations(url) {
  const require = createRequire(new URL('../server/package.json', import.meta.url));
  const { Client } = require('pg');
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const exists = await client.query("select to_regclass('drizzle.__drizzle_migrations') as t");
    if (!exists.rows[0].t) return 0;
    const res = await client.query('select count(*)::int as n from drizzle.__drizzle_migrations');
    return res.rows[0].n;
  } finally {
    await client.end();
  }
}

async function main() {
  const steps = [
    `1. Crear la rama de backup ${backupName} desde ${sourceBranch} (sin compute) en el proyecto ${projectId}.`,
    `2. Obtener la URL directa de ${sourceBranch} (base ${database}, rol ${role}) sin imprimirla.`,
    '3. Contar las migraciones aplicadas (antes).',
    '4. Correr pnpm --filter server db:migrate con esa URL por entorno.',
    '5. Contar las migraciones aplicadas (después).',
  ];
  if (dryRun) {
    console.log('Dry run: no se llama a neonctl ni a la base. Pasos que se ejecutarían:');
    for (const step of steps) console.log(step);
    return;
  }

  console.log(`Creando backup ${backupName} desde ${sourceBranch}...`);
  neonctl([
    'branches',
    'create',
    '--project-id',
    projectId,
    '--name',
    backupName,
    '--parent',
    sourceBranch,
    '--no-compute',
  ]);
  console.log('Backup creado.');

  console.log('Obteniendo la URL directa (no se imprime)...');
  const url = neonctl([
    'connection-string',
    sourceBranch,
    '--project-id',
    projectId,
    '--database-name',
    database,
    '--role-name',
    role,
  ]).trim();
  if (!/^postgres(ql)?:\/\//.test(url)) throw new Error('neonctl no devolvió una URL válida.');

  const before = await countMigrations(url);
  console.log(`Migraciones aplicadas antes: ${before}`);

  console.log('Aplicando migraciones...');
  // drizzle.config.ts valida todo el entorno del server: se completa con valores de relleno
  // que solo existen en este proceso (el migrate no los usa).
  const filler = 'x'.repeat(32);
  const result = spawnSync('pnpm', ['--filter', 'server', 'db:migrate'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      DATABASE_URL: url,
      CORS_ALLOWED_ORIGINS: process.env.CORS_ALLOWED_ORIGINS ?? 'http://localhost:5173',
      JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET ?? filler,
      JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET ?? filler,
    },
  });
  if (result.status !== 0) {
    throw new Error(`db:migrate falló: ${result.stderr || result.stdout || result.error}`);
  }

  const after = await countMigrations(url);
  console.log(`Migraciones aplicadas después: ${after} (nuevas: ${after - before})`);
}

main().catch((error) => {
  console.error(`Error: ${redact(error instanceof Error ? error.message : error)}`);
  process.exit(1);
});
