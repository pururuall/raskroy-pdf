import type { PdfDrawingLayout } from '../types';
import { pdfjsLib } from './pdfLoader';

export interface PdfPoint {
  x: number;
  y: number;
}

export interface PdfRect {
  left: number;
  bottom: number;
  right: number;
  top: number;
  width: number;
  height: number;
}

export type PathCommand =
  | { kind: 'move'; to: PdfPoint }
  | { kind: 'line'; from: PdfPoint; to: PdfPoint }
  | { kind: 'curve'; from: PdfPoint; to: PdfPoint }
  | { kind: 'qcurve'; from: PdfPoint; to: PdfPoint }
  | { kind: 'close' };

export interface ExtractedVectorPath {
  subpaths: PathCommand[][];
  box: PdfRect;
  isStroked: boolean;
  isFilled: boolean;
  isColoredCut: boolean;
  isYellowCut: boolean;
  isPatternFill: boolean;
}

type RgbColor = [number, number, number];

interface GraphicsState {
  ctm: number[];
  strokeRgb: RgbColor | null;
  fillRgb: RgbColor | null;
  fillIsPattern: boolean;
}

const DRAW_OPS = {
  moveTo: 0,
  lineTo: 1,
  curveTo: 2,
  quadraticCurveTo: 3,
  closePath: 4,
} as const;

export function createEmptyDrawingLayout(): PdfDrawingLayout {
  return {
    hasSheetBounds: false,
    isSheetHorizontal: null,
    cropOrientation: 'none',
    geometryUsedRatio: null,
    isGeometrySideAmbiguous: false,
  };
}

function parseColorArgs(args: unknown): RgbColor | null {
  if (!Array.isArray(args) || args.length === 0) return null;
  const first = args[0];

  if (typeof first === 'string') {
    const trimmed = first.trim();
    const hex6 = trimmed.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    if (hex6) {
      return [
        Number.parseInt(hex6[1], 16) / 255,
        Number.parseInt(hex6[2], 16) / 255,
        Number.parseInt(hex6[3], 16) / 255,
      ];
    }
    const hex3 = trimmed.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
    if (hex3) {
      return [
        Number.parseInt(hex3[1] + hex3[1], 16) / 255,
        Number.parseInt(hex3[2] + hex3[2], 16) / 255,
        Number.parseInt(hex3[3] + hex3[3], 16) / 255,
      ];
    }
    const rgbFn = trimmed.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (rgbFn) {
      const r = Number.parseFloat(rgbFn[1]);
      const g = Number.parseFloat(rgbFn[2]);
      const b = Number.parseFloat(rgbFn[3]);
      if ([r, g, b].every(Number.isFinite)) {
        const scale = Math.max(r, g, b) > 1 ? 255 : 1;
        return [r / scale, g / scale, b / scale];
      }
    }
    return null;
  }

  if (args.length >= 3 && typeof args[0] === 'number' && typeof args[1] === 'number' && typeof args[2] === 'number') {
    const r = args[0];
    const g = args[1];
    const b = args[2];
    const scale = Math.max(r, g, b) > 1 ? 255 : 1;
    return [r / scale, g / scale, b / scale];
  }

  return null;
}

function makeRect(left: number, bottom: number, right: number, top: number): PdfRect {
  return {
    left,
    bottom,
    right,
    top,
    width: right - left,
    height: top - bottom,
  };
}

function transformPoint(ctm: number[], x: number, y: number, viewX0: number, viewY0: number): PdfPoint {
  return {
    x: ctm[0] * x + ctm[2] * y + ctm[4] - viewX0,
    y: ctm[1] * x + ctm[3] * y + ctm[5] - viewY0,
  };
}

function classifyStrokeColor(rgb: RgbColor | null): { isColoredCut: boolean; isYellowCut: boolean } {
  if (!rgb) return { isColoredCut: false, isYellowCut: false };
  const [r, g, b] = rgb;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const isColoredCut = maxC - minC > 0.25;
  const isYellowCut = r >= 0.55 && g >= 0.5 && b <= 0.45 && r - b >= 0.25 && g - b >= 0.2;
  return { isColoredCut, isYellowCut };
}

