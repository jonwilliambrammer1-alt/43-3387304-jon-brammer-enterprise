import {
  ActiveCommOverrideState,
  BroadcastPrecedence,
  CommOverrideAction,
  CommOverrideAuditEntry,
  CommOverrideTarget,
  TelemetryOperationalMode,
} from '../types';

export const NEURAL_CHANNEL_IDS = [
  'Inter-Agency Executive Dispatch',
  'Corrections & Law Enforcement Training Directive',
  'FEMA / NIMS Emergency Command Briefing',
  'AI & Cyber Governance Transmittal',
  'Signal Traffic & Encrypted Dispatch Operations',
  'FCC Strategic & Public Safety Communications',
] as const;

export const OVERRIDE_TARGET_AGENCIES = [
  'Texas Department of Public Safety (TX DPS / CSA)',
  'Texas Department of Criminal Justice (TDCJ)',
  'U.S. Department of Justice (DOJ / OJP)',
  'FEMA Region 6 / Texas Division of Emergency Management (TDEM)',
  'Federal Communications Commission (FCC / PSHSB)',
  'IRS Tax Exempt & Government Entities (TE/GE)',
] as const;

export interface ParsedCommOverride {
  isOverride: boolean;
  rawCommand: string;
  target: CommOverrideTarget;
  action: CommOverrideAction;
  channel?: string;
  agency?: string;
  telemetryMode?: TelemetryOperationalMode;
  unpauseStream?: boolean;
  bindAllCredentials?: boolean;
  broadcastPrecedence?: BroadcastPrecedence;
  broadcastTitle?: string;
  broadcastScript?: string;
  rotationReason?: string;
  navigateToNeuralHub: boolean;
  summaryLabel: string;
}

const CHANNEL_ALIASES: Array<{ patterns: RegExp[]; channel: string; defaultAgency?: string }> = [
  {
    patterns: [/\bsignal[-_\s]*traffic\b/i, /\bics[-_\s]*205\b/i, /\bencrypted[-_\s]*dispatch\b/i],
    channel: 'Signal Traffic & Encrypted Dispatch Operations',
    defaultAgency: 'Texas Department of Public Safety (TX DPS / CSA)',
  },
  {
    patterns: [/\bfema\b/i, /\bnims\b/i, /\bemergency\b/i, /\btdem\b/i],
    channel: 'FEMA / NIMS Emergency Command Briefing',
    defaultAgency: 'FEMA Region 6 / Texas Division of Emergency Management (TDEM)',
  },
  {
    patterns: [/\bcorrections\b/i, /\btdcj\b/i, /\blaw[-_\s]*enforcement\b/i, /\btraining\b/i],
    channel: 'Corrections & Law Enforcement Training Directive',
    defaultAgency: 'Texas Department of Criminal Justice (TDCJ)',
  },
  {
    patterns: [/\bcyber\b/i, /\bai\b/i, /\bdoj\b/i, /\bcjis\b/i],
    channel: 'AI & Cyber Governance Transmittal',
    defaultAgency: 'U.S. Department of Justice (DOJ / OJP)',
  },
  {
    patterns: [/\bfcc\b/i, /\bspectrum\b/i, /\bwea\b/i, /\beas\b/i, /\bpshsb\b/i, /\bplain[-_\s]*language\b/i],
    channel: 'FCC Strategic & Public Safety Communications',
    defaultAgency: 'Federal Communications Commission (FCC / PSHSB)',
  },
  {
    patterns: [/\bexecutive\b/i, /\binter[-_\s]*agency\b/i, /\birs\b/i],
    channel: 'Inter-Agency Executive Dispatch',
    defaultAgency: 'IRS Tax Exempt & Government Entities (TE/GE)',
  },
];

