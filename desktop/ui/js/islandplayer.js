import { h, svg } from './dom.js';
import { t } from './i18n.js';
import { ICON_CHEVRON_DOWN, ICON_EQUALIZER, ICON_GLOBE, ICON_VOLUME_DOWN, ICON_MUSIC, ICON_PAUSE, ICON_PLAY_SOLID, ICON_VOLUME_UP, ICON_SKIP_BACK, ICON_SKIP_FORWARD, ICON_VOLUME, playerIcon } from './icons.js';
import { clock, trackAt } from './islandview.js';

export const VOLUME_STEP = 5;

const playing = (source) => source.playback === 'playing';

export function equalizer(source) {
  return h('span', { class: 'island-eq', dataset: { playing: String(playing(source)) }, 'aria-hidden': 'true' }, svg(ICON_EQUALIZER));
}

export function cover(art, size) {
  return h('span', { class: `island-art ${size}` }, art ? h('img', { src: art, alt: '' }) : svg(ICON_MUSIC));
}

export function sourceIcon(source) {
  const brand = playerIcon(source.site) || playerIcon(source.app);
  if (brand) return h('span', { class: 'island-source-icon brand' }, svg(brand));
  return h('span', { class: `island-source-icon${source.browser ? ' browser' : ''}` }, svg(source.browser ? ICON_GLOBE : ICON_MUSIC));
}

const titleOf = (source) => source.title || source.app;
const nameOf = (source) => source.site || source.app;

export function sourceLabel(source) {
  return source.browser ? `${source.app} · ${titleOf(source)}` : `${t('App')} · ${titleOf(source)}`;
}

function button(label, icon, enabled, onclick, extra = '') {
  return h('button', { class: `island-control${extra}`, type: 'button', title: label, 'aria-label': label, disabled: !enabled, onclick }, svg(icon));
}

function controls(source, press, big) {
  const on = playing(source);
  const toggle = on ? t('Pause') : t('Play');
  return h(
    'span',
    { class: `island-controls${big ? ' big' : ''}` },
    button(t('Previous track'), ICON_SKIP_BACK, source.can.previous, () => press('previous')),
    button(toggle, on ? ICON_PAUSE : ICON_PLAY_SOLID, on ? source.can.pause : source.can.play, () => press('toggle'), big ? ' island-toggle' : ''),
    button(t('Next track'), ICON_SKIP_FORWARD, source.can.next, () => press('next')),
  );
}

export function trackPill(source, art) {
  return h('span', { class: 'island-track', title: [titleOf(source), source.artist].filter(Boolean).join(' · ') }, cover(art, 'tiny'), h('span', { class: 'island-track-title' }, titleOf(source)), equalizer(source));
}

export function miniPlayer(source, art, act, onOpen) {
  return h(
    'div',
    { class: 'island-mini' },
    h('button', { class: 'island-mini-track', type: 'button', onclick: onOpen, title: t('Open the player') }, cover(art, 'small'), h('span', { class: 'island-mini-text' }, h('span', { class: 'island-mini-title' }, titleOf(source)), h('span', { class: 'island-mini-artist' }, source.artist || nameOf(source)))),
    controls(source, act, false),
  );
}

function seekBar(source, sampledAt, now, onSeek) {
  const at = trackAt(source, sampledAt, now);
  const end = source.durationMs || 0;
  const range = h('input', { class: 'island-range island-seek', type: 'range', min: '0', max: String(end), step: '1000', value: String(at || 0), disabled: !source.can.seek || !end, 'aria-label': t('Position in the track') });
  range.style.setProperty('--fill', `${end ? ((at || 0) / end) * 100 : 0}%`);
  range.addEventListener('input', () => {
    range.dataset.dragging = '1';
    range.style.setProperty('--fill', `${end ? (Number(range.value) / end) * 100 : 0}%`);
    range.closest('.island-player').querySelector('[data-clock="at"]').textContent = clock(Number(range.value));
  });
  range.addEventListener('change', () => {
    delete range.dataset.dragging;
    onSeek(Number(range.value));
  });
  return h(
    'div',
    { class: 'island-seek-row' },
    range,
    h('span', { class: 'island-clocks' }, h('span', { dataset: { clock: 'at' } }, at === null ? '' : clock(at)), h('span', null, end ? clock(end) : '')),
  );
}

