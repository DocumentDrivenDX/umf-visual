// SPDX-License-Identifier: MIT OR Apache-2.0
/** Checked presentation entry. Drawing without the full vocabulary check is `./draw`. */
import type {Document} from '@umf/core';
import {inspectVisual} from '../extensions/visual/index.js';
import {drawUncheckedPresentation,type PresentationDiagnostic,type PresentationFailure,type PresentationOptions,type PresentationResult} from './compile';
import {drawUncheckedArchitectureSvg,type ArchitectureSvgOptions,type ArchitectureSvgResult} from './architecture-svg';
import {drawUncheckedArchitectureHtml,type ArchitectureHtmlOptions,type ArchitectureHtmlResult} from './architecture-html';
import {drawUncheckedTimelineSvg,type TimelineSvgOptions,type TimelineSvgResult} from './timeline-svg';

export type {PresentationBackend,PresentationOptions,PresentationDiagnostic,PresentationExecution,PresentationElement,PresentationOmission,PresentationApproximation,PresentationPlan,PresentationFailure,PresentationResult} from './compile';
export type {TimelineSvgOptions,TimelineSvgResult} from './timeline-svg';
export type {ArchitectureSvgOptions,ArchitectureSvgResult} from './architecture-svg';
export type {ArchitectureHtmlOptions,ArchitectureHtmlResult,ArchitectureHtmlViewSummary} from './architecture-html';
export {buildArchitecturePptx,architecturePptxPayload,type ArchitecturePptxModel,type ArchitecturePptxPayload} from './architecture-pptx';
export {layoutArchitecture,type ArchLayout,type ArchBox,type ArchRoute,type ArchZone,type ArchImplicitEdge,type ArchPartLayout,type ArchProvider,type ArchOptions} from './architecture-layout';

const diag=(code:string,path:string,message:string):PresentationDiagnostic=>({code,path,message,severity:'error'});

/** Same refusal the 0.11.0 presentation compiler returned for a document `inspectVisual` does not accept. */
function checkedDocument(document:unknown):PresentationFailure|undefined {
 if(!document||typeof document!=='object')return {ok:false,diagnostics:[diag('PRESENTATION_DOCUMENT','/','Expected a UMF document.')]};
 let validation;
 try{validation=inspectVisual(document as Document);}catch{return {ok:false,diagnostics:[diag('PRESENTATION_DOCUMENT','/','The input is not a safely readable UMF document.')]};}
 if(!validation.valid||!validation.complete)return {ok:false,diagnostics:validation.diagnostics.map(item=>diag(item.code,item.path,item.message))};
 return undefined;
}

/** Compile an unchanged UMF document to native diagram source. This checks, then draws. */
export function compilePresentation(document:Document,options:PresentationOptions):PresentationResult {
 const refused=checkedDocument(document);
 if(refused)return refused;
 return drawUncheckedPresentation(document,options);
}

/** Draw a `flow`/`architecture` document as one self-contained SVG. This checks, then draws. */
export function renderArchitectureSvg(document:Document,options:ArchitectureSvgOptions={}):ArchitectureSvgResult {
 const width=options.width;
 if(width!==undefined&&(!Number.isFinite(width)||width<640||width>4000))return {ok:false,diagnostics:[diag('PRESENTATION_ARCHITECTURE_WIDTH','/','Architecture width must be a number from 640 to 4000.')]};
 const refused=checkedDocument(document);
 if(refused)return refused;
 return drawUncheckedArchitectureSvg(document,options);
}

/** Render one or more `flow`/`architecture` documents. This checks each document, then draws. */
export function renderArchitectureHtml(input:Document|Document[],options:ArchitectureHtmlOptions={}):ArchitectureHtmlResult {
 const docs=Array.isArray(input)?input:[input];
 if(!docs.length)return {ok:false,diagnostics:[diag('PRESENTATION_DOCUMENT','/','Expected at least one UMF document.')]};
 for(const doc of docs){const refused=checkedDocument(doc);if(refused)return refused;}
 return drawUncheckedArchitectureHtml(input,options);
}

/** Draw a `timeline`/`history` (or `milestones`) document. This checks, then draws. */
export function renderTimelineSvg(document:Document,options:TimelineSvgOptions={}):TimelineSvgResult {
 const width=options.width===undefined?560:options.width;
 if(!Number.isFinite(width)||width<320||width>1600)return {ok:false,diagnostics:[diag('PRESENTATION_TIMELINE_WIDTH','/','Timeline width must be a number from 320 to 1600.')]};
 const refused=checkedDocument(document);
 if(refused)return refused;
 return drawUncheckedTimelineSvg(document,options);
}
