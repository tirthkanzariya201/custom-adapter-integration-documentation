/**
 * Apply sdk-versions.json to live guide pages.
 * Usage: npm run sync-versions
 */

const fs = require('fs');
const path = require('path');
const { loadSdkVersions, SDK_VERSIONS_PATH } = require('./gma/load-sdk-versions');
const {
  ANDROID_ARTIFACT,
  ANDROID_GROUP,
  IOS_POD,
  FLUTTER_PUBSPEC,
  NEXTGEN_FLUTTER_PUBSPEC,
  RN_PACKAGE,
  WRAPPER_FOLDER,
} = require('./gma/package-catalog');

const rootDir = path.resolve(__dirname, '..', 'v4') // docs version this script updates; v3 is edited by hand;
const versions = loadSdkVersions();

function read(rel) {
  return fs.readFileSync(path.join(rootDir, rel), 'utf8');
}

function writeIfChanged(rel, next, prev) {
  if (next === prev) return false;
  fs.writeFileSync(path.join(rootDir, rel), next);
  return true;
}

function mustReplace(rel, content, re, replacement, label) {
  if (!re.test(content)) {
    throw new Error(`${rel}: did not find ${label}`);
  }
  re.lastIndex = 0;
  return content.replace(re, replacement);
}

function guidePath(product, wrapper, mediation) {
  const folder = WRAPPER_FOLDER[wrapper];
  const indexRel = path.join(product, folder, mediation, 'index.mdx').replace(/\\/g, '/');
  if (fs.existsSync(path.join(rootDir, indexRel))) {
    return indexRel;
  }
  return path.join(product, folder, `${mediation}.mdx`).replace(/\\/g, '/');
}

const changed = [];

function track(rel, did) {
  if (did) changed.push(rel);
}

function syncAndroid(product, wrapperKey) {
  const artifacts = ANDROID_ARTIFACT[product];
  const groups = ANDROID_GROUP[product] || {};
  const table = versions[product][wrapperKey];
  for (const [mediation, version] of Object.entries(table)) {
    const rel = guidePath(product, wrapperKey, mediation);
    const artifact = artifacts[mediation];
    const group = groups[mediation] || 'io.github.tapmind-tech';
    const coord = `${group}:${artifact}:${version}`;
    let src = read(rel);
    src = mustReplace(
      rel,
      src,
      /implementation\("(?:io\.github\.tapmind-tech|com\.tapmind):[^"]+"\)/,
      `implementation("${coord}")`,
      `${artifact} version`,
    );
    track(rel, writeIfChanged(rel, src, read(rel)));
  }
}

function syncIos(product) {
  const table = versions[product]['native-ios'];
  for (const [mediation, version] of Object.entries(table)) {
    const rel = guidePath(product, 'native-ios', mediation);
    const pod = IOS_POD[mediation];
    const line = version ? `pod '${pod}', '${version}'` : `pod '${pod}'`;
    let src = read(rel);
    src = mustReplace(
      rel,
      src,
      new RegExp(`pod '${pod}'(?:,\\s*'[^']+')?`),
      line,
      `${pod} pod line`,
    );
    track(rel, writeIfChanged(rel, src, read(rel)));
  }
}

function syncFlutter(product, pubspecMap = FLUTTER_PUBSPEC) {
  const table = versions[product].flutter;
  if (!table) return;
  for (const [mediation, version] of Object.entries(table)) {
    const rel = guidePath(product, 'flutter', mediation);
    const name = pubspecMap[mediation];
    let src = read(rel);
    src = mustReplace(
      rel,
      src,
      new RegExp(`(${name}: \\^)[^\\s]+`, 'g'),
      `$1${version}`,
      `${name} version`,
    );
    track(rel, writeIfChanged(rel, src, read(rel)));
  }
}

function syncReactNative(product) {
  const table = versions[product]['react-native'];
  for (const [mediation, version] of Object.entries(table)) {
    const rel = guidePath(product, 'react-native', mediation);
    const name = RN_PACKAGE[mediation];
    let src = read(rel);
    src = mustReplace(
      rel,
      src,
      new RegExp(`(${name}: ")[^"]+(")`, 'g'),
      `$1${version}$2`,
      `${name} version`,
    );
    track(rel, writeIfChanged(rel, src, read(rel)));
  }
}

