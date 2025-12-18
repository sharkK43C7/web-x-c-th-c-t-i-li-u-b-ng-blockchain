import { ethers } from 'ethers';

export const normalizeHash = (hash: string): string => {
  if (!hash) {
    throw new Error('Hash is required');
  }

  const prefixed = hash.startsWith('0x') ? hash : `0x${hash}`;

  if (prefixed.length !== 66) {
    throw new Error('Hash must be a 32-byte hex string (64 hex chars)');
  }

  return prefixed.toLowerCase();
};

export const toBytes32 = (hash: string): string => {
  const normalized = normalizeHash(hash);
  return ethers.zeroPadValue(normalized, 32);
};
