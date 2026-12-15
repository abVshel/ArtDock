# AGENTS.md — Aturan Pengembangan ArtDock

Dokumen ini berisi aturan arsitektur, standar UI/UX, dan protokol rilis yang **wajib dipatuhi** setiap kali memodifikasi kode pada repositori **ArtDock**.

---

## 1. Infrastruktur Registry & Kompatibilitas

- **Endpoint Registry Terkunci**:
  - URL produksi utama berada di:
    `https://raw.githubusercontent.com/abVshel/artdock-registry/main/artdock-registry.json`
  - Konstanta `REGISTRY_URL` di `src/services/storageService.ts` bersifat tetap (tanpa input URL manual dari pengguna), disertai penyimpanan cache lokal di `artdock-registry-cache.json` dan parameter anti-cache `?t=${Date.now()}`.
- **Deteksi Paket & Perbandingan Versi**:
  - Deteksi aplikasi terpasang nyata dilakukan melalui native module `AndroidPackageBridgeModule` (`modules/android-package-bridge/android/src/main/java/expo/modules/androidpackagebridge/AndroidPackageBridgeModule.kt`) yang membaca `PackageInfoCompat.getLongVersionCode(packageInfo)` dan `packageInfo.versionName`.
  - Perbandingan status tombol (`Install` vs `Update` vs `Buka`) di `resolveAppAction()` (`src/services/registryService.ts`) wajib membandingkan `installedVersionCode` vs `app.buildNumber` secara numerik (`installedVersionCode < targetBuildNumber`), **bukan** membandingkan string versi semantik.
  - Jangan pernah mengganti `versionCode` yang valid dengan nilai default `0` atau `-1`.
- **Toleransi Skema & Validasi Parsial**:
  - Nilai `status` rilis standar adalah `'stable'` (`AppStatus = 'development' | 'beta' | 'stable' | 'production'`).
  - Validasi manifest (`sanitizeRegistryApp()` dan `parseAndNormalizeRegistry()` di `src/services/registryService.ts`) **dilarang** menggagalkan seluruh fetch menjadi status `Offline` hanya karena satu entri di `apps` tidak valid atau memakai `status` tak dikenal. Saring entri yang valid, catat `console.warn` untuk item yang dilewati, dan berikan fallback `status` ke `'stable'` serta fallback aman untuk field opsional (`iconUrl`, `description`, `changelog`, `whatsNew`).
  - **Kompatibilitas Mundur Field Opsional**: Field opsional pada entri aplikasi (`screenshots`, `fileSizeBytes`, `sha256`, `channel?: 'stable' | 'beta'`) dan root registry (`announcement?: { message: string; active?: boolean } | null`) **wajib** tetap opsional agar entri registry lama tanpa field tersebut berjalan normal.
  - **Filter Saluran Beta & Keamanan APK**: Saat preferensi `includeBeta` bernilai `false`, sembunyikan entri ber-channel `'beta'` melalui `filterVisibleCatalogApps()` kecuali paket aplikasi tersebut sudah terpasang di perangkat. Jika `app.sha256` tersedia, verifikasi checksum SHA-256 via `expo-crypto` di `src/services/apkInstallerService.ts` dan hapus file korup sebelum memicu installer sistem.
- **Notifikasi Pembaruan Latar Belakang**:
  - Tugas pengecekan berkala (`src/services/backgroundUpdateService.ts`) menggunakan `expo-task-manager`, `expo-background-fetch`, dan `expo-notifications`, dengan fallback aman agar aplikasi tidak crash di Expo Go maupun lingkungan non-native.
- **Self-Update ArtDock**:
  - Paket ArtDock sendiri (`com.artdock.station` dari `app.json`) dipisahkan ke `selfAppEntry` oleh `partitionRegistryApps()` (`src/services/registryService.ts`), disembunyikan dari daftar `AppCard` utama di `DashboardScreen.tsx`, serta tidak ikut dihitung pada badge angka tab filter (`Semua`, `Terpasang`, `Update`).
- **Deteksi & Kontrol Self-Update**:
  - Deteksi ketersediaan pembaruan ArtDock membandingkan `fetchSelfInstalledRecord()` terhadap `selfAppEntry.buildNumber` secara numerik melalui `hasSelfAppUpdate()` / `resolveAppAction()`, dan ditandai dengan dot badge gelap (`#111317`) pada tombol ikon Settings di `StationHeader.tsx` (`hasSelfUpdate`).
  - Kontrol pembaruan ArtDock dikelola di dalam kartu `"Pembaruan ArtDock"` pada `SettingsModal.tsx` (menampilkan versi terpasang `vX.Y.Z • Build N`, subjudul `"Versi terbaru terpasang."` bila mutakhir, atau target versi terbaru dengan tombol `"Perbarui ke vX.Y.Z"` beserta progres unduh dan peluncuran installer APK langsung dari dalam modal).

---

## 2. Standar Tema Visual & Copywriting Siap Demo

