import {join} from 'node:path';
import pin from '../spec/interchange/lini-runtime.json';
import {liniDirectory, verifyLiniRuntime} from './interchange-runtime';

const sha256 = (bytes: Uint8Array) => Bun.CryptoHasher.hash('sha256', bytes, 'hex');

if (!await verifyLiniRuntime().then(() => true, () => false)) {
  const response = await fetch(pin.source.url);
  if (!response.ok) throw Error('Pinned Lini package download failed: ' + response.status);
  const archiveBytes = await response.bytes();
  if (sha256(archiveBytes) !== pin.source.sha256) throw Error('Pinned Lini package changed');
  const files = await new Bun.Archive(archiveBytes).files();
  const assets = await Promise.all(pin.assets.map(async asset => {
    const file = files.get(asset.path);
    if (!file) throw Error('Pinned Lini package is missing ' + asset.path);
    const bytes = await file.bytes();
    if (sha256(bytes) !== asset.sha256) throw Error('Pinned Lini asset changed: ' + asset.name);
    return {name: asset.name, bytes};
  }));
  for (const {name, bytes} of assets) await Bun.write(join(liniDirectory, name), bytes);
}
console.log('Verified pinned Lini runtime ' + (await verifyLiniRuntime()).version);