function cloneState(state: GraphicsState): GraphicsState {
  return {
    ctm: [...state.ctm],
    strokeRgb: state.strokeRgb ? [...state.strokeRgb] : null,
    fillRgb: state.fillRgb ? [...state.fillRgb] : null,
    fillIsPattern: state.fillIsPattern,
  };
}

function decodePaintOp(paintOp: number): { isStroked: boolean; isFilled: boolean } | null {
  const OPS = pdfjsLib.OPS;
  switch (paintOp) {
    case OPS.stroke:
    case OPS.closeStroke:
      return { isStroked: true, isFilled: false };
    case OPS.fill:
    case OPS.eoFill:
      return { isStroked: false, isFilled: true };
    case OPS.fillStroke:
    case OPS.eoFillStroke:
    case OPS.closeFillStroke:
    case OPS.closeEOFillStroke:
      return { isStroked: true, isFilled: true };
    default:
      return null;
  }
}

function decodeDrawOps(
  rawData: Float32Array | number[],
  ctm: number[],
  viewX0: number,
  viewY0: number,
): { subpaths: PathCommand[][]; box: PdfRect } | null {
  const subpaths: PathCommand[][] = [];
  let current: PathCommand[] = [];
  let curPt: PdfPoint = { x: 0, y: 0 };
  let subpathStart: PdfPoint = { x: 0, y: 0 };

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const includePt = (pt: PdfPoint) => {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  };

  for (let i = 0; i < rawData.length; ) {
    const op = rawData[i++];
    if (op === DRAW_OPS.moveTo) {
      if (i + 1 >= rawData.length) break;
      const pt = transformPoint(ctm, rawData[i++], rawData[i++], viewX0, viewY0);
      if (current.length > 0) {
        subpaths.push(current);
        current = [];
      }
      current.push({ kind: 'move', to: pt });
      curPt = pt;
      subpathStart = pt;
      includePt(pt);
    } else if (op === DRAW_OPS.lineTo) {
      if (i + 1 >= rawData.length) break;
      const pt = transformPoint(ctm, rawData[i++], rawData[i++], viewX0, viewY0);
      current.push({ kind: 'line', from: curPt, to: pt });
      curPt = pt;
      includePt(pt);
    } else if (op === DRAW_OPS.curveTo) {
      if (i + 5 >= rawData.length) break;
      const p1 = transformPoint(ctm, rawData[i++], rawData[i++], viewX0, viewY0);
      const p2 = transformPoint(ctm, rawData[i++], rawData[i++], viewX0, viewY0);
      const end = transformPoint(ctm, rawData[i++], rawData[i++], viewX0, viewY0);
      current.push({ kind: 'curve', from: curPt, to: end });
      includePt(p1);
      includePt(p2);
      includePt(end);
      curPt = end;
    } else if (op === DRAW_OPS.quadraticCurveTo) {
      if (i + 3 >= rawData.length) break;
      const p1 = transformPoint(ctm, rawData[i++], rawData[i++], viewX0, viewY0);
      const end = transformPoint(ctm, rawData[i++], rawData[i++], viewX0, viewY0);
      current.push({ kind: 'qcurve', from: curPt, to: end });
      includePt(p1);
      includePt(end);
      curPt = end;
    } else if (op === DRAW_OPS.closePath) {
      current.push({ kind: 'close' });
      curPt = subpathStart;
    } else {
      break;
    }
  }

  if (current.length > 0) {
    subpaths.push(current);
  }

  if (subpaths.length === 0 || !Number.isFinite(minX) || !Number.isFinite(minY)) {
    return null;
  }

  return {
    subpaths,
    box: makeRect(minX, minY, maxX, maxY),
  };
}

/**
 * Walks a pdfjs-dist operator list and extracts all stroked/filled vector paths
 * in PDF bottom-up page coordinates `[0..pageWidth, 0..pageHeight]`.
 */
