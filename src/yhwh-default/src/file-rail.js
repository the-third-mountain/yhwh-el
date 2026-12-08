const actions = {
  copy: ['files-rail-copy', 'Copy selected files · cp', 'copySelection() → file:copy', 'cp'],
  move: ['files-rail-move', 'Move selected files · mv', 'moveSelection() → file:move', 'mv'],
  trash: ['files-rail-trash', 'Trash selected files · rm', 'trashSelection() → file:trash', 'rm'],
};

export function mountFileRail(list) {
  const doc = list.ownerDocument;
  const rail = doc.createElement('nav');
  rail.className = 'file-transfer-rail';
  rail.setAttribute('aria-label', 'File transfers');
  for (const [id, name, , label] of Object.values(actions)) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.command = id;
    button.title = name;
    rail.append(button);
  }
  (list.closest('#files')?.querySelector('.file-filter') || list).before(rail);
  return rail;
}

export function installFileRail({ rail, addCommand, active, selection, copy, move, trash, choose, displayPath, notice }) {
  let pending, busy = false;

  function mark(operation) {
    pending = operation;
    for (const kind of ['copy', 'move']) {
      const button = rail?.querySelector(`[data-command="${actions[kind][0]}"]`);
      if (!button) continue;
      button.setAttribute('aria-pressed', String(pending?.kind === kind));
      if (pending?.kind === kind) button.setAttribute('aria-description', 'Open the destination folder and press this button again.');
      else button.removeAttribute('aria-description');
    }
  }

  async function transfer(kind, operation) {
    const tab = active();
    if (!tab || busy) return;
    const directory = tab.cwd;
    if (pending?.kind !== kind) {
      const paths = selection(tab);
      if (!paths.length) return notice('Select files in Files first.');
      mark({ kind, directory, paths });
      notice(`Selected ${paths.length} for ${kind === 'copy' ? 'copying' : 'moving'}. Open the destination and press ${kind === 'copy' ? 'cp' : 'mv'} again.`);
      return;
    }
    if (directory === pending.directory) {
      mark(undefined);
      notice('File transfer canceled.');
      return;
    }
    const { paths } = pending;
    busy = true;
    try {
      if (kind === 'move' && await choose('Move selected files', `Move ${paths.length} item(s) to ${displayPath(directory, tab)}?`, ['Move', 'Cancel']) !== 0) return;
      if (active() !== tab || tab.cwd !== directory) throw new Error('The destination changed. Choose the destination and try again.');
      mark(undefined);
      await operation(paths, directory, tab);
      notice(`${kind === 'copy' ? 'Copied' : 'Moved'} ${paths.length} item(s) to ${displayPath(directory, tab)}.`);
    } finally { busy = false; }
  }

  function copySelection() { return transfer('copy', copy); }
  function moveSelection() { return transfer('move', move); }
  async function trashSelection() {
    const tab = active();
    if (!tab || busy) return;
    const paths = selection(tab);
    if (!paths.length) return notice('Select files in Files first.');
    busy = true;
    try { await trash(paths, tab); }
    finally { busy = false; }
  }

  const removers = [copySelection, moveSelection, trashSelection].map((run, index) => {
    const [id, name, implementation] = Object.values(actions)[index];
    return addCommand({ id, name, implementation, run });
  });
  mark(undefined);
  return () => { for (const remove of removers) remove?.(); mark(undefined); };
}
