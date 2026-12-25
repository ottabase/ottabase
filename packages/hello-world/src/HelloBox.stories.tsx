import type { Meta, StoryObj } from '@storybook/react-webpack5';
import { HelloBox } from './HelloBox';

const meta: Meta<typeof HelloBox> = {
    title: 'HelloBox',
    component: HelloBox,
    parameters: { layout: 'centered' },
    args: { name: 'World' },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof HelloBox>;

export const Default: Story = {};

export const SomebodyElse: Story = {
    name: 'Somebody else',
    args: { name: 'Ada' },
};

export const LongName: Story = {
    name: 'A long name on a narrow page',
    args: { name: 'Maximiliana Featherstonehaugh-Cholmondeley' },
    decorators: [
        (Story) => (
            <div style={{ width: '15rem' }}>
                <Story />
            </div>
        ),
    ],
};

export const YourOwnStyle: Story = {
    name: 'Your own style',
    args: {
        name: 'Ada',
        style: { backgroundColor: 'hsl(var(--accent))', borderColor: 'hsl(var(--accent-line))' },
    },
};
