<script lang="ts">
	import type { SkyState } from '#lib/time/sun.js';

	/**
	 * The sky inside a window, drawn from the Figma "Window" skies (Day, Evening, Night): the
	 * colours blend between them with the light, and the sun or moon follows its arc.
	 */
	interface Props {
		sky: SkyState;
	}
	let { sky }: Props = $props();
	const uid = $props.id();

	type Rgb = [number, number, number];
	const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
	const mix = (a: Rgb, b: Rgb, t: number): Rgb => a.map((v, i) => v + ((b[i] ?? v) - v) * t) as Rgb;
	const css = (c: Rgb) => `rgb(${c.map((v) => Math.round(v)).join(' ')})`;

	// Figma Sky=Day, Sky=Evening and Sky=Night: three gradient stops (0, 0.62, 1) and the hill.
	const DAY = {
		stops: [hex('#BFD3D4'), mix(hex('#BFD3D4'), hex('#EAEDE2'), 0.62), hex('#EAEDE2')],
		hill: hex('#9CAF94')
	};
	const EVENING = { stops: [hex('#5B4A6B'), hex('#C97A63'), hex('#EFB27C')], hill: hex('#4A3A40') };
	const NIGHT = {
		stops: [hex('#141A2B'), mix(hex('#141A2B'), hex('#2A3150'), 0.62), hex('#2A3150')],
		hill: hex('#0E1220')
	};

	const blend = (pick: (p: typeof DAY) => Rgb) =>
		css(mix(mix(pick(NIGHT), pick(DAY), sky.light), pick(EVENING), sky.glow * 0.85));
	const stops = $derived([0, 1, 2].map((i) => blend((p) => p.stops[i] ?? p.hill)));
	const hill = $derived(blend((p) => p.hill));
	const sunColour = $derived(css(mix(hex('#F2C46D'), hex('#F6D49A'), sky.glow)));
	/** A point on the arc: rises from behind the hill on the left, highest in the middle. */
	const arc = (t: number) => ({ x: 18 + t * 184, y: 228 - Math.sin(Math.PI * t) * 176 });
	const sun = $derived(sky.sun === null ? null : arc(sky.sun));
	const moon = $derived(sky.moon === null ? null : arc(sky.moon));
	const stars = [
		[49.5, 51.5, 1.5],
		[155, 41, 1],
		[85, 85, 1],
		[177.5, 97.5, 1.5],
		[31, 113, 1]
	];
	const ARCH =
		'M0 110C0 49.2487 49.2487 0 110 0C170.751 0 220 49.2487 220 110V274C220 277.314 217.314 280 214 280H6C2.686 280 0 277.314 0 274V110Z';
</script>

<svg
	viewBox="0 0 220 280"
	class="absolute top-[3.333%] left-[4.167%] h-[93.333%] w-[91.667%]"
	aria-hidden="true"
>
	<defs>
		<linearGradient id="{uid}-sky" x1="110" y1="0" x2="110" y2="280" gradientUnits="userSpaceOnUse">
			<stop stop-color={stops[0]} />
			<stop offset="0.62" stop-color={stops[1]} />
			<stop offset="1" stop-color={stops[2]} />
		</linearGradient>
		<clipPath id="{uid}-arch"><path d={ARCH} /></clipPath>
		<filter id="{uid}-glow" x="-150%" y="-150%" width="400%" height="400%">
			<feGaussianBlur stdDeviation="15" />
		</filter>
	</defs>
	<g clip-path="url(#{uid}-arch)">
		<path d={ARCH} fill="url(#{uid}-sky)" />
		{#each stars as [x, y, r] (x)}
			<circle cx={x} cy={y} {r} fill="#F6EFE6" fill-opacity={0.75 * (1 - sky.light)} />
		{/each}
		{#if sun}
			<circle
				cx={sun.x}
				cy={sun.y}
				r="20"
				fill={sunColour}
				opacity="0.6"
				filter="url(#{uid}-glow)"
			/>
			<circle cx={sun.x} cy={sun.y} r="20" fill={sunColour} />
		{/if}
		{#if moon}
			<circle
				cx={moon.x}
				cy={moon.y}
				r="20"
				fill="#F3E6C8"
				opacity="0.6"
				filter="url(#{uid}-glow)"
			/>
			<circle cx={moon.x} cy={moon.y} r="20" fill="#F3E6C8" />
		{/if}
		<ellipse cx="120" cy="296" rx="180" ry="70" fill={hill} />
		<rect x="106" width="8" height="280" class="fill-frame" />
		<rect y="134" width="220" height="8" class="fill-frame" />
	</g>
</svg>
