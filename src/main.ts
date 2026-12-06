import { registerSW } from 'virtual:pwa-register';
import './style.css';

declare const __BUILD_TIME__: string;

registerSW({ immediate: true });

const app = document.querySelector<HTMLDivElement>('#app')!;
const built = new Date(__BUILD_TIME__).toLocaleString();

app.innerHTML = `
  <main class="shell">
    <h1>ImproHelper</h1>
    <p class="muted">Build ${built}</p>
    <p class="muted" id="status"></p>
  </main>
`;

const status = document.querySelector<HTMLParagraphElement>('#status')!;
const showStatus = () => {
  const standalone = window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  status.textContent = `${navigator.onLine ? 'Online' : 'Offline'} · ${standalone ? 'Installed' : 'Browser tab'}`;
};
window.addEventListener('online', showStatus);
window.addEventListener('offline', showStatus);
showStatus();
