/**
 * Search Web Worker entry: indexing and matching run off the main thread, so typing stays smooth on a mid-range
 * phone. The main thread talks to it only through `createSearch()` (client.ts).
 */
import * as Comlink from 'comlink';
import { SearchApi } from './api';

Comlink.expose(new SearchApi());
