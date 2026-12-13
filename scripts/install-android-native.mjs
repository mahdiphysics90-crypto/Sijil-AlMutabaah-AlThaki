import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const versionName = String(pkg.version || '24.2.9');
const versionCode = 240209;

const androidJavaDir = path.join(root, 'android', 'app', 'src', 'main', 'java', 'com', 'smartschool', 'followup');
fs.mkdirSync(androidJavaDir, { recursive: true });

for (const filename of ['SmartSchoolPrintPlugin.java', 'MainActivity.java']) {
  const src = path.join(root, 'android-native', filename);
  const dst = path.join(androidJavaDir, filename);
  fs.copyFileSync(src, dst);
  console.log('Installed native Android source:', dst);
}

const gradlePath = path.join(root, 'android', 'app', 'build.gradle');
if (fs.existsSync(gradlePath)) {
  let gradle = fs.readFileSync(gradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);
  fs.writeFileSync(gradlePath, gradle, 'utf8');
  console.log(`Updated build.gradle -> versionCode ${versionCode}, versionName "${versionName}"`);
}
