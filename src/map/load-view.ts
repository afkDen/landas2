import { again } from '../app/again';

/** The map's code, asked for again after a pause when a weak signal drops it. Every screen with a map loads it here. */
export const loadMapView = () => again(() => import('./MapView'), [500, 1500]);
