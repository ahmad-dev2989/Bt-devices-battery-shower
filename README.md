<div align="center">

<img src="assets/readme-banner.svg" alt="Liquid Glass Battery Banner" width="100%" />

<br />

![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011-0ea5e9?style=for-the-badge&logo=windows&logoColor=white)
![Runtime](https://img.shields.io/badge/Electron-45.8.1-22d3ee?style=for-the-badge&logo=electron&logoColor=white)
![Native Agent](https://img.shields.io/badge/Native-C%23%20SetupAPI%20%2B%20WinRT%20SMTC-8b5cf6?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-34d399?style=for-the-badge)

<br />

*A real-time, optically refracting **Liquid Glass** desktop widget that pins directly to your Windows home screen—showing your laptop charge, every connected Bluetooth device battery, and an optional rotating Spotify cover with live playback progress.*

<br />

### Live Liquid Glass Widget Preview

<img src="assets/readme-preview.png" alt="Liquid Glass Battery Widget Preview with Dummy Devices and Spotify Playback" width="88%" />

<sub><i>Mockup rendered with the app's actual <code>420px</code> rounded glass surface (<code>border-radius: 43px</code>), signed-distance-field <code>#lg-filter</code> edge refraction, device-matched icons, and Spotify Play row.</i></sub>

</div>

---

## Why Liquid Glass Battery?

<table>
<tr>
<td width="50%" valign="top">

### True Optical Liquid Glass
- Uses an SDF (Signed Distance Field) displacement map fed into SVG `<feImage>` + `<feDisplacementMap id="lg-filter">` combined with CSS `backdrop-filter`.
- Aligns your live Windows desktop wallpaper behind the glass card so curved `43px` rims bend background colors realistically.
- Specular inner edge highlights and subtle frost sheen keep white text and filled battery icons crisp over any wallpaper.

</td>
<td width="50%" valign="top">

### Real-Time Hardware & Media Telemetry
- **Laptop Power**: Live percentage, AC status, and charging bolt indicator via `GetSystemPowerStatus`.
- **Bluetooth Batteries**: Real-time levels for connected Bluetooth devices via Windows SetupAPI (`DEVPKEY_Bluetooth_BatteryLevel` & `DEVPKEY_Device_IsConnected`)—zero dummy values.
- **Spotify Play (Optional)**: Reads Windows SMTC directly for album cover art, track title, artist, and live progress with zero API keys.

</td>
</tr>
</table>

---

## Key Features

- **Dynamic Height Glass Card** — Expands and shrinks smoothly (`260ms` cubic-bezier) to match your connected Bluetooth devices and Spotify row:
  - **0 devices**: Compact top pill ending right where your laptop battery ends.
  - **1+ devices**: Wraps cleanly right below the active devices with zero wasted empty space.
- **Pinned to Your Home Screen** — Owned by the Windows desktop host (`Progman` / `WorkerW` via `GWLP_HWNDPARENT`) with a native restore watchdog, so **3-finger swipe down** or `Win + D` keeps the widget on your desktop instead of minimizing it.
- **Smart Device Icons** — Automatically detects device categories from Bluetooth service UUIDs and names (`headphones`, `earbuds`, `speaker`, `phone`, `mouse`, `keyboard`, `gamepad`, `watch`, or `bluetooth`).
- **Spotify Play Mini-Player** — Toggleable from Settings; displays a slowly rotating circular album cover on the left (pauses smoothly when paused) and a single thin progress line for elapsed vs. remaining playback.
- **Full Customization UI** — Accessible from the widget gear icon, right-click menu, or System Tray:
  - **6 Screen Positions**: `Top Left` (default), `Top Center`, `Top Right`, `Bottom Left`, `Bottom Center`, `Bottom Right`
  - **Independent Colors**: Color pickers & quick swatches for **Percentage Text** and **Battery Icon**
  - **Square Size Slider**: Scale cleanly from `70%` to `140%`
  - **Optics & Behavior**: Refraction strength (`0–48`), edge margin, Liquid Glass vs. Transparent backdrop, On Desktop vs. Always on Top, and Launch on Windows Startup.

---

## Optical Glass Specification

```css
.liquid-glass {
  width: 420px; /* scales dynamically with Square Size & device count */
  border-radius: 43px;
  background: rgba(255, 255, 255, 0);
  backdrop-filter: blur(0.5px) url(#lg-filter) blur(1px) saturate(1.5) brightness(1.1);
  -webkit-backdrop-filter: blur(8px) saturate(1.8) brightness(1.15) contrast(1.05);
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, 0.15),
    inset 1.5px 1.5px 0 rgba(255, 255, 255, 0.5),
    inset 0 0 12px rgba(255, 255, 255, 0.2),
    0 8px 32px rgba(0, 0, 0, 0.2);
}
```

---

## Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│  native/BatteryAgent.cs  ──▶  native/bin/BatteryAgent.exe            │
│  • GetSystemPowerStatus (Laptop %)                                   │
│  • SetupAPI (Bluetooth device battery + connection state)              │
│  • WinRT SMTC (Spotify track, cover art base64, live timeline)       │
│  • User32 Desktop Pinning (Progman/WorkerW owner + restore watchdog) │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ JSON stream over stdio (--watch)
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│  src/main/main.js + batteryService.js + wallpaper.js + settings.js   │
│  • Reads active Windows wallpaper & screen metrics                   │
│  • Manages dynamic window bounds, System Tray, and persisted config  │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ contextBridge IPC (src/main/preload.js)
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│  src/renderer/widget.* & settings.*                                  │
│  • Generates live SDF displacement map for #lg-filter                │
│  • Renders filled battery icons, rotating Spotify disc & Settings UI │
└──────────────────────────────────────────────────────────────────────┘
```

---

## Installation & Build

### Option 1 — Install Directly (Windows x64)
Run the pre-built NSIS installer located in `dist/`:

```text
dist/Liquid Glass Battery Setup 1.0.0.exe
```

On first launch, the widget opens in the **Top Left** corner of your desktop and sits in the System Tray for quick customization.

### Option 2 — Run or Build from Source

**Requirements:** Windows 10/11, Node.js (with npm), and .NET Framework 4.x (`csc.exe` built into Windows).

```powershell
# 1. Install dependencies
npm install

# 2. Compile native BatteryAgent.exe and launch in development
npm start

# 3. Build the installable Windows setup executable (.exe in dist/)
npm run build
```

---

## Project Structure

| Path | Purpose |
| :--- | :--- |
| [`native/BatteryAgent.cs`](native/BatteryAgent.cs) | Native Windows battery, Bluetooth SetupAPI, Spotify SMTC, and desktop-pinning agent |
| [`src/main/main.js`](src/main/main.js) | Electron lifecycle, dynamic height placement, tray menu, and IPC handlers |
| [`src/main/batteryService.js`](src/main/batteryService.js) | Spawns and communicates with `BatteryAgent.exe` |
| [`src/main/wallpaper.js`](src/main/wallpaper.js) | Reads current Windows desktop wallpaper path and display mode |
| [`src/main/settings.js`](src/main/settings.js) | Persists position, colors, scale, optics, and Spotify Play preferences |
| [`src/renderer/widget.html`](src/renderer/widget.html) | Liquid Glass widget markup & SVG `#lg-filter` pipeline |
| [`src/renderer/widget.css`](src/renderer/widget.css) | Liquid Glass styling, smooth height transitions, and Spotify disc animation |
| [`src/renderer/widget.js`](src/renderer/widget.js) | SDF refraction map generator, battery SVGs, and live Spotify progress bar |
| [`src/renderer/settings.html`](src/renderer/settings.html) | Customization window UI |
| [`scripts/build-agent.ps1`](scripts/build-agent.ps1) | Compiles `BatteryAgent.cs` into `native/bin/BatteryAgent.exe` |
| [`scripts/generate-icon.ps1`](scripts/generate-icon.ps1) | Generates `icon.ico` and tray assets from `assets/source-logo.png` |
