/*******************************************************************************
 * Copyright (c) 2026. Cobec Consulting Incorporated
 *******************************************************************************/

import { app } from '../app.js';
import config from '../config.js';

const server = app.listen(config.port, (error?: Error) => {
  if (error) {
    console.error(`Could not start the AIME server on port ${config.port}:`, error.message);
    process.exit(1);
  }
  if (!config.bedrock.modelId) {
    console.warn('BEDROCK_MODEL_ID is not set; the route assistant will be unavailable.');
  }
  console.log(`AIME server listening on http://localhost:${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => process.exit(0)));
}
