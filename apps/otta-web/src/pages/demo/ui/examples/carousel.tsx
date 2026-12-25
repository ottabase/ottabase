import {
    AspectRatio,
    Carousel,
    CarouselContent,
    CarouselItem,
    CarouselNext,
    CarouselPrevious,
    type CarouselApi,
} from '@ottabase/ui';
import { useEffect, useState } from 'react';

/** Five small prints, drawn: each is one letter, pressed large. */
const PRINTS = [
    ['a', 'bg-primary text-primary-foreground'],
    ['g', 'bg-accent text-accent-foreground'],
    ['R', 'bg-foreground text-background'],
    ['&', 'bg-destructive-soft text-destructive-text'],
    ['3', 'bg-secondary text-foreground'],
] as const;

export default function CarouselExample() {
    const [api, setApi] = useState<CarouselApi>();
    const [at, setAt] = useState(0);
    useEffect(() => {
        if (!api) return;
        const read = () => setAt(api.selectedScrollSnap());
        read();
        api.on('select', read);
        return () => void api.off('select', read);
    }, [api]);

    return (
        <div className="flex w-full flex-col items-center gap-5 px-12">
            <Carousel setApi={setApi} opts={{ align: 'start' }} aria-label="Prints" className="w-full max-w-xl">
                <CarouselContent>
                    {PRINTS.map(([letter, ink]) => (
                        <CarouselItem key={letter} className="basis-1/2 sm:basis-2/5">
                            <AspectRatio ratio={4 / 5} className={`overflow-hidden rounded-lg ${ink}`}>
                                <span
                                    className="absolute inset-0 grid place-items-center font-heading text-[9rem] font-bold leading-none tracking-[-0.08em]"
                                    aria-label={`Print of the letter ${letter}`}
                                >
                                    {letter}
                                </span>
                            </AspectRatio>
                        </CarouselItem>
                    ))}
                </CarouselContent>
                <CarouselPrevious />
                <CarouselNext />
            </Carousel>
            <p aria-live="polite" className="text-sm tabular-nums text-muted-foreground">
                {at + 1} of {api?.scrollSnapList().length ?? PRINTS.length}
            </p>
        </div>
    );
}
