---
name: VORNIX
description: A clear, inspectable design system for simulated trading evaluations.
colors:
  midnight: "#181716"
  deep-slate: "#211F1D"
  slate-surface: "#292622"
  raised-slate: "#35312C"
  instrument-panel: "#201E1B"
  ink: "#161310"
  text-primary: "#F5F0E7"
  text-secondary: "#C8BFB1"
  text-tertiary: "#B2A799"
  text-muted: "#9E9385"
  border: "#433D35"
  border-subtle: "#352F29"
  border-strong: "#645A4D"
  brass: "#D8AC72"
  brass-hover: "#EAC492"
  success: "#35B779"
  warning: "#E7A93B"
  error: "#E05B63"
  info: "#BFA99D"
typography:
  display:
    fontFamily: "Barlow, Arial Narrow, sans-serif"
    fontSize: "clamp(3.05rem, 5.2vw, 5rem)"
    fontWeight: 600
    lineHeight: 0.94
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Barlow, Arial Narrow, sans-serif"
    fontSize: "2.25rem to 3rem"
    fontWeight: 600
    lineHeight: 0.98
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Barlow, Arial Narrow, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
  body:
    fontFamily: "Inter, Arial, sans-serif"
    fontSize: "1rem to 1.25rem"
    fontWeight: 400
    lineHeight: 1.75
  label:
    fontFamily: "Inter, Arial, sans-serif"
    fontSize: "0.625rem to 0.8125rem"
    fontWeight: 600
    letterSpacing: "0.1em to 0.16em"
  data:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  6: "24px"
  8: "32px"
  12: "48px"
  16: "64px"
components:
  button-primary:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.ink}"
    rounded: "6px"
    padding: "8px 12px"
    height: "32px"
  button-secondary:
    backgroundColor: "{colors.slate-surface}"
    textColor: "{colors.text-primary}"
    rounded: "6px"
    padding: "8px 16px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.text-primary}"
    rounded: "6px"
    padding: "8px 16px"
---

# Design System: VORNIX

## Current brand identity · 24 November 2026

The owner approved the candlestick/VX logo. The live brand assets are `public/brand/vornix-logo.svg` (full lockup), `public/brand/vornix-mark.svg` (compact mark), `public/brand/vornix-avatar.png` (social profile), `public/brand/vornix-share.png` (link preview), and `src/app/icon.svg` (favicon). `assets/brand/README.md` records usage and export instructions. The current site palette is charcoal `#0E1012`, off-white `#F4F2ED`, signal coral `#FF6945`, and restrained teal `#419D92`. Site CSS tokens in `src/styles/design-tokens.css` define the shipped interface. Earlier brass and Barlow references below document an older direction and should not guide new work.

## Overview

**Creative North Star: "The Evaluation Instrument"**

VORNIX translates a trading ledger into a precise account console. Its visual language makes the evaluation mechanism inspectable: account type, proposed path, rules, and verified activity read as parts of a measured instrument rather than a claim of brokerage or live funding. A single substantial 3D account record gives the public entry a physical focal point; surrounding pages stay open, editorial, and evidence-led.

Charcoal and warm stone establish a low-glare working ground. Brass marks primary actions; ruled borders and compact uppercase labels organize information. The system pairs confident Barlow headlines with readable Inter text and monospaced figures. **Key Characteristics:**
- Solid charcoal and stone surfaces with warm borders.
- Open editorial composition around dense, tabular evaluation data.
- Purposeful 3D instrument imagery, with demo status made explicit.
- Simulation and proposal status communicated plainly.

## Colors

The applied public palette is solid charcoal and warm stone, ivory text, and a restrained brass accent, with distinct semantic colors for status.

### Primary
- **Instrument Brass** (`{colors.brass}`): Primary actions and active, verified, or linked states.

### Neutral
- **Midnight Ground** (`{colors.midnight}`): Main page canvas and navigation background.
- **Deep Slate** (`{colors.deep-slate}`): Secondary bands and footer surfaces.
- **Slate Surface** (`{colors.slate-surface}`): Panels and secondary controls.
- **Raised Slate** (`{colors.raised-slate}`): Hover or raised surface treatment.
- **Instrument Panel** (`{colors.instrument-panel}`): Deep panel interior.
- **Instrument Ink** (`{colors.ink}`): Dark text on brass actions and instrument accents.
- **Clear Text** (`{colors.text-primary}`): Headings and primary copy.
- **Soft Text** (`{colors.text-secondary}`): Paragraphs and supporting information.
- **Quiet Text** (`{colors.text-tertiary}`): Secondary labels, captions, and metadata.
- **Muted Text** (`{colors.text-muted}`): Lowest emphasis copy.
- **Slate Rule** (`{colors.border}`): Dividers, navigation edge, and table rules.
- **Subtle Rule** (`{colors.border-subtle}`): Low-emphasis separators.
- **Strong Rule** (`{colors.border-strong}`): Higher-contrast outlined controls.

### Named Rules
**The Verified Brass Rule.** Use brass to identify actions and active/verified states; keep proposal status and ordinary data legible through text and structure rather than implying approval with color.

## Typography

**Display Font:** Barlow (with Arial Narrow, sans-serif fallback)
**Body Font:** Inter (with Arial, sans-serif fallback)
**Label/Mono Font:** IBM Plex Mono for tabular data; Inter for labels.

