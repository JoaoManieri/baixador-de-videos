'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

function on(channel, cb) {
  const listener = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('api', {
  appInfo: () => invoke('app:info'),

  engineStatus: () => invoke('engine:status'),
  retryEngine: () => invoke('engine:retry'),
  updateEngine: () => invoke('engine:update'),
  onEngineStatus: (cb) => on('engine:status', cb),

  getInfo: (url) => invoke('info:get', url),
  cancelInfo: () => invoke('info:cancel'),

  listJobs: () => invoke('jobs:list'),
  addJob: (req) => invoke('jobs:add', req),
  cancelJob: (id) => invoke('jobs:cancel', id),
  retryJob: (id) => invoke('jobs:retry', id),
  removeJob: (id) => invoke('jobs:remove', id),
  clearFinished: () => invoke('jobs:clear'),
  openJobFile: (id) => invoke('jobs:open', id),
  revealJob: (id) => invoke('jobs:reveal', id),
  onJobUpdate: (cb) => on('job:update', cb),
  onJobRemoved: (cb) => on('job:removed', cb),

  getSettings: () => invoke('settings:get'),
  setSettings: (patch) => invoke('settings:set', patch),
  chooseFolder: () => invoke('folder:choose'),
  openFolder: () => invoke('folder:open'),

  readClipboard: () => invoke('clipboard:read'),
  openLink: (url) => invoke('link:open', url),

  updateState: () => invoke('update:state'),
  checkUpdate: () => invoke('update:check'),
  downloadUpdate: () => invoke('update:download'),
  installUpdate: () => invoke('update:install'),
  onUpdateState: (cb) => on('update:state', cb),
});
