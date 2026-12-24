import { execFileSync } from 'node:child_process';
import { createSign } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';

const NAMES = ['Octo App Store Push', 'Octo Activity App Store', 'Octo Watch App Store', 'Octo Watch Complications App Store'];
const FOLDERS = ['Library/MobileDevice/Provisioning Profiles', 'Library/Developer/Xcode/UserData/Provisioning Profiles'].map(path => `${homedir()}/${path}`);

const [output] = process.argv.slice(2);
const now = Math.floor(Date.now() / 1000);
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const unsigned = `${encode({ alg: 'ES256', kid: process.env.APP_STORE_CONNECT_API_KEY_ID, typ: 'JWT' })}.${encode({ iss: process.env.APP_STORE_CONNECT_API_ISSUER_ID, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' })}`;
const signature = createSign('SHA256').update(unsigned).sign({ key: readFileSync(process.env.ASC_KEY_PATH, 'utf8'), dsaEncoding: 'ieee-p1363' }).toString('base64url');
const response = await fetch('https://api.appstoreconnect.apple.com/v1/profiles?limit=200&fields[profiles]=name,uuid,profileState,profileContent', { headers: { Authorization: `Bearer ${unsigned}.${signature}` } });
if (!response.ok) throw new Error(`App Store Connect answered ${response.status} on the profiles`);
const { data } = await response.json();

FOLDERS.forEach(folder => mkdirSync(folder, { recursive: true }));
const profiles = {};
for (const name of NAMES) {
  const found = data.find(item => item.attributes.name === name && item.attributes.profileState === 'ACTIVE');
  if (!found) throw new Error(`No active profile called ${name}`);
  const { uuid, profileContent } = found.attributes;
  FOLDERS.forEach(folder => writeFileSync(`${folder}/${uuid}.mobileprovision`, Buffer.from(profileContent, 'base64')));
  const plist = execFileSync('security', ['cms', '-D', '-i', `${FOLDERS[0]}/${uuid}.mobileprovision`], { stdio: ['ignore', 'pipe', 'ignore'] });
  const id = execFileSync('plutil', ['-extract', 'Entitlements.application-identifier', 'raw', '-'], { input: plist }).toString().trim();
  profiles[id.slice(id.indexOf('.') + 1)] = name;
}
writeFileSync(output, JSON.stringify(profiles));
const team = JSON.parse(readFileSync('mobile/app.json', 'utf8')).expo.ios.appleTeamId;
writeFileSync(`${output}.plist`, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>export</string>
<key>teamID</key><string>${team}</string>
<key>signingStyle</key><string>manual</string>
<key>signingCertificate</key><string>Apple Distribution</string>
<key>manageAppVersionAndBuildNumber</key><false/>
<key>provisioningProfiles</key><dict>${Object.entries(profiles).map(([id, name]) => `<key>${id}</key><string>${name}</string>`).join('')}</dict>
</dict></plist>
`);
console.log(profiles);
