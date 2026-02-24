import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['@emotion/react', '@emotion/styled', 'react', 'react-dom'],
  },
  optimizeDeps: {
    include: ['@emotion/react', '@emotion/styled'],
    exclude: ['lucide-react'],
  },
});
