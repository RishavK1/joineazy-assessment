import type { RequestHandler } from 'express';
import { AppError } from '../../lib/errors.js';
import type { AddMemberInput, CreateGroupInput, GroupNameInput } from './groups.schemas.js';
import type { GroupService } from './groups.service.js';

function requireStudentId(studentId: string | undefined): string {
  if (!studentId) throw AppError.unauthorized('Sign in to continue.');
  return studentId;
}

export interface GroupController {
  listMine: RequestHandler;
  create: RequestHandler;
  rename: RequestHandler;
  remove: RequestHandler;
  addMember: RequestHandler;
  removeMember: RequestHandler;
  leave: RequestHandler;
}

export function createGroupController(service: GroupService): GroupController {
  return {
    listMine: async (req, res) => {
      const studentId = requireStudentId(req.user?.id);
      const courseId = req.query.courseId as string | undefined;
      const groups = await service.listMine(studentId, courseId);
      res.status(200).json({ groups });
    },

    create: async (req, res) => {
      const studentId = requireStudentId(req.user?.id);
      const input = req.body as CreateGroupInput;
      const group = await service.create(studentId, input);
      res.status(201).json({ group });
    },

    rename: async (req, res) => {
      const studentId = requireStudentId(req.user?.id);
      const { name } = req.body as GroupNameInput;
      const group = await service.rename(studentId, req.params.id as string, { name });
      res.status(200).json({ group });
    },

    remove: async (req, res) => {
      const studentId = requireStudentId(req.user?.id);
      const result = await service.remove(studentId, req.params.id as string);
      res.status(200).json(result);
    },

    addMember: async (req, res) => {
      const studentId = requireStudentId(req.user?.id);
      const { identifier } = req.body as AddMemberInput;
      const member = await service.addMember(studentId, req.params.id as string, { identifier });
      res.status(201).json({ member });
    },

    removeMember: async (req, res) => {
      const studentId = requireStudentId(req.user?.id);
      const result = await service.removeMember(
        studentId,
        req.params.id as string,
        req.params.studentId as string,
      );
      res.status(200).json(result);
    },

    leave: async (req, res) => {
      const studentId = requireStudentId(req.user?.id);
      const result = await service.leave(studentId, req.params.id as string);
      res.status(200).json(result);
    },
  };
}