- **Tema Wajib "Crisp Editorial Monochrome" (`src/theme/theme.ts` & `src/components/Neumorphic.tsx`)**:
  - Gunakan permukaan datar presisi (*Crisp Flat Surface*) dua zona monokrom yang bersih tanpa layer shadow ganda/bertumpuk, tanpa gradien, dan tanpa warna neon/cyan/biru/ungu:
    - Zona Terang (`StationHeader` & header sheet): `#F4F5F7`, permukaan kartu/pill aktif `#FFFFFF` dengan border `1px` `#E2E5EB` (`elevation: 1`), wadah track filter `#E6E9EF`, teks `#111317` & `#646B78`.
    - Zona Gelap (wadah katalog utama, kartu aplikasi, & isi sheet): `#111317`, permukaan kartu `#1A1D24` dengan border `1px` `rgba(255, 255, 255, 0.08)`, surface pasif `#232730`, track switch nonaktif `#1E222B`, teks `#F4F5F7` & `#8B93A1`.
    - Status offline/bahaya: `#C94A4A`.
  - Gunakan `<NeumorphicBox />` (`FLAT_SURFACES` tunggal tanpa backplate berlapis) dan `<NeumorphicButton />` (`src/components/Neumorphic.tsx`) beranimasi scale `0.97` (`PRESS_SCALE`) saat ditekan.
  - Terapkan split layout melengkung simetris tanpa garis tepi tambahan (`StationHeader.tsx` `#F4F5F7` dengan `<ArtDockLogo />` vektor monokrom `#111317`/`#F4F5F7`, tombol ikon bundar `#FFFFFF` berborder `1px` `#E2E5EB`, wadah tab `#E6E9EF` tunggal dengan indikator `#FFFFFF` tunggal, mengalir mulus via overlap ke wadah `#111317` bersudut `borderTopLeftRadius: 32`, `borderTopRightRadius: 32` berheader `"Daftar Aplikasi"` di `DashboardScreen.tsx`).
  - Pada `AppCard.tsx`, gunakan satu kontainer `#1A1D24` (`borderRadius: 20`, border `1px` `rgba(255,255,255,0.08)`), wadah ikon `#111317`, dan tombol aksi `Install`/`Update` pil solid terang `#F4F5F7` berteks `#111317` (`Buka` memakai `#232730` berteks `#F4F5F7`).
  - Pada `AppDetailSheet.tsx` & `SettingsModal.tsx`, area atas `#F4F5F7` mengalir mulus via overlap ke panel `#111317` (`borderTopLeftRadius: 32`, `borderTopRightRadius: 32`) berisi kelompok `#1A1D24`, switch pil berjalur `#F4F5F7` / knop `#111317` saat ON (jalur `#1E222B` / knop `#7A8494` saat OFF), dan tombol CTA pil solid `#F4F5F7` berteks `#111317`.
  - Gunakan `FONTS.mono` hanya untuk nilai `Paket` pada kartu metadata.
- **Bebas Duplikasi Informasi**:
  - Jangan menampilkan informasi yang sama lebih dari satu kali dalam satu tampilan atau sheet.
  - Pada `src/components/AppDetailSheet.tsx`, judul sheet hanya menampilkan ikon dan nama aplikasi (tanpa subjudul `Tersedia:` / `Terpasang:`), karena informasi versi sudah tersedia di kartu metadata bagian bawah.
- **Tanpa Teks Teknis Mentah di UI**:
  - Jangan pernah menampilkan section log commit mentah (`CATATAN RILIS` / `changelog` mentah) atau prefix teknis (`feat:`, `fix:`, `chore(release):`, `bump version`, `update workflow`, `merge branch`, `ci:`, `build:`) di antarmuka pengguna.
  - Seluruh ringkasan fitur baru untuk bagian **"APA YANG BARU?"** wajib melalui `extractWhatsNewItems()` di `src/services/registryService.ts`, dengan fallback ramah pengguna:
    `Pembaruan stabilitas dan peningkatan performa aplikasi ${app.name} ${app.version}.`
- **Badge Status Minimalis**:
  - Sembunyikan badge status teknis (`DEVELOPMENT`, `STABLE`, `PRODUCTION`) dari samping judul di `AppDetailSheet.tsx`. Tampilkan badge ringan hanya apabila `status === 'beta'`.
