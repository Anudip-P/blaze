const fs = require('node:fs/promises');
const path = require('node:path');
const { createRequire } = require('node:module');

function loadResedit() {
  const desktopReq = createRequire(path.resolve(__dirname, '..', 'package.json'));
  const ebEntry = desktopReq.resolve('electron-builder');
  const ebReq = createRequire(ebEntry);
  const ablEntry = ebReq.resolve('app-builder-lib');
  const ablReq = createRequire(ablEntry);
  return ablReq('resedit');
}

function parseVersionParts(raw) {
  const nums = String(raw || '0.0.0')
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => Math.max(0, Math.min(65535, Number.parseInt(n, 10) || 0)));
  return [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0, nums[3] ?? 0];
}

/**
 * Stamps the Windows executable icon and version metadata in pure JS using `resedit`.
 * This allows `win.signAndEditExecutable: false` in electron-builder.yml so builds never
 * download/extract `winCodeSign` (whose macOS symlinks require Windows Administrator
 * privileges or Developer Mode to unpack via 7za.exe).
 */
async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const appInfo = context.packager.appInfo;
  const exeName = `${appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const iconPath = path.resolve(__dirname, '..', 'build', 'icon.ico');

  const { NtExecutable, NtExecutableResource, Data, Resource } = loadResedit();

  const exeBuf = await fs.readFile(exePath);
  const exe = NtExecutable.from(exeBuf, { ignoreCert: true });
  const res = NtExecutableResource.from(exe);

  // Replace embedded application icon
  try {
    const icoBuf = await fs.readFile(iconPath);
    const iconFile = Data.IconFile.from(icoBuf);
    const existingGroups = Resource.IconGroupEntry.fromEntries(res.entries);
    const groupId = existingGroups[0]?.id ?? 1;
    const lang = existingGroups[0]?.lang ?? 1033;
    Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      groupId,
      lang,
      iconFile.icons.map((item) => item.data)
    );
  } catch (err) {
    console.warn(`[afterPack] Skipping icon embed (${err instanceof Error ? err.message : String(err)})`);
  }

  // Update PE version metadata so Task Manager and Properties show Blaze instead of Electron
  const versionInfos = Resource.VersionInfo.fromEntries(res.entries);
  const vi = versionInfos[0] ?? Resource.VersionInfo.createEmpty();
  const [major, minor, patch, rev] = parseVersionParts(appInfo.version);
  const langs = vi.getAllLanguagesForStringValues();
  const primaryLang = langs[0] ?? { lang: 1033, codepage: 1200 };

  vi.setFileVersion(major, minor, patch, rev, primaryLang.lang);
  vi.setProductVersion(major, minor, patch, rev, primaryLang.lang);
  vi.setStringValues(primaryLang, {
    ProductName: appInfo.productName,
    FileDescription: appInfo.description || appInfo.productName,
    InternalName: appInfo.productFilename,
    OriginalFilename: exeName,
    CompanyName: appInfo.companyName || appInfo.productName,
    LegalCopyright: appInfo.copyright || '',
  });
  vi.outputToResourceEntries(res.entries);

  res.outputResource(exe);
  await fs.writeFile(exePath, Buffer.from(exe.generate()));
}

module.exports = afterPack;
