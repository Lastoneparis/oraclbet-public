import { WagmiAdapter } from '@reown/appkit-adapter-wagmi';
import { polygon } from '@reown/appkit/networks';
import { http, fallback } from 'wagmi';

export const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || '9a0f7b06b2c1b0d7401225629c28c784';

const transports = {
  [polygon.id]: fallback([
    http('https://polygon-bor-rpc.publicnode.com'),
    http('https://1rpc.io/matic'),
    http('https://polygon.drpc.org'),
  ]),
};

export const wagmiAdapter = new WagmiAdapter({
  projectId,
  networks: [polygon],
  transports,
});

export const config = wagmiAdapter.wagmiConfig;