**Character:** Barlow's condensed, firm forms give headings a confident editorial voice. Inter carries explanatory copy, while IBM Plex Mono stabilizes figures and account values.

### Hierarchy
- **Display** (600, responsive 3.05rem–5rem, 0.94 line-height, -0.035em): Public hero statement.
- **Headline** (600, 2.25rem–3rem, about 0.98 line-height): Section and catalogue headings.
- **Title** (600, 1.5rem): Compact section titles and program names.
- **Body** (400, 1rem–1.25rem, 1.75 line-height at larger copy): Explanatory paragraphs; line lengths are constrained by content containers.
- **Label** (600, 0.625rem–0.8125rem, 0.1em–0.16em, often uppercase): Table headers and compact metadata.
- **Data** (400, 0.875rem): Tabular monetary values, targets, and risk figures in IBM Plex Mono.

### Named Rules
**The Instrument Readout Rule.** Use tabular mono for values that need column-to-column scanning; keep explanatory language in Inter.

## Layout

The public landing uses a two-part hero: concise copy and actions beside one account instrument, followed immediately by a three-column proposal summary. Below, full-width ruled sections alternate between open editorial copy and structured data rows. The common container has a 48rem maximum width at smaller sizes and a 72rem maximum at larger sizes, with 1.5rem horizontal gutters. The hero begins below a 4.5rem fixed navigation bar and uses a roughly 37.5rem minimum height on wide screens. At narrow widths, columns collapse to a vertical reading order; catalogue rows expose labels inline instead of requiring a wide table. Spacing follows a 4px base rhythm, with 16–32px local gaps and 64–80px section padding.

## Elevation & Depth

The public system is primarily flat and tonal: borders and shifts between charcoal and stone surfaces define structure. The 3D emblem supplies the deliberate physical depth in the hero, while ordinary content panels do not rely on glow or floating-card shadows. A panel shadow exists in Tailwind, but it is not a recurring public-surface treatment.

### Named Rules
**The Instrument Holds the Depth Rule.** Reserve the strongest dimensional treatment for the simulated account instrument; keep information surfaces calm and ruled.

## Shapes

The interface favors square-edged editorial geometry. Public landing actions are square, while the shared button primitive uses a restrained 6px radius. Separators are thin and structural, often framing whole rows or sections instead of enclosing each item in a rounded card. The hero instrument uses its own physical silhouette and does not set the radius for ordinary interface controls.

## Components

### Buttons
Confident, compact actions use a filled brass primary against the dark ground; outlined actions use a strong slate rule.
- **Shape:** Landing actions are square; the shared Button primitive uses a gently softened 6px radius.
- **Primary:** Brass fill with dark ink text; shared small button has 32px height and 12px horizontal padding. Landing primary action is at least 48px high with 20px horizontal padding.
- **Hover / Focus:** Brass brightens on hover. Keyboard focus uses a 2px brass ring with 2px offset in the shared primitive; public links use a 2px outline with 3px offset.
- **Secondary / Ghost / Tertiary:** Secondary is a slate-filled, bordered control; outline is transparent with a strong border; ghost stays text-led and gains a slate hover surface.

### Cards / Containers
- **Corner Style:** Public catalogue content is mostly unrounded and row-based.
- **Background:** Midnight page ground, deep slate section bands, and slate panel surfaces.
- **Shadow Strategy:** Flat by default; see Elevation & Depth.
- **Border:** Thin horizontal rules define the catalogue and section boundaries.
- **Internal Padding:** Catalogue rows use 16px horizontal padding and 20–24px vertical padding; section bands use 20–28px.

### Inputs / Fields
Fields use dark backgrounds, visible slate borders, and compact softened corners in the shared form primitives. Focus is signaled with the brass ring and offset. Error and success notices use semantic color with a tinted dark background and an accompanying icon or text.

### Navigation
A fixed 72px bar uses the midnight background and a bottom slate rule. The wordmark is Barlow, 20px, bold, with expanded tracking. Desktop links are compact 13px Inter medium; supporting links are muted and become brass on hover. At small widths, links and account actions move into a vertical disclosure menu with keyboard Escape support.

### Evaluation Instrument
The hero's simulated account record is the signature visual: one substantial, perspective-bearing instrument panel with ruled fields and an explicit simulated MT5 label. It explains the evaluation model and carries the page's dimensional emphasis. Its subject and label should remain truthful to demo activity.

## Do's and Don'ts

### Do:
- **Do** keep program size, stage, limits, and status scannable in aligned rows or tables.
- **Do** keep proposal and simulated-account status explicit wherever values could be mistaken for approved terms or live capital.
- **Do** use brass for primary action and active/verified states, with text labels that carry the meaning.
- **Do** pair Barlow display headings with Inter explanation and Plex Mono figures.
- **Do** keep ruled, open layouts and reserve the strongest depth for the account instrument.

### Don't:
- **Don't** imply brokerage, live capital, enrollment, payout, or approved rules through visual styling or unlabeled figures.
- **Don't** use fabricated live-market indicators as decoration for the evaluation instrument.
- **Don't** turn every data row into a floating, rounded card or add ornamental glow as a substitute for hierarchy.
- **Don't** treat isolated uppercase eyebrow text as a required component pattern; it appears in some shipped pages but is not part of the durable visual grammar.

