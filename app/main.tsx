import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './i18n/index.ts';
import './fonts.css';
import './styles.css';
import './looks.css';
import './drum.css';
import './poster.css';
import './mixtape.css';
import './mixer.css';
import { App } from './App.tsx';
import { startLook } from './look.ts';

startLook();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
