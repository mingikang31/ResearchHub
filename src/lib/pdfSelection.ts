// Word-based text selection for PDF pages.
//
// The browser's own selection is unreliable over pdf.js's text layer: the layer is thousands of
// absolutely positioned spans in a substitute font, so a drag through a gap jumps to the end of the
// page and letter positions inside a span don't match the printed glyphs. Instead, a page is read
// once into words grouped by line, word edges are aligned to the printed ink, and both the live
// drag preview and the saved highlight are built from the same words.

import type { HighlightRect } from "./highlights";

type Word = {
  text: string;
  line: number;
  x0: number;
  x1: number;
  startNode: Text;
  startOffset: number;
  endNode: Text;
  endOffset: number;
};

/** A run of words on one baseline within one column. Coordinates are CSS px within the page. */
type Line = { first: number; last: number; x0: number; x1: number; top: number; bottom: number };

export type PageText = { words: Word[]; lines: Line[]; width: number; height: number; layer: Element };

type Piece = { node: Text; left: number; right: number; top: number; bottom: number; height: number };

/** Reads the rendered text layer of a page. Returns null when there is no text (e.g. a scan). */
export function readPageText(slot: HTMLElement): PageText | null {
  const layer = slot.querySelector(".textLayer");
  // pdf.js appends endOfContent once every span is in place.
  if (!layer?.querySelector(".endOfContent")) return null;
  const box = slot.getBoundingClientRect();
  if (!box.width || !box.height) return null;

  const pieces: Piece[] = [];
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const parent = node.parentElement;
    // Skip rotated text such as arXiv's side stamp; it can't be highlighted as lines.
    if (!parent || !node.data.trim() || /rotate/.test(parent.style.transform)) continue;
    const rect = parent.getBoundingClientRect();
    if (rect.width < 0.5 || rect.height < 2) continue;
    pieces.push({
      node,
      left: rect.left - box.left,
      right: rect.right - box.left,
      top: rect.top - box.top,
      bottom: rect.bottom - box.top,
      height: rect.height
    });
  }
  if (!pieces.length) return null;

  // Consecutive pieces that overlap vertically and sit close together form a line; the wider gap
  // between columns starts a new one. Superscripts and font changes stay on their line.
  const groups: Piece[][] = [];
  for (const piece of pieces) {
    const group = groups[groups.length - 1];
    const previous = group?.[group.length - 1];
    if (previous) {
      const tallest = Math.max(...group.map((entry) => entry.height));
      const overlap = Math.min(previous.bottom, piece.bottom) - Math.max(previous.top, piece.top);
      const gap = piece.left - previous.right;
      if (overlap > Math.min(previous.height, piece.height) * 0.35 && gap < tallest * 1.6 && gap > -tallest * 0.6) {
        group.push(piece);
        continue;
      }
    }
    groups.push([piece]);
  }

  const words: Word[] = [];
  const lines: Line[] = [];
  const range = document.createRange();
  for (const group of groups) {
    const first = words.length;
    const lineIndex = lines.length;
    let open: Word | null = null;
    let previousRight = 0;
    for (const piece of group) {
      if (open && piece.left - previousRight > piece.height * 0.14) open = null;
      for (const match of piece.node.data.matchAll(/\s+|\S+/g)) {
        if (!match[0].trim()) {
          open = null;
          continue;
        }
        const start = match.index;
        const end = start + match[0].length;
        range.setStart(piece.node, start);
        range.setEnd(piece.node, end);
        const rect = range.getBoundingClientRect();
        if (open) {
          open.text += match[0];
          open.x1 = Math.max(open.x1, rect.right - box.left);
          open.endNode = piece.node;
          open.endOffset = end;
        } else {
          open = {
            text: match[0],
            line: lineIndex,
            x0: rect.left - box.left,
            x1: rect.right - box.left,
            startNode: piece.node,
            startOffset: start,
            endNode: piece.node,
            endOffset: end
          };
          words.push(open);
        }
      }
      previousRight = piece.right;
    }
    if (words.length === first) continue;
    // Height comes from the main font on the line, so a superscript doesn't make the bar uneven.
    const tallest = Math.max(...group.map((piece) => piece.height));
    const main = group.filter((piece) => piece.height > tallest * 0.8);
    lines.push({
      first,
      last: words.length - 1,
      x0: words[first].x0,
      x1: words[words.length - 1].x1,
      top: Math.min(...main.map((piece) => piece.top)),
      bottom: Math.max(...main.map((piece) => piece.bottom))
    });
  }
  if (!words.length) return null;

  const page: PageText = { words, lines, width: box.width, height: box.height, layer };
  alignToInk(page, slot.querySelector("canvas"));
  return page;
}

