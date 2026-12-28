import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReadmeProse, findVersionedLinkMismatches } from '../scripts/lib/readme-quality.mjs';

test('README prose guard rejects old release-history headlines without flagging current versions or code fences', () => {
  const context = { language: 'zh', packageVersion: '4.14.0', stableVersion: '4.13.0' };
  const old = checkReadmeProse('**4.12.0 正式版新增单 PA 整合**：历史段落。\n', context);
  assert.equal(old.ok, false);
  assert.ok(old.issues.some((issue) => issue.code === 'historical-release-paragraph'));
  const oldAndLong = checkReadmeProse(`**4.9.0 新增 J 知识**：${'历史说明'.repeat(200)}\n`, context);
  assert.equal(oldAndLong.ok, false);
  assert.ok(oldAndLong.issues.some((issue) => issue.code === 'historical-release-paragraph'));
  assert.ok(oldAndLong.issues.some((issue) => issue.code === 'overlong-paragraph'));

  const oldEnglish = checkReadmeProse('**The released 4.11.0 adds individual continuity.**\n', {
    language: 'en', packageVersion: '4.14.0', stableVersion: '4.13.0',
  });
  assert.equal(oldEnglish.ok, false);
  assert.ok(oldEnglish.issues.some((issue) => issue.code === 'historical-release-paragraph'));

  const current = checkReadmeProse('**4.13.0 当前稳定版完成。**\n', context);
  assert.equal(current.ok, true, current.issues.map((issue) => issue.message).join('\n'));

  const candidate = checkReadmeProse('**4.14.0 开发中的版本。**\n', context);
  assert.equal(candidate.ok, true, candidate.issues.map((issue) => issue.message).join('\n'));

  const fenced = checkReadmeProse([
    '```markdown',
    '**4.12.0 正式版新增单 PA 整合**：代码示例里的历史文字不算正文。',
    '```',
    '',
    '正文没有历史版本标题。',
  ].join('\n'), context);
  assert.equal(fenced.ok, true, fenced.issues.map((issue) => issue.message).join('\n'));
});

test('README prose guard caps long paragraphs but ignores URLs, image syntax, code and short cross-version prose', () => {
  const zh = { language: 'zh', packageVersion: '4.14.0', stableVersion: '4.13.0' };
  const en = { language: 'en', packageVersion: '4.14.0', stableVersion: '4.13.0' };
  assert.equal(checkReadmeProse(`${'长'.repeat(601)}\n`, zh).ok, false);
  assert.equal(checkReadmeProse(`${'a'.repeat(1201)}\n`, en).ok, false);

  const longUrl = checkReadmeProse(`[short](${`https://example.invalid/${'a'.repeat(3000)}`})\n`, zh);
  assert.equal(longUrl.ok, true, longUrl.issues.map((issue) => issue.message).join('\n'));
  const codeOnly = checkReadmeProse(['```text', '长'.repeat(2000), '```'].join('\n'), zh);
  assert.equal(codeOnly.ok, true, codeOnly.issues.map((issue) => issue.message).join('\n'));
  const crossVersion = checkReadmeProse('从 4.12.0 升级到 4.13.0 时，请按当前稳定版指南的升级与回退步骤操作。\n', zh);
  assert.equal(crossVersion.ok, true, crossVersion.issues.map((issue) => issue.message).join('\n'));
  const folded = checkReadmeProse([
    '<details>',
    '<summary>旧截图：Soulheart 4.2.2 作息页（历史，合成数据）</summary>',
    '',
    '![Soulheart 4.2.2 作息页](.github/assets/readme/soulheart-routine-preview.png)',
    '',
    '仅作历史对照。',
    '</details>',
  ].join('\n'), zh);
  assert.equal(folded.ok, true, folded.issues.map((issue) => issue.message).join('\n'));
  const bullets = checkReadmeProse([
    '- 第一条短说明。',
    '- 第二条短说明。',
    `- 第三条短说明。`,
  ].join('\n'), zh);
  assert.equal(bullets.ok, true, bullets.issues.map((issue) => issue.message).join('\n'));
});

test('versioned document links must target the version named by a single-version label', () => {
  const wrong = findVersionedLinkMismatches('[4.9.0 用户指南](4.10/4.10.0-user-guide.md)\n');
  assert.equal(wrong.ok, false);
  assert.ok(wrong.issues.some((issue) => issue.code === 'versioned-link-mismatch'));

  const correct = findVersionedLinkMismatches('[4.9.0 用户指南](4.9/4.9.0-user-guide.md)\n');
  assert.equal(correct.ok, true);
  const english = findVersionedLinkMismatches('[4.13.0 Release Notes](docs/4.13/4.13.0-release-notes.en.md)\n');
  assert.equal(english.ok, true);
  const upgrade = findVersionedLinkMismatches('[4.12.0 → 4.13.0 升级说明](4.13/4.13.0-user-guide.md)\n');
  assert.equal(upgrade.ok, true, upgrade.issues.map((issue) => issue.message).join('\n'));
  const external = findVersionedLinkMismatches('[4.9.0 用户指南](https://example.invalid/4.10/4.10.0-user-guide.md)\n');
  assert.equal(external.ok, true);
  const fenced = findVersionedLinkMismatches([
    '```markdown',
    '[4.9.0 用户指南](4.10/4.10.0-user-guide.md)',
    '```',
  ].join('\n'));
  assert.equal(fenced.ok, true);
  const inline = findVersionedLinkMismatches('`[4.9.0 用户指南](4.10/4.10.0-user-guide.md)`\n');
  assert.equal(inline.ok, true);
});
