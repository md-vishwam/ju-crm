# JU Customers: how screens look and work

Every screen follows these rules so nothing drifts. Change a rule here first, then the screens.
Anyone building in this repo (people or AI agents) reads this before touching a screen.

## 1. Page header: one component, same place everywhere

Every page starts with `<PageHeader>` (`src/components/page-header.tsx`). Never hand-build a page title.

- **Left:** a back link when the page sits under another (`← Customers`), the title (with a status pill
  beside it if the thing has one), and one line underneath: what the page is for, or its key facts.
- **Right:** the page's actions. At most two.
  - The main action is the **solid** button (`btn`, coral) and sits **last, on the far right**.
  - Any other action is **outlined** (`btn-line`) and sits to its left.
- On a phone the actions drop below the title. Nothing scrolls sideways.

## 2. Adding things

- A list page (Inquiries, Trips, Customers, Packages, Suppliers, People) adds things with a button in the
  header, labelled `+ Add a …`. The button opens **its own page** (`/…/new`) with the form.
- **Never an always-open add form on a list page.**
- Small additions to one thing (a task, a note, a traveller, a supplier request) live **inside the
  section they change**, behind a `+ Add a …` or `Add a …` link that opens the form in place.
- The add page has a back link to the list, and its submit button says what it does (`Add supplier`,
  `Send invitation`), never just "Submit".

## 3. Under the header, in this order

1. Messages (`<Notes>`): green for what happened, red for what went wrong.
2. Search: the field, then any filters, then an outlined `Search` button, then `Clear` when searching.
3. Tabs, as pills, with counts: `Open (3)`.
4. The list or content.

## 4. Buttons and links

- **One solid button per area.** Everything else is outlined or a plain underlined link.
- Buttons say what they do: `Add task`, `Hand over`, `Mark as sent`. Not "OK", "Submit", "Save changes" when something more exact exists.
- While working, a button shows what it is doing (`Adding…`) and can't be pressed twice.

## 5. Lists and empty states

- Tables: dark header row, the first column is the link to the thing.
- When a list is empty, say so and say what to do: "No suppliers yet. Add the first one with + Add a supplier."

## 6. Colour

- Staff screens are teal and coral (`.theme-staff`), so they never look like Partners (navy and gold).
- Pages customers see (their private link, Plan a trip) are Journeys Unlimited navy and gold (`.theme-brand`).
- Use the theme colours (`navy`, `gold`, `sand`, `card`, `line`, `ink`, `muted`). Never write a colour value in a component.
- Status pills use the stage colours in `src/lib/inquiry-rules.ts` (inquiries) and `src/lib/trip-rules.ts` (trips).

## 6a. Inquiries and trips

- An **inquiry** is talking and quoting; a **trip** is what it becomes once it is won. They are separate
  lists, pages and records. Never show trip things (money, documents, the JU trip number's details) on an
  inquiry, or quoting things (packages, supplier requests, versions) on a trip: link to the other instead.
- Both pages share the same boxes where they mean the same: `TeamBox` (who looks after it, tasks) and
  `History` (notes and what happened), in `src/components`.
- A trip's status is never chosen from a list: it follows the dates. Only Cancel is a button.
- Undoing sits behind a plain link in the Status box that says when you would use it ("Cancelled by
  mistake?", "Started by mistake?"), with one line on what will happen and an outlined button.
- A form that can be refused after it is sent keeps what was typed (`useActionState`, as in the trip
  and inquiry forms), and says nothing was saved.

## 7. Words

- Plain words. No jargon, no codes, no technical terms on screen.
- Messages say what happened and, if something went wrong, what to do next.
- Australian spelling.

## 8. Before calling a screen done

- It uses `PageHeader`, and its actions follow sections 1 and 2.
- It fits a phone (390 px wide) with every form open.
- It is checked in a real browser, not only in code: `npm run browser-check` (see the README), and
  look at its screenshots. Add a check there for anything that only shows with JavaScript on.
