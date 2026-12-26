function decodeHex(value: string): string {
  const code = Number.parseInt(value, 16);
  return Number.isFinite(code) ? String.fromCharCode(code) : '';
}

export function rtfToMarkdown(bytes: ArrayBuffer): string {
  let text = new TextDecoder('windows-1252').decode(bytes);
  text = text.replace(/\{\\\*[^{}]*\}/g, '');
  text = text.replace(/\\'([0-9a-fA-F]{2})/g, (_match, hex: string) => decodeHex(hex));
  text = text.replace(/\\u(-?\d+)\??/g, (_match, value: string) => {
    const code = Number.parseInt(value, 10);
    return String.fromCharCode(code < 0 ? code + 65536 : code);
  });
  text = text.replace(/\\par[d]?\b/g, '\n\n');
  text = text.replace(/\\line\b/g, '\n');
  text = text.replace(/\\tab\b/g, '\t');
  text = text.replace(/\\[a-zA-Z]+-?\d* ?/g, '');
  text = text.replace(/\\[{}\\]/g, (value) => value.slice(1));
  text = text.replace(/[{}]/g, '');
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
