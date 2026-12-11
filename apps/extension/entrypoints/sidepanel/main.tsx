import { createRoot } from 'react-dom/client';
import { Root } from '../../components/common';
import { initTheme } from '@estante/shared/theme-mode';
import '../../assets/main.css';

initTheme();
import { App } from './App';

createRoot(document.getElementById('root')!).render(<Root>{(user) => <App user={user} />}</Root>);
