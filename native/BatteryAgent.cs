using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Windows.Foundation;
using Windows.Media.Control;
using Windows.Storage.Streams;

namespace LiquidGlassBattery
{
    public static class Program
    {
        [StructLayout(LayoutKind.Sequential)]
        private struct SYSTEM_POWER_STATUS
        {
            public byte ACLineStatus;
            public byte BatteryFlag;
            public byte BatteryLifePercent;
            public byte SystemStatusFlag;
            public int BatteryLifeTime;
            public int BatteryFullLifeTime;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct SP_DEVINFO_DATA
        {
            public int cbSize;
            public Guid ClassGuid;
            public uint DevInst;
            public IntPtr Reserved;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct DEVPROPKEY
        {
            public Guid fmtid;
            public uint pid;
        }

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("kernel32.dll")]
        private static extern bool GetSystemPowerStatus(out SYSTEM_POWER_STATUS lpSystemPowerStatus);

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr SetupDiGetClassDevs(IntPtr ClassGuid, string Enumerator, IntPtr hwndParent, uint Flags);

        [DllImport("setupapi.dll", SetLastError = true)]
        private static extern bool SetupDiEnumDeviceInfo(IntPtr DeviceInfoSet, uint MemberIndex, ref SP_DEVINFO_DATA DeviceInfoData);

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool SetupDiGetDeviceInstanceId(IntPtr DeviceInfoSet, ref SP_DEVINFO_DATA DeviceInfoData, StringBuilder DeviceInstanceId, int DeviceInstanceIdSize, out int RequiredSize);

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool SetupDiGetDeviceProperty(IntPtr DeviceInfoSet, ref SP_DEVINFO_DATA DeviceInfoData, ref DEVPROPKEY PropertyKey, out uint PropertyType, byte[] PropertyBuffer, int PropertyBufferSize, out int RequiredSize, uint Flags);

        [DllImport("setupapi.dll", SetLastError = true)]
        private static extern bool SetupDiDestroyDeviceInfoList(IntPtr DeviceInfoSet);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindowEx(IntPtr hwndParent, IntPtr hwndChildAfter, string lpszClass, string lpszWindow);

        [DllImport("user32.dll")]
        private static extern bool IsWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW", SetLastError = true)]
        private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW", SetLastError = true)]
        private static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        private const int GWL_EXSTYLE = -20;
        private const int GWLP_HWNDPARENT = -8;
        private const long WS_EX_TOOLWINDOW = 0x00000080L;
        private const long WS_EX_APPWINDOW = 0x00040000L;
        private const int SW_SHOWNOACTIVATE = 4;
        private const int SW_RESTORE = 9;
        private static readonly IntPtr HWND_BOTTOM = new IntPtr(1);
        private const uint SWP_NOSIZE = 0x0001;
        private const uint SWP_NOMOVE = 0x0002;
        private const uint SWP_NOACTIVATE = 0x0010;
        private const uint SWP_FRAMECHANGED = 0x0020;

        private const uint DIGCF_ALLCLASSES = 0x00000004;

        private static DEVPROPKEY DEVPKEY_Bluetooth_BatteryLevel = new DEVPROPKEY { fmtid = new Guid("104EA319-6EE2-4701-BD47-8DDBF425BBE5"), pid = 2 };
        private static DEVPROPKEY DEVPKEY_Device_IsConnected = new DEVPROPKEY { fmtid = new Guid("83DA6326-97A6-4088-9453-A1923F573B29"), pid = 15 };
        private static DEVPROPKEY DEVPKEY_Device_FriendlyName = new DEVPROPKEY { fmtid = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), pid = 14 };
        private static DEVPROPKEY DEVPKEY_NAME = new DEVPROPKEY { fmtid = new Guid("B725F130-47EF-101A-A5F1-02608C9EEBAC"), pid = 10 };
        private static DEVPROPKEY DEVPKEY_Device_Class = new DEVPROPKEY { fmtid = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), pid = 7 };
        private static DEVPROPKEY DEVPKEY_Device_ContainerId = new DEVPROPKEY { fmtid = new Guid("8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C"), pid = 2 };

        private static readonly object PinLock = new object();
        private static IntPtr PinnedHwnd = IntPtr.Zero;
        private static string PinMode = "desktop";

