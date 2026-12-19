import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@mosaic-home/design-system/style.css';
import '@mosaic-home/design-system/icons';
import '@mosaic-home/ha-widgets/react.css';
import './styles.css';
import { App } from './ui/App.tsx';

document.body.classList.add('mh-canvas');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
