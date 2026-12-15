import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const TEMPLATES_DIR = path.join(ROOT_DIR, 'templates', 'workflows');

const REGISTRY_OWNER = 'abVshel';
const REGISTRY_REPO_NAME = 'artdock-registry';
const REGISTRY_REPO = `${REGISTRY_OWNER}/${REGISTRY_REPO_NAME}`;
const REGISTRY_FILE = 'artdock-registry.json';
const REGISTRY_BRANCH = 'main';
const DEFAULT_APK_FILENAME = 'app-release.apk';
const PACKAGE_ID_REGEX = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/;
const SCREENSHOT_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const DEFAULT_EAS_JSON = {
  cli: {
    version: '>= 16.0.0',
    appVersionSource: 'local',
  },
  build: {
    development: {
      developmentClient: true,
      distribution: 'internal',
      android: {
        buildType: 'apk',
      },
    },
    preview: {
      distribution: 'internal',
      android: {
        buildType: 'apk',
      },
    },
    production: {
      android: {
        buildType: 'apk',
      },
    },
  },
};

const TECH_STACKS = {
  expo: {
    key: 'expo',
    label: 'Expo / React Native',
    templateFile: 'expo.yml',
  },
  kotlin: {
    key: 'kotlin',
    label: 'Kotlin / Android Native',
    templateFile: 'kotlin.yml',
  },
  flutter: {
    key: 'flutter',
    label: 'Flutter',
    templateFile: 'flutter.yml',
  },
  godot: {
    key: 'godot',
    label: 'Godot',
    templateFile: 'godot.yml',
  },
};

function printHelp() {
  console.log(`
ArtDock Register App CLI
Mendaftarkan proyek aplikasi baru (Expo, Kotlin, Flutter, Godot) ke ${REGISTRY_REPO}
serta memasang workflow publish GitHub Actions secara otomatis.

Penggunaan:
  npm run register-app [-- opsi]
  node scripts/register-app.mjs [-- opsi]

Opsi:
  -h, --help                 Tampilkan bantuan ini
      --dry-run              Simulasi tanpa menulis file workflow atau push ke GitHub
      --non-interactive      Jalankan tanpa prompt interaktif (pakai argumen CLI)
      --name <nama>          Nama aplikasi (contoh: "Crimson Lens")
      --package <id>         Android Package / Application ID (contoh: com.abvshel.crimsonlens)
      --description <teks>   Deskripsi singkat aplikasi
      --repo <owner/repo>    Repository GitHub (otomatis memakai prefix abVshel/ bila tanpa /)
      --stack <stack>        Tech stack: 1|expo, 2|kotlin, 3|flutter, 4|godot
      --channel <saluran>    Saluran awal: stable (default) atau beta
      --dir <path>           Path direktori lokal proyek (opsional)
      --force                Timpa workflow jika .github/workflows/publish-artdock.yml sudah ada
      --push                 Langsung push entri ke ${REGISTRY_REPO} bila token tersedia
      --no-push              Lewati push API dan tampilkan JSON di terminal saja
`);
}

function parseCliArgs(argv) {
  const opts = {
    help: false,
    dryRun: false,
    nonInteractive: false,
    force: false,
    push: null,
    name: '',
    packageName: '',
    description: '',
    repo: '',
    stack: '',
    channel: '',
    projectDir: '',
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
      case '--force':
        opts.force = true;
        break;
      case '--push':
        opts.push = true;
        break;
      case '--no-push':
        opts.push = false;
        break;
      case '--name':
        opts.name = readFlagValue(argv, ++i, arg);
        break;
      case '--package':
        opts.packageName = readFlagValue(argv, ++i, arg);
        break;
      case '--description':
        opts.description = readFlagValue(argv, ++i, arg);
        break;
      case '--repo':
        opts.repo = readFlagValue(argv, ++i, arg);
        break;
      case '--stack':
        opts.stack = readFlagValue(argv, ++i, arg);
        break;
      case '--channel':
        opts.channel = readFlagValue(argv, ++i, arg);
        break;
      case '--dir':
        opts.projectDir = readFlagValue(argv, ++i, arg);
        break;
      default:
        throw new Error(`Argumen tidak dikenal: ${arg}. Jalankan dengan --help untuk bantuan.`);
    }
  }

  return opts;
}

function readFlagValue(argv, index, flag) {
  if (index >= argv.length || argv[index] === undefined) {
    throw new Error(`Opsi ${flag} membutuhkan nilai.`);
  }
  return argv[index];
}

function slugifyRepoName(appName) {
  const slug = appName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'new-app';
}

function normalizeGitHubRepo(input, fallbackName) {
  let cleaned = (input || '').trim();
  if (!cleaned) {
    return `${REGISTRY_OWNER}/${slugifyRepoName(fallbackName)}`;
  }

  cleaned = cleaned
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/^git@github\.com:/i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  if (!cleaned.includes('/')) {
    return `${REGISTRY_OWNER}/${cleaned}`;
  }

  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length !== 2) {
    throw new Error(`Format repository GitHub harus "owner/repo": ${input}`);
  }

  return `${parts[0]}/${parts[1]}`;
}

