import express from 'express';
import { createApp } from './dist/app.js';
import { loadConfig } from './dist/config/env.js';
import { createPool } from './dist/db/pool.js';

// Vercel entry point. Database migrations run before deployment.
const config = loadConfig();
const pool = createPool({ ...config, max: 5 });
const app = express();
app.use(createApp({ pool, config }));

export default app;
