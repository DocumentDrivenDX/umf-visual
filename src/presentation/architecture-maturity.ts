// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Feature-maturity stages for a flow/architecture diagram.
 * `maturity` is canonical. A statusLabel that names a stage, and an edge whose
 * status is decided, placeholder, or unknown, normalize to the same stage when
 * maturity is absent. Decision status (built/decided/placeholder/unknown) stays
 * a separate field.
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

const LABEL_RULES:readonly [RegExp,ArchitectureMaturity][]=[
 // A label such as "Pre-GA" or "not yet generally available" is not GA.
 [/(?<!\b(?:pre|non|not|not yet|until|before|toward|towards)[\s-]+)\b(?:general availability|generally available|ga)\b/i,'ga'],
 [/\bprivate[\s-]*preview\b/i,'private-preview'],
 [/\bpublic[\s-]*preview\b/i,'public-preview'],
 [/\bbeta\b/i,'beta'],
 [/\b(?:planned|experimental|experiment|roadmap)\b/i,'planned'],
 [/\bopen\b/i,'open']
];

function namedStage(value:string|undefined):ArchitectureMaturity|undefined {
 if(!value)return;
 const token=value.trim().toLowerCase().replace(/[\s_]+/g,'-');
 return (ARCHITECTURE_MATURITY as readonly string[]).includes(token)?token as ArchitectureMaturity:undefined;
}

/** Resolve the stage drawn and filtered for one node, part, or edge. */
export function resolveArchitectureMaturity(input:{maturity?:string;status?:string;statusLabel?:string;role?:'node'|'part'|'edge'}):ArchitectureMaturity|undefined {
 const explicit=namedStage(input.maturity);
 if(explicit)return explicit;
 if(input.statusLabel){
  for(const [pattern,stage] of LABEL_RULES)if(pattern.test(input.statusLabel))return stage;
 }
 if(input.role==='edge'&&(input.status==='decided'||input.status==='placeholder'||input.status==='unknown'))return 'planned';
 return undefined;
}
