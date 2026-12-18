export type Rotation = 0 | 90 | 180 | 270;

export function nextRotation(rotation: Rotation): Rotation {
  return ((rotation + 90) % 360) as Rotation;
}

/** A quarter turn swaps width and height. */
export function turnsSideways(rotation: Rotation): boolean {
  return rotation === 90 || rotation === 270;
}

/** The style that shows an image turned; the image box is the unturned one. */
export function rotationStyle(rotation: Rotation) {
  return { transform: [{ rotate: `${rotation}deg` }] };
}
