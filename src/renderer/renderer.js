'use strict';

/* global api */

const $ = (sel) => document.querySelector(sel);

const els = {
  form: $('#url-form'),
  url: $('#url'),
  clearUrl: $('#btn-clear-url'),
  paste: $('#btn-paste'),
  download: $('#btn-download'),
  preview: $('#preview'),
  pvThumb: $('#pv-thumb'),
  pvDuration: $('#pv-duration'),
  pvSite: $('#pv-site'),
  pvTitle: $('#pv-title'),
  pvMeta: $('#pv-meta'),
  analyzing: $('#analyzing'),
  analyzeError: $('#analyze-error'),
  mode: $('#mode'),
  qualityField: $('#quality-field'),
  quality: $('#quality'),
  playlistWrap: $('#playlist-wrap'),
  playlist: $('#playlist'),
  folder: $('#btn-folder'),
  folderPath: $('#folder-path'),
  openFolder: $('#btn-open-folder'),
  jobs: $('#jobs'),
  jobsCount: $('#jobs-count'),
  empty: $('#empty'),
  clearFinished: $('#btn-clear-finished'),
  engineDot: $('#engine-dot'),
  engineText: $('#engine-text'),
  engineProgress: $('#engine-progress'),
  engineRetry: $('#btn-engine-retry'),
  engineUpdate: $('#btn-engine-update'),
  appVersion: $('#app-version'),
  dropOverlay: $('#drop-overlay'),
  settingsBtn: $('#btn-settings'),
  settings: $('#settings'),
  setCookies: $('#set-cookies'),
  setConcurrent: $('#set-concurrent'),
  setNotifications: $('#set-notifications'),
  setUpdateText: $('#set-update-text'),
  setUpdateCheck: $('#set-update-check'),
  setEngineText: $('#set-engine-text'),
  setEngineUpdate: $('#set-engine-update'),
  banner: $('#update-banner'),
  bannerTitle: $('#update-title'),
  bannerDetail: $('#update-detail'),
  bannerProgress: $('#update-progress'),
  bannerNotes: $('#update-notes'),
  bannerAction: $('#update-action'),
  bannerDismiss: $('#update-dismiss'),
  toast: $('#toast'),
  jobTemplate: $('#job-template'),
};

const state = {
  settings: {},
  engine: { state: 'starting' },
  info: null,
  infoUrl: null,
  analyzingUrl: null,
  jobs: new Map(),
  rows: new Map(),
  update: null,
  dismissedUpdate: null,
};

const QUALITY_LABELS = { 4320: '4320p (8K)', 2160: '2160p (4K)', 1440: '1440p (2K)', 1080: '1080p (Full HD)', 720: '720p (HD)' };
const DEFAULT_HEIGHTS = [2160, 1440, 1080, 720, 480, 360];
const STATUS_LABELS = { queued: 'Na fila', running: 'Baixando', done: 'Concluído', error: 'Erro', canceled: 'Cancelado' };

const ICONS = {
  cancel: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="m8 5 11 7-11 7Z"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>',
  retry: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16m0 5v-5h5"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13"/></svg>',
};

/* ---------------- utilidades ---------------- */

async function call(promise) {
  const res = await promise;
  if (!res || !res.ok) {
    const err = new Error((res && res.error) || 'Algo deu errado.');
    err.hint = res && res.hint;
    err.aborted = res && res.aborted;
    throw err;
  }
  return res.data;
}

const numberFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

function formatBytes(bytes) {
  if (!bytes) return null;
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let value = bytes;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${numberFmt.format(value)} ${units[i]}`;
}

function formatTime(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return null;
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Extrai o primeiro link de um texto colado (aceita também "youtube.com/..." sem https). */
function extractUrl(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const match = raw.match(/https?:\/\/[^\s<>"'`]+/i);
  let candidate = match ? match[0] : raw;
  if (!match) {
    if (/\s/.test(candidate) || !/^[\w-]+(\.[\w-]+)+(\/|$)/.test(candidate)) return null;
    candidate = `https://${candidate}`;
  }
  try {
    const url = new URL(candidate);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.toString() : null;
  } catch {
    return null;
  }
}

function urlHasList(url) {
  try {
    return new URL(url).searchParams.has('list');
  } catch {
    return false;
  }
}

let toastTimer = null;
function toast(message, isError = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle('error', isError);
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, isError ? 6000 : 3200);
}

