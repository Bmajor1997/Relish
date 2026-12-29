const { withAppBuildGradle } = require("@expo/config-plugins");
module.exports = function with_crash_symbols(config) {
  return withAppBuildGradle(config, (mod) => {
    const setting = "android.buildTypes.release.ndk.debugSymbolLevel = 'FULL'";
    if (!mod.modResults.contents.includes(setting)) mod.modResults.contents += "\n" + setting + "\n";
    return mod;
  });
};
