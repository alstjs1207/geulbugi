import type { Settings } from './types';
import { normalizeBlog, validatePost } from './security';

export const MAX_BLOGS = 5;
type BlogSettings = Pick<Settings, 'blogUrl' | 'blogUrls'>;

// Accept a short ID at registration; stored settings and backups remain URLs.
export function normalizeBlogRegistration(input: string): string {
 const value = input.trim();
 if (!value) throw new Error('블로그 아이디를 입력해 주세요.');
 return normalizeBlog(/^[a-z0-9_-]+$/i.test(value) ? 'https://blog.naver.com/' + value : value);
}

// Older v1 data stores only the selected address. Keep it as the first profile.
export function registeredBlogs(settings: BlogSettings): string[] {
 return settings.blogUrls ?? (settings.blogUrl ? [settings.blogUrl] : []);
}

export function validateBlogProfiles(selected: string, input: unknown): BlogSettings {
 const blogUrl = normalizeBlog(selected);
 if (input === undefined) return { blogUrl };
 if (!Array.isArray(input) || input.some(url => typeof url !== 'string' || !url.trim())) throw new Error('등록한 블로그 목록을 확인해 주세요.');
 const blogUrls = input.map(url => normalizeBlog(url));
 if (blogUrls.length > MAX_BLOGS) throw new Error(`블로그는 최대 ${MAX_BLOGS}개까지 등록할 수 있어요.`);
 if (new Set(blogUrls).size !== blogUrls.length) throw new Error('중복된 블로그 주소가 있어요.');
 if (blogUrl && !blogUrls.includes(blogUrl)) throw new Error('선택한 블로그가 등록 목록에 없어요.');
 return { blogUrl: blogUrl || blogUrls[0] || '', blogUrls };
}

export function addBlog(settings: Settings, input: string): Settings {
 const blogUrl = normalizeBlogRegistration(input);
 const blogUrls = registeredBlogs(settings);
 if (!blogUrls.includes(blogUrl) && blogUrls.length >= MAX_BLOGS) throw new Error(`블로그는 최대 ${MAX_BLOGS}개까지 등록할 수 있어요.`);
 return { ...settings, blogUrl, blogUrls: blogUrls.includes(blogUrl) ? [...blogUrls] : [...blogUrls, blogUrl] };
}

export function selectBlog(settings: Settings, input: string): Settings {
 const blogUrl = normalizeBlog(input);
 if (!blogUrl || !registeredBlogs(settings).includes(blogUrl)) throw new Error('등록한 블로그를 선택해 주세요.');
 return { ...settings, blogUrl };
}

export function removeBlog(settings: Settings, input: string): Settings {
 const removed = normalizeBlog(input), blogUrls = registeredBlogs(settings).filter(url => url !== removed);
 if (!removed || blogUrls.length === registeredBlogs(settings).length) throw new Error('삭제할 블로그가 등록되어 있지 않아요.');
 return { ...settings, blogUrls, blogUrl: settings.blogUrl === removed ? blogUrls[0] ?? '' : settings.blogUrl };
}

export function validateRegisteredPost(value: unknown, settings: Settings) {
 const post = validatePost(value), urls = registeredBlogs(settings);
 // Preserve the legacy ability to import a posts-only backup before setup.
 if (urls.length && !urls.includes('https://blog.naver.com/' + post.blogId)) throw new Error('등록한 내 블로그의 글만 가져올 수 있어요.');
 return post;
}
