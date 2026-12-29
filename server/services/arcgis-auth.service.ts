/*******************************************************************************
 * Copyright (c) 2026. Cobec Consulting Incorporated
 *******************************************************************************/

import { createHash } from 'node:crypto';
import config from '../config.js';

export interface PortalUser {
  username: string;
}

export class UnauthorizedError extends Error {}

const cacheMilliseconds = 5 * 60 * 1000;
const maxCachedTokens = 1000;
const verifiedTokens = new Map<string, { user: PortalUser; expires: number }>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/**
 * Verifies an ArcGIS token by asking the portal who owns it.
 * Only members of the configured organization are accepted.
 */
export async function verifyPortalToken(token: string): Promise<PortalUser> {
  const key = createHash('sha256').update(token).digest('hex');
  const now = Date.now();
  const cached = verifiedTokens.get(key);
  if (cached && cached.expires > now) return cached.user;
  verifiedTokens.delete(key);

  const response = await fetch(`${config.arcgis.portalUrl}/sharing/rest/portals/self?f=json`, {
    headers: { 'X-Esri-Authorization': `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`The ArcGIS portal returned HTTP ${response.status}.`);

  const body: unknown = await response.json();
  if (!isRecord(body)) throw new Error('The ArcGIS portal returned an invalid response.');
  // The portal reports token problems as HTTP 200 with an error object, or omits the user.
  const user = body.user;
  if (body.error || !isRecord(user) || typeof user.username !== 'string' || !user.username) {
    throw new UnauthorizedError('Sign in to ArcGIS again to use the route assistant.');
  }
  if (body.urlKey !== config.arcgis.orgUrlKey || typeof body.id !== 'string' || user.orgId !== body.id) {
    throw new UnauthorizedError('The route assistant is only available to members of the AIME organization.');
  }

  const verified = { username: user.username };
  if (verifiedTokens.size >= maxCachedTokens) {
    for (const [cachedKey, entry] of verifiedTokens) {
      if (entry.expires <= now) verifiedTokens.delete(cachedKey);
    }
    if (verifiedTokens.size >= maxCachedTokens) verifiedTokens.clear();
  }
  verifiedTokens.set(key, { user: verified, expires: now + cacheMilliseconds });
  return verified;
}
