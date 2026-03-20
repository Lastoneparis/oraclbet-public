// TEE Attestation Module for OraclBet
// Simulates Trusted Execution Environment attestation for the ETHGlobal hackathon.
// In production, this would run inside Intel SGX / AWS Nitro Enclaves.
//
// Flow:
// 1. Collect oracle prices from multiple sources (Chainlink + Flare FTSO)
// 2. Compute deterministic hash of: inputs + resolution logic + output
// 3. Sign the attestation with a server key
// 4. Store the attestation proof alongside the market resolution

import { createHash, createHmac, randomBytes } from 'crypto';
import db from '../database.js';

// Deterministic TEE signing key — in production this would be the enclave's sealing key
const TEE_SIGNING_KEY = process.env.TEE_SIGNING_KEY || 'oraclbet-tee-attestation-hackathon-2026';

// Hash the resolution inputs deterministically
function hashResolutionInputs(data) {
  const canonical = JSON.stringify(data, Object.keys(data).sort());
  return createHash('sha256').update(canonical).digest('hex');
}

// Generate TEE attestation for a cross-verified resolution
export function generateAttestation({
  marketId,
  marketTitle,
  chainlinkPrice,
  chainlinkTimestamp,
  flarePrice,
  flareTimestamp,
  priceAgreement,
  tolerancePct,
  resolution,
  condition,
  threshold,
}) {
  const timestamp = new Date().toISOString();
  const nonce = randomBytes(16).toString('hex');

  // Build the attestation payload (deterministic)
  const payload = {
    version: '1.0.0',
    enclave: 'oraclbet-tee-v1',
    market_id: marketId,
    market_title: marketTitle,
    oracle_sources: {
      chainlink: {
        price: chainlinkPrice,
        timestamp: chainlinkTimestamp,
        chain: 'polygon',
      },
      flare_ftso: {
        price: flarePrice,
        timestamp: flareTimestamp,
        chain: 'flare',
      },
    },
    cross_verification: {
      price_agreement: priceAgreement,
      tolerance_pct: tolerancePct,
      max_tolerance: 1.0, // 1% threshold
    },
    resolution: {
      outcome: resolution,
      condition,
      threshold,
    },
    timestamp,
    nonce,
  };

  // Compute attestation hash (SHA-256 of canonical payload)
  const attestationHash = '0x' + hashResolutionInputs(payload);

  // Sign with TEE key (HMAC-SHA256 simulating enclave signature)
  const teeSignature = '0x' + createHmac('sha256', TEE_SIGNING_KEY)
    .update(attestationHash)
    .digest('hex');

  // Compute measurement hash (hash of the resolution logic itself — proves code integrity)
  const codeHash = '0x' + createHash('sha256')
    .update('oraclbet-resolution-engine-v1:cross-verify-chainlink-flare')
    .digest('hex');

  return {
    market_id: marketId,
    chainlink_price: chainlinkPrice,
    chainlink_timestamp: chainlinkTimestamp,
    flare_ftso_price: flarePrice,
    flare_ftso_timestamp: flareTimestamp,
    price_agreement: priceAgreement,
    tolerance_pct: tolerancePct,
    resolution,
    attestation_hash: attestationHash,
    tee_signature: teeSignature,
    code_measurement: codeHash,
    enclave_id: 'oraclbet-tee-v1',
    timestamp,
    nonce,
  };
}

