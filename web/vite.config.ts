import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base relativa: la app funciona igual en la raíz de un dominio o en una subcarpeta (GitHub Pages: /180/).
export default defineConfig({ base: './', plugins: [react()], server: { port: 5180 }, preview: { port: 5180 } });
