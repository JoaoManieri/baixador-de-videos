'use strict';

/**
 * Motor de download: gerencia o binário do yt-dlp (baixa, verifica e atualiza),
 * localiza o ffmpeg e o runtime JavaScript, e executa análises e downloads.
 */

const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const fsp = fs.promises;
const https = require('https');
const os = require('os');
const path = require('path');

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const RELEASE_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';

/** Nome do executável oficial do yt-dlp para esta plataforma. */
function releaseAssetName() {
  if (IS_WIN) {
    if (process.arch === 'arm64') return 'yt-dlp_arm64.exe';
    if (process.arch === 'ia32') return 'yt-dlp_x86.exe';
    return 'yt-dlp.exe';
  }
  if (IS_MAC) return 'yt-dlp_macos';
  if (process.arch === 'arm64') return 'yt-dlp_linux_aarch64';
  if (process.arch === 'x64') return 'yt-dlp_linux';
  return 'yt-dlp'; // versão zipimport (requer python3)
}

/** Pastas onde programas costumam estar, mesmo quando o PATH do app gráfico é reduzido. */
function extraSearchDirs() {
  if (IS_WIN) return [];
  const home = os.homedir();
  return [
    '/usr/local/bin', '/usr/bin', '/bin', '/opt/homebrew/bin', '/opt/local/bin', '/snap/bin',
    path.join(home, '.local', 'bin'), path.join(home, '.deno', 'bin'), path.join(home, 'bin'),
  ];
}

function which(cmd) {
  const dirs = [...(process.env.PATH || '').split(path.delimiter), ...extraSearchDirs()].filter(Boolean);
  const exts = IS_WIN ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, cmd + ext);
      try {
        if (!fs.statSync(candidate).isFile()) continue;
        if (!IS_WIN) fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch { /* não encontrado aqui */ }
    }
  }
  return null;
}

/** ffmpeg embutido (pacote ffmpeg-static), ajustado para funcionar dentro do app empacotado. */
function bundledFfmpeg() {
  try {
    const p = require('ffmpeg-static');
    if (!p) return null;
    const unpacked = p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
    return fs.existsSync(unpacked) ? unpacked : (fs.existsSync(p) ? p : null);
  } catch {
    return null;
  }
}

/** Lê um stream linha a linha. */
function onLines(stream, cb) {
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    const parts = buffer.split(/\r?\n|\r/);
    buffer = parts.pop();
    for (const line of parts) if (line) cb(line);
  });
  stream.on('end', () => { if (buffer) cb(buffer); });
}

/** Encerra o processo e todos os filhos (o yt-dlp abre o ffmpeg e, no Linux/mac, um processo interno). */
function killTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (IS_WIN) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    return;
  }
  try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child.kill('SIGTERM'); } catch { /* já saiu */ } }
  setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) {
      try { process.kill(-child.pid, 'SIGKILL'); } catch { /* já saiu */ }
    }
  }, 4000).unref();
}

function httpsGet(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'baixador-de-videos' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (redirects >= 10) return reject(new Error('Redirecionamentos demais.'));
        return resolve(httpsGet(new URL(res.headers.location, url).toString(), redirects + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`Falha ao baixar ${url} (HTTP ${res.statusCode}).`));
      }
      resolve(res);
    });
    req.setTimeout(30000, () => req.destroy(new Error('Tempo de conexão esgotado.')));
    req.on('error', reject);
  });
}

async function fetchText(url) {
  const res = await httpsGet(url);
  res.setEncoding('utf8');
  let text = '';
  for await (const chunk of res) text += chunk;
  return text;
}

/** Baixa um arquivo, devolvendo o SHA-256 do conteúdo. */
async function downloadFile(url, dest, onProgress) {
  const res = await httpsGet(url);
  const total = Number(res.headers['content-length']) || 0;
  const hash = crypto.createHash('sha256');
  let received = 0;
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(dest);
    res.on('data', (chunk) => {
      received += chunk.length;
      hash.update(chunk);
      if (onProgress) onProgress(received, total);
    });
    res.on('error', reject);
    out.on('error', reject);
    out.on('finish', resolve);
    res.pipe(out);
  });
  return hash.digest('hex');
}