function setImage(img, src) {
  if (!src) {
    img.removeAttribute('src');
    return;
  }
  if (img.getAttribute('src') === src) return;
  img.onerror = () => img.removeAttribute('src');
  img.src = src;
}

/* ---------------- link, análise e opções ---------------- */

function currentUrl() {
  return extractUrl(els.url.value);
}

function engineReady() {
  return state.engine.state === 'ready';
}

function refreshComposer() {
  const url = currentUrl();
  els.clearUrl.hidden = !els.url.value;
  els.download.disabled = !url || !engineReady();

  const info = state.infoUrl === url ? state.info : null;
  const showPlaylistToggle = Boolean(url) && (info ? info.urlHasPlaylist : urlHasList(url));
  els.playlistWrap.hidden = !showPlaylistToggle;

  const mode = state.settings.mode || 'video';
  for (const btn of els.mode.querySelectorAll('button')) {
    btn.setAttribute('aria-checked', String(btn.dataset.value === mode));
  }
  els.qualityField.hidden = mode !== 'video';
}

function renderQualityOptions() {
  const url = currentUrl();
  const info = state.infoUrl === url ? state.info : null;
  const heights = info && info.heights && info.heights.length ? info.heights : DEFAULT_HEIGHTS;
  const preferred = state.settings.quality || 'best';

  els.quality.textContent = '';
  const best = document.createElement('option');
  best.value = 'best';
  best.textContent = info && info.heights && info.heights.length
    ? `Melhor disponível (${info.heights[0]}p)`
    : 'Melhor disponível';
  els.quality.append(best);
  for (const h of heights) {
    const opt = document.createElement('option');
    opt.value = String(h);
    opt.textContent = QUALITY_LABELS[h] || `${h}p`;
    els.quality.append(opt);
  }

  // Usa a qualidade preferida; se este vídeo não a tiver, a maior abaixo dela.
  let selected = 'best';
  if (preferred !== 'best') {
    const target = Number(preferred);
    const fit = heights.filter((h) => h <= target).sort((a, b) => b - a)[0];
    if (fit) selected = String(fit);
  }
  els.quality.value = selected;
}

function clearPreview() {
  state.info = null;
  state.infoUrl = null;
  els.preview.hidden = true;
  els.analyzeError.hidden = true;
  els.analyzing.hidden = true;
}

function showPreview(info) {
  setImage(els.pvThumb, info.thumbnail);
  els.pvSite.textContent = info.site || '';
  els.pvTitle.textContent = info.title;
  const duration = formatTime(info.duration);
  els.pvDuration.hidden = !duration || info.type === 'playlist';
  els.pvDuration.textContent = duration || '';

  const meta = [];
  if (info.type === 'playlist') meta.push(`Playlist${info.count ? ` · ${info.count} vídeos` : ''}`);
  if (info.uploader) meta.push(info.uploader);
  if (info.isLive) meta.push('Ao vivo');
  els.pvMeta.textContent = meta.join(' · ');
  els.preview.hidden = false;
}

function showAnalyzeError(err) {
  els.analyzeError.textContent = '';
  const msg = document.createElement('span');
  msg.textContent = err.message;
  els.analyzeError.append(msg);
  if (err.hint) {
    const hint = document.createElement('span');
    hint.className = 'hint';
    hint.textContent = err.hint;
    els.analyzeError.append(hint);
  }
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'link-btn retry';
  retry.textContent = 'Tentar de novo';
  retry.addEventListener('click', () => analyze());
  els.analyzeError.append(retry);
  els.analyzeError.hidden = false;
}

let analyzeTimer = null;
function scheduleAnalyze(delay = 450) {
  clearTimeout(analyzeTimer);
  analyzeTimer = setTimeout(analyze, delay);
}

async function analyze() {
  const url = currentUrl();
  if (!url || !engineReady()) return;
  if (url === state.infoUrl || url === state.analyzingUrl) return;

  state.analyzingUrl = url;
  els.preview.hidden = true;
  els.analyzeError.hidden = true;
  els.analyzing.hidden = false;
  try {
    const info = await call(api.getInfo(url));
    if (currentUrl() !== url) return;
    state.info = info;
    state.infoUrl = url;
    showPreview(info);
    renderQualityOptions();
  } catch (err) {
    if (err.aborted || currentUrl() !== url) return;
    showAnalyzeError(err);
  } finally {
    if (state.analyzingUrl === url) {
      state.analyzingUrl = null;
      els.analyzing.hidden = true;
    }
    refreshComposer();
  }
}

