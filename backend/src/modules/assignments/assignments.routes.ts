import { Router, type RequestHandler } from 'express';
import { authorize } from '../../middleware/authenticate.js';
import type { RateLimiters } from '../../middleware/rateLimiters.js';
import { validate } from '../../middleware/validate.js';
import type { SubmissionService } from '../submissions/submissions.service.js';
import { createAssignmentController } from './assignments.controller.js';
import {
  assignmentIdParamsSchema,
  createAssignmentSchema,
  updateAssignmentSchema,
} from './assignments.schemas.js';
import type { AssignmentService } from './assignments.service.js';

export interface AssignmentRouterDeps {
  assignments: AssignmentService;
  submissions: SubmissionService;
  authenticate: RequestHandler;
  rateLimiters: RateLimiters;
}

export function createAssignmentRouter({
  assignments,
  submissions,
  authenticate,
  rateLimiters,
}: AssignmentRouterDeps): Router {
  const router = Router();
  const controller = createAssignmentController(assignments, submissions);
  const adminOnly = [authenticate, authorize('admin')];

  // Role-aware reads: both roles hit the same paths, the controller picks the shape.
  router.get('/', authenticate, controller.list);
  router.get(
    '/:id',
    authenticate,
    validate({ params: assignmentIdParamsSchema }),
    controller.detail,
  );

  router.post('/', ...adminOnly, validate({ body: createAssignmentSchema }), controller.create);
  router.patch(
    '/:id',
    ...adminOnly,
    validate({ params: assignmentIdParamsSchema, body: updateAssignmentSchema }),
    controller.update,
  );
  router.delete(
    '/:id',
    ...adminOnly,
    validate({ params: assignmentIdParamsSchema }),
    controller.remove,
  );

  router.post(
    '/:id/confirm',
    authenticate,
    authorize('student'),
    rateLimiters.confirm,
    validate({ params: assignmentIdParamsSchema }),
    controller.confirm,
  );

  return router;
}
