const { spawn } = require('node:child_process');

/**
 * Persistent Windows SendInput keystroke injector via PowerShell + C# user32.dll.
 * Avoids native C++ node-gyp compilation while keeping injection latency < 5ms.
 */
class WindowsKeyInjector {
  constructor() {
    this.proc = null;
    this.ready = false;
  }

  start() {
    if (this.proc || process.platform !== 'win32') return;

    const psScript = `
$ErrorActionPreference = "SilentlyContinue"
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class NativeKeyboard {
    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT {
        public uint type;
        public InputUnion U;
    }

    [StructLayout(LayoutKind.Explicit)]
    public struct InputUnion {
        [FieldOffset(0)] public KEYBDINPUT ki;
        [FieldOffset(0)] public MOUSEINPUT mi;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    const uint INPUT_KEYBOARD = 1;
    const uint KEYEVENTF_KEYUP = 0x0002;
    const uint KEYEVENTF_UNICODE = 0x0004;

    [DllImport("user32.dll", SetLastError = true)]
    static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    public static void SendUnicodeChar(char c) {
        INPUT[] inputs = new INPUT[2];
        inputs[0].type = INPUT_KEYBOARD;
        inputs[0].U.ki.wVk = 0;
        inputs[0].U.ki.wScan = (ushort)c;
        inputs[0].U.ki.dwFlags = KEYEVENTF_UNICODE;

        inputs[1].type = INPUT_KEYBOARD;
        inputs[1].U.ki.wVk = 0;
        inputs[1].U.ki.wScan = (ushort)c;
        inputs[1].U.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;

        SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void SendVirtualKey(ushort vk) {
        INPUT[] inputs = new INPUT[2];
        inputs[0].type = INPUT_KEYBOARD;
        inputs[0].U.ki.wVk = vk;
        inputs[0].U.ki.wScan = 0;
        inputs[0].U.ki.dwFlags = 0;

        inputs[1].type = INPUT_KEYBOARD;
        inputs[1].U.ki.wVk = vk;
        inputs[1].U.ki.wScan = 0;
        inputs[1].U.ki.dwFlags = KEYEVENTF_KEYUP;

        SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
    }
}
"@
[Console]::Out.WriteLine("READY")
[Console]::Out.Flush()
while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    if ($line -eq "EXIT") { break }
    if ($line.StartsWith("VK:")) {
        $vk = [uint16]$line.Substring(3)
        [NativeKeyboard]::SendVirtualKey($vk)
    } elseif ($line.StartsWith("CHAR:")) {
        $text = $line.Substring(5)
        foreach ($ch in $text.ToCharArray()) {
            [NativeKeyboard]::SendUnicodeChar($ch)
        }
    }
}
`;

    this.proc = spawn(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', psScript],
      {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      }
    );

    this.proc.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('READY')) {
        this.ready = true;
      }
    });

    this.proc.on('exit', () => {
      this.proc = null;
      this.ready = false;
    });
  }

  sendKey(payload) {
    if (process.platform !== 'win32') return false;
    if (!this.proc) this.start();
    if (!this.proc || !this.proc.stdin.writable) return false;

    const { action, text } = payload;
    if (action === 'backspace') {
      this.proc.stdin.write('VK:8\n'); // VK_BACK
      return true;
    }
    if (action === 'enter') {
      this.proc.stdin.write('VK:13\n'); // VK_RETURN
      return true;
    }
    if (action === 'space') {
      this.proc.stdin.write('VK:32\n'); // VK_SPACE
      return true;
    }
    if (typeof text === 'string' && text.length > 0) {
      // Strip newlines to keep line protocol intact
      const safe = text.replace(/[\r\n]/g, '');
      if (safe.length > 0) {
        this.proc.stdin.write(`CHAR:${safe}\n`);
        return true;
      }
    }
    return false;
  }

  stop() {
    if (this.proc) {
      try {
        this.proc.stdin.write('EXIT\n');
        this.proc.kill();
      } catch {
        // ignore cleanup error
      }
      this.proc = null;
      this.ready = false;
    }
  }
}

module.exports = { WindowsKeyInjector };
