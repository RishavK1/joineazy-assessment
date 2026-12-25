import { Router, type RequestHandler } from 'express';
import { authorize } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { createGroupController } from './groups.controller.js';
import {
  addMemberBodySchema,
  createGroupBodySchema,
  groupIdParamsSchema,
  groupListQuerySchema,
  groupMemberParamsSchema,
  groupNameBodySchema,
} from './groups.schemas.js';
import type { GroupService } from './groups.service.js';

export interface GroupRouterDeps {
  service: GroupService;
  authenticate: RequestHandler;
}

/** All group routes are student-only; professors get 403 and never mutate groups. */
export function createGroupRouter({ service, authenticate }: GroupRouterDeps): Router {
  const router = Router();
  const controller = createGroupController(service);
  const studentOnly = [authenticate, authorize('student')];

  router.get('/me', ...studentOnly, validate({ query: groupListQuerySchema }), controller.listMine);
  router.post('/', ...studentOnly, validate({ body: createGroupBodySchema }), controller.create);
  router.patch(
    '/:id',
    ...studentOnly,
    validate({ params: groupIdParamsSchema, body: groupNameBodySchema }),
    controller.rename,
  );
  router.delete(
    '/:id',
    ...studentOnly,
    validate({ params: groupIdParamsSchema }),
    controller.remove,
  );
  router.post(
    '/:id/members',
    ...studentOnly,
    validate({ params: groupIdParamsSchema, body: addMemberBodySchema }),
    controller.addMember,
  );
  router.delete(
    '/:id/members/:studentId',
    ...studentOnly,
    validate({ params: groupMemberParamsSchema }),
    controller.removeMember,
  );
  router.post(
    '/:id/leave',
    ...studentOnly,
    validate({ params: groupIdParamsSchema }),
    controller.leave,
  );

  return router;
}
