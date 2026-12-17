#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export const DEFAULT_REGISTRY_OWNER = 'abVshel';
export const DEFAULT_REGISTRY_REPO = `${DEFAULT_REGISTRY_OWNER}/artdock-registry`;
export const DEFAULT_REGISTRY_BRANCH = 'main';
export const REGISTRY_FILE = 'artdock-registry.json';
export const PACKAGE_ID_REGEX = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/;
export const SCREENSHOT_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export class RegistryEntryNotFoundError extends Error {
  constructor(appId, repo, branch) {
    super(
      `Entri aplikasi dengan id "${appId}" tidak ditemukan di ${REGISTRY_FILE} (${repo}@${branch}).`,
    );
    this.name = 'RegistryEntryNotFoundError';
    this.appId = appId;
    this.repo = repo;
    this.branch = branch;
  }
}

export function stripSurroundingQuotes(rawValue) {
  const trimmed = String(rawValue || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function slugifyAppId(appId) {
  return (
    String(appId || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'artdock-app'
  );
}

export function normalizeRegistryRepoInput(input) {
  let cleaned = String(input || '').trim();
  if (!cleaned) {
    return DEFAULT_REGISTRY_REPO;
  }

  cleaned = cleaned
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/^git@github\.com:/i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  if (!cleaned.includes('/')) {
    return `${DEFAULT_REGISTRY_OWNER}/${cleaned}`;
  }

  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length !== 2) {
    throw new Error(`Format repository GitHub harus "owner/repo": ${input}`);
  }
  return `${parts[0]}/${parts[1]}`;
}

export function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return {};
  }

  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const parsed = {};
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const cleanLine = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eqIndex = cleanLine.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = cleanLine.slice(0, eqIndex).trim();
    const val = stripSurroundingQuotes(cleanLine.slice(eqIndex + 1));
    if (key && val) {
      parsed[key] = val;
    }
  }

  return parsed;
}

export function resolveRegistryToken({
  rootDir = ROOT_DIR,
  allowGithubTokenFallback = false,
} = {}) {
  const envArtDockToken = process.env.ARTDOCK_REGISTRY_TOKEN?.trim();
  if (envArtDockToken) {
    return {
      token: envArtDockToken,
      source: 'environment variable ARTDOCK_REGISTRY_TOKEN',
      keyName: 'ARTDOCK_REGISTRY_TOKEN',
    };
  }

  const searchDirs = [path.resolve(rootDir)];
  const cwdResolved = path.resolve(process.cwd());
  if (!searchDirs.includes(cwdResolved)) {
    searchDirs.push(cwdResolved);
  }

  const envFileNames = ['.env', '.env.local'];
  for (const dir of searchDirs) {
    for (const fileName of envFileNames) {
      const parsed = parseEnvFile(path.join(dir, fileName));
      if (parsed.ARTDOCK_REGISTRY_TOKEN) {
        return {
          token: parsed.ARTDOCK_REGISTRY_TOKEN,
          source: fileName,
          keyName: 'ARTDOCK_REGISTRY_TOKEN',
        };
      }
    }
  }

  if (allowGithubTokenFallback) {
    const envGithubToken = process.env.GITHUB_TOKEN?.trim();
    if (envGithubToken) {
      return {
        token: envGithubToken,
        source: 'environment variable GITHUB_TOKEN',
        keyName: 'GITHUB_TOKEN',
      };
    }

    for (const dir of searchDirs) {
      for (const fileName of envFileNames) {
        const parsed = parseEnvFile(path.join(dir, fileName));
        if (parsed.GITHUB_TOKEN) {
          return {
            token: parsed.GITHUB_TOKEN,
            source: fileName,
            keyName: 'GITHUB_TOKEN',
          };
        }
      }
    }
  }

  return { token: null, source: null, keyName: null };
}

export function createGitHubHeaders(token, userAgent = 'ArtDock-SyncScreenshots-CLI') {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': userAgent,
  };
}

