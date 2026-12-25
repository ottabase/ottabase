import type { BlogPostData, BlurbRendererProps } from './blog-renderer-types';
import { BlurbText } from './BlurbText';
import { Crossposts } from './Crossposts';
import { Byline } from './pieces';

export interface BlurbCardProps {
    post: BlogPostData;
    props: BlurbRendererProps;
    tone?: 'editorial' | 'minimal';
}

/** Past this many characters a thought is read rather than looked at, and is set smaller. */
const LONG_THOUGHT = 240;

/**
 * A thought is not a short article, so it does not get an article's row.
 *
 * In a list, `editorial` makes it a slip of paper with one corner turned, and the corner turns further under the
 * pointer; `minimal` drops the slip and sets it in the plain text face between hairlines. On its own page there is no
 * box in either: the words are the page, set large.
 *
 * Both lead with the words and put the byline under them. A thought has no title, and anything above the text would
 * be standing in for one. Crossposts end the byline, split by direction: "originally on x.com" is a credit, "also
 * on …" points outward.
 */
export function BlurbCard({ post, props, tone = 'editorial' }: BlurbCardProps) {
    const text = post.blurbText ?? post.excerpt ?? '';
    const block = props.variant === 'detail' ? 'blog-thought' : 'blog-note';
    return (
        <div className={`${block}${tone === 'minimal' ? ` ${block}--minimal` : ''}`}>
            <BlurbText
                text={text}
                className={`${block}__words`}
                data-long={text.length > LONG_THOUGHT ? '' : undefined}
            />
            {(post.publishedAt || post.author?.name || post.crossposts?.length) && (
                <Byline post={post} props={props} compact={block === 'blog-note'}>
                    <Crossposts post={post} />
                </Byline>
            )}
        </div>
    );
}
