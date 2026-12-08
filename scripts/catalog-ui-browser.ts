import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {join,resolve,sep,extname} from 'node:path';
import {compilePresentation} from '../src/presentation';

const TARGETS=['dot','mermaid','lini'];
type GalleryRender = {svgPath: string; svgSha256: string; rawSvgPath: string; rawSvgSha256: string};
const fullNativeClean=(render:any)=>Boolean(render?.ok&&render.svgPath&&/^[a-f0-9]{64}$/.test(render.svgSha256||'')&&!(render.nativeDiagnostics?.length));
const siteRoot=resolve('dist-site');
const baseUrl='https://umf.local/evidence.html';
const catalog=await Bun.file(join(siteRoot,'catalog.json')).json() as {schemaVersion:number;items:Array<any>;capabilities:Array<{format:string;profile:string;version:string}>;language:{schema:{sourcePath:string;sourceSha256:string;schema:any};forms:{sourcePath:string;sourceSha256:string;kinds:Array<{kind:string;forms:string[]}>}}};
const integrationCatalog=await Bun.file(join(siteRoot,'integrations.json')).json() as {schemaVersion:number;complete:boolean;counts:Record<string,number>;cases:Array<any>};
if(catalog.schemaVersion!==1||!Array.isArray(catalog.items)||catalog.items.length===0||!catalog.language?.schema?.schema||!catalog.language?.forms?.kinds)throw new Error('Build the site first; dist-site/catalog.json is missing or invalid.');
if(integrationCatalog.schemaVersion!==1||integrationCatalog.complete!==false||integrationCatalog.cases?.length!==6)throw new Error('Build the integration site first; dist-site/integrations.json is missing or invalid.');
const galleryText=await Bun.file(join(siteRoot,'gallery.json')).text();
const gallery=JSON.parse(galleryText) as {items:Array<{id:string;kind:string;form:string;featured:boolean;evidence:{path:string;sha256:string};document?:unknown;presentations:Record<string,GalleryRender>;excalidraw?:unknown}>};
const featured=gallery.items.filter(item=>item.featured);
const formExamples=catalog.items.filter(item=>item.sourcePath.startsWith('fixtures/visual/forms/'));
const formCount=catalog.language.forms.kinds.reduce((count,kind)=>count+kind.forms.length,0);
const secondaryCount=catalog.items.length-featured.length;
if(catalog.language.forms.kinds.length!==7||formCount!==23||catalog.items.length!==53)throw new Error('Expected independent totals of 7 kinds, 23 forms (22 with a catalog example), and 53 sample instances.');
if(gallery.items.length!==53||featured.length!==22||new Set(featured.map(item=>item.kind+'/'+item.form)).size!==22||
    Buffer.byteLength(galleryText)>256*1024||gallery.items.some(item=>item.document!==undefined))throw new Error('Gallery index is missing coverage or includes full evidence payloads');
