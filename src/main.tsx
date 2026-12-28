import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { PWAInstallPrompt } from './components/PWAInstallPrompt';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <PWAInstallPrompt />
  </>
);
