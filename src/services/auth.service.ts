/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

import OAuthInfo from '@arcgis/core/identity/OAuthInfo.js';
import esriId from '@arcgis/core/identity/IdentityManager.js';
import Portal from '@arcgis/core/portal/Portal.js';

const PORTAL_URL = 'https://cobec.maps.arcgis.com';

export interface PortalUser {
  username: string;
  fullName: string;
  thumbnailUrl: string;
}

let signInRequest: Promise<void> | undefined;

/**
 * Registers the AIME OAuth app and signs the user in to the Cobec portal.
 * Without a stored credential this redirects the page to the portal sign-in.
 * The request is shared, so every caller waits on the same sign-in.
 */
export function signIn(): Promise<void> {
  signInRequest ??= (async () => {
    const info = new OAuthInfo({
      appId: 'aKPEKesRDLD9a30U',
      portalUrl: PORTAL_URL,
      authNamespace: 'portal_oauth_inline',
      flowType: 'auto',
      popup: false,
    });

    esriId.registerOAuthInfos([info]);
    await esriId.getCredential(`${info.portalUrl}/sharing`);
  })();
  return signInRequest;
}

/** Loads the portal and returns the signed-in user's profile. */
export async function fetchSignedInUser(): Promise<PortalUser> {
  const portal = new Portal({
    url: `${PORTAL_URL}/`,
  });
  await portal.load();
  const user = portal.user;
  if (!user) {
    throw new Error('The portal did not return a signed-in user.');
  }
  return {
    username: user.username ?? '',
    fullName: user.fullName ?? '',
    thumbnailUrl: user.thumbnailUrl ?? '',
  };
}