function onUrlChanged() {
  const url = currentUrl();
  if (url !== state.infoUrl) {
    clearPreview();
    renderQualityOptions();
    if (state.analyzingUrl && state.analyzingUrl !== url) {
      state.analyzingUrl = null;
      api.cancelInfo();
    }
  }
  refreshComposer();
  if (url) scheduleAnalyze();
}

function setUrl(text) {
  const url = extractUrl(text);
  els.url.value = url || String(text || '').trim();
  onUrlChanged();
  if (url) scheduleAnalyze(0);
  else if (els.url.value) toast('Não encontrei um link válido no texto colado.', true);
}

async function pasteFromClipboard() {
  try {
    const text = await call(api.readClipboard());
    if (!text.trim()) {
      toast('A área de transferência está vazia.');
      return;
    }
    setUrl(text);
  } catch (err) {
    toast(err.message, true);
  }
}

async function startDownload(event) {
  if (event) event.preventDefault();
  const url = currentUrl();
  if (!url || !engineReady()) return;

  const info = state.infoUrl === url ? state.info : null;
  const mode = state.settings.mode || 'video';
  const playlist = (info && info.type === 'playlist') || (!els.playlistWrap.hidden && els.playlist.checked);
  const useInfo = info && (info.type === 'playlist' || !playlist);

  try {
    await call(api.addJob({
      url,
      mode,
      quality: mode === 'video' ? els.quality.value : 'best',
      playlist,
      title: useInfo ? info.title : null,
      thumbnail: info ? info.thumbnail : null,
      uploader: useInfo ? info.uploader : null,
    }));
    els.url.value = '';
    els.playlist.checked = false;
    if (state.analyzingUrl) {
      state.analyzingUrl = null;
      api.cancelInfo();
    }
    onUrlChanged();
    els.url.focus();
  } catch (err) {
    toast(err.message, true);
  }
}

async function saveSettings(patch) {
  try {
    state.settings = await call(api.setSettings(patch));
  } catch (err) {
    toast(err.message, true);
  }
}

function renderFolder() {
  // As marcas LRM mantêm as barras no lugar certo com o corte de texto à esquerda (direction: rtl).
  els.folderPath.textContent = state.settings.outputDir ? `‎${state.settings.outputDir}‎` : '…';
  els.folder.title = state.settings.outputDir || '';
}

/* ---------------- lista de downloads ---------------- */

function jobSubtitle(job) {
  const parts = [];
  if (job.playlist) parts.push('Playlist');
  if (job.uploader) parts.push(job.uploader);
  if (job.mode === 'video') parts.push(`MP4 · ${job.quality === 'best' ? 'melhor qualidade' : `${job.quality}p`}`);
  else parts.push(`Áudio ${job.mode.toUpperCase()}`);
  return parts.join(' · ');
}

function jobStatusText(job) {
  if (job.status === 'running') {
    const parts = [];
    if (job.playlist && job.item && job.item.index) {
      parts.push(job.item.count ? `Vídeo ${job.item.index} de ${job.item.count}` : `Vídeo ${job.item.index}`);
    }
    parts.push(job.stage);
    if (job.stage.startsWith('Baixando')) {
      if (job.percent != null) parts.push(`${numberFmt.format(job.percent)}%`);
      const done = formatBytes(job.downloaded);
      const total = formatBytes(job.total);
      if (total) parts.push(done ? `${done} de ${total}` : total);
      const speed = formatBytes(job.speed);
      if (speed) parts.push(`${speed}/s`);
      const eta = formatTime(job.eta);
      if (eta) parts.push(`faltam ${eta}`);
    }
    return parts.join(' · ');
  }
  if (job.status === 'done') {
    const file = job.files[job.files.length - 1];
    const name = file ? file.split(/[\\/]/).pop() : null;
    return job.playlist || !name ? job.stage : `${job.stage} · ${name}`;
  }
  return job.stage;
}

function button(label, icon, onClick, cls = 'ghost') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `btn ${cls}`;
  btn.innerHTML = icon;
  btn.append(document.createTextNode(label));
  btn.addEventListener('click', onClick);
  return btn;
}

function jobAction(fn, id) {
  return async () => {
    try {
      await call(fn(id));
    } catch (err) {
      toast(err.message, true);
    }
  };
}

