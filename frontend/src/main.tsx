import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './styles/tokens.css';
import './styles/base.css';
import App from './App.tsx';
import { marketClient } from './lib/market';

// Open the WebSocket once, for the lifetime of the page. Doing this here,
// not inside a component, keeps the connection independent of renders.
marketClient.start();

createRoot(document.getElementById('root')!).render(
  // StrictMode renders components twice in development to surface bugs
  // such as effects that forget to clean up. It has no effect in production.
  <StrictMode>
    <App />
  </StrictMode>,
);
