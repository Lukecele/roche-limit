import './style.css';
import { RocheGame } from './game';

const root = document.getElementById('app');
if (root) {
  new RocheGame(root).start().catch((err) => {
    console.error('ROCHE LIMIT boot error:', err);
    root.innerHTML = `<div style="padding:24px;color:#fecdd3;font-family:sans-serif;text-align:center;">
      <h2>Unable to start ROCHE LIMIT</h2>
      <p style="color:#94a3b8;">Please enable WebGL hardware acceleration and reload the page.</p>
    </div>`;
  });
}

if ('serviceWorker' in navigator && window.self === window.top) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
