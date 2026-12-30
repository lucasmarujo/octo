export const LANE_COLORS = 6;
export const LANE_WIDTH = 11;
export const ROW_HEIGHT = 24;
export const MAX_LANES = 9;
const DOT = 3.5;
const MIDDLE = ROW_HEIGHT / 2;

export function graphRows(commits) {
  let lanes = [];
  let used = 0;
  const paint = () => used++ % LANE_COLORS;
  return commits.map((commit) => {
    const found = lanes.findIndex((lane) => lane.hash === commit.hash);
    const column = found < 0 ? lanes.length : found;
    const color = found < 0 ? paint() : lanes[found].color;
    const below = [];
    const links = [];
    const [first, ...merged] = commit.parents;
    lanes.forEach((lane, from) => {
      if (lane.hash !== commit.hash) {
        links.push({ kind: 'pass', from, to: below.length, color: lane.color });
        below.push(lane);
        return;
      }
      links.push({ kind: 'in', from, to: column, color: lane.color });
      if (from === column && first) {
        links.push({ kind: 'out', from: column, to: below.length, color });
        below.push({ hash: first, color });
      }
    });
    if (found < 0 && first) {
      links.push({ kind: 'out', from: column, to: below.length, color });
      below.push({ hash: first, color });
    }
    for (const parent of merged) {
      let to = below.findIndex((lane) => lane.hash === parent);
      if (to < 0) to = below.push({ hash: parent, color: paint() }) - 1;
      links.push({ kind: 'out', from: column, to, color: below[to].color });
    }
    const width = Math.max(lanes.length, below.length, column + 1);
    lanes = below;
    return { column, color, links, width, merge: merged.length > 0 };
  });
}

const x = (lane) => LANE_WIDTH / 2 + lane * LANE_WIDTH;

function curve(from, top, to, bottom) {
  if (from === to) return `M${x(from)} ${top}V${bottom}`;
  const half = (top + bottom) / 2;
  return `M${x(from)} ${top}C${x(from)} ${half} ${x(to)} ${half} ${x(to)} ${bottom}`;
}

const SPANS = { pass: [0, ROW_HEIGHT], in: [0, MIDDLE], out: [MIDDLE, ROW_HEIGHT] };

export function rowSvg(row, lanes, head) {
  const width = Math.min(lanes, MAX_LANES) * LANE_WIDTH;
  const paths = row.links.map((link) => {
    const [top, bottom] = SPANS[link.kind];
    return `<path class="lane-${link.color}" d="${curve(link.from, top, link.to, bottom)}"/>`;
  });
  const dot = `<circle class="lane-${row.color}${row.merge ? ' merge' : ''}${head ? ' head' : ''}" cx="${x(row.column)}" cy="${MIDDLE}" r="${head ? DOT + 1 : DOT}"/>`;
  return `<svg width="${width}" height="${ROW_HEIGHT}" viewBox="0 0 ${width} ${ROW_HEIGHT}" fill="none" aria-hidden="true">${paths.join('')}${dot}</svg>`;
}

export const lanesOf = (rows) => rows.reduce((most, row) => Math.max(most, row.width), 1);
