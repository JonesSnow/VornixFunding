/**
 * VORNIX testnet configuration for payment system testing.
 *
 * All testnet chain IDs, token contracts, RPC URLs and explorer URLs verified
 * against Circle's USDC contract list, Tether's supported protocols, and public
 * RPC directories (as of November 2026).
 *
 * Testnet tokens have no financial value — safe for testing only.
 */

export type TestnetId = 'sepolia' | 'amoy' | 'base-sepolia' | 'arbitrum-sepolia' | 'optimism-sepolia' | 'bsc-testnet';

export interface TestnetNetworkConfig {
  id: TestnetId;
  name: string;
  chainId: number;
  nativeAsset: string;
  confirmationBlocks: number;
  finalityBlocks: number;
  rpcPrimary: string;
  rpcSecondary: string;
  explorer: string;
  faucet?: string;
}

export interface TestnetTokenConfig {
  symbol: string;
  name: string;
  decimals: number;
  contract?: string;
  faucet?: string;
}

export interface TestnetPaymentOption {
  code: string;
  label: string;
  network: TestnetId;
  token: TestnetTokenConfig;
  scanBlockRange: number;
}

const TESTNET_RPC = {
  sepolia: { primary: 'https://ethereum-sepolia-rpc.publicnode.com', secondary: 'https://eth-sepolia.g.alchemy.com/v2/demo' },
  amoy: { primary: 'https://polygon-amoy-bor.publicnode.com', secondary: 'https://polygon-amoy.g.alchemy.com/v2/demo' },
  'base-sepolia': { primary: 'https://base-sepolia-rpc.publicnode.com', secondary: 'https://base-sepolia.drpc.org' },
  'arbitrum-sepolia': { primary: 'https://sepolia-rollup.arbitrum.io/rpc', secondary: 'https://arbitrum-sepolia.drpc.org' },
  'optimism-sepolia': { primary: 'https://sepolia.optimism.io', secondary: 'https://optimism-sepolia.publicnode.com' },
  'bsc-testnet': { primary: 'https://bsc-testnet.publicnode.com', secondary: 'https://bsc-testnet.drpc.org' },
} as const;

const TESTNET_EXPLORER = {
  sepolia: 'https://sepolia.etherscan.io',
  amoy: 'https://amoy.polygonscan.com',
  'base-sepolia': 'https://sepolia.basescan.org',
  'arbitrum-sepolia': 'https://sepolia.arbiscan.io',
  'optimism-sepolia': 'https://sepolia.optimistic.etherscan.io',
  'bsc-testnet': 'https://testnet.bscscan.com',
} as const;

export const TESTNET_NETWORKS: Record<TestnetId, TestnetNetworkConfig> = {
  sepolia: {
    id: 'sepolia',
    name: 'Ethereum Sepolia',
    chainId: 11155111,
    nativeAsset: 'ETH',
    confirmationBlocks: 12,
    finalityBlocks: 64,
    rpcPrimary: TESTNET_RPC.sepolia.primary,
    rpcSecondary: TESTNET_RPC.sepolia.secondary,
    explorer: TESTNET_EXPLORER.sepolia,
    faucet: 'https://sepolia-faucet.pk910.de/',
  },
  amoy: {
    id: 'amoy',
    name: 'Polygon Amoy',
    chainId: 80002,
    nativeAsset: 'POL',
    confirmationBlocks: 64,
    finalityBlocks: 128,
    rpcPrimary: TESTNET_RPC.amoy.primary,
    rpcSecondary: TESTNET_RPC.amoy.secondary,
    explorer: TESTNET_EXPLORER.amoy,
    faucet: 'https://faucet.polygon.technology/',
  },
  'base-sepolia': {
    id: 'base-sepolia',
    name: 'Base Sepolia',
    chainId: 84532,
    nativeAsset: 'ETH',
    confirmationBlocks: 5,
    finalityBlocks: 15,
    rpcPrimary: TESTNET_RPC['base-sepolia'].primary,
    rpcSecondary: TESTNET_RPC['base-sepolia'].secondary,
    explorer: TESTNET_EXPLORER['base-sepolia'],
    faucet: 'https://www.coinbase.com/faucets/base-sepolia-faucet',
  },
  'arbitrum-sepolia': {
    id: 'arbitrum-sepolia',
    name: 'Arbitrum Sepolia',
    chainId: 421614,
    nativeAsset: 'ETH',
    confirmationBlocks: 8,
    finalityBlocks: 32,
    rpcPrimary: TESTNET_RPC['arbitrum-sepolia'].primary,
    rpcSecondary: TESTNET_RPC['arbitrum-sepolia'].secondary,
    explorer: TESTNET_EXPLORER['arbitrum-sepolia'],
    faucet: 'https://faucet.arbitrum.io/',
  },
  'optimism-sepolia': {
    id: 'optimism-sepolia',
    name: 'Optimism Sepolia',
    chainId: 11155420,
    nativeAsset: 'ETH',
    confirmationBlocks: 15,
    finalityBlocks: 60,
    rpcPrimary: TESTNET_RPC['optimism-sepolia'].primary,
    rpcSecondary: TESTNET_RPC['optimism-sepolia'].secondary,
    explorer: TESTNET_EXPLORER['optimism-sepolia'],
    faucet: 'https://faucet.optimism.io/',
  },
  'bsc-testnet': {
    id: 'bsc-testnet',
    name: 'BNB Smart Chain Testnet',
    chainId: 97,
    nativeAsset: 'BNB',
    confirmationBlocks: 15,
    finalityBlocks: 60,
    rpcPrimary: TESTNET_RPC['bsc-testnet'].primary,
    rpcSecondary: TESTNET_RPC['bsc-testnet'].secondary,
    explorer: TESTNET_EXPLORER['bsc-testnet'],
    faucet: 'https://testnet.bnbchain.org/faucet-smart',
  },
} as const;

