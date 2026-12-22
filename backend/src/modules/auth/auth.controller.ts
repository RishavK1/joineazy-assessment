import type { RequestHandler } from 'express';
import { AppError } from '../../lib/errors.js';
import type { UserDto } from './auth.repository.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';
import type { AuthService } from './auth.service.js';

export interface AuthController {
  register: RequestHandler;
  login: RequestHandler;
  me: RequestHandler;
}

export function createAuthController(service: AuthService): AuthController {
  return {
    register: async (req, res) => {
      const result = await service.register(req.body as RegisterInput);
      res.status(201).json(result);
    },

    login: async (req, res) => {
      const result = await service.login(req.body as LoginInput);
      res.status(200).json(result);
    },

    me: (req, res, next) => {
      if (!req.user) {
        next(AppError.unauthorized('Sign in to continue.'));
        return;
      }
      const user: UserDto = {
        id: req.user.id,
        fullName: req.user.fullName,
        email: req.user.email,
        studentCode: req.user.studentCode,
        role: req.user.role,
        createdAt: req.user.createdAt,
      };
      res.status(200).json({ user });
    },
  };
}
