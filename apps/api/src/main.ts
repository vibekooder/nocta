import { createApp } from './bootstrap.js';
import { loadEnv } from './config/env.js';

const env = loadEnv();
const app = await createApp(env);
await app.listen(env.API_PORT, env.API_HOST);
console.log(`Raika API (sandbox) on http://${env.API_HOST}:${env.API_PORT} · docs at /docs`);
