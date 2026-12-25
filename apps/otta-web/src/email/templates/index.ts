import { registerEmailTemplate, type EmailTemplate } from '@ottabase/email';
import { minimalistTemplate } from './minimalist';

const APP_TEMPLATES: EmailTemplate[] = [minimalistTemplate];

/** Registers the app's templates. Each sender calls it before it sends. The brand on them is the kit's (`applyEmailBrand`). */
export function registerAppEmailTemplates() {
    APP_TEMPLATES.forEach((template) => registerEmailTemplate(template));
    return APP_TEMPLATES;
}
