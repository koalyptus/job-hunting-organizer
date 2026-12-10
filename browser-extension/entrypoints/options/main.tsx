import React from 'react';
import ReactDOM from 'react-dom/client';
import '../../src/app.css';
import { SettingsPage } from '@/src/pages/SettingsPage';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SettingsPage />
  </React.StrictMode>,
);
