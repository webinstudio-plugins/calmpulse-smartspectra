/**
 * Optional Electron Desktop Launcher for CalmPulse.
 *
 * Uses Presage's official `@smartspectra/node-sdk/main` IPC bridge (`bindSmartSpectraIpc`)
 * and strict media permission scoping so desktop users can run CalmPulse as a dedicated
 * native window without bloating `npm install` when Electron isn't installed.
 *
 * Usage:
 *   npm install -D electron
 *   npm run desktop
 */

import { createRequire } from 'node:module';
import { createCalmPulseServer } from '../src/server.mjs';

const require = createRequire(import.meta.url);

async function bootElectron() {
  let electron;
  try {
    electron = require('electron');
  } catch {
    console.error(
      'Electron is optional and not installed. Run "npm start" for the local web dashboard, or install Electron with "npm install -D electron" and re-run "npm run desktop".',
    );
    process.exit(1);
  }

  const { app, BrowserWindow, session } = electron;
  const { bindSmartSpectraIpc } = require('@smartspectra/node-sdk/main');

  const calmPulseServer = createCalmPulseServer();
  const { url } = await calmPulseServer.listen(0, '127.0.0.1');

  await app.whenReady();

  // Grant camera permission ONLY to our own localhost CalmPulse window.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const requestingUrl = (details && details.requestingUrl) || (wc && wc.getURL()) || '';
    callback(permission === 'media' && requestingUrl.startsWith(url));
  });

  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 680,
    title: 'CalmPulse — Biometric Accessibility Guard',
    webPreferences: {
      preload: require.resolve('@smartspectra/node-sdk/preload'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  bindSmartSpectraIpc(win);
  await win.loadURL(url);

  app.on('window-all-closed', async () => {
    await calmPulseServer.bridge.revokeConsentAndWipe('electron_window_closed');
    await calmPulseServer.close();
    if (process.platform !== 'darwin') app.quit();
  });
}

bootElectron().catch((err) => {
  console.error('[CalmPulse Electron] Startup error:', err);
  process.exit(1);
});
