const panes = '#files, #document, #terminal-panel, #inbox-view, #margin-box, .workspace-focus-view, .plugin-panel';
const sections = 'header, footer, nav, section, form, [aria-label], #documents, #terminals, #terminal-initial, #terminal-eternal, #eternal-sessions, .file-filter, .chat-layout, .chat-thread';
const names = {
  header: 'Toolbar', footer: 'Footer', documents: 'Document content', terminals: 'Shell',
  'terminal-initial': 'Initial', 'terminal-eternal': 'Eternal', 'eternal-sessions': 'Conversation',
  'file-filter': 'File filter', 'chat-layout': 'Conversation layout', 'chat-thread': 'Conversation',
};
const optionalPanes = [
  { id: 'files', label: 'Files', setting: 'file_manager', show: 'focus-files', toggle: 'toggle-files' },
  { id: 'terminal-panel', label: 'Terminal', setting: 'terminal', show: 'focus-terminal', toggle: 'toggle-terminal' },
];
const paneCommands = {
  files: ['open-directory', 'open-file', 'parent', 'files-back', 'forward', 'toggle-hidden'],
  document: ['new-file', 'save', 'save-as', 'choose-view-mode'],
  'terminal-panel': ['eternal', 'terminal-copy', 'terminal-paste', 'terminal-bottom'],
};
const directions = {
  ArrowLeft: ['left', 'right', 'top', 'bottom'],
  ArrowRight: ['right', 'left', 'top', 'bottom'],
  ArrowUp: ['top', 'bottom', 'left', 'right'],
  ArrowDown: ['bottom', 'top', 'left', 'right'],
};
const dividerCommands = {
  ArrowLeft: 'files-shrink', ArrowRight: 'files-grow',
  ArrowUp: 'terminal-grow', ArrowDown: 'terminal-shrink',
};
const guide = 'Tab or arrows move · Ctrl/Alt+arrows resize · Ctrl+Enter enters · Backspace goes up · Enter/Space focuses · Esc exits · ? keys · / commands · @ ask · Delete hides · + shows';

function label(element) {
  if (element.id === 'files') return 'Files';
  if (element.id === 'terminal-panel') return element.querySelector('select')?.selectedOptions[0]?.textContent || 'Terminal';
  return element.getAttribute('aria-label') || element.dataset.panel || names[element.id]
    || names[element.classList[0]] || names[element.localName] || 'Workspace section';
}

function element(tag, content) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  return node;
}

function visible(node) {
  return node?.checkVisibility({ visibilityProperty: true }) && node.getBoundingClientRect().width > 0
    && node.getBoundingClientRect().height > 0;
}

function neighbor(selection, candidates, direction) {
  const [edge, opposite, start, end] = directions[direction];
  const sign = ['left', 'top'].includes(edge) ? -1 : 1;
  const from = selection.getBoundingClientRect();
  let closest, best = Infinity;
  for (const candidate of candidates) {
    if (candidate === selection) continue;
    const to = candidate.getBoundingClientRect();
    const distance = sign * (to[opposite] - from[edge]);
    if (distance < -2) continue;
    const gap = Math.max(0, to[start] - from[end], from[start] - to[end]);
    const offset = Math.abs(to[start] + to[end] - from[start] - from[end]);
    const score = distance + 2 * gap + offset / 100;
    if (score < best) { best = score; closest = candidate; }
  }
  return closest;
}