function hasPlaylistParam(url) {
  try {
    return new URL(url).searchParams.has('list');
  } catch {
    return false;
  }
}

function pickThumbnail(info) {
  if (!info) return null;
  if (info.thumbnail) return info.thumbnail;
  const thumbs = (info.thumbnails || []).filter((t) => t && t.url);
  return thumbs.length ? thumbs[thumbs.length - 1].url : null;
}

/** Resume o JSON enorme do yt-dlp no que a interface precisa. */
function summarizeInfo(info, url) {
  const isPlaylist = info._type === 'playlist' || info._type === 'multi_video';
  const entries = Array.isArray(info.entries) ? info.entries : [];
  const heights = isPlaylist ? [] : [...new Set(
    (info.formats || [])
      .filter((f) => f.height && f.vcodec !== 'none')
      .map((f) => f.height),
  )].sort((a, b) => b - a);

  return {
    type: isPlaylist ? 'playlist' : 'video',
    id: info.id,
    title: info.title || info.id || url,
    uploader: info.uploader || info.channel || info.uploader_id || null,
    duration: info.duration || null,
    thumbnail: pickThumbnail(info) || (entries[0] ? pickThumbnail(entries[0]) : null),
    site: info.extractor_key || info.extractor || null,
    webpageUrl: info.webpage_url || url,
    count: isPlaylist ? (info.playlist_count || entries.length || null) : null,
    isLive: Boolean(info.is_live),
    heights,
    urlHasPlaylist: !isPlaylist && hasPlaylistParam(url),
  };
}

const ERROR_HINTS = [
  [/unsupported url/i, 'Este site ou link não é suportado.'],
  [/requested format is not available/i, 'A qualidade escolhida não está disponível. Tente "Melhor disponível".'],
  [/private video|members-only|join this channel/i, 'O vídeo é privado ou exclusivo para membros.'],
  [/sign in|log ?in|login required|cookies|confirm your age|age.restricted/i, 'O site pediu login. Em Configurações, ative "Usar cookies do navegador" com um navegador em que você esteja logado.'],
  [/video unavailable|not available|removed|does not exist|404/i, 'O vídeo não está disponível (removido, privado ou bloqueado na sua região).'],
  [/http error 403|forbidden/i, 'O site recusou o acesso. Tente atualizar o yt-dlp no rodapé do app.'],
  [/unable to download|timed out|connection|network|getaddrinfo|resolve/i, 'Falha de conexão. Verifique sua internet e tente novamente.'],
  [/no space left/i, 'Não há espaço livre suficiente no disco.'],
  [/permission denied/i, 'Sem permissão para gravar na pasta escolhida.'],
];

function hintFor(message) {
  const found = ERROR_HINTS.find(([re]) => re.test(message || ''));
  return found ? found[1] : null;
}

const POSTPROCESSOR_LABELS = {
  Merger: 'Juntando vídeo e áudio…',
  ExtractAudio: 'Convertendo áudio…',
  EmbedThumbnail: 'Inserindo capa…',
  Metadata: 'Gravando informações…',
  FFmpegMetadata: 'Gravando informações…',
  VideoConvertor: 'Convertendo vídeo…',
  VideoRemuxer: 'Ajustando formato…',
  FixupM3u8: 'Ajustando arquivo…',
  FixupM4a: 'Ajustando arquivo…',
};

class Engine {
  /**
   * @param {object} opts
   * @param {string} opts.binDir pasta onde o app guarda o yt-dlp
   * @param {string} opts.electronExec executável do Electron (usado como runtime JS)
   */
  constructor({ binDir, electronExec }) {
    this.binDir = binDir;
    this.electronExec = electronExec;
    this.ytdlpPath = null;
    this.ffmpegPath = null;
    this.version = null;
    this.managed = false;
    this.jsRuntimeArgs = [];
    this.env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' };
  }