/** Moves word edges to the blank gaps actually printed on the page. */
function alignToInk(page: PageText, source: HTMLCanvasElement | null) {
  if (!source?.width || !source.height) return;
  // 1.5x is enough to find the gaps, and far cheaper to read than the full-resolution canvas.
  const width = Math.round(page.width * 1.5);
  const height = Math.round(page.height * 1.5);
  const scale = width / page.width;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  let data: Uint8ClampedArray;
  try {
    context.drawImage(source, 0, 0, width, height);
    data = context.getImageData(0, 0, width, height).data;
  } catch {
    return; // Keep the text layer's own positions.
  }
  const light = (x: number, y: number) => {
    const at = (y * width + x) * 4;
    return data[at] * 0.3 + data[at + 1] * 0.59 + data[at + 2] * 0.11;
  };

  for (const line of page.lines) {
    const size = line.bottom - line.top;
    const from = Math.max(0, Math.floor((line.x0 - size * 0.4) * scale));
    const to = Math.min(width, Math.ceil((line.x1 + size * 0.4) * scale));
    const top = Math.max(0, Math.round((line.top + size * 0.08) * scale));
    const bottom = Math.min(height, Math.round((line.bottom - size * 0.08) * scale));
    if (to - from < 3 || bottom - top < 3) continue;

    // Paper colour: the brightest value on the line (also right for tinted boxes).
    let paper = 0;
    for (let y = top; y < bottom; y += 2) for (let x = from; x < to; x += 2) paper = Math.max(paper, light(x, y));
    const ink: boolean[] = [];
    for (let x = from; x < to; x += 1) {
      let dark = false;
      for (let y = top; y < bottom && !dark; y += 1) dark = light(x, y) < paper - 45;
      ink.push(dark);
    }
    const firstInk = ink.indexOf(true);
    const lastInk = ink.lastIndexOf(true);
    if (firstInk < 0) continue;

    const gaps: Array<{ start: number; end: number }> = [];
    for (let x = firstInk; x <= lastInk; x += 1) {
      if (ink[x]) continue;
      const start = x;
      while (!ink[x]) x += 1;
      if ((x - start) / scale >= size * 0.13) gaps.push({ start: (from + start) / scale, end: (from + x) / scale });
    }

    const { words } = page;
    const count = line.last - line.first;
    const near = (value: number, target: number) => Math.abs(value - target) < size * 0.7;
    const left = (from + firstInk) / scale;
    const right = (from + lastInk + 1) / scale;
    if (near(left, line.x0)) words[line.first].x0 = left;
    if (near(right, line.x1)) words[line.last].x1 = right;
    for (let index = 0; index < count; index += 1) {
      const before = words[line.first + index];
      const after = words[line.first + index + 1];
      const expected = (before.x1 + after.x0) / 2;
      // Normally there is exactly one gap per space, so they pair up in order.
      let gap = gaps.length === count ? gaps[index] : undefined;
      if (!gap || !near((gap.start + gap.end) / 2, expected)) {
        gap = gaps
          .filter((entry) => near((entry.start + entry.end) / 2, expected))
          .sort((a, b) => Math.abs(a.start + a.end - 2 * expected) - Math.abs(b.start + b.end - 2 * expected))[0];
      }
      if (!gap || gap.start <= before.x0 || gap.end >= after.x1) continue;
      before.x1 = gap.start;
      after.x0 = gap.end;
    }
    line.x0 = words[line.first].x0;
    line.x1 = words[line.last].x1;
  }
}

