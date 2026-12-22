// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UPDATE_ACKNOWLEDGED_KEY, UPDATE_AVAILABLE_KEY, recordExtensionUpdate } from '../src/platform/extension-update';
import { UpdateNotice } from '../src/ui/UpdateNotice';

const version = '2.0.0';
const noticeTitle = '글부기가 업데이트됐어요';
let host: HTMLDivElement, root: Root, installedVersion: string;
let storage: Record<string, unknown>;
type StorageListener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;
const listeners = new Set<StorageListener>();
const write = vi.fn(async (items: Record<string, unknown>) => {
 const changes = Object.fromEntries(Object.entries(items).map(([key, newValue]) => [key, { oldValue: storage[key], newValue }]));
 Object.assign(storage, items);
 listeners.forEach(listener => listener(changes, 'local'));
});
const dialog = () => document.querySelector('[role="dialog"]');
const byText = (scope: ParentNode, text: string) => Array.from(scope.querySelectorAll('button')).find(button => button.textContent === text)!;
const render = (blocked = false, releaseVersion = version) => act(async () => root.render(<UpdateNotice key={releaseVersion} version={releaseVersion} blocked={blocked}/>));

beforeEach(() => {
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
 installedVersion = version;
 storage = {};
 write.mockClear();
 vi.stubGlobal('chrome', {
  runtime: { getManifest: () => ({ version: installedVersion }) },
  storage: {
   local: { get: async () => ({ ...storage }), set: write },
   onChanged: {
    addListener: (listener: StorageListener) => listeners.add(listener),
    removeListener: (listener: StorageListener) => listeners.delete(listener),
   },
  },
 });
 host = document.createElement('div');
 document.body.append(host);
 root = createRoot(host);
});
afterEach(async () => {
 await act(async () => root.unmount());
 host.remove();
 listeners.clear();
 vi.unstubAllGlobals();
});

it('records only a numerically newer installed extension version', async () => {
 await recordExtensionUpdate({ reason: 'install' });
 await recordExtensionUpdate({ reason: 'chrome_update' });
 await recordExtensionUpdate({ reason: 'update', previousVersion: version });
 await recordExtensionUpdate({ reason: 'update', previousVersion: '2.0' });
 await recordExtensionUpdate({ reason: 'update', previousVersion: '2.0.10' });
 expect(write).not.toHaveBeenCalled();
 await recordExtensionUpdate({ reason: 'update', previousVersion: '1.9.9' });
 expect(write).toHaveBeenCalledExactlyOnceWith({ [UPDATE_AVAILABLE_KEY]: version });
});

it('shows the full notes immediately, acknowledges the notice and leaves the footer entry available on reopening', async () => {
 await recordExtensionUpdate({ reason: 'update', previousVersion: '1.3.0' });
 await render();
 expect(dialog()?.getAttribute('aria-label')).toBe(noticeTitle);
 expect(dialog()?.textContent).toContain('Codex나 Claude Code');
 const groups = Array.from(dialog()!.querySelectorAll('.update-group'));
 expect(groups.map(group => group.querySelector('h3')?.textContent)).toEqual(['새 기능', '기능 개선', '버그 수정']);
 expect(groups[1].textContent).toContain('Claude 연결 상태 자동 확인');
 expect(groups[2].textContent).toContain('계정 전환 후 이전 블로그 글이 남던 문제');
 await act(async () => byText(dialog()!, '확인').click());
 expect(dialog()).toBeNull();
 expect(storage[UPDATE_ACKNOWLEDGED_KEY]).toBe(version);

 await act(async () => root.unmount());
 root = createRoot(host);
 await render();
 expect(dialog()).toBeNull();
 await act(async () => host.querySelector('button')!.click());
 expect(dialog()?.getAttribute('aria-label')).toBe('업데이트 내용');
 expect(dialog()?.textContent).toContain('Claude 연결 상태 자동 확인');
});

it('defers pending notices until the panel dialog is available and does not suppress the next version', async () => {
 await render(true);
 await act(async () => recordExtensionUpdate({ reason: 'update', previousVersion: '1.3.0' }));
 expect(dialog()).toBeNull();
 await render();
 expect(dialog()?.getAttribute('aria-label')).toBe(noticeTitle);
 await act(async () => byText(dialog()!, '확인').click());
 expect(dialog()).toBeNull();
 installedVersion = '2.0.1';
 await recordExtensionUpdate({ reason: 'update', previousVersion: version });
 await render(false, installedVersion);
 expect(dialog()?.getAttribute('aria-label')).toBe(noticeTitle);
 expect(dialog()?.textContent).toContain('v2.0.1');
 expect(dialog()?.textContent).toContain('업데이트 안내와 변경 내용 다시 보기');
});

it('keeps a notice visible in another panel only until the browser profile dismisses it', async () => {
 await render();
 expect(dialog()).toBeNull();
 await act(async () => recordExtensionUpdate({ reason: 'update', previousVersion: '1.3.0' }));
 expect(dialog()?.getAttribute('aria-label')).toBe(noticeTitle);
 await act(async () => write({ [UPDATE_ACKNOWLEDGED_KEY]: version }));
 expect(dialog()).toBeNull();
});
