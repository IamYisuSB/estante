import { createRoot } from 'react-dom/client';
import { Root } from '../../components/common';
import '../../assets/main.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<Root>{(user) => <App user={user} />}</Root>);