export function detectCommOverrideIntent(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;

  if (/^\/override\b/i.test(trimmed)) return true;
  if (/^override\s*:/i.test(trimmed)) return true;
  if (
    /^override\s+(?:comm(?:unications?)?|neural\s*comm(?:gov)?|neuralgovcomm|govcomm|telemetry|channel|broadcast|precedence|key|enclave|reset|clear|nominal|standby|help)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (
    /\b(?:communications?|neural\s*comm(?:gov)?|neuralgovcomm)\s+override\b/i.test(trimmed)
  ) {
    return true;
  }

  return false;
}

function detectTarget(text: string): CommOverrideTarget {
  const hasExplicitNeural = /\b(?:neural\s*comm(?:gov)?|neuralgovcomm|govcomm)\b/i.test(text);
  const hasExplicitComm = /\bcomm(?:unications?)?\b/i.test(text);
  if (hasExplicitNeural && hasExplicitComm) return 'all';
  if (hasExplicitNeural) return 'neuralcommgov';
  if (hasExplicitComm) return 'communications';

  const hasNeuralResource = /\b(?:enclave|signal)\b/i.test(text);
  const hasCommResource = /\b(?:broadcast|channel|telemetry)\b/i.test(text);
  if (hasNeuralResource && hasCommResource) return 'all';
  if (hasNeuralResource) return 'neuralcommgov';
  if (hasCommResource) return 'communications';
  return 'all';
}

function extractMessageAfterDirective(raw: string): string {
  const colonIdx = raw.indexOf(':');
  if (colonIdx !== -1 && colonIdx < raw.length - 1) {
    const afterColon = raw.slice(colonIdx + 1).trim();
    if (afterColon) return afterColon;
  }

  const stripped = raw
    .replace(/^\/?override\s*:?\s*/i, '')
    .replace(
      /^(?:comm(?:unications?)?|neural\s*comm(?:gov)?|neuralgovcomm|govcomm)\s+/i,
      ''
    )
    .replace(/^(?:flash|broadcast|immediate|priority|routine|rotate|key-?rotate)\s+/i, '')
    .replace(/^(?:immediate|priority|routine)\s+/i, '')
    .trim();

  return stripped;
}

export function parseCommOverrideCommand(
  rawInput: string,
  options?: { assumeOverrideContext?: boolean }
): ParsedCommOverride {
  const raw = rawInput.trim();
  const assumeOverride = Boolean(options?.assumeOverrideContext);
  const isOverride = assumeOverride ? raw.length > 0 : detectCommOverrideIntent(raw);

  if (!isOverride) {
    return {
      isOverride: false,
      rawCommand: raw,
      target: 'all',
      action: 'help',
      navigateToNeuralHub: false,
      summaryLabel: 'Not a communications override command',
    };
  }

  const lower = raw.toLowerCase();
  const target = detectTarget(raw);

  if (/\b(help|\?)\b/i.test(lower)) {
    return {
      isOverride: true,
      rawCommand: raw,
      target,
      action: 'help',
      navigateToNeuralHub: false,
      summaryLabel: 'Display communications & Neural GovComm override command syntax',
    };
  }

  if (/\b(clear[-_\s]*override|nominal|restore|cancel[-_\s]*override|disengage)\b/i.test(lower)) {
    return {
      isOverride: true,
      rawCommand: raw,
      target,
      action: 'clear-override',
      navigateToNeuralHub: false,
      summaryLabel: 'Return communications & Neural GovComm to nominal baseline state',
    };
  }

  let matchedChannel: string | undefined;
  let matchedAgency: string | undefined;
  for (const entry of CHANNEL_ALIASES) {
    if (entry.patterns.some((re) => re.test(raw))) {
      matchedChannel = entry.channel;
      matchedAgency = entry.defaultAgency;
      break;
    }
  }

  let telemetryMode: TelemetryOperationalMode | undefined;
  let unpauseStream = false;
  if (/\b(inactive|standby|off|silence|halt)\b/i.test(lower)) {
    telemetryMode = 'inactive';
  } else if (/\bsimulation\b/i.test(lower) && !/\bnon[-\s]?simulation\b/i.test(lower)) {
    telemetryMode = 'simulation';
    unpauseStream = true;
  } else if (/\b(live|non[-\s]?simulation|force[-\s]?live|active|unpause|resume)\b/i.test(lower)) {
    telemetryMode = 'non-simulation';
    unpauseStream = true;
  }

  const wantsFlashBroadcast =
    /\b(flash|broadcast|bulletin|announce|alert)\b/i.test(lower) ||
    /\bprecedence\s*(?:immediate|priority|routine)\b/i.test(lower);
  const wantsRotate = /\b(rotate|rekey|epoch)\b/i.test(lower);
  const wantsBindAll = /\bbind[-\s]*all\b/i.test(lower) || Boolean(matchedChannel);
  const wantsOpenHub = /\b(open|focus|go\s*to|switch\s*to)\b/i.test(lower);

  if (wantsFlashBroadcast) {
    const precedence: BroadcastPrecedence = /\broutine\b/i.test(lower)
      ? 'ROUTINE'
      : /\bpriority\b/i.test(lower) && !/\bimmediate\b/i.test(lower)
      ? 'PRIORITY'
      : 'IMMEDIATE';
    const messageBody = extractMessageAfterDirective(raw);
    const title =
      messageBody && messageBody.length <= 84
        ? `OVERRIDE [${precedence}]: ${messageBody}`
        : `COMMAND OVERRIDE [${precedence}]: Authorized Neural GovComm Bulletin`;
    const script =
      messageBody ||
      `Operator communications override initiated (${precedence}) for JON BRAMMER ENTERPRISE GOVERNMENT (EIN 43-3387304 / JONB). All active government neural channels acknowledge immediate priority posture.`;

    return {
      isOverride: true,
      rawCommand: raw,
      target,
      action: 'flash-broadcast',
      channel: matchedChannel ?? 'Signal Traffic & Encrypted Dispatch Operations',
      agency: matchedAgency,
      telemetryMode: telemetryMode ?? 'non-simulation',
      unpauseStream: true,
      bindAllCredentials: true,
      broadcastPrecedence: precedence,
      broadcastTitle: title,
      broadcastScript: script,
      navigateToNeuralHub: true,
      summaryLabel: `Issue ${precedence} override broadcast bulletin`,
    };
  }

  if (wantsRotate) {
    const reasonText = extractMessageAfterDirective(raw);
    return {
      isOverride: true,
      rawCommand: raw,
      target: 'neuralcommgov',
      action: 'key-rotate',
      telemetryMode: telemetryMode ?? 'non-simulation',
      unpauseStream: true,
      rotationReason: reasonText
        ? `COMMAND OVERRIDE: ${reasonText.slice(0, 110)}`
        : 'COMMAND OVERRIDE: Operator-forced post-quantum key epoch rotation',
      navigateToNeuralHub: true,
      summaryLabel: 'Force post-quantum enclave key epoch rotation',
    };
  }

  if (matchedChannel) {
    return {
      isOverride: true,
      rawCommand: raw,
      target,
      action: 'channel-reroute',
      channel: matchedChannel,
      agency: matchedAgency,
      telemetryMode: telemetryMode ?? 'non-simulation',
      unpauseStream: true,
      bindAllCredentials: wantsBindAll,
      navigateToNeuralHub: true,
      summaryLabel: `Reroute Neural GovComm to ${matchedChannel}`,
    };
  }

  if (telemetryMode) {
    return {
      isOverride: true,
      rawCommand: raw,
      target,
      action: 'telemetry-mode',
      telemetryMode,
      unpauseStream,
      navigateToNeuralHub: false,
      summaryLabel: `Override telemetry mode to ${telemetryMode}`,
    };
  }

  if (/\bbind[-\s]*all\b/i.test(lower)) {
    return {
      isOverride: true,
      rawCommand: raw,
      target: 'neuralcommgov',
      action: 'bind-all',
      bindAllCredentials: true,
      navigateToNeuralHub: false,
      summaryLabel: 'Bind all system certifications to Neural GovComm',
    };
  }

  // Fallback for generic override commands like "/override neuralcommgov" or "/override communications"
  return {
    isOverride: true,
    rawCommand: raw,
    target,
    action: 'open-hub',
    channel: 'Signal Traffic & Encrypted Dispatch Operations',
    telemetryMode: 'non-simulation',
    unpauseStream: true,
    bindAllCredentials: true,
    navigateToNeuralHub: true,
    summaryLabel:
      'Engage Communications & Neural GovComm override posture (Signal Traffic + Live Telemetry + All Credentials Bound)',
  };
}

export function createOverrideAuditEntry(params: {
  commandText: string;
  target: CommOverrideTarget;
  action: CommOverrideAction;
  status: CommOverrideAuditEntry['status'];
  summary: string;
  actor: string;
  timestampIso?: string;
}): CommOverrideAuditEntry {
  return {
    id: `ovr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestampIso: params.timestampIso ?? new Date().toISOString(),
    commandText: params.commandText.trim(),
    target: params.target,
    action: params.action,
    status: params.status,
    summary: params.summary,
    actor: params.actor,
  };
}

export function appendOverrideAuditEntry(
  history: CommOverrideAuditEntry[],
  entry: CommOverrideAuditEntry,
  maxEntries = 25
): CommOverrideAuditEntry[] {
  return [entry, ...history].slice(0, maxEntries);
}

export function buildActiveOverrideState(
  parsed: ParsedCommOverride,
  actor: string,
  nowIso = new Date().toISOString()
): ActiveCommOverrideState | null {
  if (parsed.action === 'clear-override' || parsed.action === 'help') {
    return null;
  }
  return {
    active: true,
    target: parsed.target,
    action: parsed.action,
    commandText: parsed.rawCommand,
    reason: parsed.summaryLabel,
    forcedChannel: parsed.channel,
    forcedAgency: parsed.agency,
    forcedPrecedence: parsed.broadcastPrecedence,
    forcedTelemetryMode: parsed.telemetryMode,
    activatedAtIso: nowIso,
    activatedBy: actor,
  };
}