        private static volatile bool SpotifyEnabled = false;
        private static GlobalSystemMediaTransportControlsSessionManager SmtcManager = null;
        private static string LastSpotifyTrackKey = "";
        private static string LastSpotifyCoverDataUrl = null;

        private sealed class DeviceBucket
        {
            public string Key;
            public string PrimaryName;
            public string FallbackName;
            public bool IsBluetooth;
            public bool IsConnected;
            public int? BatteryPercent;
            public bool HasPhoneService;
            public bool HasAudioService;
            public string DeviceClass = "";
        }

        private sealed class SpotifyState
        {
            public bool Active;
            public bool IsPlaying;
            public string TrackKey;
            public string Title;
            public string Artist;
            public double PositionSeconds;
            public double DurationSeconds;
            public string CoverDataUrl;
        }

        public static void Main(string[] args)
        {
            Console.OutputEncoding = Encoding.UTF8;
            bool watch = false;
            foreach (string arg in args)
            {
                if (string.Equals(arg, "--watch", StringComparison.OrdinalIgnoreCase))
                {
                    watch = true;
                }
                else if (string.Equals(arg, "--spotify", StringComparison.OrdinalIgnoreCase))
                {
                    SpotifyEnabled = true;
                }
            }

            if (!watch)
            {
                Console.WriteLine(BuildSnapshotJson());
                return;
            }

            var triggerEvent = new AutoResetEvent(false);
            bool running = true;

            var pinWatchdogThread = new Thread(() =>
            {
                while (running)
                {
                    try
                    {
                        EnsureDesktopPinState(false);
                    }
                    catch
                    {
                        // Ignore transient window errors
                    }
                    Thread.Sleep(150);
                }
            });
            pinWatchdogThread.IsBackground = true;
            pinWatchdogThread.Start();

            var stdinThread = new Thread(() =>
            {
                try
                {
                    string line;
                    while ((line = Console.ReadLine()) != null)
                    {
                        string trimmed = line.Trim();
                        if (trimmed.Equals("quit", StringComparison.OrdinalIgnoreCase))
                        {
                            running = false;
                            triggerEvent.Set();
                            break;
                        }
                        if (trimmed.StartsWith("spotify ", StringComparison.OrdinalIgnoreCase))
                        {
                            string flag = trimmed.Substring(8).Trim();
                            SpotifyEnabled = flag.Equals("on", StringComparison.OrdinalIgnoreCase) || flag.Equals("true", StringComparison.OrdinalIgnoreCase);
                            if (!SpotifyEnabled)
                            {
                                LastSpotifyTrackKey = "";
                                LastSpotifyCoverDataUrl = null;
                            }
                            triggerEvent.Set();
                            continue;
                        }
                        if (trimmed.StartsWith("pin ", StringComparison.OrdinalIgnoreCase))
                        {
                            string[] parts = trimmed.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
                            if (parts.Length >= 3)
                            {
                                long hwndVal;
                                if (long.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out hwndVal))
                                {
                                    lock (PinLock)
                                    {
                                        PinnedHwnd = new IntPtr(hwndVal);
                                        PinMode = parts[2].Equals("top", StringComparison.OrdinalIgnoreCase) ? "top" : "desktop";
                                    }
                                    EnsureDesktopPinState(true);
                                }
                            }
                            continue;
                        }
                        triggerEvent.Set();
                    }
                    running = false;
                    triggerEvent.Set();
                }
                catch
                {
                    running = false;
                    triggerEvent.Set();
                }
            });
            stdinThread.IsBackground = true;
            stdinThread.Start();