  get managedPath() {
    return path.join(this.binDir, IS_WIN ? 'yt-dlp.exe' : 'yt-dlp');
  }

  /** Prepara tudo. onStatus recebe { state, message, progress } durante a instalação. */
  async init(onStatus = () => {}) {
    if (!fs.existsSync(this.managedPath)) {
      try {
        await this.install((received, total) => onStatus({
          state: 'installing',
          message: 'Baixando o componente de download (yt-dlp)…',
          progress: total ? received / total : null,
        }));
      } catch (err) {
        const system = which('yt-dlp');
        if (!system) throw new Error(`Não foi possível baixar o yt-dlp: ${err.message}`);
        this.ytdlpPath = system;
      }
    }
    if (!this.ytdlpPath) {
      this.ytdlpPath = this.managedPath;
      this.managed = true;
    }

    this.ffmpegPath = which('ffmpeg') || bundledFfmpeg();

    const deno = which('deno');
    if (deno) {
      this.jsRuntimeArgs = ['--js-runtimes', `deno:${deno}`];
    } else if (this.electronExec) {
      // O Electron vira um Node.js completo com ELECTRON_RUN_AS_NODE=1, então o app
      // não depende de nada instalado para resolver os desafios JS do YouTube.
      this.jsRuntimeArgs = ['--js-runtimes', `node:${this.electronExec}`];
      this.env.ELECTRON_RUN_AS_NODE = '1';
    }

    await this.refreshVersion();
    return this.status();
  }

  status() {
    return {
      ready: Boolean(this.ytdlpPath && this.version),
      version: this.version,
      managed: this.managed,
      ffmpeg: Boolean(this.ffmpegPath),
    };
  }

  async refreshVersion() {
    const { code, stdout, stderr } = await this.exec(['--version'], 60000);
    if (code !== 0) throw new Error(`O yt-dlp não pôde ser executado: ${(stderr || stdout).trim()}`);
    this.version = stdout.trim();
  }

  async install(onProgress) {
    await fsp.mkdir(this.binDir, { recursive: true });
    const asset = releaseAssetName();
    const sums = await fetchText(`${RELEASE_URL}SHA2-256SUMS`);
    const line = sums.split('\n').find((l) => l.trim().endsWith(`  ${asset}`) || l.trim().split(/\s+/)[1] === asset);
    const expected = line ? line.trim().split(/\s+/)[0].toLowerCase() : null;
    if (!expected) throw new Error(`Checksum de ${asset} não encontrado.`);

    const tmp = `${this.managedPath}.download`;
    try {
      const actual = await downloadFile(RELEASE_URL + asset, tmp, onProgress);
      if (actual !== expected) throw new Error('O arquivo baixado não confere com o checksum oficial.');
      if (!IS_WIN) await fsp.chmod(tmp, 0o755);
      await fsp.rename(tmp, this.managedPath);
    } finally {
      await fsp.rm(tmp, { force: true });
    }
  }

  /** Atualiza o yt-dlp para a versão mais nova. */
  async update() {
    if (!this.managed) {
      // Estávamos usando o yt-dlp do sistema: tenta instalar a cópia própria do app.
      await this.install();
      this.ytdlpPath = this.managedPath;
      this.managed = true;
      await this.refreshVersion();
      return { updated: true, version: this.version };
    }
    const before = this.version;
    const { code, stdout, stderr } = await this.exec(['-U'], 180000);
    await this.refreshVersion();
    if (code !== 0 && before === this.version) {
      throw new Error((stderr || stdout).trim().split('\n').pop() || 'Falha ao atualizar.');
    }
    return { updated: before !== this.version, version: this.version };
  }

  spawn(args, extra = {}) {
    if (!this.ytdlpPath) throw new Error('O yt-dlp ainda não está pronto.');
    return spawn(this.ytdlpPath, args, {
      env: this.env,
      windowsHide: true,
      detached: !IS_WIN, // grupo de processos próprio, para cancelar a árvore toda
      ...extra,
    });
  }