function renderActions(row, job) {
  const box = row.querySelector('.job-actions');
  box.textContent = '';
  if (job.status === 'queued' || job.status === 'running') {
    box.append(button('Cancelar', ICONS.cancel, jobAction(api.cancelJob, job.id)));
  } else if (job.status === 'done') {
    if (!job.playlist && job.files.length) box.append(button('Abrir', ICONS.play, jobAction(api.openJobFile, job.id), 'primary'));
    const r = document.createElement('div');
    r.className = 'row';
    r.append(button('Pasta', ICONS.folder, jobAction(api.revealJob, job.id)));
    const remove = button('', ICONS.trash, jobAction(api.removeJob, job.id));
    remove.title = 'Remover da lista';
    remove.setAttribute('aria-label', 'Remover da lista');
    r.append(remove);
    box.append(r);
  } else {
    box.append(button('Tentar de novo', ICONS.retry, jobAction(api.retryJob, job.id), 'primary'));
    box.append(button('Remover', ICONS.trash, jobAction(api.removeJob, job.id)));
  }
}

function renderJob(job) {
  let row = state.rows.get(job.id);
  if (!row) {
    row = els.jobTemplate.content.firstElementChild.cloneNode(true);
    state.rows.set(job.id, row);
    els.jobs.prepend(row);
  }

  if (row.dataset.status !== job.status) {
    row.dataset.status = job.status;
    renderActions(row, job);
  }

  setImage(row.querySelector('.job-thumb img'), job.thumbnail);
  const title = row.querySelector('.job-title');
  title.textContent = job.title || job.url;
  title.title = job.title || job.url;
  row.querySelector('.badge').textContent = STATUS_LABELS[job.status] || job.status;
  row.querySelector('.job-sub').textContent = jobSubtitle(job);
  row.querySelector('.job-status').textContent = jobStatusText(job);
  row.querySelector('.bar > div').style.width = `${job.status === 'done' ? 100 : (job.percent || 0)}%`;
  row.classList.toggle('indeterminate', job.status === 'running' && !job.stage.startsWith('Baixando'));

  const errorBox = row.querySelector('.job-error');
  if (job.error && (job.status === 'error' || job.status === 'done')) {
    errorBox.textContent = '';
    const msg = document.createElement('span');
    msg.textContent = job.error;
    errorBox.append(msg);
    if (job.hint) {
      const hint = document.createElement('span');
      hint.className = 'hint';
      hint.textContent = job.hint;
      errorBox.append(hint);
    }
    errorBox.hidden = false;
  } else {
    errorBox.hidden = true;
  }
}

function refreshJobsMeta() {
  const jobs = [...state.jobs.values()];
  els.empty.hidden = jobs.length > 0;
  const active = jobs.filter((j) => j.status === 'running' || j.status === 'queued').length;
  els.jobsCount.textContent = active ? `${active} em andamento` : (jobs.length ? String(jobs.length) : '');
  els.clearFinished.hidden = !jobs.some((j) => ['done', 'error', 'canceled'].includes(j.status));
}

function upsertJob(job) {
  state.jobs.set(job.id, job);
  renderJob(job);
  refreshJobsMeta();
}

function removeJobRow(id) {
  state.jobs.delete(id);
  const row = state.rows.get(id);
  if (row) row.remove();
  state.rows.delete(id);
  refreshJobsMeta();
}

/* ---------------- motor (yt-dlp) ---------------- */

function renderEngine() {
  const e = state.engine;
  els.engineDot.className = `dot ${e.state === 'ready' ? 'ready' : e.state === 'error' ? 'error' : ''}`;
  els.engineProgress.hidden = e.state !== 'installing';
  els.engineRetry.hidden = e.state !== 'error';
  els.engineUpdate.hidden = e.state !== 'ready';
  els.engineUpdate.disabled = Boolean(e.updating);
  els.setEngineUpdate.disabled = Boolean(e.updating) || e.state !== 'ready';

  let text;
  if (e.updating) text = 'Atualizando o yt-dlp…';
  else if (e.state === 'installing') {
    const pct = e.progress != null ? ` ${Math.round(e.progress * 100)}%` : '';
    text = `${e.message || 'Baixando componente…'}${pct}`;
    els.engineProgress.firstElementChild.style.width = `${(e.progress || 0) * 100}%`;
  } else if (e.state === 'ready') {
    text = `Pronto · yt-dlp ${e.version}`;
    if (!e.ffmpeg) text += ' · ffmpeg não encontrado (qualidade e MP3 limitados)';
  } else if (e.state === 'error') text = e.message || 'Falha ao preparar o app.';
  else text = e.message || 'Preparando…';
  els.engineText.textContent = text;
  els.setEngineText.textContent = e.version ? `yt-dlp ${e.version}${e.managed ? '' : ' (do sistema)'}` : text;

  refreshComposer();
}

