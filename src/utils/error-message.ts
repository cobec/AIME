/*******************************************************************************
 * Copyright (c) 2024. Cobec Consulting Incorporated
 *******************************************************************************/

/** Extracts a user-facing message from an ArcGIS, fetch, or JavaScript error. */
export function errorMessage(error: unknown): string {
  if (error && typeof error === 'object') {
    const details = 'details' in error ? error.details : undefined
    if (details && typeof details === 'object' && 'messages' in details && Array.isArray(details.messages)) {
      const message = details.messages[0]
      if (typeof message === 'string' && message) return message
    }
    if ('message' in error && typeof error.message === 'string' && error.message) return error.message
  }
  return String(error ?? 'Unknown error')
}
