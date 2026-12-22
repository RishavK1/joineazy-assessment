import { Router, type RequestHandler } from 'express';
import { authorize } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { createAnalyticsController } from './analytics.controller.js';
import { studentIdParamsSchema, studentsQuerySchema } from './analytics.schemas.js';
import type { AnalyticsService } from './analytics.service.js';

export interface AnalyticsRouterDeps {
  service: AnalyticsService;
  authenticate: RequestHandler;
}

/** Every analytics route is professor-only; students get 403. */
export function createAnalyticsRouter({ service, authenticate }: AnalyticsRouterDeps): Router {
  const router = Router();
  const controller = createAnalyticsController(service);
  const adminOnly = [authenticate, authorize('admin')];

  router.get('/overview', ...adminOnly, controller.overview);
  router.get('/groups', ...adminOnly, controller.groups);
  router.get(
    '/students',
    ...adminOnly,
    validate({ query: studentsQuerySchema }),
    controller.students,
  );
  router.get(
    '/students/:id',
    ...adminOnly,
    validate({ params: studentIdParamsSchema }),
    controller.studentDetail,
  );

  return router;
}
