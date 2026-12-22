import express from 'express';
import { createApp } from './src/app.js';
import { loadConfig } from './src/config/env.js';
import { createPool } from './src/db/pool.js';

// Vercel entry point. Database migrations run before deployment.
const config = loadConfig();
const pool = createPool({ ...config, max: 5 });
const app = express();
app.use(createApp({ pool, config }));

export default app;
