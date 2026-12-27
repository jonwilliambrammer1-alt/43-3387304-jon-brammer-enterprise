import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendOverrideAuditEntry,
  buildActiveOverrideState,
  createOverrideAuditEntry,
  detectCommOverrideIntent,
  parseCommOverrideCommand,
} from './commOverride';

test('detectCommOverrideIntent distinguishes override commands from normal queries', () => {
  assert.equal(detectCommOverrideIntent('/override neuralcommgov signal-traffic'), true);
  assert.equal(detectCommOverrideIntent('override communications precedence immediate'), true);
  assert.equal(detectCommOverrideIntent('override: flash All agencies confirm status'), true);
  assert.equal(detectCommOverrideIntent('neuralcommgov override telemetry live'), true);

  assert.equal(detectCommOverrideIntent('Summarize IRS Notice CP575E obligations'), false);
  assert.equal(
    detectCommOverrideIntent('Analyze Business Communication JDHDD0K certificate'),
    false
  );
  assert.equal(detectCommOverrideIntent(''), false);
});

test('parseCommOverrideCommand handles flash broadcast, channel reroute, telemetry, rotate, and clear', () => {
  const flash = parseCommOverrideCommand('/override flash All Texas Region 6 units confirm status');
  assert.equal(flash.isOverride, true);
  assert.equal(flash.action, 'flash-broadcast');
  assert.equal(flash.broadcastPrecedence, 'IMMEDIATE');
  assert.equal(flash.telemetryMode, 'non-simulation');
  assert.match(flash.broadcastScript || '', /All Texas Region 6 units confirm status/);

  const reroute = parseCommOverrideCommand('override neuralcommgov channel fema');
  assert.equal(reroute.isOverride, true);
  assert.equal(reroute.target, 'neuralcommgov');
  assert.equal(reroute.action, 'channel-reroute');
  assert.equal(reroute.channel, 'FEMA / NIMS Emergency Command Briefing');
  assert.equal(reroute.agency, 'FEMA Region 6 / Texas Division of Emergency Management (TDEM)');
  assert.equal(reroute.bindAllCredentials, true);

  const standby = parseCommOverrideCommand('/override telemetry standby');
  assert.equal(standby.action, 'telemetry-mode');
  assert.equal(standby.telemetryMode, 'inactive');

  const rotate = parseCommOverrideCommand('/override rotate Emergency epoch rollover');
  assert.equal(rotate.action, 'key-rotate');
  assert.match(rotate.rotationReason || '', /COMMAND OVERRIDE: Emergency epoch rollover/);

  const clear = parseCommOverrideCommand('/override nominal');
  assert.equal(clear.action, 'clear-override');
  assert.equal(buildActiveOverrideState(clear, 'Officer'), null);
});

test('parseCommOverrideCommand handles assumeOverrideContext for in-console direct directives', () => {
  const direct = parseCommOverrideCommand('signal-traffic', { assumeOverrideContext: true });
  assert.equal(direct.isOverride, true);
  assert.equal(direct.action, 'channel-reroute');
  assert.equal(direct.channel, 'Signal Traffic & Encrypted Dispatch Operations');

  const help = parseCommOverrideCommand('/override help');
  assert.equal(help.action, 'help');
});

test('audit helpers append and cap entries cleanly', () => {
  let history = [
    createOverrideAuditEntry({
      commandText: '/override telemetry live',
      target: 'communications',
      action: 'telemetry-mode',
      status: 'EXECUTED',
      summary: 'Telemetry set to live',
      actor: 'EIN 43-3387304',
    }),
  ];

  for (let i = 0; i < 30; i++) {
    history = appendOverrideAuditEntry(
      history,
      createOverrideAuditEntry({
        commandText: `/override flash msg ${i}`,
        target: 'neuralcommgov',
        action: 'flash-broadcast',
        status: 'EXECUTED',
        summary: `Msg ${i}`,
        actor: 'Officer',
      }),
      25
    );
  }

  assert.equal(history.length, 25);
  assert.equal(history[0].summary, 'Msg 29');
});

test('parseCommOverrideCommand routes FCC, spectrum, and WEA aliases to FCC channel', () => {
  const fcc = parseCommOverrideCommand('/override neuralcommgov fcc');
  assert.equal(fcc.isOverride, true);
  assert.equal(fcc.action, 'channel-reroute');
  assert.equal(fcc.channel, 'FCC Strategic & Public Safety Communications');
  assert.equal(fcc.agency, 'Federal Communications Commission (FCC / PSHSB)');
  assert.equal(fcc.bindAllCredentials, true);

  const wea = parseCommOverrideCommand('override: wea plain-language alerting', {
    assumeOverrideContext: true,
  });
  assert.equal(wea.channel, 'FCC Strategic & Public Safety Communications');
});

