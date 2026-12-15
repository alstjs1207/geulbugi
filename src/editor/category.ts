import type { EditorCategory } from '../core/types';
import { normalizeCategoryNo } from '../core/blog-categories';
import { readNativeCategoryMetadata, writingBlogUrl } from '../core/native-category';

/** Read only the selected publish control. Null denotes present but ambiguous markup. */
export function readPublishCategory(doc:Document,input:string):EditorCategory|null|undefined {
 const blogUrl=writingBlogUrl(input);if(!blogUrl)return;
 const controls=[...doc.querySelectorAll<HTMLButtonElement>('[class*="layer_content_set_publish"] button[data-click-area="tpb*i.category"]')]
  .filter(node=>!node.closest('.se-component,.se-main-container,.se-components-wrap'));
 if(!controls.length)return;
 if(controls.length!==1)return null;
 const labels=controls[0].querySelectorAll('[data-testid^="categoryItemText_"]');
 if(labels.length!==1)return null;
 const match=labels[0].getAttribute('data-testid')?.match(/^categoryItemText_(0|[1-9]\d{0,8})$/u);
 if(!match)return null;
 const name=(labels[0].textContent??'').replace(/\s+/gu,' ').trim().slice(0,200);
 return {blogUrl,id:match[1],...(name?{name}:{})};
}

export function readEditorCategory(doc:Document,input:string,previous?:EditorCategory):EditorCategory|undefined {
 try {
  const blogUrl=writingBlogUrl(input);if(!blogUrl)return;
  const native=readNativeCategoryMetadata(doc,input);
  if(native)return native.phase==='ready'?native.category:undefined;
  const selected=readPublishCategory(doc,input);
  if(selected!==undefined)return selected??undefined;
  if(previous?.blogUrl===blogUrl)return previous;
  const ids=new URL(input).searchParams.getAll('categoryNo');
  if(ids.length===1)return {blogUrl,id:normalizeCategoryNo(ids[0])};
 } catch { /* Unknown markup/route means no category. */ }
}
