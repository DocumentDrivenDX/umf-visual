// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Feature-maturity stages and source links for a flow/architecture diagram.
 * `maturity` is canonical. Without it, a statusLabel counts only when it is a stage
 * name, optionally followed by a version or package qualifier, and an edge whose
 * status is decided, placeholder, or unknown is planned. Decision status
 * (built/decided/placeholder/unknown) stays a separate field.
 */
export const ARCHITECTURE_MATURITY=['ga','public-preview','beta','private-preview','open','planned'] as const;
export type ArchitectureMaturity=typeof ARCHITECTURE_MATURITY[number];

export const MATURITY_MENU_LABEL:Record<ArchitectureMaturity,string>={
 ga:'GA',
 'public-preview':'Public preview',
 beta:'Beta',
 'private-preview':'Private preview',
 open:'Open',
 planned:'Planned'
};
/** Short canvas mark. Menu labels stay the longer form. */
export const MATURITY_INDICATOR:Record<ArchitectureMaturity,string>={
 ga:'GA',
 'public-preview':'Preview',
 beta:'Beta',
 'private-preview':'Private',
 open:'Open',
 planned:'Planned'
};

/** Whole labels that name a stage. Anything else ("Planned GA", "Not planned", "Open issue") names none. */
const LABEL_STAGES:Readonly<Record<string,ArchitectureMaturity>>={
 ga:'ga','general availability':'ga','generally available':'ga',
 'public preview':'public-preview','public-preview':'public-preview',
 beta:'beta',
 'private preview':'private-preview','private-preview':'private-preview',
 open:'open',
 planned:'planned',experimental:'planned',experiment:'planned',roadmap:'planned'
};
/** A trailing version, "(0.x)" or "(0.1.0a3)", or hyphenated package name, "(umf-truss)". */
const QUALIFIER=/(?:\s+\(v?\d[\w.]*\)|\s+\([a-z][a-z0-9]*(?:-[a-z0-9]+)+\)|\s+v?\d+(?:\.\w+)+)$/;

function namedStage(value:string|undefined):ArchitectureMaturity|undefined {
 const token=value?.trim().toLowerCase().replace(/\s+/g,' ');
 if(!token)return;
 const stage=token.replace(QUALIFIER,'');
 // "(pre-ga)" or "(not-yet)" qualifies the stage away, so it is not read.
 if(stage!==token&&/\((?:pre|not|non|no)-/.test(token))return;
 return Object.hasOwn(LABEL_STAGES,stage)?LABEL_STAGES[stage]:undefined;
}

/**
 * The address a viewer may link to: an http, https, or mailto URL, or a same-site path
 * (relative, or starting with a single "/"). Undefined for everything else, including
 * protocol-relative addresses and any backslash, which browsers read as "/".
 */
export function architectureLinkTarget(href:string):string|undefined {
 const value=href.trim();
 if(!value||/[\u0000-\u001f\u007f\\]/.test(value)||value.startsWith('//'))return;
 const scheme=/^([a-z][a-z0-9+.-]*):/i.exec(value)?.[1]?.toLowerCase();
 if(scheme&&scheme!=='http'&&scheme!=='https'&&scheme!=='mailto')return;
 return value;
}

/** Resolve the stage drawn and filtered for one node, part, or edge. */
export function resolveArchitectureMaturity(input:{maturity?:string;status?:string;statusLabel?:string;role?:'node'|'part'|'edge'}):ArchitectureMaturity|undefined {
 const explicit=namedStage(input.maturity);
 if(explicit)return explicit;
 const labelled=namedStage(input.statusLabel);
 if(labelled)return labelled;
 if(input.role==='edge'&&(input.status==='decided'||input.status==='placeholder'||input.status==='unknown'))return 'planned';
 return undefined;
}
