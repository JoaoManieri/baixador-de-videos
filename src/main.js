'use strict';

const {
  app, BrowserWindow, ipcMain, dialog, shell, clipboard, Notification,
} = require('electron');
const fs = require('fs');
const path = require('path');

const { Engine } = require('./ytdlp');
const { Settings } = require('./settings');
const { DownloadManager } = require('./downloads');
const { AppUpdater } = require('./updater');

const APP_ID = 'io.github.baixadordevideos.app';
const YTDLP_UPDATE_EVERY_MS = 24 * 60 * 60 * 1000;
const COOKIE_BROWSERS = ['', 'chrome', 'chromium', 'brave', 'edge', 'firefox', 'opera', 'vivaldi', 'safari', 'whale'];

let win = null;
let settings;
let engine;
let downloads;
let updater;
let quitting = false;
let infoAbort = null;
let engineState = { state: 'starting', message: 'Preparando…' };

function defaultDownloadDir() {
  try {
    return app.getPath('downloads');
  } catch {
    return app.getPath('home');
  }
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function setEngineState(patch) {
  engineState = { ...engineState, ...patch };
  send('engine:status', engineState);
}

async function initEngine() {
  setEngineState({ state: 'starting', message: 'Preparando…', progress: null });
  const freshInstall = !fs.existsSync(engine.managedPath);
  try {
    const status = await engine.init((s) => setEngineState(s));
    if (freshInstall && engine.managed) settings.set({ ytdlpCheckedAt: Date.now() });
    setEngineState({ state: 'ready', message: null, progress: null, ...status });
    autoUpdateYtDlp();
  } catch (err) {
    setEngineState({ state: 'error', message: err.message, progress: null });
  }
}

/** Os sites mudam com frequência; manter o yt-dlp em dia evita a maioria dos erros. */
async function autoUpdateYtDlp() {
  if (!engine.managed) return;
  if (Date.now() - (settings.get('ytdlpCheckedAt') || 0) < YTDLP_UPDATE_EVERY_MS) return;
  try {
    const result = await engine.update();
    settings.set({ ytdlpCheckedAt: Date.now() });
    if (result.updated) setEngineState({ ...engine.status() });
  } catch { /* tenta de novo na próxima abertura */ }
}

function notify(title, body) {
  if (!Notification.isSupported() || (win && win.isFocused())) return;
  const n = new Notification({ title, body, silent: false });
  n.on('click', () => { if (win) { win.show(); win.focus(); } });
  n.show();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1040,
    height: 800,
    minWidth: 760,
    minHeight: 600,
    show: false,
    backgroundColor: '#0d0f14',
    title: 'Baixador de Vídeos',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event) => event.preventDefault());

  win.on('close', (event) => {
    if (quitting || !downloads.hasActive()) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['Continuar baixando', 'Cancelar downloads e sair'],
      defaultId: 0,
      cancelId: 0,
      title: 'Downloads em andamento',
      message: 'Ainda há downloads em andamento.',
      detail: 'Se você sair agora, eles serão cancelados.',
    });
    if (choice === 0) {
      event.preventDefault();
      return;
    }
    quitting = true;
    downloads.cancelAll();
  });

  win.on('closed', () => { win = null; });
}

/** Registra um canal IPC que devolve { ok, data } ou { ok: false, error, hint }. */
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!win || event.sender !== win.webContents) return { ok: false, error: 'Origem não autorizada.' };
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      return { ok: false, error: err.message, hint: err.hint || null, aborted: Boolean(err.aborted) };
    }
  });
}

function jobOrThrow(id) {
  const job = downloads.get(id);
  if (!job) throw new Error('Download não encontrado.');
  return job;
}

