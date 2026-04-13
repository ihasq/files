#!/usr/bin/env node

const port = parseInt(process.argv[2], 10);

if (!port || isNaN(port)) {
  console.error('Usage: npx @ihasq/files <port>');
  console.error('Example: npx @ihasq/files 8080');
  process.exit(1);
}

if (port < 1 || port > 65535) {
  console.error('Error: Port must be between 1 and 65535');
  process.exit(1);
}

import('./dist/server/index.js').then(({ startServer }) => {
  startServer(port);
}).catch(err => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
