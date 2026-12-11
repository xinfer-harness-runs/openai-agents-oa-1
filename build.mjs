import { build } from 'esbuild'
import { writeFile } from 'node:fs/promises'
await Promise.all([
  build({
    entryPoints: ['src/start.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    outfile: 'dist/server.js',
    sourcemap: 'inline',
  }),
  build({
    entryPoints: ['src/web/app.tsx'],
    bundle: true,
    loader: { '.woff2': 'dataurl' },
    minify: false,
    define: { 'process.env.NODE_ENV': '"production"' },
    outfile: 'dist/app.js',
    sourcemap: 'inline',
    jsx: 'automatic',
  }),
])
await writeFile(
  'dist/index.html',
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#173e33"><title>Guandan Table</title><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script defer src="/app.js"></script></body></html>',
)
