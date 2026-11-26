const path = require('path');

const APP_NAME = 'nodejs-mock-api';
const OUT_LOG = path.join(__dirname, 'logs', `${APP_NAME}-out.log`);
const ERROR_LOG = path.join(__dirname, 'logs', `${APP_NAME}-error.log`);
const LOG_MAX_BYTES = 1024 * 1024; // 1MB; oldest lines are dropped once the out log is bigger
const TRUST_PROXY_HOPS = 2; // proxies in front of the app: Cloudflare + local reverse proxy

module.exports = {
  apps: [{
    name: APP_NAME,
    script: 'index.js',
    exec_mode: 'fork', // pm2 switches to cluster mode when `instances` is set, unless this says fork
    instances: 1, // keep at 1: the app trims the log file, and several processes would trim it at once
    max_memory_restart: '300M',
    env: {
      PORT: 3999,
      NODE_ENV: 'production',
      LOG_FILE: OUT_LOG, // must match out_file: the app trims this file
      LOG_MAX_BYTES,
      TRUST_PROXY_HOPS,
    },
    out_file: OUT_LOG,
    error_file: ERROR_LOG,
    time: true,
  }],
};