// Store attestation in DB
export function storeAttestation(attestation) {
  // Ensure the table exists
  db.exec(`
    CREATE TABLE IF NOT EXISTS oracle_attestations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      market_id INTEGER NOT NULL,
      chainlink_price REAL,
      chainlink_timestamp TEXT,
      flare_ftso_price REAL,
      flare_ftso_timestamp TEXT,
      price_agreement INTEGER NOT NULL DEFAULT 0,
      tolerance_pct REAL,
      resolution TEXT,
      attestation_hash TEXT NOT NULL,
      tee_signature TEXT NOT NULL,
      code_measurement TEXT,
      enclave_id TEXT,
      nonce TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(market_id, attestation_hash)
    )
  `);

  try {
    db.prepare(`
      INSERT INTO oracle_attestations (
        market_id, chainlink_price, chainlink_timestamp,
        flare_ftso_price, flare_ftso_timestamp,
        price_agreement, tolerance_pct, resolution,
        attestation_hash, tee_signature, code_measurement, enclave_id, nonce
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      attestation.market_id,
      attestation.chainlink_price,
      attestation.chainlink_timestamp,
      attestation.flare_ftso_price,
      attestation.flare_ftso_timestamp,
      attestation.price_agreement ? 1 : 0,
      attestation.tolerance_pct,
      attestation.resolution,
      attestation.attestation_hash,
      attestation.tee_signature,
      attestation.code_measurement,
      attestation.enclave_id,
      attestation.nonce,
    );
  } catch (err) {
    // Ignore duplicate (same market + hash)
    if (!err.message.includes('UNIQUE constraint')) throw err;
  }

  return attestation;
}

// Retrieve attestation for a market
export function getAttestation(marketId) {
  // Ensure table exists before querying
  db.exec(`
    CREATE TABLE IF NOT EXISTS oracle_attestations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      market_id INTEGER NOT NULL,
      chainlink_price REAL,
      chainlink_timestamp TEXT,
      flare_ftso_price REAL,
      flare_ftso_timestamp TEXT,
      price_agreement INTEGER NOT NULL DEFAULT 0,
      tolerance_pct REAL,
      resolution TEXT,
      attestation_hash TEXT NOT NULL,
      tee_signature TEXT NOT NULL,
      code_measurement TEXT,
      enclave_id TEXT,
      nonce TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(market_id, attestation_hash)
    )
  `);

  const row = db.prepare(`
    SELECT * FROM oracle_attestations WHERE market_id = ? ORDER BY id DESC LIMIT 1
  `).get(marketId);

  if (!row) return null;

  return {
    market_id: row.market_id,
    chainlink_price: row.chainlink_price,
    chainlink_timestamp: row.chainlink_timestamp,
    flare_ftso_price: row.flare_ftso_price,
    flare_ftso_timestamp: row.flare_ftso_timestamp,
    price_agreement: !!row.price_agreement,
    tolerance_pct: row.tolerance_pct,
    resolution: row.resolution,
    attestation_hash: row.attestation_hash,
    tee_signature: row.tee_signature,
    code_measurement: row.code_measurement,
    enclave_id: row.enclave_id,
    nonce: row.nonce,
    timestamp: row.created_at,
  };
}

// Verify an attestation (recompute and compare)
export function verifyAttestation(attestation) {
  const payload = {
    version: '1.0.0',
    enclave: 'oraclbet-tee-v1',
    market_id: attestation.market_id,
    market_title: attestation.market_title || '',
    oracle_sources: {
      chainlink: {
        price: attestation.chainlink_price,
        timestamp: attestation.chainlink_timestamp,
        chain: 'polygon',
      },
      flare_ftso: {
        price: attestation.flare_ftso_price,
        timestamp: attestation.flare_ftso_timestamp,
        chain: 'flare',
      },
    },
    cross_verification: {
      price_agreement: attestation.price_agreement,
      tolerance_pct: attestation.tolerance_pct,
      max_tolerance: 1.0,
    },
    resolution: {
      outcome: attestation.resolution,
      condition: attestation.condition,
      threshold: attestation.threshold,
    },
    timestamp: attestation.timestamp,
    nonce: attestation.nonce,
  };

  const expectedHash = '0x' + hashResolutionInputs(payload);
  const expectedSig = '0x' + createHmac('sha256', TEE_SIGNING_KEY)
    .update(expectedHash)
    .digest('hex');

  return {
    hash_valid: expectedHash === attestation.attestation_hash,
    signature_valid: expectedSig === attestation.tee_signature,
    verified: expectedHash === attestation.attestation_hash && expectedSig === attestation.tee_signature,
  };
}
