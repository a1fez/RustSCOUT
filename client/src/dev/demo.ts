// Флаг демо-режима (только `npm run dev`). Моки подключаются в main.tsx при загрузке.
export const DEMO_KEY = 'rustscout_demo';

export const isDemoOn = () => {
  try { return localStorage.getItem(DEMO_KEY) === '1'; } catch { return false; }
};

/** Включить демо и перезагрузить. autoRoom — сразу создать комнату на странице «Сессия». */
export const enableDemo = (autoRoom = false) => {
  try {
    localStorage.setItem(DEMO_KEY, '1');
    if (autoRoom) sessionStorage.setItem('rustscout_demo_autoroom', '1');
  } catch { /* ignore */ }
  window.location.reload();
};

export const disableDemo = () => {
  try { localStorage.removeItem(DEMO_KEY); } catch { /* ignore */ }
  window.location.reload();
};
