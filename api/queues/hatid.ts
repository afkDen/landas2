import { handleCallback } from '@vercel/queue';
import { getDb } from '../../server/db.js';
import { onWake, type Wake } from '../../server/hatid/wake.js';

/**
 * Receives the delayed messages that live shares leave for themselves (server/hatid/wake.ts). The trigger in
 * vercel.json makes this function private: only the queue can call it. A failed run is tried again a minute later.
 */
export const POST = handleCallback<Wake>(({ sid }) => onWake(getDb(), sid), { retry: () => ({ afterSeconds: 60 }) });
