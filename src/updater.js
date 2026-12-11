'use strict';

/**
 * Atualização do próprio app a partir das Releases do GitHub (electron-updater).
 * O app verifica sozinho ao abrir e a cada 6 horas; quando há versão nova, a
 * interface oferece baixar e, depois, reiniciar para instalar.
 */

const { app } = require('electron');
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Lê owner/repo do app-update.yml que o electron-builder grava no app empacotado. */
function readRepo() {
  try {
    const yml = fs.readFileSync(path.join(process.resourcesPath, 'app-update.yml'), 'utf8');
    const owner = (yml.match(/^owner:\s*['"]?([^'"\s]+)/m) || [])[1];
    const repo = (yml.match(/^repo:\s*['"]?([^'"\s]+)/m) || [])[1];
    return owner && repo ? { owner, repo } : null;
  } catch {
    return null;
  }
}

function plainText(notes) {
  if (!notes) return null;
  const text = (Array.isArray(notes) ? notes.map((n) => n.note || '').join('\n') : String(notes))
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text ? text.slice(0, 600) : null;
}

function friendlyError(err) {
  const msg = String((err && err.message) || err || '');
  if (/404|no published versions|unable to find latest version|cannot find latest/i.test(msg)) {
    return 'Ainda não há nenhuma versão publicada no GitHub.';
  }
  if (/net::|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|network/i.test(msg)) {
    return 'Sem conexão com o GitHub para verificar atualizações.';
  }
  return msg.split('\n')[0].slice(0, 200);
}

class AppUpdater extends EventEmitter {
  constructor() {
    super();
    const repo = app.isPackaged ? readRepo() : null;
    this.state = {
      status: 'idle', // idle | checking | latest | available | downloading | ready | error | unsupported
      current: app.getVersion(),
      supported: false,
      canInstall: false,
      version: null,
      notes: null,
      percent: null,
      error: null,
      releaseUrl: repo ? `https://github.com/${repo.owner}/${repo.repo}/releases/latest` : null,
      reason: null,
    };
    this.updater = null;
    this.timer = null;

    if (!app.isPackaged) {
      this.state.status = 'unsupported';
      this.state.reason = 'As atualizações automáticas funcionam apenas no app instalado (não no modo de desenvolvimento).';
      return;
    }
    if (!repo) {
      this.state.status = 'unsupported';
      this.state.reason = 'Este build não foi configurado para buscar atualizações.';
      return;
    }
    try {
      ({ autoUpdater: this.updater } = require('electron-updater'));
    } catch {
      this.state.status = 'unsupported';
      this.state.reason = 'Módulo de atualização indisponível.';
      return;
    }

    this.state.supported = true;
    // No macOS, instalar sozinho exige app assinado pela Apple; lá o app só avisa e abre a página.
    this.state.canInstall = process.platform === 'win32'
      || (process.platform === 'linux' && Boolean(process.env.APPIMAGE));

    const u = this.updater;
    u.autoDownload = false;
    u.autoInstallOnAppQuit = true;
    u.logger = null;
    u.on('checking-for-update', () => this.set({ status: 'checking', error: null }));
    u.on('update-available', (info) => this.set({
      status: 'available', version: info.version, notes: plainText(info.releaseNotes),
    }));
    u.on('update-not-available', () => this.set({ status: 'latest' }));
    u.on('download-progress', (p) => this.set({ status: 'downloading', percent: p.percent }));
    u.on('update-downloaded', (info) => this.set({ status: 'ready', version: info.version, percent: 100 }));
    u.on('error', (err) => this.set({ status: 'error', error: friendlyError(err) }));
  }

  set(patch) {
    Object.assign(this.state, patch);
    this.emit('state', { ...this.state });
  }

  getState() {
    return { ...this.state };
  }

  start() {
    if (!this.state.supported) return;
    setTimeout(() => this.check(), 8000).unref();
    this.timer = setInterval(() => this.check(), CHECK_INTERVAL_MS);
    this.timer.unref();
  }

  async check() {
    if (!this.state.supported) return this.getState();
    if (['downloading', 'ready'].includes(this.state.status)) return this.getState();
    try {
      await this.updater.checkForUpdates();
    } catch (err) {
      this.set({ status: 'error', error: friendlyError(err) });
    }
    return this.getState();
  }

  async download() {
    if (!this.state.supported || !this.state.canInstall) return this.getState();
    const retrying = this.state.status === 'error' && this.state.version;
    if (this.state.status !== 'available' && !retrying) return this.getState();
    this.set({ status: 'downloading', percent: 0, error: null });
    try {
      await this.updater.downloadUpdate();
    } catch (err) {
      this.set({ status: 'error', error: friendlyError(err) });
    }
    return this.getState();
  }

  install() {
    if (this.state.status !== 'ready') return false;
    setImmediate(() => this.updater.quitAndInstall(false, true));
    return true;
  }
}

module.exports = { AppUpdater };
