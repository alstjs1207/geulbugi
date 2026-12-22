// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultDatabase } from '../src/core/defaults';
import { mergeDatabase } from '../src/core/merge-database';
import type { Database, Post, Snapshot } from '../src/core/types';
import { editorRequest, loadBlogCategories, loadRecentBlog } from '../src/platform/bridge';
import { DemoEditor } from '../src/platform/demo';
import { STORAGE_KEY } from '../src/platform/storage';
import { App } from '../src/ui/App';

vi.mock('../src/platform/bridge', async original => ({
 ...await original<typeof import('../src/platform/bridge')>(),
 editorRequest: vi.fn(),
 loadRecentBlog: vi.fn(),
 loadBlogCategories: vi.fn(),
}));

const main = 'https://blog.naver.com/main_blog';
const sub = 'https://blog.naver.com/sub_blog';
const snapshot = new DemoEditor().snapshot();
const post = (blogUrl: string, title: string): Post => ({
 blogId: blogUrl.split('/').at(-1)!, postId: '123', url: blogUrl + '/123', title,
 tags: [], excerpt: '', publishedAt: '2026-12-20', collectedAt: '2026-12-20T00:00:00.000Z',
});
const recent = (blogUrl: string, title: string) => ({ blogUrl, posts: [{ ...post(blogUrl, title), publishedLabel: '' }] });
const entry = (url: string, sessionId: string, editable = true): Snapshot => ({ ...snapshot, url, sessionId, title: sessionId, editable });
let host: HTMLDivElement, root: Root, stored: Database;
let onMessage: (message: { type: string }) => void;
const activationListeners = new Set<(info: { windowId: number }) => void>();
const commit = vi.fn<(base: Database, next: Database) => Promise<{ ok: boolean }>>();
const selected = () => host.querySelector<HTMLSelectElement>('[aria-label="사용할 블로그"]')!;
const visible = () => host.querySelector('.panel-body')!.textContent;
const button = (text: string, parent: ParentNode = host) => Array.from(parent.querySelectorAll('button')).find(node => node.textContent === text)!;
const connect = (editor: Snapshot) => vi.mocked(editorRequest).mockResolvedValue({ ok: true, snapshot: editor });
async function openPosts() {
 await act(async () => root.render(<App/>));
 await act(async () => button('내 글', host.querySelector('[aria-label="편집 기능"]')!).click());
}
async function enter(editor: Snapshot, alreadyOpen = false) {
 connect(editor);
 await act(async () => {
  if (alreadyOpen) activationListeners.forEach(listener => listener({ windowId: 77 }));
  else onMessage({ type: 'PANEL_REFRESH' });
  await Promise.resolve();
  await vi.advanceTimersByTimeAsync(80);
 });
}
async function choose(url: string) {
 await act(async () => {
  selected().value = url;
  selected().dispatchEvent(new Event('change', { bubbles: true }));
 });
}

beforeEach(() => {
 vi.useFakeTimers();
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
 stored = defaultDatabase();
 stored.settings = { ...stored.settings, blogUrl: main, blogUrls: [main, sub] };
 stored.posts = [post(main, '본블로그 저장 글'), post(sub, '부블로그 저장 글')];
 commit.mockReset().mockImplementation(async (base, next) => {
  stored = mergeDatabase(stored, base, next);
  return { ok: true };
 });
 vi.mocked(loadRecentBlog).mockReset().mockImplementation(async blogUrl => {
  expect(blogUrl).toBe(stored.settings.blogUrl);
  return recent(blogUrl, blogUrl === main ? '본블로그 최근 글' : '부블로그 최근 글');
 });
 vi.mocked(loadBlogCategories).mockReset().mockImplementation(async blogUrl => {
  expect(blogUrl).toBe(stored.settings.blogUrl);
  return [{ id: '8', name: blogUrl === main ? '본블로그 분류' : '부블로그 분류', depth: 0 }];
 });
 vi.mocked(editorRequest).mockReset();
 connect(entry(main + '/postwrite', '본블로그 편집기'));
 vi.stubGlobal('chrome', {
  runtime: {
   id: 'follow-test', getURL: (path: string) => path,
   sendMessage: ({ type, base, next }: { type: string; base: Database; next: Database }) =>
    type === 'STORE_DATABASE_DIFF' ? commit(base, next) : Promise.resolve({ ok: false }),
   onMessage: { addListener: (listener: typeof onMessage) => { onMessage = listener; }, removeListener: vi.fn() },
  },
  windows: { getCurrent: async () => ({ id: 77 }) },
  tabs: { onActivated: {
   addListener: (listener: (info: { windowId: number }) => void) => activationListeners.add(listener),
   removeListener: (listener: (info: { windowId: number }) => void) => activationListeners.delete(listener),
  } },
  storage: {
   local: { get: async () => ({ [STORAGE_KEY]: structuredClone(stored) }) },
   onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
  },
 });
 host = document.createElement('div');
 document.body.append(host);
 root = createRoot(host);
});
afterEach(async () => {
 await act(async () => root.unmount());
 host.remove();
 activationListeners.clear();
 vi.unstubAllGlobals();
 vi.useRealTimers();
});

