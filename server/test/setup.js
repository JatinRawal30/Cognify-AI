// Loaded with `node --import ./test/setup.js` before any test file.
// src/config throws at import time when the JWT secrets are missing, so give the tests their own.
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret';
process.env.NODE_ENV ??= 'test';
