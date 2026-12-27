import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFccCommunicationDirectiveBlock,
  buildFccDoctrinePromptBlock,
  filterFccTechniques,
  getFccBandCompliance,
  getFccTechniqueById,
  PUBLIC_FCC_DOCTRINE_SECTIONS,
  PUBLIC_FCC_TECHNIQUES,
} from './fccDoctrine';

test('FCC doctrine defines all four public strategic sections and techniques', () => {
  assert.equal(PUBLIC_FCC_DOCTRINE_SECTIONS.length, 4);
  assert.ok(PUBLIC_FCC_TECHNIQUES.length >= 6);
  for (const section of PUBLIC_FCC_DOCTRINE_SECTIONS) {
    assert.ok(section.id.startsWith('fcc-'));
    assert.ok(section.principles.length >= 3);
    assert.ok(section.jbEgMapping.length > 0);
  }
});

test('filterFccTechniques returns full list for all and scoped subsets by category', () => {
  assert.equal(filterFccTechniques('all').length, PUBLIC_FCC_TECHNIQUES.length);

  const accessibility = filterFccTechniques('accessibility');
  assert.ok(accessibility.length >= 2);
  assert.ok(accessibility.every((t) => t.category === 'accessibility'));

  const publicSafety = filterFccTechniques('public-safety');
  assert.equal(publicSafety.length, 1);
  assert.equal(publicSafety[0].id, 'fcc-tech-wea-5-element');
});

test('getFccBandCompliance maps known RF bands and falls back cleanly for unknown ids', () => {
  const enclave = getFccBandCompliance('ENCLAVE-24');
  assert.match(enclave.rulePart, /Part 15/);

  const vhf = getFccBandCompliance('VHF-TACTICAL');
  assert.match(vhf.rulePart, /Part 90/);

  const sat = getFccBandCompliance('SAT-EMERGENCY');
  assert.match(sat.authorizationRequirement, /Simulation only/i);

  const unknown = getFccBandCompliance('UNKNOWN-BAND');
  assert.match(unknown.rulePart, /Part 15/);
});

test('prompt builders preserve unclassified transparency boundaries and selected technique', () => {
  const fullBlock = buildFccDoctrinePromptBlock();
  assert.match(fullBlock, /FEDERAL COMMUNICATIONS COMMISSION/);
  assert.match(fullBlock, /do NOT have access to restricted/i);
  assert.match(fullBlock, /Inverted-Pyramid Plain Language/);
  assert.match(fullBlock, /5-Element Alert Composition/);

  const tech = getFccTechniqueById('fcc-tech-wea-5-element');
  assert.ok(tech);
  const focused = buildFccCommunicationDirectiveBlock('fcc-tech-wea-5-element');
  assert.match(focused, /5-Element Alert Composition/);
  assert.match(focused, /NORS\/DIRS/);
});
