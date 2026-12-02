---
name: Harangszó
description: Nearby Masses and confessions as departures, a navy gate board over white rows with one amber for "leave now".
colors:
  board: "#13233f"
  board-panel: "#1d3257"
  on-board: "#ffffff"
  on-board-muted: "#a9b6cf"
  on-board-soft: "#c9d3e6"
  amber: "#ffb703"
  on-amber: "#3a2a00"
  amber-ink: "#14213d"
  amber-meta: "#4d3800"
  amber-status: "#5a3f00"
  amber-photo-ground: "#e0a200"
  flash: "#fff1c7"
  now-red: "#d33a2c"
  on-now: "#ffffff"
  ink: "#14213d"
  ink-2: "#5d6779"
  ink-3: "#6b7488"
  bg: "#ffffff"
  surface: "#ffffff"
  sunken: "#f1f3f7"
  chip: "#eef1f6"
  line: "#e6e9ef"
  border: "#cfd5df"
  land: "#e9ecf1"
  water: "#d3dae4"
  location-blue: "#1a73e8"
  dark-bg: "#0b1322"
  dark-surface: "#111c30"
  dark-sunken: "#17233a"
  dark-chip: "#1b2840"
  dark-line: "#1f2c45"
  dark-border: "#33425f"
  dark-board-panel: "#22385f"
  dark-seg-on: "#2b3e63"
  dark-ink: "#e9eef7"
  dark-ink-2: "#a3aec2"
  dark-ink-3: "#8d99af"
  dark-flash: "#3a2f12"
  dark-error: "#ff7a6e"
typography:
  display:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  pass-time:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  hero-time:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "40px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  board-time:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 800
    lineHeight: 1.1
    fontFeature: "tnum"
  title:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 800
    lineHeight: 1.25
  control:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.2
  body:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "tnum"
  meta:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.35
  chip:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 800
    lineHeight: 1
    fontFeature: "tnum"
  label:
    fontFamily: "Overpass, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.06em"
rounded:
  pin: "8px"
  segment: "9px"
  tile: "10px"
  md: "12px"
  chip: "13px"
  card: "18px"
  button: "22px"
  button-large: "25px"
spacing:
  hair: "2px"
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  gutter: "20px"
  section: "28px"
  tap: "44px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-board}"
    typography: "{typography.control}"
    rounded: "{rounded.button}"
    padding: "0 18px"
    height: "44px"
  button-route:
    backgroundColor: "{colors.board}"
    textColor: "{colors.on-board}"
    rounded: "{rounded.button-large}"
    height: "50px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.button}"
    padding: "0 18px"
    height: "44px"
  button-on-board:
    backgroundColor: "{colors.board-panel}"
    textColor: "{colors.on-board}"
    rounded: "18px"
    padding: "0 14px 0 11px"
    height: "36px"
  chip-now:
    backgroundColor: "{colors.now-red}"
    textColor: "{colors.on-now}"
    typography: "{typography.chip}"
    rounded: "{rounded.chip}"
    padding: "0 9px"
    height: "26px"
  chip-go:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.on-amber}"
    typography: "{typography.chip}"
    rounded: "{rounded.chip}"
    padding: "0 9px"
    height: "26px"
  chip-rest:
    backgroundColor: "{colors.chip}"
    textColor: "{colors.ink-2}"
    typography: "{typography.chip}"
    rounded: "{rounded.chip}"
    padding: "0 9px"
    height: "26px"
  pass:
    backgroundColor: "{colors.board-panel}"
    textColor: "{colors.on-board}"
    rounded: "{rounded.card}"
    padding: "16px 18px 17px"
  pass-go:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.amber-ink}"
    rounded: "{rounded.card}"
    padding: "16px 18px 17px"
  board-row:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.ink}"
    padding: "12px 0"
    height: "56px"
  board-row-changed:
    backgroundColor: "{colors.flash}"
  segmented:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink-2}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "3px"
  segmented-on:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.segment}"
    height: "44px"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
    height: "44px"
  savebar:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.on-amber}"
    typography: "{typography.control}"
    rounded: "{rounded.card}"
    padding: "8px 8px 8px 18px"
  map-pin:
    backgroundColor: "{colors.board}"
    textColor: "{colors.on-board}"
    rounded: "{rounded.pin}"
    padding: "4px 8px 3px"
  map-pin-pass:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.on-amber}"
    rounded: "{rounded.pin}"
    padding: "4px 8px 3px"