export function discoverScreenshots({
  projectDir,
  appId,
  repo = DEFAULT_REGISTRY_REPO,
  branch = DEFAULT_REGISTRY_BRANCH,
  renameSequential = false,
}) {
  const appIdSlug = slugifyAppId(appId);
  if (!projectDir || !fs.existsSync(projectDir)) {
    return { sourceDir: null, appIdSlug, items: [] };
  }

  const candidateDirs = [
    path.join(projectDir, 'assets', 'screenshots'),
    path.join(projectDir, 'screenshots'),
  ];

  for (const dirPath of candidateDirs) {
    if (!fs.existsSync(dirPath)) {
      continue;
    }

    try {
      if (!fs.statSync(dirPath).isDirectory()) {
        continue;
      }

      const imageFiles = fs
        .readdirSync(dirPath, { withFileTypes: true })
        .filter((dirent) => {
          if (!dirent.isFile()) {
            return false;
          }
          const ext = path.extname(dirent.name).toLowerCase();
          return SCREENSHOT_EXTENSIONS.has(ext);
        })
        .map((dirent) => dirent.name)
        .sort((a, b) => {
          const natural = a.localeCompare(b, undefined, {
            numeric: true,
            sensitivity: 'base',
          });
          if (natural !== 0) {
            return natural;
          }
          return a < b ? -1 : a > b ? 1 : 0;
        });

      if (imageFiles.length === 0) {
        continue;
      }

      const items = imageFiles.map((fileName, idx) => {
        const ext = path.extname(fileName).toLowerCase();
        const targetFileName = renameSequential
          ? `${appIdSlug}-${idx + 1}${ext}`
          : fileName;
        const repoPath = `assets/screenshots/${appIdSlug}/${targetFileName}`;
        const encodedRepoPath = repoPath
          .split('/')
          .map((segment) => encodeURIComponent(segment))
          .join('/');
        const encodedBranch = branch
          .split('/')
          .map((segment) => encodeURIComponent(segment))
          .join('/');

        return {
          localPath: path.join(dirPath, fileName),
          sourceFileName: fileName,
          targetFileName,
          repoPath,
          encodedRepoPath,
          rawUrl: `https://raw.githubusercontent.com/${repo}/${encodedBranch}/${encodedRepoPath}`,
        };
      });

      return { sourceDir: dirPath, appIdSlug, items };
    } catch {
      // Ignore unreadable screenshot directories
    }
  }

  return { sourceDir: null, appIdSlug, items: [] };
}

export async function uploadScreenshotsToGitHub({
  screenshotItems,
  appId,
  appName = '',
  repo = DEFAULT_REGISTRY_REPO,
  branch = DEFAULT_REGISTRY_BRANCH,
  token,
}) {
  if (!screenshotItems || screenshotItems.length === 0) {
    return [];
  }
  if (!token) {
    throw new Error('Token GitHub tidak tersedia untuk mengunggah screenshot.');
  }

  const headers = createGitHubHeaders(token);
  const uploadedUrls = [];
  const label = appName ? `${appName} (${appId})` : appId;

  for (const item of screenshotItems) {
    const apiUrl = `https://api.github.com/repos/${repo}/contents/${item.encodedRepoPath}`;
    const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
      method: 'GET',
      headers,
    });

    let existingSha;
    if (getRes.ok) {
      const existingData = await getRes.json();
      existingSha = existingData.sha;
    } else if (getRes.status !== 404) {
      const errText = await getRes.text();
      throw new Error(
        `Gagal memeriksa file screenshot ${item.repoPath} (HTTP ${getRes.status}): ${errText}`,
      );
    }

    const base64Content = fs.readFileSync(item.localPath).toString('base64');
    const commitAction = existingSha ? 'update' : 'upload';
    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `chore(assets): ${commitAction} screenshot ${item.targetFileName} for ${label}`,
        content: base64Content,
        branch,
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });

    if (!putRes.ok) {
      const errText = await putRes.text();
      throw new Error(
        `Gagal mengunggah screenshot ${item.targetFileName} ke ${item.repoPath} (HTTP ${putRes.status}): ${errText}`,
      );
    }

    uploadedUrls.push(item.rawUrl);
  }

  return uploadedUrls;
}

