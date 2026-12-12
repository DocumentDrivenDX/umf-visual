// SPDX-License-Identifier: MIT OR Apache-2.0
import {expect, test} from 'bun:test';
import {mermaidStateText, mermaidText} from '../../src/presentation/mermaid-text';

test('the shared Mermaid escape encodes a pipe and keeps state newlines', () => {
  expect(mermaidText('x|probe---|y')).toBe('x#124;probe---#124;y');
  expect(mermaidText('a\nb')).toBe('a<br/>b');
  expect(mermaidStateText('a|b')).toBe('a#124;b');
  expect(mermaidStateText('a\nb')).toBe('a\nb');
});
