import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const VALID_BUMP_TYPES = new Set(['patch', 'minor', 'major']);

function parseArgs(argv) {
  let bumpType = 'patch';
  let hasExplicitBump = false;
  let dryRun = false;

  for (const arg of argv) {
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (!hasExplicitBump) {
      bumpType = arg;
      hasExplicitBump = true;
      continue;
    }
    throw new Error(`Argumen tidak dikenal: ${arg}`);
  }

  if (!VALID_BUMP_TYPES.has(bumpType)) {
    throw new Error(
      `Tipe bump "${bumpType}" tidak valid. Gunakan: patch, minor, atau major.`,
    );
  }

  return { bumpType, dryRun };
}

function bumpSemver(currentVersion, bumpType) {
  const match = String(currentVersion).trim().match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) {
    throw new Error(
      `Format expo.version "${currentVersion}" harus semver X.Y.Z (contoh: 1.0.5).`,
    );
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);

  if (bumpType === 'major') return `${major + 1}.0.0`;
  if (bumpType === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

function runGit(args, options = {}) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
}

function resolveActionsUrl() {
  try {
    const remote = runGit(['remote', 'get-url', 'origin'], { capture: true }).trim();
    const match = remote.match(/github\.com[:/]([^/]+\/[^/.]+)(?:\.git)?$/i);
    if (match) {
      return `https://github.com/${match[1]}/actions`;
    }
  } catch {
    // Abaikan jika remote origin belum diset
  }
  return 'https://github.com/abVshel';
}

function runTypecheck() {
  const localTsc = path.join(
    process.cwd(),
    'node_modules',
    'typescript',
    'bin',
    'tsc',
  );
  const result = fs.existsSync(localTsc)
    ? spawnSync(process.execPath, [localTsc, '--noEmit'], {
        stdio: 'inherit',
      })
    : spawnSync('npx tsc --noEmit', {
        stdio: 'inherit',
        shell: true,
      });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error('Validasi TypeScript (npx tsc --noEmit) gagal.');
  }
}

function main() {
  const { bumpType, dryRun } = parseArgs(process.argv.slice(2));
  const rootDir = process.cwd();
  const appJsonPath = path.join(rootDir, 'app.json');
  const packageJsonPath = path.join(rootDir, 'package.json');

  if (!fs.existsSync(appJsonPath) || !fs.existsSync(packageJsonPath)) {
    throw new Error('File app.json atau package.json tidak ditemukan di root proyek.');
  }

  if (!dryRun) {
    const dirtyStatus = runGit(['status', '--porcelain'], { capture: true }).trim();
    if (dirtyStatus.length > 0) {
      throw new Error(
        'Working tree masih memiliki perubahan yang belum di-commit. Commit atau stash perubahan Anda terlebih dahulu sebelum menjalankan rilis.',
      );
    }
  }

  const originalAppRaw = fs.readFileSync(appJsonPath, 'utf8');
  const originalPkgRaw = fs.readFileSync(packageJsonPath, 'utf8');

  const appJson = JSON.parse(originalAppRaw);
  const pkgJson = JSON.parse(originalPkgRaw);

  const expo = appJson.expo;
  if (!expo || !expo.android) {
    throw new Error('Struktur expo / expo.android pada app.json tidak lengkap.');
  }
  if (!expo.extra?.eas?.projectId) {
    throw new Error('expo.extra.eas.projectId wajib terisi di app.json.');
  }

  const appName = String(expo.name || pkgJson.name || 'App');
  const actionsUrl = resolveActionsUrl();

  const oldVersion = String(expo.version || '1.0.0');
  const oldVersionCode = Number(expo.android.versionCode || 0);
  if (!Number.isInteger(oldVersionCode) || oldVersionCode <= 0) {
    throw new Error(
      `expo.android.versionCode harus berupa integer positif (saat ini: ${expo.android.versionCode}).`,
    );
  }

  const newVersion = bumpSemver(oldVersion, bumpType);
  const newVersionCode = oldVersionCode + 1;
  const tagName = `v${newVersion}`;

  const existingTagCheck = spawnSync(
    'git',
    ['rev-parse', '-q', '--verify', `refs/tags/${tagName}`],
    { stdio: 'ignore' },
  );
  if (existingTagCheck.status === 0) {
    throw new Error(`Tag Git ${tagName} sudah ada.`);
  }

  console.log(
    `\nMenyiapkan rilis ${appName} (${bumpType})${dryRun ? ' [DRY RUN]' : ''}: v${oldVersion} (build ${oldVersionCode}) -> ${tagName} (build ${newVersionCode})\n`,
  );

  expo.version = newVersion;
  expo.android.versionCode = newVersionCode;
  pkgJson.version = newVersion;

  if (!dryRun) {
    fs.writeFileSync(appJsonPath, `${JSON.stringify(appJson, null, 2)}\n`, 'utf8');
    fs.writeFileSync(packageJsonPath, `${JSON.stringify(pkgJson, null, 2)}\n`, 'utf8');
  }

  let hasCommitted = false;

  try {
    if (fs.existsSync(path.join(rootDir, 'tsconfig.json'))) {
      console.log('1/4 Menjalankan validasi TypeScript (npx tsc --noEmit)...');
      runTypecheck();
    } else {
      console.log('1/4 Melewati validasi TypeScript (tsconfig.json tidak ditemukan).');
    }

    if (dryRun) {
      console.log('2/4 [DRY RUN] Melewati penulisan file, git commit, tag, dan push.');
    } else {
      console.log('2/4 Membuat commit rilis...');
      runGit(['add', 'app.json', 'package.json']);
      runGit([
        'commit',
        '-m',
        `chore(release): ${tagName} (build ${newVersionCode})`,
      ]);
      hasCommitted = true;

      console.log(`3/4 Membuat tag ${tagName}...`);
      runGit(['tag', tagName]);

      console.log('4/4 Mendorong commit ke origin main dan tag ke origin...');
      runGit(['push', 'origin', 'main']);
      runGit(['push', 'origin', tagName]);
    }
  } catch (error) {
    if (!dryRun && !hasCommitted) {
      fs.writeFileSync(appJsonPath, originalAppRaw, 'utf8');
      fs.writeFileSync(packageJsonPath, originalPkgRaw, 'utf8');
    }
    throw error;
  }

  console.log('\n========================================');
  console.log(dryRun ? `Dry-run rilis ${appName} selesai!` : `Rilis ${appName} berhasil dikirim!`);
  console.log(`Versi      : v${oldVersion} -> ${tagName}`);
  console.log(`Build Code : ${oldVersionCode} -> ${newVersionCode}`);
  console.log(`Tag        : ${tagName}`);
  console.log(`Actions    : ${actionsUrl}`);
  console.log('========================================\n');
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\n[Release Error] ${message}`);
  process.exit(1);
}
