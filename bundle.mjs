// Optional portable build. The project also runs directly from index.html.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('index.html')
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, file) => `<style>\n${read(file)}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, file) => `<script>\n${read(file)}</script>`);
mkdirSync(new URL('dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('dist/open-water.html', import.meta.url), html);
