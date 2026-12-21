/** @typedef {'letter' | 'a4'} PaperSize */
/** @typedef {'portrait' | 'landscape'} Orientation */

export const PAPER_POINTS = {
  letter: { portrait: [612, 792], landscape: [792, 612] },
  a4: { portrait: [595.28, 841.89], landscape: [841.89, 595.28] },
};

/**
 * @param {PaperSize} paper
 * @param {Orientation} orientation
 * @returns {[number, number]}
 */
export function pageSize(paper, orientation) {
  const size = PAPER_POINTS[paper][orientation];
  return [size[0], size[1]];
}

/**
 * @param {PaperSize} paper
 * @param {Orientation} orientation
 */
export function pageCssSize(paper, orientation) {
  if (paper === 'a4') {
    return orientation === 'landscape'
      ? { width: '297mm', height: '210mm' }
      : { width: '210mm', height: '297mm' };
  }
  return orientation === 'landscape'
    ? { width: '11in', height: '8.5in' }
    : { width: '8.5in', height: '11in' };
}
