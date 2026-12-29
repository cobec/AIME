/*******************************************************************************
 * Copyright (c) 2026. Cobec Consulting Incorporated
 *******************************************************************************/

import 'dotenv/config';

function getValue(name: string, fallback = ''): string {
  return process.env[name]?.trim() || fallback;
}

function getPositiveInteger(name: string, fallback: number): number {
  const rawValue = getValue(name);
  if (!rawValue) return fallback;
  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return value;
}

const guardrailId = getValue('BEDROCK_GUARDRAIL_ID');
const guardrailVersion = getValue('BEDROCK_GUARDRAIL_VERSION');
if (!guardrailId !== !guardrailVersion) {
  throw new Error('Set both BEDROCK_GUARDRAIL_ID and BEDROCK_GUARDRAIL_VERSION, or neither.');
}

const portalUrl = new URL(getValue('ARCGIS_PORTAL_URL', 'https://cobec.maps.arcgis.com'));
if (portalUrl.protocol !== 'https:') {
  throw new Error('ARCGIS_PORTAL_URL must use HTTPS.');
}

export const config = {
  port: getPositiveInteger('PORT', 60001),
  bedrock: {
    region: getValue('AWS_REGION', 'us-east-1'),
    modelId: getValue('BEDROCK_MODEL_ID'),
    guardrail: guardrailId ? { guardrailIdentifier: guardrailId, guardrailVersion } : undefined,
  },
  arcgis: {
    portalUrl: portalUrl.origin,
    orgUrlKey: getValue('ARCGIS_ORG_URL_KEY', 'Cobec'),
  },
} as const;

export default config;