function syncOrchestration() {
  const rel = 'orchestration-sdk/android.mdx';
  const version = versions['orchestration-sdk']['native-android'];
  let src = read(rel);
  src = mustReplace(
    rel,
    src,
    /(io\.github\.tapmind-tech:orchestration:)[^"\s]+/,
    `$1${version}`,
    'orchestration version',
  );
  track(rel, writeIfChanged(rel, src, read(rel)));
}

function syncGoogleDeps() {
  const gma = versions.google.gma;
  const nextgen = versions.google['gma-next-gen'];

  function bumpGoogle(rel, re, replacement, label) {
    if (!fs.existsSync(path.join(rootDir, rel))) return;
    const prev = read(rel);
    if (!re.test(prev)) return;
    re.lastIndex = 0;
    const next = prev.replace(re, replacement);
    track(rel, writeIfChanged(rel, next, prev));
  }

  const gmaPages = [
    ...['admob', 'google-ad-manager', 'applovin-max', 'levelplay'].map(
      (m) => `mediation-adapter-gma-sdk/android/${m}.mdx`,
    ),
    ...['applovin-max', 'levelplay'].flatMap((m) => [
      `mediation-adapter-gma-sdk/flutter/${m}.mdx`,
      `mediation-adapter-gma-sdk/react-native/${m}.mdx`,
    ]),
  ];

  for (const rel of gmaPages) {
    bumpGoogle(
      rel,
      /play-services-ads:[0-9.]+/g,
      `play-services-ads:${gma}`,
      'GMA Android',
    );
  }

  for (const m of ['admob', 'google-ad-manager', 'applovin-max', 'levelplay']) {
    bumpGoogle(
      `mediation-adapter-gma-next-gen-sdk/android/${m}.mdx`,
      /ads-mobile-sdk:[0-9.]+/g,
      `ads-mobile-sdk:${nextgen}`,
      'GMA Next-Gen Android',
    );
  }

  syncCompatibilityMatrix(gma, nextgen);
}

/**
 * Update the version cells of the "Mediation versions" table on the v4
 * Compatibility Matrix. Only the cells that come from sdk-versions.json change:
 * the adapter versions, the Google Ad Manager GMA SDK minimum (google.gma) and
 * the GMA Next-Gen SDK number (google.gma-next-gen). Minimums that are written
 * by hand (AdMob 25.5.0, AppLovin MAX 13.6.4, LevelPlay 9.3.0) are left alone.
 */
const MATRIX_REL = 'reference/compatibility-matrix.mdx';
const MATRIX_TABLE_HEADER = '| Mediation platform | GMA SDK: minimum mediation SDK |';
const MATRIX_ROWS = {
  AdMob: 'admob',
  'Google Ad Manager': 'google-ad-manager',
  'AppLovin MAX': 'applovin-max',
  LevelPlay: 'levelplay',
};
// Column positions inside a row once split on "|" (index 0 is the row label).
const COL = { gmaMin: 1, gmaAdapter: 2, nextGenMin: 3, nextGenAdapter: 4 };

function syncCompatibilityMatrix(gma, nextgen) {
  const prev = read(MATRIX_REL);
  const lines = prev.split('\n');
  const header = lines.findIndex((l) => l.startsWith(MATRIX_TABLE_HEADER));
  if (header < 0) throw new Error(`${MATRIX_REL}: did not find the Mediation versions table`);

  const gmaAdapters = versions['mediation-adapter-gma-sdk']['native-android'];
  const nextGenAdapters = versions['mediation-adapter-gma-next-gen-sdk']['native-android'];
  const seen = new Set();

  for (let i = header + 2; i < lines.length && lines[i].startsWith('|'); i++) {
    const cells = lines[i].split('|').slice(1, -1).map((c) => c.trim());
    const key = MATRIX_ROWS[cells[0]];
    if (!key) throw new Error(`${MATRIX_REL}: unexpected row "${cells[0]}" in Mediation versions table`);
    seen.add(cells[0]);

    cells[COL.gmaAdapter] = gmaAdapters[key];
    cells[COL.nextGenAdapter] = nextGenAdapters[key];
    if (key === 'google-ad-manager') cells[COL.gmaMin] = gma;
    if (!/GMA Next-Gen SDK [0-9.]+/.test(cells[COL.nextGenMin])) {
      throw new Error(`${MATRIX_REL}: ${cells[0]} has no GMA Next-Gen SDK number`);
    }
    cells[COL.nextGenMin] = cells[COL.nextGenMin].replace(
      /GMA Next-Gen SDK [0-9.]+/,
      `GMA Next-Gen SDK ${nextgen}`,
    );
    lines[i] = `| ${cells.join(' | ')} |`;
  }

  const missing = Object.keys(MATRIX_ROWS).filter((label) => !seen.has(label));
  if (missing.length) throw new Error(`${MATRIX_REL}: missing row(s) ${missing.join(', ')}`);
  track(MATRIX_REL, writeIfChanged(MATRIX_REL, lines.join('\n'), prev));
}

function syncLiftoff() {
  const rel = 'demand/liftoff.mdx';
  const version = versions['mediation-adapter-gma-sdk']['native-android'].admob;
  const prev = read(rel);
  let next = mustReplace(
    rel,
    prev,
    /(com\.tapmind:tapmindsdk-adapter-admob:)[^"]+/,
    `$1${version}`,
    'Liftoff AdMob adapter dependency',
  );
  next = mustReplace(
    rel,
    next,
    /(\| AdMob \| )[0-9.]+( \|)/,
    `$1${version}$2`,
    'Liftoff adapter version',
  );
  track(rel, writeIfChanged(rel, next, prev));
}

syncAndroid('mediation-adapter-gma-sdk', 'native-android');
syncLiftoff();
syncIos('mediation-adapter-gma-sdk');
syncFlutter('mediation-adapter-gma-sdk');
syncReactNative('mediation-adapter-gma-sdk');
syncAndroid('mediation-adapter-gma-next-gen-sdk', 'native-android');
syncFlutter('mediation-adapter-gma-next-gen-sdk', NEXTGEN_FLUTTER_PUBSPEC);
syncOrchestration();
syncGoogleDeps();

const unique = [...new Set(changed)];
if (unique.length === 0) {
  console.log(`Already in sync with ${path.relative(rootDir, SDK_VERSIONS_PATH)}`);
} else {
  console.log(`Updated ${unique.length} file(s) from ${path.relative(rootDir, SDK_VERSIONS_PATH)}:`);
  for (const rel of unique) console.log(`  ${rel}`);
}
