import type { RequestHandler } from 'express';
import { AppError } from '../../lib/errors.js';
import type { AnalyticsFilterQuery, StudentsQuery } from './analytics.schemas.js';
import type { AnalyticsService } from './analytics.service.js';

function requireProfessorId(req: Express.Request): string {
  if (!req.user) throw AppError.unauthorized('Sign in to continue.');
  return req.user.id;
}

export interface AnalyticsController {
  overview: RequestHandler;
  groups: RequestHandler;
  students: RequestHandler;
  studentDetail: RequestHandler;
}

export function createAnalyticsController(service: AnalyticsService): AnalyticsController {
  return {
    overview: async (req, res) => {
      res.status(200).json(await service.overview(requireProfessorId(req)));
    },

    groups: async (req, res) => {
      const query = req.query as unknown as AnalyticsFilterQuery;
      res
        .status(200)
        .json({ groups: await service.groups(requireProfessorId(req), query.courseId) });
    },

    students: async (req, res) => {
      res
        .status(200)
        .json(
          await service.students(requireProfessorId(req), req.query as unknown as StudentsQuery),
        );
    },

    studentDetail: async (req, res) => {
      res
        .status(200)
        .json(await service.studentDetail(requireProfessorId(req), req.params.id as string));
    },
  };
}
