/**
 * OttaForms demo: a model you can add fields to with the form it makes beside it, and the models of this app as
 * tables with their records in a sheet.
 */
import { createModelConfig, defineModelConfig, type ModelConfig } from '@ottabase/forms';
import { ModelCrud } from '@ottabase/forms/react';
import { Post, PostCategory } from '@ottabase/ottablog';
import { User } from '@ottabase/ottaorm/models';
import { Tag, ToggleGroup, ToggleGroupItem } from '@ottabase/ui';
import { Lock } from 'lucide-react';
import { useState } from 'react';
import { DemoPageHeader } from '../DemoPageHeader';
import { Facts, Stage, StageControl } from '../Stage';
import { FormFromModel } from './FormFromModel';

type ModelKey = 'todos' | 'categories' | 'posts' | 'users';

const todos = defineModelConfig({
    entity: 'todos',
    displayName: 'Todo',
    defaultSort: 'createdAt',
    defaultSortDirection: 'desc',
    fields: {
        id: { type: 'id', primaryKey: true, editable: false },
        title: {
            type: 'string',
            editable: true,
            searchable: true,
            sortable: true,
            formConfig: { visible: true, fieldType: 'input' },
            tableConfig: { visible: true },
            validation: { rules: 'required', messages: { required: 'Say what needs doing' } },
        },
        completed: {
            type: 'boolean',
            editable: true,
            sortable: true,
            uiConfig: { label: 'Done' },
            formConfig: { visible: true, fieldType: 'boolean' },
            tableConfig: { visible: true, colWidth: 100 },
        },
        createdAt: {
            type: 'datetime',
            editable: false,
            sortable: true,
            uiConfig: { label: 'Added' },
            tableConfig: { visible: true, colWidth: 180, format: 'datetime' },
        },
    },
});

/** Three come from their models: names, columns, controls and rules are written there and nowhere here. */
const MODELS: Record<ModelKey, { model?: string; from?: string; config: ModelConfig; about: string }> = {
    todos: {
        config: todos,
        about: 'Described by hand, with no model class at all. What you add is yours alone.',
    },
    categories: {
        model: 'PostCategory',
        from: '@ottabase/ottablog',
        config: createModelConfig(PostCategory),
        about: 'A category can sit under another, so one field looks the others up as you type.',
    },
    posts: {
        model: 'Post',
        from: '@ottabase/ottablog',
        config: createModelConfig(Post),
        about: 'Dozens of fields. The form divides itself into parts, and only the useful columns make the table.',
    },
    users: {
        model: 'User',
        from: '@ottabase/ottaorm/models',
        config: createModelConfig(User),
        about: 'A model whose door is shut, to show that a form is not a key.',
    },
};

/** Says beforehand that the refusal below is the point, or it reads as a broken page. */
function ClosedOnPurpose() {
    return (
        <div role="note" className="flex gap-3 rounded-lg border bg-background p-4">
            <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="flex flex-col gap-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    Closed on purpose
                    <Tag>Expected 403</Tag>
                </p>
                <p className="max-w-[62ch] text-pretty text-sm text-muted-foreground">
                    The table and the form come from the User model, but metadata never grants API access. The server
                    keeps general reading and writing of accounts shut, so{' '}
                    <code className="font-mono text-[0.8125rem] text-foreground">GET /api/ottaorm/users</code> should be
                    refused below, in plain words.
                </p>
            </div>
        </div>
    );
}

function TableAndSheet() {
    const [chosen, setChosen] = useState<ModelKey>('categories');
    const { model, from, config, about } = MODELS[chosen];

    return (
        <Stage
            title="And a table to go with it"
            description="Search it, sort it, open a record, change it, add one. These are real rows, so a delete asks first."
            bleed
            className="bg-card p-5 sm:p-6"
            code={[
                ...(model
                    ? [
                          "import { createModelConfig } from '@ottabase/forms';",
                          "import { ModelCrud } from '@ottabase/forms/react';",
                          `import { ${model} } from '${from}';`,
                          '',
                          `<ModelCrud config={createModelConfig(${model})} apiBasePath="/api/ottaorm" perPage={10} />`,
                      ]
                    : [
                          "import { defineModelConfig } from '@ottabase/forms';",
                          "import { ModelCrud } from '@ottabase/forms/react';",
                          '',
                          'const todos = defineModelConfig({',
                          "    entity: 'todos',",
                          '    fields: {',
                          "        title: { type: 'string', editable: true, searchable: true },",
                          "        completed: { type: 'boolean', editable: true },",
                          '    },',
                          '});',
                          '',
                          '<ModelCrud config={todos} apiBasePath="/api/ottaorm" perPage={10} />',
                      ]),
            ].join('\n')}
            controls={
                <>
                    <StageControl label="Model" className="max-w-full max-sm:flex-wrap">
                        <ToggleGroup
                            type="single"
                            value={chosen}
                            onValueChange={(next) => next && setChosen(next as ModelKey)}
                            aria-label="Model"
                            className="max-w-full overflow-x-auto"
                        >
                            {(Object.keys(MODELS) as ModelKey[]).map((key) => (
                                <ToggleGroupItem key={key} value={key} className="max-sm:gap-1.5 max-sm:px-2">
                                    {MODELS[key].config.displayNamePlural}
                                    {key === 'users' && <Lock aria-label="Protected" className="size-3.5" />}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                    </StageControl>
                    <p className="text-pretty text-sm text-muted-foreground">{about}</p>
                </>
            }
        >
            <ModelCrud
                key={chosen}
                config={config}
                apiBasePath="/api/ottaorm"
                perPage={10}
                header={chosen === 'users' ? <ClosedOnPurpose /> : undefined}
            />
        </Stage>
    );
}

export function OttaFormsDemoPage() {
    return (
        <div className="flex flex-col gap-12">
            <DemoPageHeader description="Describe the thing once, in its model. The form, the table, the search and the checks are made from that." />
            <FormFromModel />
            <TableAndSheet />
            <Facts
                items={[
                    {
                        title: 'The control fits the answer',
                        text: 'Short answers share a line, long ones get the width, a choice becomes a select and a yes becomes a switch.',
                    },
                    {
                        title: 'Checked as you go',
                        text: 'A field is checked when you leave it, everything when you save, and the first problem gets the cursor.',
                    },
                    {
                        title: 'The server decides',
                        text: 'Its refusals land on the fields they are about. No form can do what the API would not.',
                    },
                    {
                        title: 'Links to other records',
                        text: 'A field that points at another model looks it up by name as you type, and shows the name after.',
                    },
                    {
                        title: 'Nothing is lost quietly',
                        text: 'Leave a half-changed record and it asks. The save bar says which fields are different.',
                    },
                    {
                        title: 'Use the parts alone',
                        text: 'ModelForm posts to any address with action. ModelTable, ModelDetail and FormField stand by themselves too.',
                    },
                ]}
            />
        </div>
    );
}

export default OttaFormsDemoPage;
