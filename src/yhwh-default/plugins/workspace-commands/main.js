const commands = [
  ['find', 'Find files by name or path'],
  ['grep', 'Search inside files with a regular expression'],
  ['cd', 'Go to a directory or a named place'],
  ['rc', 'Edit your app rc'],
  ['settings', 'Open Settings'],
  ['ps', 'Switch to an open workspace tab'],
  ['name', 'Add a skill or a named Unix thing'],
  ['place', 'Create or enable a place'],
  ['agent', 'Open the agent’s slash commands'],
];
const lower = value => value.toLocaleLowerCase();
const parts = path => path.split('/').filter(Boolean);
const basename = path => parts(path).at(-1) || '/';
const parent = path => path.slice(0, path.lastIndexOf('/')) || '/';
const join = (directory, name) => directory.replace(/\/$/, '') + '/' + name;
const literal = value => value.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
const unsafeLink = /[\]|#^\r\n]/;

function relative(base, target) {
  const left = parts(base), right = parts(target);
  let common = 0;
  while (common < left.length && left[common] === right[common]) common++;
  return [...Array(left.length - common).fill('..'), ...right.slice(common)].join('/') || '.';
}

function rank(items, query) {
  const word = lower(query);
  const score = item => {
    if (item.label === query) return 0;
    const name = lower(item.label);
    if (name === word) return 1;
    if (name.startsWith(word)) return 2;
    if (name.includes(word)) return 3;
    if (lower(item.detail).includes(word)) return 4;
    return 5;
  };
  return items.sort((a, b) => score(a) - score(b) || a.depth - b.depth
    || a.label.localeCompare(b.label) || a.detail.localeCompare(b.detail)).slice(0, 40);
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

function results(id) {
  const list = element('div');
  list.id = id;
  list.className = 'workspace-matches';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Suggestions');
  return { list, items: [], index: 0, generation: 0 };
}

function select(surface, index, scroll = true) {
  surface.list.children[surface.index]?.setAttribute('aria-selected', 'false');
  surface.index = index;
  const row = surface.list.children[index];
  surface.input?.setAttribute('aria-activedescendant', row?.id || '');
  row?.setAttribute('aria-selected', 'true');
  if (scroll) row?.scrollIntoView({ block: 'nearest' });
}

function populate(surface, items) {
  surface.items = items;
  surface.index = 0;
  surface.list.replaceChildren(...items.map((item, index) => {
    const row = element('button');
    row.type = 'button';
    row.id = surface.list.id + '-' + index;
    row.tabIndex = -1;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', 'false');
    row.append(element('strong', item.label), element('small', item.detail));
    if (item.text) row.append(element('span', item.text));
    row.onpointerdown = event => event.preventDefault();
    row.onclick = () => surface.choose(item);
    return row;
  }));
  select(surface, 0, false);
}

export default function installWorkspaceCommands(app) {
  const host = () => window.YHWH;
  const call = (...args) => window.yhwh.call(...args);
  const dialog = element('dialog');
  dialog.id = 'workspace-commands';
  dialog.setAttribute('aria-label', 'Workspace commands');
  const input = element('input');
  input.type = 'text';
  input.spellcheck = false;
  input.autocomplete = 'off';
  input.placeholder = '/find, /grep, /cd, /rc';
  input.setAttribute('aria-label', 'Workspace command');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', 'workspace-command-results');
  input.setAttribute('aria-expanded', 'true');
  const close = element('button', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close workspace commands');
  close.onclick = () => dialog.close();
  const header = element('div');
  header.className = 'workspace-command-input';
  header.append(input, close);
  const palette = { ...results('workspace-command-results'), input };
  const hint = element('p');
  hint.className = 'workspace-command-hint';
  hint.setAttribute('role', 'status');
  dialog.append(header, palette.list, hint);

  const popup = element('div');
  popup.className = 'wiki-file-suggestions';
  popup.hidden = true;
  const links = results('wiki-file-results');
  const linkHint = element('p', '↑ ↓ choose · Enter or Tab links · Esc closes');
  linkHint.className = 'workspace-command-hint';
  popup.append(links.list, linkHint);
  document.body.append(dialog, popup);
  const removeCSS = app.injectCSS(`
+    #workspace-commands, .wiki-file-suggestions { color: var(--text); background: var(--panel); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 12px 36px #0005; }
+    #workspace-commands { width: min(620px, calc(100vw - 24px)); margin-top: min(12vh, 104px); padding: 10px; }
+    #workspace-commands::backdrop { background: #0006; }
+    .workspace-command-input { display: flex; gap: 6px; }
+    .workspace-command-input input { flex: 1; min-width: 0; }
+    .workspace-matches { display: grid; gap: 2px; max-height: min(44vh, 360px); overflow-y: auto; margin-block: 6px; }
+    .workspace-matches button { text-align: left; min-width: 0; padding: 5px 8px; display: grid; gap: 0; border-radius: 6px; }
+    .workspace-matches button[aria-selected='true'] { color: var(--text); background: var(--active-line); }
+    .workspace-matches :is(strong, small, span) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
+    .workspace-matches :is(small, span), .workspace-command-hint { color: var(--text-muted); font-size: .81rem; }
+    .workspace-command-hint { margin: 5px 4px 0; }
+    .wiki-file-suggestions { width: min(460px, calc(100vw - 18px)); padding: 5px; position: fixed; z-index: 30; }
+    .wiki-file-suggestions .workspace-matches { max-height: min(31vh, 265px); margin: 0; }
+    #documents .document-content[data-mode='live'][data-language='markdown'] .cm-gutters { display: none; }
+    #documents .document-content[data-mode='live'][data-language='markdown'] { --write-active: transparent; }
    #documents .document-content[data-mode='live'][data-language='markdown'] .cm-activeLine { background: transparent !important; }
+    .workspace-command-button { font-size: .83rem; color: var(--text-muted); }
+
  `);
  const welcomeButton = element('button', '/find · Ctrl+/');
  welcomeButton.type = 'button';
  welcomeButton.className = 'workspace-command-button';
  welcomeButton.title = 'Workspace commands (Ctrl+/)';
  welcomeButton.onclick = () => open('/find ');
  document.querySelector('.document-toolbar')?.append(welcomeButton);
  let original, command, tab, locationPromise, linkContext;

  function cancel(surface) {
    clearTimeout(surface.timer);
    if (surface.request) call('grep:cancel', surface.request).catch(() => {});
    surface.request = undefined;
    return ++surface.generation;
  }

  async function search(surface, base, query, mode = 'path') {
    const id = crypto.randomUUID?.() || String(Math.random());
    surface.request = id;
    const pattern = mode === 'path' ? query.trim().split(/\s+/).map(literal).join('.*') : query;
    try {
      return await call('grep:search', { id, tabId: base.id, cwd: base.cwd, mode, type: 'file', pattern, ignoreCase: true,
        hidden: base.config?.values.show_hidden === 'true' || mode === 'path' && /(?:^|\/)\./.test(query) });
    } finally { if (surface.request === id) surface.request = undefined; }
  }

  function showHint() {
    const active = host()?.active();
    welcomeButton.hidden = !active || Boolean(active.file) || active.focusView !== 'document';
  }

  function register() {
    original = host().commands.get('slash-commands');
    command = { id: 'slash-commands', name: 'Workspace commands', run: open };
    app.addCommand(command);
    const badge = document.querySelector('.eternal-actions [data-command="slash-commands"] kbd');
    if (badge?.textContent === '/') badge.textContent = 'Ctrl+/';
    showHint();
  }

  async function namedPlaces(current) {
    const [live, prefixes] = await Promise.all([
      call('shell:prefix', current.id, 'locations').catch(() => ({})),
      call('prefix:list', current.id).catch(() => []),
    ]);
    const home = host().initial?.home;
    const aliases = new Map([['.', current.cwd], ['..', parent(current.cwd)], ['@', current.anchor],
      ['~', home], ['/', current.worldRoot || '/']]);
    for (const path of prefixes) aliases.set(basename(path), path);
    for (const [key, value] of Object.entries(live)) if (typeof value === 'string' && key && value) aliases.set(key, value);
    return aliases;
  }

  function resolveDirectory(value, current, aliases) {
    if (value.startsWith('/') || /^[a-z]:[\\/]/i.test(value)) return value;
    let key = value;
    while (key && !aliases.get(key) && key.includes('/')) key = key.slice(0, key.lastIndexOf('/'));
    const prefix = aliases.get(key);
    return prefix ? prefix + value.slice(key.length) : join(current.cwd, value);
  }

  async function directories(query, current) {
    const aliases = await locationPromise;
    const last = query.lastIndexOf('/');
    const prefix = query.slice(0, last + 1);
    const directory = prefix ? resolveDirectory(prefix, current, aliases) : current.cwd;
    const needle = lower(query.slice(last + 1));
    const entries = await call('directory:list', current.id, directory, { hidden: needle.startsWith('.') }).catch(() => []);
    const names = prefix ? [] : [...aliases].filter(([name, path]) => path && lower(name).includes(needle))
      .map(([label, path]) => ({ label, detail: path, path, completion: label.replace(/\/$/, '') + '/', depth: 0 }));
    const rows = entries.filter(item => item.directory && !item.broken && lower(item.name).includes(needle))
      .map(item => ({ label: item.name, detail: item.path, path: item.path, completion: prefix + item.name + '/', depth: 1 }));
    if (prefix && !needle) rows.unshift({ label: basename(directory), detail: directory, path: directory, depth: -1 });
    if (!names.length && !rows.length && query) {
      const path = resolveDirectory(query, current, aliases);
      return [{ label: 'Go to ' + query, detail: path, path }];
    }
    return rank([...names, ...rows], needle);
  }

  function matchRows(matches, scope, grep) {
    return matches.map(match => {
      const name = basename(match.path);
      const detail = relative(scope, parent(match.path));
      return { ...match, label: grep && match.line ? name + ':' + match.line : name,
        detail: detail + '/', depth: parts(detail).length };
    });
  }

  function hideLinks() {
    cancel(links);
    popup.hidden = true;
    linkContext = undefined;
  }

  function wikiToken(editor) {
    const cursor = editor.state.selection.main;
    if (!cursor.empty) return null;
    const line = editor.state.doc.lineAt(cursor.head);
    const match = editor.state.sliceDoc(line.from, cursor.head).match(/\[\[([^\[\]|#^]*)$/u);
    if (!match) return null;
    const from = cursor.head - match[0].length;
    const dom = editor.domAtPos(from).node;
    if ((dom.nodeType === 1 ? dom : dom.parentElement)?.closest('.live-fence, .live-code')) return null;
    return { from, to: cursor.head, query: match[1] };
  }

  function updateLinks() {
    hideLinks();
    const current = host()?.active(), editor = current?.editor;
    if (dialog.open || current?.file?.language !== 'markdown' || current.file.mode !== 'live'
        || !editor?.hasFocus || current.focusView !== 'document') return;
    const token = wikiToken(editor);
    if (!token) return;
    const anchor = current.anchor?.replace(/\/$/, '');
    const insideAnchor = anchor && current.file.path.startsWith(anchor + '/');
    const base = { id: current.id, cwd: current.worldRoot || (insideAnchor ? current.anchor : current.cwd) };
    const generation = links.generation;
    links.timer = setTimeout(async () => {
      try {
        const { matches } = await search(links, base, token.query);
        const now = wikiToken(editor);
        if (generation !== links.generation || current !== host().active() || !editor.hasFocus
            || now?.from !== token.from || now.query !== token.query) return;
        const position = editor.coordsAtPos(token.from);
        const rows = rank(matchRows(matches, base.cwd, false)
          .filter(item => item.path !== current.file.path && !unsafeLink.test(relative(parent(current.file.path), item.path)))
          .map(item => ({ ...item, label: item.label.replace(/\.md$/i, '') })), token.query);
        if (!rows.length || !position) return;
        popup.style.left = Math.max(9, Math.min(position.left, innerWidth - Math.min(460, innerWidth - 18) - 9)) + 'px';
        const above = position.bottom > innerHeight * .6;
        popup.style.top = above ? 'auto' : position.bottom + 4 + 'px';
        popup.style.bottom = above ? innerHeight - position.top + 4 + 'px' : 'auto';
        linkContext = { current, editor, ...token };
        populate(links, rows);
        popup.hidden = false;
      } catch { if (generation === links.generation) hideLinks(); }
    }, 130);
  }

  links.choose = item => {
    const { current, editor, from, to, query } = linkContext || {};
    const now = editor && wikiToken(editor);
    if (!now || current !== host().active() || now.from !== from || now.to !== to || now.query !== query) return hideLinks();
    const target = relative(parent(current.file.path), item.path);
    const name = basename(item.path).replace(/\.md$/i, '');
    const href = target.startsWith('../') ? target : './' + target;
    const insert = '[[' + href + '|' + name + ']]';
    const end = editor.state.sliceDoc(to, to + 2) === ']]' ? to + 2 : to;
    hideLinks();
    editor.dispatch({ changes: { from, to: end, insert }, selection: { anchor: from + insert.length }, userEvent: 'input.complete' });
    editor.focus();
  };

  function currentAgent() {
    const current = host()?.active();
    const session = current?.terminalMode === 'eternal' && current.eternalSession;
    return session?.terminal && !session.exited && session.atPromptStart ? session.terminal : null;
  }

  function refresh() {
    const generation = cancel(palette);
    populate(palette, []);
    const match = input.value.trimStart().match(/^\/*([a-z]*)(\s+([\s\S]*))?$/i);
    const verb = match?.[1].toLowerCase() || '';
    const query = match?.[3]?.trimStart() || '';
    const action = commands.find(([name]) => name === verb);
    if (!action || !match?.[2] && verb !== 'ps') {
      const rows = commands.filter(([name]) => name.startsWith(verb) && (name !== 'agent' || currentAgent()))
        .map(([name, detail]) => ({ label: '/' + name, detail, verb: name }));
      if (!rows.length && currentAgent() && input.value.startsWith('/')) {
        const forward = input.value.replace(/^\/+/, '/');
        rows.push({ label: forward, detail: 'Send to the current Eternal session', forward });
      }
      populate(palette, rows);
      hint.textContent = rows.length ? '↑ ↓ choose · Enter opens · Esc closes' : 'Try /find, /grep, /cd, or /rc.';
      return;
    }
    if (verb === 'ps') {
      populate(palette, host().tabs.map(item => ({ label: item.file?.name || basename(item.cwd),
        detail: item.cwd, tabId: item.id })));
      hint.textContent = '↑ ↓ choose · Enter switches tabs';
      return;
    }
    if (['rc', 'settings', 'agent', 'name', 'place'].includes(verb)) {
      populate(palette, [{ label: '/' + verb, detail: action[1], verb }]);
      return;
    }
    if (verb === 'grep' && !query.trim()) { hint.textContent = 'Type a regular expression to search file contents.'; return; }
    if (verb === 'find' && !query.trim()) { hint.textContent = 'Type a filename or part of its path. Searching ' + tab.cwd; return; }
    hint.textContent = verb === 'cd' ? 'Finding directories…' : 'Searching ' + tab.cwd + '…';
    const current = tab;
    palette.timer = setTimeout(async () => {
      try {
        const response = verb === 'cd' ? null : await search(palette, current, query, verb === 'grep' ? 'contents' : 'path');
        const rows = response ? matchRows(response.matches, current.cwd, verb === 'grep') : await directories(query, current);
        if (generation !== palette.generation || !dialog.open || current !== host().active()) return;
        const matches = verb === 'find' ? rank(rows, query) : rows.slice(0, 40);
        populate(palette, matches.map(item => ({ ...item, verb })));
        hint.textContent = matches.length
          ? (verb === 'cd' ? '↑ ↓ choose · Tab completes the path · Enter goes there' : '↑ ↓ choose · Enter opens · Esc closes')
          : 'No matches in ' + current.cwd;
      } catch (error) {
        if (generation === palette.generation) hint.textContent = error.message.replace(/^Error invoking remote method '[^']+': Error: /, '');
      }
    }, 130);
  }

  function setInput(value) { input.value = value; input.focus(); refresh(); }

  function open(value = '/') {
    if (typeof value !== 'string') value = '/';
    if (dialog.open) return setInput(value);
    if (document.querySelector('dialog[open]')) return;
    hideLinks();
    tab = host()?.active();
    if (!tab) return;
    locationPromise = namedPlaces(tab);
    dialog.showModal();
    setInput(value);
  }

  async function chooseCommand(item) {
    const current = tab;
    if (current !== host().active()) return dialog.close();
    if (!item.path && ['find', 'grep', 'cd'].includes(item.verb)) return setInput('/' + item.verb + ' ');
    if (item.verb === 'cd') {
      const entry = await call('path:stat', item.path);
      if (!entry.directory) throw new Error('Choose a directory.');
      dialog.close();
      return app.navigate(item.path, current);
    }
    dialog.close();
    if (item.tabId) return document.querySelector('#tabs [data-tab="' + CSS.escape(item.tabId) + '"]')?.click();
    if (item.forward || item.verb === 'agent') {
      const agent = currentAgent();
      if (!agent) return;
      agent.focus();
      agent.input(item.forward || '/', true);
      if (item.forward) agent.input('\r', true);
      return;
    }
    if (item.verb === 'rc') return host().run('edit-config');
    if (item.verb === 'settings') return host().run('settings');
    const { directory, agent } = current.eternalSession?.runtime || {};
    if (item.verb === 'name') return app.addName ? app.addName({ type: 'skill', directory, agent }) : host().run('add-name');
    if (item.verb === 'place') return app.addName ? app.addName({ kind: 'place', type: 'none', directory, agent }) : host().run('places');
    await host().openFile(item.path, current, { keepDirectory: true, edit: Boolean(item.line) });
    if (item.line && current.editor && current.file?.path === item.path) {
      const line = current.editor.state.doc.line(Math.min(item.line, current.editor.state.doc.lines));
      current.editor.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
    }
  }
  palette.choose = item => chooseCommand(item).catch(error => { if (dialog.open) hint.textContent = error.message; else app.notice(error.message); });

  function navigateKeys(event, surface) {
    if (!surface.items.length || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      select(surface, (surface.index + (event.key === 'ArrowDown' ? 1 : -1) + surface.items.length) % surface.items.length);
    } else if (event.key === 'Enter' || event.key === 'Tab' && !event.shiftKey) {
      const item = surface.items[surface.index];
      if (event.key === 'Tab' && surface === palette && item.completion) setInput('/cd ' + item.completion);
      else surface.choose(item);
    } else return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  }

  function keys(event) {
    if (event.target === input) return navigateKeys(event, palette);
    if (!popup.hidden && linkContext?.editor.contentDOM.contains(event.target)) {
      if (navigateKeys(event, links)) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); hideLinks(); }
      else if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) hideLinks();
      return;
    }
    if (!['/', 'ArrowDown'].includes(event.key) || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.isComposing
        || document.querySelector('dialog[open], :popover-open, .highlight-mode-selected')) return;
    const current = host()?.active();
    const target = event.target;
    const files = document.querySelector('#file-list');
    const emptyDocument = current && !current.file && current.focusView === 'document';
    const welcome = emptyDocument && !target.closest?.('input, textarea, select, [contenteditable], #terminal-panel, #file-list');
    if (event.key === 'ArrowDown') {
      if (!welcome || !files?.getClientRects().length) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      files.focus({ preventScroll: true });
      host().run('move-down');
      return;
    }
    const agentPrompt = target.closest?.('#eternal-sessions') && currentAgent();
    if (!agentPrompt && !welcome) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    open();
  }

  input.addEventListener('input', refresh);
  dialog.addEventListener('close', () => cancel(palette));
  const outsideLinks = event => { if (!popup.hidden && !popup.contains(event.target)) hideLinks(); };
  window.addEventListener('keydown', keys, true);
  window.addEventListener('scroll', outsideLinks, true);
  window.addEventListener('resize', hideLinks);
  const stops = [app.on('change', () => queueMicrotask(updateLinks)), ...['tab', 'focus', 'open', 'view', 'close'].map(name =>
    app.on(name, () => { hideLinks(); showHint(); }))];
  if (host()) register();
  else window.addEventListener('yhwh:ready', register, { once: true });
  return () => {
    cancel(palette);
    hideLinks();
    for (const stop of stops) stop();
    if (host()?.commands.get('slash-commands') === command && original) host().commands.set('slash-commands', original);
    window.removeEventListener('yhwh:ready', register);
    window.removeEventListener('keydown', keys, true);
    window.removeEventListener('scroll', outsideLinks, true);
    window.removeEventListener('resize', hideLinks);
    dialog.remove();
    popup.remove();
    welcomeButton.remove();
    removeCSS();
  };
}
