/**
 * The comments demo: one conversation, as each kind of person sees it, over a list in this tab or over the real database.
 */
import { Conversation, ConversationView } from '@/components/comments';
import { useSession } from '@/lib/auth';
import { ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { CodeBlock } from '@ottabase/ui-code-highlight';
import { useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { useMemoryConversation, type Role } from './useMemoryConversation';

const TARGET = { type: 'demo', id: 'comments-demo-page' };

const WHAT_THEY_CAN_DO: Record<Role, string> = {
    reader: 'You are Linnaeus. React, reply, and edit or delete your own.',
    guest: 'You are signed out. Leave a comment, then come back as the moderator to let it in.',
    moderator: 'You are Florence. Decide on what is held back, right where it stands.',
};

const MODEL_CODE = `import { Comment } from '@ottabase/comments';

const comment = await Comment.create({
    body: 'Gerald. It looks like a Gerald.',
    targetType: 'post',
    targetId: post.id,
    userId: user.id,
});

await comment.toggleReaction('❤️', user.id);
await comment.hide();       // a moderator's call
await comment.softDelete(); // the text goes, the replies stay`;

function InThisTab({ role }: { role: Role }) {
    const { source, viewer } = useMemoryConversation(role);
    // A new person is a new reader: nothing they had open carries over
    return <ConversationView key={role} source={source} viewer={viewer} authorId="darwin" botCheck={false} />;
}

export function CommentsDemoPage() {
    const { user } = useSession();
    const [where, setWhere] = useState<'tab' | 'database'>('tab');
    const [role, setRole] = useState<Role>('reader');
    const inDatabase = where === 'database';

    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="A conversation under anything you have: a post, a product, a row. Replies, reactions, guests and moderation come with it." />

            <Stage
                title="Join in"
                description={
                    inDatabase
                        ? `This one is real. ${user ? 'You post as yourself.' : 'You post as a guest, and a moderator lets it in.'}`
                        : WHAT_THEY_CAN_DO[role]
                }
                bleed
                code={`import { Conversation } from '@/components/comments';\n\n<Conversation\n    targetType="${TARGET.type}"\n    targetId="${TARGET.id}"\n/>`}
                controls={
                    <>
                        <StageControl label="Kept in">
                            <ToggleGroup
                                type="single"
                                value={where}
                                onValueChange={(value) => value && setWhere(value as typeof where)}
                                aria-label="Kept in"
                            >
                                <ToggleGroupItem value="tab">This tab</ToggleGroupItem>
                                <ToggleGroupItem value="database">Database</ToggleGroupItem>
                            </ToggleGroup>
                        </StageControl>
                        {!inDatabase && (
                            <StageControl label="You are">
                                <ToggleGroup
                                    type="single"
                                    value={role}
                                    onValueChange={(value) => value && setRole(value as Role)}
                                    aria-label="You are"
                                >
                                    <ToggleGroupItem value="reader">Reader</ToggleGroupItem>
                                    <ToggleGroupItem value="guest">Guest</ToggleGroupItem>
                                    <ToggleGroupItem value="moderator">Moderator</ToggleGroupItem>
                                </ToggleGroup>
                            </StageControl>
                        )}
                    </>
                }
            >
                <div className="mx-auto flex max-w-2xl flex-col gap-10 px-4 py-8 sm:px-8 sm:py-12">
                    <div className="flex flex-col gap-2">
                        <h3 className="text-balance text-2xl font-semibold tracking-[-0.035em]">
                            The office fern needs a name
                        </h3>
                        <p className="text-pretty text-[0.9375rem] leading-relaxed text-muted-foreground">
                            It has been here longer than most of us and it has never once been invited to a meeting.
                            Suggestions below.
                        </p>
                    </div>
                    {inDatabase ? (
                        <Conversation targetType={TARGET.type} targetId={TARGET.id} />
                    ) : (
                        <InThisTab role={role} />
                    )}
                </div>
            </Stage>

            <section className="flex flex-col gap-4">
                <h2 className="text-xl font-semibold tracking-[-0.03em]">The same from the server</h2>
                <CodeBlock code={MODEL_CODE} language="typescript" />
            </section>

            <Facts
                items={[
                    {
                        title: 'Under anything',
                        text: 'A comment points at a type and an id. A new kind of page needs no new table.',
                    },
                    {
                        title: 'Guests wait their turn',
                        text: 'A signed-out visitor gives a name and passes a bot check. A moderator sees it first.',
                    },
                    {
                        title: 'Deleted means gone',
                        text: 'The text and the reactions are erased. Replies stay, under a line that says so.',
                    },
                    {
                        title: 'A second pair of eyes',
                        text: 'Give it a model to ask and it holds likely spam for you. It can hold a comment, never publish one.',
                    },
                    {
                        title: 'Inside its organization',
                        text: 'A comment belongs to the organization that owns the page, whoever writes it.',
                    },
                    {
                        title: 'Six reactions, one each',
                        text: 'Each person counts once per reaction, even when everybody presses at the same moment.',
                    },
                ]}
            />
        </div>
    );
}
