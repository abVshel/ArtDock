import type { ArtDockRegistry, RegistryApp } from '../types/registry';

export const MOCK_REGISTRY_APPS: RegistryApp[] = [
  {
    id: 'com.jejak.retroapp',
    name: 'Jejak',
    description:
      'Aplikasi jurnal sosial retro-pixel dengan peta rute, galeri, dan kapsul waktu.',
    version: '1.0.0',
    buildNumber: 1,
    status: 'development',
    repoUrl: 'https://github.com/abVshel/jejak',
    apkUrl: 'https://github.com/abVshel/jejak/releases/download/v1.0.0/jejak.apk',
    iconUrl:
      'https://raw.githubusercontent.com/abVshel/jejak/main/assets/images/adaptive-icon.png',
    changelog: 'Rilis perdana Jejak melalui ArtDock Station.',
    updatedAt: '2026-12-14T17:20:00Z',
  },
];

export const MOCK_REGISTRY: ArtDockRegistry = {
  schemaVersion: 1,
  registryName: 'ArtDock Official Station Registry',
  sourceRepo: 'abVshel/artdock-registry',
  lastUpdated: '2026-12-14T17:20:00Z',
  apps: MOCK_REGISTRY_APPS,
};
