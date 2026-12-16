'use strict';
const { backend } = require('../tests/helpers/env');
const audit = require('./export');
const bundle = structuredClone(require('../tests/fixtures/sample-import-39997781.json'));
bundle.exportedAt = '2026-02-30T12:00:00Z';
const { db, LAC } = backend();
console.log('Independent audit:', audit(bundle));
LAC.JsonExport.importText({ db, text: JSON.stringify(bundle) }).then(
  counts => console.log('Runtime accepted:', counts),
  error => { if (error.code !== 'schema_invalid') throw error; console.log('Runtime rejected date'); }
);
