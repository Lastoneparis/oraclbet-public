// 0G (Zero Gravity) Evidence Storage for Oracle Resolutions
// Stores immutable resolution evidence on 0G's data availability layer
// MiCA Article 68 compliance: full audit trail of resolution decisions
//
// Strategy:
// 1. Try 0G Storage SDK (file upload via Indexer)
// 2. Fallback: IPFS via Pinata + store reference on 0G chain
// 3. Last resort: local DB storage (resolution still works)

import { ethers } from 'ethers';
import crypto from 'crypto';
import db from '../database.js';

// 0G Configuration
const ZG_RPC = process.env.ZG_RPC || 'https://evmrpc-testnet.0g.ai';
const ZG_INDEXER_RPC = process.env.ZG_INDEXER_RPC || 'https://indexer-storage-testnet-turbo.0g.ai';
const ZG_PRIVATE_KEY = process.env.ZG_PRIVATE_KEY; // Dedicated 0G wallet — DO NOT use DEPLOYER key
const PINATA_JWT = process.env.PINATA_JWT;
const ZG_EXPLORER_BASE = 'https://chainscan-newton.0g.ai';

// Track 0G balance status to avoid spamming errors every 5 min
let zgBalanceOk = null; // null = unknown, true = funded, false = no funds
let zgBalanceCheckTime = 0;
const ZG_BALANCE_CHECK_INTERVAL = 600000; // Re-check every 10 min

// Lazy-loaded 0G SDK
let zgSdk = null;
async function getZgSdk() {
  if (zgSdk) return zgSdk;
  try {
    zgSdk = await import('@0glabs/0g-ts-sdk');
    return zgSdk;
  } catch {
    try {
      zgSdk = await import('@0gfoundation/0g-ts-sdk');
      return zgSdk;
    } catch {
      console.warn('[0G] No 0G SDK found — will use IPFS/local fallback');
      return null;
    }
  }
}

// Ensure DB columns exist
try {
  db.exec(`ALTER TABLE markets ADD COLUMN evidence_hash TEXT`);
} catch { /* column already exists */ }
try {
  db.exec(`ALTER TABLE markets ADD COLUMN evidence_url TEXT`);
} catch { /* column already exists */ }
try {
  db.exec(`ALTER TABLE markets ADD COLUMN evidence_stored_at TEXT`);
} catch { /* column already exists */ }
try {
  db.exec(`ALTER TABLE markets ADD COLUMN evidence_storage_type TEXT`);
} catch { /* column already exists */ }

// Create evidence_records table for detailed tracking
db.exec(`
  CREATE TABLE IF NOT EXISTS evidence_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    market_id INTEGER NOT NULL,
    evidence_hash TEXT NOT NULL,
    storage_type TEXT NOT NULL,
    storage_ref TEXT,
    explorer_url TEXT,
    tx_hash TEXT,
    evidence_json TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (market_id) REFERENCES markets(id)
  )
`);

/**
 * Build an evidence package from resolution data
 */
