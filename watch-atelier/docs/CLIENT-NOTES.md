# Client notes: the checklist every change is measured against

Every item is something the client said. Nothing here is optional. An agent that finishes work
reports, item by item, what it verified in a real browser and what it could not.

## A. What the product is
1. English, super luxurious.
2. Not a configurator around a ready watch. The person describes the watch in words, from a blank
   page or a template, and iterates until the design is final.
3. Truly manufacturable: case, glass, movement, strap, stones, every choice is a real combination.
4. Watchmakers bid with price and finish level; the client chooses.
5. Logins for clients and watchmakers, Gmail sign-in, every step of the order, chat, photo upload.

## B. Chat and understanding
6. Iterate in place. A request changes the watch on screen. Never move the client to a
   "Choose a direction" page. Other ideas are optional, shown at the side.
7. Do what is asked. The only reason to say no is that it cannot physically be built or fit
   together; then say exactly why and give the closest version that works. "Not in our list" is
   never a reason. Hebrew (Aleph-Bet) numerals were the example, not the limit.
8. Do not ask a clarifying question when the meaning is reasonably clear ("skeleton" means the
   movement and dial). Do it, then offer the other reading.
9. Never say "the picture cannot show this" for something the client asked for: the picture must
   show it. A skeleton request must show a skeleton.
10. Much more creativity, in every type of watch, not only skeletons. Three ideas are three
    different ideas.
11. Communication is realistic, beautiful and detailed, like a master watchmaker.
12. Recommendations and the watchmaker's sheet carry every technical detail and step.

## C. How the watch looks
13. Minimum level: the client's reference photos (engraved gold, openworked bridges, wheels,
    jewels, blued hands, chapter rings, alligator straps, studio light). Real depth, not flat.
14. Photo-quality pictures (Google image service) and the 3D view must actually work for the
    client, not only in tests.
15. "Super mega details" in the watches.

## D. Screen and layout
16. Chat narrower; the watch gets most of the screen.
17. The chat opens, closes and resizes the way the client moves it, and stays that way.
18. Everything on the site aligned and consistent.
19. Every control explains itself. The old "Reconsider a detail / Lock what you love / Your
    versions" block was not understandable.
20. Picture upload works perfectly (button, drag, paste).
21. An inspiration gallery of different watches to start from.

## E. The client's own catalogue
22. Every user has their own catalogue of every design they created, always, without pressing save.

## Still open with the client
- "My backpack is 400" (unclear dictation, asked, not answered).
- Permission to put the site online (needed for Gmail sign-in and photo pictures).

## F. Added later by the client
23. The library ("My designs" and any list of watches): watches are far too big and the page is
    not nice to look at. Use a tidy grid of modest cards (about 220 to 280 px wide, watch picture
    about 200 px tall), consistent heights, clear names and actions.
24. The menu is misaligned with the page content. Header, menu and page content share the same
    left and right edges and baseline on every page and width.
25. The details are "awful": every page is checked for spacing, alignment, sizes and consistency.
26. The look is generic "AI luxury" (black, gold, Cormorant). A new, creative, ownable identity
    is being designed (lighter, more colour, distinctive type, still luxurious). Until it is
    chosen, keep all colours, fonts, spacing and radii in CSS variables so it can be swapped.
27. The watch pictures must have the depth of the photo-quality pictures made in chat.
    Photo-quality pictures for the starting designs are being generated into
    public/img/watches/ (index.json maps id to file); use them where they exist.
