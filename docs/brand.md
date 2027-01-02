# Logo and colours

## Logo

Days of many calendars, each in its own colour, form the c of calmeleon. The colours change from one to the next like those of a chameleon, and the dot is today.

| File | Use |
|---|---|
| [`apps/web/src/brand/logo.tsx`](../apps/web/src/brand/logo.tsx) | Days with the name, in the header of the website. The name takes its colour from the theme |
| [`apps/web/app/icon.svg`](../apps/web/app/icon.svg) | The days alone, for the browser tab and wherever there is little room. In a dark browser its colours are lighter |

Do not change proportions or colours, and leave space around the logo of at least the width of one day.

The logo was drawn for this project and has the licence of the repository. The name is set in [Figtree](https://github.com/erikdkennedy/figtree) (SIL Open Font License) and stored as outlines, so that no font has to be loaded.

## Colours

All colours are variables of HeroUI, or stand next to them, in [`apps/web/app/globals.css`](../apps/web/app/globals.css). What is not set there has the value of HeroUI. There is only a light theme.

| Variable | Value | Use |
|---|---|---|
| `--accent` | `#544ccb` | Buttons, events in the month view, markers on the map |
| `--highlight` | `#f2b134` | Lightened, the current day in the month view. Never for text |
| `--background` | `#f6f6fa` | Page |
| `--foreground` | `#1c1c26` | Text |
| `--muted` | `#5c5d67` | Less important text |
| `--danger` | `#d0183a` | Deleting, errors and cancelled events |

The colours of the days belong to the logo alone. Do not use them for anything else, above all not for text, because most of them have too little contrast.

To change a colour, change it in `globals.css`, as `#rrggbb`: the map reads `--accent` and `--foreground` from the page and understands no other notation. `colour-scheme.test.ts` checks the contrast for WCAG 2.2 AA, and the end-to-end tests check it on every page. Use the variables through the classes of Tailwind, such as `bg-accent`, and write no colour values into components.
