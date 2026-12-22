import { Router, type RequestHandler } from 'express';
import type { RateLimiters } from '../../middleware/rateLimiters.js';
import { validate } from '../../middleware/validate.js';
import { createAuthController } from './auth.controller.js';
import { loginSchema, registerSchema } from './auth.schemas.js';
import type { AuthService } from './auth.service.js';

export interface AuthRouterDeps {
  service: AuthService;
  authenticate: RequestHandler;
  rateLimiters: RateLimiters;
}

export function createAuthRouter({ service, authenticate, rateLimiters }: AuthRouterDeps): Router {
  const router = Router();
  const controller = createAuthController(service);

  router.post(
    '/register',
    rateLimiters.register,
    validate({ body: registerSchema }),
    controller.register,
  );
  router.post('/login', rateLimiters.auth, validate({ body: loginSchema }), controller.login);
  router.get('/me', authenticate, controller.me);

  return router;
}
