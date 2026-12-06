/**
 * Vehicle world dimensions (units ≈ cm). Kept DOM-free so physics and
 * collision code can import them in unit tests; vehicles.ts imports these to
 * size its sprite canvases × scale factors (square pixels).
 */

/** World width per class: sedan, hatch, wagon, sports, suv, pickup, van. */
export const VEHICLE_WORLD_W = [456, 456, 396, 468, 480, 494, 520];
/** World height per class. */
export const VEHICLE_WORLD_H = [247, 247, 264, 198, 336, 247, 300];

export const PLAYER_WORLD_W = 456; // same footprint as a sedan
export const PLAYER_WORLD_H = 246;