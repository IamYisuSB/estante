import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';
import { PUBLIC_SERVER } from './lib/public-server';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  // Manifest V3 también en Firefox (lo soporta desde la v109).
  manifestVersion: 3,
  zip: { artifactTemplate: 'estante-{{version}}-{{browser}}.zip', sourcesTemplate: 'estante-{{version}}-sources.zip' },
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: ({ browser }) => ({
    name: 'Estante',
    description: 'Guarda y ordena tus marcadores en carpetas, con notas y resaltados.',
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
          // Sin servidor público, todo va solo a tu propio Estante. Con él hay que declarar qué recibe.
          data_collection_permissions: {
            required: PUBLIC_SERVER
              ? ['personallyIdentifyingInfo', 'authenticationInfo', 'bookmarksInfo', 'browsingActivity', 'websiteContent']
              : ['none'],
          },
        },
      },
    }),
  }),
});