export function buildEvidencePackage(market, sourceResults, consensus, attemptId) {
  const oracleSources = (sourceResults || []).map(sr => {
    const raw = sr.raw_data ? (typeof sr.raw_data === 'string' ? JSON.parse(sr.raw_data) : sr.raw_data) : {};
    return {
      source: sr.source_name || sr.source,
      value: sr.value,
      outcome: sr.outcome,
      confidence: sr.confidence,
      priority: sr.source_priority,
      // Include chain-specific data for on-chain sources
      ...(sr.source_name === 'chainlink' || sr.source === 'chainlink' ? {
        feed: raw.feed,
        chain: raw.chain || 'polygon',
        round_id: raw.roundId,
        updated_at: raw.updatedAt,
      } : {}),
      ...(raw.price ? { price: raw.price } : {}),
    };
  });

  const sourcesAgreed = oracleSources.filter(s => s.outcome != null).length;
  const allOutcomes = oracleSources.filter(s => s.outcome != null).map(s => s.outcome);
  const majorityOutcome = allOutcomes.length > 0
    ? allOutcomes.sort((a, b) => allOutcomes.filter(v => v === a).length - allOutcomes.filter(v => v === b).length).pop()
    : null;

  const evidence = {
    version: '1.0.0',
    platform: 'OraclBet',
    market_id: market.id,
    market_title: market.title,
    market_slug: market.slug,
    category: market.category,
    resolution_timestamp: new Date().toISOString(),
    end_date: market.end_date,
    oracle_sources: oracleSources,
    consensus: {
      agreed: consensus?.status === 'consensus',
      outcome: consensus?.outcome || majorityOutcome,
      confidence: consensus?.confidence || 0,
      sources_agreed: consensus?.agreed || sourcesAgreed,
      sources_total: consensus?.total || oracleSources.length,
      tolerance_pct: 0.03,
    },
    resolution: (consensus?.outcome || majorityOutcome || 'unknown').toUpperCase(),
    condition_id: market.condition_id || null,
    chain: 'polygon',
    attempt_id: attemptId,
    oracle_config: market.oracle_config ? JSON.parse(market.oracle_config) : null,
    attestation_hash: null, // filled after storage
    storage: {
      layer: '0G',
      network: 'testnet',
      purpose: 'MiCA Article 68 compliance — immutable resolution audit trail',
    },
  };

  // Generate attestation hash (SHA-256 of evidence without attestation_hash field)
  const hashPayload = { ...evidence, attestation_hash: undefined, storage: undefined };
  evidence.attestation_hash = '0x' + crypto.createHash('sha256').update(JSON.stringify(hashPayload)).digest('hex');

  return evidence;
}

/**
 * Upload evidence to 0G Storage via SDK
 */
async function uploadTo0G(evidenceJson) {
  const sdk = await getZgSdk();
  if (!sdk || !ZG_PRIVATE_KEY) {
    throw new Error('0G SDK not available or no private key');
  }

  const { Indexer, ZgFile } = sdk;
  const provider = new ethers.JsonRpcProvider(ZG_RPC);
  const signer = new ethers.Wallet(ZG_PRIVATE_KEY, provider);

  // Write evidence to a temp file for 0G upload
  const fs = await import('fs');
  const os = await import('os');
  const path = await import('path');
  const tmpFile = path.join(os.tmpdir(), `oraclbet-evidence-${Date.now()}.json`);
  fs.writeFileSync(tmpFile, evidenceJson, 'utf-8');

  try {
    const file = await ZgFile.fromFilePath(tmpFile);
    const [tree, treeErr] = await file.merkleTree();
    if (treeErr) throw new Error(`Merkle tree error: ${treeErr}`);

    const rootHash = tree.rootHash();
    const indexer = new Indexer(ZG_INDEXER_RPC);
    const [tx, uploadErr] = await indexer.upload(file, ZG_RPC, signer);
    if (uploadErr) throw new Error(`0G upload error: ${uploadErr}`);

    await file.close();

    return {
      type: '0g_storage',
      hash: rootHash,
      tx_hash: tx || null,
      explorer_url: tx ? `${ZG_EXPLORER_BASE}/tx/${tx}` : `${ZG_EXPLORER_BASE}/file/${rootHash}`,
    };
  } finally {
    // Cleanup temp file
    try { fs.unlinkSync(tmpFile); } catch { /* ok */ }
  }
}

/**
 * Upload evidence to 0G chain via direct EVM transaction (memo/data field)
 * Lighter weight than full storage — just stores the hash on-chain
 */
