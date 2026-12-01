// Historical entry point; current scope contract is session-bound Computers,
// not retired global/workspace/chat browser preferences. See retirement ledger.
import {computersMaintenance} from './computers-maintenance-browser.mjs';
await computersMaintenance('scope');
