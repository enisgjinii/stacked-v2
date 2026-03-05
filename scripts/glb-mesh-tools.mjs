#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK_TYPE = 0x4e4f534a;
const BIN_CHUNK_TYPE = 0x004e4942;

function printUsage() {
  console.log(`\nGLB mesh inspector + renamer\n
Usage:
  node scripts/glb-mesh-tools.mjs inspect --dir <folder> [--json <report.json>] [--template <map.json>]
  node scripts/glb-mesh-tools.mjs rename --dir <folder> --map <map.json> --out-dir <folder>

Notes:
  - 'inspect' prints mesh and node info for every .glb in the directory.
  - 'template' writes a rename-map template keyed by file name.
  - 'rename' applies mesh/node name updates and writes new .glb files to --out-dir.
`);
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = {};

  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (!token.startsWith('--')) {
      continue;
    }

    const key = token.slice(2);
    const next = rest[i + 1];
    if (!next || next.startsWith('--')) {
      options[key] = true;
      continue;
    }

    options[key] = next;
    i += 1;
  }

  return { command, options };
}

function align4(value) {
  return (value + 3) & ~3;
}

function padBuffer(buffer, padByte) {
  const alignedLength = align4(buffer.length);
  if (alignedLength === buffer.length) {
    return buffer;
  }

  const padded = Buffer.alloc(alignedLength, padByte);
  buffer.copy(padded, 0, 0, buffer.length);
  return padded;
}

function readChunkType(buffer, offset) {
  return buffer.readUInt32LE(offset);
}

function parseGlb(buffer) {
  if (buffer.length < 12) {
    throw new Error('File too small to be a valid GLB.');
  }

  const magic = buffer.readUInt32LE(0);
  if (magic !== GLB_MAGIC) {
    throw new Error('Invalid GLB magic header.');
  }

  const version = buffer.readUInt32LE(4);
  if (version !== 2) {
    throw new Error(`Unsupported GLB version: ${version}. Expected version 2.`);
  }

  const declaredLength = buffer.readUInt32LE(8);
  if (declaredLength !== buffer.length) {
    throw new Error(`Corrupt GLB length. Header=${declaredLength}, actual=${buffer.length}.`);
  }

  let offset = 12;
  let jsonChunk = null;
  let binChunk = null;

  while (offset + 8 <= buffer.length) {
    const chunkLength = buffer.readUInt32LE(offset);
    const chunkType = readChunkType(buffer, offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkLength;

    if (chunkEnd > buffer.length) {
      throw new Error('Chunk extends beyond file boundary.');
    }

    const chunkData = buffer.subarray(chunkStart, chunkEnd);

    if (chunkType === JSON_CHUNK_TYPE) {
      jsonChunk = chunkData;
    } else if (chunkType === BIN_CHUNK_TYPE) {
      binChunk = chunkData;
    }

    offset = chunkEnd;
  }

  if (!jsonChunk) {
    throw new Error('Missing JSON chunk in GLB.');
  }

  const jsonText = jsonChunk.toString('utf8').replace(/\u0000+$/g, '').trimEnd();
  const gltf = JSON.parse(jsonText);
  return { gltf, binChunk };
}

function buildNodeParentMap(nodes) {
  const parentByNode = new Map();
  nodes.forEach((_node, parentIndex) => {
    const children = nodes[parentIndex]?.children ?? [];
    children.forEach((childIndex) => {
      parentByNode.set(childIndex, parentIndex);
    });
  });
  return parentByNode;
}

function buildNodePath(nodeIndex, nodes, parentByNode) {
  const labels = [];
  let current = nodeIndex;

  while (current !== undefined) {
    const nodeName = nodes[current]?.name || `node_${current}`;
    labels.unshift(nodeName);
    current = parentByNode.get(current);
  }

  return labels.join(' / ');
}

function getMeshReport(gltf) {
  const meshes = gltf.meshes ?? [];
  const nodes = gltf.nodes ?? [];
  const parentByNode = buildNodeParentMap(nodes);

  const meshUsage = meshes.map((_mesh, meshIndex) => ({
    meshIndex,
    meshName: meshes[meshIndex]?.name || `mesh_${meshIndex}`,
    attachedNodes: []
  }));

  nodes.forEach((node, nodeIndex) => {
    if (typeof node.mesh !== 'number') {
      return;
    }

    const mesh = meshUsage[node.mesh];
    if (!mesh) {
      return;
    }

    mesh.attachedNodes.push({
      nodeIndex,
      nodeName: node.name || `node_${nodeIndex}`,
      path: buildNodePath(nodeIndex, nodes, parentByNode)
    });
  });

  return {
    meshCount: meshes.length,
    nodeCount: nodes.length,
    meshes: meshUsage
  };
}

function buildTemplate(fileNames, reportsByFile) {
  const template = { files: {} };

  fileNames.forEach((fileName) => {
    const report = reportsByFile[fileName];
    const meshByIndex = {};
    const nodeByIndex = {};

    report.meshes.forEach((mesh) => {
      meshByIndex[String(mesh.meshIndex)] = mesh.meshName;
      mesh.attachedNodes.forEach((node) => {
        nodeByIndex[String(node.nodeIndex)] = node.nodeName;
      });
    });

    template.files[fileName] = {
      meshByIndex,
      nodeByIndex,
      notes: 'Replace values with desired names. Keep indexes unchanged.'
    };
  });

  return template;
}

function applyRenames(gltf, mapEntry) {
  const meshByIndex = mapEntry?.meshByIndex ?? {};
  const nodeByIndex = mapEntry?.nodeByIndex ?? {};

  const meshes = gltf.meshes ?? [];
  const nodes = gltf.nodes ?? [];

  Object.entries(meshByIndex).forEach(([indexText, newName]) => {
    const index = Number(indexText);
    if (!Number.isInteger(index) || !meshes[index] || typeof newName !== 'string' || !newName.trim()) {
      return;
    }
    meshes[index].name = newName.trim();
  });

  Object.entries(nodeByIndex).forEach(([indexText, newName]) => {
    const index = Number(indexText);
    if (!Number.isInteger(index) || !nodes[index] || typeof newName !== 'string' || !newName.trim()) {
      return;
    }
    nodes[index].name = newName.trim();
  });
}

function buildGlb(gltf, binChunk) {
  const jsonText = JSON.stringify(gltf);
  const jsonData = padBuffer(Buffer.from(jsonText, 'utf8'), 0x20);

  const chunks = [];

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonData.length, 0);
  jsonHeader.writeUInt32LE(JSON_CHUNK_TYPE, 4);
  chunks.push(jsonHeader, jsonData);

  if (binChunk && binChunk.length > 0) {
    const binData = padBuffer(Buffer.from(binChunk), 0x00);
    const binHeader = Buffer.alloc(8);
    binHeader.writeUInt32LE(binData.length, 0);
    binHeader.writeUInt32LE(BIN_CHUNK_TYPE, 4);
    chunks.push(binHeader, binData);
  }

  const totalLength = 12 + chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  return Buffer.concat([header, ...chunks], totalLength);
}

