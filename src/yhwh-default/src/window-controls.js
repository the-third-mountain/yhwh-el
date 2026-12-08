import './window-controls.css';

export function mountWindowControls(bridge, maximized, quit, notice) {
  document.body.classList.add('custom-window-frame');
  const controls = document.createElement('div');
  controls.className = 'window-controls';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Window controls');
  function addButton(label, glyph, run) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = glyph;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.onclick = () => Promise.resolve().then(run).catch(error => notice(error.message));
    controls.append(button);
    return button;
  }
  addButton('Minimize window', '−', () => bridge.desktopWindow('minimize'));
  const maximize = addButton('Maximize window', '□', () => bridge.desktopWindow('maximize'));
  const close = addButton('Close window', '×', quit);
  close.className = 'window-close';
  const updateMaximized = value => {
    const label = value ? 'Restore window' : 'Maximize window';
    maximize.textContent = value ? '❐' : '□';
    maximize.title = label;
    maximize.setAttribute('aria-label', label);
  };
  updateMaximized(maximized);
  bridge.onWindowMaximized(updateMaximized);
  document.querySelector('.titlebar-end').append(controls);
}
