// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Node-only, opt-in check that the source paths a visual cites exist in a local git repository at one revision.
 * Reads local git objects only: no network, no working tree, no shell. Advisory, because `artifacts[]` is free text:
 * text that does not read as a repository path is reported as not checked, never as missing.
 */
import {execFile} from 'node:child_process';
import type {Document} from '@umf/core';
import {getVisual} from '../extensions/visual';

export interface SourcePathOptions {
 /** A directory inside the local git repository. Paths are read from the top of that repository. */
 repository:string;
 /** A commit, tag, or branch name. It may not start with `-`. */
 revision:string;
}
export interface SourcePathEntry {
 /** Where the document cites the path. */
 sourcePath:string;
 artifact:string;
 status:'found'|'missing'|'not-checked';
 /** The repository path that was looked up, without a line number or anchor. */
 path?:string;
 /** Why the text was not checked. */
 reason?:string;
}
export interface SourcePathDiagnostic {code:'SOURCE_PATH_REVISION'|'SOURCE_PATH_REPOSITORY';message:string;severity:'error'}
export type SourcePathResult=
 |{ok:true;commit:string;entries:SourcePathEntry[]}
 |{ok:false;diagnostics:SourcePathDiagnostic[]};

/** Run git with an argument array. A repository named by the environment would win over `-C`, so those names are removed. */
function git(repository:string,args:string[]):Promise<{ok:boolean;out:string;error:string}> {
 const {GIT_DIR:_dir,GIT_WORK_TREE:_tree,GIT_INDEX_FILE:_index,GIT_OBJECT_DIRECTORY:_objects,...env}=process.env;
 return new Promise(done=>{
  execFile('git',['-C',repository,...args],{encoding:'utf8',maxBuffer:1<<28,env:{...env,GIT_NO_LAZY_FETCH:'1',GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0'}},(error,out,stderr)=>done({ok:!error,out,error:stderr.trim()||error?.message||''}));
 });
}

function classify(artifact:string,known:ReadonlySet<string>,folders:ReadonlySet<string>):Pick<SourcePathEntry,'status'|'path'|'reason'> {
 // dot segments and doubled slashes read as the path without them; a leading `/` is kept, so that it still reads as not relative
 const tidy=(text:string)=>(text.startsWith('/')?'/':'')+text.split('/').filter(part=>part&&part!=='.').join('/');
 const whole=tidy(artifact.trim());
 const path=tidy(whole.replace(/#.*$/,'').replace(/(?::\d+(?:[-:]\d+)*)$/,''));
 const folder=/\/$/.test(artifact.trim());
 for(const candidate of [whole,path])if(known.has(candidate)&&(!folder||folders.has(candidate)))return {status:'found',path:candidate};
 const skip=(reason:string)=>({status:'not-checked' as const,reason});
 if(folder&&known.has(path))return skip('Names a folder, but this is a file.');
 if(!path)return skip('No path.');
 if(/\s/.test(path))return skip('Free text.');
 if(/^[a-z][a-z0-9+.-]*:/i.test(path))return skip('An address or label, not a path in the repository.');
 if(/^[/~]/.test(path)||path.split('/').includes('..'))return skip('Not relative to the top of the repository.');
 if(/[*?[\]{}<>|\\]/.test(path))return skip('A pattern, not one path.');
 if(!path.includes('/'))return skip('A bare name that is not at the top of the repository.');
 const first=path.slice(0,path.indexOf('/'));
 if(!known.has(first)&&(/^[^.].*\./.test(first)||!/\.[a-z][a-z0-9]*$/i.test(path)))return skip('Does not start with a folder of the repository.');
 return {status:'missing',path};
}

/** List every path cited in `artifacts[]` on groups, nodes, and edges, with whether it exists at `revision`. */
export async function checkSourcePaths(document:Document,options:SourcePathOptions):Promise<SourcePathResult> {
 const fail=(code:SourcePathDiagnostic['code'],message:string):SourcePathResult=>({ok:false,diagnostics:[{code,message,severity:'error'}]});
 const {repository,revision}=options;
 if(typeof revision!=='string'||!revision||revision.startsWith('-')||/[\u0000-\u001f]/.test(revision))return fail('SOURCE_PATH_REVISION','The revision must be a commit, tag, or branch name that does not start with "-".');
 if(typeof repository!=='string'||!repository||repository.includes('\0'))return fail('SOURCE_PATH_REPOSITORY','The repository must be a local directory.');
 const visual=getVisual(document);
 const top=await git(repository,['rev-parse','--git-dir']);
 if(!top.ok)return fail('SOURCE_PATH_REPOSITORY',top.error);
 const commit=await git(repository,['rev-parse','--verify','--quiet',revision+'^{commit}']);
 if(!commit.ok)return fail('SOURCE_PATH_REVISION','No commit '+JSON.stringify(revision)+' in this repository.');
 const id=commit.out.trim();
 const tree=await git(repository,['ls-tree','-r','-t','-z','--full-tree',id]);
 if(!tree.ok)return fail('SOURCE_PATH_REPOSITORY',tree.error);
 // each record is `<mode> <type> <object>\t<path>`; a folder is a tree, or a submodule
 const records=tree.out.split('\0').filter(Boolean).flatMap(record=>{const m=/^\d+ (\w+) \w+\t([\s\S]*)$/.exec(record);return m?[{type:m[1]!,path:m[2]!}]:[];});
 const known=new Set(records.map(r=>r.path)),folders=new Set(records.filter(r=>r.type!=='blob').map(r=>r.path));
 const entries:SourcePathEntry[]=[];
 for(const list of ['groups','nodes','edges'] as const)(visual[list]??[]).forEach((item,i)=>(item.artifacts??[]).forEach((artifact,j)=>{
  entries.push({sourcePath:`/extensions/umf.visual/${list}/${i}/artifacts/${j}`,artifact,...classify(artifact,known,folders)});
 }));
 return {ok:true,commit:id,entries};
}
