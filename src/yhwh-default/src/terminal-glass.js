export function createTerminalGlass(root, focus) {
  const viewport = root.querySelector('.terminal-glass-viewport');
  const projection = root.querySelector('.terminal-glass-projection');
  let mounted, normalFontSize, normalGrid, mirrored, frame;
  let cursorPosition;
  const largeFontSize = () => Math.max(parseFloat(getComputedStyle(root).fontSize), normalFontSize * 1.6);

  function paint() {
    frame = undefined;
    const source = mirrored?.terminal.element;
    if (!source) return;
    // The DOM renderer scopes its styles to the source terminal's owner class.
    // Reuse those rules, including ANSI colors, for the visible cells.
    const classes = [...source.classList].filter(name => name.startsWith('xterm-dom-renderer-owner-') || name === 'focus');
    projection.className = ['terminal-glass-projection', ...classes].join(' ');
    const screen = source.querySelector('.xterm-screen');
    if (!screen) return;
    projection.style.zoom = largeFontSize() / mirrored.terminal.options.fontSize;
    const content = screen.cloneNode(false);
    for (const node of screen.querySelectorAll(':scope > .xterm-rows, :scope > .xterm-selection')) {
      content.append(node.cloneNode(true));
    }
    projection.replaceChildren(content);

    const { cursorX, cursorY, viewportY } = mirrored.terminal.buffer.active;
    const position = `${cursorX}:${cursorY}:${viewportY}:${viewport.clientWidth}:${viewport.clientHeight}:${projection.style.zoom}`;
    if (cursorPosition !== position) {
      cursorPosition = position;
      content.querySelector('.xterm-cursor')?.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
    }
  }

  const queuePaint = () => { frame ??= requestAnimationFrame(paint); };
  const observer = new MutationObserver(queuePaint);
  viewport.addEventListener('click', focus);
  viewport.addEventListener('wheel', event => {
    if (!mirrored || event.ctrlKey || event.shiftKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    if (event.deltaY < 0 ? viewport.scrollTop > 0 : viewport.scrollTop + viewport.clientHeight < viewport.scrollHeight - 1) return;
    event.preventDefault();
    const { terminal } = mirrored;
    const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? Math.abs(event.deltaY) : Math.abs(event.deltaY) / parseFloat(getComputedStyle(root).fontSize);
    terminal.scrollLines(Math.sign(event.deltaY) * Math.max(1, Math.round(lines)));
  }, { passive: false });

  function render(session, { enabled, dockVisible, centerWidth, fontSize }) {
    root.hidden = !enabled;
    if (!enabled) {
      root.removeAttribute('data-typing');
      root.removeAttribute('data-mist');
    }
    root.style.setProperty('--center-terminal-width', `${centerWidth}px`);
    const inGlass = enabled && !dockVisible ? session : undefined;
    if (mounted && mounted !== inGlass) {
      const previous = mounted;
      mounted = undefined;
      if (previous.element.isConnected && previous.container.isConnected) {
        const focused = previous.element.contains(document.activeElement);
        previous.terminal.options.fontSize = normalFontSize;
        previous.container.append(previous.element);
        if (!previous.element.getClientRects().length) previous.terminal.resize(normalGrid.cols, normalGrid.rows);
        else if (focused) previous.terminal.focus();
      } else previous.element.remove();
    }
    normalFontSize = fontSize;
    if (inGlass) {
      if (mounted !== inGlass) {
        const focused = inGlass.element.contains(document.activeElement);
        const { cols, rows } = inGlass.terminal;
        normalGrid = { cols, rows };
        mounted = inGlass;
        root.append(inGlass.element);
        if (focused) inGlass.terminal.focus();
      }
      inGlass.terminal.options.fontSize = largeFontSize();
    }

    const next = enabled && dockVisible ? session : undefined;
    viewport.hidden = !next;
    if (mirrored !== next) {
      observer.disconnect();
      mirrored = next;
      cursorPosition = undefined;
      viewport.scrollTo(0, 0);
      projection.replaceChildren();
      if (mirrored?.terminal.element) observer.observe(mirrored.terminal.element, { attributes: true, childList: true, subtree: true });
    }
    if (next) queuePaint();
  }

  function onInput(session, data, settings) {
    if (root.hidden || (session !== mounted && session !== mirrored) || root.hasAttribute('data-typing')) return;
    const text = data.startsWith('\x1b[200~') ? data.slice(6, -6) : data;
    const first = text.charCodeAt(0);
    if (!text || first < 32 || (first >= 127 && first <= 159)) return;
    root.setAttribute('data-typing', '');
    if (!document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches
        && settings.spatial_effects !== 'false' && !['0', 'false'].includes(settings.motion)) {
      root.setAttribute('data-mist', '');
    }
  }

  return { render, onInput, owns: session => mounted === session && Boolean(session) };
}
