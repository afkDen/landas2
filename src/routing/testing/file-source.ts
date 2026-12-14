/** Node-only TileSource over a local `graph/` folder (golden tests and the route-time measurement). */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TileSource } from '../tiles';

export class FileTileSource implements TileSource {
  constructor(private readonly root: string) {}
  async index(): Promise<unknown> {
    return JSON.parse(await readFile(join(this.root, 'graph', 'tiles.json'), 'utf8'));
  }
  async tile(z: number, x: number, y: number): Promise<Uint8Array> {
    return new Uint8Array(await readFile(join(this.root, 'graph', String(z), String(x), `${y}.bin`)));
  }
}
