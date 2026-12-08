export function fileMetadata(list, readInfo, typeIcon) {
  const metadata = new Map();
  const pending = [];
  let active = 0;

  async function load(control) {
    const { filePath, fileVersion, typeIcon: showTypeIcon, thumbnail } = control.dataset;
    const showThumbnail = thumbnail === 'true';
    const key = [filePath, fileVersion, thumbnail].join('\0');
    let request = metadata.get(key);
    if (!request) {
      request = Promise.resolve().then(() => readInfo(filePath, showThumbnail)).catch(() => null);
      if (metadata.size >= 256) metadata.delete(metadata.keys().next().value);
      metadata.set(key, request);
    }
    const info = await request;
    if (!info || !control.isConnected) return;
    if (showTypeIcon === 'true') control.innerHTML = typeIcon(info);
    if (!showThumbnail || !info.url) return;
    const image = document.createElement('img');
    image.className = 'file-thumbnail';
    image.alt = '';
    image.draggable = false;
    image.decoding = 'async';
    image.onload = () => {
      if (control.isConnected) control.replaceChildren(image);
    };
    image.src = info.url;
  }

  function pump() {
    while (active < 4 && pending.length) {
      const control = pending.shift();
      if (!control.isConnected) continue;
      active++;
      void load(control).finally(() => { active--; pump(); });
    }
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      pending.push(entry.target);
    }
    pump();
  }, { root: list, rootMargin: '100px' });

  return () => {
    observer.disconnect();
    pending.length = 0;
    for (const control of list.querySelectorAll('[data-file-metadata]')) observer.observe(control);
  };
}
