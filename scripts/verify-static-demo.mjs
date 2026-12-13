import { readFileSync } from 'node:fs';

const HEADERS_PATH = 'dist/client/_headers';
const HTML_PATH = 'dist/client/index.html';

function read(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    throw new Error(`Missing ${path}. Run the production build first.`);
  }
}

const headers = read(HEADERS_PATH);
const html = read(HTML_PATH);
const problems = [];

const requiredHeaders = [
  'Content-Security-Policy:',
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "connect-src 'self' https: http:",
  "frame-ancestors 'none'",
  'X-Content-Type-Options: nosniff',
  'X-Frame-Options: DENY',
  'Referrer-Policy: no-referrer',
  'Permissions-Policy:',
  'Strict-Transport-Security: max-age=',
];

for (const entry of requiredHeaders) {
  if (!headers.includes(entry)) {
    problems.push(`_headers is missing: ${entry}`);
  }
}

if (!html.includes('<html lang="bg">')) {
  problems.push('index.html must declare lang="bg".');
}
if (!html.includes('name="description"')) {
  problems.push('index.html is missing the demo description meta tag.');
}
if (!html.includes('name="robots" content="noindex')) {
  problems.push('index.html is missing the demo noindex meta tag.');
}
if (html.includes('/src/main.tsx')) {
  problems.push('index.html still references the development entry point.');
}

if (problems.length > 0) {
  console.error('Static demo verification failed:');
  for (const problem of problems) console.error(`- ${problem}`);
  process.exitCode = 1;
} else {
  console.log(
    'Static demo output verified: security headers, demo metadata, and production entry point are present.',
  );
}