function resolveTechStack(rawInput) {
  const normalized = (rawInput || '').trim().toLowerCase();
  if (normalized === '1' || normalized === 'expo' || normalized === 'react-native' || normalized === 'rn') {
    return TECH_STACKS.expo;
  }
  if (normalized === '2' || normalized === 'kotlin' || normalized === 'gradle' || normalized === 'android') {
    return TECH_STACKS.kotlin;
  }
  if (normalized === '3' || normalized === 'flutter' || normalized === 'dart') {
    return TECH_STACKS.flutter;
  }
  if (normalized === '4' || normalized === 'godot') {
    return TECH_STACKS.godot;
  }
  return null;
}

function normalizeChannel(rawInput) {
  const normalized = (rawInput || '').trim().toLowerCase();
  if (!normalized || normalized === 'stable' || normalized === 's') {
    return 'stable';
  }
  if (normalized === 'beta' || normalized === 'b') {
    return 'beta';
  }
  return null;
}

function stripSurroundingQuotes(rawPath) {
  const trimmed = (rawPath || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function escapeYamlSingleQuoted(value) {
  return String(value).replace(/\r?\n/g, ' ').trim().replace(/'/g, "''");
}

function detectLocalProjectMetadata(projectDir, stackKey, repo) {
  const result = {
    version: '0.1.0',
    buildNumber: 1,
    iconUrl: '',
  };

  if (!projectDir || !fs.existsSync(projectDir)) {
    if (stackKey === 'expo') {
      result.iconUrl = `https://raw.githubusercontent.com/${repo}/main/assets/images/icon.png`;
    }
    return result;
  }

  try {
    if (stackKey === 'expo') {
      const appJsonPath = path.join(projectDir, 'app.json');
      if (fs.existsSync(appJsonPath)) {
        const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
        const expo = appJson.expo || {};
        if (typeof expo.version === 'string' && expo.version.trim()) {
          result.version = expo.version.trim();
        }
        const code = Number(expo.android?.versionCode);
        if (Number.isInteger(code) && code > 0) {
          result.buildNumber = code;
        }
        const rawIcon = expo.icon || expo.android?.adaptiveIcon?.foregroundImage || '';
        const cleanIcon = String(rawIcon).replace(/^\.\//, '');
        if (cleanIcon && fs.existsSync(path.join(projectDir, cleanIcon))) {
          result.iconUrl = `https://raw.githubusercontent.com/${repo}/main/${cleanIcon}`;
        }
      }
      if (!result.iconUrl) {
        for (const candidate of ['assets/images/icon.png', 'assets/icon.png']) {
          if (fs.existsSync(path.join(projectDir, candidate))) {
            result.iconUrl = `https://raw.githubusercontent.com/${repo}/main/${candidate}`;
            break;
          }
        }
      }
    } else if (stackKey === 'flutter') {
      const pubspecPath = path.join(projectDir, 'pubspec.yaml');
      if (fs.existsSync(pubspecPath)) {
        const raw = fs.readFileSync(pubspecPath, 'utf8');
        const match = raw.match(/^version:\s*([^\s#]+)/m);
        if (match) {
          const [ver, build] = match[1].trim().split('+');
          if (ver) result.version = ver;
          const parsedBuild = Number(build);
          if (Number.isInteger(parsedBuild) && parsedBuild > 0) {
            result.buildNumber = parsedBuild;
          }
        }
      }
    } else if (stackKey === 'kotlin') {
      for (const rel of ['app/build.gradle.kts', 'app/build.gradle']) {
        const gradlePath = path.join(projectDir, rel);
        if (fs.existsSync(gradlePath)) {
          const raw = fs.readFileSync(gradlePath, 'utf8');
          const verMatch = raw.match(/versionName\s*(?:=|\s)\s*["']([^"']+)["']/);
          const codeMatch = raw.match(/versionCode\s*(?:=|\s)\s*(\d+)/);
          if (verMatch?.[1]) result.version = verMatch[1];
          const parsedCode = Number(codeMatch?.[1]);
          if (Number.isInteger(parsedCode) && parsedCode > 0) {
            result.buildNumber = parsedCode;
          }
          break;
        }
      }
    } else if (stackKey === 'godot') {
      const presetsPath = path.join(projectDir, 'export_presets.cfg');
      if (fs.existsSync(presetsPath)) {
        const raw = fs.readFileSync(presetsPath, 'utf8');
        const nameMatch = raw.match(/version\/name="([^"]+)"/);
        const codeMatch = raw.match(/version\/code=(\d+)/);
        if (nameMatch?.[1]) result.version = nameMatch[1];
        const parsedCode = Number(codeMatch?.[1]);
        if (Number.isInteger(parsedCode) && parsedCode > 0) {
          result.buildNumber = parsedCode;
        }
      }
    }
  } catch {
    // Fallback cleanly to initial defaults if local config files are unreadable
  }

  return result;
}

function renderWorkflowTemplate(templateFile, values) {
  const templatePath = path.join(TEMPLATES_DIR, templateFile);
  if (!fs.existsSync(templatePath)) {
    throw new Error(`Template workflow tidak ditemukan: ${templatePath}`);
  }

  let content = fs.readFileSync(templatePath, 'utf8');
  const replacements = {
    __APP_ID__: values.id,
    __APP_NAME__: escapeYamlSingleQuoted(values.name),
    __APP_DESCRIPTION__: escapeYamlSingleQuoted(values.description),
    __APP_CHANNEL__: values.channel,
    __REGISTRY_REPO__: REGISTRY_REPO,
    __APK_FILENAME__: DEFAULT_APK_FILENAME,
  };

  for (const [token, val] of Object.entries(replacements)) {
    content = content.split(token).join(val);
  }

  return content;
}

function readEnvFileToken(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }

  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const parsed = {};
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    const val = stripSurroundingQuotes(line.slice(eqIndex + 1));
    if (key && val) {
      parsed[key] = val;
    }
  }

  return parsed.ARTDOCK_REGISTRY_TOKEN || parsed.GITHUB_TOKEN || null;
}

function resolveRegistryToken() {
  const fromEnv =
    process.env.ARTDOCK_REGISTRY_TOKEN?.trim() ||
    process.env.GITHUB_TOKEN?.trim();
  if (fromEnv) {
    return { token: fromEnv, source: 'environment variable' };
  }

  for (const envFile of ['.env.local', '.env']) {
    const token = readEnvFileToken(path.join(ROOT_DIR, envFile));
    if (token) {
      return { token, source: envFile };
    }
  }

  return { token: null, source: null };
}

function slugifyPackageId(packageName) {
  return (
    packageName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'artdock-app'
  );
}

function discoverLocalScreenshots(projectDir, packageName) {
  if (!projectDir || !fs.existsSync(projectDir)) {
    return { sourceDir: null, appIdSlug: slugifyPackageId(packageName), items: [] };
  }

  const appIdSlug = slugifyPackageId(packageName);
  const candidateDirs = [
    path.join(projectDir, 'screenshots'),
    path.join(projectDir, 'assets', 'screenshots'),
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
          const natural = a.localeCompare(b, 'en', {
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
        const targetFileName = `${appIdSlug}-${idx + 1}${ext}`;
        const repoPath = `assets/screenshots/${appIdSlug}/${targetFileName}`;
        return {
          localPath: path.join(dirPath, fileName),
          sourceFileName: fileName,
          targetFileName,
          repoPath,
          rawUrl: `https://raw.githubusercontent.com/${REGISTRY_REPO}/${REGISTRY_BRANCH}/${repoPath}`,
        };
      });

      return { sourceDir: dirPath, appIdSlug, items };
    } catch {
      // Ignore unreadable screenshot directories
    }
  }

  return { sourceDir: null, appIdSlug, items: [] };
}

function createGitHubHeaders(token) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'ArtDock-RegisterApp-CLI',
  };
}

async function uploadScreenshotsToGitHubRegistry(screenshotItems, entry, token) {
  if (!screenshotItems || screenshotItems.length === 0) {
    return [];
  }

  const headers = createGitHubHeaders(token);
  const uploadedUrls = [];

  for (const item of screenshotItems) {
    const encodedPath = item.repoPath
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    const apiUrl = `https://api.github.com/repos/${REGISTRY_REPO}/contents/${encodedPath}`;

    const getRes = await fetch(`${apiUrl}?ref=${REGISTRY_BRANCH}`, {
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
        `Gagal memeriksa path screenshot ${item.repoPath} (HTTP ${getRes.status}): ${errText}`,
      );
    }

    const base64Content = fs.readFileSync(item.localPath).toString('base64');
    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `chore(assets): upload screenshot ${item.targetFileName} for ${entry.name}`,
        content: base64Content,
        branch: REGISTRY_BRANCH,
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });

    if (!putRes.ok) {
      const errText = await putRes.text();
      throw new Error(
        `Gagal mengunggah screenshot ${item.targetFileName} (HTTP ${putRes.status}): ${errText}`,
      );
    }

    uploadedUrls.push(item.rawUrl);
  }

  return uploadedUrls;
}

