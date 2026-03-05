import fs from 'node:fs/promises';
import path from 'node:path';

const extensionAssetsDir = path.resolve('stackd-configurator/extensions/stackd-3d-configurator/assets');

await fs.rm(extensionAssetsDir, { recursive: true, force: true });
