// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Own a plain snapshot of a visual payload and refuse drawing hazards.
 * The vocabulary's `inspectVisual` checks stay on the checking entry: they import
 * the engine and assume a schema-typed value, so this is not a second validator.
 * Token lists match the visual schema's closed sets.
 */
import type {Visual} from '../extensions/visual';

const BASE='/extensions/umf.visual';
const EXTENSION='umf.visual';
const MAX_WORK=100_000;
const MAX_DEPTH=48;
const MAX_ARRAY=10_000;
const MAX_NODES=500;
const MAX_GROUPS=500;
const MAX_EDGES=10_000;
const MAX_OMISSIONS=1_000;
const MAX_TIER=1_000;
const MAX_COLUMNS=500;
const MAX_TEXT=100_000;
const MAX_SERIALIZED=250_000;

const NODE_ROLES=['actor','own','platform','external','store','document','process'] as const;
const GROUP_ROLES=['zone','boundary','lane','tier','region','foundation','phase','loop','alternative'] as const;
const STATUSES=['built','placeholder','decided','unknown'] as const;
const EMPHASES=['focus','muted'] as const;
const SHAPES=['rectangle','rounded-rectangle','ellipse','diamond','hexagon','cylinder','folded-corner','parallelogram','document','multiple-documents'] as const;
const SIDES=['north','east','south','west'] as const;
const KEYS=['pk','fk','uk'] as const;
const FLOW_DIRECTIONS=['LR','TB'] as const;
const TREE_DIRECTIONS=['LR','TB','bilateral'] as const;
const LAYOUT_KINDS=['flow','stack','grid','tree','circular'] as const;

export interface DrawDiagnostic {code:string;path:string;message:string;severity:'error';}
export type DrawFailure={ok:false;diagnostics:DrawDiagnostic[]};
export type DrawAdmission={ok:true;visual:Visual}|DrawFailure;

const fail=(code:string,path:string,message:string):DrawFailure=>({ok:false,diagnostics:[{code,path,message,severity:'error'}]});
const text=(value:unknown,path:string,label:string):DrawFailure|undefined=>{
 if(typeof value!=='string')return fail('PRESENTATION_DRAW',path,label+' must be text.');
 if(value.length>MAX_TEXT)return fail('PRESENTATION_SIZE',path,label+' exceeds the drawing text limit.');
 return undefined;
};
const oneOf=(value:unknown,path:string,label:string,allowed:readonly string[]):DrawFailure|undefined=>{
 if(typeof value!=='string'||!allowed.includes(value))return fail('PRESENTATION_DRAW',path,label+' must be one of '+allowed.join(', ')+'.');
 return undefined;
};
const whole=(value:unknown,path:string,label:string,max:number):DrawFailure|undefined=>{
 if(typeof value!=='number'||!Number.isInteger(value)||value<1||value>max)return fail('PRESENTATION_DRAW',path,label+' must be a whole number from 1 to '+max+'.');
 return undefined;
};

