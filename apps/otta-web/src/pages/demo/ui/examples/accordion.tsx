import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
    Button,
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@ottabase/ui';
import { ChevronRight } from 'lucide-react';

const QUESTIONS = [
    [
        'How long does it take?',
        'Ten working days from the day you approve the proof. Four if the paper is in the shop.',
    ],
    [
        'Can I send my own artwork?',
        'Yes, as a PDF or an SVG, one colour per layer. We send a photo of the plate before we print.',
    ],
    [
        'What if the fold cracks?',
        'Then the paper was cold, and that is on us. Bring them back and we print them again.',
    ],
];

export default function AccordionExample() {
    return (
        <div className="flex w-full max-w-2xl flex-col gap-8">
            <Accordion type="single" collapsible defaultValue={QUESTIONS[0][0]}>
                {QUESTIONS.map(([question, answer]) => (
                    <AccordionItem key={question} value={question}>
                        <AccordionTrigger>{question}</AccordionTrigger>
                        <AccordionContent className="max-w-[56ch] leading-relaxed text-muted-foreground">
                            {answer}
                        </AccordionContent>
                    </AccordionItem>
                ))}
            </Accordion>
            {/* One thing to fold, with a trigger of your own */}
            <Collapsible className="group/more flex flex-col items-start gap-2">
                <CollapsibleTrigger asChild>
                    <Button variant="ghost" size="sm" className="-ml-3">
                        <ChevronRight className="transition duration-normal ease-theme group-data-[state=open]/more:rotate-90" />
                        For printers
                    </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="overflow-hidden text-sm leading-relaxed text-muted-foreground data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
                    Photopolymer plates, 152 line, on a 1932 platen.
                </CollapsibleContent>
            </Collapsible>
        </div>
    );
}