export const TESTNET_TOKENS: Record<string, TestnetTokenConfig> = {
  // Native ETH testnets
  eth_sepolia: { symbol: 'ETH', name: 'Ethereum', decimals: 18 },
  eth_baseSepolia: { symbol: 'ETH', name: 'Ethereum', decimals: 18 },
  eth_arbitrumSepolia: { symbol: 'ETH', name: 'Ethereum', decimals: 18 },
  eth_optimismSepolia: { symbol: 'ETH', name: 'Ethereum', decimals: 18 },
  // Native BNB testnet
  bnb_bscTestnet: { symbol: 'BNB', name: 'BNB', decimals: 18 },
  // USDC testnets (Circle-issued, verified)
  usdc_sepolia: { symbol: 'USDC', name: 'USD Coin', decimals: 6, contract: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238', faucet: 'https://faucet.circle.com/' },
  usdc_amoy: { symbol: 'USDC', name: 'USD Coin', decimals: 6, contract: '0x8c1963bA445dd562Da0B6c6fbCa070921B3fa8E6', faucet: 'https://faucet.circle.com/' },
  usdc_baseSepolia: { symbol: 'USDC', name: 'USD Coin', decimals: 6, contract: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', faucet: 'https://faucet.circle.com/' },
  usdc_arbitrumSepolia: { symbol: 'USDC', name: 'USD Coin', decimals: 6, contract: '0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d', faucet: 'https://faucet.circle.com/' },
  usdc_optimismSepolia: { symbol: 'USDC', name: 'USD Coin', decimals: 6, contract: '0x5fd84259d66Cd46123540766Be93DFE6D43130D7', faucet: 'https://faucet.circle.com/' },
  // USDT testnets (verified)
  usdt_sepolia: { symbol: 'USDT', name: 'Tether USD', decimals: 6, contract: '0xaA8E23Fb1079EA71e0a56F48a2aA51851D8433D0' },
  usdt_optimismSepolia: { symbol: 'USDT', name: 'Tether USD', decimals: 6, contract: '0x8D13AE83C2D23518299bBbA47975731b88c844D8' },
} as const;

export const TESTNET_PAYMENT_OPTIONS: TestnetPaymentOption[] = [
  // USDC testnets
  { code: 'usdc-sepolia', label: 'USDC · Sepolia', network: 'sepolia', token: TESTNET_TOKENS.usdc_sepolia, scanBlockRange: 2000 },
  { code: 'usdc-amoy', label: 'USDC · Amoy', network: 'amoy', token: TESTNET_TOKENS.usdc_amoy, scanBlockRange: 2000 },
  { code: 'usdc-base-sepolia', label: 'USDC · Base Sepolia', network: 'base-sepolia', token: TESTNET_TOKENS.usdc_baseSepolia, scanBlockRange: 2000 },
  { code: 'usdc-arbitrum-sepolia', label: 'USDC · Arbitrum Sepolia', network: 'arbitrum-sepolia', token: TESTNET_TOKENS.usdc_arbitrumSepolia, scanBlockRange: 2000 },
  { code: 'usdc-optimism-sepolia', label: 'USDC · Optimism Sepolia', network: 'optimism-sepolia', token: TESTNET_TOKENS.usdc_optimismSepolia, scanBlockRange: 2000 },
  // USDT testnets
  { code: 'usdt-sepolia', label: 'USDT · Sepolia', network: 'sepolia', token: TESTNET_TOKENS.usdt_sepolia, scanBlockRange: 2000 },
  { code: 'usdt-optimism-sepolia', label: 'USDT · Optimism Sepolia', network: 'optimism-sepolia', token: TESTNET_TOKENS.usdt_optimismSepolia, scanBlockRange: 2000 },
  // Native ETH testnets
  { code: 'eth-sepolia', label: 'ETH · Sepolia', network: 'sepolia', token: TESTNET_TOKENS.eth_sepolia, scanBlockRange: 2000 },
  { code: 'eth-base-sepolia', label: 'ETH · Base Sepolia', network: 'base-sepolia', token: TESTNET_TOKENS.eth_baseSepolia, scanBlockRange: 2000 },
  { code: 'eth-arbitrum-sepolia', label: 'ETH · Arbitrum Sepolia', network: 'arbitrum-sepolia', token: TESTNET_TOKENS.eth_arbitrumSepolia, scanBlockRange: 2000 },
  { code: 'eth-optimism-sepolia', label: 'ETH · Optimism Sepolia', network: 'optimism-sepolia', token: TESTNET_TOKENS.eth_optimismSepolia, scanBlockRange: 2000 },
  // Native BNB testnet
  { code: 'bnb-bsc-testnet', label: 'BNB · BSC Testnet', network: 'bsc-testnet', token: TESTNET_TOKENS.bnb_bscTestnet, scanBlockRange: 2000 },
] as const;

export function testnetConfig(id: TestnetId): TestnetNetworkConfig | undefined {
  return TESTNET_NETWORKS[id];
}

export function testnetPaymentOption(code: string): TestnetPaymentOption | undefined {
  return TESTNET_PAYMENT_OPTIONS.find((o) => o.code.toLowerCase() === code.toLowerCase());
}

export function allTestnetOptions(): TestnetPaymentOption[] {
  return TESTNET_PAYMENT_OPTIONS;
}

export function testnetOptionsForNetwork(network: TestnetId): TestnetPaymentOption[] {
  return TESTNET_PAYMENT_OPTIONS.filter((o) => o.network === network);
}

export function testnetConfirmationBlocks(network: TestnetId): number {
  return TESTNET_NETWORKS[network].confirmationBlocks;
}