export async function updateRegistryScreenshots({
  appId,
  screenshotUrls,
  repo = DEFAULT_REGISTRY_REPO,
  branch = DEFAULT_REGISTRY_BRANCH,
  token,
}) {
  if (!token) {
    throw new Error(`Token GitHub tidak tersedia untuk memperbarui ${REGISTRY_FILE}.`);
  }

  const headers = createGitHubHeaders(token);
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${REGISTRY_FILE}`;

  const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
    method: 'GET',
    headers,
  });

  if (!getRes.ok) {
    const errText = await getRes.text();
    throw new Error(
      `Gagal mengambil ${REGISTRY_FILE} dari ${repo}@${branch} (HTTP ${getRes.status}): ${errText}`,
    );
  }

  const filePayload = await getRes.json();
  const currentSha = filePayload.sha;
  if (!currentSha || typeof filePayload.content !== 'string') {
    throw new Error(`Respon ${REGISTRY_FILE} dari GitHub API tidak berisi konten atau SHA yang valid.`);
  }

  const decoded = Buffer.from(filePayload.content, 'base64').toString('utf8');
  const registry = JSON.parse(decoded);
  if (!Array.isArray(registry.apps)) {
    throw new Error(`Format ${REGISTRY_FILE} tidak valid: field "apps" bukan array.`);
  }

  const existingIdx = registry.apps.findIndex((item) => item && item.id === appId);
  if (existingIdx < 0) {
    throw new RegistryEntryNotFoundError(appId, repo, branch);
  }

  // Only replace the `screenshots` field; preserve all release metadata intact.
  const previous = registry.apps[existingIdx];
  registry.apps[existingIdx] = {
    ...previous,
    screenshots: screenshotUrls,
  };
  registry.lastUpdated = new Date().toISOString();

  const serialized = `${JSON.stringify(registry, null, 2)}\n`;
  const encodedContent = Buffer.from(serialized, 'utf8').toString('base64');

  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: `chore(registry): sync ${screenshotUrls.length} screenshots for ${previous.name || appId} (${appId})`,
      content: encodedContent,
      branch,
      sha: currentSha,
    }),
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(
      `Gagal menyimpan perubahan ${REGISTRY_FILE} ke ${repo}@${branch} (HTTP ${putRes.status}): ${errText}`,
    );
  }

  const putData = await putRes.json();
  return {
    appName: previous.name || appId,
    screenshotCount: screenshotUrls.length,
    commitUrl: putData.commit?.html_url || `https://github.com/${repo}`,
  };
}

export async function syncScreenshots({
  appId,
  dir,
  repo = DEFAULT_REGISTRY_REPO,
  branch = DEFAULT_REGISTRY_BRANCH,
  dryRun = false,
  token = null,
  renameSequential = false,
  skipRegistryUpdateIfMissing = false,
  appName = '',
}) {
  const resolvedDir = path.resolve(dir);
  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    throw new Error(`Direktori proyek tidak ditemukan: ${resolvedDir}`);
  }

  const discovery = discoverScreenshots({
    projectDir: resolvedDir,
    appId,
    repo,
    branch,
    renameSequential,
  });

  if (discovery.items.length === 0) {
    throw new Error(
      `Tidak ada gambar (.png, .jpg, .jpeg, .webp) di ${path.join(resolvedDir, 'assets', 'screenshots')} atau ${path.join(resolvedDir, 'screenshots')}.`,
    );
  }

  if (dryRun) {
    return {
      dryRun: true,
      appId,
      appIdSlug: discovery.appIdSlug,
      sourceDir: discovery.sourceDir,
      repo,
      branch,
      items: discovery.items,
      screenshotUrls: discovery.items.map((item) => item.rawUrl),
      registryCommitUrl: null,
      registryUpdated: false,
    };
  }

  if (!token) {
    throw new Error(
      'ARTDOCK_REGISTRY_TOKEN tidak ditemukan di environment variable maupun file .env. Tidak ada perubahan yang dikirim ke GitHub.',
    );
  }

  const uploadedUrls = await uploadScreenshotsToGitHub({
    screenshotItems: discovery.items,
    appId,
    appName,
    repo,
    branch,
    token,
  });

  let registryCommitUrl = null;
  let registryUpdated = false;

  try {
    const updateResult = await updateRegistryScreenshots({
      appId,
      screenshotUrls: uploadedUrls,
      repo,
      branch,
      token,
    });
    registryCommitUrl = updateResult.commitUrl;
    registryUpdated = true;
  } catch (error) {
    if (skipRegistryUpdateIfMissing && error instanceof RegistryEntryNotFoundError) {
      registryUpdated = false;
    } else {
      throw error;
    }
  }

  return {
    dryRun: false,
    appId,
    appIdSlug: discovery.appIdSlug,
    sourceDir: discovery.sourceDir,
    repo,
    branch,
    items: discovery.items,
    screenshotUrls: uploadedUrls,
    registryCommitUrl,
    registryUpdated,
  };
}

