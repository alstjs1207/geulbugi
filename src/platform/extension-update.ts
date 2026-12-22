export const UPDATE_AVAILABLE_KEY = 'geulbugi:update-notice-version';
export const UPDATE_ACKNOWLEDGED_KEY = 'geulbugi:update-acknowledged-version';

export async function recordExtensionUpdate(details: chrome.runtime.InstalledDetails) {
 if (details.reason !== 'update' || !details.previousVersion) return;
 const version = chrome.runtime.getManifest().version;
 const current = version.split('.').map(Number);
 const previous = details.previousVersion.split('.').map(Number);
 for (let part = 0; part < Math.max(current.length, previous.length); part++) {
  const difference = (current[part] ?? 0) - (previous[part] ?? 0);
  if (difference === 0) continue;
  if (difference > 0) await chrome.storage.local.set({ [UPDATE_AVAILABLE_KEY]: version });
  return;
 }
}
