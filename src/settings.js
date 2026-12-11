'use strict';

const fs = require('fs');
const path = require('path');

/** Configurações simples gravadas em JSON na pasta de dados do app. */
class Settings {
  constructor(file, defaults) {
    this.file = file;
    this.defaults = defaults;
    this.data = { ...defaults };
    try {
      Object.assign(this.data, JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch { /* primeira execução ou arquivo inválido */ }
  }

  get(key) {
    return this.data[key];
  }

  all() {
    return { ...this.data };
  }

  set(patch) {
    for (const [key, value] of Object.entries(patch || {})) {
      if (key in this.defaults) this.data[key] = value;
    }
    this.save();
    return this.all();
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('Falha ao salvar configurações:', err);
    }
  }
}

module.exports = { Settings };
