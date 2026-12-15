(() => {
  const CHOICES = ['gray', 'octo', 'light', 'old', 'system'];
  const DEFAULT = 'gray';
  const root = document.documentElement;
  try {
    const chosen = window.localStorage.getItem('orkai.theme');
    const choice = CHOICES.includes(chosen) ? chosen : DEFAULT;
    const light = window.matchMedia('(prefers-color-scheme: light)').matches;
    root.dataset.theme = choice === 'system' ? (light ? 'light' : DEFAULT) : choice;
    root.toggleAttribute('data-kai', window.localStorage.getItem('octo.kai') === 'on');
  } catch (err) {
    root.dataset.theme = DEFAULT;
  }
})();