const distance = (value: number, from: number, to: number) => (value < from ? from - value : value > to ? value - to : 0);
const sharesColumn = (a: Line, b: Line) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0;

/**
 * The word nearest a point, always on the closest line of the column the pointer is in. `near` is
 * the word the drag last reached; it keeps the drag in its column while crossing a gutter.
 */
export function wordAt(page: PageText, x: number, y: number, near?: number): number {
  const { lines, words } = page;
  let best: Line | undefined;
  let bestDy = Infinity;
  for (const line of lines) {
    if (x < line.x0 || x > line.x1) continue;
    const dy = distance(y, line.top, line.bottom);
    const tie = dy === bestDy && best && Math.abs(y - (line.top + line.bottom) / 2) < Math.abs(y - (best.top + best.bottom) / 2);
    if (dy < bestDy || tie) {
      best = line;
      bestDy = dy;
    }
  }
  if (best && bestDy > 0) {
    // Beside a short line (the end of a paragraph): prefer it to the longer line above or below.
    const column = best;
    const beside = lines
      .filter((line) => distance(y, line.top, line.bottom) === 0 && sharesColumn(line, column))
      .sort((a, b) => distance(x, a.x0, a.x1) - distance(x, b.x0, b.x1))[0];
    if (beside) best = beside;
  }
  if (!best) {
    const current = near === undefined ? undefined : lines[words[near].line];
    let bestCost = Infinity;
    for (const line of lines) {
      const cost =
        distance(x, line.x0, line.x1) +
        distance(y, line.top, line.bottom) * 8 +
        (current && !sharesColumn(line, current) ? 80 : 0);
      if (cost < bestCost) {
        bestCost = cost;
        best = line;
      }
    }
  }
  const line = best as Line;
  for (let index = line.first; index < line.last; index += 1) {
    if (x < (words[index].x1 + words[index + 1].x0) / 2) return index;
  }
  return line.last;
}

/** Word range for a double click (the word) or triple click (the line). */
export function clickRange(page: PageText, word: number, clicks: number): [number, number] {
  if (clicks < 3) return [word, word];
  const line = page.lines[page.words[word].line];
  return [line.first, line.last];
}

/** One bar per line, in page fractions, covering words a…b in either order. */
export function wordRects(page: PageText, a: number, b: number): HighlightRect[] {
  const from = Math.min(a, b);
  const to = Math.max(a, b);
  const rects: HighlightRect[] = [];
  for (let index = page.words[from].line; index <= page.words[to].line; index += 1) {
    const line = page.lines[index];
    const x0 = page.words[Math.max(from, line.first)].x0 - 1;
    const x1 = page.words[Math.min(to, line.last)].x1 + 1;
    rects.push({
      x: x0 / page.width,
      y: line.top / page.height,
      w: (x1 - x0) / page.width,
      h: (line.bottom - line.top) / page.height
    });
  }
  return rects;
}

export function wordText(page: PageText, a: number, b: number): string {
  return page.words
    .slice(Math.min(a, b), Math.max(a, b) + 1)
    .map((word) => word.text)
    .join(" ");
}

/** Mirrors the words into the browser's selection so ⌘C copies them. */
export function syncNativeSelection(page: PageText, a: number, b: number) {
  const first = page.words[Math.min(a, b)];
  const last = page.words[Math.max(a, b)];
  if (!first.startNode.isConnected || !last.endNode.isConnected) return;
  window.getSelection()?.setBaseAndExtent(first.startNode, first.startOffset, last.endNode, last.endOffset);
}
