'use strict';
const fs = require('fs');
const path = require('path');
const core = require('./core');

function load(file) {
  try {
    return { ...core.defaultState(), ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch (e) {
    // Si el archivo está dañado se guarda una copia antes de empezar de cero.
    if (e.code !== 'ENOENT') try { fs.copyFileSync(file, file + '.bak'); } catch {}
    return core.defaultState();
  }
}

function save(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(state, null, 2));
  fs.renameSync(file + '.tmp', file);
}

module.exports = { load, save };
