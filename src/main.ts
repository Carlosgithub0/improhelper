import { registerSW } from 'virtual:pwa-register';
import './style.css';
import { mountPractice } from './ui/practice';

declare const __BUILD_TIME__: string;

registerSW({ immediate: true });

const app = document.querySelector<HTMLDivElement>('#app')!;
mountPractice(app);

const build = document.createElement('footer');
build.className = 'build';
build.textContent = `build ${new Date(__BUILD_TIME__).toLocaleString()}`;
app.appendChild(build);
