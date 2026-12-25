/**
 * Taking posts out and bringing them in, from one quiet menu on the content list.
 *
 * Export downloads every post you can read as one ottablog JSON file. Import accepts that file
 * or Markdown posts (.md with front matter), shows what will be created, then sends batches to
 * POST /api/blog/import. The server decides what actually lands (drafts without publish rights,
 * existing slugs skipped) and the dialog reports it.
 */
import {
    BLOG_IMPORT_BATCH_SIZE,
    type BlogExportFile,
    type BlogExportPost,
    type BlogImportResult,
    contentTypeLabel,
    readBlogImportFile,
} from '@ottabase/ottablog';
import { useApiClient } from '@ottabase/ottaorm/client';
import {
    Alert,
    AlertDescription,
    Button,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@ottabase/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Ellipsis, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { PostStatusChip } from './postKind';

interface ImportPlan {
    posts: BlogExportPost[];
    errors: string[];
}

const posts = (count: number) => `${count} ${count === 1 ? 'post' : 'posts'}`;

export function BlogImportExport() {
    const apiClient = useApiClient();
    const queryClient = useQueryClient();
    const fileInput = useRef<HTMLInputElement>(null);
    const [exporting, setExporting] = useState(false);
    const [plan, setPlan] = useState<ImportPlan | null>(null);
    const [importing, setImporting] = useState(false);
    const [sent, setSent] = useState(0);
    const [result, setResult] = useState<BlogImportResult | null>(null);
    const [error, setError] = useState<string | null>(null);

    const handleExport = async () => {
        setExporting(true);
        setError(null);
        try {
            const file = await apiClient<BlogExportFile>('/api/blog/export');
            const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = `blog-export-${file.exportedAt.slice(0, 10)}.json`;
            link.click();
            URL.revokeObjectURL(url);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'The export did not start. Try again in a moment.');
        } finally {
            setExporting(false);
        }
    };

    const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = '';
        if (files.length === 0) return;
        const next: ImportPlan = { posts: [], errors: [] };
        for (const file of files) {
            try {
                next.posts.push(...readBlogImportFile(await file.text(), file.name));
            } catch (err) {
                next.errors.push(err instanceof Error ? err.message : `${file.name}: could not be read`);
            }
        }
        setResult(null);
        setError(null);
        setPlan(next);
    };

    const handleImport = async () => {
        if (!plan) return;
        setImporting(true);
        setSent(0);
        setError(null);
        const sum: BlogImportResult = { created: [], skipped: [], warnings: [] };
        try {
            for (let i = 0; i < plan.posts.length; i += BLOG_IMPORT_BATCH_SIZE) {
                const batch = await apiClient<BlogImportResult>('/api/blog/import', {
                    method: 'POST',
                    body: { posts: plan.posts.slice(i, i + BLOG_IMPORT_BATCH_SIZE) },
                });
                sum.created.push(...batch.created);
                sum.skipped.push(...batch.skipped);
                sum.warnings.push(...batch.warnings);
                setSent(Math.min(plan.posts.length, i + BLOG_IMPORT_BATCH_SIZE));
            }
        } catch (err) {
            // Earlier batches are already saved; say so instead of implying nothing happened.
            setError(
                `${err instanceof Error ? err.message : 'The import stopped.'} ${posts(sum.created.length)} came in before that.`,
            );
        } finally {
            setResult(sum);
            setImporting(false);
            await queryClient.invalidateQueries({ queryKey: ['posts'] });
        }
    };

    const closeDialog = (open: boolean) => {
        if (open || importing) return;
        setPlan(null);
        setResult(null);
        setError(null);
    };

    const published = plan?.posts.filter((post) => post.status === 'published').length ?? 0;

    const total = plan?.posts.length ?? 0;

    return (
        <>
            {error && !plan && (
                <p role="alert" className="text-sm text-destructive-text">
                    {error}
                </p>
            )}
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label="Import or export" loading={exporting}>
                        <Ellipsis />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => fileInput.current?.click()}>
                        <Upload />
                        Import posts
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={handleExport} disabled={exporting}>
                        <Download />
                        Export every post
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
            <input
                ref={fileInput}
                type="file"
                accept=".json,.md,.markdown"
                multiple
                className="hidden"
                onChange={handleFiles}
            />

            <Dialog open={!!plan} onOpenChange={closeDialog}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>
                            {result
                                ? `${posts(result.created.length)} came in`
                                : total === 0
                                  ? 'Nothing to import'
                                  : `Bring in ${posts(total)}?`}
                        </DialogTitle>
                        <DialogDescription>
                            {result
                                ? result.skipped.length > 0
                                    ? `${posts(result.skipped.length)} stayed out. The reasons are below.`
                                    : 'They are in the list now.'
                                : total === 0
                                  ? 'Choose a .json export or Markdown files.'
                                  : `${published} published, live at once. ${total - published} not published. An address that is already taken is skipped.`}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex max-h-80 flex-col gap-4 overflow-y-auto text-sm">
                        {error && (
                            <Alert variant="destructive">
                                <AlertDescription>{error}</AlertDescription>
                            </Alert>
                        )}
                        {!result && plan && plan.errors.length > 0 && (
                            <IssueList title="Files that could not be read" items={plan.errors} />
                        )}
                        {!result && plan && total > 0 && (
                            <ul className="divide-y border-y">
                                {plan.posts.map((post, index) => (
                                    <li key={index} className="flex items-center gap-3 py-2">
                                        <span className="min-w-0 flex-1 truncate font-medium">{post.title}</span>
                                        <span className="shrink-0 text-[0.8125rem] text-muted-foreground max-sm:hidden">
                                            {contentTypeLabel(post.contentType ?? 'blog')}
                                        </span>
                                        {post.status && <PostStatusChip status={post.status} />}
                                    </li>
                                ))}
                            </ul>
                        )}
                        {result && result.skipped.length > 0 && (
                            <IssueList
                                title="Stayed out"
                                items={result.skipped.map((item) => `${item.slug || 'Untitled'}: ${item.reason}`)}
                            />
                        )}
                        {result && result.warnings.length > 0 && (
                            <IssueList
                                title="Worth knowing"
                                items={result.warnings.map((item) => `${item.slug}: ${item.message}`)}
                            />
                        )}
                    </div>

                    {importing && (
                        <div className="flex items-center gap-3" role="status">
                            <span aria-hidden="true" className="h-0.5 flex-1 overflow-hidden rounded-full bg-secondary">
                                <span
                                    className="block h-full origin-left rounded-full bg-primary transition-transform duration-slow ease-theme"
                                    style={{ transform: `scaleX(${sent / total})` }}
                                />
                            </span>
                            <span className="text-xs tabular-nums text-muted-foreground">
                                {sent} of {total}
                            </span>
                        </div>
                    )}

                    <DialogFooter>
                        {result ? (
                            <Button onClick={() => closeDialog(false)}>Done</Button>
                        ) : (
                            <>
                                <Button variant="ghost" onClick={() => closeDialog(false)} disabled={importing}>
                                    Cancel
                                </Button>
                                <Button onClick={handleImport} disabled={importing || total === 0} loading={importing}>
                                    Import {posts(total)}
                                </Button>
                            </>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

function IssueList({ title, items }: { title: string; items: string[] }) {
    return (
        <div>
            <h3 className="font-heading font-semibold tracking-[-0.02em]">{title}</h3>
            <ul className="mt-1.5 divide-y border-y text-muted-foreground">
                {items.map((item, index) => (
                    <li key={index} className="break-words py-2">
                        {item}
                    </li>
                ))}
            </ul>
        </div>
    );
}