async function pushEntryToGitHubRegistry(entry, token) {
  const apiUrl = `https://api.github.com/repos/${REGISTRY_REPO}/contents/${REGISTRY_FILE}`;
  const headers = createGitHubHeaders(token);

  const getRes = await fetch(`${apiUrl}?ref=${REGISTRY_BRANCH}`, {
    method: 'GET',
    headers,
  });

  if (!getRes.ok && getRes.status !== 404) {
    const errText = await getRes.text();
    throw new Error(`Gagal membaca ${REGISTRY_FILE} (HTTP ${getRes.status}): ${errText}`);
  }

  const nowIso = new Date().toISOString();
  let currentSha;
  let registry = {
    schemaVersion: 1,
    registryName: 'ArtDock Official Station Registry',
    sourceRepo: REGISTRY_REPO,
    lastUpdated: nowIso,
    apps: [],
  };

  if (getRes.ok) {
    const filePayload = await getRes.json();
    currentSha = filePayload.sha;
    const decoded = Buffer.from(filePayload.content || '', 'base64').toString('utf8');
    registry = JSON.parse(decoded);
    if (!Array.isArray(registry.apps)) {
      registry.apps = [];
    }
  }

  const existingIdx = registry.apps.findIndex((item) => item && item.id === entry.id);
  if (existingIdx >= 0) {
    const previous = registry.apps[existingIdx];
    registry.apps[existingIdx] = {
      ...previous,
      ...entry,
      iconUrl: entry.iconUrl || previous.iconUrl || '',
      screenshots:
        Array.isArray(entry.screenshots) && entry.screenshots.length > 0
          ? entry.screenshots
          : Array.isArray(previous.screenshots)
            ? previous.screenshots
            : [],
      updatedAt: nowIso,
    };
  } else {
    registry.apps.push(entry);
  }

  registry.lastUpdated = nowIso;
  const serialized = `${JSON.stringify(registry, null, 2)}\n`;
  const encodedContent = Buffer.from(serialized, 'utf8').toString('base64');

  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: `chore(registry): register ${entry.name} (${entry.id})`,
      content: encodedContent,
      branch: REGISTRY_BRANCH,
      ...(currentSha ? { sha: currentSha } : {}),
    }),
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`Gagal menulis ${REGISTRY_FILE} (HTTP ${putRes.status}): ${errText}`);
  }

  const putData = await putRes.json();
  return {
    action: existingIdx >= 0 ? 'diperbarui' : 'ditambahkan',
    commitUrl: putData.commit?.html_url || `https://github.com/${REGISTRY_REPO}`,
  };
}