function volumeRow(source, onVolume) {
  const level = source.volume ?? 0;
  const enabled = source.can.volume;
  const note = source.browser ? t('The volume applies to every {app} tab', { app: source.app }) : t('Volume');
  const range = h('input', { class: 'island-range island-volume', type: 'range', min: '0', max: '100', step: '1', value: String(level), disabled: !enabled, 'aria-label': t('Volume') });
  range.style.setProperty('--fill', `${level}%`);
  const percent = h('span', { class: 'island-volume-pct' }, enabled ? `${level}%` : '–');
  range.addEventListener('input', () => {
    range.style.setProperty('--fill', `${range.value}%`);
    percent.textContent = `${range.value}%`;
  });
  range.addEventListener('change', () => onVolume({ kind: 'to', value: Number(range.value) }));
  return h(
    'div',
    { class: 'island-volume-row', title: note },
    h('span', { class: 'island-volume-icon' }, svg(ICON_VOLUME)),
    source.browser ? h('span', { class: 'island-volume-app' }, source.app) : null,
    button(t('Lower the volume'), ICON_VOLUME_DOWN, enabled, () => onVolume({ kind: 'by', value: -VOLUME_STEP })),
    range,
    button(t('Raise the volume'), ICON_VOLUME_UP, enabled, () => onVolume({ kind: 'by', value: VOLUME_STEP })),
    percent,
  );
}

export function player(source, art, sampledAt, now, { act, seek, volume }) {
  const album = source.browser ? '' : source.album;
  return h(
    'div',
    { class: 'island-player' },
    h(
      'div',
      { class: 'island-now' },
      cover(art, 'large'),
      h('span', { class: 'island-now-text' }, h('span', { class: 'island-now-title' }, titleOf(source)), h('span', { class: 'island-now-artist' }, source.artist || source.app), album ? h('span', { class: 'island-now-album' }, album) : null),
      equalizer(source),
    ),
    seekBar(source, sampledAt, now, seek),
    controls(source, act, true),
    volumeRow(source, volume),
  );
}

export function sourcePicker(source, onOpen) {
  return h('button', { class: 'island-picker', type: 'button', onclick: onOpen, title: t('Choose the player') }, sourceIcon(source), h('span', { class: 'island-picker-name' }, nameOf(source)), svg(ICON_CHEVRON_DOWN));
}

function sourceRow(source, onPick) {
  const state = playing(source) ? t('Playing') : t('Paused');
  return h(
    'button',
    { class: `island-source${source.selected ? ' selected' : ''}`, type: 'button', onclick: () => onPick(source.id), 'aria-pressed': String(source.selected) },
    sourceIcon(source),
    h('span', { class: 'island-source-text' }, h('span', { class: 'island-source-name' }, nameOf(source)), h('span', { class: 'island-source-sub' }, sourceLabel(source))),
    source.selected ? h('span', { class: 'island-source-mark', title: t('Controlled by the island') }, equalizer(source)) : h('span', { class: 'island-source-state' }, state),
  );
}

export function sourceList(status, onPick) {
  return status.sources.length ? status.sources.map((source) => sourceRow(source, onPick)) : [h('span', { class: 'island-empty' }, t('Nothing is playing'))];
}

export function tickPlayer(host, source, sampledAt, now) {
  const range = host.querySelector('.island-seek');
  if (!range || range.dataset.dragging || !source) return;
  const at = trackAt(source, sampledAt, now);
  if (at === null) return;
  range.value = String(at);
  range.style.setProperty('--fill', `${source.durationMs ? (at / source.durationMs) * 100 : 0}%`);
  const label = host.querySelector('[data-clock="at"]');
  if (label) label.textContent = clock(at);
}
