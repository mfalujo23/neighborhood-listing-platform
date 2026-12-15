import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { MarketingDemo } from './MarketingDemo';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{window.location.pathname === '/marketing-demo' || window.location.pathname.startsWith('/marketing-demo/')
    ? <MarketingDemo /> : <App />}</React.StrictMode>,
);