async function promptNonEmpty(rl, question, validator) {
  while (true) {
    const answer = (await rl.question(question)).trim();
    if (!answer) {
      console.log('  Input wajib diisi.');
      continue;
    }
    if (validator) {
      const error = validator(answer);
      if (error) {
        console.log(`  ${error}`);
        continue;
      }
    }
    return answer;
  }
}

async function collectConfigInteractive(initialOpts) {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    console.log('\n=== ArtDock Register App CLI ===\n');

    const name = initialOpts.name.trim()
      ? initialOpts.name.trim()
      : await promptNonEmpty(rl, '1. Nama aplikasi (contoh: Crimson Lens): ');

    const packageName = initialOpts.packageName.trim()
      ? initialOpts.packageName.trim()
      : await promptNonEmpty(
          rl,
          '2. Package Name / Application ID (contoh: com.abvshel.crimsonlens): ',
          (val) =>
            PACKAGE_ID_REGEX.test(val)
              ? null
              : 'Format package Android tidak valid (minimal 2 segmen, mis. com.abvshel.app).',
        );

    const descriptionInput = initialOpts.description.trim()
      ? initialOpts.description.trim()
      : (await rl.question('3. Deskripsi singkat (1 kalimat): ')).trim();
    const description =
      descriptionInput || `Aplikasi Android ${name} terhubung ke ArtDock Station.`;

    const defaultRepoSuggestion = `${REGISTRY_OWNER}/${slugifyRepoName(name)}`;
    let repo;
    if (initialOpts.repo.trim()) {
      repo = normalizeGitHubRepo(initialOpts.repo, name);
    } else {
      while (true) {
        const rawRepo = await rl.question(
          `4. Repo GitHub (owner/repo, default [${defaultRepoSuggestion}]): `,
        );
        try {
          repo = normalizeGitHubRepo(rawRepo, name);
          break;
        } catch (err) {
          console.log(`  ${err.message}`);
        }
      }
    }

    let stack = resolveTechStack(initialOpts.stack);
    while (!stack) {
      console.log('5. Pilih Tech Stack:');
      console.log('   1: Expo / React Native');
      console.log('   2: Kotlin / Android Native');
      console.log('   3: Flutter');
      console.log('   4: Godot');
      const rawStack = await rl.question('   Pilihan (1-4): ');
      stack = resolveTechStack(rawStack);
      if (!stack) {
        console.log('  Pilihan tidak valid. Masukkan 1, 2, 3, atau 4.');
      }
    }

    let channel = initialOpts.channel ? normalizeChannel(initialOpts.channel) : null;
    while (!channel) {
      const rawChannel = await rl.question(
        '6. Saluran rilis awal (stable / beta) [stable]: ',
      );
      channel = normalizeChannel(rawChannel);
      if (!channel) {
        console.log('  Masukkan "stable" atau "beta".');
      }
    }

    let projectDir = stripSurroundingQuotes(initialOpts.projectDir);
    if (!projectDir) {
      projectDir = stripSurroundingQuotes(
        await rl.question(
          '7. Path direktori lokal proyek (opsional, tekan Enter untuk lewati): ',
        ),
      );
    }

    return {
      rl,
      name,
      packageName,
      description,
      repo,
      stack,
      channel,
      projectDir,
    };
  } catch (err) {
    rl.close();
    throw err;
  }
}

