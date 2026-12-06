import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { configureBackend } from './data/backend';
import { restoreSession } from './data/store';
import './styles/index.css';

configureBackend();
// Render straight away, then fill in the signed-in session from the backend when it arrives.
void restoreSession();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
