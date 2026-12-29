/*******************************************************************************
 * Copyright (c) 2026. Cobec Consulting Incorporated
 *******************************************************************************/

import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { json, type NextFunction, type Request, type Response } from 'express';
import { router as routeAssistantRouter } from './routes/route-assistant.routes.js';

export const app: express.Application = express();

app.disable('x-powered-by');
app.use('/api', json({ limit: '64kb' }));
app.use('/api/route-assistant', routeAssistantRouter);
app.use('/api', (request: Request, response: Response): void => {
  response.status(404).json({ error: `Not found: ${request.method} ${request.originalUrl}` });
});

// In production the same server hosts the built AIME app, so the browser calls /api on its own origin.
const staticDirectory = path.resolve(process.env['AIME_STATIC_DIR']?.trim() || path.join(process.cwd(), '..', 'dist'));
if (existsSync(path.join(staticDirectory, 'index.html'))) {
  app.use(express.static(staticDirectory));
  app.get('/{*path}', (_request: Request, response: Response): void => {
    response.sendFile(path.join(staticDirectory, 'index.html'));
  });
}

app.use((error: Error & { status?: number; type?: string }, _request: Request, response: Response, next: NextFunction): void => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error.type === 'entity.too.large' || error.type === 'entity.parse.failed') {
    response.status(error.status ?? 400).json({ error: 'The request body is invalid or too large.' });
    return;
  }
  console.error(error);
  response.status(500).json({ error: 'Internal server error' });
});