function collectConfigNonInteractive(opts) {
  const name = opts.name.trim();
  const packageName = opts.packageName.trim();
  const stack = resolveTechStack(opts.stack);
  const channel = normalizeChannel(opts.channel || 'stable');

  if (!name) {
    throw new Error('--name wajib diisi pada mode --non-interactive.');
  }
  if (!packageName || !PACKAGE_ID_REGEX.test(packageName)) {
    throw new Error('--package wajib valid (contoh: com.abvshel.crimsonlens).');
  }
  if (!stack) {
    throw new Error('--stack wajib diisi (1|expo, 2|kotlin, 3|flutter, 4|godot).');
  }
  if (!channel) {
    throw new Error('--channel harus bernilai "stable" atau "beta".');
  }

  return {
    rl: null,
    name,
    packageName,
    description:
      opts.description.trim() ||
      `Aplikasi Android ${name} terhubung ke ArtDock Station.`,
    repo: normalizeGitHubRepo(opts.repo, name),
    stack,
    channel,
    projectDir: stripSurroundingQuotes(opts.projectDir),
  };
}

async function askYesNo(rl, question, defaultYes = false) {
  if (!rl) {
    return false;
  }
  const answer = (await rl.question(question)).trim().toLowerCase();
  if (!answer) {
    return defaultYes;
  }
  return answer === 'y' || answer === 'yes' || answer === 'ya';
}

function readExpoProjectId(projectDir) {
  const appJsonPath = path.join(projectDir, 'app.json');
  if (!fs.existsSync(appJsonPath)) {
    return { exists: false, projectId: '' };
  }

  try {
    const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
    const projectId = appJson?.expo?.extra?.eas?.projectId;
    return {
      exists: true,
      projectId: typeof projectId === 'string' ? projectId.trim() : '',
    };
  } catch {
    return { exists: true, projectId: '' };
  }
}

function runInteractiveNpxInProject(args, projectDir) {
  const result = spawnSync('npx', args, {
    stdio: 'inherit',
    cwd: projectDir,
    shell: process.platform === 'win32',
  });
  return {
    ok: !result.error && result.status === 0,
    status: result.status,
    error: result.error,
  };
}