type Copy={ok:true;value:unknown}|DrawFailure;
function copyPlain(value:unknown,path:string,active:Set<object>,done:Map<object,unknown>,budget:{work:number},depth:number):Copy {
 if(budget.work++>MAX_WORK)return fail('PRESENTATION_SIZE',path,'The visual payload is too large to draw.');
 if(value===null||typeof value==='boolean')return {ok:true,value};
 if(typeof value==='string')return value.length>MAX_TEXT?fail('PRESENTATION_SIZE',path,'A text value exceeds the drawing text limit.'):{ok:true,value};
 if(typeof value==='number')return Number.isFinite(value)?{ok:true,value}:fail('PRESENTATION_DRAW',path,'A number must be finite.');
 if(typeof value!=='object')return fail('PRESENTATION_VISUAL',path,'The visual payload must be plain data.');
 if(active.has(value))return fail('PRESENTATION_VISUAL',path,'The visual payload cannot be safely serialized.');
 const previous=done.get(value);if(previous!==undefined)return {ok:true,value:previous};
 if(depth>MAX_DEPTH)return fail('PRESENTATION_SIZE',path,'The visual payload is too deep to draw.');
 const prototype=Object.getPrototypeOf(value);
 const array=Array.isArray(value);
 if(array?prototype!==Array.prototype:prototype!==Object.prototype&&prototype!==null)return fail('PRESENTATION_VISUAL',path,'The visual payload must be plain data.');
 active.add(value);
 if(array){
  const length=(value as unknown[]).length;
  if(!Number.isInteger(length)||length<0||length>MAX_ARRAY){active.delete(value);return fail('PRESENTATION_SIZE',path,'A list is too large to draw.');}
  const copy:unknown[]=[];
  done.set(value,copy);
  for(let index=0;index<length;index++){
   const descriptor=Object.getOwnPropertyDescriptor(value,String(index));
   if(!descriptor||!('value' in descriptor)){active.delete(value);return fail('PRESENTATION_VISUAL',path+'/'+index,'Hidden fields and accessors cannot be drawn.');}
   const child=copyPlain(descriptor.value,path+'/'+index,active,done,budget,depth+1);
   if(!child.ok){active.delete(value);return child;}
   copy.push(child.value);
  }
  active.delete(value);
  return {ok:true,value:copy};
 }
 const copy:Record<string,unknown>={};
 done.set(value,copy);
 for(const key of Object.keys(value)){
  const descriptor=Object.getOwnPropertyDescriptor(value,key);
  if(!descriptor||!('value' in descriptor)){active.delete(value);return fail('PRESENTATION_VISUAL',path+'/'+key,'Hidden fields and accessors cannot be drawn.');}
  const property=descriptor.value;
  if(typeof property==='function'||property===undefined)continue;
  const child=copyPlain(property,path+'/'+key,active,done,budget,depth+1);
  if(!child.ok){active.delete(value);return child;}
  copy[key]=child.value;
 }
 active.delete(value);
 return {ok:true,value:copy};
}

function isRecord(value:unknown):value is Record<string,unknown> {
 return !!value&&typeof value==='object'&&!Array.isArray(value);
}
function list(value:unknown,path:string,max:number,label:string):DrawFailure|unknown[]|undefined {
 if(value===undefined)return undefined;
 if(!Array.isArray(value))return fail('PRESENTATION_DRAW',path,label+' must be a list.');
 if(value.length>max)return fail('PRESENTATION_SIZE',path,label+' exceeds the drawing limit.');
 return value;
}

function checkLayout(layout:unknown,path:string):DrawFailure|undefined {
 if(layout===undefined)return undefined;
 if(!isRecord(layout))return fail('PRESENTATION_DRAW',path,'A layout must be an object.');
 const kind=oneOf(layout.kind,path+'/kind','Layout kind',LAYOUT_KINDS);if(kind)return kind;
 if(layout.kind==='grid'){const columns=whole(layout.columns,path+'/columns','Grid columns',MAX_COLUMNS);if(columns)return columns;}
 else if(layout.columns!==undefined)return fail('PRESENTATION_DRAW',path+'/columns','Only a grid layout has columns.');
 if(layout.direction!==undefined){
  const allowed=layout.kind==='tree'?TREE_DIRECTIONS:layout.kind==='flow'||layout.kind==='stack'?FLOW_DIRECTIONS:undefined;
  if(!allowed)return fail('PRESENTATION_DRAW',path+'/direction','This layout has no direction.');
  const direction=oneOf(layout.direction,path+'/direction','Layout direction',allowed);if(direction)return direction;
 }
 if(layout.order!==undefined){
  if(!Array.isArray(layout.order)||layout.order.length>MAX_EDGES)return fail('PRESENTATION_SIZE',path+'/order','Layout order is too large to draw.');
  for(let index=0;index<layout.order.length;index++){const id=text(layout.order[index],path+'/order/'+index,'Layout order');if(id)return id;}
 }
 return undefined;
}

function endpoint(value:unknown):string|undefined {
 if(typeof value!=='string'||value.length===0)return undefined;
 const hash=value.indexOf('#');
 return hash<0?value:value.slice(0,hash);
}

function parents(items:Record<string,unknown>[],path:string,noun:string):DrawFailure|undefined {
 const ids=new Set(items.map(item=>item.id as string));
 const state=new Map<string,number>();
 const visit=(id:string,at:string):DrawFailure|undefined=>{
  const mark=state.get(id);
  if(mark===1)return fail('PRESENTATION_DRAW',at,'A '+noun+' parent cycle cannot be drawn.');
  if(mark===2)return undefined;
  state.set(id,1);
  const item=items.find(candidate=>candidate.id===id)!;
  const parent=item.parent;
  if(parent!==undefined){
   if(typeof parent!=='string'||!ids.has(parent))return fail('PRESENTATION_DRAW',at+'/parent','A '+noun+' parent must name an existing '+noun+'.');
   const found=visit(parent,path+'/'+items.indexOf(items.find(candidate=>candidate.id===parent)!) );
   if(found)return found;
  }
  state.set(id,2);
  return undefined;
 };
 for(let index=0;index<items.length;index++){const found=visit(items[index]!.id as string,path+'/'+index);if(found)return found;}
 return undefined;
}