- **Animasi, Label, & Format Metadata**:
  - Gunakan animasi native halus (`Animated.spring` dan `Animated.timing` dengan `useNativeDriver: true`) untuk indikator tab filter (`StationHeader.tsx`) dan bottom sheet (`AppDetailSheet.tsx`), serta `LayoutAnimation` saat filter berubah di `DashboardScreen.tsx`.
  - Jaga teks tetap ringkas dan ramah pengguna:
    - Deskripsi di `AppCard.tsx` maksimal 2 baris (`numberOfLines={2}`).
    - Status sinkronisasi singkat (`Terhubung • Baru saja`, `5m lalu`, `2j lalu`) disertai pesan diagnostik ringkas bila offline.
    - Format versi pada kartu metadata: `vX.Y.Z • Build N` (atau `Belum terpasang`).
    - Gunakan label singkat **`Paket`** (bukan `Package ID`) dengan nilai monospace.
    - Sembunyikan elemen opsional secara bersih saat data tidak tersedia dan hindari tombol/teks berlebihan: tampilkan banner pengumuman hanya saat `announcement?.active` dan `message` tidak kosong, galeri screenshot (`ScrollView` horizontal dengan lightbox layar penuh `#0B0D10` + `FlatList` paging + indikator `1 / N` saat thumbnail diketuk) hanya saat `screenshots` tersedia, baris `"Ukuran"` hanya saat `fileSizeBytes` tersedia, tombol ikon `Share` ringkas tanpa label teks, kontrol `"Bersihkan cache unduhan"` di `SettingsModal.tsx` menampilkan ukuran `.apk` hanya saat `> 0`, serta progres unduhan (`XX% • YY.Y MB`) menyatu di label tombol aksi tanpa menambah baris teks baru.
    - Pembersihan cache otomatis (`clearApkCache()` di `src/services/apkInstallerService.ts`) dijalankan sebelum mengunduh `.apk` baru dan menghapus file parsial jika unduhan gagal.
  - Untuk `Image` ikon pada `AppCard.tsx` dan `AppDetailSheet.tsx`, selalu tangani string `iconUrl` kosong atau gagal muat dengan fallback monogram inisial.

---

## 3. Aturan Wajib Sebelum Rilis Versi Baru

1. **Rilis Satu Perintah (`scripts/release.mjs`)**:
   - Gunakan skrip otomasi rilis agar tidak perlu mengedit `app.json`, `package.json`, atau membuat tag secara manual:
     - Patch (`1.0.5` → `1.0.6`): `npm run release`
     - Minor (`1.0.5` → `1.1.0`): `npm run release:minor`
     - Major (`1.0.5` → `2.0.0`): `npm run release:major`
   - Pastikan seluruh perubahan fitur/perbaikan kode sudah di-commit terlebih dahulu sebelum menjalankan `npm run release`.
   - Skrip otomatis menaikkan `expo.version`, `package.json` `version`, dan `expo.android.versionCode` (`+1`), memverifikasi `expo.extra.eas.projectId` terisi, menjalankan `npx tsc --noEmit`, lalu melakukan commit, tag `vX.Y.Z`, serta push ke `origin main` dan tag `vX.Y.Z`.
2. **Validasi Tambahan Saat Perubahan Khusus**:
   - Jalankan verifikasi bundling Android hingga sukses sebelum commit fitur:
     ```powershell
     npx expo export --platform android
     ```
   - Jika mengubah `.github/workflows/*.yml`, `plugins/withAndroidBridge.js`, atau kode native di `modules/android-package-bridge/`, validasi juga sintaks YAML serta `npx expo prebuild --platform android --clean`.

---

## 4. Onboarding Proyek Lintas Bahasa (`npm run register-app`)

- **CLI Pendaftaran (`scripts/register-app.mjs`)**:
  - Gunakan `npm run register-app` (memakai modul bawaan `node:readline/promises`, tanpa menambah dependency eksternal) untuk mendaftarkan proyek baru ke `abVshel/artdock-registry` dan memasang `.github/workflows/publish-artdock.yml` di direktori proyek target.
  - Jika direktori proyek memiliki folder `screenshots/` atau `assets/screenshots/` (`.png`, `.jpg`, `.jpeg`, `.webp`), urutkan file secara deterministik menjadi `<appIdSlug>-1.<ext>`, dst., unggah ke `assets/screenshots/<appIdSlug>/` di `abVshel/artdock-registry` melalui GitHub Contents API sebelum upsert `artdock-registry.json`, serta isi field `screenshots` otomatis (atau tampilkan URL target + panduan unggah pada mode tanpa token).
  - Jangan pernah melakukan hardcode token GitHub di dalam skrip; pembacaan token untuk push otomatis hanya melalui `ARTDOCK_REGISTRY_TOKEN`, `GITHUB_TOKEN`, atau `.env.local` yang terdaftar di `.gitignore`.
- **Template Workflow Modular (`templates/workflows/`)**:
  - Gunakan 4 template resmi sesuai tech stack target: `expo.yml`, `kotlin.yml`, `flutter.yml`, dan `godot.yml`.
  - Setiap template wajib menghitung `fileSizeBytes` & `sha256` APK, membuat GitHub Release, dan melakukan upsert ke `abVshel/artdock-registry` menggunakan secret `ARTDOCK_REGISTRY_TOKEN` dengan menyebarkan (`...previous`) entri sebelumnya agar field opsional (`screenshots`, `iconUrl`, dll.) tidak terhapus.
