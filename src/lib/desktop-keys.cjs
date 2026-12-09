const { canonical } = require('./key-names.cjs');
const { bindingFor, commandFor, directions, isTabCommand } = require('./workspace-keys.cjs');

const defaultCombos = [
  ...Array.from({ length: 9 }, (_, index) => [`ctrl/${index + 1}`, `alt/${index + 1}`]).flat(),
  'ctrl/f', 'ctrl/shift/b', 'ctrl/shift/e', 'ctrl/shift/f',
  ...['ctrl', 'alt'].flatMap(modifier => directions.map(direction => `${modifier}/shift/${direction}`)),
];
const paneActions = new Set([
  'cycle-files', 'toggle-files', 'toggle-terminal', 'toggle-maximized-terminal', 'toggle-focus-area',
  'focus-files', 'focus-editor', 'focus-terminal',
]);
const rawCombos = new Set(['ctrl/l', 'ctrl/y', 'ctrl/z']);
const acceleratorNames = {
  ctrl: ['Control', 'Ctrl'], alt: ['Alt', 'Alt'], shift: ['Shift', 'Shift'], meta: ['Super', 'Meta'],
  up: ['Up', 'Up'], down: ['Down', 'Down'], left: ['Left', 'Left'], right: ['Right', 'Right'],
  pageup: ['Page_Up', 'PgUp'], pagedown: ['Page_Down', 'PgDown'],
  enter: ['Return', 'Return'], escape: ['Escape', 'Esc'], backspace: ['BackSpace', 'Backspace'],
  home: ['Home', 'Home'], end: ['End', 'End'], insert: ['Insert', 'Ins'], delete: ['Delete', 'Del'],
  tab: ['Tab', 'Tab'], space: ['space', 'Space'],
  slash: ['slash', '/'], backslash: ['backslash', '\\'], backtick: ['grave', '`'],
  bracketleft: ['bracketleft', '['], bracketright: ['bracketright', ']'],
  comma: ['comma', ','], period: ['period', '.'], minus: ['minus', '-'], equal: ['equal', '='],
  plus: ['plus', '+'], semicolon: ['semicolon', ';'], quote: ['apostrophe', "'"],
};

function desktopCombos(config) {
  const configured = config.values.desktop_keys;
  if (configured === undefined) return defaultCombos;
  const combos = new Set();
  for (const value of configured.split(/[\s,]+/).filter(Boolean)) {
    try {
      const combo = canonical(value.replaceAll('+', '/'));
      if (/^(?:ctrl|alt|meta)\//.test(combo) && !rawCombos.has(combo)) combos.add(combo);
    } catch {}
  }
  return combos;
}

function desktopKeys(config) {
  return [...desktopCombos(config)].flatMap(combo => {
    const parts = combo.split('/'), key = parts.pop();
    const names = acceleratorNames[key] || (/^[a-z0-9]$|^f(?:[1-9]|[12][0-9]|3[0-5])$/.test(key)
      ? [/^f\d+$/.test(key) ? key.toUpperCase() : key, key.toUpperCase()] : null);
    if (!names) return [];
    const binding = bindingFor(config, combo, '');
    const action = binding?.kind === 'panel' ? binding.command : commandFor(binding, '');
    if (binding?.kind !== 'panel' && !isTabCommand(action) && !paneActions.has(action)) return [];
    const gtk = parts.map(modifier => `<${acceleratorNames[modifier][0]}>`).join('') + names[0];
    const qt = [...parts.map(modifier => acceleratorNames[modifier][1]), names[1]].join('+');
    return [{ combo, action, gtk, qt }];
  });
}

module.exports = { desktopKeys };
