// Arma .vercel/output (Build Output API v3): el client ya compilado como estático y la API
// como una sola función con el server y @hub/shared empaquetados por esbuild. Así Node no
// tiene que resolver imports sin extensión ni el TypeScript de @hub/shared en runtime.
// Requiere haber corrido antes `pnpm --filter client build`.
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}.vercel/output`;
const clientDist = `${root}client/dist`;
const funcDir = `${out}/functions/api.func`;

if (!existsSync(`${clientDist}/index.html`)) {
  throw new Error('Falta client/dist: corré antes `pnpm --filter client build`.');
}

rmSync(out, { recursive: true, force: true });
mkdirSync(funcDir, { recursive: true });

cpSync(clientDist, `${out}/static`, { recursive: true });

await build({
  entryPoints: [`${root}server/src/vercel.ts`],
  outfile: `${funcDir}/index.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node26',
  // pg lo carga solo si se pide el driver nativo, que no se usa.
  external: ['pg-native'],
  // Las dependencias CommonJS empaquetadas en ESM necesitan un `require` real.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: 'warning',
});

writeFileSync(
  `${funcDir}/.vc-config.json`,
  JSON.stringify(
    {
      runtime: 'nodejs26.x',
      handler: 'index.mjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
      supportsResponseStreaming: true,
      maxDuration: 30,
    },
    null,
    2,
  ),
);

const SPA_SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' https://accounts.google.com/gsi/client",
    "style-src 'self' 'unsafe-inline' https://api.fontshare.com https://accounts.google.com/gsi/style",
    "font-src 'self' https://cdn.fontshare.com",
    "img-src 'self' data: blob: https://res.cloudinary.com https://*.googleusercontent.com",
    "connect-src 'self' https://accounts.google.com/gsi/",
    "frame-src https://accounts.google.com/gsi/",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "worker-src 'self'",
    "manifest-src 'self'",
  ].join('; '),
};

writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        // Cabeceras de seguridad para el SPA y los estáticos (la API las pone con helmet).
        { src: '^/(?!api(?:/|$)).*', headers: SPA_SECURITY_HEADERS, continue: true },
        { handle: 'filesystem' },
        // Toda la API la atiende la función; Express enruta por /api/v1/...
        { src: '^/api(/.*)?$', dest: '/api' },
        // SPA: cualquier otra ruta sirve index.html.
        { src: '^/(.*)$', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);

console.log('Vercel output listo en .vercel/output');
