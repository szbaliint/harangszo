# Recon: msevpraze.cz (Catholic Mass times in Prague), for Harangszó

Clean-room notes from a reading of 6 public pages on 2026-12-01 (listed at the end). Only what the site *does* is
recorded here, in our own words. Nothing of theirs (text, photos, data, name, look) goes into Harangszó.
No terms of use or reuse restriction was visible on the pages read.

## Scope

- **App / platform:** msevpraze.cz, a public website (English UI under `/en`, Czech under the root).
- **Slice:** its whole public feature set; it is a small site with one core loop.
- **For:** Harangszó, which does the same job for all of Hungary (~4,800 churches against their ~49 in central Prague).

**Core loop:** open the site → today's Masses / confessions / adoration in the area, sorted by time, from now on →
tap a church → its next Mass, directions, its week → go.

## Sources

| source | url | what it gave |
| --- | --- | --- |
| home (today) | https://www.msevpraze.cz/en | the core loop, the filters, the FAQ, the day's Gospel link |
| churches | https://www.msevpraze.cz/en/churches | list grouped by district, thumbnails, "nearest" |
| map | https://www.msevpraze.cz/en/map | map + district list with next Mass and walking time |
| about | https://www.msevpraze.cz/en/about | sourcing, weekly re-check, volunteer project, corrections |
| a church | https://www.msevpraze.cz/en/churches/sv-ludmily-vinohrady | the church page's fields |
| Mass in English | https://www.msevpraze.cz/en/mass-in-english | language landing page, visitor notes |

## Screens

| ID | screen | route | purpose | key components | states seen |
| --- | --- | --- | --- | --- | --- |
| S01 | Today | `/en` | every slot today, by time | day tabs (today + 6 days + "other"), type tabs (Mass / Confession / Adoration), area select, language select, "from now", slot list, FAQ, Gospel of the day link | filled |
| S02 | Churches | `/en/churches` | browse churches | grouped by district, thumbnail, name, address; "by area" / "nearest" | filled |
| S03 | Map | `/en/map` | where | map, district list with next Mass + walking minutes | filled |
| S04 | Church | `/en/churches/<slug>` | one church | hero photo + credit, name, address, district, next Mass, Directions, Parish website, week view with Mass / Confession / Adoration tabs and slot notes, about blurb, nearby churches with walking time, source + "checked" date, report a mistake, "on the map", see-also links | filled |
| S05 | Category landing | `/en/mass-in-english`, `/en/confession`, `/en/sunday-mass`, language, season and feast pages | a ready-made filtered list for one question | weekly list, getting-there and etiquette notes | filled (English only read) |
| S06 | Reflections / Readings | `/en/reflections`, `/en/readings` | daily Gospel and outside reflections | links out | not read |
| S07 | About | `/en/about` | trust: who, where data comes from, how often checked | text, feedback form link, email | filled |

## Flows

```
F01 Visitor finds the next Mass now
    S01 (today, from now) -> S04 -> Directions          happy path: 2 taps
F02 Planner checks Sunday
    S01 day tab Sunday -> S04                           2 taps
F03 Tourist wants a Mass in their language
    any page "Mass times by category" -> S05 (e.g. English) -> S04
    edge: language Mass only some weeks (notes on the slot)
F04 Find confession
    S01 type tab Confession  (or S05 confession page)
F05 Report a mistake
    S04 -> external feedback form
```

Harangszó today: F01 is 0 taps (the board opens on it), F02 is Keresés -> day select -> row (3), F03 has no direct
route (Keresés -> További szűrők -> Mass type), F04 is 1 tap (Gyónás segment), F05 is 1 tap (Javítás, in-app form).

## Components

Day tabs (7 + other), type tabs, select (area, language), toggle (from now), slot row (time | church | note),
church card with thumbnail, hero photo with credit, week view with type tabs, "nearby" list with walking minutes,
category link list, FAQ accordion, feedback link.

## Inferred data model

```
Church   slug, name, address, district, lat/lon, photo (+credit, licence), website, about text,
         source_url, checked_at                                   confidence: high (S04)
Slot     church, kind (mass | confession | adoration), weekday or date, start, end?, language?,
         note ("first Sunday only", "in Advent", "except summer holidays")   confidence: high (S01, S04)
Category key (language | day | season | feast | district), title, filter it stands for   confidence: medium (S05 links)
```

Harangszó's model already covers all of this and more (seasons, nth-week and fortnightly rules, movable feasts,
dated weekly schedules, own feasts, celebrant, place elsewhere).

## Cannot be cloned (skip)

- Their Prague church data, photos, about-texts and FAQ wording (their content).
- Third-party reflections, videos and podcasts (owned by their authors; at most we link out to Hungarian sources).
- Their name, logo, look and copy.

## Size

S01–S07 map onto 4 existing Harangszó screens plus 2 new ones (language/category landing via shareable filter links,
an "Útmutató / GYIK" visitor page). Hardest parts: (1) an English UI for visitors (Harangszó is Hungarian-only today;
all UI strings, dates and the liturgical names would need an English set); (2) daily readings reference without a
lectionary dataset (link out instead); (3) category presets that stay correct for feasts and seasons.
Size: **M** (a few weeks) with the English UI, **S** without it.
