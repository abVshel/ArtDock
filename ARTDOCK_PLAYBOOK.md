# ARTDOCK PLAYBOOK

Panduan praktis siap salin untuk merilis versi baru **ArtDock** dan mengintegrasikan aplikasi Expo/Android baru ke **ArtDock Station**.

---

## 1. Checklist Rilis Versi Baru ArtDock

Setiap rilis tag `v*` akan memicu workflow [`.github/workflows/build-artdock.yml`](.github/workflows/build-artdock.yml) untuk membangun `./artdock.apk` via EAS Local Build, membuat GitHub Release, dan otomatis memperbarui entri ArtDock di `abVshel/artdock-registry`.

### Rilis Otomatis Satu Perintah

Tidak perlu lagi mengedit `app.json`, `package.json`, atau membuat tag Git secara manual. Pastikan perubahan kode sudah di-commit, lalu jalankan salah satu perintah berikut di root proyek:

- **Rilis Patch** (mis. `1.0.5` → `1.0.6`, build `+1`):
  ```powershell
  npm run release
  ```
- **Rilis Minor** (mis. `1.0.5` → `1.1.0`, build `+1`):
  ```powershell
  npm run release:minor
  ```
- **Rilis Major** (mis. `1.0.5` → `2.0.0`, build `+1`):
  ```powershell
  npm run release:major
  ```

### Apa yang Dikerjakan `scripts/release.mjs` Secara Otomatis?

1. Memeriksa bahwa working tree Git bersih dan `expo.extra.eas.projectId` terisi di `app.json`.
2. Menaikkan `expo.version`, `version` di `package.json`, dan `expo.android.versionCode` (`+1`).
3. Menjalankan validasi TypeScript (`npx tsc --noEmit`) sebelum membuat commit.
4. Menjalankan `git add app.json package.json`, `git commit -m "chore(release): v<newVersion> (build <newVersionCode>)"`, `git tag v<newVersion>`, `git push origin main`, dan `git push origin v<newVersion>`.
5. Menampilkan ringkasan versi baru beserta tautan GitHub Actions (`https://github.com/abVshel/ArtDock/actions`).

> Untuk perubahan besar pada aset/bundling sebelum menjalankan rilis, Anda juga dapat menjalankan `npx expo export --platform android` terlebih dahulu sebelum commit fitur.

### Verifikasi Setelah Menjalankan Perintah Rilis

- Pantau tab **Actions** pada repo [abVshel/ArtDock](https://github.com/abVshel/ArtDock/actions).
- Setelah job selesai, pastikan file `artdock.apk` terlampir di **GitHub Releases** dan entri `com.artdock.station` pada `abVshel/artdock-registry/artdock-registry.json` sudah memuat `version`, `buildNumber`, dan `apkUrl` baru.

---

## 2. Checklist & Templat Integrasi Aplikasi Baru ke ArtDock

Gunakan panduan ini saat ingin menambahkan aplikasi Android berbasis Expo baru (mis. *Jejak*, *WPA Analyzer*, atau proyek baru lainnya) agar otomatis terbit ke ArtDock Station setiap kali merilis tag `v*`.

### A. Syarat `app.json` di Repo Aplikasi Target

Pastikan objek `expo` pada `app.json` aplikasi target memiliki field berikut:

```json
{
  "expo": {
    "name": "NamaAplikasi",
    "slug": "nama-aplikasi",
    "description": "Deskripsi singkat 1-2 kalimat yang jelas untuk pengguna.",
    "version": "1.0.0",
    "icon": "./assets/images/icon.png",
    "android": {
      "package": "com.abvshel.namaaplikasi",
      "versionCode": 1
    },
    "extra": {
      "eas": {
        "projectId": "<PROJECT_ID_DARI_EAS_INIT>"
      }
    }
  }
}
```

> Jalankan `npx eas-cli init` satu kali di repo aplikasi target bila `extra.eas.projectId` belum ada.

### B. Syarat `eas.json` di Repo Aplikasi Target

Pastikan profil `preview` menghasilkan APK mandiri (`"buildType": "apk"`):

```json
{
  "cli": {
    "version": ">= 16.0.0",
    "appVersionSource": "local"
  },
  "build": {
    "preview": {
      "distribution": "internal",
      "android": {
        "buildType": "apk"
      }
    }
  }
}
```

### C. 2 Secrets GitHub Actions yang Wajib Diisi

Buka **Repository Settings → Secrets and variables → Actions → New repository secret** pada repo aplikasi target, lalu tambahkan:

1. **`EXPO_TOKEN`**
   - Token akses EAS dari [expo.dev/settings/access-tokens](https://expo.dev/settings/access-tokens).
2. **`REGISTRY_REPO_TOKEN`**
   - GitHub Fine-Grained Personal Access Token (PAT) dengan konfigurasi:
     - **Repository access**: *Only select repositories* → `abVshel/artdock-registry`
     - **Permissions**: **Contents → Read and write**

### D. Templat Workflow Siap Salin

Simpan blok YAML berikut sebagai `.github/workflows/publish-artdock.yml` di repositori aplikasi target:

```yaml
name: Publish APK to ArtDock

on:
  push:
    tags:
      - 'v*'
  workflow_dispatch:
    inputs:
      whats_new:
        description: 'Ringkasan fitur baru (opsional, pisahkan baris baru atau ;)'
        required: false
        default: ''
        type: string

permissions:
  contents: write

jobs:
  publish-to-artdock:
    uses: abVshel/artdock-registry/.github/workflows/reusable-expo-artdock.yml@main
    with:
      apk_filename: 'app-release.apk'
      app_status: 'stable'
      eas_profile: 'preview'
      whats_new: ${{ inputs.whats_new || '' }}
    secrets:
      EXPO_TOKEN: ${{ secrets.EXPO_TOKEN }}
      REGISTRY_REPO_TOKEN: ${{ secrets.REGISTRY_REPO_TOKEN }}
```

*(Opsional: ganti `apk_filename` sesuai nama aplikasi, misalnya `'jejak.apk'`, atau ubah `app_status` menjadi `'beta'` bila ingin menampilkan lencana BETA di sheet detail).*

### E. Konvensi Pesan Commit untuk Bagian "APA YANG BARU?"

Workflow pusat akan mengambil commit sejak tag `v*` sebelumnya, menyaring pesan teknis, lalu mengisi `whatsNew` otomatis di `artdock-registry.json`:

- **Gunakan prefix `feat:` atau `fix:` dengan bahasa yang mudah dipahami pengguna**:
  - `feat: tambah peta rute perjalanan harian` → tampil sebagai *"Tambah peta rute perjalanan harian"*
  - `fix: perbaiki galeri foto yang lambat dimuat` → tampil sebagai *"Perbaiki galeri foto yang lambat dimuat"*
- **Pesan teknis otomatis diabaikan** dari "APA YANG BARU?" (seperti `chore(release): ...`, `bump version`, `update workflow`, `merge branch`, `ci:`, `build:`).
- Jika dalam satu rilis tidak ada commit `feat:` / `fix:`, ArtDock otomatis menampilkan fallback ramah pengguna:
  `Pembaruan stabilitas dan peningkatan performa aplikasi <Nama> <Versi>.`
