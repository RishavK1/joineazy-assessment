import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { uuidSchema } from '../../lib/fields.js';
import { validate } from '../../middleware/validate.js';
import { createCourseController } from './courses.controller.js';
import type { CourseService } from './courses.service.js';

const courseIdParamsSchema = z.object({ id: uuidSchema });

export interface CourseRouterDeps {
  service: CourseService;
  authenticate: RequestHandler;
}

export function createCourseRouter({ service, authenticate }: CourseRouterDeps): Router {
  const router = Router();
  const controller = createCourseController(service);

  router.get('/', authenticate, controller.list);
  router.get('/:id', authenticate, validate({ params: courseIdParamsSchema }), controller.detail);

  return router;
}
