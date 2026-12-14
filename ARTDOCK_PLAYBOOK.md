# ARTDOCK PLAYBOOK

Panduan praktis siap salin untuk merilis versi baru **ArtDock** dan mengintegrasikan aplikasi Expo/Android baru ke **ArtDock Station**.

---

## 1. Checklist Rilis Versi Baru ArtDock

Setiap rilis tag `v*` akan memicu workflow [`.github/workflows/build-artdock.yml`](.github/workflows/build-artdock.yml) untuk membangun `./artdock.apk` via EAS Local Build, membuat GitHub Release, dan otomatis memperbarui entri ArtDock di `abVshel/artdock-registry`.

### Langkah Rilis

1. **Perbarui versi di `app.json`**:
   - Naikkan `expo.version` (mis. `"1.0.3"` → `"1.0.4"`).
   - Naikkan `expo.android.versionCode` (integer positif, mis. `3` → `4`).
   - Pastikan `expo.extra.eas.projectId` tetap ada (`"61266a39-3b45-4fab-84d4-6efe46dc9375"`).

2. **Jalankan validasi lokal wajib**:
   - Di PowerShell / terminal root proyek:
     ```powershell
     npx tsc --noEmit
     npx expo export --platform android
     ```
   - Pastikan kedua perintah selesai tanpa error.

3. **Commit & push ke `main`**:
   ```bash
   git add -A
   git commit -m "feat: ringkasan fitur atau perbaikan utama rilis ini"
   git push origin main
   ```

4. **Buat dan push tag rilis `vX.Y.Z`**:
   - **Bash / Git Bash**:
     ```bash
     git tag v1.0.4 && git push origin v1.0.4
     ```
   - **Windows PowerShell**:
     ```powershell
     git tag v1.0.4; git push origin v1.0.4
     ```

5. **Verifikasi di GitHub Actions**:
   - Pantau tab **Actions** pada repo `abVshel/ArtDock`.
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
