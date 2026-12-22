let saved; try { saved = localStorage.getItem('avena-theme'); } catch {}
document.documentElement.dataset.theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
addEventListener('DOMContentLoaded', () => document.querySelector('#theme').addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t; try { localStorage.setItem('avena-theme', t); } catch {}
}));
