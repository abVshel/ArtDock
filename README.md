# ArtDock

**ArtDock** (`com.artdock.station`) adalah personal Android app station berbasis Expo / React Native untuk memasang, memperbarui, memverifikasi integritas APK (SHA-256), dan mengelola rilisan aplikasi langsung dari repositori GitHub (`abVshel/artdock-registry`).

---

## Perintah Utama

- **Menjalankan aplikasi (dev client / Metro):** `npm start`
- **Validasi TypeScript:** `npm run typecheck` (`npx tsc --noEmit`)
- **Daftarkan proyek aplikasi baru + CI/CD:** `npm run register-app`
- **Rilis versi baru ArtDock (patch / minor / major):** `npm run release` / `npm run release:minor` / `npm run release:major`

---

## Onboarding Proyek Lintas Bahasa (`npm run register-app`)

ArtDock mendukung publikasi APK otomatis ke `abVshel/artdock-registry` dari berbagai tech stack melalui CLI interaktif `npm run register-app` dan template modular di `templates/workflows/`.

### 1. Jalankan CLI Pendaftaran

```powershell
npm run register-app
```

CLI akan menanyakan secara ringkas:
1. Nama aplikasi (contoh: `Crimson Lens`)
2. Package Name / Application ID (contoh: `com.abvshel.crimsonlens`)
3. Deskripsi singkat (1 kalimat)
4. Repository GitHub (`owner/repo`, otomatis memakai prefix `abVshel/` jika hanya menulis nama repo)
5. Tech Stack (`1: Expo / React Native`, `2: Kotlin / Android Native`, `3: Flutter`, `4: Godot`)
6. Saluran rilis awal (`stable` atau `beta`, default `stable`)
7. Path direktori lokal proyek *(opsional)*

Opsi CLI tambahan:
- `npm run register-app -- --help` — menampilkan panduan lengkap & opsi non-interaktif.
- `npm run register-app -- --dry-run` — simulasi tanpa menulis file ke proyek atau mengirim commit ke GitHub.

### 2. Template Workflow CI/CD yang Tersedia (`templates/workflows/`)

Jika path direktori lokal proyek diisi, skrip otomatis menyalin template yang sesuai dengan placeholder terisi ke `<projectDir>/.github/workflows/publish-artdock.yml`:

| Tech Stack | Template | Build Command | Secret Wajib | Secret Opsional |
| --- | --- | --- | --- | --- |
| **Expo / React Native** | [expo.yml](templates/workflows/expo.yml) | `npx eas-cli build --platform android --profile preview --local` | `EXPO_TOKEN`, `ARTDOCK_REGISTRY_TOKEN` | — |
| **Kotlin / Android Native** | [kotlin.yml](templates/workflows/kotlin.yml) | `./gradlew assembleRelease` | `ARTDOCK_REGISTRY_TOKEN` | `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` |
| **Flutter** | [flutter.yml](templates/workflows/flutter.yml) | `flutter build apk --release` | `ARTDOCK_REGISTRY_TOKEN` | — |
| **Godot** | [godot.yml](templates/workflows/godot.yml) | `godot --headless --export-release "Android"` | `ARTDOCK_REGISTRY_TOKEN` | `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` |

Seluruh workflow di atas otomatis:
- Menghitung `fileSizeBytes` (`wc -c`) dan `sha256` (`sha256sum`) APK hasil build.
- Mengekstrak `version` serta `buildNumber` dari tag/konfigurasi proyek.
- Membuat GitHub Release dan melampirkan `app-release.apk`.
- Memperbarui entri pada `abVshel/artdock-registry` (`artdock-registry.json`) secara non-destruktif tanpa menghapus field opsional yang sudah ada seperti `screenshots` maupun `iconUrl`.

### 3. Auto-Upload Folder `screenshots/` (Opsional)

Jika di dalam direktori proyek target (`<projectDir>`) terdapat folder `screenshots/` atau `assets/screenshots/` berisi gambar (`.png`, `.jpg`, `.jpeg`, `.webp`):
- CLI `npm run register-app` otomatis mengurutkan file secara deterministik dan menormalkan namanya menjadi `<appIdSlug>-1.<ext>`, `<appIdSlug>-2.<ext>`, dst.
- Saat push API disetujui (`ARTDOCK_REGISTRY_TOKEN` / `GITHUB_TOKEN`), file screenshot otomatis diunggah ke `abVshel/artdock-registry` pada path `assets/screenshots/<appIdSlug>/` sebelum `artdock-registry.json` diperbarui, dan URL `raw.githubusercontent.com`-nya langsung terisi di field `screenshots`.
- Pada mode offline / tanpa token, blok JSON tetap mencantumkan URL target beserta daftar file dan path tujuan unggah di terminal.

### 4. Secrets & Publikasi Awal ke Registry

- **Push otomatis via CLI (opsional):** Jika environment variable `ARTDOCK_REGISTRY_TOKEN` / `GITHUB_TOKEN` tersedia (atau tersimpan di `.env.local` yang diabaikan Git), CLI dapat langsung menambahkan entri awal ke `abVshel/artdock-registry` melalui GitHub Contents API. Tanpa token, CLI menampilkan blok JSON siap salin di terminal.
- **Konfigurasi di repo aplikasi target:** Buka **Settings → Secrets and variables → Actions** pada repo aplikasi Anda, tambahkan secret `ARTDOCK_REGISTRY_TOKEN` (Fine-grained PAT dengan izin **Contents: Read and write** pada `abVshel/artdock-registry`) serta `EXPO_TOKEN` khusus untuk proyek Expo.
- **Rilis perdana:** Push tag versi (misalnya `git tag v1.0.0 && git push origin v1.0.0`) atau jalankan `workflow_dispatch` dari tab **Actions**.

---

## Dokumentasi Terkait

- [AGENTS.md](AGENTS.md) — Aturan arsitektur, standar UI/UX, validasi, dan protokol rilis ArtDock.
- [ARTDOCK_PLAYBOOK.md](ARTDOCK_PLAYBOOK.md) — Checklist praktis rilis ArtDock dan contoh konfigurasi `app.json` / `eas.json`.