function readFlagValue(argv, index, flag) {
  if (index >= argv.length || argv[index] === undefined) {
    throw new Error(`Opsi ${flag} membutuhkan nilai.`);
  }
  return argv[index];
}

function parseCliArgs(argv) {
  const opts = {
    help: false,
    dryRun: false,
    nonInteractive: false,
    appId: '',
    dir: '',
    repo: DEFAULT_REGISTRY_REPO,
    branch: DEFAULT_REGISTRY_BRANCH,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '--dry-run':
        opts.dryRun = true;
        break;
      case '--non-interactive':
        opts.nonInteractive = true;
        break;
      case '--appId':
      case '--app-id':
        opts.appId = readFlagValue(argv, ++i, arg);
        break;
      case '--dir':
        opts.dir = readFlagValue(argv, ++i, arg);
        break;
      case '--repo':
        opts.repo = readFlagValue(argv, ++i, arg);
        break;
      case '--branch':
        opts.branch = readFlagValue(argv, ++i, arg);
        break;
      default:
        throw new Error(`Argumen tidak dikenal: ${arg}. Jalankan dengan --help untuk bantuan.`);
    }
  }

  return opts;
}

function printHelp() {
  console.log(`
ArtDock Sync Screenshots CLI
Mengunggah screenshot proyek (.png, .jpg, .jpeg, .webp) ke ${DEFAULT_REGISTRY_REPO}
lalu memperbarui field "screenshots" pada ${REGISTRY_FILE} tanpa menimpa metadata lain.

Penggunaan:
  npm run sync-screenshots -- [--opsi]
  node scripts/sync-screenshots.mjs [--opsi]

Opsi:
  -h, --help             Tampilkan bantuan ini
      --appId <id>       Android Application ID / Package Name (contoh: com.keeply.vault)
      --dir <path>       Direktori root proyek sumber (berisi assets/screenshots/ atau screenshots/)
      --repo <owner/repo> Repository registry tujuan (default: ${DEFAULT_REGISTRY_REPO})
      --branch <nama>    Branch registry tujuan (default: ${DEFAULT_REGISTRY_BRANCH})
      --dry-run          Cetak rencana upload & URL raw tanpa melakukan request PUT
      --non-interactive  Gagal langsung bila --appId atau --dir belum diisi
`);
}

function inferAppIdFromProjectDir(projectDir) {
  if (!projectDir) {
    return '';
  }
  const appJsonPath = path.join(projectDir, 'app.json');
  if (!fs.existsSync(appJsonPath)) {
    return '';
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
    const pkg = parsed?.expo?.android?.package;
    return typeof pkg === 'string' && PACKAGE_ID_REGEX.test(pkg.trim())
      ? pkg.trim()
      : '';
  } catch {
    return '';
  }
}

function createLinePrompt() {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const iterator = rl[Symbol.asyncIterator]();

  return {
    async question(promptLabel) {
      process.stdout.write(promptLabel);
      const { value, done } = await iterator.next();
      if (done) {
        throw new Error('Input interaktif berakhir sebelum seluruh isian diterima (EOF).');
      }
      return value;
    },
    close() {
      rl.close();
    },
  };
}

