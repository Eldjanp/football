let lang: 'sq' | 'en' = 'sq';
export function setLang(l: 'sq' | 'en') { lang = l; document.documentElement.lang = l; }
export function getLang() { return lang; }
/** Inline bilingual string: T('Ruaj', 'Save'). */
export function T(sq: string, en: string): string { return lang === 'en' ? en : sq; }
