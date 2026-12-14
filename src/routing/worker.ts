/**
 * Router Web Worker entry. Vite bundles it from `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })`
 * in client.ts; the main thread talks to it only through `createRouter()`.
 */
import * as Comlink from 'comlink';
import { RouterApi } from './api';

Comlink.expose(new RouterApi());
