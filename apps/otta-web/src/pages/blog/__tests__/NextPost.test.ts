import type { BlogPostData } from '@ottabase/ottablog';
import { describe, expect, it } from 'vitest';
import { nextPost } from '../NextPost';

const post = (id: string, contentType = 'blog') => ({ id, contentType }) as BlogPostData;
/** The newest first, as the API answers. */
const POSTS = [post('thought', 'blurb'), post('new'), post('note', 'blurb'), post('middle'), post('old')];

describe('nextPost', () => {
    it('goes on to the one before it in time, past the thoughts, which have no title', () => {
        expect(nextPost(POSTS, 'new')?.id).toBe('middle');
        expect(nextPost(POSTS, 'thought')?.id).toBe('new');
    });

    it('starts again at the newest from the last one, and from one that is not on the list', () => {
        expect(nextPost(POSTS, 'old')?.id).toBe('new');
        expect(nextPost(POSTS, 'long ago')?.id).toBe('new');
    });

    it('has nothing to offer on a blog with one post', () => {
        expect(nextPost([post('only')], 'only')).toBeUndefined();
        expect(nextPost([], 'only')).toBeUndefined();
    });
});
