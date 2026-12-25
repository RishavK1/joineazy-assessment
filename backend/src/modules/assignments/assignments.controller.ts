import type { RequestHandler } from 'express';
import { AppError } from '../../lib/errors.js';
import type { SubmissionService } from '../submissions/submissions.service.js';
import type { CreateAssignmentInput, UpdateAssignmentInput } from './assignments.schemas.js';
import type { AssignmentService } from './assignments.service.js';

function requireUser(req: Express.Request): Express.AuthenticatedUser {
  if (!req.user) throw AppError.unauthorized('Sign in to continue.');
  return req.user;
}

export interface AssignmentController {
  list: RequestHandler;
  detail: RequestHandler;
  create: RequestHandler;
  update: RequestHandler;
  remove: RequestHandler;
  confirm: RequestHandler;
}

export function createAssignmentController(
  assignments: AssignmentService,
  submissions: SubmissionService,
): AssignmentController {
  return {
    list: async (req, res) => {
      const user = requireUser(req);
      if (user.role === 'professor') {
        const courseId = req.query.courseId as string | undefined;
        res.status(200).json({
          assignments: await assignments.listForProfessor(user.id, courseId),
        });
        return;
      }
      const courseId = req.query.courseId as string | undefined;
      res.status(200).json(await assignments.listForStudent(user.id, courseId));
    },

    detail: async (req, res) => {
      const user = requireUser(req);
      const id = req.params.id as string;
      if (user.role === 'professor') {
        res.status(200).json({ assignment: await assignments.detailForProfessor(user.id, id) });
        return;
      }
      res.status(200).json({ assignment: await assignments.detailForStudent(user.id, id) });
    },

    create: async (req, res) => {
      const user = requireUser(req);
      const assignment = await assignments.create(user.id, req.body as CreateAssignmentInput);
      res.status(201).json({ assignment });
    },

    update: async (req, res) => {
      const user = requireUser(req);
      const assignment = await assignments.update(
        user.id,
        req.params.id as string,
        req.body as UpdateAssignmentInput,
      );
      res.status(200).json({ assignment });
    },

    remove: async (req, res) => {
      const user = requireUser(req);
      const result = await assignments.remove(user.id, req.params.id as string);
      res.status(200).json(result);
    },

    confirm: async (req, res) => {
      const user = requireUser(req);
      const result = await submissions.confirm(user.id, req.params.id as string);
      res.status(201).json(result);
    },
  };
}