async function updateEngine() {
  try {
    const result = await call(api.updateEngine());
    toast(result.updated ? `yt-dlp atualizado para ${result.version}.` : `O yt-dlp já está na versão mais recente (${result.version}).`);
  } catch (err) {
    toast(`Não foi possível atualizar: ${err.message}`, true);
  }
}

/* ---------------- atualização do app ---------------- */

function renderUpdate() {
  const u = state.update;
  if (!u) return;

  const texts = {
    unsupported: u.reason || 'Atualizações indisponíveis.',
    idle: `Versão ${u.current}`,
    checking: 'Verificando…',
    latest: `Você está na versão mais recente (${u.current}).`,
    available: `Versão ${u.version} disponível (você tem a ${u.current}).`,
    downloading: `Baixando a versão ${u.version}… ${Math.round(u.percent || 0)}%`,
    ready: `Versão ${u.version} pronta para instalar.`,
    error: u.error || 'Falha ao verificar.',
  };
  els.setUpdateText.textContent = texts[u.status] || '';
  els.setUpdateCheck.disabled = !u.supported || u.status === 'checking' || u.status === 'downloading';

  const key = `${u.status}:${u.version}`;
  const bannerStates = ['available', 'downloading', 'ready'];
  const downloadFailed = u.status === 'error' && u.version && u.canInstall;
  const show = (bannerStates.includes(u.status) || downloadFailed) && state.dismissedUpdate !== key;
  els.banner.hidden = !show;
  if (!show) return;

  els.bannerNotes.hidden = !u.releaseUrl;
  els.bannerProgress.hidden = u.status !== 'downloading';
  els.bannerAction.hidden = u.status === 'downloading';
  els.bannerDismiss.hidden = u.status === 'downloading';

  if (u.status === 'available') {
    els.bannerTitle.textContent = `Nova versão ${u.version} disponível`;
    els.bannerDetail.textContent = u.canInstall
      ? `Você está usando a ${u.current}. A atualização é rápida e mantém seus ajustes.`
      : `Você está usando a ${u.current}. Baixe a nova versão na página de downloads.`;
    els.bannerAction.textContent = u.canInstall ? 'Atualizar agora' : 'Baixar';
  } else if (u.status === 'downloading') {
    els.bannerTitle.textContent = `Baixando a versão ${u.version}…`;
    els.bannerDetail.textContent = `${Math.round(u.percent || 0)}% — você pode continuar usando o app.`;
    els.bannerProgress.firstElementChild.style.width = `${u.percent || 0}%`;
  } else if (u.status === 'ready') {
    els.bannerTitle.textContent = `Versão ${u.version} pronta`;
    els.bannerDetail.textContent = 'Reinicie para concluir — ou ela será instalada quando você fechar o app.';
    els.bannerAction.textContent = 'Reiniciar agora';
  } else {
    els.bannerTitle.textContent = 'Não foi possível baixar a atualização';
    els.bannerDetail.textContent = u.error || '';
    els.bannerAction.textContent = 'Tentar de novo';
  }
}

async function onBannerAction() {
  const u = state.update;
  try {
    if (u.status === 'ready') {
      await call(api.installUpdate());
    } else if (u.canInstall) {
      await call(api.downloadUpdate());
    } else if (u.releaseUrl) {
      await call(api.openLink(u.releaseUrl));
    }
  } catch (err) {
    toast(err.message, true);
  }
}

/* ---------------- configurações ---------------- */

function openSettings() {
  els.setCookies.value = state.settings.cookiesBrowser || '';
  els.setConcurrent.value = String(state.settings.maxConcurrent || 2);
  els.setNotifications.checked = state.settings.notifications !== false;
  renderUpdate();
  renderEngine();
  els.settings.showModal();
}

/* ---------------- arrastar e soltar ---------------- */

let dragDepth = 0;
function isLinkDrag(event) {
  const types = Array.from(event.dataTransfer ? event.dataTransfer.types : []);
  return types.includes('text/uri-list') || types.includes('text/plain');
}

