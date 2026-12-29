import React from 'react';
import { getLang, setLang, type Lang } from '../i18n';

const OPTIONS: { id: Lang; label: string; name: string }[] = [
  { id: 'pt', label: 'PT', name: 'Português' },
  { id: 'en', label: 'EN', name: 'English' },
  { id: 'uk', label: 'UA', name: 'Українська' },
];

export const LanguageSwitcher: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`lang-switch ${className}`} role="group" aria-label={'Idioma / Language' /* nos dois idiomas de propósito */}>
    {OPTIONS.map((o) => (
      <button key={o.id} type="button" title={o.name} aria-pressed={getLang() === o.id} onClick={() => getLang() !== o.id && setLang(o.id)}>
        {o.label}
      </button>
    ))}
  </div>
);
