import fs from 'node:fs/promises';
import path from 'node:path';

const extensionAssetsDir = path.resolve('stackd-configurator/extensions/stackd-3d-configurator/assets');

const assetsToCopy = [
  {
    source: path.resolve('public/models/Whoop With Clasps 2.glb'),
    target: path.join(extensionAssetsDir, 'whoop-with-clasps-2.glb'),
  },
  {
    source: path.resolve('public/images/logo.png'),
    target: path.join(extensionAssetsDir, 'stacked-logo.png'),
  },
];

await fs.mkdir(extensionAssetsDir, { recursive: true });

for (const asset of assetsToCopy) {
  await fs.copyFile(asset.source, asset.target);
}
