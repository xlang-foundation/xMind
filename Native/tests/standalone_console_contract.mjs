import {verifyCliUsagePresentation} from './cli_usage_presentation.mjs';

const binary = process.argv[2];
if (!binary) throw new Error('Expected a path to the native console executable');
await verifyCliUsagePresentation(binary);
