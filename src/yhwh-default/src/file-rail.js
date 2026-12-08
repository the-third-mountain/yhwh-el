const actions = {
  copy: ['files-rail-copy', 'Copy selected files · cp', 'copySelection() → file:copy', 'cp'],
  move: ['files-rail-move', 'Move selected files · mv', 'moveSelection() → file:move', 'mv'],
  trash: ['files-rail-trash', 'Trash selected files · rm', 'trashSelection() → file:trash', 'rm'],
};

export function installFileRail({ addCommand, active, selection, copy, move, trash, choose, displayPath, notice }) {
  let pending, busy = false;

  async function transfer(kind, operation) {
    const tab = active();
    if (!tab || busy) return;
    const directory = tab.cwd;
    if (pending?.kind !== kind) {
      const paths = selection(tab);
      if (!paths.length) return notice('Select files in Files first.');
      pending = { kind, directory, paths };
      notice(`Selected ${paths.length} for ${kind === 'copy' ? 'copying' : 'moving'}. Open the destination, right-click Files, and choose ${actions[kind][3]} again.`);
      return;
    }
    if (directory === pending.directory) {
      pending = undefined;
      notice('File transfer canceled.');
      return;
    }
    const { paths } = pending;
    busy = true;
    try {
      if (kind === 'move' && await choose('Move selected files', `Move ${paths.length} item(s) to ${displayPath(directory, tab)}?`, ['Move', 'Cancel']) !== 0) return;
      if (active() !== tab || tab.cwd !== directory) throw new Error('The destination changed. Choose the destination and try again.');
      pending = undefined;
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

  const runs = { copy: copySelection, move: moveSelection, trash: trashSelection };
  const removers = Object.entries(actions).map(([kind, [id, name, implementation]]) => {
    return addCommand({ id, name, implementation, run: runs[kind] });
  });
  return {
    items() {
      return Object.entries(actions).map(([kind, [, , , label]]) => [label, runs[kind], kind === 'trash' ? undefined : pending?.kind === kind]);
    },
    dispose() { for (const remove of removers) remove?.(); pending = undefined; },
  };
}
