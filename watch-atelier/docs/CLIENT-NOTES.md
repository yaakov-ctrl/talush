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

## G. Added later by the client (items 28 onward, in the order given)
28. Brand name chosen: "Trait". Type direction: "think about Swatch... more new age, not old
    cigar". Light AND dark mode. Simple, intuitive, minimum confusion, "not a bunch of words
    and colors".
29. Zoom "really in" on the watch.
30. Product page: click the watch itself to change that part. "Similar ideas" prominent.
31. Chat must not assume 18K gold or any tier; ask or assume a sound middle and say so. Size is
    flexible. Every component goes through a process once the look is agreed (movement origin
    Swiss / Japanese / Chinese, etc.).
32. Colours: say a colour, then play with it smartly. Not "7 million bullets of colour".
33. The site must say with "super clarity": the system makes sure the watch can really be
    produced, and verified watchmakers send proposals.
34. Home page was "way too boring, no watch photos": photo-led, exciting.
35. My designs: one card per watch, versions inside. "Keep the same logic on versions, it is
    good."
36. Movement in plain words: how it runs (battery / automatic / hand-wound) and where it is
    made (Switzerland, Japan, China...). "Must be like this."
37. Every component shows what watch buyers actually care about (research it). "Add
    everything. Don't decide over yourself. Edit smartly so it's not overwhelming."
38. Watchmakers are "reliable and verified", from all over the world; the client chooses where
    offers come from.
39. Engraving on the side, the back, the dial (logo or sign). "They need to see how that
    looks." "I need to see exactly 100% how that's going to look." The chat never says "Done"
    for something that is not drawn.
40. Knock-on effects: "put the crown on top" must consider the strap and the top. "Adjust,
    come up with ideas, ask questions."
41. 3D: tilt up and down, move, full screen; click parts in 3D; a way to just look with no
    highlights ("give me this option to choose how to look").
42. The buckle must be changeable.
43. Home copy: "Short! Catchy!" Three points: design anything; it works (every part checked);
    it gets made (by verified professionals).
44. "Save to my designs" button in a clear place; clicking it starts a new collection (card).
45. Personalisation: more options; a W on the front with NO plate below; "Can I describe it?";
    the crown-end engraving must look real (sunk into a flat end, upright, centred). Two
    attempts were rejected: "This is not a fix."
46. Watchmaker side: complete logic aligned with what the customer sees; communication;
    payment and when it goes through; trust on one side, security on the other; the watchmaker
    uploads his work process; the customer talks to him through the site.
47. The facts strip note row "is a mess": tidy.
48. Why is the 3D less real than the home-page photos? Wants: download a "super high-quality
    photo similar to the homepage" of the design to share and get feedback; and see the design
    at that quality on the product page after changes.
49. Every watchmaker has a page about himself that he builds: own picture, workshop pictures,
    experience, story text; inspired by how serious watchmakers present themselves.
50. Full flexibility: "I do [not want] fixed colours, fixed stuff. Just give all the options."
    "Full flexibility as long as it's doable for the watchmaker. In anything." Failures seen:
    white tooth-shaped inlays on the case side (got a zigzag engraving + note); purple hands
    (drawn blue); numbers as lions (kept numerals); a lion drawing on the dial (drew a crown
    as stand-in: never use stand-ins); crystals (dumped into a note, then swapped for lab
    diamonds); "one blue crystal, one white" alternating (not drawn).
51. Ideas "very limited, need to be much more creative" (white sporty watch with a wild touch
    of colours only coloured the hands and stitching). "Bolder" must be visibly bold.
52. "Remove the quartz and 100 m, don't replace it with anything": the chat talked about the
    movement and removed nothing. Every printed text is removable. The chat must never ignore
    a request.
53. Caseback "Yoav & Noam 2026" was cut off on the arc ("oav & Noam 202") while the chat said
    it was fine. Text always fits; the chat checks the real result.
54. Chat replies: no unrelated lines (the wrist-size sentence after unrelated requests), short,
    and say whether a limit is the drawing's or physics'.
55. Still unanswered by us: "My backpack is 400" (meaning unclear); the domain for "Trait";
    hosting is free while testing, pay only when live.
