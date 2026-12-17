import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import * as SecureStore from 'expo-secure-store';
import type { RegistryApp } from '../types/registry';
import { readJsonStorage, writeJsonStorage } from './storageService';

const SECURE_PIN_HASH_KEY = 'artdock.developer.pin_hash';
const SECURE_GITHUB_PAT_KEY = 'artdock.developer.github_pat';
const FALLBACK_PIN_STORAGE_FILE = 'artdock-developer-pin.json';

const MIN_PIN_LENGTH = 4;

interface FallbackPinRecord {
  pinHash: string;
}

// Ephemeral in-memory state (never persisted in plaintext JSON and cleared on lock).
let inMemoryGithubToken: string | null = null;
const sessionUnlockedAppIds = new Set<string>();
const sessionPinDigests = new Set<string>();

export function sha256Utf8Hex(value: string): string {
  return bytesToHex(sha256(utf8ToBytes(value)));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function createSaltHex(): string {
  try {
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
      return bytesToHex(randomBytes(16));
    }
  } catch {
    // Fall through to deterministic entropy fallback when WebCrypto is absent.
  }

  return sha256Utf8Hex(
    `${Date.now()}:${Math.random()}:${Math.random()}:${performance?.now?.() ?? 0}`,
  ).slice(0, 32);
}

function hashPinWithSalt(pin: string): string {
  const saltHex = createSaltHex();
  const digest = sha256Utf8Hex(`${saltHex}:${pin}`);
  return `v1:${saltHex}:${digest}`;
}

function verifySecretAgainstStoredHash(secret: string, storedHash: string): boolean {
  const trimmed = storedHash.trim().toLowerCase();
  if (!trimmed) {
    return false;
  }

  if (trimmed.startsWith('v1:')) {
    const parts = trimmed.split(':');
    if (parts.length !== 3 || !parts[1] || !parts[2]) {
      return false;
    }
    const computed = sha256Utf8Hex(`${parts[1]}:${secret}`);
    return constantTimeEqual(computed, parts[2]);
  }

  const normalizedHex = trimmed.replace(/^sha256:/i, '');
  if (!/^[a-f0-9]{64}$/.test(normalizedHex)) {
    return false;
  }
  return constantTimeEqual(sha256Utf8Hex(secret), normalizedHex);
}

export async function isSecureStorageAvailable(): Promise<boolean> {
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

async function readStoredPinHash(): Promise<string | null> {
  if (await isSecureStorageAvailable()) {
    try {
      const value = await SecureStore.getItemAsync(SECURE_PIN_HASH_KEY);
      if (value && value.trim().length > 0) {
        return value.trim();
      }
    } catch {
      // Fall back below if keystore read throws in restricted mode.
    }
  }

  const fallback = await readJsonStorage<FallbackPinRecord>(
    FALLBACK_PIN_STORAGE_FILE,
  );
  return fallback?.pinHash?.trim() || null;
}

async function persistPinHash(pinHash: string): Promise<void> {
  if (await isSecureStorageAvailable()) {
    await SecureStore.setItemAsync(SECURE_PIN_HASH_KEY, pinHash);
    return;
  }
  await writeJsonStorage<FallbackPinRecord>(FALLBACK_PIN_STORAGE_FILE, {
    pinHash,
  });
}

export async function hasDeveloperPinConfigured(): Promise<boolean> {
  const stored = await readStoredPinHash();
  return Boolean(stored);
}

export async function configureDeveloperPin(pin: string): Promise<void> {
  const normalizedPin = pin.trim();
  if (normalizedPin.length < MIN_PIN_LENGTH) {
    throw new Error(`PIN atau sandi minimal ${MIN_PIN_LENGTH} karakter.`);
  }

  const hashed = hashPinWithSalt(normalizedPin);
  await persistPinHash(hashed);
  sessionPinDigests.add(sha256Utf8Hex(normalizedPin));
}

export async function verifyDeveloperPin(pin: string): Promise<boolean> {
  const normalizedPin = pin.trim();
  if (!normalizedPin) {
    return false;
  }

  const stored = await readStoredPinHash();
  if (!stored) {
    return false;
  }

  const valid = verifySecretAgainstStoredHash(normalizedPin, stored);
  if (valid) {
    sessionPinDigests.add(sha256Utf8Hex(normalizedPin));
  }
  return valid;
}

export function isAppPasscodeUnlocked(app: RegistryApp): boolean {
  if (!app.passcodeHash) {
    return true;
  }
  if (sessionUnlockedAppIds.has(app.id)) {
    return true;
  }

  const normalized = app.passcodeHash.trim().replace(/^sha256:/i, '').toLowerCase();
  return sessionPinDigests.has(normalized);
}

export function verifyAppPasscode(app: RegistryApp, passcode: string): boolean {
  if (!app.passcodeHash) {
    return true;
  }
  const normalizedInput = passcode.trim();
  if (!normalizedInput) {
    return false;
  }

  const valid = verifySecretAgainstStoredHash(normalizedInput, app.passcodeHash);
  if (valid) {
    sessionUnlockedAppIds.add(app.id);
    sessionPinDigests.add(sha256Utf8Hex(normalizedInput));
  }
  return valid;
}

/**
 * Clears unlocked session state and volatile in-memory PAT cache when
 * Developer Mode is switched off.
 */
export function lockDeveloperSession(): void {
  sessionUnlockedAppIds.clear();
  sessionPinDigests.clear();
  inMemoryGithubToken = null;
}

function maskTokenTail(token: string): string {
  const trimmed = token.trim();
  if (trimmed.length <= 6) {
    return '••••••';
  }
  return `••••${trimmed.slice(-4)}`;
}

export async function saveGitHubPrivateToken(rawToken: string): Promise<void> {
  const token = rawToken.trim();
  if (!token) {
    throw new Error('Token GitHub tidak boleh kosong.');
  }

  inMemoryGithubToken = token;

  if (await isSecureStorageAvailable()) {
    await SecureStore.setItemAsync(SECURE_GITHUB_PAT_KEY, token);
  }
}

export async function getGitHubPrivateToken(): Promise<string | null> {
  if (inMemoryGithubToken) {
    return inMemoryGithubToken;
  }

  if (await isSecureStorageAvailable()) {
    try {
      const stored = await SecureStore.getItemAsync(SECURE_GITHUB_PAT_KEY);
      const trimmed = stored?.trim() || '';
      if (trimmed) {
        inMemoryGithubToken = trimmed;
        return trimmed;
      }
    } catch {
      return null;
    }
  }

  return null;
}

export async function hasGitHubPrivateToken(): Promise<boolean> {
  const token = await getGitHubPrivateToken();
  return Boolean(token);
}

export async function getMaskedGitHubPrivateTokenHint(): Promise<string | null> {
  const token = await getGitHubPrivateToken();
  return token ? maskTokenTail(token) : null;
}

export async function clearGitHubPrivateToken(): Promise<void> {
  inMemoryGithubToken = null;
  if (await isSecureStorageAvailable()) {
    try {
      await SecureStore.deleteItemAsync(SECURE_GITHUB_PAT_KEY);
    } catch {
      // Ignore deletion errors when key does not exist
    }
  }
}
