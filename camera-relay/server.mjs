import {createRelay} from './session-relay.mjs';

// Node 22 loads an optional local .env without an undeclared dependency.
try { process.loadEnvFile(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const relay = createRelay();
const server = relay.app.listen(Number(process.env.PORT || 8090), '0.0.0.0', () => {
  console.log('CareFlow session-protected camera relay listening');
});
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, async () => {
  await relay.close();
  server.close();
});
