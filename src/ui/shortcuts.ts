export interface ShortcutMap {
  save: string;
  preview: string;
  focus: string;
  bold: string;
  italic: string;
  link: string;
}

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  save: 'Ctrl+S',
  preview: 'Ctrl+Shift+P',
  focus: 'Ctrl+Shift+F',
  bold: 'Ctrl+B',
  italic: 'Ctrl+I',
  link: 'Ctrl+K',
};

interface ShortcutEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export function readShortcuts(): ShortcutMap {
  try {
    const stored = window.localStorage.getItem('istorya.shortcuts.v1');
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<ShortcutMap>;
      return {
        save:
          typeof parsed.save === 'string' && parsed.save !== ''
            ? parsed.save
            : DEFAULT_SHORTCUTS.save,
        preview:
          typeof parsed.preview === 'string' && parsed.preview !== ''
            ? parsed.preview
            : DEFAULT_SHORTCUTS.preview,
        focus:
          typeof parsed.focus === 'string' && parsed.focus !== ''
            ? parsed.focus
            : DEFAULT_SHORTCUTS.focus,
        bold:
          typeof parsed.bold === 'string' && parsed.bold !== ''
            ? parsed.bold
            : DEFAULT_SHORTCUTS.bold,
        italic:
          typeof parsed.italic === 'string' && parsed.italic !== ''
            ? parsed.italic
            : DEFAULT_SHORTCUTS.italic,
        link:
          typeof parsed.link === 'string' && parsed.link !== ''
            ? parsed.link
            : DEFAULT_SHORTCUTS.link,
      };
    }
  } catch {
    // Ignore malformed local shortcuts.
  }
  return DEFAULT_SHORTCUTS;
}

export function shortcutFromEvent(event: ShortcutEvent): string | null {
  if (
    event.key === 'Control' ||
    event.key === 'Shift' ||
    event.key === 'Alt' ||
    event.key === 'Meta'
  ) {
    return null;
  }
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) {
    parts.push('Ctrl');
  }
  if (event.altKey) {
    parts.push('Alt');
  }
  if (event.shiftKey) {
    parts.push('Shift');
  }
  const key =
    event.key === ' '
      ? 'Space'
      : event.key.length === 1
        ? event.key.toUpperCase()
        : event.key;
  parts.push(key);
  return parts.join('+');
}

export function matchesShortcut(
  event: ShortcutEvent,
  shortcut: string,
): boolean {
  const parts = shortcut.split('+');
  const key = parts[parts.length - 1]?.toLowerCase() ?? '';
  const hasCtrl = parts.includes('Ctrl');
  const hasAlt = parts.includes('Alt');
  const hasShift = parts.includes('Shift');
  return (
    event.key.toLowerCase() === key &&
    (event.ctrlKey || event.metaKey) === hasCtrl &&
    event.altKey === hasAlt &&
    event.shiftKey === hasShift
  );
}
