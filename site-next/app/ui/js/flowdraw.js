import { h, svg } from './dom.js';
import { BLOCK_HEIGHT, BLOCK_WIDTH, drawing } from './flows.js';

export function flowCanvas({ plan, loops = null, start, block }) {
  const { start: origin, at, lines, labels, shift, width, height } = drawing(plan, loops);
  const paths = lines.map((line) => `<path class="flow-line ${line.tone}" d="${line.path}" fill="none"/>${line.arrow ? `<path class="flow-line arrow" d="${line.arrow}" fill="none"/>` : ''}`).join('');
  const canvas = h(
    'div',
    { class: 'flow-canvas', style: `width:${width}px;height:${height}px` },
    svg(`<svg width="${width}" height="${height}" viewBox="${-shift.x} ${-shift.y} ${width} ${height}" aria-hidden="true">${paths}</svg>`),
  );
  const put = (node, spot) => {
    node.style.cssText = `left:${spot.x + shift.x}px;top:${spot.y + shift.y}px;width:${BLOCK_WIDTH}px;height:${BLOCK_HEIGHT}px`;
    canvas.append(node);
  };
  put(start(), origin);
  for (const one of plan.blocks) put(block(one), at.get(one.id));
  for (const label of labels) {
    canvas.append(
      h(
        'div',
        { class: `flow-label ${label.kind}${label.used ? ' used' : ''}`, style: `left:${label.left + shift.x}px;top:${label.top + shift.y}px` },
        h('strong', null, label.title),
        label.text ? h('span', null, label.text) : null,
      ),
    );
  }
  return canvas;
}
