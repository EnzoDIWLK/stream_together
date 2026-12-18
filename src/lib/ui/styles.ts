/** Shared Tailwind classes for form controls and buttons, matching the Figma components. */

/** Text field (Figma 4:52): 48 px tall, 12 px radius; focus and error draw a 2 px border. */
export const input =
	'w-full min-h-12 rounded-md border border-line bg-surface px-4 py-2.5 text-body-m text-ink placeholder:text-ink-3 focus-visible:border-[var(--color-border-focus)] focus-visible:shadow-[0_0_0_1px_var(--color-border-focus)] focus-visible:outline-none aria-[invalid=true]:border-[var(--color-border-error)] aria-[invalid=true]:shadow-[0_0_0_1px_var(--color-border-error)]';

/** Button, Style=Primary (Figma 4:2): the main action on a page. */
export const primaryButton =
	'inline-flex min-h-13 items-center justify-center rounded-full bg-inverse px-6 text-label-m text-on-inverse no-underline';

/** Button, Style=Secondary (Figma 4:8): alternatives. */
export const secondaryButton =
	'inline-flex min-h-13 items-center justify-center rounded-full border-[1.5px] border-line-strong px-6 text-label-m text-ink no-underline';

/** Button, Style=Accent (Figma 4:14): the main action on a dark band. */
export const accentButton =
	'inline-flex min-h-13 items-center justify-center rounded-full bg-accent px-6 text-label-m text-on-accent no-underline';

/** Button on band (Figma 4:101): secondary action on a dark band. */
export const onBandButton =
	'inline-flex min-h-13 items-center justify-center rounded-full border-[1.5px] border-[var(--color-border-on-band)] px-6 text-label-m text-on-band no-underline';

/** Text link in a card header (Figma "Add a plan"): Label/S, accent, underlined. */
export const cardLink = 'text-label-s text-ink-accent underline underline-offset-2';

/** Surface card (Figma Coming up / Watch list cards). */
export const card = 'flex flex-col gap-5 rounded-xl border border-line bg-surface p-6 sm:p-8';