function checkVisualShape(visual:Record<string,unknown>):DrawFailure|undefined {
 const question=visual.question===undefined?undefined:text(visual.question,BASE+'/question','Question');if(question)return question;
 const title=visual.title===undefined?undefined:text(visual.title,BASE+'/title','Title');if(title)return title;
 if(typeof visual.question!=='string'&&typeof visual.title!=='string')return fail('PRESENTATION_DRAW',BASE,'A drawing needs a question or a title.');
 if(typeof visual.id!=='string')return fail('PRESENTATION_DRAW',BASE+'/id','A drawing needs a text id.');
 if(typeof visual.kind!=='string'||typeof visual.form!=='string')return fail('PRESENTATION_DRAW',BASE+'/kind','A drawing needs a text kind and form.');
 const layout=checkLayout(visual.layout,BASE+'/layout');if(layout)return layout;
 const omissions=list(visual.omissions,BASE+'/omissions',MAX_OMISSIONS,'Omissions');if(omissions&&!Array.isArray(omissions))return omissions;
 if(Array.isArray(omissions))for(let index=0;index<omissions.length;index++){const item=text(omissions[index],BASE+'/omissions/'+index,'An omission');if(item)return item;}
 const nodes=list(visual.nodes,BASE+'/nodes',MAX_NODES,'Nodes');if(nodes&&!Array.isArray(nodes))return nodes;
 const groups=list(visual.groups,BASE+'/groups',MAX_GROUPS,'Groups');if(groups&&!Array.isArray(groups))return groups;
 const edges=list(visual.edges,BASE+'/edges',MAX_EDGES,'Edges');if(edges&&!Array.isArray(edges))return edges;
 const nodeRecords:Record<string,unknown>[]=[];
 if(Array.isArray(nodes))for(let index=0;index<nodes.length;index++){
  const node=nodes[index],at=BASE+'/nodes/'+index;
  if(!isRecord(node))return fail('PRESENTATION_DRAW',at,'A node must be an object.');
  const id=text(node.id,at+'/id','A node id');if(id)return id;
  const label=text(node.label,at+'/label','A node label');if(label)return label;
  if(node.detail!==undefined){const detail=text(node.detail,at+'/detail','A node detail');if(detail)return detail;}
  if(node.role!==undefined){const role=oneOf(node.role,at+'/role','A node role',NODE_ROLES);if(role)return role;}
  if(node.status!==undefined){const status=oneOf(node.status,at+'/status','A node status',STATUSES);if(status)return status;}
  if(node.emphasis!==undefined){const emphasis=oneOf(node.emphasis,at+'/emphasis','A node emphasis',EMPHASES);if(emphasis)return emphasis;}
  if(node.shape!==undefined){const shape=oneOf(node.shape,at+'/shape','A node shape',SHAPES);if(shape)return shape;}
  if(node.group!==undefined&&typeof node.group!=='string')return fail('PRESENTATION_DRAW',at+'/group','A node group must be text.');
  if(node.parent!==undefined&&typeof node.parent!=='string')return fail('PRESENTATION_DRAW',at+'/parent','A node parent must be text.');
  if(node.ports!==undefined){
   if(!Array.isArray(node.ports)||node.ports.length>MAX_EDGES)return fail('PRESENTATION_SIZE',at+'/ports','A node has too many ports to draw.');
   for(let portIndex=0;portIndex<node.ports.length;portIndex++){
    const port=node.ports[portIndex];
    if(!isRecord(port))return fail('PRESENTATION_DRAW',at+'/ports/'+portIndex,'A port must be an object.');
    if(port.side!==undefined){const side=oneOf(port.side,at+'/ports/'+portIndex+'/side','A port side',SIDES);if(side)return side;}
   }
  }
  nodeRecords.push(node);
 }
 const groupRecords:Record<string,unknown>[]=[];
 if(Array.isArray(groups))for(let index=0;index<groups.length;index++){
  const group=groups[index],at=BASE+'/groups/'+index;
  if(!isRecord(group))return fail('PRESENTATION_DRAW',at,'A group must be an object.');
  const id=text(group.id,at+'/id','A group id');if(id)return id;
  const label=text(group.label,at+'/label','A group label');if(label)return label;
  if(group.role!==undefined){const role=oneOf(group.role,at+'/role','A group role',GROUP_ROLES);if(role)return role;}
  if(group.tier!==undefined){const tier=whole(group.tier,at+'/tier','A group tier',MAX_TIER);if(tier)return tier;}
  if(group.parent!==undefined&&typeof group.parent!=='string')return fail('PRESENTATION_DRAW',at+'/parent','A group parent must be text.');
  const groupLayout=checkLayout(group.layout,at+'/layout');if(groupLayout)return groupLayout;
  groupRecords.push(group);
 }
 const nodeIds=new Set(nodeRecords.map(node=>node.id as string));
 const groupIds=new Set(groupRecords.map(group=>group.id as string));
 for(let index=0;index<nodeRecords.length;index++){
  const node=nodeRecords[index]!,at=BASE+'/nodes/'+index;
  if(typeof node.group==='string'&&!groupIds.has(node.group))return fail('PRESENTATION_DRAW',at+'/group','A node group must name an existing group.');
 }
 const nodeCycle=parents(nodeRecords,BASE+'/nodes','node');if(nodeCycle)return nodeCycle;
 const groupCycle=parents(groupRecords,BASE+'/groups','group');if(groupCycle)return groupCycle;
 if(Array.isArray(edges))for(let index=0;index<edges.length;index++){
  const edge=edges[index],at=BASE+'/edges/'+index;
  if(!isRecord(edge))return fail('PRESENTATION_DRAW',at,'An edge must be an object.');
  const id=text(edge.id,at+'/id','An edge id');if(id)return id;
  const from=endpoint(edge.from),to=endpoint(edge.to);
  if(!from||!nodeIds.has(from))return fail('PRESENTATION_DRAW',at+'/from','An edge must start at an existing node.');
  if(!to||!nodeIds.has(to))return fail('PRESENTATION_DRAW',at+'/to','An edge must end at an existing node.');
  if(edge.label!==undefined){const label=text(edge.label,at+'/label','An edge label');if(label)return label;}
 }
 const annotations=list(visual.annotations,BASE+'/annotations',MAX_EDGES,'Annotations');if(annotations&&!Array.isArray(annotations))return annotations;
 if(Array.isArray(annotations)){
  for(let index=0;index<annotations.length;index++){
   const annotation=annotations[index],at=BASE+'/annotations/'+index;
   if(!isRecord(annotation))return fail('PRESENTATION_DRAW',at,'An annotation must be an object.');
   const id=text(annotation.id,at+'/id','An annotation id');if(id)return id;
   const body=text(annotation.text,at+'/text','Annotation text');if(body)return body;
  }
 }
 const structure=visual.structure;
 if(structure!==undefined){
  if(!isRecord(structure))return fail('PRESENTATION_DRAW',BASE+'/structure','Structure must be an object.');
  const entities=list(structure.entities,BASE+'/structure/entities',MAX_NODES,'Entities');if(entities&&!Array.isArray(entities))return entities;
  if(Array.isArray(entities))for(let index=0;index<entities.length;index++){
   const entity=entities[index],at=BASE+'/structure/entities/'+index;
   if(!isRecord(entity))return fail('PRESENTATION_DRAW',at,'An entity must be an object.');
   if(typeof entity.node!=='string'||!nodeIds.has(entity.node))return fail('PRESENTATION_DRAW',at+'/node','An entity must name an existing node.');
   if(!Array.isArray(entity.fields))return fail('PRESENTATION_DRAW',at+'/fields','Entity fields must be a list.');
   if(entity.fields.length>MAX_EDGES)return fail('PRESENTATION_SIZE',at+'/fields','An entity has too many fields to draw.');
   for(let fieldIndex=0;fieldIndex<entity.fields.length;fieldIndex++){
    const field=entity.fields[fieldIndex],fieldPath=at+'/fields/'+fieldIndex;
    if(!isRecord(field))return fail('PRESENTATION_DRAW',fieldPath,'A field must be an object.');
    const name=text(field.name,fieldPath+'/name','A field name');if(name)return name;
    if(field.type!==undefined){const type=text(field.type,fieldPath+'/type','A field type');if(type)return type;}
    if(field.keys!==undefined){
     if(!Array.isArray(field.keys)||field.keys.length>KEYS.length)return fail('PRESENTATION_DRAW',fieldPath+'/keys','Field keys must be a short list.');
     for(let keyIndex=0;keyIndex<field.keys.length;keyIndex++){const key=oneOf(field.keys[keyIndex],fieldPath+'/keys/'+keyIndex,'A field key',KEYS);if(key)return key;}
    }
   }
  }
 }
 const sequence=visual.sequence;
 if(sequence!==undefined&&isRecord(sequence)&&Array.isArray(sequence.participants)){
  if(sequence.participants.length>MAX_NODES)return fail('PRESENTATION_SIZE',BASE+'/sequence/participants','There are too many participants to draw.');
  const participantIds=new Set<string>();
  for(let index=0;index<sequence.participants.length;index++){
   const participant=sequence.participants[index],at=BASE+'/sequence/participants/'+index;
   if(!isRecord(participant))return fail('PRESENTATION_DRAW',at,'A participant must be an object.');
   const id=text(participant.id,at+'/id','A participant id');if(id)return id;
   const label=text(participant.label,at+'/label','A participant label');if(label)return label;
   if(participant.role!==undefined){const role=oneOf(participant.role,at+'/role','A participant role',NODE_ROLES);if(role)return role;}
   if(participant.status!==undefined){const status=oneOf(participant.status,at+'/status','A participant status',STATUSES);if(status)return status;}
   if(participant.emphasis!==undefined){const emphasis=oneOf(participant.emphasis,at+'/emphasis','A participant emphasis',EMPHASES);if(emphasis)return emphasis;}
   participantIds.add(participant.id as string);
  }
  if(Array.isArray(sequence.messages)){
   if(sequence.messages.length>MAX_EDGES)return fail('PRESENTATION_SIZE',BASE+'/sequence/messages','There are too many messages to draw.');
   for(let index=0;index<sequence.messages.length;index++){
    const message=sequence.messages[index],at=BASE+'/sequence/messages/'+index;
    if(!isRecord(message))return fail('PRESENTATION_DRAW',at,'A message must be an object.');
    if(typeof message.from!=='string'||!participantIds.has(message.from))return fail('PRESENTATION_DRAW',at+'/from','A message must start at an existing participant.');
    if(typeof message.to!=='string'||!participantIds.has(message.to))return fail('PRESENTATION_DRAW',at+'/to','A message must end at an existing participant.');
    if(message.label!==undefined){const label=text(message.label,at+'/label','A message label');if(label)return label;}
   }
  }
 }
 return undefined;
}

