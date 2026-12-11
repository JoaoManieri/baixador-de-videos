'use strict';

const crypto = require('crypto');
const { EventEmitter } = require('events');

const MODES = ['video', 'mp3', 'm4a'];
const FINISHED = ['done', 'error', 'canceled'];

/** Fila de downloads com limite de downloads simultâneos. */
class DownloadManager extends EventEmitter {
  constructor(engine, getSettings) {
    super();
    this.engine = engine;
    this.getSettings = getSettings;
    this.jobs = new Map();
    this.running = new Map();
    this.timers = new Map();
  }

  list() {
    return [...this.jobs.values()].map((j) => this.snapshot(j));
  }

  get(id) {
    return this.jobs.get(id) || null;
  }

  hasActive() {
    return [...this.jobs.values()].some((j) => j.status === 'running' || j.status === 'queued');
  }

  snapshot(job) {
    return JSON.parse(JSON.stringify(job));
  }

  add(req) {
    let url;
    try {
      url = new URL(String(req.url || '').trim());
    } catch {
      throw new Error('Link inválido.');
    }
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Use um link que comece com http:// ou https://');

    const job = {
      id: crypto.randomUUID(),
      url: url.toString(),
      mode: MODES.includes(req.mode) ? req.mode : 'video',
      quality: /^\d+$/.test(String(req.quality)) ? String(req.quality) : 'best',
      playlist: Boolean(req.playlist),
      title: req.title || null,
      thumbnail: req.thumbnail || null,
      uploader: req.uploader || null,
      createdAt: Date.now(),
    };
    this.reset(job);
    this.jobs.set(job.id, job);
    this.emitUpdate(job, true);
    this.pump();
    return this.snapshot(job);
  }

  reset(job) {
    Object.assign(job, {
      status: 'queued',
      stage: 'Na fila',
      percent: 0,
      speed: null,
      eta: null,
      downloaded: 0,
      total: 0,
      item: null,
      files: [],
      error: null,
      hint: null,
      outputDir: null,
    });
  }

  cancel(id) {
    const job = this.jobs.get(id);
    if (!job) return;
    if (job.status === 'queued') {
      job.status = 'canceled';
      job.stage = 'Cancelado';
      this.emitUpdate(job, true);
    } else if (job.status === 'running') {
      job.stage = 'Cancelando…';
      this.emitUpdate(job, true);
      const handle = this.running.get(id);
      if (handle) handle.cancel();
    }
  }

  cancelAll() {
    for (const job of this.jobs.values()) this.cancel(job.id);
  }

  retry(id) {
    const job = this.jobs.get(id);
    if (!job || !FINISHED.includes(job.status)) return;
    this.reset(job);
    this.emitUpdate(job, true);
    this.pump();
  }

  remove(id) {
    const job = this.jobs.get(id);
    if (!job) return;
    if (job.status === 'running') this.cancel(id);
    this.jobs.delete(id);
    this.emit('removed', id);
  }

  clearFinished() {
    for (const job of [...this.jobs.values()]) {
      if (FINISHED.includes(job.status)) this.remove(job.id);
    }
  }

  pump() {
    const settings = this.getSettings();
    const max = Math.min(Math.max(Number(settings.maxConcurrent) || 2, 1), 4);
    for (const job of this.jobs.values()) {
      if (this.running.size >= max) break;
      if (job.status === 'queued') this.start(job, settings);
    }
  }

  start(job, settings) {
    job.status = 'running';
    job.stage = 'Conectando ao site…';
    job.outputDir = settings.outputDir;
    let lastKind = null;
    let sawDownload = false; // nenhum byte baixado antes do arquivo final = ele já existia
    let existing = 0;

    const handlers = {
      onItem: (item) => {
        if (job.playlist) {
          const count = item.n_entries || item.playlist_count || null;
          job.item = { index: item.playlist_index || null, count, title: item.title || null };
          if (item.playlist_title) job.title = item.playlist_title;
          else if (!job.title) job.title = item.title;
        } else if (item.title) {
          job.title = item.title;
        }
        if (!job.thumbnail && item.thumbnail) job.thumbnail = item.thumbnail;
        job.percent = 0;
        job.stage = 'Preparando…';
        lastKind = null;
        sawDownload = false;
        this.emitUpdate(job, true);
      },
      onProgress: (p) => {
        if (p.status === 'downloading') sawDownload = true;
        if (p.kind && p.kind !== lastKind) lastKind = p.kind;
        const label = job.mode !== 'video' ? 'Baixando áudio'
          : lastKind === 'audio' ? 'Baixando faixa de áudio'
            : 'Baixando vídeo';
        job.stage = p.status === 'finished' ? 'Processando…' : label;
        if (p.percent != null) job.percent = Math.min(100, Math.max(0, p.percent));
        job.speed = p.speed;
        job.eta = p.eta;
        job.downloaded = p.downloaded;
        job.total = p.total;
        this.emitUpdate(job, p.status === 'finished');
      },
      onStage: (text) => {
        job.stage = text;
        job.speed = null;
        job.eta = null;
        this.emitUpdate(job, true);
      },
      onFile: (file) => {
        if (!sawDownload) existing += 1;
        sawDownload = false;
        job.files.push(file);
        this.emitUpdate(job, true);
      },
      onLog: () => {},
      onExit: (result) => {
        this.running.delete(job.id);
        job.speed = null;
        job.eta = null;
        if (result.canceled) {
          job.status = 'canceled';
          job.stage = 'Cancelado';
        } else if (result.code === 0 || (job.playlist && job.files.length > 0)) {
          job.status = 'done';
          job.percent = 100;
          const failed = result.code === 0 ? 0 : result.errors.length;
          if (job.playlist) {
            const n = job.files.length;
            job.stage = `${n} ${n === 1 ? 'arquivo baixado' : 'arquivos baixados'}${failed ? ` · ${failed} com erro` : ''}`;
          } else {
            job.stage = existing ? 'Já estava na pasta' : 'Concluído';
          }
          if (failed) {
            job.error = result.error;
            job.hint = result.hint;
          }
        } else {
          job.status = 'error';
          job.stage = 'Falhou';
          job.error = result.error || `O yt-dlp terminou com código ${result.code}.`;
          job.hint = result.hint;
        }
        if (this.jobs.has(job.id)) this.emitUpdate(job, true);
        this.pump();
      },
    };

    try {
      this.running.set(job.id, this.engine.download(job, settings, handlers));
    } catch (err) {
      this.running.delete(job.id);
      job.status = 'error';
      job.stage = 'Falhou';
      job.error = err.message;
    }
    this.emitUpdate(job, true);
  }

  /** Envia o estado do download à interface, no máximo ~7 vezes por segundo. */
  emitUpdate(job, force = false) {
    const pending = this.timers.get(job.id);
    if (force) {
      if (pending) clearTimeout(pending);
      this.timers.delete(job.id);
      this.emit('update', this.snapshot(job));
      return;
    }
    if (pending) return;
    this.timers.set(job.id, setTimeout(() => {
      this.timers.delete(job.id);
      if (this.jobs.has(job.id)) this.emit('update', this.snapshot(job));
    }, 150));
  }
}

module.exports = { DownloadManager };
