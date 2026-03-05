import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  publicDir: false,
  resolve: {
    dedupe: ['@emotion/react', '@emotion/styled', 'react', 'react-dom'],
  },
  optimizeDeps: {
    include: ['@emotion/react', '@emotion/styled'],
    exclude: ['lucide-react'],
  },
  build: {
    outDir: 'stackd-configurator/extensions/stackd-3d-configurator/assets',
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: {
      entry: 'src/shopify/theme-entry.tsx',
      formats: ['es'],
      fileName: () => 'stacked-configurator.js',
    },
    rollupOptions: {
      output: {
        assetFileNames: (assetInfo) => {
          if (assetInfo.name === 'style.css') {
            return 'stacked-configurator.css';
          }

          return '[name][extname]';
        },
      },
    },
  },
});
