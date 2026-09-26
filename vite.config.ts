import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      'react-native': 'react-native-web',
      'react-native-safe-area-context': path.join(
        root,
        'src/platform/webSafeArea.tsx',
      ),
      'react-native-svg': path.join(
        root,
        'src/platform/reactNativeSvg.web.tsx',
      ),
    },
    extensions: [
      '.web.tsx',
      '.web.ts',
      '.web.jsx',
      '.web.js',
      '.tsx',
      '.ts',
      '.jsx',
      '.js',
    ],
  },
  root: path.join(root, 'web'),
  publicDir: path.join(root, 'assets'),
  server: {
    port: 4173,
    strictPort: true,
  },
  build: {
    outDir: path.join(root, 'dist-web'),
    emptyOutDir: true,
  },
});
