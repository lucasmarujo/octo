import { ACCENT_DEFAULT, ACCENT_PRESETS } from './accent.js';
import { BACK_DOTS, BACK_LIQUID, DEFAULT_LOOK, LOOK_RANGES, SPACE_GLASS, SPACE_SOLID, canvasLook, changeLook } from './canvaslook.js';
import { h } from './dom.js';
import { t } from './i18n.js';
import { choose } from './motion.js';
import { OLD_THEME, saveAccent, shownAccent, shownTheme } from './theme.js';

const SPACES = [[SPACE_GLASS, t('Glass')], [SPACE_SOLID, t('Solid')]];
const BACKS = [[BACK_LIQUID, t('Liquid')], [BACK_DOTS, t('Dots')]];

function slider(name, text, disabled, onChange) {
  const { min, max, step } = LOOK_RANGES[name];
  const input = h('input', {
    class: 'canvas-range',
    type: 'range',
    min: String(min),
    max: String(max),
    step: String(step),
    disabled,
    dataset: { look: name },
    oninput: (event) => onChange(changeLook({ [name]: Number(event.target.value) })),
  });
  input.value = String(canvasLook()[name]);
  return h('label', { class: `canvas-setting${disabled ? ' off' : ''}` }, h('span', null, text), input);
}

function choice(name, text, options, refresh) {
  const value = canvasLook()[name];
  const group = h(
    'div',
    { class: 'segmented', role: 'group', 'aria-label': text },
    options.map(([option, title]) =>
      h('button', { type: 'button', dataset: { look: name, value: option }, 'aria-pressed': String(option === value), onclick: (event) => choose(event.currentTarget, () => refresh(changeLook({ [name]: option }))) }, title),
    ),
  );
  return h('div', { class: 'canvas-setting' }, h('span', null, text), group);
}

function colors(onColor) {
  const locked = shownTheme() === OLD_THEME;
  const accent = shownAccent();
  const swatches = ACCENT_PRESETS.map((color) =>
    h('button', {
      class: 'canvas-swatch',
      type: 'button',
      disabled: locked,
      style: `--swatch:${color}`,
      dataset: { color },
      'aria-pressed': String(color === accent),
      'aria-label': color.toUpperCase(),
      title: color.toUpperCase(),
      onclick: () => onColor(color),
    }),
  );
  const well = h('input', {
    class: 'canvas-swatch canvas-well',
    type: 'color',
    disabled: locked,
    'aria-pressed': String(!ACCENT_PRESETS.includes(accent)),
    'aria-label': t('Custom color'),
    title: t('Custom color'),
    oninput: (event) => onColor(event.target.value, false),
    onchange: (event) => onColor(event.target.value),
  });
  well.value = accent;
  return h('div', { class: 'canvas-setting' }, h('span', null, t('Color')), h('div', { class: 'canvas-swatches' }, swatches, well));
}

export function drawPanel(host, onChange) {
  const redraw = (look) => {
    onChange(look);
    drawPanel(host, onChange);
  };
  const onColor = (hex, whole = true) => {
    saveAccent(hex);
    onChange(canvasLook());
    if (whole) drawPanel(host, onChange);
  };
  const look = canvasLook();
  const solid = look.space !== SPACE_GLASS || look.back !== BACK_LIQUID;
  const dots = look.back !== BACK_LIQUID;
  const reset = () => {
    if (shownTheme() !== OLD_THEME) saveAccent(ACCENT_DEFAULT);
    redraw(changeLook(DEFAULT_LOOK));
  };
  host.replaceChildren(
    h('span', { class: 'canvas-panel-title' }, t('Canvas appearance')),
    colors(onColor),
    choice('space', t('Projects'), SPACES, redraw),
    slider('lens', t('Glass strength'), solid, onChange),
    choice('back', t('Background'), BACKS, redraw),
    slider('force', t('Background strength'), dots, onChange),
    slider('pace', t('Background pace'), dots, onChange),
    slider('flow', t('Line speed'), false, onChange),
    slider('turn', t('Light speed'), false, onChange),
    slider('letter', t('Letter size'), false, onChange),
    slider('glow', t('Glow'), false, onChange),
    h('button', { class: 'button', type: 'button', onclick: reset }, t('Back to default')),
  );
}