it('follows a new editor and switches back as soon as the original editor tab is activated', async () => {
 let resolveOldRecent!: (value: ReturnType<typeof recent>) => void;
 vi.mocked(loadRecentBlog).mockReturnValueOnce(new Promise(resolve => { resolveOldRecent = resolve; }));
 await openPosts();
 expect(selected().value).toBe(main);

 await enter(entry('https://blog.naver.com/PostWriteForm.naver?blogId=sub_blog', '부블로그 편집기'));
 expect(selected().value).toBe(sub);
 expect(visible()).toContain('부블로그 최근 글');
 expect(host.querySelector('[aria-label="내 글 카테고리"]')?.textContent).toContain('부블로그 분류');
 await act(async () => resolveOldRecent(recent(main, '늦게 도착한 본블로그 글')));
 expect(visible()).not.toContain('늦게 도착한 본블로그 글');
 await act(async () => button('저장한 글').click());
 expect(visible()).toContain('부블로그 저장 글');
 expect(visible()).not.toContain('본블로그 저장 글');

 await enter(entry(main + '/postwrite', '본블로그 편집기'), true);
 expect(selected().value).toBe(main);
 expect(visible()).toContain('본블로그 최근 글');
 expect(visible()).not.toContain('부블로그 최근 글');
 expect(host.querySelector('[aria-label="내 글 카테고리"]')?.textContent).toContain('본블로그 분류');
 expect(stored.posts).toEqual([post(main, '본블로그 저장 글'), post(sub, '부블로그 저장 글')]);
 expect(commit.mock.calls.map(([, next]) => next.settings.blogUrl)).toEqual([sub, main]);
});

it('uses the registered editor on initial connection and waits for the selection to save before lookup', async () => {
 let finishSave!: () => void;
 const persist = commit.getMockImplementation()!;
 commit.mockImplementationOnce(async (base, next) => {
  await new Promise<void>(resolve => { finishSave = resolve; });
  return persist(base, next);
 });
 connect(entry(sub + '/postwrite', '부블로그 편집기'));
 await openPosts();
 expect(selected().value).toBe(sub);
 expect(stored.settings.blogUrl).toBe(main);
 expect(loadRecentBlog).not.toHaveBeenCalled();
 expect(loadBlogCategories).not.toHaveBeenCalled();
 await act(async () => finishSave());
 expect(loadRecentBlog).toHaveBeenCalledExactlyOnceWith(sub);
 expect(loadBlogCategories).toHaveBeenCalledExactlyOnceWith(sub);
 expect(visible()).toContain('부블로그 최근 글');
});

it('follows the newest editor if the user returns while the prior selection is still saving', async () => {
 let finishSave!: () => void;
 const persist = commit.getMockImplementation()!;
 commit.mockImplementationOnce(async (base, next) => {
  await new Promise<void>(resolve => { finishSave = resolve; });
  return persist(base, next);
 });
 await openPosts();
 await enter(entry(sub + '/postwrite', '부블로그 편집기'));
 await enter(entry(main + '/postwrite', '본블로그 편집기'), true);
 expect(stored.settings.blogUrl).toBe(main);
 await act(async () => finishSave());
 expect(stored.settings.blogUrl).toBe(main);
 expect(selected().value).toBe(main);
 expect(loadRecentBlog).not.toHaveBeenCalledWith(sub);
 expect(visible()).toContain('본블로그 최근 글');
});

it('keeps a manual choice in the same editor and ignores unregistered or unconfirmed writing pages', async () => {
 await openPosts();
 await choose(sub);
 expect(stored.settings.blogUrl).toBe(sub);
 await enter(entry(main + '/postwrite', '본블로그 편집기'));
 expect(selected().value).toBe(sub);

 for (const editor of [
  entry('https://blog.naver.com/guest_blog/postwrite', '미등록 편집기'),
  entry(main + '/postwrite', '편집기 준비 중', false),
  entry(main + '/123', '공개 글'),
  entry(sub + '/postwrite?blogId=main_blog', '주소 불일치'),
  entry('https://blog.naver.com/PostWriteForm.naver?blogId=main_blog&blogId=sub_blog', '아이디 중복'),
 ]) {
  await enter(editor);
  expect(selected().value).toBe(sub);
 }
 expect(stored.settings.blogUrls).toEqual([main, sub]);
 expect(commit).toHaveBeenCalledTimes(1);

 await enter(entry(main + '/postwrite', '본블로그 새 편집기'));
 expect(selected().value).toBe(main);
});
