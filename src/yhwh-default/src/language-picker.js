import { languages, languageID, languageLabel } from '../../lib/editor-language.mjs';

export function mountLanguagePicker(controls, chooseLanguage) {
  const button = controls.querySelector('#language-picker');
  const popover = controls.querySelector('#language-popover');
  const search = controls.querySelector('#language-search');
  const list = controls.querySelector('#language-options');
  const empty = controls.querySelector('#language-empty');
  const choices = [
    { id: 'auto', name: 'Auto', alias: ['automatic', 'detect'] },
    { id: 'plain', name: 'Plain Text', alias: ['text', 'none'] },
    ...[...languages].sort((a, b) => a.name.localeCompare(b.name))
      .map(item => ({ id: languageID(item), name: item.name, alias: item.alias })),
  ].map(({ id, name, alias }, index) => {
    const option = document.createElement('li');
    option.id = `language-option-${index}`;
    option.dataset.language = id;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    option.textContent = name;
    list.append(option);
    return { id, option, terms: [name, ...alias].join(' ').toLowerCase() };
  });

  let file, matches = [], cursor = -1;
  function highlight(index, scroll = true) {
    matches[cursor]?.option.setAttribute('aria-selected', 'false');
    cursor = index;
    const option = matches[cursor]?.option;
    if (!option) {
      search.removeAttribute('aria-activedescendant');
      return;
    }
    option.setAttribute('aria-selected', 'true');
    search.setAttribute('aria-activedescendant', option.id);
    if (scroll) option.scrollIntoView({ block: 'nearest' });
  }

  function filter(selected) {
    highlight(-1);
    const query = search.value.trim().toLowerCase().split(/\s+/);
    matches = choices.filter(({ option, terms }) => {
      option.hidden = !query.every(word => terms.includes(word));
      return !option.hidden;
    });
    empty.hidden = matches.length > 0;
    highlight(Math.max(0, matches.findIndex(choice => choice.id === selected)), false);
  }

  function choose(id) {
    popover.hidePopover();
    chooseLanguage(id);
  }

  function position() {
    const bounds = button.getBoundingClientRect();
    popover.style.setProperty('--language-right', `${innerWidth - bounds.right}px`);
    popover.style.setProperty('--language-bottom', `${innerHeight - bounds.top + 6}px`);
  }

  popover.onbeforetoggle = event => {
    const opening = event.newState === 'open';
    button.setAttribute('aria-expanded', String(opening));
    search.setAttribute('aria-expanded', String(opening));
    if (!opening) return;
    position();
    search.value = '';
    for (const { id, option } of choices) option.toggleAttribute('data-current', id === file.languageSelection);
    filter(file.languageSelection);
  };
  popover.ontoggle = event => {
    if (event.newState === 'open') highlight(cursor);
  };
  window.addEventListener('resize', () => {
    if (popover.matches(':popover-open')) position();
  });
  search.oninput = () => {
    filter();
    list.scrollTop = 0;
  };
  search.onkeydown = event => {
    if (event.isComposing || !matches.length) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      choose(matches[cursor].id);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      highlight((cursor + step + matches.length) % matches.length);
    }
  };
  list.onclick = event => {
    const option = event.target.closest('[data-language]');
    if (option) choose(option.dataset.language);
  };

  return {
    open() {
      if (!file || popover.matches(':popover-open')) return;
      button.focus();
      popover.showPopover();
    },
    update(documentFile) {
      if (file !== documentFile && popover.matches(':popover-open')) popover.hidePopover();
      file = documentFile;
      controls.hidden = !file;
      if (!file) return;
      const label = file.languageSelection === 'auto'
        ? `Auto · ${languageLabel(file.detectedLanguage)}`
        : languageLabel(file.languageSelection);
      if (button.textContent !== label) button.textContent = label;
      button.title = `File type and syntax highlighting · ${file.mime}`;
    },
  };
}
