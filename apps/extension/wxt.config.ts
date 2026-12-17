import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  // Manifest V3 también en Firefox (lo soporta desde la v109).
  manifestVersion: 3,
  zip: { artifactTemplate: 'estante-{{version}}-{{browser}}.zip', sourcesTemplate: 'estante-{{version}}-sources.zip' },
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: ({ browser }) => ({
    name: 'Estante',
    description: 'Guarda y ordena tus marcadores en carpetas, con notas y resaltados, en tu propio servidor.',
    // Sin host_permissions: la API de Estante ya acepta peticiones de extensiones (CORS).
    permissions: ['storage', 'tabs', 'activeTab', 'scripting', 'contextMenus'],
    action: { default_title: 'Guardar en Estante' },
    commands: {
      _execute_action: {
        suggested_key: { default: 'Alt+Shift+S' },
        description: 'Guardar la página actual',
      },
      ...(browser === 'firefox'
        ? { _execute_sidebar_action: { suggested_key: { default: 'Alt+Shift+E' }, description: 'Abrir el panel de Estante' } }
        : { 'open-side-panel': { suggested_key: { default: 'Alt+Shift+E' }, description: 'Abrir el panel de Estante' } }),
    },
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'estante@marcadores.personal',
          strict_min_version: '128.0',
          // Las páginas guardadas solo van a tu propio servidor de Estante, no a terceros.
          data_collection_permissions: { required: ['none'] },
        },
      },
    }),
  }),
});
