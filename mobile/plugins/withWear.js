const { withProjectBuildGradle, withSettingsGradle } = require('expo/config-plugins');

const INCLUDE = "include ':wear'\nproject(':wear').projectDir = new File(rootDir, '../wear')";
const KOTLIN = "classpath(kotlinVersion ? \"org.jetbrains.kotlin:kotlin-gradle-plugin:$kotlinVersion\" : 'org.jetbrains.kotlin:kotlin-gradle-plugin')";
const COMPOSE = "classpath(\"org.jetbrains.kotlin:compose-compiler-gradle-plugin:${kotlinVersion ?: expoLibs.versions.kotlin.get()}\")";

function includeWear(settings) {
  return settings.includes(INCLUDE) ? settings : `${settings.trimEnd()}\n${INCLUDE}\n`;
}

function addCompose(build) {
  if (build.includes(COMPOSE)) return build;
  if (!build.includes(KOTLIN)) throw new Error('withWear: the Kotlin classpath of android/build.gradle changed');
  return build.replace(KOTLIN, `${KOTLIN}\n    ${COMPOSE}`);
}

function withWear(config) {
  const settings = withSettingsGradle(config, made => {
    made.modResults.contents = includeWear(made.modResults.contents);
    return made;
  });
  return withProjectBuildGradle(settings, made => {
    made.modResults.contents = addCompose(made.modResults.contents);
    return made;
  });
}

module.exports = withWear;
module.exports.includeWear = includeWear;
module.exports.addCompose = addCompose;