/** Copy the visual payload without calling getters or toJSON, then refuse drawing hazards. */
export function admitDrawingVisual(document:unknown):DrawAdmission {
 if(document===null||document===undefined||typeof document!=='object')return fail('PRESENTATION_DOCUMENT','/','Expected a UMF document.');
 const extensionsDescriptor=Object.getOwnPropertyDescriptor(document,'extensions');
 if(extensionsDescriptor&&!('value' in extensionsDescriptor))return fail('PRESENTATION_VISUAL','/extensions','Hidden fields and accessors cannot be drawn.');
 const extensions=extensionsDescriptor?.value;
 if(!isRecord(extensions))return fail('PRESENTATION_DOCUMENT','/','The input is not a safely readable UMF document.');
 const payloadDescriptor=Object.getOwnPropertyDescriptor(extensions,EXTENSION);
 if(payloadDescriptor&&!('value' in payloadDescriptor))return fail('PRESENTATION_VISUAL',BASE,'Hidden fields and accessors cannot be drawn.');
 const payload=payloadDescriptor?.value;
 if(!isRecord(payload))return fail('PRESENTATION_DOCUMENT','/','The input is not a safely readable UMF document.');
 const copied=copyPlain(payload,BASE,new Set(),new Map(),{work:0},0);
 if(!copied.ok)return copied;
 if(!isRecord(copied.value))return fail('PRESENTATION_DOCUMENT','/','The input is not a safely readable UMF document.');
 let serialized:string;
 try{serialized=JSON.stringify(copied.value);}catch{return fail('PRESENTATION_VISUAL',BASE,'The visual payload cannot be safely serialized.');}
 if(serialized.length>MAX_SERIALIZED)return fail('PRESENTATION_SIZE',BASE,'The visual payload exceeds the 250,000 UTF-16 code-unit presentation limit.');
 const shape=checkVisualShape(copied.value);if(shape)return shape;
 return {ok:true,visual:copied.value as Visual};
}
