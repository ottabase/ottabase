import type { SpotlightResult } from '@ottabase/spotlight';
import {
    FileStack,
    FileText,
    Layers,
    Package,
    PackageCheck,
    Printer,
    Receipt,
    Settings,
    Stamp,
    User,
} from 'lucide-react';

/** What the palette of a small print shop would hold: places, things to do and people, each with the words they go by. */
export const SHOP: SpotlightResult[] = [
    {
        id: 'orders',
        label: 'Orders',
        group: 'Go to',
        icon: <Package />,
        keywords: ['jobs'],
        suggested: true,
        hint: 'G O',
    },
    {
        id: 'proofs',
        label: 'Proofs',
        description: 'Waiting for a yes',
        group: 'Go to',
        icon: <Stamp />,
        keywords: ['approve'],
        suggested: true,
        hint: 'G P',
    },
    {
        id: 'paper',
        label: 'Paper stock',
        description: 'What is on the shelves, and what is running low',
        group: 'Go to',
        icon: <Layers />,
        keywords: ['cotton', 'board', 'supplies'],
    },
    { id: 'invoices', label: 'Invoices', group: 'Go to', icon: <Receipt />, keywords: ['money', 'bills', 'payments'] },
    {
        id: 'settings',
        label: 'Shop settings',
        description: 'Opening hours, prices and who may approve a proof',
        group: 'Go to',
        icon: <Settings />,
        keywords: ['preferences', 'options'],
    },
    {
        id: 'new-order',
        label: 'New order',
        group: 'Do',
        icon: <FileStack />,
        keywords: ['create', 'add', 'job'],
        suggested: true,
        hint: 'N',
    },
    {
        id: 'run',
        label: 'Run the press',
        group: 'Do',
        icon: <Printer />,
        keywords: ['print', 'start'],
        suggested: true,
    },
    {
        id: 'send-proof',
        label: 'Send a proof',
        description: 'By mail, with a button to approve it',
        group: 'Do',
        icon: <FileText />,
        keywords: ['approval', 'preview'],
    },
    { id: 'packed', label: 'Mark as packed', group: 'Do', icon: <PackageCheck />, keywords: ['ship', 'done', 'order'] },
    {
        id: 'marie',
        label: 'Marie Curie',
        description: 'Wedding invitations, proof sent',
        group: 'People',
        icon: <User />,
        keywords: ['FH-1042', 'customer'],
    },
    {
        id: 'auguste',
        label: 'Auguste Escoffier',
        description: 'Menus, on the press',
        group: 'People',
        icon: <User />,
        keywords: ['FH-1041', 'chef', 'customer'],
    },
    {
        id: 'johannes',
        label: 'Johannes Gutenberg',
        description: 'Runs the first press',
        group: 'People',
        icon: <User />,
        keywords: ['colleague'],
    },
];

const REASONS = [
    'is the name',
    'starts the name',
    'starts a word',
    'inside the name',
    'starts a keyword',
    'inside a keyword',
    'in the description',
] as const;

/**
 * Why an entry answers a query, by the same ladder `rankSpotlightResults` climbs: a low number is a better answer.
 * Several words are judged by the weakest of them. Null for no match.
 */
export function why(entry: SpotlightResult, query: string): { step: number; text: string } | null {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return null;
    const label = entry.label.toLowerCase();
    const keywords = (entry.keywords ?? []).map((keyword) => keyword.toLowerCase());
    const stepOf = (part: string) => {
        const holds = [
            label === part,
            label.startsWith(part),
            label.split(/[\s/·-]+/).some((word) => word.startsWith(part)),
            label.includes(part),
            keywords.some((keyword) => keyword.startsWith(part)),
            keywords.some((keyword) => keyword.includes(part)),
            (entry.description ?? '').toLowerCase().includes(part),
        ];
        return holds.indexOf(true);
    };
    const whole = stepOf(words.join(' '));
    if (whole >= 0) return { step: whole, text: REASONS[whole] };
    const parts = words.map(stepOf);
    if (parts.includes(-1)) return null;
    return { step: 3 + Math.max(...parts), text: 'has every word' };
}
