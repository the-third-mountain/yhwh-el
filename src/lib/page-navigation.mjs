export function pageDirection(event) {
  if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return 0;
  return event.key === 'PageDown' ? 1 : event.key === 'PageUp' ? -1 : 0;
}

export function pageItem(items, index, direction, height) {
  const origin = items[index]?.getBoundingClientRect();
  if (!origin) return direction > 0 ? 0 : items.length - 1;
  const y = origin.top + direction * Math.max(1, height);
  const center = origin.left + origin.width / 2;
  let best = index, vertical = Infinity, horizontal = Infinity;
  for (const [next, item] of items.entries()) {
    const box = item.getBoundingClientRect();
    if ((box.top - origin.top) * direction <= 0) continue;
    const dy = Math.abs(box.top - y), dx = Math.abs(box.left + box.width / 2 - center);
    if (dy < vertical || (dy === vertical && dx < horizontal)) {
      best = next;
      vertical = dy;
      horizontal = dx;
    }
  }
  return best;
}

export function pageHeight(element) {
  for (let node = element; node; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight && /^(auto|scroll)$/.test(getComputedStyle(node).overflowY)) return node.clientHeight;
  }
  return Math.min(element.clientHeight || innerHeight, innerHeight);
}

export function terminalPage(terminal, event) {
  const direction = pageDirection(event), buffer = terminal?.buffer.active;
  if (!direction || event.shiftKey || event.type !== 'keydown' || buffer?.type !== 'normal' || !buffer.baseY) return false;
  terminal.scrollPages(direction);
  return true;
}
