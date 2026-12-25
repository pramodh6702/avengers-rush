import './styles.css';
import { App } from './App.js';

function isDebugEnabled() {
  try {
    return new URLSearchParams(window.location.search).get('debug') === '1';
  } catch {
    return false;
  }
}

function showFatalError(error) {
  console.error('AVENGERS RUSH failed to start:', error);
  const panel = document.getElementById('fatal-error');
  if (!panel) return;
  panel.hidden = false;
  const message = panel.querySelector('[data-error-message]');
  if (message && error instanceof Error && error.message) {
    message.textContent = error.message;
  }
}

let app = null;

try {
  app = new App();
  if (isDebugEnabled()) {
    window.__AVENGERS_RUSH__ = app.createDebugApi();
  }
} catch (error) {
  showFatalError(error);
}

if (app) {
  const teardown = () => {
    if (!app) return;
    if (window.__AVENGERS_RUSH__) delete window.__AVENGERS_RUSH__;
    const current = app;
    app = null;
    current.destroy();
  };

  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) teardown();
  });
  import.meta.hot?.dispose(teardown);
}
