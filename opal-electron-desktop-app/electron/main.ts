import { app, BrowserWindow, desktopCapturer, ipcMain, shell, globalShortcut, Tray, Menu, nativeImage } from "electron";
import { fileURLToPath } from "node:url";
import path from "node:path";

// Suppress noisy Chromium console/terminal warnings & SSL handshake failures
app.commandLine.appendSwitch("ignore-certificate-errors");
app.commandLine.appendSwitch("allow-insecure-localhost", "true");
app.commandLine.appendSwitch("log-level", "3");
app.commandLine.appendSwitch("disable-logging");
app.commandLine.appendSwitch("disable-gpu-sandbox");
app.commandLine.appendSwitch("disable-software-rasterizer");
app.commandLine.appendSwitch(
  "disable-features",
  "AutofillServerCommunication,CalculateNativeWinOcclusion,CertificateTransparencyComponentUpdater,MediaRouter,OptimizationHints"
);

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The built directory structure
// ├─┬─┬ dist
// │ │ └── index.html
// │ ├─┬ dist-electron
// │ │ ├── main.js
// │ │ └── preload.mjs
process.env.APP_ROOT = path.join(__dirname, "..");

export const VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
export const MAIN_DIST = path.join(process.env.APP_ROOT, "dist-electron");
export const RENDERER_DIST = path.join(process.env.APP_ROOT, "dist");

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, "public")
  : RENDERER_DIST;

let win: BrowserWindow | null = null;
let studio: BrowserWindow | null = null;
let floatingWebCam: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

function createWindow() {
  win = new BrowserWindow({
    width: 500,
    height: 600,
    minHeight: 600,
    minWidth: 300,
    hasShadow: false,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    focusable: true,
    icon: path.join(process.env.VITE_PUBLIC, "opal-logo.svg"),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      devTools: true,
      preload: path.join(__dirname, "preload.mjs"),
    },
  });

  studio = new BrowserWindow({
    width: 400,
    height: 120,
    minHeight: 70,
    minWidth: 300,
    maxWidth: 400,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    focusable: false,
    icon: path.join(process.env.VITE_PUBLIC, "electron-vite.svg"),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      devTools: true,
      preload: path.join(__dirname, "preload.mjs"),
    },
  });

  floatingWebCam = new BrowserWindow({
    width: 200,
    height: 200,
    minHeight: 100,
    maxHeight: 500,
    minWidth: 100,
    maxWidth: 500,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    focusable: false,
    icon: path.join(process.env.VITE_PUBLIC, "electron-vite.svg"),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      devTools: true,
      preload: path.join(__dirname, "preload.mjs"),
    },
  });

  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setAlwaysOnTop(true, "screen-saver", 1);

  // Minimize to tray on close instead of exiting
  win.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win?.hide();
      return false;
    }
  });

  studio.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  studio.setAlwaysOnTop(true, "screen-saver", 1);
  floatingWebCam.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  floatingWebCam.setAlwaysOnTop(true, "screen-saver", 1);

  // Test active push message to Renderer-process.
  win.webContents.on("did-finish-load", () => {
    win?.webContents.send("main-process-message", new Date().toLocaleString());
  });

  studio.webContents.on("did-finish-load", () => {
    studio?.webContents.send(
      "main-process-message",
      new Date().toLocaleString()
    );
  });

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL);
    const baseUrl =
      (import.meta.env && import.meta.env.VITE_APP_URL) ||
      (VITE_DEV_SERVER_URL.endsWith("/")
        ? VITE_DEV_SERVER_URL.slice(0, -1)
        : VITE_DEV_SERVER_URL);
    studio.loadURL(`${baseUrl}/studio.html`);
    floatingWebCam.loadURL(`${baseUrl}/webcam.html`);
  } else {
    win.loadURL(`file://${path.join(RENDERER_DIST, "index.html")}`);
    studio.loadURL(`file://${path.join(RENDERER_DIST, "studio.html")}`);
    floatingWebCam.loadURL(`file://${path.join(RENDERER_DIST, "webcam.html")}`);
  }
}

// Quit when all windows are closed, except on macOS or if running in tray.
app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && isQuitting) {
    app.quit();
    win = null;
    studio = null;
    floatingWebCam = null;
  }
});

ipcMain.on("closeApp", () => {
  if (!isQuitting) {
    win?.hide();
  } else {
    if (process.platform !== "darwin") {
      app.quit();
      win = null;
      studio = null;
      floatingWebCam = null;
    }
  }
});

function createTray() {
  if (tray) return;

  const iconPath = path.join(process.env.VITE_PUBLIC, "opal-logo.svg");
  let icon = nativeImage.createFromPath(iconPath);
  if (!icon.isEmpty()) {
    icon = icon.resize({ width: 16, height: 16 });
  }

  tray = new Tray(icon);
  tray.setToolTip("Opal - Screen Recorder & Studio");

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Start Quick Screen Recording",
      click: () => {
        console.log("⚡ Tray Menu: Triggering Quick Screen Recording");
        if (studio) {
          if (!studio.isVisible()) studio.show();
          studio.webContents.send("hotkey-toggle-recording");
        }
      },
    },
    {
      label: "Open Settings",
      click: () => {
        console.log("⚙️ Tray Menu: Opening Settings / Main Window");
        if (win) {
          if (win.isMinimized()) win.restore();
          win.show();
          win.focus();
        }
      },
    },
    {
      label: "My Videos Library",
      click: async () => {
        console.log("📁 Tray Menu: Opening Videos Library");
        const libraryUrl = "http://localhost:3000/dashboard";
        await shell.openExternal(libraryUrl);
      },
    },
    { type: "separator" },
    {
      label: "Quit Opal",
      click: () => {
        console.log("🛑 Tray Menu: Quitting Opal cleanly");
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);

  tray.on("click", () => {
    if (win) {
      if (win.isVisible() && !win.isMinimized()) {
        win.hide();
      } else {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
      }
    }
  });

  tray.on("double-click", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });
}

