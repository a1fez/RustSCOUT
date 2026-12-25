// Плашка демо-режима в левом нижнем углу — только в `npm run dev`.
// Сам мок-бэкенд (mockApi.ts) сюда не импортируется: переключатель лишь ставит
// флаг в localStorage и перезагружает страницу, а main.tsx при загрузке решает,
// подключать ли моки.
import { useState } from 'react';
import { disableDemo, enableDemo, isDemoOn } from './demo';

export const DemoToggle = () => {
  const [on] = useState(isDemoOn);
  const toggle = () => (on ? disableDemo() : enableDemo());

  return (
    <button
      type="button"
      onClick={toggle}
      title={on ? 'Ответы сервера подменены моками. Нажмите, чтобы выключить.' : 'Включить демо-режим с мок-данными'}
      style={{
        position: 'fixed', left: 14, bottom: 14, zIndex: 9999,
        display: 'inline-flex', alignItems: 'center', gap: 8,
        height: 30, padding: '0 12px', borderRadius: 999,
        border: `1px solid ${on ? '#2d6b45' : '#27272a'}`,
        background: on ? 'rgba(10, 30, 18, 0.92)' : 'rgba(12, 12, 13, 0.92)',
        color: on ? '#3fcf73' : '#a1a1aa',
        fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 700, cursor: 'pointer',
        backdropFilter: 'blur(6px)',
      }}
    >
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: on ? '#3fcf73' : '#52525b' }} />
      {on ? 'DEMO · вкл' : 'DEMO · выкл'}
    </button>
  );
};

export default DemoToggle;
