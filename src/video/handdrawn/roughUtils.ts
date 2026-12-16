import rough from 'roughjs';
import type { Drawable, Options, PathInfo } from 'roughjs/bin/core';

const generator = rough.generator();

export const INK_COLOR = '#24252E';

/**
 * Returns a deterministic seed that subtly cycles every `holdFrames` frames (~6 fps at 30fps)
 * to create the classic cozy 2D "line boil" hand-drawn animation feel without jitter.
 */
export function getBoilSeed(frame: number, baseSeed: number, holdFrames = 5): number {
  const step = Math.floor(Math.max(0, frame) / holdFrames) % 3;
  return baseSeed + step * 37;
}

export function getRoughPaths(drawable: Drawable): PathInfo[] {
  return generator.toPaths(drawable);
}

export function buildRoughRectPaths(
  x: number,
  y: number,
  w: number,
  h: number,
  options: Options
): PathInfo[] {
  return generator.toPaths(generator.rectangle(x, y, w, h, options));
}

export function buildRoughCirclePaths(
  cx: number,
  cy: number,
  diameter: number,
  options: Options
): PathInfo[] {
  return generator.toPaths(generator.circle(cx, cy, diameter, options));
}

export function buildRoughEllipsePaths(
  cx: number,
  cy: number,
  w: number,
  h: number,
  options: Options
): PathInfo[] {
  return generator.toPaths(generator.ellipse(cx, cy, w, h, options));
}

export function buildRoughPolygonPaths(
  points: [number, number][],
  options: Options
): PathInfo[] {
  return generator.toPaths(generator.polygon(points, options));
}

export function buildRoughLinePaths(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  options: Options
): PathInfo[] {
  return generator.toPaths(generator.line(x1, y1, x2, y2, options));
}

export function buildRoughPathPaths(d: string, options: Options): PathInfo[] {
  return generator.toPaths(generator.path(d, options));
}
