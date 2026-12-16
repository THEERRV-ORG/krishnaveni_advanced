import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { LegalPage } from './components/LegalPage.tsx';
import { legalRouteForPath } from './routes.ts';
import './index.css';

// /privacy and /terms are pages of their own; every other address is the single-page site.
const legalRoute = legalRouteForPath(window.location.pathname);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {legalRoute ? <LegalPage route={legalRoute} /> : <App />}
  </StrictMode>,
);
