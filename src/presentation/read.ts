// SPDX-License-Identifier: MIT OR Apache-2.0
/** Copy a visual payload for drawing. This does not validate; the producer checks the document. */
import type {Visual} from '../extensions/visual';

const BASE='/extensions/umf.visual';
const EXTENSION='umf.visual';

export interface PresentationReadDiagnostic {code:string;path:string;message:string;severity:'error';}
export type PresentationReadResult={ok:true;visual:Visual}|{ok:false;diagnostics:PresentationReadDiagnostic[]};

const fail=(code:string,path:string,message:string):PresentationReadResult=>({ok:false,diagnostics:[{code,path,message,severity:'error'}]});

export function readPresentationVisual(document:unknown):PresentationReadResult {
 if(document===null||document===undefined||typeof document!=='object')return fail('PRESENTATION_DOCUMENT','/','Expected a UMF document.');
 const extensions=(document as {extensions?:unknown}).extensions;
 const payload=extensions&&typeof extensions==='object'&&!Array.isArray(extensions)?(extensions as Record<string,unknown>)[EXTENSION]:undefined;
 if(!payload||typeof payload!=='object'||Array.isArray(payload))return fail('PRESENTATION_DOCUMENT','/','The input is not a safely readable UMF document.');
 let serialized:string;
 try{serialized=JSON.stringify(payload);}catch{return fail('PRESENTATION_VISUAL',BASE,'The visual payload cannot be safely serialized.');}
 return {ok:true,visual:JSON.parse(serialized) as Visual};
}