function registerIpc() {
  handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    packaged: app.isPackaged,
  }));

  handle('engine:status', () => engineState);
  handle('engine:retry', () => initEngine());
  handle('engine:update', async () => {
    setEngineState({ updating: true });
    try {
      const result = await engine.update();
      settings.set({ ytdlpCheckedAt: Date.now() });
      setEngineState({ state: 'ready', message: null, ...engine.status() });
      return result;
    } finally {
      setEngineState({ updating: false });
    }
  });

  handle('info:get', async (url) => {
    if (infoAbort) infoAbort.abort();
    const controller = new AbortController();
    infoAbort = controller;
    try {
      const parsed = new URL(String(url || '').trim());
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Link inválido.');
      return await engine.getInfo(parsed.toString(), settings.all(), controller.signal);
    } finally {
      if (infoAbort === controller) infoAbort = null;
    }
  });
  handle('info:cancel', () => {
    if (infoAbort) infoAbort.abort();
  });

  handle('jobs:list', () => downloads.list());
  handle('jobs:add', (req) => downloads.add(req || {}));
  handle('jobs:cancel', (id) => downloads.cancel(id));
  handle('jobs:retry', (id) => downloads.retry(id));
  handle('jobs:remove', (id) => downloads.remove(id));
  handle('jobs:clear', () => downloads.clearFinished());
  handle('jobs:open', async (id) => {
    const job = jobOrThrow(id);
    const file = job.files[job.files.length - 1];
    if (!file || !fs.existsSync(file)) throw new Error('O arquivo não foi encontrado. Ele pode ter sido movido ou apagado.');
    const error = await shell.openPath(file);
    if (error) throw new Error(error);
  });
  handle('jobs:reveal', async (id) => {
    const job = jobOrThrow(id);
    const file = job.files[job.files.length - 1];
    if (file && fs.existsSync(file)) {
      shell.showItemInFolder(file);
      return;
    }
    const error = await shell.openPath(job.outputDir || settings.get('outputDir'));
    if (error) throw new Error(error);
  });

  handle('settings:get', () => settings.all());
  handle('settings:set', (patch = {}) => {
    const clean = {};
    if (['video', 'mp3', 'm4a'].includes(patch.mode)) clean.mode = patch.mode;
    if (patch.quality === 'best' || /^\d+$/.test(String(patch.quality))) clean.quality = String(patch.quality);
    if (COOKIE_BROWSERS.includes(patch.cookiesBrowser)) clean.cookiesBrowser = patch.cookiesBrowser;
    if (Number.isInteger(patch.maxConcurrent)) clean.maxConcurrent = Math.min(Math.max(patch.maxConcurrent, 1), 4);
    if (typeof patch.notifications === 'boolean') clean.notifications = patch.notifications;
    const result = settings.set(clean);
    if ('maxConcurrent' in clean) downloads.pump();
    return result;
  });

  handle('folder:choose', async () => {
    const result = await dialog.showOpenDialog(win, {
      title: 'Escolha onde salvar os downloads',
      defaultPath: settings.get('outputDir'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return settings.all();
    return settings.set({ outputDir: result.filePaths[0] });
  });
  handle('folder:open', async () => {
    const dir = settings.get('outputDir');
    fs.mkdirSync(dir, { recursive: true });
    const error = await shell.openPath(dir);
    if (error) throw new Error(error);
  });

  handle('clipboard:read', () => clipboard.readText());
  handle('link:open', (url) => {
    if (/^https:\/\//i.test(String(url))) return shell.openExternal(url);
    throw new Error('Link inválido.');
  });

  handle('update:state', () => updater.getState());
  handle('update:check', () => updater.check());
  handle('update:download', () => updater.download());
  handle('update:install', () => {
    if (updater.getState().status !== 'ready') return false;
    quitting = true;
    downloads.cancelAll();
    return updater.install();
  });
}

function bootstrap() {
  app.setAppUserModelId(APP_ID);

  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  app.whenReady().then(() => {
    settings = new Settings(path.join(app.getPath('userData'), 'settings.json'), {
      outputDir: defaultDownloadDir(),
      mode: 'video',
      quality: 'best',
      cookiesBrowser: '',
      maxConcurrent: 2,
      notifications: true,
      ytdlpCheckedAt: 0,
    });

    engine = new Engine({
      binDir: path.join(app.getPath('userData'), 'bin'),
      electronExec: process.execPath,
    });

    downloads = new DownloadManager(engine, () => settings.all());
    const lastStatus = new Map();
    downloads.on('update', (job) => {
      send('job:update', job);
      const prev = lastStatus.get(job.id);
      lastStatus.set(job.id, job.status);
      if (prev === job.status || !settings.get('notifications')) return;
      if (job.status === 'done') notify('Download concluído', job.title || job.url);
      if (job.status === 'error') notify('O download falhou', job.title || job.url);
    });
    downloads.on('removed', (id) => {
      lastStatus.delete(id);
      send('job:removed', id);
    });

    updater = new AppUpdater();
    updater.on('state', (state) => send('update:state', state));

    registerIpc();
    createWindow();
    initEngine();
    updater.start();
  });

  app.on('window-all-closed', () => app.quit());
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  bootstrap();
}
