#!/usr/bin/env node
import { createCalmPulseServer } from './server.mjs';
import { getSdkInfo } from './smartspectra-bridge.mjs';

function parseArgs(argv) {
  const args = {
    demo: process.env.CALMPULSE_DEMO === '1',
    checkSdk: false,
    port: Number(process.env.PORT || 4173),
    host: process.env.HOST || '127.0.0.1',
    file: null,
    scenario: 'full_journey',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--demo') args.demo = true;
    else if (token === '--check-sdk') args.checkSdk = true;
    else if (token === '--port' && argv[i + 1]) args.port = Number(argv[++i]);
    else if (token === '--host' && argv[i + 1]) args.host = argv[++i];
    else if (token === '--file' && argv[i + 1]) args.file = argv[++i];
    else if (token === '--scenario' && argv[i + 1]) args.scenario = argv[++i];
  }
  if (!Number.isInteger(args.port) || args.port < 0 || args.port > 65535) {
    throw new RangeError(`Invalid --port value: ${args.port}. Expected integer 0-65535.`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sdkInfo = getSdkInfo(process.env.SMARTSPECTRA_API_KEY);

  if (args.checkSdk) {
    console.log(JSON.stringify(sdkInfo, null, 2));
    return;
  }

  const app = createCalmPulseServer();
  const listening = await app.listen(args.port, args.host);

  console.log('');
  console.log('  CalmPulse — Privacy-First Biometric Accessibility & Sensory Overload Guard');
  console.log('  Powered by Presage @smartspectra/node-sdk v' + sdkInfo.version);
  console.log('  -------------------------------------------------------------------------');
  console.log(`  Dashboard URL : ${listening.url}`);
  console.log(`  API Key Ready : ${sdkInfo.apiKeyConfigured ? 'YES (Live Camera & Video File enabled)' : 'NO (Deterministic Protobuf Demo ready; set SMARTSPECTRA_API_KEY for live capture)'}`);
  console.log(`  Consent Gate  : ENFORCED (Camera & SDK remain dormant until explicit opt-in)`);
  console.log(`  Storage Mode  : RAM-only volatile ring buffer (max 180s, 0 disk writes)`);
  console.log('');

  if (args.demo) {
    console.log('  Tip: Open the dashboard, grant explicit consent in the modal, and click "Experience live sensory-overload recovery".');
  } else if (args.file) {
    console.log(`  Tip: Open the dashboard, grant explicit consent, and analyze video file: ${args.file}`);
  }

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\n  Shutting down CalmPulse and wiping volatile memory...');
    try {
      await app.bridge.revokeConsentAndWipe('process_shutdown');
      await app.close();
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[CalmPulse] Fatal startup error:', err);
  process.exit(1);
});
