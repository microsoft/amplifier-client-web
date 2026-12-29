import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ApprovalPanel} from '../../src/approval-card.jsx';
import '../../src/base.css';
import '../../src/reference.css';
import '../../src/work-shell.css';

const longUrl = 'https://releases.example.invalid/artifacts/2026/12/build-identifier-very-long-unspaced-segment-0123456789abcdef0123456789abcdef/package.tar.gz';
const multilineScript = [
  'set -euo pipefail',
  `curl -fsSL ${longUrl} -o /tmp/pkg.tar.gz`,
  ...Array.from({length: 18}, (_, index) => `echo "step ${String(index + 3).padStart(2, '0')} verifying checksum and staging target-${index + 3}"`),
].join('\n');

const locations = [
  '/srv/workspace/deploy/release-pipeline-verification-script-very-long-segment.sh:1',
  '/srv/workspace/deploy/targets/prod-west.yaml:18',
  '/srv/workspace/deploy/targets/prod-east.yaml:24',
  '/srv/workspace/deploy/targets/staging.yaml:30',
  '/srv/workspace/deploy/targets/canary.yaml:42',
];

const approvals = [
  {
    source: 'external',
    id: 'external:multiline-1',
    status: 'pending',
    agentId: 'copilot-cli',
    agentLabel: 'GitHub Copilot CLI',
    title: 'Run shell command: set -euo pipefail...',
    prompt: 'Execute multi-step deployment verification:\n' + multilineScript,
    details: {command: multilineScript, cwd: '/srv/workspace/deploy'},
    locations,
    policyDescription: 'Shell execution inside /srv/workspace/deploy for this request only.',
    requestHash: 'hash-multiline-01',
    options: [
      {optionId: 'allow-once', name: 'Allow once', kind: 'allow_once'},
      {optionId: 'deny-once', name: 'Deny', kind: 'reject_once'},
    ],
  },
  {
    source: 'external',
    id: 'external:upstream-truncated-2',
    status: 'pending',
    agentId: 'copilot-cli',
    agentLabel: 'GitHub Copilot CLI',
    title: 'Run bash command: git push origin feature/approval-truncation-investigation...',
    prompt: 'Run bash command: git push origin feature/approval-truncation-investigation...',
    truncated: true,
    upstreamTruncated: true,
    truncation: {
      source: 'upstream',
      originalUnavailable: true,
      reason: 'GitHub Copilot CLI sent an already-truncated request without full details; the complete original text is unavailable to Amplifier.',
    },
    requestHash: 'hash-upstream-02',
    options: [
      {optionId: 'allow-once', name: 'Allow once', kind: 'allow_once'},
      {optionId: 'deny-once', name: 'Deny', kind: 'reject_once'},
    ],
  },
  {
    source: 'external',
    id: 'external:long-title-3',
    status: 'pending',
    agentId: 'copilot-cli',
    agentLabel: 'GitHub Copilot CLI',
    title: 'Deploy service stack across regions:\n- us-east-1 primary\n- eu-west-1 secondary\n- ap-southeast-1 failover-tail',
    prompt: 'Confirm multi-region rollout.',
    requestHash: 'hash-title-03',
    options: [
      {optionId: 'allow-once', name: 'Allow once', kind: 'allow_once'},
      {optionId: 'deny-once', name: 'Deny', kind: 'reject_once'},
    ],
  },
  {
    source: 'external',
    id: 'external:host-truncated-long-4',
    status: 'pending',
    agentId: 'copilot-cli',
    agentLabel: 'GitHub Copilot CLI',
    title: 'Run oversized build script',
    prompt: 'Execute partial build script:\n' + multilineScript,
    truncated: true,
    truncation: {
      source: 'host',
      originalUnavailable: true,
      reason: 'This approval request exceeded the host display limit and was truncated before reaching the client.',
      originalChars: 70000,
      shownChars: 65536,
    },
    requestHash: 'hash-host-04',
    options: [
      {optionId: 'allow-once', name: 'Allow once', kind: 'allow_once'},
      {optionId: 'deny-once', name: 'Deny', kind: 'reject_once'},
    ],
  },
];

const decisions = [];
let copied = '';
window.__approvalEvidence = {decisions, getCopied: () => copied};
Object.defineProperty(navigator, 'clipboard', {
  configurable: true,
  value: {
    writeText: async text => {
      copied = text;
    },
  },
});

function FixtureApp() {
  const [items, setItems] = useState(approvals);
  const act = async (action, args) => {
    decisions.push({action, args});
    if (action === 'approval.respond') {
      setItems(current => current.map(row => (row.id === args.id ? {...row, status: args.decision} : row)));
    }
    return {accepted: true, decisionApplied: true};
  };
  return (
    <div id="amp-one" style={{display: 'block', padding: '16px', boxSizing: 'border-box', minHeight: '100vh'}}>
      <main className="a-conversation" data-chat-width="default" aria-label="Approval truncation fixture" style={{maxWidth: '880px', margin: '0 auto'}}>
        <div className="a-messages">
          <ApprovalPanel
            session={{id: 'fixture-session', approvals: items}}
            act={act}
            dispatch={act}
            freshnessKey="1"
            canvasDraft={{}}
          />
        </div>
      </main>
    </div>
  );
}

createRoot(document.getElementById('fixture')).render(<FixtureApp />);
