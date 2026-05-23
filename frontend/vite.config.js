import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 3000,
    strictPort: true // Prevents Vite from automatically picking another port if 3000 is occupied
  }
});
