// SPDX-License-Identifier: MIT OR Apache-2.0
/** The drawing entry. Each function checks with `inspectVisual`, then draws. */
export {compilePresentation,type PresentationBackend,type PresentationOptions,type PresentationDiagnostic,type PresentationExecution,type PresentationElement,type PresentationOmission,type PresentationApproximation,type PresentationPlan,type PresentationFailure,type PresentationResult} from './compile';
export {renderTimelineSvg,type TimelineSvgOptions,type TimelineSvgResult} from './timeline-svg';
export {renderArchitectureSvg,type ArchitectureSvgOptions,type ArchitectureSvgResult} from './architecture-svg';
export {renderArchitectureHtml,type ArchitectureHtmlOptions,type ArchitectureHtmlResult,type ArchitectureHtmlViewSummary} from './architecture-html';
export {buildArchitecturePptx,architecturePptxPayload,type ArchitecturePptxModel,type ArchitecturePptxPayload} from './architecture-pptx';
export {layoutArchitecture,type ArchLayout,type ArchBox,type ArchRoute,type ArchZone,type ArchImplicitEdge,type ArchPartLayout,type ArchProvider,type ArchOptions} from './architecture-layout';
