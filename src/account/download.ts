import { isNativeAndroid, saveNativeFile } from '../platform';

/** Saves text as a file through a temporary link (works offline, no new window). */
export function saveFile(name: string, text: string, type = 'text/plain'): void {
  // The Android app has no downloads of its own: the phone asks where to keep the file.
  if (isNativeAndroid()) return void saveNativeFile({ name, text, type });
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