export function extractPathsFromOperatorList(
  operatorList: { fnArray: number[]; argsArray: unknown[] },
  pageView: [number, number, number, number],
): ExtractedVectorPath[] {
  const OPS = pdfjsLib.OPS;
  const viewX0 = pageView[0];
  const viewY0 = pageView[1];

  const stack: GraphicsState[] = [];
  let state: GraphicsState = {
    ctm: [1, 0, 0, 1, 0, 0],
    strokeRgb: [0, 0, 0],
    fillRgb: [0, 0, 0],
    fillIsPattern: false,
  };

  const paths: ExtractedVectorPath[] = [];

  for (let i = 0; i < operatorList.fnArray.length; i += 1) {
    const fn = operatorList.fnArray[i];
    const args = operatorList.argsArray[i];

    switch (fn) {
      case OPS.save:
        stack.push(cloneState(state));
        break;
      case OPS.restore: {
        const prev = stack.pop();
        if (prev) state = prev;
        break;
      }
      case OPS.transform:
        if (Array.isArray(args) && args.length === 6) {
          state.ctm = pdfjsLib.Util.transform(state.ctm, args as number[]);
        }
        break;
      case OPS.paintFormXObjectBegin:
        stack.push(cloneState(state));
        if (Array.isArray(args) && Array.isArray(args[0]) && args[0].length === 6) {
          state.ctm = pdfjsLib.Util.transform(state.ctm, args[0] as number[]);
        }
        break;
      case OPS.paintFormXObjectEnd: {
        const prev = stack.pop();
        if (prev) state = prev;
        break;
      }
      case OPS.setStrokeRGBColor:
      case OPS.setStrokeColor:
      case OPS.setStrokeColorN:
        state.strokeRgb = parseColorArgs(args);
        break;
      case OPS.setStrokeGray:
        if (Array.isArray(args) && typeof args[0] === 'number') {
          const g = args[0] > 1 ? args[0] / 255 : args[0];
          state.strokeRgb = [g, g, g];
        }
        break;
      case OPS.setStrokeCMYKColor:
        if (Array.isArray(args) && args.length >= 4) {
          const [c, m, y, k] = args as number[];
          state.strokeRgb = [(1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k)];
        }
        break;
      case OPS.setFillRGBColor:
      case OPS.setFillColor:
        state.fillRgb = parseColorArgs(args);
        state.fillIsPattern = false;
        break;
      case OPS.setFillGray:
        if (Array.isArray(args) && typeof args[0] === 'number') {
          const g = args[0] > 1 ? args[0] / 255 : args[0];
          state.fillRgb = [g, g, g];
        }
        state.fillIsPattern = false;
        break;
      case OPS.setFillCMYKColor:
        if (Array.isArray(args) && args.length >= 4) {
          const [c, m, y, k] = args as number[];
          state.fillRgb = [(1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k)];
        }
        state.fillIsPattern = false;
        break;
      case OPS.setFillColorN: {
        const isPattern =
          Array.isArray(args) && typeof args[0] === 'string' && /pattern/i.test(args[0]);
        state.fillIsPattern = isPattern;
        if (!isPattern) {
          state.fillRgb = parseColorArgs(args);
        }
        break;
      }
      case OPS.constructPath: {
        if (!Array.isArray(args) || args.length < 2) break;
        const paintOp = args[0] as number;
        const paintFlags = decodePaintOp(paintOp);
        if (!paintFlags) break;

        const dataContainer = args[1];
        const rawData =
          Array.isArray(dataContainer) && dataContainer.length > 0
            ? dataContainer[0]
            : dataContainer;

        if (!rawData || typeof (rawData as ArrayLike<number>).length !== 'number') break;

        const decoded = decodeDrawOps(
          rawData as Float32Array | number[],
          state.ctm,
          viewX0,
          viewY0,
        );
        if (!decoded) break;

        const { isColoredCut, isYellowCut } = paintFlags.isStroked
          ? classifyStrokeColor(state.strokeRgb)
          : { isColoredCut: false, isYellowCut: false };

        paths.push({
          subpaths: decoded.subpaths,
          box: decoded.box,
          isStroked: paintFlags.isStroked,
          isFilled: paintFlags.isFilled,
          isColoredCut,
          isYellowCut,
          isPatternFill: paintFlags.isFilled && state.fillIsPattern,
        });
        break;
      }
      default:
        break;
    }
  }

  return paths;
}

