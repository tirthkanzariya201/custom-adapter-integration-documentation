/**
 * Package names and file paths. Versions live in sdk-versions.json.
 */

const ANDROID_ARTIFACT = {
  'mediation-adapter-gma-sdk': {
    admob: 'tapmindsdk-adapter-admob',
    'google-ad-manager': 'tapmindsdk-adapter-gam',
    'applovin-max': 'tapmindsdk-adapter-applovin',
    levelplay: 'tapmindsdk-adapter-levelplay',
  },
  'mediation-adapter-gma-next-gen-sdk': {
    admob: 'tapmindsdk-adapter-admob-ng',
    'google-ad-manager': 'tapmindsdk-adapter-gam-ng',
    'applovin-max': 'tapmindsdk-adapter-applovin-ng',
    levelplay: 'tapmindsdk-adapter-levelplay-ng',
  },
};

const ANDROID_GROUP = {
  'mediation-adapter-gma-sdk': {
    admob: 'com.tapmind',
    'google-ad-manager': 'com.tapmind',
    'applovin-max': 'com.tapmind',
    levelplay: 'com.tapmind',
  },
  'mediation-adapter-gma-next-gen-sdk': {
    admob: 'com.tapmind',
    'google-ad-manager': 'com.tapmind',
    'applovin-max': 'com.tapmind',
    levelplay: 'com.tapmind',
  },
};

const IOS_POD = {
  admob: 'TapMindAdapter',
  'google-ad-manager': 'TapMindAdapter',
  'applovin-max': 'TapMindALAdapter',
  levelplay: 'TapMindISAdapter',
};

const FLUTTER_PUBSPEC = {
  admob: 'tapmind_ads_admob_flutter',
  'google-ad-manager': 'tapmind_ads_gam_flutter',
  'applovin-max': 'tapmind_ads_applovin_flutter',
  levelplay: 'tapmind_ads_ironsource_flutter',
};

const NEXTGEN_FLUTTER_PUBSPEC = {
  admob: 'tapmind_ads_admob_nextgen_flutter',
};

const RN_PACKAGE = {
  admob: 'tapmind_ads_admob',
  'google-ad-manager': 'tapmind_ads_gam',
  'applovin-max': 'tapmind_ads_applovin',
  levelplay: 'tapmind_ads_ironsource',
};

const WRAPPER_FOLDER = {
  'native-android': 'android',
  'native-ios': 'ios',
  flutter: 'flutter',
  'react-native': 'react-native',
};

function mavenCoordinate(product, mediation, version) {
  const artifact = ANDROID_ARTIFACT[product][mediation];
  const group = (ANDROID_GROUP[product] && ANDROID_GROUP[product][mediation]) || 'io.github.tapmind-tech';
  return `${group}:${artifact}:${version}`;
}

function iosPodLine(mediation, version) {
  const pod = IOS_POD[mediation];
  return version ? `pod '${pod}', '${version}'` : `pod '${pod}'`;
}

module.exports = {
  ANDROID_ARTIFACT,
  ANDROID_GROUP,
  IOS_POD,
  FLUTTER_PUBSPEC,
  NEXTGEN_FLUTTER_PUBSPEC,
  RN_PACKAGE,
  WRAPPER_FOLDER,
  mavenCoordinate,
  iosPodLine,
};
