<!-- Copyright (C) 2026 Manuel Herrador Muñoz
     SPDX-License-Identifier: AGPL-3.0-only -->

# Design

`ui-ux-pro-max.md` is what [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) (MIT) generated for
"remote access developer tool dark oled". This page says what we use of it and what we changed. If they differ, this
page counts. The rules are in `web/style.css`.

**Kept:** one narrow column and one large button per screen, at most three short facts, "Step 2 of 3" on every step,
JetBrains Mono with IBM Plex Sans, visible focus, 8 px rhythm, movement of 150 to 300 ms, icons instead of emoji.

**Changed**

| What | Why |
|---|---|
| Red on black instead of its slate and green | The name, and the wish of the author |
| Headings in IBM Plex Sans, not in JetBrains Mono | Large text in a programmer's font looks technical, and this is for people who aren't. JetBrains Mono stays for the name, the digits and the link |
| No page about features before the start | People come here because somebody needs help now |

## Colours

| Name | Colour | For | On the background | On cards |
|---|---|---|---|---|
| `--back` | `#0A0A0B` | Background | | |
| `--card` | `#161214` | Fields, boxes, quiet buttons | | |
| `--head` | `#FF5C5C` | Headings, icons, digits | 6.5 : 1 | 6.1 : 1 |
| `--text` | `#FF6B6B` | Text | 7.1 : 1 | 6.7 : 1 |
| `--soft` | `#D95757` | Things of less weight | 5.1 : 1 | 4.8 : 1 |
| `--edge` | `#B03A3A` | Borders of everything that can be pressed | 3.3 : 1 | 3.1 : 1 |
| `--button` | `#C4121F` | The one main button, with white text | white on it 6.1 : 1 | |
| `--hair` | `#3A1418` | Decoration only | | |

A test computes these numbers from the style sheet: 4.5 for words, 3 for borders.

## The line

One drawing goes along the whole way: the phone of the helper, the computer of the person, and a red line between them.

| | The line |
|---|---|
| Start page | Flows, to show the idea |
| Waiting | Dotted |
| The six digits | Dotted, with a lock in the middle |
| Paused | Dotted again, and the phone is empty |
| Sharing | Flows from the computer to the phone, and the phone shows the same window |
| Clicking and typing | One drop flows each way |

It says in a picture what is happening, so nobody has to read a status. It has 2 KB and moves only for people who
haven't asked their device for less movement.

The brand mark is a drop with a mouse pointer cut out of it.

## The question, and the small window

- "Who wants to see your screen?" has two buttons that look the same. No red button, because that one always means "go
  on". It asks who the person is and not who phoned first: a son may phone his mother, and scammers let people phone
  them.
- After "Someone who contacted me" there is no button any more. Whoever was wrong gets a new link from the person they
  know.
- The small window has one line and two buttons. It has a thick red frame while the screen can be seen, and a thin one
  during a pause.

## Clicking and typing

- The person has one button for it below "Stop" and "Pause", never above them. While there is a question or something to
  do, that box is the only thing below them.
- "Yes, let them" is red like every button that goes on, and "No" stands next to it with the same size.
- The small window can't hold the question. It says that there is one, and "Answer" leads back to the page.
- For the helper, the other screen gets a thin red frame as long as their hand counts there.
- A phone has a row of keys that its keyboard doesn't have, in one line that can be pushed aside. Ctrl and Alt stay
  pressed until the next key, and look pressed.
- Tips stand on top of the picture for 8 seconds, and never catch a click.
