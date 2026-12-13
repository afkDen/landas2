// Stub. Later this saves one screenshot set per acceptance criterion under docs/evidence/AC{n}/
// (phone and desktop) by driving Playwright. For now it only prepares the folder.
import { mkdirSync } from 'node:fs';

mkdirSync('docs/evidence', { recursive: true });
console.log('evidence: docs/evidence/ is ready. Per-criterion capture is not implemented yet (added with the first feature task).');