async function uploadHashTo0GChain(evidenceHash, marketId) {
  if (!ZG_PRIVATE_KEY) throw new Error('No private key for 0G chain');

  const provider = new ethers.JsonRpcProvider(ZG_RPC);
  const signer = new ethers.Wallet(ZG_PRIVATE_KEY, provider);

  // Encode evidence reference as calldata
  const data = ethers.hexlify(ethers.toUtf8Bytes(JSON.stringify({
    protocol: 'oraclbet-evidence-v1',
    market_id: marketId,
    evidence_hash: evidenceHash,
    timestamp: Date.now(),
  })));

  const tx = await signer.sendTransaction({
    to: signer.address, // self-send with data
    value: 0,
    data,
    gasLimit: 100000,
  });

  const receipt = await tx.wait();

  return {
    type: '0g_chain',
    tx_hash: receipt.hash,
    block: receipt.blockNumber,
    explorer_url: `${ZG_EXPLORER_BASE}/tx/${receipt.hash}`,
  };
}

/**
 * Upload evidence to IPFS via Pinata (fallback)
 */
async function uploadToIPFS(evidenceJson, marketId) {
  if (!PINATA_JWT) throw new Error('PINATA_JWT not configured');

  const res = await fetch('https://api.pinata.cloud/pinning/pinJSONToIPFS', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${PINATA_JWT}`,
    },
    body: JSON.stringify({
      pinataContent: JSON.parse(evidenceJson),
      pinataMetadata: {
        name: `oraclbet-evidence-market-${marketId}`,
        keyvalues: {
          platform: 'OraclBet',
          market_id: String(marketId),
          type: 'resolution_evidence',
        },
      },
    }),
  });

  if (!res.ok) throw new Error(`Pinata HTTP ${res.status}`);
  const data = await res.json();

  return {
    type: 'ipfs',
    hash: data.IpfsHash,
    explorer_url: `https://gateway.pinata.cloud/ipfs/${data.IpfsHash}`,
  };
}

/**
 * Main function: Store resolution evidence
 * Called after market resolution in engine.js
 *
 * Strategy: 0G Storage > 0G Chain hash > IPFS > Local DB
 * Never blocks resolution — failures are logged and evidence is always saved locally
 */
