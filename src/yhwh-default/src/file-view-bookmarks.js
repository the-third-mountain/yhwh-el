const storageKey = 'yhwh:files-views:v1';

function recipe(value) {
  if (!value || typeof value !== 'object') return null;
  const { cwd, regex, view } = value;
  if (typeof cwd !== 'string' || cwd.length > 32768 || cwd.includes('\0') ||
      !/^(?:\/|[a-z]:[/\\]|\\\\[^\\]+\\[^\\]+)/i.test(cwd)) return null;
  if (typeof regex !== 'string' || !regex || regex.length > 4096 || /[\0\r\n]/.test(regex)) return null;
  if (view !== 'list' && view !== 'icons') return null;
  return { cwd, regex, view };
}

function bookmarkName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim().normalize();
  return name && name.length <= 100 && !/[\x00-\x1f\x7f]/.test(name) ? name : null;
}

function savedViews() {
  const source = localStorage.getItem(storageKey);
  let records;
  try { records = JSON.parse(source || '[]'); } catch { records = []; }
  const views = new Map();
  for (const record of Array.isArray(records) ? records : []) {
    const name = bookmarkName(record?.name);
    const view = recipe(record);
    if (name && view) views.set(name.toLowerCase(), { name, ...view });
  }
  return views;
}

export function installFileViewBookmarks({ addCommand, currentView, openView, promptText, choose, notice, displayPath }) {
  const save = addCommand({
    id: 'save-files-view', name: 'Save Files view', implementation: 'currentView() → Files view bookmarks',
    async run() {
      const view = recipe(currentView());
      if (!view) return notice('Run a search in Files first.');
      const suggestedName = view.regex.trim().replace(/\s+/g, ' ') || displayPath(view.cwd);
      const input = await promptText('Save Files view', 'View name', suggestedName.slice(0, 100));
      if (input == null) return;
      const name = bookmarkName(input);
      if (!name) return notice('Enter a view name of 1–100 characters on one line.');
      const key = name.toLowerCase();
      let views = savedViews();
      const previous = views.get(key);
      if (previous) {
        if (await choose('Replace saved Files view?', `Replace “${previous.name}” with this search?`, ['Replace', 'Cancel']) !== 0) return;
        views = savedViews();
        if (JSON.stringify(views.get(key)) !== JSON.stringify(previous)) return notice('This saved view changed. Run Save Files view again.');
      }
      views.set(key, { name, ...view });
      localStorage.setItem(storageKey, JSON.stringify([...views.values()]));
      notice(`Saved Files view “${name}”.`);
    },
  });

  const open = addCommand({
    id: 'open-saved-files-view', name: 'Open saved Files view', implementation: 'Files view bookmarks → openView()',
    async run() {
      const views = [...savedViews().values()].sort((first, second) => first.name.localeCompare(second.name));
      if (!views.length) return notice('No saved Files views yet.');
      const labels = views.map(({ name, cwd }) => `${name} · ${displayPath(cwd)}`);
      const choice = await choose('Open saved Files view', 'Run a saved search again.', labels);
      if (views[choice]) return openView(recipe(views[choice]));
    },
  });

  return () => { save?.(); open?.(); };
}