  exec(args, timeoutMs, signal) {
    return new Promise((resolve, reject) => {
      let child;
      try {
        child = this.spawn(args);
      } catch (err) {
        reject(err);
        return;
      }
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (d) => { stdout += d; });
      child.stderr.on('data', (d) => { stderr += d; });
      const timer = timeoutMs ? setTimeout(() => killTree(child), timeoutMs) : null;
      const onAbort = () => killTree(child);
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      child.on('error', (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      });
      child.on('close', (code) => {
        if (timer) clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
        resolve({ code, stdout, stderr });
      });
    });
  }

  commonArgs(settings) {
    const args = ['--ignore-config', ...this.jsRuntimeArgs];
    if (this.ffmpegPath) args.push('--ffmpeg-location', this.ffmpegPath);
    if (settings.cookiesBrowser) args.push('--cookies-from-browser', settings.cookiesBrowser);
    return args;
  }

  /** Busca título, miniatura e qualidades disponíveis. */
  async getInfo(url, settings, signal) {
    const args = [
      ...this.commonArgs(settings),
      '-J', '--no-warnings', '--flat-playlist', '--no-playlist',
      '--', url,
    ];
    const { code, stdout, stderr } = await this.exec(args, 120000, signal);
    if (signal && signal.aborted) {
      const err = new Error('Análise cancelada.');
      err.aborted = true;
      throw err;
    }
    if (code !== 0) {
      const message = (stderr.split('\n').filter((l) => l.startsWith('ERROR:')).pop() || stderr.trim() || 'Falha ao analisar o link.')
        .replace(/^ERROR:\s*/, '');
      const err = new Error(message);
      err.hint = hintFor(message);
      throw err;
    }
    return summarizeInfo(JSON.parse(stdout), url);
  }

  buildDownloadArgs(job, settings) {
    // Vídeos levam a resolução no nome ("Título [1080p].mp4"), assim baixar o mesmo
    // vídeo em outra qualidade não é confundido com um arquivo que já existe.
    const name = job.mode === 'video' ? '%(title).170B%(height& [{}p]|)s' : '%(title).180B';
    // Playlists vão para uma pasta própria, com os arquivos numerados na ordem.
    const template = job.playlist
      ? `%(playlist_title,playlist_id|Playlist).120B/%(playlist_index|0)03d - ${name}.%(ext)s`
      : `${name}.%(ext)s`;
    const args = [
      ...this.commonArgs(settings),
      '--newline', '--progress', '--no-simulate', '--progress-delta', '0.25',
      '--no-mtime', '-P', settings.outputDir,
      '-o', template,
      '--progress-template', 'download:[[P]]%(info.vcodec)s|%(progress)j',
      '--progress-template', 'postprocess:[[PP]]%(progress.status)s|%(progress.postprocessor)s',
      '--print', 'before_dl:[[ITEM]]%(.{id,title,playlist_index,n_entries,playlist_count,playlist_title,thumbnail})j',
      '--print', 'after_move:[[FILE]]%(filepath)s',
    ];

    args.push(job.playlist ? '--yes-playlist' : '--no-playlist');
    if (job.playlist) args.push('--ignore-errors');

    if (job.mode === 'mp3' || job.mode === 'm4a') {
      args.push(
        '-f', job.mode === 'm4a' ? 'ba[ext=m4a]/ba/b' : 'ba/b',
        '-x', '--audio-format', job.mode, '--audio-quality', '0',
        '--embed-metadata', '--embed-thumbnail',
      );
    } else {
      const res = job.quality && job.quality !== 'best' ? `res:${job.quality}` : 'res';
      // Prefere H.264 + AAC (toca em qualquer lugar); resolução e fps vêm antes do codec.
      args.push(
        '-f', this.ffmpegPath ? 'bv*+ba/b' : 'b',
        '-S', `${res},fps,+codec:avc:m4a`,
        '--merge-output-format', 'mp4',
        '--embed-metadata',
      );
    }

    args.push('--', job.url);
    return args;
  }

  /**
   * Executa um download. Retorna { cancel }.
   * handlers: onItem(item), onProgress(p), onStage(text), onFile(path), onLog(line), onExit(result)
   */
  download(job, settings, handlers) {
    fs.mkdirSync(settings.outputDir, { recursive: true });
    const child = this.spawn(this.buildDownloadArgs(job, settings), { cwd: settings.outputDir });
    const partials = new Set();
    const finishedStreams = new Set();
    const merged = new Set();
    const errors = [];
    let canceled = false;
    let exited = false;

    const resolvePath = (p) => (p ? path.resolve(settings.outputDir, p) : null);

    onLines(child.stdout, (line) => {
      if (line.startsWith('[[P]]')) {
        const sep = line.indexOf('|');
        const vcodec = line.slice(5, sep);
        let p;
        try { p = JSON.parse(line.slice(sep + 1)); } catch { return; }
        const total = p.total_bytes || p.total_bytes_estimate || 0;
        let percent = null;
        if (total && p.downloaded_bytes != null) percent = (p.downloaded_bytes / total) * 100;
        else if (p.fragment_count && p.fragment_index != null) percent = (p.fragment_index / p.fragment_count) * 100;
        if (p.status === 'finished') percent = 100;

        if (p.tmpfilename) partials.add(resolvePath(p.tmpfilename));
        if (p.status === 'finished' && p.filename) finishedStreams.add(resolvePath(p.filename));

        handlers.onProgress({
          status: p.status,
          kind: vcodec === 'none' ? 'audio' : (vcodec && vcodec !== 'NA' ? 'video' : null),
          percent,
          downloaded: p.downloaded_bytes || 0,
          total,
          speed: p.speed || null,
          eta: p.eta != null ? p.eta : null,
        });
      } else if (line.startsWith('[[PP]]')) {
        const [status, name] = line.slice(6).split('|');
        if (status === 'started' && POSTPROCESSOR_LABELS[name]) handlers.onStage(POSTPROCESSOR_LABELS[name]);
      } else if (line.startsWith('[[ITEM]]')) {
        try { handlers.onItem(JSON.parse(line.slice(8))); } catch { /* ignora */ }
      } else if (line.startsWith('[[FILE]]')) {
        const file = line.slice(8);
        merged.add(file);
        handlers.onFile(file);
      } else {
        handlers.onLog(line);
      }
    });

    onLines(child.stderr, (line) => {
      if (line.startsWith('ERROR:')) errors.push(line.replace(/^ERROR:\s*/, ''));
      handlers.onLog(line);
    });

    const finish = async (result) => {
      if (exited) return;
      exited = true;
      if (canceled) await this.cleanup(partials, finishedStreams, merged);
      const lastError = errors[errors.length - 1] || result.error || null;
      handlers.onExit({ ...result, canceled, errors, error: lastError, hint: hintFor(lastError) });
    };

    child.on('error', (err) => finish({ code: -1, error: err.message }));
    child.on('close', (code) => finish({ code }));

    return {
      cancel() {
        canceled = true;
        killTree(child);
      },
    };
  }

  /** Remove arquivos parciais de um download cancelado (só caminhos que o próprio yt-dlp informou). */
  async cleanup(partials, finishedStreams, merged) {
    const targets = new Set();
    for (const p of partials) {
      targets.add(p);
      targets.add(`${p}.ytdl`);
    }
    // Faixas separadas (ex.: "video.f137.mp4") que seriam juntadas depois.
    for (const f of finishedStreams) {
      if (!merged.has(f) && /\.f[\w-]+\.\w+$/.test(f)) targets.add(f);
    }
    for (const t of targets) {
      if (!t || merged.has(t)) continue;
      await fsp.rm(t, { force: true }).catch(() => {});
      const dir = path.dirname(t);
      const base = path.basename(t);
      const siblings = await fsp.readdir(dir).catch(() => []);
      for (const s of siblings) {
        if (s.startsWith(`${base}-Frag`)) await fsp.rm(path.join(dir, s), { force: true }).catch(() => {});
      }
    }
  }
}

module.exports = { Engine, killTree, summarizeInfo, hintFor };
