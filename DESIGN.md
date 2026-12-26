# Design

`src/app/globals.css` holds every token. `src/app/designTokens.test.ts` refuses a color, type class, or
value outside them. The approved boards are in `docs/design/`; start at its `README.md`.

- **Ground and surface.** `bg-vellum` is the page, inset controls, and active rows. `bg-paper` is cards, inputs, and
  menus. `bg-ink` is dark panels and the footer.
- **Text.** `text-ink` for headings, body, and button labels. `text-smoke` for secondary text under 18 px. `text-fog`
  only for placeholders, disabled labels, icons, and text of 18 px or more.
- **Accent** marks links, focus, progress, and dark button hovers. It is never decoration or a solid card fill.
  One button rests in Accent: the drill setup guide's Next step and Done.
- **Status text** uses the `*-ink` tokens; the base colors are for dots and icons. Every status pairs its color with an
  icon or a word.
- **Hierarchy** comes from size and weight in one family.
- **Depth.** Flat by default, with a 1 px `vellum-line` border. `shadow-e1` floats a card over its panel, `shadow-e2` is
  for landing product panels, and `shadow-e3` is for menus, popovers, dialogs, and toasts.
- **The brand gradient** stays on brand surfaces: landing, log in, and sign up. Never on text or app screens.
- **Motion.** Use the duration and easing tokens: hovers fast, overlays open slower than they close. Honor
  `prefers-reduced-motion`.
