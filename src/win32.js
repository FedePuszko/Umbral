'use strict';
// Acceso a las ventanas de Windows. En otros sistemas no hace nada.
const path = require('path');

function create() {
  if (process.platform !== 'win32') {
    return { foreground: () => null, minimize() {}, restore() {} };
  }
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const kernel32 = koffi.load('kernel32.dll');
  const GetForegroundWindow = user32.func('void * __stdcall GetForegroundWindow()');
  const GetPid = user32.func('uint32_t __stdcall GetWindowThreadProcessId(void *hWnd, _Out_ uint32_t *pid)');
  const ShowWindow = user32.func('bool __stdcall ShowWindow(void *hWnd, int nCmdShow)');
  const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(void *hWnd)');
  const OpenProcess = kernel32.func('void * __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)');
  const CloseHandle = kernel32.func('bool __stdcall CloseHandle(void *h)');
  const QueryName = kernel32.func(
    'bool __stdcall QueryFullProcessImageNameW(void *h, uint32_t flags, _Out_ uint16_t *name, _Inout_ uint32_t *size)');

  return {
    foreground() {
      const hwnd = GetForegroundWindow();
      if (!hwnd) return null;
      const pid = [0];
      GetPid(hwnd, pid);
      const proc = OpenProcess(0x1000 /* QUERY_LIMITED_INFORMATION */, false, pid[0]);
      if (!proc) return null;
      try {
        const buf = Buffer.alloc(2048);
        const size = [1024];
        if (!QueryName(proc, 0, buf, size)) return null;
        const full = buf.toString('utf16le', 0, size[0] * 2);
        return { hwnd, exe: path.win32.basename(full).toLowerCase() };
      } finally {
        CloseHandle(proc);
      }
    },
    minimize(hwnd) { ShowWindow(hwnd, 6); },
    restore(hwnd) { ShowWindow(hwnd, 9); SetForegroundWindow(hwnd); },
  };
}

module.exports = { create };