// Suppress SSL certificate errors for localhost and dev endpoints
app.on("certificate-error", (event, _webContents, _url, _error, _certificate, callback) => {
  event.preventDefault();
  callback(true);
});

ipcMain.handle("getSources", async () => {
  const data = await desktopCapturer.getSources({
    thumbnailSize: { height: 100, width: 150 },
    fetchWindowIcons: true,
    types: ["window", "screen"],
  });
  return data;
});

let lastMediaSources: any = null;

ipcMain.on("media-sources", (_event, payload) => {
  lastMediaSources = payload;
  console.log("Transmitting media sources to studio:", payload);
  studio?.webContents.send("profile-received", payload);
});

ipcMain.on("request-sources", () => {
  if (lastMediaSources) {
    console.log("Re-transmitting cached media sources to studio:", lastMediaSources);
    studio?.webContents.send("profile-received", lastMediaSources);
  }
});

ipcMain.on("resize-studio", (event, payload) => {
  console.log(event);
  if (payload.shrink) {
    studio?.setSize(400, 100);
  }
  if (!payload.shrink) {
    studio?.setSize(400, 250);
  }
});

ipcMain.on("hide-plugin", (event, payload) => {
  console.log(event);
  win?.webContents.send("hide-plugin", payload);
});

ipcMain.on("hide-webcam", () => {
  floatingWebCam?.webContents.send("stop-camera");
  floatingWebCam?.hide();
  studio?.webContents.send("camera-state", { active: false });
  win?.webContents.send("camera-state", { active: false });
});

ipcMain.on("show-webcam", () => {
  floatingWebCam?.show();
  floatingWebCam?.webContents.send("start-camera");
  studio?.webContents.send("camera-state", { active: true });
  win?.webContents.send("camera-state", { active: true });
});

ipcMain.on("toggle-webcam", () => {
  if (floatingWebCam?.isVisible()) {
    floatingWebCam.webContents.send("stop-camera");
    floatingWebCam.hide();
    studio?.webContents.send("camera-state", { active: false });
    win?.webContents.send("camera-state", { active: false });
  } else {
    floatingWebCam?.show();
    floatingWebCam?.webContents.send("start-camera");
    studio?.webContents.send("camera-state", { active: true });
    win?.webContents.send("camera-state", { active: true });
  }
});

ipcMain.handle("get-camera-state", () => {
  return floatingWebCam?.isVisible() ?? false;
});

ipcMain.handle("open-external-url", async (_event, targetUrl: string) => {
  if (targetUrl && typeof targetUrl === "string" && (targetUrl.startsWith("http://") || targetUrl.startsWith("https://"))) {
    console.log("🌐 Opening external URL in default browser:", targetUrl);
    await shell.openExternal(targetUrl);
    return true;
  }
  return false;
});

ipcMain.on("resize-webcam", (_event, payload: { width: number; height: number }) => {
  if (floatingWebCam && payload?.width && payload?.height) {
    console.log(`📐 Resizing floating webcam to ${payload.width}x${payload.height}`);
    floatingWebCam.setSize(Math.round(payload.width), Math.round(payload.height));
  }
});

ipcMain.on("update-webcam-settings", (_event, settings: any) => {
  floatingWebCam?.webContents.send("webcam-settings-updated", settings);
  win?.webContents.send("webcam-settings-updated", settings);
});

function registerGlobalShortcuts() {
  // 1. Start / Stop Recording (Ctrl + Shift + R / Cmd + Shift + R)
  globalShortcut.register("CommandOrControl+Shift+R", () => {
    console.log("⌨️ Global hotkey: Toggle Recording (Ctrl+Shift+R)");
    studio?.webContents.send("hotkey-toggle-recording");
  });

  // 2. Pause / Resume Recording (Ctrl + Shift + P / Cmd + Shift + P)
  globalShortcut.register("CommandOrControl+Shift+P", () => {
    console.log("⌨️ Global hotkey: Toggle Pause (Ctrl+Shift+P)");
    studio?.webContents.send("hotkey-toggle-pause");
  });

  // 3. Toggle Camera Bubble (Ctrl + Shift + C / Cmd + Shift + C)
  globalShortcut.register("CommandOrControl+Shift+C", () => {
    console.log("⌨️ Global hotkey: Toggle Camera (Ctrl+Shift+C)");
    if (floatingWebCam?.isVisible()) {
      floatingWebCam.webContents.send("stop-camera");
      floatingWebCam.hide();
      studio?.webContents.send("camera-state", { active: false });
      win?.webContents.send("camera-state", { active: false });
    } else {
      floatingWebCam?.show();
      floatingWebCam?.webContents.send("start-camera");
      studio?.webContents.send("camera-state", { active: true });
      win?.webContents.send("camera-state", { active: true });
    }
  });

  // 4. Mute / Unmute Microphone (Ctrl + Shift + M / Cmd + Shift + M)
  globalShortcut.register("CommandOrControl+Shift+M", () => {
    console.log("⌨️ Global hotkey: Toggle Microphone Mute (Ctrl+Shift+M)");
    studio?.webContents.send("hotkey-toggle-mute");
  });
}

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  if (tray) {
    tray.destroy();
    tray = null;
  }
});

app.whenReady().then(() => {
  createWindow();
  createTray();
  registerGlobalShortcuts();
});