async function getGlbFiles(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.glb'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

async function runInspect(options) {
  const dir = options.dir;
  if (!dir || typeof dir !== 'string') {
    throw new Error('Missing required flag: --dir');
  }

  const files = await getGlbFiles(dir);
  if (files.length === 0) {
    throw new Error(`No .glb files found in: ${dir}`);
  }

  const report = {};

  for (const fileName of files) {
    const fullPath = path.join(dir, fileName);
    const data = await fs.readFile(fullPath);
    const { gltf } = parseGlb(data);
    const meshReport = getMeshReport(gltf);
    report[fileName] = meshReport;

    console.log(`\n=== ${fileName} ===`);
    console.log(`meshes: ${meshReport.meshCount}, nodes: ${meshReport.nodeCount}`);
    meshReport.meshes.forEach((mesh) => {
      console.log(`  [mesh ${mesh.meshIndex}] ${mesh.meshName}`);
      if (mesh.attachedNodes.length === 0) {
        console.log('    - no node references');
        return;
      }

      mesh.attachedNodes.forEach((node) => {
        console.log(`    - [node ${node.nodeIndex}] ${node.nodeName}`);
        console.log(`      path: ${node.path}`);
      });
    });
  }

  if (typeof options.json === 'string') {
    await fs.writeFile(options.json, JSON.stringify(report, null, 2), 'utf8');
    console.log(`\nWrote report: ${options.json}`);
  }

  if (typeof options.template === 'string') {
    const template = buildTemplate(files, report);
    await fs.writeFile(options.template, JSON.stringify(template, null, 2), 'utf8');
    console.log(`Wrote rename template: ${options.template}`);
  }
}

async function runRename(options) {
  const dir = options.dir;
  const mapPath = options.map;
  const outDir = options['out-dir'];

  if (!dir || typeof dir !== 'string') {
    throw new Error('Missing required flag: --dir');
  }
  if (!mapPath || typeof mapPath !== 'string') {
    throw new Error('Missing required flag: --map');
  }
  if (!outDir || typeof outDir !== 'string') {
    throw new Error('Missing required flag: --out-dir');
  }

  const rawMap = await fs.readFile(mapPath, 'utf8');
  const renameMap = JSON.parse(rawMap);

  if (!renameMap || typeof renameMap !== 'object' || !renameMap.files || typeof renameMap.files !== 'object') {
    throw new Error('Invalid map format. Expected: { "files": { "<file.glb>": { ... } } }');
  }

  await fs.mkdir(outDir, { recursive: true });

  const files = await getGlbFiles(dir);
  for (const fileName of files) {
    const mapEntry = renameMap.files[fileName];
    const sourcePath = path.join(dir, fileName);
    const targetPath = path.join(outDir, fileName);

    const sourceData = await fs.readFile(sourcePath);
    const { gltf, binChunk } = parseGlb(sourceData);

    if (mapEntry) {
      applyRenames(gltf, mapEntry);
    }

    const outputGlb = buildGlb(gltf, binChunk);
    await fs.writeFile(targetPath, outputGlb);

    console.log(`Wrote: ${targetPath}${mapEntry ? ' (renamed)' : ' (copied, no map entry)'}`);
  }
}

async function main() {
  const { command, options } = parseArgs(process.argv.slice(2));

  if (!command || options.help || options.h) {
    printUsage();
    process.exit(0);
  }

  if (command === 'inspect') {
    await runInspect(options);
    return;
  }

  if (command === 'rename') {
    await runRename(options);
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exit(1);
});
