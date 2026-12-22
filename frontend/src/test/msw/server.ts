import { setupServer } from 'msw/node';

/** Test server. Each test registers the handlers it needs with server.use(...). */
export const server = setupServer();
