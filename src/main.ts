import './style.css';
import { App } from './app';

const app = new App();
app.mount(document.getElementById('app')!);
(window as any).ftApp = app;

// Android hardware back button closes dialogs / side panel first
document.addEventListener('backbutton', () => {
  const m = document.querySelector('.modal-back');
  if (m) { m.remove(); return; }
});
