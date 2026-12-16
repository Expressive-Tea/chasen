import { defineConfig } from 'vite';
import chasen from '@expressive-tea/chasen/vite';

export default defineConfig({ root: import.meta.dirname, base: './', plugins: [chasen()] });
