import type { RequestHandler } from 'express';
import type { StudentsQuery } from './analytics.schemas.js';
import type { AnalyticsService } from './analytics.service.js';

export interface AnalyticsController {
  overview: RequestHandler;
  groups: RequestHandler;
  students: RequestHandler;
  studentDetail: RequestHandler;
}

export function createAnalyticsController(service: AnalyticsService): AnalyticsController {
  return {
    overview: async (_req, res) => {
      res.status(200).json(await service.overview());
    },

    groups: async (_req, res) => {
      res.status(200).json({ groups: await service.groups() });
    },

    students: async (req, res) => {
      res.status(200).json(await service.students(req.query as unknown as StudentsQuery));
    },

    studentDetail: async (req, res) => {
      res.status(200).json(await service.studentDetail(req.params.id as string));
    },
  };
}