            while (running)
            {
                try
                {
                    Console.WriteLine(BuildSnapshotJson());
                    Console.Out.Flush();
                }
                catch
                {
                    // Ignore transient errors and continue polling
                }
                triggerEvent.WaitOne(SpotifyEnabled ? 1500 : 2500);
            }
        }

        private static T WaitOp<T>(IAsyncOperation<T> op, int timeoutMs = 1500)
        {
            using (var ev = new ManualResetEventSlim(false))
            {
                op.Completed = (o, s) => ev.Set();
                if (!ev.Wait(timeoutMs))
                {
                    throw new TimeoutException("WinRT async operation timed out");
                }
                return op.GetResults();
            }
        }

        private static SpotifyState ReadSpotifyState()
        {
            if (!SpotifyEnabled) return null;

            try
            {
                if (SmtcManager == null)
                {
                    SmtcManager = WaitOp(GlobalSystemMediaTransportControlsSessionManager.RequestAsync(), 2000);
                }

                var sessions = SmtcManager.GetSessions();
                GlobalSystemMediaTransportControlsSession spotifySession = null;
                foreach (var s in sessions)
                {
                    string appId = s.SourceAppUserModelId ?? "";
                    if (appId.IndexOf("Spotify", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        spotifySession = s;
                        break;
                    }
                }

                if (spotifySession == null)
                {
                    LastSpotifyTrackKey = "";
                    LastSpotifyCoverDataUrl = null;
                    return new SpotifyState { Active = false };
                }

                var pbInfo = spotifySession.GetPlaybackInfo();
                var tl = spotifySession.GetTimelineProperties();
                var props = WaitOp(spotifySession.TryGetMediaPropertiesAsync(), 1500);

                string title = props != null ? (props.Title ?? "").Trim() : "";
                string artist = props != null ? (props.Artist ?? "").Trim() : "";
                string album = props != null ? (props.AlbumTitle ?? "").Trim() : "";
                bool isPlaying = pbInfo != null && pbInfo.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;

                if (string.IsNullOrEmpty(title) && string.IsNullOrEmpty(artist))
                {
                    return new SpotifyState { Active = false };
                }

                double durationSec = Math.Max(0, (tl.EndTime - tl.StartTime).TotalSeconds);
                double posSec = Math.Max(0, (tl.Position - tl.StartTime).TotalSeconds);
                if (isPlaying && tl.LastUpdatedTime != DateTimeOffset.MinValue)
                {
                    double elapsedSinceUpdate = (DateTimeOffset.UtcNow - tl.LastUpdatedTime).TotalSeconds;
                    if (elapsedSinceUpdate > 0 && elapsedSinceUpdate < 3600)
                    {
                        posSec += elapsedSinceUpdate;
                    }
                }
                if (durationSec > 0 && posSec > durationSec)
                {
                    posSec = durationSec;
                }

                string trackKey = title + "|" + artist + "|" + album;
                if (!string.Equals(trackKey, LastSpotifyTrackKey, StringComparison.Ordinal))
                {
                    LastSpotifyTrackKey = trackKey;
                    LastSpotifyCoverDataUrl = null;
                    if (props != null && props.Thumbnail != null)
                    {
                        try
                        {
                            using (var stream = WaitOp(props.Thumbnail.OpenReadAsync(), 1500))
                            {
                                uint size = (uint)Math.Min(stream.Size, 2 * 1024 * 1024);
                                if (size > 0)
                                {
                                    var buf = new Windows.Storage.Streams.Buffer(size);
                                    var readOp = stream.ReadAsync(buf, size, InputStreamOptions.None);
                                    using (var ev = new ManualResetEventSlim(false))
                                    {
                                        readOp.Completed = (o, st) => ev.Set();
                                        ev.Wait(1500);
                                    }
                                    IBuffer resBuf = readOp.GetResults();
                                    byte[] bytes = new byte[resBuf.Length];
                                    DataReader.FromBuffer(resBuf).ReadBytes(bytes);
                                    string mime = string.IsNullOrWhiteSpace(stream.ContentType) ? "image/png" : stream.ContentType;
                                    LastSpotifyCoverDataUrl = "data:" + mime + ";base64," + Convert.ToBase64String(bytes);
                                }
                            }
                        }
                        catch
                        {
                            LastSpotifyCoverDataUrl = null;
                        }
                    }
                }

                return new SpotifyState
                {
                    Active = true,
                    IsPlaying = isPlaying,
                    TrackKey = trackKey,
                    Title = title,
                    Artist = artist,
                    PositionSeconds = Math.Round(posSec, 2),
                    DurationSeconds = Math.Round(durationSec, 2),
                    CoverDataUrl = LastSpotifyCoverDataUrl
                };
            }
            catch
            {
                SmtcManager = null;
                return new SpotifyState { Active = false };
            }
        }

        private static IntPtr FindDesktopHostWindow()
        {
            IntPtr found = IntPtr.Zero;
            EnumWindows((hWnd, lParam) =>
            {
                var sb = new StringBuilder(64);
                GetClassName(hWnd, sb, sb.Capacity);
                string cls = sb.ToString();
                if (cls == "Progman" || cls == "WorkerW")
                {
                    IntPtr defView = FindWindowEx(hWnd, IntPtr.Zero, "SHELLDLL_DefView", null);
                    if (defView != IntPtr.Zero)
                    {
                        found = hWnd;
                        return false;
                    }
                }
                return true;
            }, IntPtr.Zero);

            if (found != IntPtr.Zero) return found;
            return FindWindow("Progman", null);
        }

        private static void EnsureDesktopPinState(bool initialApply)
        {
            IntPtr hwnd;
            string mode;
            lock (PinLock)
            {
                hwnd = PinnedHwnd;
                mode = PinMode;
            }

            if (hwnd == IntPtr.Zero || !IsWindow(hwnd)) return;

            if (initialApply)
            {
                long exStyle = GetWindowLongPtr64(hwnd, GWL_EXSTYLE).ToInt64();
                long desiredEx = (exStyle | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW;
                if (desiredEx != exStyle)
                {
                    SetWindowLongPtr64(hwnd, GWL_EXSTYLE, new IntPtr(desiredEx));
                }
            }

            if (mode == "top")
            {
                if (initialApply)
                {
                    IntPtr curOwner = GetWindowLongPtr64(hwnd, GWLP_HWNDPARENT);
                    if (curOwner != IntPtr.Zero)
                    {
                        SetWindowLongPtr64(hwnd, GWLP_HWNDPARENT, IntPtr.Zero);
                    }
                }
                return;
            }

            IntPtr desktopHost = FindDesktopHostWindow();
            if (desktopHost != IntPtr.Zero)
            {
                IntPtr curOwner = GetWindowLongPtr64(hwnd, GWLP_HWNDPARENT);
                if (curOwner != desktopHost)
                {
                    SetWindowLongPtr64(hwnd, GWLP_HWNDPARENT, desktopHost);
                }
            }

            bool restored = false;
            if (IsIconic(hwnd))
            {
                ShowWindow(hwnd, SW_RESTORE);
                ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                restored = true;
            }
            else if (!IsWindowVisible(hwnd))
            {
                ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                restored = true;
            }

            if (initialApply || restored)
            {
                SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED);
            }
        }

        private static string GetStringProp(IntPtr hDevInfo, ref SP_DEVINFO_DATA devData, ref DEVPROPKEY key, byte[] buf)
        {
            uint pType;
            int reqSize;
            if (SetupDiGetDeviceProperty(hDevInfo, ref devData, ref key, out pType, buf, buf.Length, out reqSize, 0) && reqSize >= 2)
            {
                int charBytes = reqSize;
                if (charBytes >= 2 && buf[charBytes - 1] == 0 && buf[charBytes - 2] == 0)
                {
                    charBytes -= 2;
                }
                return Encoding.Unicode.GetString(buf, 0, Math.Max(0, charBytes)).Trim();
            }
            return null;
        }

        private static bool TryGetBoolProp(IntPtr hDevInfo, ref SP_DEVINFO_DATA devData, ref DEVPROPKEY key, byte[] buf, out bool value)
        {
            uint pType;
            int reqSize;
            if (SetupDiGetDeviceProperty(hDevInfo, ref devData, ref key, out pType, buf, buf.Length, out reqSize, 0) && reqSize >= 1)
            {
                value = buf[0] != 0;
                return true;
            }
            value = false;
            return false;
        }

        private static bool TryGetByteProp(IntPtr hDevInfo, ref SP_DEVINFO_DATA devData, ref DEVPROPKEY key, byte[] buf, out byte value)
        {
            uint pType;
            int reqSize;
            if (SetupDiGetDeviceProperty(hDevInfo, ref devData, ref key, out pType, buf, buf.Length, out reqSize, 0) && reqSize >= 1)
            {
                value = buf[0];
                return true;
            }
            value = 0;
            return false;
        }

        private static Guid GetGuidProp(IntPtr hDevInfo, ref SP_DEVINFO_DATA devData, ref DEVPROPKEY key, byte[] buf)
        {
            uint pType;
            int reqSize;
            if (SetupDiGetDeviceProperty(hDevInfo, ref devData, ref key, out pType, buf, buf.Length, out reqSize, 0) && reqSize == 16)
            {
                byte[] guidBytes = new byte[16];
                Array.Copy(buf, guidBytes, 16);
                return new Guid(guidBytes);
            }
            return Guid.Empty;
        }

        private static string CleanDeviceName(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return null;
            string name = raw.Trim();
            string[] suffixes = new[]
            {
                " Hands-Free AG Audio",
                " Hands-Free HF Audio",
                " Hands-Free AG",
                " Hands-Free HF",
                " Hands-Free",
                " Avrcp Transport",
                " Stereo",
                " Headset"
            };
            foreach (string s in suffixes)
            {
                if (name.EndsWith(s, StringComparison.OrdinalIgnoreCase) && name.Length > s.Length + 1)
                {
                    name = name.Substring(0, name.Length - s.Length).Trim();
                }
            }
            return name;
        }

        private static bool IsGenericBluetoothServiceName(string name)
        {
            if (string.IsNullOrWhiteSpace(name)) return true;
            string lower = name.ToLowerInvariant();
            return lower.Contains("generic attribute") ||
                   lower.Contains("generic access") ||
                   lower.Contains("device information service") ||
                   lower.Contains("microsoft bluetooth") ||
                   lower.Contains("bluetooth device (rfcomm") ||
                   lower.Contains("avrcp transport") ||
                   lower.Contains("object push") ||
                   lower.Contains("phonebook access") ||
                   lower.Contains("sim access") ||
                   lower.Contains("personal area network");
        }

        private static string DetectCategory(DeviceBucket b, string name)
        {
            string n = (name ?? "").ToLowerInvariant();
            string c = (b.DeviceClass ?? "").ToLowerInvariant();

            if (n.Contains("mouse") || c == "mouse") return "mouse";
            if (n.Contains("keyboard") || n.Contains("keychron") || n.Contains("k380") || c == "keyboard") return "keyboard";
            if (n.Contains("xbox") || n.Contains("dualsense") || n.Contains("dualshock") || n.Contains("controller") || n.Contains("gamepad")) return "gamepad";
            if (n.Contains("watch") || n.Contains("band") || n.Contains("garmin")) return "watch";

            if (b.HasPhoneService ||
                n.Contains("phone") || n.Contains("iphone") || n.Contains("galaxy") ||
                n.Contains("pixel") || n.Contains("tecno") || n.Contains("spark") ||
                n.Contains("redmi") || n.Contains("xiaomi") || n.Contains("oneplus") ||
                n.Contains("oppo") || n.Contains("vivo") || n.Contains("realme"))
            {
                return "phone";
            }

            if (n.Contains("speaker") || n.Contains("soundbar") || n.Contains("boom") || n.Contains("jbl") || n.Contains("flip"))
                return "speaker";

            if (n.Contains("bud") || n.Contains("pod") || n.Contains("tws") || n.Contains("dot"))
                return "earbuds";

            if (b.HasAudioService || c == "audioendpoint" || c == "media" ||
                n.Contains("head") || n.Contains("wave") || n.Contains("hammer") ||
                n.Contains("rover") || n.Contains("sony") || n.Contains("bose") ||
                n.Contains("beats") || n.Contains("pro"))
            {
                return "headphones";
            }

            return "bluetooth";
        }

        private static string BuildSnapshotJson()
        {
            SYSTEM_POWER_STATUS sps;
            GetSystemPowerStatus(out sps);

            bool hasLaptopBattery = sps.BatteryFlag != 128 && sps.BatteryLifePercent <= 100;
            int laptopPercent = hasLaptopBattery ? sps.BatteryLifePercent : -1;
            bool isPluggedIn = sps.ACLineStatus == 1;
            bool isCharging = (sps.BatteryFlag & 8) != 0;
            int lifeTimeSec = sps.BatteryLifeTime;

            var buckets = new Dictionary<string, DeviceBucket>(StringComparer.OrdinalIgnoreCase);

            IntPtr hDevInfo = SetupDiGetClassDevs(IntPtr.Zero, null, IntPtr.Zero, DIGCF_ALLCLASSES);
            if (hDevInfo != IntPtr.Zero && hDevInfo != new IntPtr(-1))
            {
                try
                {
                    var devData = new SP_DEVINFO_DATA();
                    devData.cbSize = Marshal.SizeOf(typeof(SP_DEVINFO_DATA));
                    byte[] buf = new byte[512];
                    StringBuilder instBuf = new StringBuilder(512);

                    for (uint i = 0; SetupDiEnumDeviceInfo(hDevInfo, i, ref devData); i++)
                    {
                        int reqSize;
                        instBuf.Clear();
                        if (!SetupDiGetDeviceInstanceId(hDevInfo, ref devData, instBuf, instBuf.Capacity, out reqSize))
                        {
                            continue;
                        }
                        string instanceId = instBuf.ToString();
                        string upperId = instanceId.ToUpperInvariant();

                        bool isBtNode =
                            upperId.StartsWith("BTHENUM\\") ||
                            upperId.StartsWith("BTHLE\\") ||
                            upperId.StartsWith("BTHLEDEVICE\\");

                        Guid containerId = GetGuidProp(hDevInfo, ref devData, ref DEVPKEY_Device_ContainerId, buf);
                        bool isHidNode = upperId.StartsWith("HID\\") && containerId != Guid.Empty;

                        if (!isBtNode && !isHidNode)
                        {
                            continue;
                        }

                        if (upperId.StartsWith("BTH\\MS_"))
                        {
                            continue;
                        }

                        string bucketKey = containerId != Guid.Empty ? containerId.ToString("D") : instanceId;
                        DeviceBucket bucket;
                        if (!buckets.TryGetValue(bucketKey, out bucket))
                        {
                            bucket = new DeviceBucket { Key = bucketKey };
                            buckets[bucketKey] = bucket;
                        }

                        if (isBtNode)
                        {
                            bucket.IsBluetooth = true;
                        }

                        if (upperId.Contains("00001105") || upperId.Contains("0000112F") || upperId.Contains("0000112D") || upperId.Contains("0000111F"))
                        {
                            bucket.HasPhoneService = true;
                        }
                        if (upperId.Contains("0000110B") || upperId.Contains("0000111E") || upperId.Contains("0000110E") || upperId.Contains("0000110C"))
                        {
                            bucket.HasAudioService = true;
                        }

                        bool connected;
                        if (TryGetBoolProp(hDevInfo, ref devData, ref DEVPKEY_Device_IsConnected, buf, out connected) && connected)
                        {
                            bucket.IsConnected = true;
                        }

                        byte batByte;
                        if (TryGetByteProp(hDevInfo, ref devData, ref DEVPKEY_Bluetooth_BatteryLevel, buf, out batByte) && batByte <= 100)
                        {
                            bucket.BatteryPercent = (int)batByte;
                        }

                        string friendly = GetStringProp(hDevInfo, ref devData, ref DEVPKEY_Device_FriendlyName, buf);
                        string devName = GetStringProp(hDevInfo, ref devData, ref DEVPKEY_NAME, buf);
                        string devClass = GetStringProp(hDevInfo, ref devData, ref DEVPKEY_Device_Class, buf);
                        if (!string.IsNullOrWhiteSpace(devClass))
                        {
                            bucket.DeviceClass = devClass;
                        }

                        string rawName = !string.IsNullOrWhiteSpace(friendly) ? friendly : devName;
                        if (!string.IsNullOrWhiteSpace(rawName) && !IsGenericBluetoothServiceName(rawName))
                        {
                            bool isRootDevice = upperId.StartsWith("BTHENUM\\DEV_") || upperId.StartsWith("BTHLE\\DEV_");
                            string cleaned = CleanDeviceName(rawName);
                            if (isRootDevice)
                            {
                                bucket.PrimaryName = cleaned;
                            }
                            else if (string.IsNullOrWhiteSpace(bucket.FallbackName))
                            {
                                bucket.FallbackName = cleaned;
                            }
                        }
                    }
                }
                finally
                {
                    SetupDiDestroyDeviceInfoList(hDevInfo);
                }
            }

            var connectedBtWithBattery = new List<DeviceBucket>();
            int connectedBtNoBatteryCount = 0;

            foreach (var b in buckets.Values)
            {
                if (!b.IsBluetooth || !b.IsConnected) continue;
                string displayName = !string.IsNullOrWhiteSpace(b.PrimaryName) ? b.PrimaryName : b.FallbackName;
                if (string.IsNullOrWhiteSpace(displayName)) continue;
                b.PrimaryName = displayName;

                if (b.BatteryPercent.HasValue)
                {
                    connectedBtWithBattery.Add(b);
                }
                else
                {
                    connectedBtNoBatteryCount++;
                }
            }

            connectedBtWithBattery.Sort((a, b) => string.Compare(a.PrimaryName, b.PrimaryName, StringComparison.OrdinalIgnoreCase));

            SpotifyState spotify = ReadSpotifyState();

            var sb = new StringBuilder();
            long ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            sb.Append("{");
            sb.Append("\"timestamp\":").Append(ts).Append(",");
            sb.Append("\"laptop\":{");
            sb.Append("\"name\":\"").Append(EscapeJson(Environment.MachineName)).Append("\",");
            sb.Append("\"hasBattery\":").Append(hasLaptopBattery ? "true" : "false").Append(",");
            sb.Append("\"percent\":").Append(laptopPercent).Append(",");
            sb.Append("\"isCharging\":").Append(isCharging ? "true" : "false").Append(",");
            sb.Append("\"isPluggedIn\":").Append(isPluggedIn ? "true" : "false").Append(",");
            sb.Append("\"lifeTimeSeconds\":").Append(lifeTimeSec);
            sb.Append("},");
            sb.Append("\"connectedNoBatteryCount\":").Append(connectedBtNoBatteryCount).Append(",");
            sb.Append("\"bluetooth\":[");
            for (int i = 0; i < connectedBtWithBattery.Count; i++)
            {
                var d = connectedBtWithBattery[i];
                string category = DetectCategory(d, d.PrimaryName);
                if (i > 0) sb.Append(",");
                sb.Append("{");
                sb.Append("\"id\":\"").Append(EscapeJson(d.Key)).Append("\",");
                sb.Append("\"name\":\"").Append(EscapeJson(d.PrimaryName)).Append("\",");
                sb.Append("\"percent\":").Append(d.BatteryPercent.Value.ToString(CultureInfo.InvariantCulture)).Append(",");
                sb.Append("\"isConnected\":true,");
                sb.Append("\"category\":\"").Append(EscapeJson(category)).Append("\"");
                sb.Append("}");
            }
            sb.Append("],");
            sb.Append("\"spotify\":");
            if (spotify == null || !spotify.Active)
            {
                sb.Append("null");
            }
            else
            {
                sb.Append("{");
                sb.Append("\"active\":true,");
                sb.Append("\"isPlaying\":").Append(spotify.IsPlaying ? "true" : "false").Append(",");
                sb.Append("\"trackKey\":\"").Append(EscapeJson(spotify.TrackKey)).Append("\",");
                sb.Append("\"title\":\"").Append(EscapeJson(spotify.Title)).Append("\",");
                sb.Append("\"artist\":\"").Append(EscapeJson(spotify.Artist)).Append("\",");
                sb.Append("\"positionSeconds\":").Append(spotify.PositionSeconds.ToString(CultureInfo.InvariantCulture)).Append(",");
                sb.Append("\"durationSeconds\":").Append(spotify.DurationSeconds.ToString(CultureInfo.InvariantCulture)).Append(",");
                sb.Append("\"coverDataUrl\":").Append(spotify.CoverDataUrl != null ? "\"" + EscapeJson(spotify.CoverDataUrl) + "\"" : "null");
                sb.Append("}");
            }
            sb.Append("}");
            return sb.ToString();
        }

        private static string EscapeJson(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            var sb = new StringBuilder(s.Length + 8);
            foreach (char ch in s)
            {
                switch (ch)
                {
                    case '\\': sb.Append("\\\\"); break;
                    case '"': sb.Append("\\\""); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (ch < 32)
                            sb.AppendFormat("\\u{0:X4}", (int)ch);
                        else
                            sb.Append(ch);
                        break;
                }
            }
            return sb.ToString();
        }
    }
}