---

# Design System: Harangszó

## Overview

**Creative North Star: "The Departure Board"**

Harangszó treats nearby Masses and confessions as departures. Every surface is a gate board: a navy board carrying the title, the day and the controls, over white rows of times ranked by when they start. The chosen Mass is a pass, a ticket-shaped card with the church's real photo above a tear line. The world borrows the vernacular of station boards and boarding passes, not the vocabulary of piety: the church is present through its own photograph, the liturgical day line and the honesty of each time's source, never through ornament.

The system is calm and dense in the way a timetable is dense: one family (Overpass, a highway-signage grotesk), heavy tabular times, small uppercase column labels, hairline rows, greys for everything at rest. Colour is rationed to meaning. One amber says "leave now" or "this changed, look"; one red says "going on now" or "something failed". Everything else is navy, white and grey, so that the two signals are unmissable in sunlight and in a dark church.

The same world reaches every page: the public app (Indulások, Térkép, Keresés, Mentett, the church page), the parish portal, the admin and the legal page all put a navy board (header or rail) over a white work area of board-style lists. In the editors the amber means "changed and not yet saved" and is held until the save, then lets go.

**Key Characteristics:**
- Navy board over white rows; dark mode is the board at night (navy-black ground) with the same amber and red.
- One amber, one red, both carrying a single meaning each; greys for status at rest.
- Overpass only, self-hosted, tabular figures everywhere, four weights (400, 600, 700, 800).
- The pass: an 18px ticket card with a real photo, a dashed tear line with notches, labelled fields.
- Board rows: time | church + kind | walk | status chip, reranked in place by FLIP as minutes pass.
- Pills for buttons and status chips, 12px for fields and segmented controls, 18px for cards and sheets.
- Motion on a critically damped spring; press feedback on pointer-down; reduced motion is cross-fades only.

## Colors

A navy-and-white timetable with two rationed signal colours, amber and red, and a grey ladder for everything at rest.

