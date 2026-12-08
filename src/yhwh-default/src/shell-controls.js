import { keyLabel } from '../../lib/key-names.cjs';
import { pageDirection, pageHeight, pageItem } from '../../lib/page-navigation.mjs';

export const publisherWebsiteButtons = `
  <button type="button" data-url="https://thedynamiclinker.com/">The Dynamic Linker ↗</button>
  <button type="button" data-url="https://wethenameless.com/">We The Nameless ↗</button>`;

export function shortcutQuery(value) {
  return value.trim().toLowerCase().replace(/\s*\+\s*/g, '+')
    .replace(/\bcontrol\+/g, 'ctrl+').replace(/\+\?/g, '+shift+/');
}

export function matchesShortcut(query, ...fields) {
  const text = fields.join(' ').toLowerCase();
  return query.split(/\s+/).every(term => text.includes(term));
}

export function showRecentShortcuts({ modal, escape, history, edit, navigationKey }) {
  const pageSize = 20, latest = history.length, seen = new Set(), recent = [];
  for (let index = latest - 1; index >= 0 && recent.length < pageSize; index--) {
    const entry = history[index], key = `${entry.context}:${entry.combo}`;
    if (seen.has(key)) continue;
    seen.add(key);
    recent.push(entry);
  }
  const dialog = modal('Rebind recent shortcuts', latest ? `
    <p>Choose a shortcut to edit its binding.</p>
    <div class="slash-results" data-recent-list></div>
    <details data-shortcut-log><summary>Session shortcut history (${latest})</summary>
      <div class="slash-results" data-log-entries></div>
      <div class="key-toolbar"><button type="button" data-log-newer>Newer</button><span data-log-range></span><button type="button" data-log-older>Older</button></div>
    </details>` : '<p>Shortcuts will appear here after you use them.</p>');
  if (!latest) return;
  const render = (list, entries, numbered) => {
    list.innerHTML = entries.map(entry => `<button type="button"><kbd>${escape(keyLabel(entry.combo))}</kbd>
      <span>${escape(entry.label)} · ${escape(entry.context || 'Workspace')}${numbered ? ` · ${escape(new Date(entry.time).toLocaleTimeString())}` : ''}</span></button>`).join('');
    for (const [index, button] of [...list.children].entries()) button.onclick = () => edit(entries[index]);
    list.onkeydown = event => {
      if (!event.target.matches('button')) return;
      const page = pageDirection(event);
      if (page) {
        event.preventDefault();
        const rows = [...list.children];
        rows[pageItem(rows, rows.indexOf(event.target), page, pageHeight(list))]?.focus();
        return;
      }
      const direction = menuDirection(event, navigationKey);
      const next = direction === 'down' ? event.target.nextElementSibling : direction === 'up' ? event.target.previousElementSibling : null;
      if (next) { event.preventDefault(); next.focus(); }
    };
  };
  const list = dialog.querySelector('[data-recent-list]');
  render(list, recent, false);
  list.firstElementChild.focus();
  const log = dialog.querySelector('[data-shortcut-log]'), older = log.querySelector('[data-log-older]'), newer = log.querySelector('[data-log-newer]');
  let end = latest;
  function showPage() {
    const start = Math.max(0, end - pageSize);
    render(log.querySelector('[data-log-entries]'), history.slice(start, end).reverse(), true);
    log.querySelector('[data-log-range]').textContent = `${end}–${start + 1}`;
    older.disabled = start === 0;
    newer.disabled = end === latest;
  }
  log.ontoggle = () => { if (log.open) showPage(); };
  older.onclick = () => { end -= pageSize; showPage(); };
  newer.onclick = () => { end += pageSize; showPage(); };
}

function menuDirection(event, navigationKey) {
  if (!event.altKey && !event.ctrlKey && !event.metaKey) {
    if (event.key === 'ArrowUp') return 'up';
    if (event.key === 'ArrowDown') return 'down';
  }
  return navigationKey?.(event);
}

export function menuKeys(search, results, navigationKey) {
  search.addEventListener('keydown', event => {
    if (event.isComposing || !results.firstElementChild) return;
    const page = pageDirection(event);
    if (page) {
      event.preventDefault();
      const rows = [...results.children];
      rows[pageItem(rows, 0, page, pageHeight(results))]?.focus();
      return;
    }
    if (event.key === 'Enter') { event.preventDefault(); results.firstElementChild.click(); }
    if (menuDirection(event, navigationKey) === 'down') { event.preventDefault(); results.firstElementChild.focus(); }
  });
  results.addEventListener('keydown', event => {
    const page = pageDirection(event);
    if (page && event.target.matches('button')) {
      event.preventDefault();
      const rows = [...results.children];
      rows[pageItem(rows, rows.indexOf(event.target), page, pageHeight(results))]?.focus();
      return;
    }
    const direction = menuDirection(event, navigationKey);
    if (event.isComposing || !event.target.matches('button') || !['up', 'down'].includes(direction)) return;
    event.preventDefault();
    if (direction === 'up') (event.target.previousElementSibling || search).focus();
    else event.target.nextElementSibling?.focus();
  });
}

export function showSlashCommands({ modal, name, place, forward, agent, fromPrompt, navigationKey }) {
  const commands = [
    { command: '/name', description: 'Add a skill or a named Unix thing', run: name },
    { command: '/place', description: 'Make a directory or a Unix prefix', run: place },
  ];
  const dialog = modal('Slash commands', `<input type="search" class="slash-search" aria-label="Filter slash commands" autocomplete="off" spellcheck="false" value="/">
    <div class="slash-results"></div>
    ${agent ? '<button type="button" data-agent-slash></button>' : ''}`);
  const search = dialog.querySelector('input'), results = dialog.querySelector('.slash-results');
  function pick(run) { dialog.close(); run(); }
  function render() {
    const prefix = search.value.trim().toLowerCase().replace(/^\//, '');
    const matches = commands.filter(item => item.command.startsWith('/' + prefix));
    if (!matches.length && fromPrompt && forward && search.value.startsWith('/')) {
      const command = search.value;
      matches.push({
        command, description: agent ? `Send to ${agent}` : 'Use as a message',
        run: () => forward(command, true),
      });
    }
    results.replaceChildren(...matches.map(({ command, description, run }) => {
      const button = document.createElement('button'), label = document.createElement('code'), hint = document.createElement('span');
      button.type = 'button';
      label.textContent = command;
      hint.textContent = description;
      button.append(label, hint);
      button.onclick = () => pick(run);
      return button;
    }));
  }
  if (agent) {
    const native = dialog.querySelector('[data-agent-slash]');
    native.textContent = `${agent} slash commands ↗`;
    native.onclick = () => pick(() => forward('/'));
  }
  search.oninput = render;
  menuKeys(search, results, navigationKey);
  render();
  search.focus();
  search.setSelectionRange(1, 1);
}
