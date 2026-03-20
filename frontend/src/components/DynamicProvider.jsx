import { DynamicContextProvider } from '@dynamic-labs/sdk-react-core';
import { EthereumWalletConnectors } from '@dynamic-labs/ethereum';

/**
 * DynamicProvider — Wraps the app with Dynamic SDK context.
 * This provides embedded wallet creation for Web2 users.
 * It does NOT conflict with the existing Reown/WagmiProvider wallet flow.
 *
 * Environment ID: Set VITE_DYNAMIC_ENVIRONMENT_ID in .env
 * For hackathon/sandbox: uses Dynamic's sandbox environment by default.
 */
const DYNAMIC_ENV_ID = import.meta.env.VITE_DYNAMIC_ENVIRONMENT_ID || 'sandbox';

export default function DynamicProvider({ children }) {
  // If no environment ID is configured, render children without Dynamic
  if (!DYNAMIC_ENV_ID || DYNAMIC_ENV_ID === 'sandbox') {
    // In sandbox/demo mode, still wrap with provider using a placeholder
    // Dynamic SDK requires an environment ID — use the sandbox one
    return (
      <DynamicContextProvider
        settings={{
          environmentId: DYNAMIC_ENV_ID === 'sandbox'
            ? '2762a57b-faa4-41ce-9f16-abff9300e2c9' // Dynamic public sandbox
            : DYNAMIC_ENV_ID,
          walletConnectors: [EthereumWalletConnectors],
          eventsCallbacks: {
            onAuthSuccess: (args) => {
              console.log('[Dynamic] Auth success:', args);
            },
            onLogout: () => {
              console.log('[Dynamic] User logged out from Dynamic');
            },
          },
          overrides: {
            evmNetworks: [
              {
                blockExplorerUrls: ['https://polygonscan.com/'],
                chainId: 137,
                chainName: 'Polygon',
                iconUrls: ['https://app.dynamic.xyz/assets/networks/polygon.svg'],
                name: 'Polygon',
                nativeCurrency: {
                  decimals: 18,
                  name: 'MATIC',
                  symbol: 'MATIC',
                },
                networkId: 137,
                rpcUrls: ['https://polygon-bor-rpc.publicnode.com'],
                vanityName: 'Polygon',
              },
            ],
          },
          cssOverrides: `
            .dynamic-widget-inline-controls {
              background-color: #171923 !important;
              border: 1px solid #232637 !important;
              border-radius: 12px !important;
            }
            .dynamic-widget-modal {
              background-color: #0f1116 !important;
            }
          `,
        }}
      >
        {children}
      </DynamicContextProvider>
    );
  }

  return (
    <DynamicContextProvider
      settings={{
        environmentId: DYNAMIC_ENV_ID,
        walletConnectors: [EthereumWalletConnectors],
        eventsCallbacks: {
          onAuthSuccess: (args) => {
            console.log('[Dynamic] Auth success:', args);
          },
          onLogout: () => {
            console.log('[Dynamic] User logged out from Dynamic');
          },
        },
        overrides: {
          evmNetworks: [
            {
              blockExplorerUrls: ['https://polygonscan.com/'],
              chainId: 137,
              chainName: 'Polygon',
              iconUrls: ['https://app.dynamic.xyz/assets/networks/polygon.svg'],
              name: 'Polygon',
              nativeCurrency: {
                decimals: 18,
                name: 'MATIC',
                symbol: 'MATIC',
              },
              networkId: 137,
              rpcUrls: ['https://polygon-bor-rpc.publicnode.com'],
              vanityName: 'Polygon',
            },
          ],
        },
        cssOverrides: `
          .dynamic-widget-inline-controls {
            background-color: #171923 !important;
            border: 1px solid #232637 !important;
            border-radius: 12px !important;
          }
          .dynamic-widget-modal {
            background-color: #0f1116 !important;
          }
        `,
      }}
    >
      {children}
    </DynamicContextProvider>
  );
}
