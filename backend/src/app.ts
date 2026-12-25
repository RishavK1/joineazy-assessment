import cors from 'cors';
import express, { Router, type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import type { Pool } from 'pg';
import type { AppConfig } from './config/env.js';
import { createAuthenticate } from './middleware/authenticate.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { createRateLimiters } from './middleware/rateLimiters.js';
import { requestId } from './middleware/requestId.js';
import { createAnalyticsRouter } from './modules/analytics/analytics.routes.js';
import { createAnalyticsService } from './modules/analytics/analytics.service.js';
import { createAssignmentRouter } from './modules/assignments/assignments.routes.js';
import { createAssignmentService } from './modules/assignments/assignments.service.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createCourseRouter } from './modules/courses/courses.routes.js';
import { createCourseService } from './modules/courses/courses.service.js';
import { createGroupRouter } from './modules/groups/groups.routes.js';
import { createGroupService } from './modules/groups/groups.service.js';
import { createSubmissionService } from './modules/submissions/submissions.service.js';

export interface AppDependencies {
  pool: Pool;
  config: AppConfig;
}

const API_PREFIX = '/api/v1';

function createCorsOptions(config: AppConfig): cors.CorsOptions {
  return {
    origin(origin, callback) {
      // No Origin header means curl, server-to-server or same-origin navigation.
      if (!origin || config.corsOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  };
}

function createRequestLogger(): RequestHandler {
  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      console.log(
        JSON.stringify({
          level: 'info',
          requestId: req.requestId,
          method: req.method,
          path: req.originalUrl,
          status: res.statusCode,
          durationMs: Math.round(durationMs * 10) / 10,
        }),
      );
    });
    next();
  };
}

/**
 * Builds the Express application. Dependencies are injected so tests can run
 * the real app against a test database without module-level singletons.
 */
export function createApp(deps: AppDependencies): Express {
  const { pool, config } = deps;
  const app = express();

  app.disable('x-powered-by');
  if (config.trustProxy > 0) {
    app.set('trust proxy', config.trustProxy);
  }

  app.use(helmet());
  app.use(cors(createCorsOptions(config)));
  app.use(requestId);
  app.use(express.json({ limit: '100kb' }));
  if (config.logRequests) {
    app.use(createRequestLogger());
  }

  app.get(`${API_PREFIX}/health`, async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.status(200).json({ status: 'ok', db: 'up' });
    } catch {
      res.status(503).json({ status: 'degraded', db: 'down' });
    }
  });

  const authenticate = createAuthenticate({ pool, config });
  const rateLimiters = createRateLimiters(config);

  const api = Router();
  api.use(
    '/auth',
    createAuthRouter({
      service: createAuthService({ pool, config }),
      authenticate,
      rateLimiters,
    }),
  );
  api.use('/courses', createCourseRouter({ service: createCourseService({ pool }), authenticate }));
  api.use('/groups', createGroupRouter({ service: createGroupService({ pool }), authenticate }));
  api.use(
    '/assignments',
    createAssignmentRouter({
      assignments: createAssignmentService({ pool }),
      submissions: createSubmissionService({ pool }),
      authenticate,
      rateLimiters,
    }),
  );

  api.use(
    '/professor',
    createAnalyticsRouter({
      service: createAnalyticsService({ pool }),
      authenticate,
    }),
  );

  app.use(API_PREFIX, rateLimiters.global, api);

  app.use(notFound);
  app.use(errorHandler({ logErrors: config.nodeEnv !== 'test' }));

  return app;
}