### Primary
- **Gate Board Navy** (board): the board itself: the header of Indulások, Keresés, Mentett and the church page, the portal header, the admin rail, the desktop tab bar, the map's time pins and cluster circles, the toast and offline note, the app icon's ground. Also the primary button on white (Útvonal, the chosen day, a pressed tile, Mentés) through the ink/primary tokens.
- **Board Panel** (board-panel): the raised layer on the board: segmented controls and buttons on the header, the active desktop tab, the pass when it is only "the next one" (measured from a chosen town, not the visitor's position).
- **On-Board Whites** (on-board, on-board-muted, on-board-soft): title text, the day/time/place line and liturgical line, unpressed segments.

### Secondary
- **Leave-Now Amber** (amber): the one alert colour. On the public app it marks only the Mass to leave for now, and only when measured from the visitor's own position: the amber pass, the amber "indulj HH:MM" chip (within 15 minutes), the pass's map pin, the mini pass on the map. It also marks change: a board row whose status changed flashes amber and settles to pale **Held Amber** (flash) until the next tap or key. In the portal and admin it marks unsaved edits: the pale amber row or card, the amber time on the week board, the amber dot on a section tab, the amber save bar. Text on amber is always dark (on-amber, amber-ink, amber-meta, amber-status); the pass's photo ground on amber is a deeper amber (amber-photo-ground). Selection highlight and focus rings on the board are amber too.

### Tertiary
- **Going-On Red** (now-red, #e5483a darkened to reach 4.5:1 with white): the "most tart" chip while a Mass or confession is going on, problems first in an admin meta line, error text and borders, and the save bar when a save fails. In dark mode error text lifts to dark-error; the chip keeps now-red.

### Neutral
- **Timetable Ink** (ink): text, names, times, focus ring on white, the primary button's fill.
- **Status Grey** (ink-2): kinds, meta lines, column labels, walk minutes, resting chips' text.
- **Quiet Grey** (ink-3): inactive tab labels, past times, the "nothing more today" map dot.
- **White Rows** (bg, surface): the page and the rows; cards, fields and the map's floating controls.
- **Pressed Panel** (sunken, chip): segmented-control trays, action tiles, a pressed row, the resting status chip, today's row in the week table.
- **Hairline** (line) and **Field Stroke** (border): row separators, the tear line on white, column rules; field and select outlines, the off toggle.
- **Grey Map** (land, water): the map's ground and water; tiles are fully desaturated (Leaflet: grayscale filter; Google: saturation −100 with POI and transit hidden).
- **Location Blue** (location-blue): only the visitor's own position dot on the map, white-ringed, the convention every phone map uses. Nowhere else.

Dark mode remaps the neutrals (dark-* tokens) and lifts the board panel (dark-board-panel) and pressed segment (dark-seg-on); the board navy, amber and red keep their values and meanings. The primary button and map pins invert to light ink on the night board.

### Named Rules
**The One Amber Rule.** Amber means "leave now" or "this changed", nothing else. On the public app it appears for "leave now" only when the distance is measured from the visitor's own position; from a chosen town the pass is navy and says "Következő".

**The Red Means Now Rule.** Red is for something going on at this moment ("most tart") and for errors. Never for emphasis, never for a kind of service.

**The Kinds Are Words Rule.** Mass, confession and adoration are told apart by their word, never by colour. Shared tokens that once carried kind colours resolve to ink and grey.

## Typography

**Display Font:** Overpass (with system-ui, sans-serif)
**Body Font:** Overpass (with system-ui, sans-serif)

**Character:** One highway-signage grotesk for everything, so the app reads like a public timetable: heavy tabular times, plain words, small spaced capitals for column labels. Self-hosted variable woff2 (latin and latin-ext, Hungarian ő ű in latin-ext), no third-party font request; the upstream "·" was re-classed from a combining mark to a base glyph so " · " keeps its width in every meta line.

### Hierarchy
- **Display** (800, 28px, 1.1, −0.01em): the board's title ("Indulások", the portal's church or screen title, the admin's church name).
- **Pass Time** (800, 34px, 1, −0.02em): the pass's departure time. The map's mini pass uses the same voice at 28px.
- **Hero Time** (800, 40px, 1, −0.02em): the next time in the portal's live preview.
- **Headline** (800, 22px, 1.2, −0.01em): the church's name on its page, sheet titles, event date numerals.
- **Board Time** (800, 18px, 1.1): the time column of a board row; 17px in the church page's day list and fields.
- **Title** (800, 17px, 1.25–1.3): fold summaries, empty-state headings, section headings in admin and portal.
- **Name** (700–800, 15–18px): a church in a row (700, 15px, at most two lines), on the pass (800, 18px).
- **Control** (700, 15px): buttons, segments, tabs, field labels at 14px.
- **Body** (400, 15px, 1.4): running text, field input values; prose blocks cap at 34–62ch.
- **Meta** (600, 13–14px, 1.35): kinds, walk, addresses, the header's day line, credits at 11px.
- **Chip** (800, 12px): status chips and counts.
- **Label** (700, 11px, 0.06em, uppercase): board column labels (IDŐ / TEMPLOM / SÉTA / ÁLLAPOT, NAP / IDŐPONTOK, TEMPLOM / IDŐPONT) and the pass's field labels (IDŐ · ALKALOM · TÁV · SÉTA).

### Named Rules
**The Four Weights Rule.** 400 running text, 600 meta, 700 labels and controls, 800 times, names and headings. No other weight on any page, and no synthesized weights (tests/helpers/type-check.mjs checks every element).

**The Tabular Rule.** Every figure is tabular, forced on every element, so times and distances line up in columns and do not jitter when they tick.

**The Labels Are Columns Rule.** Small uppercase text names a column or a field of data. It never sits over a heading as a category tag. The one line above the pass's time is its live status ("Indulj 17:58", "Következő", "Most tart"), the pass's own status field.

## Layout

Phone first. The public app is a full-height scrolling column over the map with a 60px tab bar (plus the safe area) at the bottom: Indulások · Térkép · Keresés · Mentett, line icons over 12px labels, the current one in ink. Térkép hides the column and shows the map with a floating search field (top, 12px inset), the zoom/locate stack (right) and the mini pass (bottom, above the tab bar). From 900px the column becomes a fixed 420px panel on the left with the tabs in its 64px navy top bar (pressed tab = board panel tile), and the grey map fills the right.

The page gutter is 20px; cards (the pass, actions, the 7-day strip) sit 16px in; map overlays sit 12px in. Board rows are a four-column grid (56px time | flexible church | 36px walk | 86px status, 8px gaps); list rows drop to three columns (56px | flexible | 64px distance). Rows are at least 56px; every control is at least 44px to tap, even when drawn smaller (36px board buttons, 34px filter chips and 30px week-board times extend their hit area invisibly).

The portal is a 1160px work area under the navy header, a bottom tab bar on phones and navy tabs in the header from 980px, where the live preview becomes a 340px sticky column. The admin is a navy rail, a church list and the open church. Sheets are bottom sheets on phones and centred 620px panels from 640px. The week board switches by container width: one time per 44px line below 520px, a 110px day column above.

## Elevation & Depth

Mostly flat and tonal: the navy board and its lighter panel carry the hierarchy, white rows are separated by hairlines, pressed states sink into the sunken grey. Shadow is reserved for things that float over other content.

### Shadow Vocabulary
- **Lift** (`box-shadow: 0 6px 20px rgb(0 0 0 / .14), 0 1px 3px rgb(0 0 0 / .1)`; dark: `0 8px 24px rgb(0 0 0 / .5), 0 1px 3px rgb(0 0 0 / .4)`): the map search field, map controls, the mini pass, the church page's pass overlapping the navy band, centred sheets, toasts, the offline note, the save bar.
- **Rest** (`box-shadow: 0 1px 3px rgb(0 0 0 / .16)`): the pressed segment's white tile, the toggle knob.
- **Separation** (`box-shadow: 0 -2px 8px rgb(0 0 0 / .06)`): the top edge of a phone bottom sheet.
- **Pin** (`box-shadow: 0 2px 6px rgb(0 0 0 / .22)`): map time labels and cluster circles.

### Named Rules
**The Floating-Only Rule.** A shadow means "this floats over something else". Rows, cards in a list and the pass on the board stay flat.

## Shapes

Three radii plus the pill. Fields, selects, segmented trays, action tiles, the map search and controls, toasts and admin cards use 12px; the segment inside a tray 9px; date tiles and day-picker squares 10px; map pins and week-board time buttons 8px. Cards and sheets (the pass, the mini pass, the save bar, photo frames, sheet tops) use 18px. Buttons, status chips, filter chips and counts are pills (radius half their height: 13px on 26px chips, 18px on 36px board buttons, 22px on 44px buttons, 25px on the 50px Útvonal).

The pass carries the world's one silhouette: a dashed 2px tear line between photo and body with a 20px round notch cut in from each side in the page colour (on the white church page each notch is ringed with a hairline so it still reads as cut). Map pins are rounded labels with a 5px triangular pointer whose tip is the church; the pointer can sit on any side of the label. Photo credits sit in a bottom-right tab with only the top-left corner rounded (8px) on a translucent navy veil.

## Components

### Buttons
- **Shape:** pills (22px radius at 44px height).
- **Primary:** navy ink fill, white text, 700 15px, 0 18px; on the night board it inverts to light fill, dark text. The church page's Útvonal is the one large primary (50px, 25px radius, 800, with a line icon); the pass's Útvonal is a white pill on navy, a navy pill on amber.
- **Secondary / Danger:** white with the field stroke; danger keeps the stroke and turns its text red. Hover (pointer devices only) darkens the stroke to quiet grey.
- **Quiet:** underlined ink text, a sunken background on hover.
- **On the board:** board-panel pills (36px drawn, 44px tapped) and 40px round icon buttons (Vissza).
- **Press:** scale to 0.92–0.98 instantly on pointer-down, spring back over 250ms. Disabled is 45% opacity.
- **Action tiles:** sunken 12px tiles with a 22px line icon over a 12px 700 label (Hívás, Honlap, Mentés, Megosztás, Javítás); a pressed tile (saved) turns primary with a filled icon.

### Chips
- **Status chips:** 26px pills, 800 12px. "most tart" white on red only while it goes on; "indulj HH:MM" dark on amber only from the visitor's own position and within 15 minutes; otherwise grey on the pale chip ("N perc", "HH:MM-kor", "1 óra 12 p").
- **Filter chips** (portal, admin): 34px outlined pills, 600 14px grey; pressed = navy stroke on the pale panel, ink 700.
- **Meta lines are not chips:** list metadata is plain grey 13px words joined with " · ", a problem first in red, a pending decision in ink.

### Cards / Containers
- **The pass:** see Signature Components.
- **Mini pass** (map): 18px card on Lift; white by default, board panel when it shows the pass, amber when that pass is measured from the visitor's position; a hairline-separated second row for the next item.
- **Admin and portal cards:** white, 1px hairline, 12px radius, 14px 16px padding; changed and unsaved = pale amber. Portal cards bleed 12px past their text so the amber never sits on the letters.
- **Folds:** hairline rows with an 800 17px summary, a count pill and a chevron that rotates on the spring; they glide open where the browser can animate to auto.

### Inputs / Fields
- **Style:** white, 1px field stroke, 12px radius, 44px minimum, 400 15px values, 700 14px labels above, grey 13px hints below.
- **Focus:** the stroke turns ink with a 1px ink ring; the board's search field takes a 3px amber ring.
- **Error:** red stroke, red ring on focus, red hint.
- **Time entry:** 54px boxes with the time in 800 22px.
- **Toggle:** 48×30 track, grey off, primary on, the knob slides on the spring.
- **Segmented control:** a sunken 12px tray, 3px inset, the pressed segment a raised white tile (Rest shadow); on the board the tray is the board panel and the pressed segment pure white with navy text.

### Navigation
- **Tab bar (phone):** white, a hairline on top, 24px line icons over 12px 700 labels; inactive quiet grey, current ink; the icon dips to 0.9 on press.
- **Tabs on the board (desktop, portal from 980px, admin rail):** 14px 700 on-board-muted words with 18px icons; current = a board-panel tile, white text; focus rings amber.
- **Underlined tab row** (portal and admin sections on white): the current tab ink with a 2px ink underline; a section holding unsaved changes carries an 8px amber dot.
- **Church page:** a navy band with Vissza; the pass overlaps it by 48px.
- **Language switch "HU · EN":** two words joined by a grey " · "; the current one in ink 700 (white on the board), not underlined; the other an underlined 600 link; each reaches 44px to tap. In the footer of Indulások and Mentett, at the right end of the desktop top bar (13px; the tabs keep their whole labels, the room coming from the gaps between them) and in the reading pages' header before the wordmark.

### The Pass (signature component)
The chosen Mass or confession as a ticket: 18px radius, 16px from the column edge, a 128px real photo (188px on the church page) with its credit always visible, the tear line, then the body: the uppercase status line, the time (34px 800), the church name (800 18px, balanced), "kind · distance · walk" in meta, and Útvonal as a pill on the right. Board panel navy with white type when it is only the next one; amber with navy type when it is the one to leave for from the visitor's position. On the church page the pass is white on Lift with labelled fields Idő · Alkalom · Táv · Séta divided by hairlines, then the status chip and notes. No photo = the pass without a photo block, never a placeholder picture.

### Board Rows (signature component)
The departure board under the column labels: time 800 18px | church (700, at most two lines) with the kind in grey ("gyónás 18:15-ig") | walk ("7 p", km beyond 30 min) | the status chip. Rows are kept by key; each minute they rerank by FLIP from where they are (350ms on the spring). A row whose status changed flashes amber and settles to Held Amber over 1.1s and holds it until the next tap or key. A pressed row sinks to the sunken grey instantly. Search results, saved churches and the admin list are the same board with fewer columns; the admin's open church is the navy row.

### Week Board (signature component, portal and admin)
A printed timetable: NAP / IDŐPONTOK labels, the day name in grey 700 in a left column, the times as borderless text buttons "07:00 mise" (time 800 ink, kind 600 grey, same size), a quiet "+ időpont" at the end. Hover, focus and press take a sunken 8px background. Unsaved: the day's row pale amber, the changed time solid amber with dark text. After a save the amber fades out over 600ms (none under reduced motion).

### Save Bar (signature component, portal and admin)
A fixed amber 18px bar at the bottom (max 620px, on Lift): "N nem mentett változás" ("N változás" under 460px) with a navy 800 Mentés pill. Undoing every change hides it. A failed save turns it red with the reason on top. It rises 16px into place over 220ms.

### Map Pins
Navy rounded time labels (800 13px, 8px radius, a 5px pointer onto the church, Pin shadow). The pass's church is amber, labelled "time + name", and only from the visitor's own position. A church with nothing more today is a white label with grey text; zoomed out, churches are 11px dots ringed in the page colour, the pass's dot 15px amber; clusters are navy circles with white numerals ringed in the page colour. Selected = a 3px navy outline. Stacking from the bottom: dots and grey labels, clusters, time labels, the selected church, the visitor's dot, the pass's church on top. The pass's label takes the free side of its church (above, below, left, right, or reaching out sideways from its pointer), keeping off the visitor's dot, other labels and the overlays; clusters under it step out of the way.

### Icons
Line icons drawn on a 24px grid, 1.9 stroke, round caps and joins, currentColor; 24px in the tab bar, 22px in tiles, 18px on board buttons. Filled only to show a pressed state (a saved bookmark). The app icon is a white church bell on the board navy.

### Motion
A critically damped spring (no overshoot; a sampled linear() curve with a cubic-bezier(.2,.8,.2,1) fallback) at 350ms for the church page entering from the right and leaving the same way, row reranking and sheets. Tabs cross-fade in 150ms. A new pass rises 8px into place (220ms); a tapped day's times slide in 12px from the side of travel (200ms). Press feedback starts on pointer-down and never locks input. Reduced motion: 150ms linear cross-fades only, no transforms, no flash, no glide.

## Do's and Don'ts

### Do:
- **Do** put every surface's identity on a navy board (header, band or rail) over white rows with hairline separators.
- **Do** keep amber for "leave now" (from the visitor's own position only) and for changed or unsaved things, with dark text on it.
- **Do** keep red for "most tart" and errors.
- **Do** set times in Overpass 800 with tabular figures, and keep to 400 / 600 / 700 / 800.
- **Do** name board columns and pass fields with 11px uppercase labels at 0.06em.
- **Do** show the church's real photo with its credit visible, or no photo at all.
- **Do** keep every control at least 44px to tap, extending small drawn controls with an invisible hit area.
- **Do** give press feedback on pointer-down and move things on the critically damped spring; fall back to 150ms cross-fades under reduced motion.
- **Do** load Overpass from fonts/ only, with the patched "·" glyph, and bump the service worker's font cache when a file changes.

### Don't:
- **Don't** colour a service kind; Mass, confession and adoration are told apart by their word.
- **Don't** use amber on the public app for a pass or pin measured from a chosen town; that pass is navy.
- **Don't** put an eyebrow or kicker over a heading; small uppercase text names a column, a field, or the pass's live status.
- **Don't** add a coloured side stripe to a row or card; state is a fill (pale amber, sunken grey, the navy open row) or a chip.
- **Don't** use 300 or 500 weights, synthesized bold, or any family but Overpass.
- **Don't** request fonts from Google Fonts or any third party.
- **Don't** shadow rows or in-list cards; shadows are for floating things.
- **Don't** turn list metadata into pills; it is grey words joined with " · ".
- **Don't** use location blue for anything but the visitor's own position dot.