window.addEventListener('dragenter', (event) => {
  if (!isLinkDrag(event)) return;
  event.preventDefault();
  dragDepth += 1;
  els.dropOverlay.hidden = false;
});
window.addEventListener('dragover', (event) => {
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = isLinkDrag(event) ? 'copy' : 'none';
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) els.dropOverlay.hidden = true;
});
window.addEventListener('drop', (event) => {
  event.preventDefault();
  dragDepth = 0;
  els.dropOverlay.hidden = true;
  const text = event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain');
  if (text) setUrl(text.split('\n').find((l) => l && !l.startsWith('#')) || text);
});

/* ---------------- eventos ---------------- */

els.url.addEventListener('input', onUrlChanged);
els.url.addEventListener('paste', () => setTimeout(() => scheduleAnalyze(0), 0));
els.clearUrl.addEventListener('click', () => {
  els.url.value = '';
  onUrlChanged();
  els.url.focus();
});
els.paste.addEventListener('click', pasteFromClipboard);
els.form.addEventListener('submit', startDownload);

els.mode.addEventListener('click', (event) => {
  const btn = event.target.closest('button[data-value]');
  if (!btn) return;
  state.settings.mode = btn.dataset.value;
  refreshComposer();
  saveSettings({ mode: btn.dataset.value });
});
els.quality.addEventListener('change', () => saveSettings({ quality: els.quality.value }));

els.folder.addEventListener('click', async () => {
  try {
    state.settings = await call(api.chooseFolder());
    renderFolder();
  } catch (err) {
    toast(err.message, true);
  }
});
els.openFolder.addEventListener('click', () => call(api.openFolder()).catch((err) => toast(err.message, true)));
els.clearFinished.addEventListener('click', () => call(api.clearFinished()).catch((err) => toast(err.message, true)));

els.engineRetry.addEventListener('click', () => call(api.retryEngine()).catch((err) => toast(err.message, true)));
els.engineUpdate.addEventListener('click', updateEngine);
els.setEngineUpdate.addEventListener('click', updateEngine);

els.settingsBtn.addEventListener('click', openSettings);
els.setCookies.addEventListener('change', async () => {
  await saveSettings({ cookiesBrowser: els.setCookies.value });
  // Com outros cookies o site pode responder diferente: analisa o link de novo.
  state.info = null;
  state.infoUrl = null;
  if (currentUrl()) {
    clearPreview();
    state.analyzingUrl = null; // uma análise em andamento usava os cookies antigos
    analyze();
  }
});
els.setConcurrent.addEventListener('change', () => saveSettings({ maxConcurrent: Number(els.setConcurrent.value) }));
els.setNotifications.addEventListener('change', () => saveSettings({ notifications: els.setNotifications.checked }));
els.setUpdateCheck.addEventListener('click', () => call(api.checkUpdate()).catch((err) => toast(err.message, true)));

els.bannerAction.addEventListener('click', onBannerAction);
els.bannerNotes.addEventListener('click', () => {
  if (state.update && state.update.releaseUrl) call(api.openLink(state.update.releaseUrl)).catch(() => {});
});
els.bannerDismiss.addEventListener('click', () => {
  const u = state.update;
  state.dismissedUpdate = `${u.status}:${u.version}`;
  renderUpdate();
});

// Ctrl+V em qualquer lugar da janela cola o link no campo.
document.addEventListener('keydown', (event) => {
  const mod = event.ctrlKey || event.metaKey;
  const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement && document.activeElement.tagName);
  if (mod && event.key.toLowerCase() === 'v' && !typing && !els.settings.open) {
    event.preventDefault();
    pasteFromClipboard();
  }
});

api.onEngineStatus((s) => {
  const wasReady = engineReady();
  state.engine = s;
  renderEngine();
  if (!wasReady && engineReady()) scheduleAnalyze(0);
});
api.onJobUpdate(upsertJob);
api.onJobRemoved(removeJobRow);
api.onUpdateState((s) => {
  state.update = s;
  renderUpdate();
});

/* ---------------- início ---------------- */

(async function init() {
  const [info, settings, engine, jobs, update] = await Promise.all([
    call(api.appInfo()),
    call(api.getSettings()),
    call(api.engineStatus()),
    call(api.listJobs()),
    call(api.updateState()),
  ]);
  els.appVersion.textContent = `v${info.version}`;
  state.settings = settings;
  state.engine = engine;
  state.update = update;
  renderFolder();
  renderQualityOptions();
  renderEngine();
  renderUpdate();
  jobs.forEach(upsertJob);
  refreshJobsMeta();
  els.url.focus();
}()).catch((err) => toast(err.message, true));
