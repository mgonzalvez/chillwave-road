/**
 * Vehicle world dimensions (units ≈ cm). Kept DOM-free so physics and
 * collision code can import them in unit tests; vehicles.ts imports these to
 * size its sprite canvases × scale factors (square pixels).
 */

/** World width per class: sedan, hatch, wagon, sports, suv, pickup, van.
 *  Sized lane-realistically: ~280 units in a 470-unit lane (≈60% fill). */
export const VEHICLE_WORLD_W = [280, 280, 245, 285, 260, 285, 300];
/** World height per class (sprite aspect × width, so pixels stay square). */
export const VEHICLE_WORLD_H = [152, 152, 163, 121, 182, 142, 173];

export const PLAYER_WORLD_W = 280; // same footprint as a sedan
export const PLAYER_WORLD_H = 151;