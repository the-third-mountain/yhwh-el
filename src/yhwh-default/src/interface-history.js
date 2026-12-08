export function createInterfaceHistory() {
  let entries = [];
  let cursor = 0;
  let replaying = false;

  function record(entry) {
    if (replaying) return false;
    entries.length = cursor;
    entries.push(entry);
    cursor = entries.length;
    return true;
  }

  function recordNavigation(tabId, before, after) {
    if (before === after) return false;
    return record({ kind: 'files-location', tabId, before, after });
  }

  function removeTab(tabId) {
    if (replaying) return false;
    let nextCursor = cursor;
    entries = entries.filter((entry, index) => {
      if (entry.tabId !== tabId) return true;
      if (index < cursor) nextCursor--;
      return false;
    });
    cursor = nextCursor;
    return true;
  }

  function remapLocations(remap) {
    if (replaying) return false;
    entries = entries.map(entry => entry.kind === 'files-location'
      ? { ...entry, before: remap(entry.before), after: remap(entry.after) }
      : entry);
    return true;
  }

  async function replay(direction, apply) {
    const undo = direction === 'undo';
    const index = undo ? cursor - 1 : cursor;
    if (replaying || index < 0 || index >= entries.length) return false;

    replaying = true;
    try {
      if (await apply(entries[index], direction) === false) return false;
      cursor = undo ? index : index + 1;
      return true;
    } finally {
      replaying = false;
    }
  }

  return {
    record,
    recordNavigation,
    removeTab,
    remapLocations,
    undo: apply => replay('undo', apply),
    redo: apply => replay('redo', apply),
    get canUndo() { return cursor > 0; },
    get canRedo() { return cursor < entries.length; },
    get replaying() { return replaying; },
  };
}
