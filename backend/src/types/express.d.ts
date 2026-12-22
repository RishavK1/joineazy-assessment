import type { Role } from '../lib/jwt.js';

declare global {
  namespace Express {
    interface AuthenticatedUser {
      id: string;
      role: Role;
      fullName: string;
      email: string;
      studentCode: string | null;
      createdAt: string;
    }

    interface Request {
      requestId: string;
      user?: AuthenticatedUser;
    }
  }
}

export {};
