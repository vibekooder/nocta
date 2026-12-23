import { createSigner, loadConfig } from './server.js';

const port = Number(process.env.SIGNER_PORT ?? 4100);
// Loopback only: the API on this machine is the one caller.
createSigner(loadConfig(), (line) => console.log(`${new Date().toISOString()} ${line}`))
  .listen(port, '127.0.0.1', () => console.log(`Raika testnet signer on 127.0.0.1:${port} (Sepolia only)`));