async function setupExpoProjectAutomation({
  projectDir,
  dryRun,
  nonInteractive,
  rlState,
}) {
  const summary = {
    easJsonStatus: null,
    releaseScriptStatus: null,
    packageScriptStatus: null,
    projectId: '',
    easInitStatus: null,
    easCredentialsStatus: null,
  };

  // 1. Auto-Setup eas.json
  const easJsonPath = path.join(projectDir, 'eas.json');
  if (!fs.existsSync(easJsonPath)) {
    if (dryRun) {
      summary.easJsonStatus = 'dry-run-create';
      console.log(`[DRY RUN] Akan membuat eas.json di: ${easJsonPath}`);
    } else {
      fs.writeFileSync(
        easJsonPath,
        `${JSON.stringify(DEFAULT_EAS_JSON, null, 2)}\n`,
        'utf8',
      );
      summary.easJsonStatus = 'created';
      console.log(`[OK] Membuat eas.json di: ${easJsonPath}`);
    }
  } else {
    summary.easJsonStatus = 'exists';
  }

  // 2. Auto-Copy Generic Release Script & package.json "release"
  const sourceReleasePath = path.join(ROOT_DIR, 'scripts', 'release.mjs');
  const targetScriptsDir = path.join(projectDir, 'scripts');
  const targetReleasePath = path.join(targetScriptsDir, 'release.mjs');

  if (!fs.existsSync(sourceReleasePath)) {
    console.warn(
      `[Peringatan] Sumber skrip rilis tidak ditemukan: ${sourceReleasePath}`,
    );
  } else if (!fs.existsSync(targetReleasePath)) {
    if (dryRun) {
      summary.releaseScriptStatus = 'dry-run-copy';
      console.log(
        `[DRY RUN] Akan menyalin scripts/release.mjs ke: ${targetReleasePath}`,
      );
    } else {
      fs.mkdirSync(targetScriptsDir, { recursive: true });
      fs.copyFileSync(sourceReleasePath, targetReleasePath);
      summary.releaseScriptStatus = 'copied';
      console.log(`[OK] Menyalin scripts/release.mjs ke: ${targetReleasePath}`);
    }
  } else {
    summary.releaseScriptStatus = 'exists';
  }

  const pkgJsonPath = path.join(projectDir, 'package.json');
  if (fs.existsSync(pkgJsonPath)) {
    try {
      const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
      const scripts =
        pkgJson.scripts && typeof pkgJson.scripts === 'object'
          ? pkgJson.scripts
          : {};

      if (!scripts.release) {
        if (dryRun) {
          summary.packageScriptStatus = 'dry-run-update';
          console.log(
            `[DRY RUN] Akan menambahkan "release": "node scripts/release.mjs" ke: ${pkgJsonPath}`,
          );
        } else {
          pkgJson.scripts = {
            ...scripts,
            release: 'node scripts/release.mjs',
          };
          fs.writeFileSync(
            pkgJsonPath,
            `${JSON.stringify(pkgJson, null, 2)}\n`,
            'utf8',
          );
          summary.packageScriptStatus = 'added';
          console.log(
            `[OK] Menambahkan script "release" ke: ${pkgJsonPath}`,
          );
        }
      } else {
        summary.packageScriptStatus = 'exists';
      }
    } catch (error) {
      console.warn(
        `[Peringatan] Gagal membaca/memperbarui package.json: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  // 3. Auto-Check expo.extra.eas.projectId (eas init)
  let appCheck = readExpoProjectId(projectDir);
  summary.projectId = appCheck.projectId;

  const runWithSuspendedReadline = (args) => {
    const hadRl = Boolean(rlState.current);
    if (rlState.current) {
      rlState.current.close();
      rlState.current = null;
    }
    try {
      return runInteractiveNpxInProject(args, projectDir);
    } finally {
      if (hadRl) {
        rlState.current = createInterface({
          input: process.stdin,
          output: process.stdout,
        });
      }
    }
  };

  if (appCheck.exists && !appCheck.projectId) {
    if (dryRun) {
      summary.easInitStatus = 'dry-run-needed';
      console.log(
        '[DRY RUN] expo.extra.eas.projectId kosong; akan menawarkan "npx eas-cli init".',
      );
    } else if (nonInteractive || !rlState.current) {
      summary.easInitStatus = 'skipped-non-interactive';
      console.log(
        '[Info] expo.extra.eas.projectId belum terisi. Jalankan "npx eas-cli init" di direktori proyek.',
      );
    } else {
      const shouldInit = await askYesNo(
        rlState.current,
        'expo.extra.eas.projectId belum terisi di app.json. Jalankan "npx eas-cli init" sekarang? (Y/n): ',
        true,
      );
      if (shouldInit) {
        console.log(`\nMenjalankan "npx eas-cli init" di ${projectDir}...\n`);
        const initRes = runWithSuspendedReadline(['eas-cli', 'init']);
        appCheck = readExpoProjectId(projectDir);
        summary.projectId = appCheck.projectId;
        summary.easInitStatus =
          initRes.ok && appCheck.projectId ? 'completed' : 'failed';
        if (!initRes.ok) {
          console.warn(
            `[Peringatan] "npx eas-cli init" berakhir dengan kode ${initRes.status ?? 'error'}.`,
          );
        }
      } else {
        summary.easInitStatus = 'declined';
      }
    }
  } else if (!appCheck.exists) {
    console.warn(
      `[Peringatan] app.json tidak ditemukan di ${projectDir}; melewati pengecekan EAS projectId & credentials.`,
    );
  }

  // 4. Interactive Keystore Setup (eas credentials -p android)
  if (summary.projectId) {
    if (dryRun) {
      summary.easCredentialsStatus = 'dry-run-available';
      console.log(
        `[DRY RUN] Project ID EAS terdeteksi (${summary.projectId}); akan menawarkan "npx eas-cli credentials -p android".`,
      );
    } else if (nonInteractive || !rlState.current) {
      summary.easCredentialsStatus = 'skipped-non-interactive';
    } else {
      const shouldSetupCreds = await askYesNo(
        rlState.current,
        `Project ID EAS siap (${summary.projectId}). Jalankan "npx eas-cli credentials -p android" untuk menyiapkan Android Keystore? (Y/n): `,
        true,
      );
      if (shouldSetupCreds) {
        console.log(
          `\nMenjalankan "npx eas-cli credentials -p android" di ${projectDir}...\n`,
        );
        const credsRes = runWithSuspendedReadline([
          'eas-cli',
          'credentials',
          '-p',
          'android',
        ]);
        summary.easCredentialsStatus = credsRes.ok ? 'completed' : 'failed';
        if (!credsRes.ok) {
          console.warn(
            `[Peringatan] "npx eas-cli credentials -p android" berakhir dengan kode ${credsRes.status ?? 'error'}.`,
          );
        }
      } else {
        summary.easCredentialsStatus = 'declined';
      }
    }
  }

  return summary;
}

function buildRegistryEntry({
  name,
  packageName,
  description,
  repo,
  channel,
  localMeta,
  screenshotUrls = [],
}) {
  const nowIso = new Date().toISOString();
  return {
    id: packageName,
    name,
    description,
    version: localMeta.version,
    buildNumber: localMeta.buildNumber,
    status: channel === 'beta' ? 'beta' : 'stable',
    channel,
    repoUrl: `https://github.com/${repo}`,
    apkUrl: `https://github.com/${repo}/releases/latest/download/${DEFAULT_APK_FILENAME}`,
    iconUrl: localMeta.iconUrl,
    screenshots: screenshotUrls,
    changelog: `Entri awal ${name} terdaftar untuk rilis otomatis melalui ArtDock.`,
    updatedAt: nowIso,
  };
}

function printNextStepsChecklist(
  config,
  entry,
  workflowTargetPath,
  pushResult,
  screenshotInfo,
  screenshotsUploaded,
  expoSummary,
) {
  console.log('\n=== Ringkasan Onboarding ===');
  console.log(`Aplikasi   : ${entry.name} (${entry.id})`);
  console.log(`Tech Stack : ${config.stack.label}`);
  console.log(`Channel    : ${entry.channel}`);
  console.log(`Repository : ${entry.repoUrl}`);

  if (workflowTargetPath) {
    console.log(`Workflow   : ${workflowTargetPath}`);
  } else {
    console.log(
      `Workflow   : Salin template templates/workflows/${config.stack.templateFile} ke .github/workflows/publish-artdock.yml`,
    );
  }

  if (expoSummary) {
    const easJsonLabel =
      expoSummary.easJsonStatus === 'created'
        ? 'dibuat baru'
        : expoSummary.easJsonStatus === 'dry-run-create'
          ? 'akan dibuat [DRY RUN]'
          : 'sudah tersedia';
    const releaseLabel =
      expoSummary.releaseScriptStatus === 'copied'
        ? 'disalin ke scripts/release.mjs'
        : expoSummary.releaseScriptStatus === 'dry-run-copy'
          ? 'akan disalin ke scripts/release.mjs [DRY RUN]'
          : 'sudah tersedia';
    console.log(`EAS Config : eas.json (${easJsonLabel})`);
    console.log(`Rilis CLI  : ${releaseLabel}`);
    console.log(
      `Project ID : ${expoSummary.projectId || 'belum terisi (jalankan npx eas-cli init)'}`,
    );
  }

  if (screenshotInfo.items.length > 0) {
    if (screenshotsUploaded) {
      console.log(
        `Screenshots: ${screenshotInfo.items.length} file diunggah ke ${REGISTRY_REPO} (assets/screenshots/${screenshotInfo.appIdSlug}/)`,
      );
    } else {
      console.log(
        `Screenshots: ${screenshotInfo.items.length} file terdeteksi di ${screenshotInfo.sourceDir}`,
      );
    }
  }

  if (pushResult) {
    console.log(`Registry   : Entri berhasil ${pushResult.action} di ${REGISTRY_REPO}`);
    console.log(`Commit URL : ${pushResult.commitUrl}`);
  } else {
    console.log('\nBlok JSON entri untuk artdock-registry.json:');
    console.log(JSON.stringify(entry, null, 2));

    if (screenshotInfo.items.length > 0 && !screenshotsUploaded) {
      console.log(
        `\nDaftar unggah screenshot ke repository ${REGISTRY_REPO} (sebelum commit JSON di atas):`,
      );
      for (const item of screenshotInfo.items) {
        console.log(`- ${item.sourceFileName} -> ${item.repoPath}`);
      }
    }
  }

  console.log('\nLangkah selanjutnya di repository proyek target:');
  console.log(
    `1. Buka https://github.com/${config.repo}/settings/secrets/actions dan tambahkan secret:`,
  );
  console.log(
    `   - ARTDOCK_REGISTRY_TOKEN : Fine-grained PAT (Contents: Read and write ke ${REGISTRY_REPO})`,
  );
  if (config.stack.key === 'expo') {
    console.log('   - EXPO_TOKEN             : Access token Expo / EAS');
    if (expoSummary && !expoSummary.projectId) {
      console.log('2. Jalankan "npx eas-cli init" lalu "npx eas-cli credentials -p android" di folder proyek.');
      console.log('3. Commit perubahan (workflow, eas.json, scripts/release.mjs, package.json, app.json), lalu jalankan "npm run release".\n');
    } else if (
      expoSummary &&
      expoSummary.easCredentialsStatus !== 'completed'
    ) {
      console.log('2. Pastikan Android Keystore sudah disiapkan dengan "npx eas-cli credentials -p android".');
      console.log('3. Commit perubahan (workflow, eas.json, scripts/release.mjs, package.json), lalu jalankan "npm run release".\n');
    } else {
      console.log('2. Commit seluruh perubahan (workflow, eas.json, scripts/release.mjs, package.json), lalu jalankan "npm run release" untuk rilis perdana.\n');
    }
  } else {
    if (config.stack.key === 'kotlin' || config.stack.key === 'godot') {
      console.log(
        '   - (Opsional) ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD',
      );
    }
    console.log('2. Commit .github/workflows/publish-artdock.yml, lalu push tag v1.0.0 untuk merilis APK perdana.\n');
  }
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const config = opts.nonInteractive
    ? collectConfigNonInteractive(opts)
    : await collectConfigInteractive(opts);

  const rlState = { current: config.rl };

  try {
    let resolvedDir = '';
    if (config.projectDir) {
      const candidate = path.resolve(config.projectDir);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        resolvedDir = candidate;
      } else {
        console.warn(
          `\n[Peringatan] Direktori proyek tidak ditemukan: ${candidate}. Workflow tidak disalin.`,
        );
      }
    }

    const localMeta = detectLocalProjectMetadata(
      resolvedDir,
      config.stack.key,
      config.repo,
    );
    const screenshotInfo = discoverLocalScreenshots(
      resolvedDir,
      config.packageName,
    );
    if (screenshotInfo.items.length > 0) {
      console.log(
        `\n[Info] Terdeteksi ${screenshotInfo.items.length} screenshot di: ${screenshotInfo.sourceDir}`,
      );
    }

    const entry = buildRegistryEntry({
      name: config.name,
      packageName: config.packageName,
      description: config.description,
      repo: config.repo,
      channel: config.channel,
      localMeta,
      screenshotUrls: screenshotInfo.items.map((item) => item.rawUrl),
    });

    let workflowWrittenPath = null;
    if (resolvedDir) {
      const workflowDir = path.join(resolvedDir, '.github', 'workflows');
      const targetPath = path.join(workflowDir, 'publish-artdock.yml');
      const renderedWorkflow = renderWorkflowTemplate(
        config.stack.templateFile,
        entry,
      );

      if (opts.dryRun) {
        workflowWrittenPath = `${targetPath} [DRY RUN]`;
        console.log(`\n[DRY RUN] Akan menulis workflow ${config.stack.templateFile} ke: ${targetPath}`);
      } else {
        let shouldWrite = true;
        if (fs.existsSync(targetPath) && !opts.force && rlState.current) {
          shouldWrite = await askYesNo(
            rlState.current,
            `File ${targetPath} sudah ada. Timpa? (y/N): `,
            false,
          );
        }

        if (shouldWrite) {
          fs.mkdirSync(workflowDir, { recursive: true });
          fs.writeFileSync(targetPath, renderedWorkflow, 'utf8');
          workflowWrittenPath = targetPath;
          console.log(`\n[OK] Workflow berhasil dipasang ke: ${targetPath}`);
        } else {
          console.log(`\n[Lewati] Tidak menimpa ${targetPath}.`);
        }
      }
    }

    let expoSummary = null;
    if (resolvedDir && config.stack.key === 'expo') {
      expoSummary = await setupExpoProjectAutomation({
        projectDir: resolvedDir,
        dryRun: opts.dryRun,
        nonInteractive: opts.nonInteractive,
        rlState,
      });
    }

    const { token, source } = resolveRegistryToken();
    let pushResult = null;
    let screenshotsUploaded = false;

    if (token) {
      if (opts.dryRun) {
        console.log(
          `[DRY RUN] Token terdeteksi (${source}); skip unggah screenshot & push API ke ${REGISTRY_REPO}.`,
        );
      } else if (opts.push === false) {
        console.log(`[Lewati] --no-push aktif; entri tidak dikirim ke ${REGISTRY_REPO}.`);
      } else {
        let shouldPush = opts.push === true;
        if (opts.push === null && rlState.current) {
          const uploadNote =
            screenshotInfo.items.length > 0
              ? ` dan unggah ${screenshotInfo.items.length} screenshot`
              : '';
          shouldPush = await askYesNo(
            rlState.current,
            `Token registry ditemukan (${source}). Push entri awal${uploadNote} langsung ke ${REGISTRY_REPO}? (y/N): `,
            false,
          );
        }

        if (shouldPush) {
          if (screenshotInfo.items.length > 0) {
            console.log(
              `Mengunggah ${screenshotInfo.items.length} screenshot ke ${REGISTRY_REPO}...`,
            );
            const uploadedUrls = await uploadScreenshotsToGitHubRegistry(
              screenshotInfo.items,
              entry,
              token,
            );
            entry.screenshots = uploadedUrls;
            screenshotsUploaded = true;
          }
          pushResult = await pushEntryToGitHubRegistry(entry, token);
        }
      }
    } else if (opts.push === true && !opts.dryRun) {
      throw new Error(
        'Opsi --push diminta, tetapi ARTDOCK_REGISTRY_TOKEN / GITHUB_TOKEN tidak ditemukan di env atau .env.local.',
      );
    }

    printNextStepsChecklist(
      config,
      entry,
      workflowWrittenPath,
      pushResult,
      screenshotInfo,
      screenshotsUploaded,
      expoSummary,
    );
  } finally {
    if (rlState.current) {
      rlState.current.close();
      rlState.current = null;
    }
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\n[Register App Error] ${message}`);
  process.exit(1);
});
