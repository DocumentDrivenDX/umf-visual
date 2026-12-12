// SPDX-License-Identifier: MIT OR Apache-2.0
import {UmfError, validateDocument, type Diagnostic, type Registry, type Validation} from '@umf/core';

/**
 * umf-v0.10.18 rejects an integer outside the safe range while admitting the
 * document, before schema diagnostics. `Number.MAX_VALUE` is such an integer.
 * The engine names the input root `document`; visual diagnostics are pointers
 * into that document.
 */
export function checkDocument(document: unknown, registry: Registry): Validation {
 try {
  return validateDocument(document, registry);
 } catch (error) {
  if (!(error instanceof UmfError) || error.code !== 'NUMBER') throw error;
  const raw = error.path || '/';
  const path = raw.startsWith('/document/') ? raw.slice('/document'.length) : raw === '/document' ? '/' : raw;
  const diagnostic: Diagnostic = {code: error.code, path, message: error.message, severity: 'error'};
  return {valid: false, complete: false, diagnostics: [diagnostic]};
 }
}
