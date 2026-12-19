import { defineConfig } from 'vite';
import path from 'node:path';
import electron from 'vite-plugin-electron/simple';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    electron({
      main: {
        entry: 'electron/main.ts',
        onstart(args) {
          delete process.env.ELECTRON_RUN_AS_NODE;
          args.startup();
        },
        vite: {
          plugins: [
            {
              name: 'force-cjs-main',
              config(cfg) {
                if (cfg.build?.lib) {
                  cfg.build.lib.formats = ['cjs'];
                  cfg.build.lib.fileName = () => 'main.cjs';
                }
              }
            }
          ],
          build: {
            outDir: 'dist-electron',
            rollupOptions: {
              external: ['sql.js']
            }
          }
        }
      },
      preload: {
        input: path.join(__dirname, 'electron/preload.ts'),
        vite: {
          build: {
            outDir: 'dist-electron',
            rollupOptions: {
              output: {
                format: 'cjs',
                entryFileNames: '[name].cjs',
                inlineDynamicImports: true
              }
            }
          }
        }
      },
      renderer: {}
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    watch: {
      ignored: ['**/release/**', '**/dist/**', '**/dist-electron/**', '**/*.tmp']
    }
  }
});
