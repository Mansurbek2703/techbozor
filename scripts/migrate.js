#!/usr/bin/env node
// Foydalanish: node scripts/migrate.js   (DATABASE_URL .env/.env.local dan yoki muhitdan)
require('./load-env')();
const { runMigrations, closePool } = require('../db');
runMigrations()
  .then(() => closePool())
  .catch(async (e) => { console.error(e.message); await closePool(); process.exit(1); });