export default function installHighlightMode(app) {
  const host = () => window.YHWH;
  const call = (...args) => window.yhwh.call(...args);
  const workspace = document.querySelector('#workspace');
  const status = element('span');
  status.id = 'highlight-mode-status';
  status.setAttribute('role', 'status');
  status.tabIndex = -1;
  status.hidden = true;
  document.querySelector('.statusbar').prepend(status);
  const dialog = element('dialog');
  dialog.className = 'highlight-mode-dialog';
  dialog.setAttribute('aria-labelledby', 'highlight-mode-title');
  document.body.append(dialog);
  const removeCSS = app.injectCSS(`
    .highlight-mode-selected { outline: 1px solid var(--text-accent, currentColor); outline-offset: -1px; }
    #highlight-mode-status { color: var(--text-accent, currentColor); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #highlight-mode-status:focus { outline: none; }
    .highlight-mode-dialog { width: min(520px, 90vw); max-height: 80vh; color: var(--text); background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 20px; }
    .highlight-mode-dialog::backdrop { background: #0007; }
    .highlight-mode-dialog h2 { margin-top: 0; }
    .highlight-mode-dialog textarea { display: block; width: 100%; resize: vertical; margin: 8px 0; }
    .highlight-mode-dialog > button { margin-top: 12px; }
  `);
  let selection, previousFocus;
  const scope = [];
  let saving = false;

  function candidates() {
    while (scope.length && !visible(scope.at(-1))) scope.pop();
    const parent = scope.at(-1);
    return (parent ? Array.from(parent.children).filter(child => child.matches(sections))
      : Array.from(workspace.querySelectorAll(panes))).filter(visible);
  }

  function highlight(target) {
    if (!target) return;
    selection?.classList.remove('highlight-mode-selected');
    selection = target;
    selection.classList.add('highlight-mode-selected');
    status.hidden = false;
    status.textContent = `Highlight · ${[...scope, target].map(label).join(' / ')} · ? keys`;
  }

  function stop(focus) {
    if (!selection) return;
    selection.classList.remove('highlight-mode-selected');
    selection = undefined;
    scope.length = 0;
    status.hidden = true;
    if (visible(focus)) focus.focus({ preventScroll: true });
    previousFocus = undefined;
  }

  function toggle() {
    if (selection) return stop(previousFocus);
    if (document.querySelector('dialog[open]')) return;
    const choices = candidates();
    previousFocus = document.activeElement;
    const current = choices.find(node => node.contains(previousFocus));
    const last = host()?.active()?.focusPath?.[0];
    highlight(current || choices.find(node => node.id === last || last === 'terminal' && node.id === 'terminal-panel') || choices[0]);
    if (selection) status.focus({ preventScroll: true });
  }

  function focusSelection() {
    if (selection.contains(previousFocus)) return stop(previousFocus);
    const targets = ['#file-list', '.xterm-helper-textarea', '.cm-content', '.reading-view', 'textarea', 'input', '[tabindex]', 'button'];
    const focus = targets.map(selector => [...selection.querySelectorAll(selector)].find(visible)).find(Boolean) || selection;
    if (focus.tabIndex < 0 && !focus.hasAttribute('tabindex')) focus.tabIndex = -1;
    stop(focus);
  }

  function resize(direction) {
    const pane = scope[0] || selection;
    const files = document.querySelector('#files');
    const terminal = document.querySelector('#terminal-panel');
    const center = document.querySelector('#reading-stack').contains(pane);
    const bottom = !terminal.dataset.area || terminal.dataset.area === 'bottom';
    if (['ArrowLeft', 'ArrowRight'].includes(direction)) {
      if (visible(files) && (pane === files || center || pane === terminal && bottom)) host().run(dividerCommands[direction]);
    } else if (bottom && visible(terminal) && (center || pane === terminal)) host().run(dividerCommands[direction]);
  }

  function panel(title) {
    const heading = element('h2', title);
    heading.id = 'highlight-mode-title';
    const content = element('div');
    const close = button('Close', () => dialog.close());
    dialog.replaceChildren(heading, content, close);
    dialog.showModal();
    return content;
  }

  function button(title, action) {
    const control = element('button', title);
    control.type = 'button';
    control.onclick = () => { Promise.resolve().then(action).catch(error => app.notice(error.message)); };
    return control;
  }

  function contextualCommands(target) {
    const pane = scope[0] || target;
    const controls = [...target.querySelectorAll('[data-command]')].filter(visible).map(node => node.dataset.command);
    const ids = new Set([...(pane === target ? paneCommands[pane.id] || [] : []), ...controls]);
    return [...ids].map(id => host().commands.get(id)).filter(Boolean);
  }

  function contextPanel(help) {
    const commands = contextualCommands(selection);
    const content = panel(`${label(selection)} · ${help ? 'Keys' : 'Commands'}`);
    if (help) {
      content.append(element('p', guide));
      const pane = scope[0] || selection;
      const context = { files: 'files', 'terminal-panel': 'terminal', document: 'editor' }[pane.id];
      const ids = new Set(commands.map(command => command.id));
      const list = element('ul');
      for (const entry of host().active().config.keys?.bindings || []) {
        let binding = entry;
        while (binding?.when && binding.when !== context) binding = binding.inherited;
        if (!binding || binding.kind === 'disabled' || !(binding.when || ids.has(binding.command))) continue;
        const name = host().commands.get(binding.command)?.name || binding.command || binding.kind;
        list.append(element('li', `${binding.combo} · ${name}`));
      }
      if (list.childElementCount) content.append(list);
      content.append(button('Edit hotkeys', () => { dialog.close(); stop(); return host().run('hotkeys'); }));
      return;
    }
    content.className = 'menu-list';
    for (const command of commands) content.append(button(command.name, () => {
      dialog.close();
      stop();
      return host().run(command.id);
    }));
    if (!commands.length) content.textContent = 'No commands for this section yet.';
  }

  function ask() {
    const part = [...scope, selection].map(label).join(' / ');
    const content = panel(`Ask about ${part}`);
    const input = element('textarea');
    input.setAttribute('aria-label', 'Message for Eternal');
    input.placeholder = 'What should change?';
    input.rows = 3;
    content.append(input, button(app.showEternal ? 'Ask in Eternal' : 'Copy draft and open Eternal', async () => {
      if (!input.value.trim()) return input.focus();
      const draft = `In the running YHWH Electron app, I highlighted ${part}. ${input.value.trim()}`;
      if (!app.showEternal) await navigator.clipboard.writeText(draft);
      dialog.close();
      stop();
      if (app.showEternal) return app.showEternal(draft);
      await host().newTab(host().active().cwd);
      await host().run('eternal');
      app.notice('Draft copied. Ctrl+Shift+V pastes it into Eternal.');
    }));
    input.focus();
  }

  async function settingsFile() {
    const directory = host().active().config.userDirectory;
    const folder = `${directory}/etc/settings.d`;
    const filename = `${folder}/rc`;
    // This is the app's existing root-scope settings file, which Bash sources.
    for (const name of [directory, `${directory}/etc`, folder, filename]) {
      try { await call('file:create', name, name !== filename); }
      catch (error) { if (!/\bEEXIST\b/.test(error.message)) throw error; }
    }
    return filename;
  }

  async function setShown(pane, shown) {
    if (saving) return;
    const tab = host().active();
    saving = true;
    try {
      const filename = await settingsFile();
      const file = await app.files.read(filename);
      const { content, modified, newline = '\n' } = file;
      const marker = ' # highlight mode';
      const line = `${pane.setting}=${shown}${marker}`;
      const lines = content.split(newline);
      const index = lines.findLastIndex(value => value.startsWith(`${pane.setting}=`) && value.endsWith(marker));
      if (index >= 0) lines[index] = line;
      const next = index >= 0 ? lines.join(newline)
        : `${content}${content && !content.endsWith(newline) ? newline : ''}${line}${newline}`;
      if (next !== content) await app.files.save(filename, next, modified);
      await call('config:reload');
      if (host().active() !== tab) return;
      if (shown) await host().run(pane.show);
      else if (visible(document.getElementById(pane.id))) await host().run(pane.toggle);
      if (selection) {
        highlight(shown ? document.getElementById(pane.id) : candidates()[0]);
        status.focus({ preventScroll: true });
      }
    } catch (error) { app.notice(error.message); }
    finally { saving = false; }
  }

  function showPanes() {
    const hidden = optionalPanes.filter(pane => !visible(document.getElementById(pane.id)));
    const content = panel('Show panes');
    for (const pane of hidden) content.append(button(pane.label, () => {
      dialog.close();
      return setShown(pane, true);
    }));
    if (!hidden.length) content.textContent = 'Files and Terminal are both visible.';
  }

  function keydown(event) {
    if (event.isComposing || document.querySelector('dialog[open]')) return;
    const { key, ctrlKey: ctrl, altKey: alt, shiftKey: shift, metaKey: meta } = event;
    const chord = !meta && ctrl && alt && shift && event.code === 'KeyF';
    if (meta || (!selection && !chord)) return;
    const plain = !ctrl && !alt;
    const choices = candidates();
    if (selection && !choices.includes(selection)) {
      if (!choices.length) return stop(previousFocus);
      highlight(choices[0]);
    }
    let action;
    if (chord) action = toggle;
    else if (key in directions && !shift) action = plain
      ? () => highlight(neighbor(selection, choices, key)) : () => resize(key);
    else if (plain && key === 'Tab') action = () => {
      const next = (choices.indexOf(selection) + (shift ? -1 : 1) + choices.length) % choices.length;
      highlight(choices[next]);
    };
    else if (key === 'Enter' && ctrl && !alt && !shift) action = () => {
      scope.push(selection);
      const first = candidates()[0];
      if (first) highlight(first);
      else { scope.pop(); app.notice('No smaller sections here.'); }
    };
    else if (plain) action = {
      Escape: () => stop(previousFocus), Enter: focusSelection, ' ': focusSelection,
      Backspace: () => highlight(scope.pop()), '?': () => contextPanel(true), '/': () => contextPanel(false),
      '@': ask, '+': showPanes, Insert: showPanes, Delete: () => {
        const pane = !scope.length && optionalPanes.find(pane => pane.id === selection.id);
        if (pane) return setShown(pane, false);
        app.notice('Delete hides Files or Terminal at the top level.');
      },
    }[key];
    if (!action) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat || key in directions || key === 'Tab') action();
  }

  const remove = app.addCommand({ id: 'highlight-mode', name: 'Highlight mode', run: toggle });
  const leaveOnTab = app.on('tab', () => stop());
  const leaveOnClick = event => { if (!dialog.open && event.target !== status) stop(); };
  window.addEventListener('keydown', keydown, true);
  workspace.addEventListener('pointerdown', leaveOnClick);
  return () => {
    stop(previousFocus);
    leaveOnTab();
    remove();
    removeCSS();
    status.remove();
    dialog.remove();
    window.removeEventListener('keydown', keydown, true);
    workspace.removeEventListener('pointerdown', leaveOnClick);
  };
}
