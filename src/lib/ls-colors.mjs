const ansiNames = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
  'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite'];
const ansiDefaults = ['#2e3436', '#cc0000', '#4e9a06', '#c4a000', '#3465a4', '#75507b', '#06989a', '#d3d7cf',
  '#555753', '#ef2929', '#8ae234', '#fce94f', '#729fcf', '#ad7fa8', '#34e2e2', '#eeeeec'];
const cube = [0, 95, 135, 175, 215, 255];
const rgb = (...channels) => '#' + channels.map(channel => channel.toString(16).padStart(2, '0')).join('');

function indexedColor(index, theme) {
  const override = index < 16 ? theme?.[ansiNames[index]] : theme?.extendedAnsi?.[index - 16];
  if (typeof override === 'string' && /^#[\da-f]{6}$/i.test(override)) return override;
  if (index < 16) return ansiDefaults[index];
  if (index < 232) {
    const entry = index - 16;
    return rgb(cube[Math.floor(entry / 36)], cube[Math.floor(entry / 6) % 6], cube[entry % 6]);
  }
  const gray = 8 + (index - 232) * 10;
  return rgb(gray, gray, gray);
}

function foreground(value, theme, boldIsBright) {
  if (!/^\d{1,3}(?:;\d{1,3})*$/.test(value)) return;
  const codes = value.split(';').map(Number);
  let color, base = false, bold = false;
  for (let index = 0; index < codes.length; index++) {
    const code = codes[index];
    if (code === 0) { color = undefined; bold = false; }
    else if (code === 1) bold = true;
    else if (code === 22) bold = false;
    else if (code === 39) color = undefined;
    else if (code >= 30 && code <= 37) { color = code - 30; base = true; }
    else if (code >= 90 && code <= 97) { color = code - 90 + 8; base = false; }
    else if (code === 38 || code === 48 || code === 58) {
      const mode = codes[index + 1];
      const count = mode === 2 ? 3 : mode === 5 ? 1 : 0;
      const values = codes.slice(index + 2, index + 2 + count);
      if (!count || values.length !== count || values.some(channel => channel > 255)) return;
      if (code === 38) { color = mode === 2 ? rgb(...values) : values[0]; base = false; }
      index += count + 1;
    }
  }
  if (typeof color === 'number') return indexedColor(color + (base && bold && boldIsBright ? 8 : 0), theme);
  return color;
}

export function lsColors(value, theme = {}, boldIsBright = true) {
  const colors = {};
  for (const entry of (value || '').match(/(?:\\.|[^:\\])+/g) || []) {
    if (entry.startsWith('di=')) colors.directory = foreground(entry.slice(3), theme, boldIsBright);
    else if (entry.startsWith('fi=')) colors.file = foreground(entry.slice(3), theme, boldIsBright);
  }
  return colors;
}