export async function storeResolutionEvidence(marketId, evidencePackage) {
  const evidenceJson = JSON.stringify(evidencePackage, null, 2);
  let storageResult = null;
  let storageType = 'local';

  // Check if 0G wallet has funds (cached check, avoids error spam)
  const now = Date.now();
  if (ZG_PRIVATE_KEY && (zgBalanceOk === null || now - zgBalanceCheckTime > ZG_BALANCE_CHECK_INTERVAL)) {
    try {
      const provider = new ethers.JsonRpcProvider(ZG_RPC);
      const wallet = new ethers.Wallet(ZG_PRIVATE_KEY, provider);
      const balance = await provider.getBalance(wallet.address);
      zgBalanceOk = balance > 0n;
      zgBalanceCheckTime = now;
      if (!zgBalanceOk) {
        console.log(`[0G] Wallet ${wallet.address} has no 0G testnet tokens. Fund via https://faucet.0g.ai — storing locally until funded.`);
      }
    } catch {
      zgBalanceOk = false;
      zgBalanceCheckTime = now;
    }
  }

  const canUse0GChain = ZG_PRIVATE_KEY && zgBalanceOk;

  // Strategy 1: Try 0G Storage SDK (full data on DA layer)
  if (canUse0GChain) {
    try {
      storageResult = await uploadTo0G(evidenceJson);
      storageType = '0g_storage';
      console.log(`[0G] Market ${marketId}: evidence stored on 0G Storage — hash: ${storageResult.hash}`);
    } catch (err) {
      // Strategy 2: Store hash on 0G chain (lighter, just attestation)
      try {
        storageResult = await uploadHashTo0GChain(evidencePackage.attestation_hash, marketId);
        storageType = '0g_chain';
        console.log(`[0G] Market ${marketId}: evidence hash stored on 0G chain — tx: ${storageResult.tx_hash}`);
      } catch (err2) {
        // Mark balance as bad so we don't spam
        if (err2.message?.includes('insufficient funds')) {
          zgBalanceOk = false;
          zgBalanceCheckTime = now;
        }
      }
    }
  }

  // Strategy 3: IPFS via Pinata (if 0G didn't work)
  if (!storageResult && PINATA_JWT) {
    try {
      storageResult = await uploadToIPFS(evidenceJson, marketId);
      storageType = 'ipfs';
      console.log(`[0G] Market ${marketId}: evidence stored on IPFS — ${storageResult.hash}`);
    } catch { /* IPFS failed too */ }
  }

  // If nothing remote worked, just local
  if (!storageResult) {
    storageType = 'local';
  }

  // Always save to local DB (regardless of remote storage success)
  const evidenceHash = evidencePackage.attestation_hash;
  const storageRef = storageResult?.hash || storageResult?.tx_hash || null;
  const explorerUrl = storageResult?.explorer_url || null;
  const txHash = storageResult?.tx_hash || storageResult?.zg_tx_hash || null;

  // Save evidence record
  db.prepare(`
    INSERT INTO evidence_records (market_id, evidence_hash, storage_type, storage_ref, explorer_url, tx_hash, evidence_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(marketId, evidenceHash, storageType, storageRef, explorerUrl, txHash, evidenceJson);

  // Update market record
  db.prepare(`
    UPDATE markets SET evidence_hash = ?, evidence_url = ?, evidence_stored_at = ?, evidence_storage_type = ?
    WHERE id = ?
  `).run(evidenceHash, explorerUrl, new Date().toISOString(), storageType, marketId);

  // Audit log
  db.prepare(`INSERT INTO resolution_audit_log (market_id, action, details) VALUES (?, '0g_evidence_stored', ?)`)
    .run(marketId, JSON.stringify({
      storage_type: storageType,
      evidence_hash: evidenceHash,
      storage_ref: storageRef,
      explorer_url: explorerUrl,
      tx_hash: txHash,
    }));

  return {
    market_id: marketId,
    evidence_hash: evidenceHash,
    storage_type: storageType,
    storage_ref: storageRef,
    explorer_url: explorerUrl,
    tx_hash: txHash,
  };
}

/**
 * Retrieve evidence for a market
 */
export function getEvidence(marketId) {
  const record = db.prepare(`
    SELECT * FROM evidence_records WHERE market_id = ? ORDER BY id DESC LIMIT 1
  `).get(marketId);

  if (!record) return null;

  return {
    market_id: record.market_id,
    evidence_hash: record.evidence_hash,
    storage_type: record.storage_type,
    storage_ref: record.storage_ref,
    explorer_url: record.explorer_url,
    tx_hash: record.tx_hash,
    evidence: JSON.parse(record.evidence_json),
    stored_at: record.created_at,
    verification: {
      how_to_verify: record.storage_type.includes('0g')
        ? 'Verify on 0G Explorer using the transaction hash or file hash'
        : record.storage_type === 'ipfs'
        ? 'Verify on IPFS gateway using the content hash (CID)'
        : 'Evidence stored in platform database — contact support for verification',
      explorer_url: record.explorer_url,
      attestation_hash: record.evidence_hash,
      immutable: record.storage_type !== 'local',
      da_layer: record.storage_type.includes('0g') ? '0G Network' : record.storage_type === 'ipfs' ? 'IPFS' : 'Local',
      compliance: 'MiCA Article 68 — Resolution records maintained for regulatory audit',
    },
  };
}

/**
 * Get evidence summary for multiple markets (for listings page)
 */
export function getEvidenceSummary(marketIds) {
  if (!marketIds || marketIds.length === 0) return {};
  const placeholders = marketIds.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT market_id, evidence_hash, storage_type, explorer_url, created_at
    FROM evidence_records
    WHERE market_id IN (${placeholders})
    ORDER BY id DESC
  `).all(...marketIds);

  const result = {};
  for (const row of rows) {
    if (!result[row.market_id]) {
      result[row.market_id] = {
        evidence_hash: row.evidence_hash,
        storage_type: row.storage_type,
        explorer_url: row.explorer_url,
        stored_at: row.created_at,
      };
    }
  }
  return result;
}
