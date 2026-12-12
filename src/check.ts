// SPDX-License-Identifier: MIT OR Apache-2.0
/** Load the engine and check one visual document. Drawing does not do this. */
import type {Document} from '@umf/core';
import {inspectVisual} from './extensions/visual/index.js';

export interface CheckVisualDiagnostic {code:string;path:string;message:string;severity:'error';}
export interface CheckVisualSuccess {ok:true;document:Document;}
export interface CheckVisualFailure {ok:false;diagnostics:CheckVisualDiagnostic[];}
export type CheckVisualResult=CheckVisualSuccess|CheckVisualFailure;

const diag=(code:string,path:string,message:string):CheckVisualDiagnostic=>({code,path,message,severity:'error'});

/** Return the same document when `inspectVisual` accepts it, or the diagnostics presentation used to return. */
export function checkVisual(document:unknown):CheckVisualResult {
 if(document===null||document===undefined||typeof document!=='object')return {ok:false,diagnostics:[diag('PRESENTATION_DOCUMENT','/','Expected a UMF document.')]};
 let validation;
 try{validation=inspectVisual(document as Document);}catch{return {ok:false,diagnostics:[diag('PRESENTATION_DOCUMENT','/','The input is not a safely readable UMF document.')]};}
 if(!validation.valid||!validation.complete)return {ok:false,diagnostics:validation.diagnostics.map(item=>diag(item.code,item.path,item.message))};
 return {ok:true,document:document as Document};
}
