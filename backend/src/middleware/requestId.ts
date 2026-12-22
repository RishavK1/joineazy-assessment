import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

/**
 * Gives every request a correlation id. A client-supplied id is echoed only
 * when it matches a conservative character allowlist, so header injection and
 * log forging are not possible.
 */
export const requestId: RequestHandler = (req, res, next) => {
  const supplied = req.header('x-request-id');
  const id = supplied && SAFE_REQUEST_ID.test(supplied) ? supplied : randomUUID();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
};
