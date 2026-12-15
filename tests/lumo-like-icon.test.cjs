const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const postCard = fs.readFileSync(
  path.join(__dirname, '..', 'components', 'PostCard.tsx'),
  'utf8',
);
const likeIcon = fs.readFileSync(
  path.join(__dirname, '..', 'components', 'LumoLikeIcon.tsx'),
  'utf8',
);

test('PostCard reads the active semantic palette for theme-aware likes', () => {
  assert.match(postCard, /import \{ usePreferences \} from ["']\.\.\/lib\/preferences["']/);
  assert.match(postCard, /const \{ palette \} = usePreferences\(\)/);
  assert.match(postCard, /<LumoLikeIcon size=\{26\} active=\{liked\} color=\{liked \? palette\.like : palette\.text\}/);
  assert.match(postCard, /<LumoLikeIcon size=\{104\} active color=\{palette\.like\}/);
  assert.match(postCard, /liked && \{ color: palette\.like \}/);
  assert.doesNotMatch(postCard, /liked \? ["']#B9C7D6["']/);
});

test('the reusable like icon keeps its color semantic and press animation', () => {
  assert.match(likeIcon, /color\?: string/);
  assert.match(likeIcon, /const tint = color \?\?/);
  assert.match(likeIcon, /Animated\.sequence\(/);
  assert.match(likeIcon, /name=\{active \? ["']heart["'] : ["']heart-outline["']\}/);
});
