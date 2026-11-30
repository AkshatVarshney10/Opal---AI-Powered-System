/* eslint-disable @typescript-eslint/ban-ts-comment */
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import axios from "axios";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const rawHostUrl = import.meta.env.VITE_HOST_URL || "http://localhost:3000/api";
const normalizedHostUrl = rawHostUrl.endsWith("/")
  ? rawHostUrl.slice(0, -1)
  : rawHostUrl;

const httpsClient = axios.create({
  baseURL: normalizedHostUrl,
  timeout: 8000,
});

//@ts-ignore
export const onCloseApp = () => window.ipcRenderer.send("closeApp");

export const fetchUserProfile = async (clerkId: string) => {
  const response = await httpsClient.get(`/auth/${clerkId}`, {
    headers: {
      "Content-Type": "application/json",
    },
  });
  return response.data;
};

export const getMediaSources = async () => {
  //@ts-ignore
  const displays = await window.ipcRenderer.invoke("getSources");
  const enumerateDevices = await navigator.mediaDevices.enumerateDevices();
  const audioInput = enumerateDevices.filter(
    (device) => device.kind === "audioinput"
  );
  return { displays, audio: audioInput };
};

export const updateStudioSettings = async (
  id: string,
  screen: string,
  audio: string,
  preset: "HD" | "SD"
) => {
  const response = await httpsClient.post(
    `/studio/${id}`,
    {
      screen,
      audio,
      preset,
    },
    {
      headers: {
        "Content-Type": "application/json",
      },
    }
  );
  return response.data;
};

export const hidePluginWindow = (state: boolean) => {
  //@ts-ignore
  window.ipcRenderer.send("hide-plugin", { state });
};

export const videoRecordingTime = (ms: number) => {
  const second = Math.floor((ms / 1000) % 60)
    .toString()
    .padStart(2, "0");
  const minute = Math.floor((ms / (1000 * 60)) % 60)
    .toString()
    .padStart(2, "0");
  const hour = Math.floor(ms / (1000 * 60 * 60))
    .toString()
    .padStart(2, "0");

  return { length: `${hour}:${minute}:${second}`, minute };
};

export const resizeStudio = (shrink: boolean) => {
  //@ts-ignore
  window.ipcRenderer.send("resize-studio", { shrink });
};
