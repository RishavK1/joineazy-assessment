import type { RequestHandler } from 'express';
import { AppError } from '../../lib/errors.js';
import type { CourseService } from './courses.service.js';

function requireUser(req: Express.Request): Express.AuthenticatedUser {
  if (!req.user) throw AppError.unauthorized('Sign in to continue.');
  return req.user;
}

export interface CourseController {
  list: RequestHandler;
  detail: RequestHandler;
}

export function createCourseController(service: CourseService): CourseController {
  return {
    list: async (req, res) => {
      const user = requireUser(req);
      res.status(200).json({ courses: await service.list(user.role, user.id) });
    },

    detail: async (req, res) => {
      const user = requireUser(req);
      const course = await service.detail(user.role, user.id, req.params.id as string);
      res.status(200).json({ course });
    },
  };
}