async function resolveCliInputs(opts) {
  const repo = normalizeRegistryRepoInput(opts.repo);
  const branch = opts.branch.trim() || DEFAULT_REGISTRY_BRANCH;
  let dir = stripSurroundingQuotes(opts.dir);
  let appId = opts.appId.trim();

  if (appId && !PACKAGE_ID_REGEX.test(appId)) {
    throw new Error(`Format appId tidak valid: ${appId} (contoh: com.keeply.vault).`);
  }

  if (opts.nonInteractive) {
    if (!appId || !dir) {
      throw new Error('Mode --non-interactive membutuhkan --appId dan --dir.');
    }
    return { appId, dir, repo, branch };
  }

  if (!appId || !dir) {
    const prompt = createLinePrompt();
    try {
      console.log('\n=== ArtDock Sync Screenshots CLI ===\n');

      while (!dir) {
        const answer = stripSurroundingQuotes(
          await prompt.question('1. Direktori root proyek (misal D:\\Development\\Keeply): '),
        );
        if (!answer) {
          console.log('  Direktori proyek wajib diisi.');
          continue;
        }
        const resolved = path.resolve(answer);
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
          console.log(`  Direktori tidak ditemukan: ${resolved}`);
          continue;
        }
        dir = resolved;
      }

      const inferredId = appId ? '' : inferAppIdFromProjectDir(dir);
      while (!appId) {
        const promptLabel = inferredId
          ? `2. Application ID / appId (default [${inferredId}]): `
          : '2. Application ID / appId (contoh: com.keeply.vault): ';
        const rawAnswer = (await prompt.question(promptLabel)).trim();
        const candidate = rawAnswer || inferredId;
        if (!candidate) {
          console.log('  appId wajib diisi.');
          continue;
        }
        if (!PACKAGE_ID_REGEX.test(candidate)) {
          console.log(
            '  Format appId tidak valid (minimal 2 segmen, mis. com.keeply.vault).',
          );
          continue;
        }
        appId = candidate;
      }
    } finally {
      prompt.close();
    }
  }

  return { appId, dir: path.resolve(dir), repo, branch };
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const { token, source } = resolveRegistryToken({
    allowGithubTokenFallback: false,
  });

  if (!opts.dryRun && !token) {
    throw new Error(
      'Token ARTDOCK_REGISTRY_TOKEN tidak ditemukan di environment variable maupun file .env/.env.local. Eksekusi dihentikan tanpa memodifikasi apa pun.',
    );
  }

  const { appId, dir, repo, branch } = await resolveCliInputs(opts);

  if (opts.dryRun) {
    console.log(
      `\n[DRY RUN] Token: ${token ? `tersedia (${source})` : 'tidak disetel (simulasi lokal)'}`,
    );
  } else {
    console.log(`\nMengunggah screenshot ${appId} menggunakan token dari ${source}...`);
  }

  const result = await syncScreenshots({
    appId,
    dir,
    repo,
    branch,
    dryRun: opts.dryRun,
    token,
    renameSequential: false,
  });

  console.log('\n=== Ringkasan Sync Screenshots ===');
  console.log(`App ID     : ${result.appId}`);
  console.log(`Slug       : ${result.appIdSlug}`);
  console.log(`Repository : ${result.repo} (${result.branch})`);
  console.log(`Sumber Dir : ${result.sourceDir}`);
  console.log(`Total File : ${result.items.length}`);

  if (result.dryRun) {
    console.log('\nRencana unggah via GitHub Contents API (tanpa PUT):');
    result.items.forEach((item, index) => {
      console.log(`  ${index + 1}. ${item.sourceFileName}`);
      console.log(`     Path : ${item.repoPath}`);
      console.log(`     URL  : ${item.rawUrl}`);
    });
    console.log(
      `\n[DRY RUN] Akan memperbarui hanya field "screenshots" milik id "${result.appId}" pada ${REGISTRY_FILE} tanpa menimpa field rilis lain.`,
    );
  } else {
    console.log('\nScreenshot berhasil diunggah:');
    result.items.forEach((item, index) => {
      console.log(`  ${index + 1}. ${item.repoPath}`);
      console.log(`     ${item.rawUrl}`);
    });
    console.log(`\n[OK] ${REGISTRY_FILE} diperbarui (hanya field screenshots untuk ${result.appId}).`);
    console.log(`Commit URL : ${result.registryCommitUrl}\n`);
  }
}

function isExecutedDirectly() {
  if (!process.argv[1]) {
    return false;
  }
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(__filename);
  }
}

if (isExecutedDirectly()) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`\n[Sync Screenshots Error] ${message}`);
    process.exit(1);
  });
}
