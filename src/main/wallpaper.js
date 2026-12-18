const fs = require('fs');
const { execFile } = require('child_process');
const { pathToFileURL } = require('url');

function queryRegistryValue(keyPath, valueName) {
  return new Promise((resolve) => {
    execFile(
      'reg.exe',
      ['query', keyPath, '/v', valueName],
      { windowsHide: true, timeout: 3000 },
      (err, stdout) => {
        if (err || !stdout) return resolve(null);
        const lines = stdout.split(/\r?\n/);
        for (const line of lines) {
          const match = line.match(/^\s*\S+\s+REG_\S+\s+(.*)$/);
          if (match) {
            return resolve(match[1].trim());
          }
        }
        resolve(null);
      }
    );
  });
}

function decodeTranscodedImageCache(hexStr) {
  if (!hexStr || typeof hexStr !== 'string') return null;
  try {
    const clean = hexStr.replace(/\s+/g, '');
    const buf = Buffer.from(clean, 'hex');
    if (buf.length < 28) return null;
    // TranscodedImageCache header is 24 bytes followed by UTF-16LE null-terminated path
    const slice = buf.subarray(24);
    const decoded = slice.toString('utf16le');
    const nullIdx = decoded.indexOf('\0');
    const filePath = (nullIdx >= 0 ? decoded.slice(0, nullIdx) : decoded).trim();
    if (filePath && fs.existsSync(filePath)) return filePath;
  } catch {
    // ignore
  }
  return null;
}

function rgbStringToCss(rgbStr) {
  if (!rgbStr) return '#0f172a';
  const parts = rgbStr.trim().split(/\s+/).map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n) && n >= 0 && n <= 255)) {
    return `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`;
  }
  return '#0f172a';
}

async function getDesktopWallpaperInfo() {
  const [wallpaperRaw, styleRaw, tileRaw, bgColorRaw] = await Promise.all([
    queryRegistryValue('HKCU\\Control Panel\\Desktop', 'WallPaper'),
    queryRegistryValue('HKCU\\Control Panel\\Desktop', 'WallpaperStyle'),
    queryRegistryValue('HKCU\\Control Panel\\Desktop', 'TileWallpaper'),
    queryRegistryValue('HKCU\\Control Panel\\Colors', 'Background'),
  ]);

  let filePath = wallpaperRaw && fs.existsSync(wallpaperRaw) ? wallpaperRaw : null;
  if (!filePath) {
    const cacheHex = await queryRegistryValue('HKCU\\Control Panel\\Desktop', 'TranscodedImageCache');
    filePath = decodeTranscodedImageCache(cacheHex);
  }

  let mtimeMs = 0;
  let imageUrl = null;
  if (filePath) {
    try {
      const stat = fs.statSync(filePath);
      mtimeMs = Math.floor(stat.mtimeMs);
      imageUrl = `${pathToFileURL(filePath).href}?t=${mtimeMs}`;
    } catch {
      imageUrl = null;
    }
  }

  return {
    imageUrl,
    style: styleRaw || '10',
    tile: tileRaw === '1',
    backgroundColor: rgbStringToCss(bgColorRaw),
    mtimeMs,
  };
}

module.exports = {
  getDesktopWallpaperInfo,
};
