import { h, svg } from './dom.js';
import { t } from './i18n.js';
import { ICON_CHECK, ICON_CLOSE, ICON_LOCK, ICON_MIC } from './icons.js';
import { BARS, barHeights, pushLevel } from './transcribe.js';

const PHASES = ['loading', 'ready', 'listening', 'transcribing', 'stopped'];

export const SILENT = { phase: 'stopped', latched: false, levels: [] };

export const dictating = (voice) => voice.phase === 'listening' || voice.phase === 'transcribing';

export function voiceAt(voice, phase, latched = false) {
  if (!PHASES.includes(phase)) return voice;
  return { phase, latched: phase === 'listening' && latched === true, levels: phase === 'listening' ? voice.levels : [] };
}

export function voiceAfter(voice, message) {
  if (typeof message.level === 'number') return voice.phase === 'listening' ? { ...voice, levels: pushLevel(voice.levels, message.level) } : voice;
  if (message.error) return dictating(voice) ? voiceAt(voice, 'ready') : voice;
  return typeof message.status === 'string' ? voiceAt(voice, message.status, message.latched) : voice;
}

export const voiceSignature = (voice) => [voice.phase, voice.latched];

export function paintBars(root, levels) {
  const heights = barHeights(levels);
  root.querySelectorAll('.island-voice .pill-bars i').forEach((bar, index) => {
    bar.style.transform = `scaleY(${heights[index]})`;
  });
}

function button(kind, icon, label, run) {
  return h('button', {
    class: `pill-button ${kind}`, type: 'button', tabindex: '-1', title: label, 'aria-label': label,
    onpointerdown: (event) => {
      event.preventDefault();
      event.stopPropagation();
    },
    onclick: run,
  }, svg(icon));
}

export function voiceCluster(voice, { cancel, send }) {
  const listening = voice.phase === 'listening';
  const text = listening ? t('Listening…') : t('Transcribing…');
  return h('span', { class: 'island-voice', dataset: { state: voice.phase }, title: voice.latched ? t('Locked: tap the shortcut again to send') : text },
    voice.latched ? h('span', { class: 'island-voice-lock' }, svg(ICON_LOCK)) : null,
    listening
      ? h('span', { class: 'pill-bars', 'aria-hidden': 'true' }, barHeights(voice.levels).slice(0, BARS).map((height) => h('i', { style: `transform:scaleY(${height})` })))
      : h('span', { class: 'octo-mark pill-mark', 'aria-hidden': 'true' }),
    h('span', { class: 'pill-text' }, text),
    button('pill-cancel', ICON_CLOSE, t('Cancel'), cancel),
    listening ? button('pill-send', ICON_CHECK, t('Send'), send) : null,
  );
}

export function voiceMic(voice) {
  if (voice.phase === 'stopped') return null;
  return h('span', { class: 'island-mic', dataset: { state: voice.phase }, title: voice.phase === 'loading' ? t('Loading…') : t('Transcription is on') }, svg(ICON_MIC));
}

export function voiceStart(voice, start) {
  if (voice.phase === 'stopped') return null;
  const loading = voice.phase === 'loading';
  const label = loading ? t('Loading…') : t('Dictate');
  return h('button', {
    class: 'island-mic', type: 'button', disabled: loading, dataset: { state: voice.phase }, title: label, 'aria-label': label,
    onpointerdown: (event) => {
      event.preventDefault();
      event.stopPropagation();
    },
    onclick: start,
  }, svg(ICON_MIC));
}
