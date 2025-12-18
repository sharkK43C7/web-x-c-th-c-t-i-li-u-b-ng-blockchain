import { ethers } from 'ethers';
import { toBytes32 } from '../utils/hash';

let cachedProvider: ethers.JsonRpcProvider | null = null;
let cachedSigner: ethers.Wallet | null = null;
let cachedContract: ethers.Contract | null = null;

const getProvider = (): ethers.JsonRpcProvider => {
  if (cachedProvider) {
    return cachedProvider;
  }

  const rpcUrl = process.env.ALCHEMY_RPC_URL || process.env.RPC_URL;
  if (!rpcUrl) {
    throw new Error('ALCHEMY_RPC_URL (or RPC_URL) is missing in .env');
  }

  cachedProvider = new ethers.JsonRpcProvider(rpcUrl);
  return cachedProvider;
};

const getSigner = (): ethers.Wallet => {
  if (cachedSigner) {
    return cachedSigner;
  }

  const privateKey = process.env.PRIVATE_KEY;
  if (!privateKey) {
    throw new Error('PRIVATE_KEY is missing in .env');
  }

  cachedSigner = new ethers.Wallet(privateKey, getProvider());
  return cachedSigner;
};

const getContract = (): ethers.Contract => {
  if (cachedContract) {
    return cachedContract;
  }

  const contractAddress = process.env.CONTRACT_ADDRESS;
  const abiRaw = process.env.CONTRACT_ABI;

  if (!contractAddress) {
    throw new Error('CONTRACT_ADDRESS is missing in .env');
  }

  if (!abiRaw) {
    throw new Error('CONTRACT_ABI is missing in .env (stringified JSON ABI)');
  }

  const abi = JSON.parse(abiRaw);
  cachedContract = new ethers.Contract(contractAddress, abi, getSigner());
  return cachedContract;
};

export const getSignerAddress = async (): Promise<string> => {
  const signer = getSigner();
  return signer.getAddress();
};

export const storeDocumentOnChain = async (hash: string): Promise<{ txHash: string; owner: string }> => {
  const bytes32Hash = toBytes32(hash);
  const contract = getContract();
  const signerAddress = await getSignerAddress();

  const tx = await contract.storeDocument(bytes32Hash);
  await tx.wait(); // wait for confirmation to ensure persistence

  return { txHash: tx.hash, owner: signerAddress };
};

export const verifyDocumentOnChain = async (
  hash: string,
): Promise<{ exists: boolean; timestamp: number; owner: string }> => {
  const bytes32Hash = toBytes32(hash);
  const contract = getContract();

  const [exists, timestamp, owner] = await contract.verifyDocument(bytes32Hash);

  return {
    exists,
    timestamp: Number(timestamp),
    owner,
  };
};
