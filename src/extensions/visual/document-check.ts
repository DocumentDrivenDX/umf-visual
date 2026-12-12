// SPDX-License-Identifier: MIT OR Apache-2.0
import {copyJson, pointer, UmfError, validateDocument, type Diagnostic, type Registry, type Validation} from '@umf/core';

/**
 * Public `copyJson` runs before native validation. umf-v0.10.18 reports the old
 * JSON refusals under new error classes. A check of document content returns a
 * located diagnostic for them and does not throw. A non-JSON value becomes
 * `NON_JSON`. A cycle is `RESOURCE_LIMIT` after the pointer has been unrolled
 * and becomes `CYCLE`. A `RESOURCE_LIMIT` with no repeated value becomes `LIMIT`
 * at the engine path. `SPARSE_OR_ACCESSOR_ARRAY` becomes `NON_JSON` at the engine
 * path. An engine failure outside these refusals still throws. The engine names
 * the input root `document`; `copyJson` does not.
 */
const PREVIOUS_NON_JSON: Record<string, string> = {
  UNSUPPORTED_VALUE: 'Value is not JSON-compatible',
  UNSUPPORTED_OBJECT: 'Custom object prototype',
  UNSUPPORTED_KEY: 'Symbol keys are not JSON-compatible',
  ACCESSOR_PROPERTY: 'Hidden fields and accessors cannot be serialized faithfully',
  NON_ENUMERABLE_PROPERTY: 'Hidden fields and accessors cannot be serialized faithfully',
  SPARSE_OR_EXTENDED_ARRAY: 'Sparse arrays are not JSON values',
  SPARSE_OR_ACCESSOR_ARRAY: 'Sparse arrays and indexed accessors are not admitted',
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

/** Stop the cycle walk before a deep or shared value can multiply the work. */
const CYCLE_WORK_LIMIT = 10_000;

/**
 * The first pointer at which a value contains itself. Absent when nothing repeats
 * or the walk reaches its work limit. Reads own data properties only, so a getter
 * is never called.
 */
function cyclePointer(input: unknown): string | undefined {
  const active = new Set<object>();
  const done = new Set<object>();
  let work = 0;
  const visit = (value: unknown, path: string): string | undefined => {
    if (value === null || typeof value !== 'object') return undefined;
    if (active.has(value)) return path;
    if (done.has(value)) return undefined;
    if (++work > CYCLE_WORK_LIMIT) return undefined;
    active.add(value);
    if (Array.isArray(value)) {
      const length = value.length;
      if (Number.isInteger(length) && length >= 0 && length <= CYCLE_WORK_LIMIT) {
        for (let index = 0; index < length; index++) {
          const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
          if (!descriptor || !('value' in descriptor)) continue;
          const found = visit(descriptor.value, path + '/' + index);
          if (found) return found;
        }
      }
    } else {
      for (const key of Object.keys(value)) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor || !('value' in descriptor)) continue;
        const found = visit(descriptor.value, path + '/' + pointer(key));
        if (found) return found;
      }
    }
    active.delete(value);
    done.add(value);
    return undefined;
  };
  return visit(input, '');
}

export function admissionDiagnostic(error: unknown): Validation | undefined {
  const failure = failureOf(error);
  if (!failure) return undefined;
  if (failure.code === 'NON_JSON' || failure.code === 'CYCLE' || failure.code === 'NUMBER') return located(failure.code, failure.path, failure.message);
  if (failure.code === 'RESOURCE_LIMIT') return located('LIMIT', failure.path, failure.message);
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
