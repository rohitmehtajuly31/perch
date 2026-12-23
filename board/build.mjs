// npm run board: packs the whiteboard into src/ui/draw
import { build } from 'esbuild'; import fs from 'fs';
const out = 'src/ui/draw', from = 'node_modules/@excalidraw/excalidraw/dist/prod/fonts'; fs.rmSync(out, { recursive: true, force: true });
await build({ entryPoints: { board: 'board/app.js' }, outdir: out, bundle: true, splitting: true, format: 'esm', minify: true, target: 'chrome138', conditions: ['production'], define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env.PROD': 'true' }, loader: { '.woff2': 'file', '.ttf': 'file' }, legalComments: 'linked', logLevel: 'warning' });
for (const f of fs.readdirSync(from)) if (f !== 'Xiaolai') fs.cpSync(`${from}/${f}`, `${out}/fonts/${f}`, { recursive: true }); // Xiaolai is a 13 MB Chinese font
await build({ entryPoints: ['board/readpage.js'], outfile: 'src/readpage.js', bundle: true, format: 'iife', minify: true, target: 'chrome138', legalComments: 'inline', footer: { js: 'globalThis.__perch' }, logLevel: 'warning' });
