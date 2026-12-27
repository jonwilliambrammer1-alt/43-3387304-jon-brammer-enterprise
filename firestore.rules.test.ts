import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
) as {
  entities: Record<
    string,
    {
      properties: Record<string, { maxLength?: number; pattern?: string; enum?: string[] }>;
      required?: string[];
    }
  >;
  firestore: Record<string, { schema: { $ref: string } }>;
};

const rulesFile = fs.existsSync(path.resolve(process.cwd(), 'firestore.rules'))
  ? 'firestore.rules'
  : 'DRAFT_firestore.rules';
const rulesText = fs.readFileSync(path.resolve(process.cwd(), rulesFile), 'utf8');

test('rules start with rules_version 2 and default-deny safety net', () => {
  assert.match(rulesText, /^rules_version = '2';/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('every collection path in firebase-blueprint.json has an explicit match block', () => {
  for (const colPath of Object.keys(blueprint.firestore)) {
    const tail = colPath.split('/').slice(-2).join('/');
    assert.ok(
      rulesText.includes(`match /${tail}`) || rulesText.includes(`match ${colPath}`),
      `Missing match block for blueprint path ${colPath}`
    );
  }
});

test('security rules enforce verified email, strict owner checks, and no blanket list reads', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.doesNotMatch(rulesText, /allow list: if isSignedIn\(\);/);
  assert.doesNotMatch(rulesText, /allow read: if isSignedIn\(\);/);
  assert.match(rulesText, /existing\(\)\.ownerId == request\.auth\.uid/);
  assert.match(rulesText, /existing\(\)\.uid == request\.auth\.uid/);
});

test('rules enforce schema synchronicity with Dirty Dozen invariants', () => {
  const abnPattern = blueprint.entities.AgencyBurnNotice?.properties.noticeCode?.pattern;
  assert.equal(abnPattern, '^ABN-[0-9]{4}-[0-9]{3,6}$');
  assert.ok(rulesText.includes(abnPattern), 'ABN noticeCode regex must match blueprint verbatim');
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rulesText, /existing\(\)\.status != 'RETIRED'/);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesText, /existsAfter\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/agencyBurnNotices\/\$\(noticeId\)\)/);
});

test('admin bootstrap email check always pairs with email_verified == true', () => {
  assert.match(
    rulesText,
    /function isAdmin\(\) \{\s*return isVerified\(\)\s*&& request\.auth\.token\.email == 'jonwilliambrammer1@gmail\.com';/
  );
});
