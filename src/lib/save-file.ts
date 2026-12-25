import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { isNative } from "./native";

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Hand a generated file to the user. `data` is a Blob or a data URL.
 * Web: browser download. Native: write to the app cache and open the system
 * share sheet (Files, Drive, WhatsApp...), since <a download> does nothing in a WebView.
 */
export async function saveFile(data: Blob | string, filename: string): Promise<void> {
  if (!isNative) {
    const url = typeof data === "string" ? data : URL.createObjectURL(data);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    if (typeof data !== "string") setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const dataUrl = typeof data === "string" ? data : await blobToDataUrl(data);
  const { uri } = await Filesystem.writeFile({
    path: filename,
    data: dataUrl.slice(dataUrl.indexOf(",") + 1),
    directory: Directory.Cache,
  });
  try { await Share.share({ title: filename, files: [uri] }); } catch { /* user closed the sheet */ }
}

/** Share text (+ optional url). Returns false when no share UI exists so the caller can fall back to the clipboard. */
export async function shareText(title: string, text: string, url?: string): Promise<boolean> {
  if (isNative) {
    try { await Share.share({ title, text, url, dialogTitle: title }); } catch { /* user closed the sheet */ }
    return true;
  }
  if (!navigator.share) return false;
  try { await navigator.share({ title, text, url }); } catch { /* cancelled */ }
  return true;
}
