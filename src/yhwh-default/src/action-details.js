const editTargets = {
  'edit-fan-mail': 'openFile(join(boot.root, "../../etc/default/fan-mail.json"), await newTab())',
  'edit-sinai': 'openFile((await call("world:books", "sinai")).filename, await newTab())',
  'edit-horeb': 'openFile((await call("world:books", "horeb")).filename, await newTab())',
  'edit-help-copy': 'openFile(join(boot.root, "../../etc/default/words.json"), await newTab())',
};

export function actionImplementation(command) {
  if (command.implementation) return command.implementation;
  if (Object.hasOwn(editTargets, command.id)) return editTargets[command.id];
  const run = command.run;
  if (typeof run !== 'function') return `run(${JSON.stringify(command.id)})`;
  if (run.name && run.name !== 'run') return `${run.name}()`;
  const source = Function.prototype.toString.call(run).replace(/\s+/g, ' ');
  return source.length > 104 ? `${source.slice(0, 103)}…` : source;
}

export function addActionDetails(button, command) {
  let label = button.firstElementChild;
  if (!label?.matches('span:not(.shortcut-keys)')) {
    label = button.ownerDocument.createElement('span');
    for (const child of [...button.childNodes]) if (child.nodeType === 3) label.append(child);
    button.prepend(label);
  }
  const detail = button.ownerDocument.createElement('small');
  detail.id = `implementation-${command.id}`;
  detail.className = 'action-implementation';
  detail.textContent = `${command.id} · ${actionImplementation(command)}`;
  detail.title = detail.textContent;
  detail.setAttribute('aria-hidden', 'true');
  button.setAttribute('aria-describedby', detail.id);
  label.append(detail);
}

export function nameActionFromPalette(event, dialog, nameAction) {
  if (event.key !== 'Enter' || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !nameAction) return;
  const button = event.target.closest('[data-palette-command]');
  if (!button) return;
  event.preventDefault();
  event.stopPropagation();
  dialog.close();
  nameAction(button.dataset.paletteCommand);
}
