/**
 * PM2 konfiguratsiyasi. Har doim `current` symlink orqali ishlaydi:
 *   web — cluster (2 worker): `pm2 reload` workerlarni birma-bir almashtiradi → uzilishsiz deploy
 *   bot — fork x1: Telegram getUpdates ni faqat bitta jarayon o'qishi shart (aks holda 409 Conflict)
 */
const BASE = process.env.IQ_BASE || '/home/boss/iqtisodchi';
const PORT = process.env.IQ_PORT || '3000';

module.exports = {
  apps: [
    {
      name: 'iq-web',
      cwd: `${BASE}/current`,
      script: 'node_modules/next/dist/bin/next',
      args: `start -p ${PORT}`,
      exec_mode: 'cluster',
      instances: Number(process.env.IQ_WEB_INSTANCES || 2),
      kill_timeout: 10000,
      listen_timeout: 15000,
      max_memory_restart: '800M',
      env: { NODE_ENV: 'production' },
    },
    {
      name: 'iq-bot',
      cwd: `${BASE}/current`,
      script: 'telegram_bot.js',
      exec_mode: 'fork',
      instances: 1,
      kill_timeout: 5000,
      restart_delay: 3000,
      max_restarts: 100,
      env: { NODE_ENV: 'production' },
    },
  ],
};
