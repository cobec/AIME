/*******************************************************************************
 * Copyright (c) 2026. Cobec Consulting Incorporated
 *******************************************************************************/

import { Router, type Request, type Response } from 'express';
import { UnauthorizedError, verifyPortalToken } from '../services/arcgis-auth.service.js';
import {
  InvalidRouteRequestError, RouteAssistantUnavailableError, parseChatHistory, proposeRoute,
} from '../services/route-assistant.service.js';

export const router: Router = Router();

const windowMilliseconds = 10 * 60 * 1000;
const maxRequestsPerWindow = 30;
const requestTimes = new Map<string, number[]>();

/** Keeps one user from running up Bedrock costs; resets when the server restarts. */
function isRateLimited(username: string): boolean {
  const now = Date.now();
  const recent = (requestTimes.get(username) ?? []).filter((time) => now - time < windowMilliseconds);
  if (recent.length >= maxRequestsPerWindow) {
    requestTimes.set(username, recent);
    return true;
  }
  recent.push(now);
  requestTimes.set(username, recent);
  return false;
}

function bearerToken(request: Request): string | undefined {
  const match = /^Bearer\s+(\S+)$/i.exec(request.get('Authorization') ?? '');
  return match?.[1];
}

/**
 * POST /api/route-assistant
 * Body: { messages: [{ sender: 'user' | 'assistant', content: string }] }, alternating and ending with the user.
 * Returns: { message: string, waypoints: { longitude, latitude }[] | null, lookups: string[] }
 */
router.post('/', async (request: Request, response: Response): Promise<void> => {
  const token = bearerToken(request);
  if (!token) {
    response.status(401).json({ error: 'Sign in to ArcGIS to use the route assistant.' });
    return;
  }

  const abortController = new AbortController();
  response.once('close', () => {
    if (!response.writableEnded) abortController.abort();
  });

  try {
    const user = await verifyPortalToken(token);
    const history = parseChatHistory(request.body);
    if (isRateLimited(user.username)) {
      response.status(429).json({ error: 'Too many route assistant requests. Wait a few minutes and try again.' });
      return;
    }
    response.json(await proposeRoute(history, { token, signal: abortController.signal }));
  } catch (error) {
    if (abortController.signal.aborted) return;
    if (error instanceof UnauthorizedError) {
      response.status(401).json({ error: error.message });
    } else if (error instanceof InvalidRouteRequestError) {
      response.status(400).json({ error: error.message });
    } else if (error instanceof RouteAssistantUnavailableError) {
      response.status(502).json({ error: error.message });
    } else if (error instanceof Error && error.name === 'ThrottlingException') {
      response.status(429).json({ error: 'The route assistant is busy. Try again shortly.' });
    } else {
      console.error('Route assistant request failed:', error);
      response.status(500).json({ error: 'The route assistant could not complete the request.' });
    }
  }
});
