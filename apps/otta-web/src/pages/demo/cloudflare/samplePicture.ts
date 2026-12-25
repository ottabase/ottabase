/** Deterministic noise, so the sample picture is the same one every time. */
function seeded(seed: number) {
    let state = seed;
    return () => {
        state = (state * 1664525 + 1013904223) % 4294967296;
        return state / 4294967296;
    };
}

/**
 * A landscape with enough grain in it to weigh what a photo weighs. Painted here so the page needs no picture of its own,
 * and so nothing is uploaded.
 */
export function paintSample(width = 2400, height = 1600): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const pen = canvas.getContext('2d');
    if (!pen) return canvas;
    const random = seeded(42);

    const sky = pen.createLinearGradient(0, 0, 0, height * 0.7);
    sky.addColorStop(0, '#9cc4cf');
    sky.addColorStop(0.6, '#e9d9b8');
    sky.addColorStop(1, '#f3c98f');
    pen.fillStyle = sky;
    pen.fillRect(0, 0, width, height);
    pen.fillStyle = '#fff3d6';
    pen.beginPath();
    pen.arc(width * 0.68, height * 0.34, height * 0.075, 0, Math.PI * 2);
    pen.fill();

    const RIDGES = ['#a9bfae', '#86a893', '#5f8d75', '#3d7259', '#1f5743', '#0e3d2f'];
    RIDGES.forEach((colour, layer) => {
        const base = height * (0.46 + layer * 0.09);
        const [a, b, c] = [random() * 9, random() * 9, random() * 9];
        const top = (x: number) =>
            base -
            Math.sin(x / (width * 0.17) + a) * height * 0.055 -
            Math.sin(x / (width * 0.06) + b) * height * 0.02 -
            Math.sin(x / (width * 0.016) + c) * height * 0.004;
        pen.fillStyle = colour;
        pen.beginPath();
        pen.moveTo(0, height);
        for (let x = 0; x <= width; x += 4) pen.lineTo(x, top(x));
        pen.lineTo(width, height);
        pen.fill();
        // Trees along the nearer ridges
        if (layer < 3) return;
        for (let x = random() * 20; x < width; x += 8 + random() * 34) {
            const tall = height * (0.012 + random() * 0.02) * (layer - 1);
            pen.beginPath();
            pen.moveTo(x - tall * 0.2, top(x) + 4);
            pen.lineTo(x, top(x) - tall);
            pen.lineTo(x + tall * 0.2, top(x) + 4);
            pen.fill();
        }
    });

    const grain = pen.getImageData(0, 0, width, height);
    for (let index = 0; index < grain.data.length; index += 4) {
        const shift = (random() - 0.5) * 22;
        grain.data[index] += shift;
        grain.data[index + 1] += shift;
        grain.data[index + 2] += shift;
    }
    pen.putImageData(grain, 0, 0);
    return canvas;
}

export const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
    new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error('This browser cannot write ' + type))),
            type,
            quality,
        ),
    );

/** The same picture, narrower. */
export function shrink(
    source: CanvasImageSource & { width: number; height: number },
    width: number,
): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.round((source.height / source.width) * width);
    const pen = canvas.getContext('2d');
    if (pen) {
        pen.imageSmoothingQuality = 'high';
        pen.drawImage(source, 0, 0, canvas.width, canvas.height);
    }
    return canvas;
}
