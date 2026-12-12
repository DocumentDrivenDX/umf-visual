// SPDX-License-Identifier: MIT OR Apache-2.0
import {copyJson, pointer, UmfError, validateDocument, type Diagnostic, type Registry, type Validation} from '@umf/core';

/**
 * Public `copyJson` runs before native validation. umf-v0.10.18 reports the old
 * JSON refusals under new error classes: a non-JSON value is `UNSUPPORTED_VALUE`,
 * and a cycle is `RESOURCE_LIMIT` after the pointer has been unrolled. Those
 * become the located `NON_JSON` and `CYCLE` diagnostics. A nesting limit with
 * no repeated value, and every other engine failure, still throws. The engine
 * names the input root `document`; `copyJson` does not.
 */
const PREVIOUS_NON_JSON: Record<string, string> = {
  UNSUPPORTED_VALUE: 'Value is not JSON-compatible',
  UNSUPPORTED_OBJECT: 'Custom object prototype',
  UNSUPPORTED_KEY: 'Symbol keys are not JSON-compatible',
  ACCESSOR_PROPERTY: 'Hidden fields and accessors cannot be serialized faithfully',
  NON_ENUMERABLE_PROPERTY: 'Hidden fields and accessors cannot be serialized faithfully',
  SPARSE_OR_EXTENDED_ARRAY: 'Sparse arrays are not JSON values',
};

function documentPointer(path: string): string {
  if (path === '' || path === '/document') return '/';
  return path.startsWith('/document/') ? path.slice('/document'.length) : path;
}

function failureOf(error: unknown): {code: string; message: string; path: string} | undefined {
  if (error instanceof UmfError) return {code: error.code, message: error.message, path: error.path || ''};
  if (!error || typeof error !== 'object') return undefined;
  const value = error as {code?: unknown; message?: unknown; path?: unknown};
  if (typeof value.code !== 'string' || typeof value.message !== 'string') return undefined;
  return {code: value.code, message: value.message, path: typeof value.path === 'string' ? value.path : ''};
}

function located(code: string, path: string, message: string): Validation {
  const diagnostic: Diagnostic = {code, path: documentPointer(path), message, severity: 'error'};
  return {valid: false, complete: false, diagnostics: [diagnostic]};
}

/** The first pointer at which a value contains itself. Absent when nothing repeats. */
function cyclePointer(input: unknown): string | undefined {
  const active = new Set<object>();
  const visit = (value: unknown, path: string, depth: number): string | undefined => {
    if (value === null || typeof value !== 'object') return undefined;
    if (active.has(value)) return path;
    if (depth > 256) return undefined;
    active.add(value);
    if (Array.isArray(value)) {
      for (let index = 0; index < value.length; index++) {
        const found = visit(value[index], path + '/' + index, depth + 1);
        if (found) return found;
      }
    } else {
      for (const key of Object.keys(value)) {
        const found = visit((value as Record<string, unknown>)[key], path + '/' + pointer(key), depth + 1);
        if (found) return found;
      }
    }
    active.delete(value);
    return undefined;
  };
  return visit(input, '', 0);
}

export function admissionDiagnostic(error: unknown): Validation | undefined {
  const failure = failureOf(error);
  if (!failure) return undefined;
  if (failure.code === 'NON_JSON' || failure.code === 'CYCLE' || failure.code === 'NUMBER') return located(failure.code, failure.path, failure.message);
  const message = PREVIOUS_NON_JSON[failure.code];
  if (!message) return undefined;
  return located('NON_JSON', failure.path, message);
}

/** Run the public JSON copy before native validation. A returned validation is a refusal. */
export function admitDocument(document: unknown): Validation | undefined {
  try {
    copyJson(document);
    return undefined;
  } catch (error) {
    const failure = failureOf(error);
    if (failure?.code === 'RESOURCE_LIMIT') {
      const path = cyclePointer(document);
      if (path) return located('CYCLE', path, 'Cyclic value');
    }
    const diagnostic = admissionDiagnostic(error);
    if (diagnostic) return diagnostic;
    throw error;
  }
}

export function checkDocument(document: unknown, registry: Registry): Validation {
  const rejected = admitDocument(document);
  if (rejected) return rejected;
  try {
    return validateDocument(document, registry);
  } catch (error) {
    const diagnostic = admissionDiagnostic(error);
    if (diagnostic) return diagnostic;
    throw error;
  }
}