function clampRatio(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function isClosedOrMultiSegmentPath(path: ExtractedVectorPath): boolean {
  if (path.subpaths.length === 0) return false;
  let lineCount = 0;

  for (const subpath of path.subpaths) {
    if (subpath.length === 0) continue;
    if (subpath.length >= 4) return true;

    for (const cmd of subpath) {
      if (cmd.kind === 'line') {
        lineCount += 1;
      } else if (cmd.kind === 'close') {
        return true;
      }
    }
  }

  return lineCount >= 3;
}

function isDiagonalHatchLine(path: ExtractedVectorPath): boolean {
  if (path.subpaths.length !== 1) return false;
  const sp = path.subpaths[0];
  if (sp.length !== 2) return false;
  if (sp[0].kind !== 'move' || sp[1].kind !== 'line') return false;
  if (path.box.width <= 2 || path.box.height <= 2) return false;
  const ratio = path.box.width / path.box.height;
  return ratio >= 0.7 && ratio <= 1.43;
}

function countTouchedSheetEdges(
  box: PdfRect,
  sheetLeft: number,
  sheetBottom: number,
  sheetRight: number,
  sheetTop: number,
  tol: number,
): number {
  let count = 0;
  if (Math.abs(box.left - sheetLeft) <= tol) count += 1;
  if (Math.abs(box.right - sheetRight) <= tol) count += 1;
  if (Math.abs(box.bottom - sheetBottom) <= tol) count += 1;
  if (Math.abs(box.top - sheetTop) <= tol) count += 1;
  return count;
}

function computePolygonArea(path: ExtractedVectorPath): number {
  let totalArea = 0;

  for (const subpath of path.subpaths) {
    if (subpath.length === 0) continue;
    const vertices: PdfPoint[] = [];

    for (const cmd of subpath) {
      if (cmd.kind === 'move') {
        vertices.push(cmd.to);
      } else if (cmd.kind === 'line' || cmd.kind === 'curve' || cmd.kind === 'qcurve') {
        if (vertices.length === 0) {
          vertices.push(cmd.from);
        }
        vertices.push(cmd.to);
      }
    }

    if (vertices.length < 3) continue;

    let sum = 0;
    for (let i = 0; i < vertices.length; i += 1) {
      const p1 = vertices[i];
      const p2 = vertices[(i + 1) % vertices.length];
      sum += p1.x * p2.y - p2.x * p1.y;
    }

    totalArea += Math.abs(sum) * 0.5;
  }

  return totalArea;
}

function deduplicateRemnants(
  candidates: ExtractedVectorPath[],
  sheetArea: number,
): Array<{ box: PdfRect; area: number }> {
  const result: Array<{ box: PdfRect; area: number }> = [];

  for (const cand of candidates) {
    const polyArea = computePolygonArea(cand);
    const area = polyArea > sheetArea * 0.002 ? polyArea : cand.box.width * cand.box.height;

    let matchIndex = -1;
    for (let i = 0; i < result.length; i += 1) {
      const existing = result[i].box;
      if (
        Math.abs(existing.left - cand.box.left) <= 1.5 &&
        Math.abs(existing.right - cand.box.right) <= 1.5 &&
        Math.abs(existing.bottom - cand.box.bottom) <= 1.5 &&
        Math.abs(existing.top - cand.box.top) <= 1.5
      ) {
        matchIndex = i;
        break;
      }
    }

    if (matchIndex >= 0) {
      if (area > result[matchIndex].area) {
        result[matchIndex] = { box: cand.box, area };
      }
    } else {
      result.push({ box: cand.box, area });
    }
  }

  return result;
}

function sumNormalizedCutLengths(
  cuts: ExtractedVectorPath[],
  sheetW: number,
  sheetH: number,
): { horiz: number; vert: number } {
  let horiz = 0;
  let vert = 0;
  if (sheetW <= 0 || sheetH <= 0) return { horiz: 0, vert: 0 };

  for (const cut of cuts) {
    for (const subpath of cut.subpaths) {
      for (const cmd of subpath) {
        if (cmd.kind === 'line') {
          horiz += Math.abs(cmd.to.x - cmd.from.x) / sheetW;
          vert += Math.abs(cmd.to.y - cmd.from.y) / sheetH;
        }
      }
    }
  }

  return { horiz, vert };
}

/**
 * Analyzes extracted vector paths of a Lantek nesting PDF page to detect:
 * - Sheet bounding rectangle and orientation (horizontal vs vertical)
 * - Crop cut line orientation (vertical, horizontal, or none)
 * - Remnant polygon area ratio -> geometry-based used sheet ratio (0..1)
 * - Ambiguity flag when no remnant fill exists and side was estimated from part counts
 *
 * Direct port of Krot's `LantekPdfParser.ExtractDrawingLayout`.
 */
export function analyzeVectorPaths(
  paths: ExtractedVectorPath[],
  pageWidth: number,
  pageHeight: number,
): PdfDrawingLayout {
  const layout = createEmptyDrawingLayout();
  if (!paths || paths.length === 0) return layout;

  // Pass 1: locate outer left/right frame borders
  let frameLeft: number | null = null;
  let frameRight: number | null = null;

  for (const p of paths) {
    if (!p.isStroked) continue;
    const bb = p.box;
    if (bb.width <= 1.5 && bb.height >= pageHeight * 0.8) {
      if (bb.left < pageWidth * 0.05 && (frameLeft === null || bb.left > frameLeft)) {
        frameLeft = bb.left;
      } else if (bb.right > pageWidth * 0.95 && (frameRight === null || bb.right < frameRight)) {
        frameRight = bb.right;
      }
    }
  }

  const minDividerWidth =
    frameLeft !== null && frameRight !== null && frameRight > frameLeft
      ? frameRight - frameLeft - 4
      : pageWidth * 0.965;

  let bottomDividerY: number | null = null;
  let topDividerY: number | null = null;

  for (const p of paths) {
    if (!p.isStroked) continue;
    const bb = p.box;
    if (bb.height <= 1.5 && bb.width >= minDividerWidth) {
      if (bb.bottom >= pageHeight * 0.45 && bb.bottom <= pageHeight * 0.56) {
        if (bottomDividerY === null || bb.top > bottomDividerY) {
          bottomDividerY = bb.top;
        }
      } else if (bb.top >= pageHeight * 0.84 && bb.top <= pageHeight * 0.94) {
        if (topDividerY === null || bb.bottom < topDividerY) {
          topDividerY = bb.bottom;
        }
      }
    }
  }

  const canvasLeft = (frameLeft ?? pageWidth * 0.009) + 1;
  const canvasRight = (frameRight ?? pageWidth * 0.991) - 1;
  const canvasBottom = (bottomDividerY ?? pageHeight * 0.516) + 1;
  const canvasTop = (topDividerY ?? pageHeight * 0.898) - 1;

  const boxPaths: ExtractedVectorPath[] = [];
  const horizBorderLines: PdfRect[] = [];
  const vertBorderLines: PdfRect[] = [];

  for (const p of paths) {
    const bb = p.box;
    if (bb.width >= minDividerWidth || bb.height >= pageHeight * 0.5) continue;
    if (
      bb.bottom < canvasBottom ||
      bb.top > canvasTop ||
      bb.left < canvasLeft ||
      bb.right > canvasRight
    ) {
      continue;
    }

    boxPaths.push(p);

    if (p.isStroked && !p.isColoredCut) {
      if (bb.height <= 1.5 && bb.width >= 10) {
        horizBorderLines.push(bb);
      } else if (bb.width <= 1.5 && bb.height >= 10) {
        vertBorderLines.push(bb);
      }
    }
  }

  let linesRect: PdfRect | null = null;
  if (horizBorderLines.length >= 2 && vertBorderLines.length >= 2) {
    const maxW = Math.max(...horizBorderLines.map((r) => r.width));
    const maxH = Math.max(...vertBorderLines.map((r) => r.height));
    const topBottom = horizBorderLines.filter((r) => r.width >= maxW - 2);
    const leftRight = vertBorderLines.filter((r) => r.height >= maxH - 2);

    if (topBottom.length >= 2 && leftRight.length >= 2) {
      const l = Math.min(...leftRight.map((r) => r.left));
      const ri = Math.max(...leftRight.map((r) => r.right));
      const bo = Math.min(...topBottom.map((r) => r.bottom));
      const to = Math.max(...topBottom.map((r) => r.top));
      const w = ri - l;
      const h = to - bo;
      if (Math.min(w, h) >= 10 && Math.max(w, h) >= 30) {
        linesRect = makeRect(l, bo, ri, to);
      }
    }
  }

  let largestRect: PdfRect | null = null;
  let largestArea = 0;

  for (const p of boxPaths) {
    if (!p.isStroked || p.isColoredCut) continue;
    const w = p.box.width;
    const h = p.box.height;
    if (Math.min(w, h) < 10 || Math.max(w, h) < 30) continue;
    if (!isClosedOrMultiSegmentPath(p)) continue;

    const area = w * h;
    if (area > largestArea) {
      largestArea = area;
      largestRect = p.box;
    }
  }

  let chosenBounds: PdfRect | null = null;
  if (linesRect && largestRect) {
    const linesArea = linesRect.width * linesRect.height;
    chosenBounds = linesArea >= largestArea ? linesRect : largestRect;
  } else {
    chosenBounds = linesRect ?? largestRect;
  }

  if (!chosenBounds) return layout;

  const sheetLeft = chosenBounds.left;
  const sheetBottom = chosenBounds.bottom;
  const sheetRight = chosenBounds.right;
  const sheetTop = chosenBounds.top;
  const sheetW = sheetRight - sheetLeft;
  const sheetH = sheetTop - sheetBottom;
  if (Math.min(sheetW, sheetH) < 10 || Math.max(sheetW, sheetH) < 30) {
    return layout;
  }

  const sheetArea = sheetW * sheetH;
  layout.hasSheetBounds = true;
  layout.isSheetHorizontal =
    sheetW > sheetH * 1.05 ? true : sheetH > sheetW * 1.05 ? false : null;

  const SheetTol = 2;
  const yellowCuts: ExtractedVectorPath[] = [];
  const coloredCuts: ExtractedVectorPath[] = [];
  const patternRemnants: ExtractedVectorPath[] = [];
  const solidFillRemnants: ExtractedVectorPath[] = [];

  for (const p of boxPaths) {
    const bb = p.box;
    if (
      bb.left < sheetLeft - SheetTol ||
      bb.right > sheetRight + SheetTol ||
      bb.bottom < sheetBottom - SheetTol ||
      bb.top > sheetTop + SheetTol
    ) {
      continue;
    }

    if (p.isColoredCut && p.isStroked) {
      coloredCuts.push(p);
      if (p.isYellowCut) {
        yellowCuts.push(p);
      }
    }

    const boxArea = bb.width * bb.height;
    if (p.isPatternFill) {
      if (boxArea > sheetArea * 0.005 && boxArea < sheetArea * 0.995) {
        patternRemnants.push(p);
      }
    } else if (p.isFilled && !p.isStroked) {
      if (boxArea > sheetArea * 0.01 && boxArea < sheetArea * 0.99) {
        solidFillRemnants.push(p);
      }
    }
  }

  const activeCuts =
    yellowCuts.length > 0
      ? yellowCuts
      : patternRemnants.length > 0
        ? coloredCuts
        : [];

  let activeRemnants: ExtractedVectorPath[];
  if (patternRemnants.length > 0) {
    activeRemnants = patternRemnants;
  } else if (yellowCuts.length > 0) {
    activeRemnants = solidFillRemnants;
  } else {
    const edgeTouchTol = SheetTol * 1.5;
    activeRemnants = solidFillRemnants.filter(
      (rem) =>
        countTouchedSheetEdges(
          rem.box,
          sheetLeft,
          sheetBottom,
          sheetRight,
          sheetTop,
          edgeTouchTol,
        ) >= 2,
    );
  }

  const mergedRemnants = deduplicateRemnants(activeRemnants, sheetArea);

  let cutUnionBox: PdfRect | null = null;
  if (activeCuts.length > 0) {
    const uLeft = Math.min(...activeCuts.map((r) => r.box.left));
    const uBottom = Math.min(...activeCuts.map((r) => r.box.bottom));
    const uRight = Math.max(...activeCuts.map((r) => r.box.right));
    const uTop = Math.max(...activeCuts.map((r) => r.box.top));
    cutUnionBox = makeRect(uLeft, uBottom, uRight, uTop);
  }

  const edgeTol = Math.max(4, Math.min(sheetW, sheetH) * 0.03);

  if (cutUnionBox) {
    const spansHoriz =
      cutUnionBox.left <= sheetLeft + edgeTol && cutUnionBox.right >= sheetRight - edgeTol;
    const spansVert =
      cutUnionBox.bottom <= sheetBottom + edgeTol && cutUnionBox.top >= sheetTop - edgeTol;

    if (spansHoriz && !spansVert) {
      layout.cropOrientation = 'horizontal';
    } else if (spansVert && !spansHoriz) {
      layout.cropOrientation = 'vertical';
    } else {
      const cutCenterX = (cutUnionBox.left + cutUnionBox.right) * 0.5;
      const cutCenterY = (cutUnionBox.bottom + cutUnionBox.top) * 0.5;
      const wRatio = cutUnionBox.width / sheetW;
      const hRatio = cutUnionBox.height / sheetH;
      const { horiz, vert } = sumNormalizedCutLengths(activeCuts, sheetW, sheetH);

      if (
        hRatio >= 0.7 &&
        (wRatio <= 0.2 || hRatio > wRatio * 1.25) &&
        cutCenterX > sheetLeft + SheetTol &&
        cutCenterX < sheetRight - SheetTol
      ) {
        layout.cropOrientation = 'vertical';
      } else if (
        wRatio >= 0.7 &&
        (hRatio <= 0.2 || wRatio > hRatio * 1.25) &&
        cutCenterY > sheetBottom + SheetTol &&
        cutCenterY < sheetTop - SheetTol
      ) {
        layout.cropOrientation = 'horizontal';
      } else if (Math.max(horiz, vert) >= 0.55 && Math.abs(horiz - vert) > 0.08) {
        layout.cropOrientation = vert > horiz ? 'vertical' : 'horizontal';
      }
    }
  }

  if (layout.cropOrientation === 'none' && mergedRemnants.length > 0) {
    const rbLeft = Math.min(...mergedRemnants.map((r) => r.box.left));
    const rbBottom = Math.min(...mergedRemnants.map((r) => r.box.bottom));
    const rbRight = Math.max(...mergedRemnants.map((r) => r.box.right));
    const rbTop = Math.max(...mergedRemnants.map((r) => r.box.top));
    const rbWidth = rbRight - rbLeft;
    const rbHeight = rbTop - rbBottom;

    const remEdgeTol = Math.max(2, Math.min(sheetW, sheetH) * 0.015);
    const remFullW = rbLeft <= sheetLeft + remEdgeTol && rbRight >= sheetRight - remEdgeTol;
    const remFullH = rbBottom <= sheetBottom + remEdgeTol && rbTop >= sheetTop - remEdgeTol;

    if (remFullW && !remFullH) {
      layout.cropOrientation = 'horizontal';
    } else if (remFullH && !remFullW) {
      layout.cropOrientation = 'vertical';
    } else if (rbHeight >= sheetH * 0.9 && rbWidth < sheetW * 0.95) {
      layout.cropOrientation = 'vertical';
    } else if (rbWidth >= sheetW * 0.9 && rbHeight < sheetH * 0.95) {
      layout.cropOrientation = 'horizontal';
    } else {
      layout.cropOrientation = rbHeight / sheetH >= rbWidth / sheetW ? 'vertical' : 'horizontal';
    }
  }

  if (mergedRemnants.length > 0) {
    let totalRemnantArea = 0;
    for (const rem of mergedRemnants) {
      totalRemnantArea += rem.area;
    }
    totalRemnantArea = Math.min(sheetArea, Math.max(0, totalRemnantArea));
    layout.geometryUsedRatio = clampRatio(1 - totalRemnantArea / sheetArea, 0, 1);
  } else if (cutUnionBox && layout.cropOrientation !== 'none') {
    let beforeCount = 0;
    let afterCount = 0;

    for (const p of boxPaths) {
      if (!p.isStroked || p.isColoredCut) continue;
      const pb = p.box;
      if (
        pb.left < sheetLeft - SheetTol ||
        pb.right > sheetRight + SheetTol ||
        pb.bottom < sheetBottom - SheetTol ||
        pb.top > sheetTop + SheetTol
      ) {
        continue;
      }
      if (pb.width >= sheetW - 2.5 || pb.height >= sheetH - 2.5) continue;
      if (isDiagonalHatchLine(p)) continue;

      if (layout.cropOrientation === 'vertical') {
        const cx = (pb.left + pb.right) * 0.5;
        if (cx < cutUnionBox.left - 1) beforeCount += 1;
        else if (cx > cutUnionBox.right + 1) afterCount += 1;
      } else {
        const cy = (pb.bottom + pb.top) * 0.5;
        if (cy < cutUnionBox.bottom - 1) beforeCount += 1;
        else if (cy > cutUnionBox.top + 1) afterCount += 1;
      }
    }

    layout.isGeometrySideAmbiguous = true;

    if (layout.cropOrientation === 'vertical') {
      const cutX = (cutUnionBox.left + cutUnionBox.right) * 0.5;
      const leftSpan = Math.max(0, cutX - sheetLeft);
      const rightSpan = Math.max(0, sheetRight - cutX);
      const usedSpan = beforeCount >= afterCount ? leftSpan : rightSpan;
      layout.geometryUsedRatio = clampRatio(usedSpan / sheetW, 0, 1);
    } else {
      const cutY = (cutUnionBox.bottom + cutUnionBox.top) * 0.5;
      const bottomSpan = Math.max(0, cutY - sheetBottom);
      const topSpan = Math.max(0, sheetTop - cutY);
      const usedSpan = afterCount >= beforeCount ? topSpan : bottomSpan;
      layout.geometryUsedRatio = clampRatio(usedSpan / sheetH, 0, 1);
    }
  }

  return layout;
}

/**
 * Safely extracts drawing layout metadata from a pdfjs-dist page via its operator list.
 */
export async function extractDrawingLayout(page: {
  view: number[];
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[] }>;
}): Promise<PdfDrawingLayout> {
  try {
    const view: [number, number, number, number] = [
      page.view[0] ?? 0,
      page.view[1] ?? 0,
      page.view[2] ?? 595,
      page.view[3] ?? 842,
    ];
    const pageWidth = view[2] - view[0];
    const pageHeight = view[3] - view[1];
    const operatorList = await page.getOperatorList();
    const paths = extractPathsFromOperatorList(operatorList, view);
    return analyzeVectorPaths(paths, pageWidth, pageHeight);
  } catch {
    return createEmptyDrawingLayout();
  }
}
