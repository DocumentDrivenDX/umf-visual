// SPDX-License-Identifier: MIT OR Apache-2.0
/** One Mermaid text escape for every presentation compiler. */
const mermaidChar = (char: string) => ({' ':'#32;','#':'#35;','&':'#38;','"':'#34;','<':'#60;','>':'#62;','|':'#124;',';':'#59;','(':'#40;',')':'#41;','[':'#91;',']':'#93;','{':'#123;','}':'#125;','\\':'#92;'} as Record<string, string>)[char] ?? char;

/** Encode Mermaid text. Newlines become `<br/>`. A `|` becomes `#124;` so it cannot open another statement. */
export function mermaidText(value: string): string {
  return value.replace(/\r/g, '').split('\n').map(line => Array.from(line, mermaidChar).join('')).join('<br/>');
}

/** Encode Mermaid stateDiagram text. Newlines stay newlines; the character escape matches `mermaidText`. */
export function mermaidStateText(value: string): string {
  return Array.from(value, mermaidChar).join('');
}
