import { useState, useEffect, useRef } from 'react';
import { createPublicClient, http } from 'viem';
import { mainnet } from 'viem/chains';

// Ethereum mainnet client for ENS resolution (ENS lives on L1, not Polygon)
const mainnetClient = createPublicClient({
  chain: mainnet,
  transport: http('https://eth.llamarpc.com'),
});

// In-memory cache shared across all hook instances
const ensCache = new Map();
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

// Backend cache helper
async function fetchFromBackend(address) {
  try {
    const res = await fetch(`${import.meta.env.VITE_API_URL || ''}/api/ens/${address.toLowerCase()}`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.ens_name !== undefined) {
        return data;
      }
    }
  } catch {}
  return null;
}

async function saveToBackend(address, ensName, ensAvatar) {
  try {
    await fetch(`${import.meta.env.VITE_API_URL || ''}/api/ens/${address.toLowerCase()}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ens_name: ensName, ens_avatar: ensAvatar }),
    });
  } catch {}
}

/**
 * React hook to resolve ENS name and avatar for a given Ethereum address.
 * Resolves on Ethereum mainnet (chainId 1). Caches in memory + backend SQLite.
 *
 * @param {string|null} address - 0x... Ethereum address
 * @returns {{ ensName: string|null, ensAvatar: string|null, isLoading: boolean }}
 */
export function useENS(address) {
  const [ensName, setEnsName] = useState(null);
  const [ensAvatar, setEnsAvatar] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
      setEnsName(null);
      setEnsAvatar(null);
      return;
    }

    const normalized = address.toLowerCase();

    // Check in-memory cache first
    const cached = ensCache.get(normalized);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      setEnsName(cached.ensName);
      setEnsAvatar(cached.ensAvatar);
      return;
    }

    let cancelled = false;

    async function resolve() {
      setIsLoading(true);

      try {
        // Try backend cache first (avoids mainnet RPC calls)
        const backendData = await fetchFromBackend(normalized);
        if (backendData && backendData.resolved_at) {
          const resolvedAge = Date.now() - new Date(backendData.resolved_at).getTime();
          if (resolvedAge < CACHE_TTL) {
            const name = backendData.ens_name || null;
            const avatar = backendData.ens_avatar || null;
            ensCache.set(normalized, { ensName: name, ensAvatar: avatar, timestamp: Date.now() });
            if (!cancelled && mountedRef.current) {
              setEnsName(name);
              setEnsAvatar(avatar);
              setIsLoading(false);
            }
            return;
          }
        }

        // Resolve on Ethereum mainnet via viem
        let name = null;
        let avatar = null;

        try {
          name = await mainnetClient.getEnsName({ address });
        } catch (err) {
          console.warn('[useENS] getEnsName failed:', err.message);
        }

        if (name) {
          try {
            avatar = await mainnetClient.getEnsAvatar({ name });
          } catch (err) {
            console.warn('[useENS] getEnsAvatar failed:', err.message);
          }
        }

        // Cache in memory
        ensCache.set(normalized, { ensName: name, ensAvatar: avatar, timestamp: Date.now() });

        // Persist to backend
        saveToBackend(normalized, name, avatar);

        if (!cancelled && mountedRef.current) {
          setEnsName(name);
          setEnsAvatar(avatar);
        }
      } catch (err) {
        console.warn('[useENS] Resolution error:', err.message);
        // Cache the miss so we don't retry immediately
        ensCache.set(normalized, { ensName: null, ensAvatar: null, timestamp: Date.now() });
      } finally {
        if (!cancelled && mountedRef.current) {
          setIsLoading(false);
        }
      }
    }

    resolve();

    return () => { cancelled = true; };
  }, [address]);

  return { ensName, ensAvatar, isLoading };
}

/**
 * Batch ENS resolution for multiple addresses (used by leaderboard).
 * Returns a Map<address, { ensName, ensAvatar }>.
 *
 * @param {string[]} addresses
 * @returns {{ ensMap: Map, isLoading: boolean }}
 */
export function useENSBatch(addresses) {
  const [ensMap, setEnsMap] = useState(new Map());
  const [isLoading, setIsLoading] = useState(false);
  const prevAddrsRef = useRef('');

  useEffect(() => {
    const validAddresses = (addresses || []).filter(a => a && /^0x[a-fA-F0-9]{40}$/i.test(a));
    const key = validAddresses.sort().join(',');
    if (key === prevAddrsRef.current || validAddresses.length === 0) return;
    prevAddrsRef.current = key;

    let cancelled = false;

    async function resolveBatch() {
      setIsLoading(true);
      const result = new Map();

      // Split: cached vs. needs resolution
      const toResolve = [];
      for (const addr of validAddresses) {
        const normalized = addr.toLowerCase();
        const cached = ensCache.get(normalized);
        if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
          result.set(normalized, { ensName: cached.ensName, ensAvatar: cached.ensAvatar });
        } else {
          toResolve.push(normalized);
        }
      }

      // Resolve uncached addresses (with concurrency limit to avoid rate-limiting)
      const BATCH_SIZE = 5;
      for (let i = 0; i < toResolve.length; i += BATCH_SIZE) {
        if (cancelled) break;
        const batch = toResolve.slice(i, i + BATCH_SIZE);
        await Promise.all(batch.map(async (addr) => {
          try {
            // Try backend first
            const backendData = await fetchFromBackend(addr);
            if (backendData && backendData.resolved_at) {
              const resolvedAge = Date.now() - new Date(backendData.resolved_at).getTime();
              if (resolvedAge < CACHE_TTL) {
                const name = backendData.ens_name || null;
                const avatar = backendData.ens_avatar || null;
                ensCache.set(addr, { ensName: name, ensAvatar: avatar, timestamp: Date.now() });
                result.set(addr, { ensName: name, ensAvatar: avatar });
                return;
              }
            }

            // Resolve on mainnet
            let name = null;
            let avatar = null;
            try {
              name = await mainnetClient.getEnsName({ address: addr });
            } catch {}
            if (name) {
              try {
                avatar = await mainnetClient.getEnsAvatar({ name });
              } catch {}
            }
            ensCache.set(addr, { ensName: name, ensAvatar: avatar, timestamp: Date.now() });
            result.set(addr, { ensName: name, ensAvatar: avatar });
            saveToBackend(addr, name, avatar);
          } catch {
            result.set(addr, { ensName: null, ensAvatar: null });
          }
        }));
      }

      if (!cancelled) {
        setEnsMap(new Map(result));
        setIsLoading(false);
      }
    }

    resolveBatch();
    return () => { cancelled = true; };
  }, [addresses]);

  return { ensMap, isLoading };
}

/**
 * Resolve a single ENS name to an address (for search).
 *
 * @param {string} name - e.g. "hugo.eth"
 * @returns {Promise<string|null>} - 0x address or null
 */
export async function resolveENSName(name) {
  if (!name || !name.endsWith('.eth')) return null;
  try {
    const address = await mainnetClient.getEnsAddress({ name });
    return address || null;
  } catch {
    return null;
  }
}

export default useENS;
