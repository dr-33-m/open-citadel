/** @type {import('@expo/fingerprint').Config} */
const pkg = require("./package.json");

// Blocks in package.json that native libraries read at install or build time to
// decide what gets compiled in. package.json itself is not a fingerprint input,
// and the libraries are hashed by name and version only, so without these,
// adding "phonemis" to the ExecuTorch libs would leave the runtime version
// unchanged and an update needing it could reach a build that has none.
const NATIVE_CONFIG_KEYS = ["react-native-executorch", "enriched-markdown"];

module.exports = {
  // A native module under node_modules is hashed as its name and version, not
  // its files, so what Gradle and postinstall scripts rewrite in there no
  // longer moves the runtime version. The other side of that: a native change
  // without a new version is invisible here, so a release of one of our forks
  // must always bump its version. Patches are still hashed.
  preset: "balanced",
  // Naming any skip replaces the preset's list, so its own six come first.
  sourceSkips: [
    "PackageJsonAndroidAndIosScriptsIfNotContainRun",
    "ExpoConfigVersions",
    "ExpoConfigRuntimeVersionIfString",
    "EasJson",
    "Easignore",
    "AutolinkingConfigPaths",
    // `extra` is what the JavaScript reads through expo-constants: server
    // addresses, public keys, and the release notes the update dialog shows.
    // None of it is compiled in, and an update brings its own copy, so it has
    // no say in which builds an update may reach. Left in, every new set of
    // notes would be a new runtime version.
    "ExpoConfigExtraSection",
  ],
  extraSources: NATIVE_CONFIG_KEYS.map((key) => ({
    type: "contents",
    id: `packageJson:${key}`,
    contents: JSON.stringify(pkg[key] ?? null),
    reasons: ["nativeLibraryConfig"],
  })),
};
