export type Theme = 'system' | 'light' | 'dark';

const KEY = 'eduble-theme';

export const THEME_SCRIPT = `(function(){var t;try{t=localStorage.getItem('${KEY}')}catch(e){}
var m=matchMedia('(prefers-color-scheme: dark)');
function a(){var s;try{s=localStorage.getItem('${KEY}')}catch(e){s=t}
document.documentElement.classList.toggle('dark',s==='dark'||(s!=='light'&&m.matches))}
a();m.addEventListener('change',a)})()`;

export function getTheme(): Theme {
  try {
    const stored = localStorage.getItem(KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

export function setTheme(theme: Theme) {
  try {
    if (theme === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch { /* storage blocked: applies until reload */ }
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}