for (const [index, example] of gallery.items.entries()) {
  const asset = example.evidence;
  if (!/^[a-z0-9][a-z0-9_-]*$/u.test(example.id) || !/^[a-f0-9]{64}$/u.test(asset.sha256) ||
      asset.path !== `example-evidence/${example.id}-${asset.sha256}.json`) throw Error('Invalid example evidence link');
  const expected = catalog.items[index];
  const bytes = await Bun.file(join(siteRoot, asset.path)).text();
  if (createHash('sha256').update(bytes).digest('hex') !== asset.sha256 || bytes !== JSON.stringify(expected)) {
    throw Error('Gallery evidence differs from the complete catalog for ' + example.id);
  }
  if (!Object.keys(example.presentations).length && !example.excalidraw) throw Error('Missing form presentation for ' + example.id);
  if (Boolean(example.excalidraw) !== expected.excalidraw.formPresentation) throw Error('Mislabelled Excalidraw route for ' + example.id);
  for (const [format, render] of Object.entries(example.presentations)) {
    const backend = format === 'dot' ? 'graphviz' : format === 'mermaid' ? 'mermaid' : 'lini';
    const plan = compilePresentation(expected.document, {backend});
    if (!plan.ok || plan.source !== expected.presentations[format]?.plan.source ||
        render.svgPath !== `renders/${example.id}-${format}-presentation-${render.svgSha256}.svg`) {
      throw Error('Gallery presentation does not match UMF compiler output for ' + example.id + '/' + format);
    }
    for (const [path, digest] of [[render.svgPath, render.svgSha256], [render.rawSvgPath, render.rawSvgSha256]]) {
      if (createHash('sha256').update(await Bun.file(join(siteRoot, path)).bytes()).digest('hex') !== digest) {
        throw Error('Gallery SVG hash mismatch at ' + path);
      }
    }
  }
}
const mime:Record<string,string>={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json;charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg'};
const browser=await chromium.launch({headless:true});
const verifiedArtifact=async(artifact:any)=>{
  if(!artifact||typeof artifact.path!=='string'||!/^integrations\/[A-Za-z0-9._/-]+$/.test(artifact.path)||artifact.path.split('/').some((part:string)=>part==='..')||!/^[a-f0-9]{64}$/i.test(artifact.sha256||''))return false;
  const file=Bun.file(resolve(siteRoot,`./${artifact.path}`));if(!(await file.exists()))return false;
  const actual=createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex');return actual===artifact.sha256;
};
const errors:string[]=[];
const exercised:string[]=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:1100}});
  page.on('pageerror',error=>errors.push(String(error)));
  const requests: string[] = [];
  page.on('request',request=>requests.push(new URL(request.url()).pathname));
  await page.route('https://umf.local/**',async route=>{
    const pathname=decodeURIComponent(new URL(route.request().url()).pathname);
    const path=resolve(siteRoot,`.${pathname==='/'?'/index.html':pathname}`);
    if(path!==siteRoot&&!path.startsWith(siteRoot+sep)){await route.fulfill({status:404,body:'Not found'});return;}
    const file=Bun.file(path);if(!(await file.exists())){await route.fulfill({status:404,body:'Not found'});return;}
    await route.fulfill({status:200,body:Buffer.from(await file.arrayBuffer()),contentType:mime[extname(path)]||'application/octet-stream',headers:{'cache-control':'no-store'}});
  });
  await page.goto(baseUrl,{waitUntil:'networkidle'});
  const expectedVersion=process.env.UMF_VISUAL_VERSION||(await Bun.file('package.json').json()).version;
  const stamped=await page.locator('.site-version').textContent();
  if(!stamped?.includes(expectedVersion))throw new Error(`Site footer shows "${stamped}", expected version ${expectedVersion}`);
  exercised.push('footer shows the release version');
  await page.waitForFunction(()=>((document.querySelector('#definition-list')?.children.length??0)>0));
  if (!requests.includes('/gallery.json') || requests.some(path=>path==='/catalog.json'||path.startsWith('/example-evidence/')||
      path==='/integrations.json'||path.startsWith('/excalidraw-import-'))) throw Error('Gallery startup fetched heavy evidence, integrations, or import code');
  exercised.push('compact index loads 22 forms without requesting example evidence, editor code, or integration data');
  const baselineRenderAssets=catalog.items.flatMap(item=>TARGETS.flatMap(target=>{
    const render=item.targets[target]?.render;
    return render?.ok&&render.svgPath?[{id:item.id,target,path:render.svgPath,sha256:render.svgSha256}]:[];
  }));
  const profileRenderAssets=catalog.items.flatMap(item=>(item.profileVariants||[]).flatMap((variant:any)=>[
    ...(variant.result?.render?.ok&&variant.result.render.svgPath?[{id:item.id,target:`${variant.format} complete`,path:variant.result.render.svgPath,sha256:variant.result.render.svgSha256}]:[]),
    ...(variant.diagramRender?.ok&&variant.diagramRender.svgPath?[{id:item.id,target:`${variant.format} focused`,path:variant.diagramRender.svgPath,sha256:variant.diagramRender.svgSha256}]:[])
  ]));
  const excalidrawAssets = await Promise.all(catalog.items.map(async item => {
    const example = item.excalidraw;
    const source = example?.source, render = example?.render;
    if (example?.profile !== 'umf.visual.excalidraw.presentation/1' || render?.nativeVersion !== '0.18.1' ||
        !render.chromium || render.elementCount < 3 || !example.approximations?.length || !Array.isArray(example.omissions) ||
        !/^[a-f0-9]{64}$/.test(source?.sha256) || !/^[a-f0-9]{64}$/.test(render?.svgSha256) ||
        source.path !== `excalidraw/${item.id}-${source.sha256}.excalidraw` ||
        render.svgPath !== `renders/${item.id}-excalidraw-${render.svgSha256}.svg`) {
      throw Error('Missing or invalid Excalidraw catalog receipt for ' + item.id);
    }
    const scene = await Bun.file(join(siteRoot, source.path)).text();
    const svg = await Bun.file(join(siteRoot, render.svgPath)).text();
    if (createHash('sha256').update(scene).digest('hex') !== source.sha256 ||
        createHash('sha256').update(svg).digest('hex') !== render.svgSha256 ||
        JSON.parse(scene).elements.length !== render.elementCount) {
      throw Error('Excalidraw source or render differs from the native receipt for ' + item.id);
    }
    return {id: item.id, target: 'Excalidraw', path: render.svgPath, sha256: render.svgSha256};
  }));
  const renderAssets=[...baselineRenderAssets,...profileRenderAssets,...excalidrawAssets];
  if(renderAssets.length<178)throw new Error(`Expected all 178 verified baseline and qualified profile SVG assets, saw ${renderAssets.length}`);
  const assetResults=await page.evaluate(async assets=>Promise.all(assets.map(asset=>new Promise<{id:string;target:string;ok:boolean;width:number;height:number;url:string}>(resolve=>{
    const image=new Image();const url=new URL(asset.path,location.href);if(asset.sha256)url.searchParams.set('v',asset.sha256);
    const finish=(ok:boolean)=>resolve({id:asset.id,target:asset.target,ok,width:image.naturalWidth,height:image.naturalHeight,url:url.href});
    image.onload=()=>finish(true);image.onerror=()=>finish(false);image.src=url.href;
  }))),renderAssets);
  const failedAssets=assetResults.filter(result=>!result.ok||result.width<=0||result.height<=0);
  if(failedAssets.length)throw new Error(`Native SVG previews failed browser image loading: ${JSON.stringify(failedAssets.slice(0,5))}`);
  exercised.push(`all ${renderAssets.length} native SVGs load in-browser with positive dimensions`);
  if(await page.locator('#kind-count').textContent()!=='07'||await page.locator('#form-count').textContent()!=='23')throw new Error('Language counts do not reflect canonical kinds/forms');
  if(await page.locator('.form-chip').count()!==23)throw new Error('Primary reference does not list all 23 canonical forms');
  const languageText=(await page.locator('#language').innerText()).toLowerCase();
  for(const token of ['nodes','edges','groups','sequence','structure','state','timeline','comparison','metric','question','visual 1.0.0','15','visual 1.1.0','500','10,000','narrower bounds'])if(!languageText.includes(token))throw new Error(`Language reference omitted schema concept or versioned limit: ${token}`);
  if(languageText.includes('beacon'))throw new Error('Application example leaked into language headings/reference');
  if(!(await page.locator('#language-provenance').innerText()).includes(catalog.language.schema.sourcePath))throw new Error('Schema provenance was not exposed');
  exercised.push('schema-backed language reference and separate kind/form counts');
  await page.locator('#integrations').scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.querySelectorAll('#integration-catalog .integration-case').length===6);
  if(await page.locator('#integration-catalog .integration-case').count()!==integrationCatalog.cases.length||integrationCatalog.cases.length!==6)throw new Error('Integration evidence section did not render all six independent witnesses');
  if(await page.locator('#integration-catalog .integration-target').count()!==integrationCatalog.cases.length*3)throw new Error('Integration evidence matrix does not show the three baseline targets per witness');
  if(await page.locator('#integration-catalog .integration-status.format-readback').count()!==integrationCatalog.counts.formatReadbacks)throw new Error('PPTX XML format-readback outcomes differ from the integration catalogue');
  if(await page.locator('#integration-catalog .integration-status.planned').count()!==integrationCatalog.counts.plannedTargets||await page.locator('#integration-catalog .integration-status.refused').count()!==integrationCatalog.counts.refusedTargets)throw new Error('Planned-target or opaque-case refusal totals differ from the integration catalogue');
  const integrationNotice=(await page.locator('#integration-catalog .integration-release-state').innerText()).toLowerCase();
  if(!integrationNotice.includes('not complete'))throw new Error('Integration section overstates native-host coverage or omits source-scoped evidence');
  const opaqueCard=page.locator('#integration-catalog .integration-case').filter({hasText:'opaque-stencils'});
  if(await opaqueCard.count()!==1||await opaqueCard.locator('.integration-status.refused').count()!==3||await opaqueCard.locator('a[download]').count()!==1)throw new Error('Opaque native-only witness incorrectly generated target output or a common UMF download');
  const expectedPowerPointArtifacts=integrationCatalog.cases.filter(item=>item.targets?.powerpoint?.artifact).length;
  if(await page.locator('#integration-catalog a[href*=".pptx"]').count()!==expectedPowerPointArtifacts)throw new Error('Downloadable PPTX format artifacts differ from the input evidence');
  const integrationLinks=integrationCatalog.cases.flatMap(item=>[item.downloads.nativeWitness,...(item.downloads.commonDocument?[item.downloads.commonDocument]:[]),...(item.targets.powerpoint.artifact?[item.targets.powerpoint.artifact]:[])]);
  for(const artifact of integrationLinks)if(!(await Bun.file(join(siteRoot,artifact.path)).exists()))throw new Error(`Integration download is missing: ${artifact.path}`);
  exercised.push('six-case integration gallery, truthful target evidence, opaque refusal, and downloadable artifacts');
  const sixTargets=page.locator('#six-target-matrix .six-target-card');
  await page.waitForFunction(()=>document.querySelectorAll('#six-target-matrix .six-target-card').length===6);
  if(await sixTargets.count()!==6)throw new Error('Six-destination preview matrix did not render all targets');
  const processCase=integrationCatalog.cases.find(item=>item.id==='process-documents-store');
  if(!processCase||await page.locator('#six-target-case-select').inputValue()!=='process-documents-store')throw new Error('Six-target matrix did not default to the shared process/document/store source');
  for(const [rendererId] of [['dot'],['mermaid'],['lini'],['powerpoint'],['google-slides'],['miro']]){
    if(await page.locator(`#six-target-matrix .six-target-card[data-target="${rendererId}"]`).count()!==1)throw new Error(`Six-target matrix is missing ${rendererId}`);
  }
  for(const target of processCase.rendererTargets||[]){
    const card=page.locator(`#six-target-matrix .six-target-card[data-target="${target.rendererId}"]`);
    const portable=['dot','mermaid','lini'].includes(target.rendererId);
    const legacyCard=portable?card.locator('.six-target-compatibility'):card;
    if(portable)await legacyCard.locator(':scope > summary').click();
    const expectedImage=target.preview?.state==='rendered'&&target.preview.sourceSha256===processCase.commonSha256&&target.preview.profileId===target.profileId&&target.preview.modelVersion===target.modelVersion&&target.preview.mappingVersion===target.mappingVersion&&Boolean(target.preview.inputArtifactSha256||target.preview.captureDigestSha256)&&Boolean(target.preview.asset?.sha256&&target.preview.asset?.mediaType&&target.preview.asset?.width>0&&target.preview.asset?.height>0);
    if(Boolean(await legacyCard.locator('.six-target-preview img').count())!==Boolean(expectedImage))throw new Error(`Six-target UI did not faithfully gate the ${target.rendererId} compatibility preview on its receipt`);
    if(target.preview?.rawAsset?.mediaType==='image/svg+xml'){
      if(await legacyCard.getByRole('link',{name:'Download exact engine SVG'}).count()!==1)throw new Error(`Six-target ${target.rendererId} display image does not expose the exact native SVG separately`);
    }
    const presentation=target.preview?.presentation||target.presentation;
    if(presentation?.id&&presentation?.version&&!(await legacyCard.getByText(`Display presentation · ${presentation.id} / ${presentation.version} · display treatment; source unchanged`).count()))throw new Error(`Six-target ${target.rendererId} presentation identity was hidden or mislabeled`);
    if(expectedImage){
      const image=legacyCard.locator('.six-target-preview img');await image.scrollIntoViewIfNeeded();
      await image.evaluate(async element=>{const image=element as HTMLImageElement;await image.decode();if(image.naturalWidth<=0||image.naturalHeight<=0)throw new Error('Preview image decoded without dimensions');});
    }
    if(portable)await legacyCard.locator(':scope > summary').click();
  }
  const canonicalPortable=processCase.fullRendererTargets||[];
  if(canonicalPortable.length!==3||new Set(canonicalPortable.map((target:any)=>target.rendererId)).size!==3)throw new Error('The shared process/document/store case must show exactly one canonical full-profile row for each portable renderer.');
  for(const target of canonicalPortable){
    const card=page.locator(`#six-target-matrix .six-target-card[data-target="${target.rendererId}"]`),preview=target.preview;
    if(!(await card.getByRole('heading',{name:new RegExp(`${target.rendererId} · full profile`,'i')}).count()))throw new Error(`Canonical ${target.rendererId} full-profile route is not the primary card.`);
    if(!(await card.locator(':scope > .six-target-compatibility > summary').innerText()).includes('Released native subset baseline'))throw new Error(`The ${target.rendererId} native baseline is not retained under a compatibility disclosure.`);
    const expectedImage=target.projection?.state==='emitted'&&target.projection?.status==='supported'&&target.wholeDocumentReadback?.state==='passed'&&target.wholeDocumentReadback?.mode==='strict'&&target.wholeDocumentReadback?.changes===0&&target.wholeDocumentReadback?.sourceSha256===target.sourceArtifact?.sha256&&target.wholeDocumentReadback?.documentSha256===target.stableBuild?.documentSha256&&target.sourceDocument?.sha256===processCase.commonSha256&&preview?.state==='rendered'&&preview.sourceSha256===processCase.commonSha256&&preview.profileId===target.profileId&&preview.modelVersion===target.modelVersion&&preview.mappingVersion===target.mappingVersion&&preview.inputArtifactSha256===target.focusedSourceArtifact?.sha256&&preview.asset?.mediaType==='image/svg+xml'&&Boolean(preview.asset?.sha256&&preview.asset?.width>0&&preview.asset?.height>0);
    if(Boolean(await card.locator(':scope > .full-profile-preview img').count())!==Boolean(expectedImage))throw new Error(`Canonical ${target.rendererId} image was not gated by its strict readback and matching native render evidence.`);
    if(expectedImage){
      const image=card.locator(':scope > .full-profile-preview img');await image.scrollIntoViewIfNeeded();
      await image.evaluate(async element=>{const image=element as HTMLImageElement;await image.decode();if(image.naturalWidth<=0||image.naturalHeight<=0)throw new Error('Canonical full-profile preview did not decode');});
      const asset=preview.asset;const assetPath=resolve(siteRoot,`./${asset.path}`);if(!(await Bun.file(assetPath).exists()))throw new Error(`Canonical ${target.rendererId} preview asset is missing: ${asset.path}`);
      for(const artifact of [target.sourceArtifact,target.focusedSourceArtifact,target.native?.complete?.svgArtifact,target.native?.focused?.svgArtifact,target.completePreview?.asset,target.preview?.asset])if(!(await verifiedArtifact(artifact)))throw new Error(`Canonical ${target.rendererId} source/render artifact is missing, unsafe, or does not match its SHA-256 receipt.`);
      if(await card.getByRole('link',{name:new RegExp(`Download complete ${target.rendererId} source`,'i')}).count()!==1||await card.getByRole('link',{name:'Download focused native SVG'}).count()!==1)throw new Error(`Canonical ${target.rendererId} route does not expose complete source and native render artifacts.`);
      const completeView=card.locator(':scope > .six-target-complete-render');if(await completeView.count()!==1)throw new Error(`Canonical ${target.rendererId} complete render is not available as a separate full-profile view.`);
      await completeView.locator(':scope > summary').click();
      const completeImage=completeView.locator('.full-profile-complete-preview img');await completeImage.scrollIntoViewIfNeeded();
      await completeImage.evaluate(async element=>{const image=element as HTMLImageElement;await image.decode();if(image.naturalWidth<=0||image.naturalHeight<=0)throw new Error('Complete full-profile render did not decode');});
      await completeView.locator(':scope > summary').click();
    }
    if(!(await card.locator('.six-target-details summary').filter({hasText:'Visual approximations'}).count()))throw new Error(`Canonical ${target.rendererId} route does not distinguish visual approximations from loss.`);
  }
  exercised.push('canonical full-profile DOT/Mermaid/Lini previews with strict readback, bound source/render artifacts, and released baselines in compatibility disclosures');
  for(const rendererId of ['dot','mermaid','lini','powerpoint','google-slides','miro']){
    const card=page.locator(`#six-target-matrix .six-target-card[data-target="${rendererId}"]`);
    if(!(await card.getByRole('heading',{level:3}).count()))throw new Error(`Six-target ${rendererId} card has no semantic heading`);
    if(!(await card.locator(':scope > .six-target-card-head > .six-target-badge').textContent())?.trim())throw new Error(`Six-target ${rendererId} projection status is not visible`);
    const primaryPreview=['dot','mermaid','lini'].includes(rendererId)?card.locator(':scope > .full-profile-preview'):card.locator(':scope > .six-target-preview');
    if(!(await primaryPreview.textContent())?.trim()&&!(await primaryPreview.locator('img').count()))throw new Error(`Six-target ${rendererId} preview state is not exposed`);
  }
  exercised.push('six-destination coverage matrix and receipt-gated preview slots');
  await page.getByRole('button',{name:'Use dark color theme'}).click();
  const darkCaption=await page.locator('.six-target-preview .six-target-render-meta').first().evaluate(element=>{
    const rgb=(value:string)=>value.match(/[\d.]+/g)?.slice(0,3).map(Number)||[0,0,0];
    const linear=(value:number)=>{const channel=value/255;return channel<=0.04045?channel/12.92:((channel+0.055)/1.055)**2.4;};
    const [r,g,b]=rgb(getComputedStyle(element).color),background=rgb(getComputedStyle(element.parentElement!).backgroundColor);
    const luminance=(values:number[])=>0.2126*linear(values[0]!)+0.7152*linear(values[1]!)+0.0722*linear(values[2]!);
    const l1=luminance([r!,g!,b!]),l2=luminance(background);
    return {ratio:(Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05),color:getComputedStyle(element).color,background:getComputedStyle(element.parentElement!).backgroundColor};
  });
  if(darkCaption.ratio<4.5||darkCaption.background!=='rgb(255, 255, 255)')throw new Error(`Dark-theme preview caption lacks readable contrast on the preserved white canvas: ${JSON.stringify(darkCaption)}`);
  await page.getByRole('button',{name:'Use light color theme'}).click();
  exercised.push('dark-theme captions meet 4.5:1 contrast on the white native image canvas');
  await page.locator('#six-target-section').scrollIntoViewIfNeeded();
  const viewerTrigger=page.locator('#six-target-matrix .six-target-card[data-target="dot"] .full-profile-preview .image-enlarge-button');
  if(await viewerTrigger.count()!==1)throw new Error('Rendered six-target card has no labelled enlarge control');
  const sourceUrl=await page.locator('#six-target-matrix .six-target-card[data-target="dot"] > .full-profile-preview img').evaluate(element=>(element as HTMLImageElement).currentSrc);
  await viewerTrigger.click();
  const imageViewer=page.locator('.image-viewer-dialog');await imageViewer.waitFor({state:'visible'});
  const viewerImage=imageViewer.locator('.image-viewer-image');await viewerImage.waitFor({state:'visible'});
  await viewerImage.evaluate(async element=>{const image=element as HTMLImageElement;await image.decode();if(image.naturalWidth<=0||image.naturalHeight<=0)throw new Error('Large viewer image failed to decode');});
  if(await viewerImage.evaluate(element=>(element as HTMLImageElement).currentSrc)!==sourceUrl)throw new Error('Large viewer did not use the receipt-backed preview image');
  await imageViewer.getByRole('button',{name:'Show image at 100 percent'}).click();
  const intrinsic=await viewerImage.evaluate(async element=>{const image=element as HTMLImageElement;const response=await fetch(image.currentSrc);const source=await response.text();const doc=new DOMParser().parseFromString(source,'image/svg+xml');const viewBox=(doc.documentElement.getAttribute('viewBox')||'').trim().split(/[\\s,]+/).map(Number);return {width:parseFloat(image.style.width),height:parseFloat(image.style.height),viewBox};});
  if(intrinsic.viewBox.length===4&&(Math.round(intrinsic.width)!==Math.round(intrinsic.viewBox[2])||Math.round(intrinsic.height)!==Math.round(intrinsic.viewBox[3])))throw new Error(`Viewer 100% scale ignored SVG viewBox dimensions: ${JSON.stringify(intrinsic)}`);
  await imageViewer.getByRole('button',{name:'Zoom in'}).click();
  if(!(await imageViewer.locator('.image-viewer-scale').textContent())?.includes('%'))throw new Error('Image viewer zoom controls did not update the scale readout');
  await imageViewer.getByRole('button',{name:'Open image viewer full screen'}).click();
  await page.waitForFunction(()=>document.fullscreenElement?.classList.contains('image-viewer-shell'));
  await imageViewer.getByRole('button',{name:'Exit image viewer full screen'}).waitFor({state:'visible'});
  const closeInFullscreen=await imageViewer.getByRole('button',{name:'Close image preview'}).isVisible(),exitInFullscreen=await imageViewer.getByRole('button',{name:'Exit image viewer full screen'}).isVisible();
  if(!closeInFullscreen||!exitInFullscreen)throw new Error(`Full-screen viewer hid its close or exit controls (close=${closeInFullscreen}, exit=${exitInFullscreen}, fullscreen=${await page.evaluate(()=>document.fullscreenElement?.className||'none')})`);
  await imageViewer.getByRole('button',{name:'Exit image viewer full screen'}).click();
  await page.waitForFunction(()=>document.fullscreenElement===null);
  await page.locator('#image-viewer').screenshot({path:'.cache/catalog-ui-image-viewer.png'});
  await page.keyboard.press('Escape');await imageViewer.waitFor({state:'hidden'});
  if(await viewerTrigger.evaluate(element=>document.activeElement===element)!==true)throw new Error('Closing the image viewer did not restore focus to its trigger');
  exercised.push('accessible large image viewer, SVG viewBox 100% scale, zoom/full-screen controls, Escape and focus restoration');
  await page.locator('#six-target-section').screenshot({path:'.cache/catalog-ui-six-targets.png'});
  await page.locator('#six-target-case-select').selectOption('process-documents-store');
  await page.setViewportSize({width:375,height:812});
  await page.locator('#six-target-section').scrollIntoViewIfNeeded();
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw new Error('Six-target matrix overflows the 375px mobile viewport');
  const mobileTargetCards=await page.locator('#six-target-matrix .six-target-card').evaluateAll(cards=>cards.map(card=>{const rect=card.getBoundingClientRect();return {width:rect.width,scrollWidth:(card as HTMLElement).scrollWidth,clientWidth:(card as HTMLElement).clientWidth};}));
  if(mobileTargetCards.some(card=>card.width>375||card.scrollWidth>card.clientWidth+1))throw new Error(`Six-target cards overflow their mobile column: ${JSON.stringify(mobileTargetCards)}`);
  await page.locator('#six-target-matrix .six-target-card[data-target="dot"] .full-profile-preview .image-enlarge-button').click();
  await page.locator('.image-viewer-dialog').waitFor({state:'visible'});
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw new Error('Image viewer overflows the 375px mobile viewport');
  await page.keyboard.press('Escape');await page.locator('.image-viewer-dialog').waitFor({state:'hidden'});
  const caseSelect=page.getByLabel('Integration example');
  await caseSelect.selectOption('network-16x24');
  if(await caseSelect.inputValue()!=='network-16x24'||await page.locator('#six-target-matrix .six-target-card').count()!==6)throw new Error('Mobile example selector did not retain all six destination cards');
  for(const image of await page.locator('#six-target-matrix .six-target-preview img:visible').all()){
    await image.scrollIntoViewIfNeeded();await image.evaluate(async element=>{const image=element as HTMLImageElement;await image.decode();if(image.naturalWidth<=0||image.naturalHeight<=0)throw new Error('Mobile preview image decoded without dimensions');});
  }
  await page.locator('#six-target-section').scrollIntoViewIfNeeded();
  await page.locator('#six-target-section').screenshot({path:'.cache/catalog-ui-six-targets-mobile.png'});
  await caseSelect.selectOption('process-documents-store');
  exercised.push('six-target mobile matrix, visible status labels, accessible case selector and overflow checks');
  await page.setViewportSize({width:1440,height:1100});
  const count=await page.locator('.definition-card').count();
  if(count!==featured.length)throw new Error(`Expected ${featured.length} featured form example cards, saw ${count}`);
  const shown = await page.locator('.definition-card').evaluateAll(cards=>cards.map(card=>(card as HTMLElement).dataset.id));
  if (!featured.every(item=>shown.includes(item.id))) throw Error('Default gallery does not show one example per form');
  if(await page.locator('#coverage-grid .coverage-card').count()!==3)throw new Error('Expected three released native compatibility-profile summaries');
  await page.locator('.baseline-coverage-details').evaluate((details:any)=>{details.open=true;});
  for(const [index,target]of TARGETS.entries()){
    const results=catalog.items.map(item=>item.targets[target]);
    const rendered=results.filter(result=>result.render?.ok).length;
    const losses=results.filter(result=>result.ok).reduce((sum,result)=>sum+result.diagnostics.filter((diagnostic:any)=>diagnostic.loss).length,0);
    const expected=`${rendered} ordinary native renders · ${losses} reported losses in this narrower compatibility profile`;
    const actual=await page.locator('#coverage-grid .native-coverage').nth(index).innerText();
    if(actual!==expected)throw Error(`Native progress counters differ from catalog for ${target}: expected ${expected}, saw ${actual}`);
    const ordinaryProfile=`umf.visual.${target}/1`;
    const capability=catalog.capabilities.find(entry=>entry.format===target&&entry.profile===ordinaryProfile);
    if(!capability)throw Error(`Ordinary renderer capability ${ordinaryProfile} is missing from the catalog`);
    const capabilitySummary=page.locator('#coverage-grid .coverage-card').nth(index).locator('.capability-details summary');
    const summaryText=(await capabilitySummary.innerText()).trim();
    if(!summaryText.includes(ordinaryProfile)||!summaryText.includes(`v${capability.version}`))throw Error(`Coverage summary for ${target} selected the wrong profile or mapping version: ${summaryText}`);
  }
  exercised.push('native counts remain separate from losses and coverage summaries name exact ordinary profiles and mapping versions');
  const firstCard = page.locator('.definition-card').first();
  if (!(await firstCard.getByRole('heading', {level: 3}).textContent()) ||
      await firstCard.locator('.example-renderer[aria-pressed="true"]').count() !== 1) {
    throw new Error('Example card did not lead with its title and selected preview renderer');
  }
  await mkdir('.cache',{recursive:true});
  await page.screenshot({path:'.cache/catalog-ui-desktop.png'});
  exercised.push('desktop catalogue screenshot');
  const openFirstCard=page.locator('.definition-main').first();await openFirstCard.focus();await page.keyboard.press('Enter');
  await page.locator('#detail-dialog').waitFor({state:'visible'});
  if(await page.getByRole('button',{name:/View evidence for /}).count()!==featured.length)throw new Error('Each catalog example must expose its own keyboard-focusable details button');
  if (requests.filter(path=>path.startsWith('/example-evidence/')).length!==1) throw Error('Opening the first example did not load exactly one evidence payload.');
  await page.locator('#close-detail').click();
  exercised.push('catalog cards provide a separate keyboard-accessible details button');

  const first=formExamples[0];
  await page.locator('#search').fill(first.id);
  if(await page.locator('.definition-card').count()!==1)throw new Error('Search did not isolate a definition by ID');
  const firstRelease=first.preferredRelease;
  const firstRenderer = {dot: 'Graphviz', mermaid: 'Mermaid', lini: 'Lini'}[firstRelease?.format as 'dot' | 'mermaid' | 'lini'] || 'Graphviz';
  await page.locator('.definition-card').getByRole('button', {name: firstRenderer, exact: true}).click();
  await page.locator('.definition-main').click();
  await page.locator('#detail-dialog').waitFor({state:'visible'});
  if(new URL(page.url()).searchParams.get('target')!==(firstRelease?.format||'dot'))throw new Error('Opening a sample did not select its preferred native target');
  const firstFullVariant=firstRelease&&first.fullProfileVariants?.find((variant:any)=>variant.format===firstRelease.format&&variant.result?.status==='supported'&&variant.result?.ok&&fullNativeClean(variant.result?.render)&&fullNativeClean(variant.diagramRender)&&!(variant.result?.diagnostics||[]).some((d:any)=>d.loss||d.severity==='error'));
  const firstPreferredVariant=firstFullVariant||firstRelease&&first.profileVariants?.find((variant:any)=>variant.format===firstRelease.format&&variant.profileId===firstRelease.profileId);
  if(firstPreferredVariant){
    if(new URL(page.url()).searchParams.get('profile')!==firstPreferredVariant.profileId)throw new Error('Opening the preferred full or annotation profile did not add its profile deep link');
    if(await page.locator('#profile-select').inputValue()!==firstPreferredVariant.profileId)throw new Error('Preferred canonical profile was not selected in the profile control');
    const diagram=page.locator('#target-panel .render-preview img');await diagram.waitFor({state:'visible'});
    await page.waitForFunction(()=>{const img=document.querySelector('#target-panel .render-preview img') as HTMLImageElement|null;return !!img&&img.complete&&img.naturalWidth>0&&img.naturalHeight>0});
    if(firstFullVariant){if(!(await page.locator('#target-panel').getByText('FULL INTERCHANGE PROFILE · STRICT RENDER QUALIFIED').count()))throw new Error('Preferred full-profile route was not explicitly distinguished from the baseline');}
    else if(!(await page.locator('#target-panel').getByText('QUALIFIED ANNOTATION PROFILE · PREFERRED RELEASE').count()))throw new Error('Preferred annotation profile was not explicitly distinguished from the baseline');
    await page.getByRole('tab',{name:firstFullVariant?'Complete native view':'Complete annotated view'}).click();
    if(firstFullVariant){const description=await page.locator('#target-panel .profile-view-note').innerText();const represented=firstFullVariant.representation?.tier==='native-profile'?description.includes('Whole-document readback is verified'):description.includes('readable typed property records');if(!represented)throw new Error('Complete full-profile view description does not match its native-profile or primitive route.');}
    else if(!(await page.locator('#target-panel').getByText(/Complete view: all readable native annotations are included/).count()))throw new Error('Complete annotation view was not described');
    const complete=page.locator('#target-panel .render-preview img');await page.waitForFunction(()=>{const img=document.querySelector('#target-panel .render-preview img') as HTMLImageElement|null;return !!img&&img.complete&&img.naturalWidth>0&&img.naturalHeight>0});
    if(!(await page.locator('#target-panel .profile-native-source').count()))throw new Error('Complete native interchange source was not available');
    await page.locator('#target-panel .profile-coverage:not(.profile-approximations) > summary').click();
    if(!(await page.locator('#target-panel .profile-coverage tbody tr').count()))throw new Error('Annotated field coverage was not displayed');
    const completeBounds=await complete.evaluate(element=>{const rect=element.getBoundingClientRect();const parent=element.parentElement!.getBoundingClientRect();return {width:rect.width,height:rect.height,parentWidth:parent.width,parentHeight:parent.height}});
    if(completeBounds.width<=0||completeBounds.height<=0||completeBounds.width>completeBounds.parentWidth||completeBounds.height>completeBounds.parentHeight)throw new Error(`Complete native render is not scaled into its view: ${JSON.stringify(completeBounds)}`);
    await page.locator('#profile-select').selectOption('native');
    if(new URL(page.url()).searchParams.has('profile'))throw new Error('Native baseline selection retained the annotation profile URL parameter');
    if(new URL(page.url()).searchParams.get('view')!=='native')throw new Error('Explicit native baseline selection did not persist its view mode');
    if(!(await page.locator('#baseline-label').innerText()).includes('NATIVE BASELINE'))throw new Error('Native baseline tab is not distinguished from the annotation profile');
    exercised.push('preferred canonical full profile, complete view, coverage, native source and ordinary baseline access');
  }
  if(new URL(page.url()).searchParams.has('profile')&& !firstPreferredVariant)throw new Error('An unqualified target was mislabeled as an annotation profile');
  const sourceText=await page.locator('#umf-source').textContent();
  if(sourceText!==JSON.stringify(first.document,null,2))throw new Error('UMF definition source was not shown faithfully');
  await page.screenshot({path:'.cache/catalog-ui-detail.png'});
  await page.getByRole('tab',{name:'Mermaid'}).click();
  if(!new URL(page.url()).searchParams.has('id')||new URL(page.url()).searchParams.get('target')!=='mermaid')throw new Error('Target selection did not update the deep link');
  if(new URL(page.url()).searchParams.has('profile'))throw new Error('Native baseline target selection retained the optional profile parameter');
  if(await page.locator('#tab-mermaid').getAttribute('tabindex')!=='0'||await page.locator('#tab-dot').getAttribute('tabindex')!=='-1')throw new Error('Selected target tab did not receive the roving tab stop');
  await page.getByRole('tab',{name:'Lini'}).focus();
  await page.keyboard.press('ArrowRight');
  if(new URL(page.url()).searchParams.get('target')!=='excalidraw')throw new Error('Arrow-key Excalidraw target navigation failed');
  if(await page.locator('#tab-excalidraw').getAttribute('tabindex')!=='0')throw new Error('Excalidraw tab did not receive the roving tab stop');
  const excalidrawPreview = page.locator('#target-panel img');
  await excalidrawPreview.waitFor();
  if (!(await excalidrawPreview.evaluate(image => (image as HTMLImageElement).decode().then(() => true))) ||
      !(await page.getByRole('link', {name: 'Download .excalidraw'}).getAttribute('href'))?.endsWith('.excalidraw') ||
      !await page.locator('#target-panel').getByText('Fields retained in UMF source', {exact: false}).count()) {
    throw Error('Excalidraw example lacks its preview, download or projection disclosure.');
  }
  await page.keyboard.press('ArrowRight');
  if(new URL(page.url()).searchParams.get('target')!=='dot'||await page.locator('#tab-dot').getAttribute('tabindex')!=='0')throw new Error('Keyboard target selection did not wrap to DOT');
  await page.locator('#close-detail').click();
  await page.locator('#search').fill(gallery.items.find(item=>item.form==='milestones')!.id);
  await page.locator('.definition-card').getByRole('button', {name: 'Excalidraw', exact: true}).click();
  await page.locator('.definition-main').click();
  await page.locator('#detail-dialog').waitFor();
  if(new URL(page.url()).searchParams.get('target')!=='excalidraw')throw new Error('Example card did not open its Excalidraw preview');
  await page.reload();
  await page.locator('#detail-dialog').waitFor({state:'visible'});
  if(await page.locator('#tab-excalidraw').getAttribute('aria-selected')!=='true')throw new Error('Excalidraw deep link lost its target');
  exercised.push(`Excalidraw scenes retained in evidence for all ${excalidrawAssets.length} examples across ${formCount} forms`);
  await page.locator('#close-detail').click();
  await page.goto(`${baseUrl}?id=${encodeURIComponent(first.id)}&target=mermaid`);
  await page.locator('#detail-dialog').waitFor({state:'visible'});
  if(!(await page.getByRole('tab',{name:'Mermaid'}).getAttribute('aria-selected')==='true'))throw new Error('Initial deep link did not restore its selected target');
  if(new URL(page.url()).searchParams.get('view')!=='native')throw new Error('Unqualified target deep link did not resolve to native view');
  await page.locator('#close-detail').click();

  const mermaidProfile=formExamples.find(item=>item.profileVariants?.some((variant:any)=>variant.format==='mermaid'&&variant.result?.ok&&variant.diagramRender?.ok));
  if(mermaidProfile){
    const variant=mermaidProfile.profileVariants.find((candidate:any)=>candidate.format==='mermaid'&&candidate.result?.ok&&candidate.diagramRender?.ok);
    await page.goto(`${baseUrl}?id=${encodeURIComponent(mermaidProfile.id)}&target=mermaid&profile=${encodeURIComponent(variant.profileId)}&view=diagram`);
    await page.locator('#detail-dialog').waitFor({state:'visible'});
    if(await page.locator('#profile-select').inputValue()!==variant.profileId||new URL(page.url()).searchParams.get('profile')!==variant.profileId)throw new Error('Qualified Mermaid profile was not restored from its deep link');
    const image=page.locator('#target-panel .render-preview img');await image.waitFor({state:'visible'});
    await page.waitForFunction(()=>{const img=document.querySelector('#target-panel .render-preview img') as HTMLImageElement|null;return !!img&&img.complete&&img.naturalWidth>0&&img.naturalHeight>0});
    if(!(await page.locator('#target-panel').getByText(/mapping 0\.1\.0/).count()))throw new Error('Qualified Mermaid profile mapping version was not shown');
    await page.getByRole('tab',{name:'Complete annotated view'}).click();
    if(new URL(page.url()).searchParams.get('view')!=='complete')throw new Error('Mermaid complete-view intent was not persisted');
    await page.reload();await page.locator('#detail-dialog').waitFor({state:'visible'});
    if(new URL(page.url()).searchParams.get('profile')!==variant.profileId||new URL(page.url()).searchParams.get('view')!=='complete')throw new Error('Mermaid annotation profile and complete view did not survive reload');
    const sourceDetails=page.locator('#target-panel .profile-complete-source');await sourceDetails.locator('summary').click();
    const download=page.waitForEvent('download');await sourceDetails.getByRole('button',{name:'Download annotated source'}).click();
    if(!(await download).suggestedFilename().endsWith('.mmd'))throw new Error('Annotated Mermaid download used the wrong extension');
    exercised.push('qualified Mermaid annotation preview, exact profile/view deep link, and source download');
    await page.locator('#close-detail').click();
  }

  const dualProfile=formExamples.find(item=>item.profileVariants?.some((variant:any)=>variant.format==='dot'&&variant.result?.ok)&&item.profileVariants?.some((variant:any)=>variant.format==='lini'&&variant.result?.ok)&&!item.profileVariants?.some((variant:any)=>variant.format==='mermaid'&&variant.result?.ok));
  if(dualProfile){
    const dotVariant=dualProfile.profileVariants.find((variant:any)=>variant.format==='dot'),liniVariant=dualProfile.profileVariants.find((variant:any)=>variant.format==='lini');
    await page.goto(`${baseUrl}?id=${encodeURIComponent(dualProfile.id)}&target=dot&profile=${encodeURIComponent(dotVariant.profileId)}&view=complete`);
    await page.locator('#detail-dialog').waitFor({state:'visible'});
    if(new URL(page.url()).searchParams.get('view')!=='complete'||new URL(page.url()).searchParams.get('profile')!==dotVariant.profileId)throw new Error('Exact annotation deep link did not preserve its profile and complete view');
    await page.getByRole('tab',{name:'Lini'}).click();
    if(new URL(page.url()).searchParams.get('view')!=='complete'||new URL(page.url()).searchParams.get('profile')!==liniVariant.profileId)throw new Error('Target switch did not preserve qualified complete-view intent and select the target-compatible profile');
    await page.reload();await page.locator('#detail-dialog').waitFor({state:'visible'});
    if(new URL(page.url()).searchParams.get('view')!=='complete'||new URL(page.url()).searchParams.get('profile')!==liniVariant.profileId||await page.locator('#view-complete').getAttribute('aria-selected')!=='true')throw new Error('Reload did not restore the qualified profile and complete view');
    await page.getByRole('tab',{name:'Mermaid'}).click();
    if(new URL(page.url()).searchParams.get('view')!=='complete'||new URL(page.url()).searchParams.has('profile'))throw new Error('Missing qualified target hid explicit annotation-view intent');
    if(!(await page.locator('#target-panel').getByText(/Qualified annotation view.*unavailable/i).count())||!(await page.locator('#target-panel').getByRole('button',{name:'Switch to Mermaid native baseline'}).count()))throw new Error('Missing qualified target silently fell back instead of offering an explicit baseline switch');
    await page.getByRole('button',{name:'Switch to Mermaid native baseline'}).click();
    if(new URL(page.url()).searchParams.get('view')!=='native'||!(await page.locator('#baseline-label').innerText()).includes('NATIVE BASELINE'))throw new Error('Explicit switch to baseline did not change the target view mode');
    await page.getByRole('tab',{name:'Lini'}).click();
    if(new URL(page.url()).searchParams.get('view')!=='native'||new URL(page.url()).searchParams.has('profile'))throw new Error('Baseline mode was not preserved across subsequent target changes');
    exercised.push('native/qualified target-mode consistency, unavailable qualified state, and view deep-link restoration');
    await page.locator('#close-detail').click();
  }

  const renamedCanary=catalog.items.find(item=>item.origin==='canary'&&item.sourcePath.endsWith('/canary-supported-flow.json'));
  if(renamedCanary){
    const legacyId='visual-canary-supported-flow';
    if(renamedCanary.id===legacyId)throw new Error('Canary identifier unexpectedly matches the legacy alias');
    await page.goto(`${baseUrl}?id=${legacyId}&target=dot`);
    await page.locator('#detail-dialog').waitFor({state:'visible'});
    if(new URL(page.url()).searchParams.get('id')!==renamedCanary.id)throw new Error('Legacy sample deep link did not canonicalize to the current ID');
    const canaryImage=page.locator('#target-panel .render-preview img');
    await canaryImage.waitFor({state:'visible'});
    await page.waitForFunction(()=>{const img=document.querySelector('#target-panel .render-preview img') as HTMLImageElement|null;return !!img&&img.complete&&img.naturalWidth>0&&img.naturalHeight>0});
    exercised.push('legacy sample deep link resolves to current ID and native SVG');
    await page.locator('#close-detail').click();
  }

  await page.locator('#preview-renderer').selectOption('mermaid');
  if(!await page.locator('.definition-card[data-renderer="mermaid"]').count() ||
     await page.locator('.definition-card:not([data-renderer="mermaid"])').count()){
    throw new Error('Gallery renderer filter did not select the actual Mermaid previews');
  }
  await page.locator('#reset-filters').click();
  if(await page.locator('.definition-card').count()!==featured.length)throw new Error('Reset button did not restore one example per form');
  const secondary = gallery.items.find(item=>!item.featured)!;
  await page.locator('#search').fill(secondary.id);
  if (await page.locator('.definition-card').count()!==1 ||
      await page.locator('.definition-card').getAttribute('data-id')!==secondary.id) throw Error('Search did not find an example outside the featured set');
  await page.locator('#search').fill('');
  await page.locator('#example-scope').click();
  await page.waitForFunction(expected=>document.querySelectorAll('.definition-card').length===expected,catalog.items.length);
  if(await page.locator('.definition-card').count()!==catalog.items.length)throw new Error('Expanded gallery did not include all sample instances');
  await page.locator('#example-scope').click();
  await page.waitForFunction(expected=>document.querySelectorAll('.definition-card').length===expected,featured.length);
  exercised.push('renderer filter, 53-example search and one-per-form gallery');

  const ladder = catalog.items.find(item => item.id === 'visual-forms-helix-request-ladder');
  const ladderDot = ladder?.fullProfileVariants?.find((variant:any) => variant.format === 'dot');
  if (!ladderDot?.diagramRender?.ok || ladder.targets.dot.status !== 'unsupported') {
    throw Error('Expected the request ladder fixture to distinguish its DOT baseline from its full-profile render');
  }
  await page.locator('#search').fill(ladder.id);
  const ladderCard = page.locator('.definition-card');
  if (await ladderCard.getByRole('button', {name: 'Graphviz', exact: true}).count() ||
      await ladderCard.getByRole('button', {name: 'Mermaid', exact: true}).count()) {
    throw Error('Interchange-only Graphviz or Mermaid routes appeared as ladder presentations');
  }
  await ladderCard.getByRole('img').evaluate(image => (image as HTMLImageElement).decode());
  await ladderCard.screenshot({path: '.cache/catalog-ladder-gallery.png'});
  await ladderCard.getByRole('button', {name: /View evidence for /}).click();
  await page.locator('#detail-dialog').waitFor();
  await page.locator('#tab-dot').click();
  if (new URL(page.url()).searchParams.get('profile') !== ladderDot.profileId) {
    throw Error('The full Graphviz interchange route is missing from evidence');
  }
  await page.locator('#profile-select').selectOption('native');
  if (!await page.locator('#target-panel').getByText('Unsupported', {exact:true}).count()) {
    throw Error('The narrower DOT baseline remains available under its own profile');
  }
  await page.locator('#close-detail').click();
  const sceneDownload = page.waitForEvent('download');
  await ladderCard.getByRole('link', {name: 'Download .excalidraw'}).click();
  if ((await sceneDownload).suggestedFilename() !== ladder.id + '.excalidraw') throw Error('The selected Excalidraw preview cannot be downloaded from the card');
  exercised.push('request ladder uses its form presentations and retains Graphviz interchange evidence');
  const loadedEvidence = requests.filter(path=>path.startsWith('/example-evidence/')).length;
  await ladderCard.getByRole('button', {name: /Compare views for /u}).click();
  const comparison = page.locator('#compare-dialog');
  await comparison.waitFor();
  const left = comparison.getByLabel('Left renderer');
  const right = comparison.getByLabel('Right renderer');
  if(await left.inputValue()!=='excalidraw'||await right.inputValue()!=='lini')throw Error('Compare did not preserve the clicked renderer and an alternative');
  await Promise.all((await comparison.getByRole('img').all()).map(image=>image.evaluate(node=>(node as HTMLImageElement).decode())));
  const rightPath = await comparison.getByRole('img').nth(1).getAttribute('src');
  if(!rightPath?.includes(ladder.presentations.lini.render.svgPath))throw Error('Comparison used the wrong renderer artifact');
  if(!await left.locator('option[value="lini"]').evaluate(option=>(option as HTMLOptionElement).disabled)) {
    throw Error('Comparison allowed both panels to select Lini');
  }
  const afterComparison = requests.filter(path=>path.startsWith('/example-evidence/')).length;
  if(afterComparison!==loadedEvidence)throw Error(`Comparison loaded full evidence (${loadedEvidence} → ${afterComparison})`);
  await comparison.screenshot({path:'.cache/gallery-compare-desktop.png'});
  await comparison.getByRole('button',{name:'View evidence for Lini'}).click();
  await page.locator('#detail-dialog').waitFor();
  if(new URL(page.url()).searchParams.get('target')!=='lini')throw Error('Comparison did not open evidence for its displayed renderer');
  const sourceDetails = page.locator('#gallery-presentation-source');
  await sourceDetails.locator('summary').click();
  if(await sourceDetails.locator('pre').textContent()!==ladder.presentations.lini.plan.source)throw Error('Evidence did not expose the exact gallery presentation source');
  await page.locator('#close-detail').click();

  const milestones = catalog.items.find(item=>item.form==='milestones');
  await page.locator('#search').fill(milestones.id);
  const milestoneCard = page.locator('.definition-card');
  await milestoneCard.getByRole('button', {name:'Graphviz', exact:true}).click();
  const fixedTimeline = milestones.presentations.dot;
  if(fixedTimeline.plan.execution?.layoutEngine!=='neato' ||
     !(await milestoneCard.getByRole('img').getAttribute('src'))?.includes(fixedTimeline.render.svgPath) ||
     !(await Bun.file(join(siteRoot,fixedTimeline.render.svgPath)).text()).includes('id="date_axis"')) {
    throw Error('Milestones did not use the Graphviz calendar axis');
  }
  await milestoneCard.getByRole('button', {name:'Mermaid', exact:true}).click();
  if (!(await milestoneCard.locator('.example-route').innerText()).includes('categorical spacing') ||
      !milestones.presentations.mermaid.plan.source.includes('block-beta')) throw Error('Mermaid milestones must disclose categorical spacing');
  await milestoneCard.getByRole('button', {name:'Excalidraw', exact:true}).click();
  const timelineScene = await Bun.file(join(siteRoot,milestones.excalidraw.source.path)).json();
  if (!timelineScene.elements.some((element:any)=>element.id==='timeline-axis') ||
      timelineScene.elements.some((element:any)=>element.type==='arrow')) throw Error('Excalidraw milestones drew a dependency graph');
  for (const form of ['bar','line','stat','meter']) {
    const example = catalog.items.find(item=>item.form===form);
    await page.locator('#search').fill(example.id);
    const chart = page.locator('.definition-card');
    if (await chart.getAttribute('data-renderer')!=='lini' ||
        !(await chart.getByRole('img').getAttribute('src'))?.includes(example.presentations.lini.render.svgPath) ||
        await chart.getByRole('button', {name:/^(Graphviz|Mermaid)$/u}).count()) throw Error('Metric gallery used an interchange fallback for '+form);
    await chart.getByRole('img').evaluate(image=>(image as HTMLImageElement).decode());
  }
  exercised.push('milestones use a calendar axis or disclosed date cards; acceptance metrics use chart presentations');

  const demo = page.locator('#excalidraw-demo');
  await demo.scrollIntoViewIfNeeded();
  await Promise.all((await demo.getByRole('img').all()).map(image=>image.evaluate(node=>(node as HTMLImageElement).decode())));
  if(requests.some(path=>path.startsWith('/excalidraw-import-')))throw Error('Demo import code loaded before interaction');
  await demo.getByRole('button',{name:'Import edited scene'}).click();
  await demo.getByText('Recovered UMF changes',{exact:true}).waitFor();
  if(await demo.locator('#demo-changes tr').count()!==2||
     !await demo.getByRole('cell',{name:'Gateway',exact:true}).count()||
     !await demo.getByRole('cell',{name:'client → queue',exact:true}).count()||
     !requests.some(path=>path.startsWith('/excalidraw-import-')))throw Error('Browser did not adopt the saved Excalidraw edits');
  await demo.screenshot({path:'.cache/gallery-excalidraw-demo.png'});
  const recovered = page.waitForEvent('download');
  await demo.getByRole('button',{name:'Download recovered UMF JSON'}).click();
  if ((await recovered).suggestedFilename()!=='request-path-recovered.json') throw Error('Recovered UMF could not be downloaded');
  exercised.push('two hash-bound renderer previews with independent selection and evidence; real browser Excalidraw import and UMF download');
  await page.goto(baseUrl+'#excalidraw-demo');
  await page.waitForFunction(()=>Math.abs(document.querySelector('#excalidraw-demo')!.getBoundingClientRect().top)<100);
  await page.goto(baseUrl);
  await page.locator('#reset-filters').click();

  const loss=catalog.items.find(item=>Object.values(item.targets).some((target:any)=>target.status==='reported-loss'));
  if(loss){const target=Object.entries(loss.targets).find(([,result]:any)=>result.status==='reported-loss')![0];await page.goto(`${baseUrl}?id=${encodeURIComponent(loss.id)}&target=${target}`);await page.locator('#detail-dialog').waitFor({state:'visible'});if(!(await page.locator('#target-panel').getByText('Reported loss').count()))throw new Error('Reported-loss status was not made explicit');exercised.push('reported-loss display');}
  const unsupported=catalog.items.find(item=>Object.values(item.targets).some((target:any)=>target.status==='unsupported'));
  if(unsupported){const target=Object.entries(unsupported.targets).find(([,result]:any)=>result.status==='unsupported')![0];await page.goto(`${baseUrl}?id=${encodeURIComponent(unsupported.id)}&target=${target}`);await page.locator('#detail-dialog').waitFor({state:'visible'});if(!(await page.locator('#target-panel').getByText('Unsupported').count()))throw new Error('Unsupported status was not made explicit');exercised.push('unsupported profile display');}
  const renderFailure=catalog.items.find(item=>TARGETS.some(target=>item.targets[target]?.render&&!item.targets[target].render.ok&&item.targets[target].render.error));
  if(renderFailure){const target=TARGETS.find(key=>renderFailure.targets[key]?.render&&!renderFailure.targets[key].render.ok&&renderFailure.targets[key].render.error)!;await page.goto(`${baseUrl}?id=${encodeURIComponent(renderFailure.id)}&target=${target}`);await page.locator('#detail-dialog').waitFor({state:'visible'});if(!(await page.locator('#target-panel').getByText(/Native render unavailable:/).count()))throw new Error('Native render failure details were hidden');if(!(await page.locator('#target-panel').getByText(/Renderer/).count()))throw new Error('Native renderer version was hidden on failure');exercised.push('native render failure and version display');}
  const rendered=catalog.items.find(item=>TARGETS.some(target=>item.targets[target]?.render?.ok&&item.targets[target]?.render?.svgPath));
  if(rendered){
    const target=TARGETS.find(key=>rendered.targets[key]?.render?.ok&&rendered.targets[key]?.render?.svgPath)!;
    await page.goto(`${baseUrl}?id=${encodeURIComponent(rendered.id)}&target=${target}`);
    const image=page.locator('.render-preview img');await image.waitFor({state:'visible'});await page.waitForFunction(()=>{const img=document.querySelector('.render-preview img') as HTMLImageElement|null;return !!img&&img.complete&&img.naturalWidth>0&&img.naturalHeight>0});
    const previewBounds=await image.evaluate(element=>{const rect=element.getBoundingClientRect();const parent=element.parentElement!.getBoundingClientRect();return {image:{width:rect.width,height:rect.height},container:{width:parent.width,height:parent.height}}});
    if(previewBounds.image.width<=0||previewBounds.image.height<=0||previewBounds.image.width>previewBounds.container.width||previewBounds.image.height>previewBounds.container.height)throw new Error(`Inline render preview did not scale into its container: ${JSON.stringify(previewBounds)}`);
    await page.screenshot({path:'.cache/catalog-ui-render.png'});
    const enlarge=page.locator('.render-preview .image-enlarge-button');
    if(await enlarge.count()!==1)throw new Error('Native detail render is missing its labelled enlarge control');
    await enlarge.click();await page.locator('#image-viewer').waitFor({state:'visible'});
    if(await page.locator('#image-viewer').getByRole('heading',{name:/DOT|Mermaid|Lini/}).count()!==1)throw new Error('Image viewer did not label the selected native render');
    if(rendered.targets[target].render.rawSvgPath&&rendered.targets[target].render.rawSvgSha256){
      const rawDownload=page.locator('#image-viewer').getByRole('link',{name:'Download exact engine SVG'});
      const rawHref=await rawDownload.getAttribute('href'),rawPath=rendered.targets[target].render.rawSvgPath as string;
      if(await rawDownload.count()!==1||!rawHref||!new URL(rawHref,baseUrl).pathname.endsWith(rawPath))throw new Error('Exact engine SVG was not exposed separately from the normalized display image');
      const rawFile=page.waitForEvent('download');await rawDownload.click();if(!(await rawFile).suggestedFilename().endsWith('.svg'))throw new Error('Exact engine SVG download did not retain its SVG filename');
    }
    await page.keyboard.press('Escape');await page.locator('#image-viewer').waitFor({state:'hidden'});
    if(await enlarge.evaluate(element=>document.activeElement===element)!==true)throw new Error('Detail viewer did not restore focus to its trigger');
    exercised.push('native SVG detail render loads and scales within preview');
    const svgUrl=new URL(rendered.targets[target].render.svgPath,baseUrl);if(rendered.targets[target].render.svgSha256)svgUrl.searchParams.set('v',rendered.targets[target].render.svgSha256);
    await page.route(svgUrl.href,route=>route.fulfill({status:404,body:'missing render fixture'}));
    await page.reload();await page.locator('.render-preview .render-error').waitFor({state:'visible'});
    await page.unroute(svgUrl.href);
    exercised.push('broken SVG asset shows an explicit error');
  }

  await page.goto(baseUrl);
  await page.locator('#search').fill('no-such-umf-definition-should-exist');
  if(!(await page.locator('#empty-state').isVisible()))throw new Error('Search empty state was not displayed');
  await page.locator('#empty-reset').click();
  if(await page.locator('.definition-card').count()!==featured.length)throw new Error('Clear filters did not restore form examples');
  exercised.push('empty state and clear filters');
  const sourceExample=catalog.items.find(item=>TARGETS.some(target=>typeof item.targets[target]?.source==='string'));
  if(sourceExample){
    const target=TARGETS.find(key=>typeof sourceExample.targets[key]?.source==='string')!;
    await page.goto(`${baseUrl}?id=${encodeURIComponent(sourceExample.id)}&target=${target}`);await page.locator('#detail-dialog').waitFor({state:'visible'});
    const downloadSource=page.waitForEvent('download');await page.getByRole('button',{name:'Download source'}).click();const sourceDownload=await downloadSource;
    if(!sourceDownload.suggestedFilename().endsWith(target==='mermaid'?'.mmd':target==='dot'?'.dot':'.lini'))throw new Error('Native source download used the wrong extension');
    const downloadUmf=page.waitForEvent('download');await page.getByRole('button',{name:'Download',exact:true}).click();if(!(await downloadUmf).suggestedFilename().endsWith('.json'))throw new Error('UMF JSON download was unavailable');
    exercised.push('native source and UMF JSON downloads');
  }
  await page.route('https://umf.local/gallery.json',route=>route.fulfill({status:404,body:'catalog missing'}));
  await page.goto(baseUrl);await page.locator('#load-error').waitFor({state:'visible'});
  await page.unroute('https://umf.local/gallery.json');
  exercised.push('catalog fetch failure state');
  await page.goto(baseUrl);
  await page.waitForFunction(()=>((document.querySelector('#definition-list')?.children.length??0)>0));
  await page.setViewportSize({width:375,height:812});
  const pageWidth=await page.evaluate(()=>document.documentElement.scrollWidth);
  if(pageWidth>375)throw new Error(`Integration page overflows a 375px mobile viewport (${pageWidth}px)`);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:'.cache/catalog-ui-mobile.png'});
  await page.locator('#search').fill(ladder.id);
  const mobileLadder = page.locator('.definition-card');
  await mobileLadder.getByRole('img').evaluate(image => (image as HTMLImageElement).decode());
  await mobileLadder.screenshot({path:'.cache/catalog-ladder-gallery-mobile.png'});
  if (await mobileLadder.evaluate(card => card.scrollWidth > card.clientWidth)) throw Error('Example card overflows on mobile');
  await mobileLadder.getByRole('button',{name:/Compare views for /u}).click();
  const mobileComparison=page.locator('#compare-dialog');
  await mobileComparison.waitFor();
  const mobilePanes=await mobileComparison.locator('.comparison-view').evaluateAll(panes=>panes.map(pane=>pane.getBoundingClientRect().top));
  if(mobilePanes.length!==2||mobilePanes[1]!<=mobilePanes[0]!)throw Error('Comparison panels did not stack on mobile');
  await mobileComparison.getByRole('button',{name:'Close comparison'}).click();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
  if(overflow)throw new Error('Mobile layout has horizontal page overflow');
  exercised.push('375px mobile layout');

  const testRender=catalog.items.flatMap(item=>TARGETS.map(target=>item.targets[target]?.render)).find(render=>render?.ok&&render.svgPath);
  if(testRender){
    const mockData=structuredClone(integrationCatalog);const mockCase=mockData.cases.find((item:any)=>item.id==='process-documents-store');
    const testAsset=mockCase.rendererTargets.find((target:any)=>target.rendererId==='dot')?.preview?.asset;if(!testAsset)throw new Error('No receipt-matched integration preview asset is available for the UI contract probe.');
    const mockTarget={rendererId:'dot',profileId:'synthetic.dot/1',modelVersion:'1.0.0',mappingVersion:'synthetic-map/1',projection:{state:'emitted',status:'reported-loss',diagnostics:[{code:'SIX_TARGET_TEST',message:'Synthetic UI contract probe'}],losses:[{path:'/extensions/umf.visual/nodes/0/role',representation:'retained-only'}]},preview:{state:'rendered',engine:'Graphviz',nativeVersion:'test-engine',sourceSha256:mockCase.commonSha256,profileId:'synthetic.dot/1',modelVersion:'1.0.0',mappingVersion:'synthetic-map/1',inputArtifactSha256:'a'.repeat(64),stage:'native-render',asset:testAsset},roundTrip:{state:'planned',stage:'UI test only',reason:'Synthetic browser test receipt'},artifacts:[{label:'test source package',path:mockCase.downloads.commonDocument.path,sha256:mockCase.downloads.commonDocument.sha256},testAsset]};
    mockCase.rendererTargets=[mockTarget];
    await page.route('https://umf.local/integrations.json',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(mockData)}));
    await page.goto(baseUrl,{waitUntil:'networkidle'});await page.locator('#integrations').scrollIntoViewIfNeeded();await page.waitForFunction(()=>document.querySelectorAll('#six-target-matrix .six-target-card').length===6);
    const dotCard=page.locator('#six-target-matrix .six-target-card[data-target="dot"]');
    const compatibility=dotCard.locator('.six-target-compatibility');await compatibility.locator(':scope > summary').click();
    if(await compatibility.locator('.six-target-preview img').count()!==1||!(await compatibility.innerText()).includes('Graphviz test-engine')||!(await compatibility.innerText()).includes('reported-loss')||!(await compatibility.getByRole('link',{name:'Download test source package'}).count())||!(await compatibility.getByRole('link',{name:'Download rendered preview (SVG)'}).count()))throw new Error('Compatibility renderer, actual loss, or distinct named artifacts were not shown together');
    await compatibility.locator('.six-target-details summary').filter({hasText:'Projection losses'}).click();
    if(!(await compatibility.getByText('/extensions/umf.visual/nodes/0/role').count()))throw new Error('Raw compatibility-target losses were suppressed');
    mockTarget.preview.sourceSha256='0'.repeat(64);
    await page.unroute('https://umf.local/integrations.json');
    await page.route('https://umf.local/integrations.json',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(mockData)}));
    await page.goto(baseUrl,{waitUntil:'networkidle'});await page.locator('#integrations').scrollIntoViewIfNeeded();await page.waitForFunction(()=>document.querySelectorAll('#six-target-matrix .six-target-card').length===6);
    const mismatchCard=page.locator('#six-target-matrix .six-target-card[data-target="dot"]');
    const mismatchCompatibility=mismatchCard.locator('.six-target-compatibility');await mismatchCompatibility.locator(':scope > summary').click();
    if(await mismatchCompatibility.locator('.six-target-preview img').count()!==0||!(await mismatchCompatibility.getByText(/Render withheld: receipt does not match the exact source/).count()))throw new Error('A compatibility preview with a mismatched source hash was not withheld');
    await page.unroute('https://umf.local/integrations.json');
    exercised.push('exact-source preview verification, raw loss inspection, and artifact link contract');
  }
  const receipt={ok:true,language:{kinds:catalog.language.forms.kinds.length,forms:formCount},examples:{formFixtures:formExamples.length,secondaryInstances:secondaryCount,totalInstances:catalog.items.length},checks:['schema-backed language reference','all form examples and sample coverage profiles load','search by ID','UMF example JSON source fidelity','deep-link target selection and restoration','keyboard target navigation and roving tab stop',...exercised],screenshots:['.cache/catalog-ui-desktop.png','.cache/catalog-ui-detail.png','.cache/catalog-ui-render.png','.cache/catalog-ui-mobile.png','.cache/catalog-ui-six-targets.png','.cache/catalog-ui-six-targets-mobile.png','.cache/catalog-ui-image-viewer.png'],browser:browser.version(),errors};
  await Bun.write('.cache/catalog-ui-browser.json',JSON.stringify(receipt,null,2)+'\n');
  console.log(JSON.stringify(receipt));
  if(errors.length)throw new Error(`Browser reported page errors: ${errors.join('; ')}`);
}finally{await browser.close();}

