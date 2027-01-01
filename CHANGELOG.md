# Changelog

What has changed in openCUBE BIM that its users see, newest first and by release. It is the app's What's new (File >
What's new), with the notes this edition's plugins bring: `node tools/readme.mjs --write` writes this file from
`src/ui/whatsnew.ts` and the plugins' `whatsnew.ts`, so a change is described there and not here. Versions follow
semantic versioning, as `CONTRIBUTING.md` (Versions and releases) says.

## Unreleased

### 2027-01-01: IFC files say which walls join

- An exported IFC file, and a project saved as IFC, now say which walls join and at which end (IfcRelConnectsPathElements), so that other IFC programs can read the connections instead of working them out.

### 2027-01-01: Cut a model from every side on a phone or a tablet

- Cut, in the viewer on phones and tablets, opens the model along its height, its length and its width, and from both ends of each. Choose a direction and drag an end of the line inwards. The cuts add up, so you can leave one room, or a slice of the building.
- Drag the middle of the line to move a slice through the building. Whole shows all of it again.

### 2027-01-01: The viewer on phones and tablets shows what each view holds

- In the viewer on phones and tablets, Layers lists what an elevation or a section looks at, and Zoom and a double tap go to the thing itself there. In a view of one storey, Layers, Cut and Walk offer only what is in it.
- Every view fills the screen when it opens, after a double tap beside the model, and when the phone is turned. A plan can no longer shrink out of sight.

## 1.0.0 (2026-12-31)

The first release: building information modelling that runs in a desktop browser, as free software under the AGPL-3.0-only.

A building is modelled in 3D, storey by storey, from walls and curtain walls, doors and windows, slabs, roofs, stairs, ramps, railings and rooms, structural framing and foundations, ducts, pipes and electrical services, terrain and masses, and objects made in the Object Editor. Plans, sections and elevations are drawn from the model, with dimensions, tags and text; schedules list its elements; a view prints, or exports as a PDF.

Projects are saved as IFC4 files that other openBIM programs open, and that open again here as the same project. IFC files from other programs can be imported, a DXF drawing linked or a PDF page put under a plan, and the model exported as OBJ. What you make stays on your computer: projects, settings and autosaves are kept in the browser.

The app is a small kernel and plugins, and anyone can write a plugin for it (`docs/PLUGIN-TUTORIAL.md`). Its interface is in English only, for now.

From this release on, a project you save opens in every later 1.x release, and what the stable part of the plugin API and the actions offer stays as it is until 2.0.0. The provisional part of the plugin API, which most plugins use too, can still change in any release (`CONTRIBUTING.md`, Versions and releases).

Below are the changes users have seen on the way to it, newest first.

### 2026-12-31: Rooms beside a column have the right area

- Where a column that bounds rooms stands in a wall, the rooms on both sides end at it. Before, a room could run on through the column into the next one, and both read the area of the two together, or a room's area could leave the column out. Areas in your projects may change.

### 2026-12-31: A viewer for phones and tablets

- openCUBE BIM is made for laptops and desktops, and now says so on a phone or a tablet. There it opens as a viewer: open a sample or a file, turn the model with one finger, move and zoom with two, and tap an element for its details. You can cut the building open, measure, walk through it, and look at its plans and sections. Nothing in the viewer changes your project.
- The viewer's tools are in a bar along the bottom. Tool position, in its menu, puts them behind one round button or in a column at the side.
- The viewer's menu also opens the full editor on the small screen, and the main menu there goes back to the viewer.

### 2026-12-30: Railings turn on landings, and wall layers close at windows

- Railings on a stair that turns now follow the edge of its landing. Before, they cut across the landing, where people walk. Their balusters now reach down to the treads.
- The steel sides of a stringer stair now go on round its landings and meet the next flight and the floor. Before, they stopped at each landing.
- A wall type now has Wrap Layers at Openings and Wrap Layers at Ends. Its outer finish, its inner one or both then turn in round doors and windows, or at an open end, so that its insulation does not show there. In new projects the cavity wall wraps both at openings. The types in the projects you have stay as they are until you turn it on.
- A railing can be a handrail on a wall, held by brackets: use the new type Handrail on Wall - 900, or turn on On a Wall (Brackets) in a type of your own.
- The 3D view no longer draws stray lines across a wall between windows that stand in a row.
- The sample office, clinic and hospital are more carefully built: stairs with handrails that join, guard rails round stair openings, copings on parapets, walls that go down to the ground, and chairs that face their desks.

### 2026-12-30: Close any tab from the tab itself

- Where views or panels share a space as tabs, each tab shows a cross while the mouse is over it, which closes that tab and leaves the one in front where it is. It takes the place of the cross at the far right, which stays where there is one tab. On a touch screen the tab in front shows its cross. From the keyboard, Delete closes the tab that has the focus.

### 2026-12-30: A main menu in groups, and a logo that leads to the start screen

- The menu under the file badge shows all of its entries at once, in groups with pictures: files, export and import, objects, the project, the interface and help. The theme is chosen in it.
- The openCUBE BIM logo at the top left opens the start screen. Your project stays open behind it: Back to it, or Escape, returns to it.

### 2026-12-30: A start screen for large monitors

- The start screen fills a large monitor: up to 18 recent projects, or the sample models where you have few. Each project is shown by a picture of its model, taken while it is open, so one you have not opened since this update shows a cube.

### 2026-12-30: Where the site turns it on, its page counts visits

- Where the site that serves openCUBE BIM turns on Google Analytics, its page counts visits: when, for how long, the site you came from, your browser, device and rough place. It is never told the name of a project or a file, what you type or make, or who you are. The app you run yourself counts nothing.

### 2026-12-30: Tell us what you think

- Feedback, at the top right, opens a report on GitHub, or an email, about a problem or an idea. You see everything before it goes, and your project and a picture of the view go only if you add them.

### 2026-12-30: Long terrains keep their levels, and glazed facades with detailed outlines open at once

- A long, narrow terrain, such as a corridor of many kilometres, again has a point along its boundary for each step of its survey. Since 17 December the points were spread more thinly there, and levels near the boundary could be out by tens of centimetres. Where a boundary is so much longer than its survey that its points are still spread out, Model Checks now says so.
- A terrain boundary that crosses the triangles of its survey hundreds of thousands of times is not drawn, and Model Checks says why; one given as more than 1,000 shapes is refused as the project is opened. Before, such a file could stop the page for a minute.
- A glazed facade with many panels and an outline of thousands of points is worked out in well under a second. Before, it could stop the page for a minute or more each time it was drawn. Its panels are the same as before. An outline whose edges run through more panels than can be worked out is drawn as a plain curtain wall, and Model Checks says why.
- A glazed facade set in a wall is held to the same limits where its outline is cut from the wall. One that crosses itself more than 1,000 times is not drawn, the wall is drawn without that opening, and Model Checks lists both with the reason. Before, such a file could stop the page for two minutes with no message.
- What an IFC file may ask Import IFC to build now depends on its size: 10,000 items and 20,000 triangles for each kilobyte, and at least 100,000 items and 400,000 triangles whatever its size. A file of 9 KB that placed 4.6 million boxes stopped the page for 40 seconds, and is now refused at once, with the element and the limit named. The densest of fifty sample files from other programs asks for one item and 55 triangles a kilobyte.
- Import IFC builds a solid once where a shape lists many solids made of the same faces in the same style, and says so. A file with 20,000 of them stopped the page for half a minute, and now opens in about a second.

### 2026-12-30: Choose your own shortcuts

- Keyboard Shortcuts (Views > Workspace) now changes them: press a shortcut to give the command another, or + to add one, letters or keys held with Ctrl or Alt. It says when a key is taken, and puts one or all of them back.
- File > Set Up the Interface exports your settings and shortcuts as a file, and imports them in another browser.

### 2026-12-30: Set up the interface your way

- Your first project asks how you like to work, and File > Set Up the Interface asks again at any time: the ribbon, Minimal or the new Tool palette (drawing tools at the left, panels at the right), light or dark, tool names on or off, what the mouse does, shortcuts of two letters or one, and the command line shown or hidden. With the mouse over tools wider than the window, arrows scroll them. Someone new is asked before the tour too, which then follows the layout, the mouse and the shortcuts chosen.

### 2026-12-30: A sample clinic, a sample hospital and a new sample office

- There are two more sample projects, a clinic of two storeys and a hospital of seven levels. Each has a glazed entrance hall under steel trusses, clad fronts, a concrete frame on its foundations and the ground around it, and ducts, pipes, medical gases, sprinklers, cable trays and equipment modelled and joined up. There are plans for every storey, 3D views, sections and schedules, and everything in them can be changed. Open sample model, on the start screen and in the File menu, offers them and the sample office.
- The hospital is a large project, of about 18,000 elements: its whole model takes a few seconds to appear, and changes to its ducts and pipes take longer than in the clinic.
- The sample office has a new design: a white upper floor with a balcony over dark brick, tall windows, a green roof with solar panels, and a garden round it. Its foundations are in the ground, out of sight.

### 2026-12-30: A tour

- Take the tour, on the start screen and in the File menu, is a few short steps: draw a wall, add a door, look around, open another view, change something and save. It runs in the project you have open, or in a new one. Each step lights the part of the window it is about, and says so when you have done it. Next goes on either way.

### 2026-12-30: A start screen

- openCUBE BIM opens on a start screen. The project you left is one press of Enter away, with your other recent projects under it, each marked where it has work that is in no file. Show all lists every one in detail, with a box to find one by name, number or client: this browser now keeps up to 50 of them, not 6. New Project, Open and the sample are there too, and you can drop a file anywhere on the screen to open it.
- Loading the page again goes straight back to the project you were in. To always start in a project, clear the box at the foot of the screen, where the light and dark themes are too; File > Start Screen shows it at any time.
- Your name is no longer asked for before you can start. The start screen has a field for it, and in a project the circle at the top right changes it.

### 2026-12-30: Drawing in the 3D view works again

- Walls, columns, beams, slabs, roofs, stairs, pipes, ducts and the rest can be drawn in the 3D view again, and snap there as in a plan.

### 2026-12-29: Text is darker in the light theme

- In the light theme, the text of the ribbon, the panels, the menus and the dialogs is darker, its labels and hints most of all, and its thinnest text a little thicker again. The dark theme is as it was, and so is what you draw and print.

### 2026-12-29: Text is thicker and darker

- The thinnest text of the ribbon, the panels, the menus and the dialogs is drawn a step thicker, and the grey of labels and hints is darker in the light theme; in the dark theme the grey of hints is lighter. What you draw and print is as it was.

### 2026-12-28: Where the site turns them on, the app reports its own errors

- Where the site that serves openCUBE BIM turns on error reports, the app sends one by itself to the people who run the site when something goes wrong: what kind of error it was, where in the app's code, the version, the browser and the email address the site signed you in with. It never holds a file or its contents, a name you gave anything, or what you typed or clicked. The app you run yourself reports nothing.

### 2026-12-28: The app takes your name from the site that serves it

- Where the site that serves openCUBE BIM gives your name, the app takes it and does not ask for it. It is on your profile picture, your changes and your projects from the start, and so in the IFC and PDF files you export; Project Details changes or clears it there. A name you type in the app stays. Anywhere else the app asks for your name, as before.

### 2026-12-18: The command line reads 2,5 m as a length

- On the command line, a number with a decimal comma and a unit, such as 2,5 m, is the length 2.5 m, as in any length field. Before, it was read as the point x 2 mm, y 5 m. A comma between two numbers with no unit after them, such as 12000,4500 or 2,5, is still a point, x and y, and so is one with three digits or more after the comma, such as 1,500 m, or with # before it.

### 2026-12-18: Objects and outlines are made alike on any computer

- Whether a custom object's form, or a slab's outline with many holes, is made no longer depends on how fast or busy the computer is: since 16 December one that took more than a second could be refused on a slower computer and made on a faster one. What is refused now depends only on its points, holes and crossings, and Model Checks always says what is wrong with an outline.

### 2026-12-18: Outlines with finely rounded corners are drawn again

- A slab, floor, roof or sketch whose points are bunched, such as a large slab with corners rounded in thousands of points, is drawn again. Since 17 December such an outline could be found too much work to make out, and was not drawn.

### 2026-12-18: More crafted projects are refused before they can freeze the app

- A terrain boundary with spikes that cross it more than 1,000 times is not drawn, and Model Checks says why. Before, such a boundary could keep the page busy for a minute or two.
- An element whose outline and holes, or an object whose sketch loops, have more than 25,000 points in all is not drawn, and Model Checks says why; the project opens and the element is kept as it is. Before, 1,000 holes of 10,000 points each were worked out, and could fill the page's memory each time the element was drawn.
- A wall whose edited profile crosses itself more than 1,000 times is not drawn, and Model Checks says why. Before, such a profile could keep the page busy for most of a minute each time the wall was drawn.
- An older custom object's extrusion is held to the same limits as any sketch, and an object's forms are made up to 200,000 faces in all; the forms past that are not made, and say why. Before, such an object could freeze the app for minutes as it was opened.
- An object's void forms cut the forms they reach up to 5,000 faces in all; past that, a form is left uncut, and the Object Editor says why. Before, a void and a form of 12,000 faces each kept the page busy for 20 seconds each time.

### 2026-12-18: An IFC project file that cannot be read whole is not opened

- An IFC project file holding an element another program added whose geometry is more than can be built is not opened, and the project you have open stays as it was. Before, the file opened without that element, and saving it then wrote the file back without it.

### 2026-12-17: IFC files that list one shape many times open quickly

- Import IFC builds an item that a shape lists more than once, at the same place, only once, and says so: a file whose terrain listed one surface 20,000 times stopped the page for half a minute, and now opens in about a second. A file whose shapes list more than 100,000 items in one shape or 5,000,000 in all, or whose geometry has more than 10,000,000 triangles in one element or 30,000,000 in all, is refused with the element named, and the project is left as it was.

### 2026-12-17: Terrains whose boundary is far from their points open at once

- A project with a terrain of more than 1,000,000 survey points is refused as it opens, with a message naming the terrain and the limit, and the project you have open stays as it is.
- A terrain whose boundary runs far from its survey points opens in a second or two. Before, a few survey points in a boundary hundreds of metres round could keep the page busy for half a minute and fill its memory, or stop it with an error. The points put along a boundary between its corners are spaced further apart where there would be more than 5,000; its corners are kept as they are.
- A terrain whose boundary crosses itself more than 1,000 times is not drawn, and Model Checks says why. Import Survey Points refuses a file of more than 1,000,000 points.

### 2026-12-17: Crafted outlines and objects no longer freeze the app

- A slab, floor, ceiling or roof whose outline takes too much work to make out (one that goes round thousands of times, each time a little off, or thousands of holes laid almost one on another) is no longer drawn, and Model Checks says why, in under a second. Before, opening such a project could freeze the app for minutes. An outline with a few points far from the rest is worked out as quickly as any other.
- A custom object's form may have up to 100,000 faces: a revolve, sweep or extrusion of more is refused, and says how many it would have. So is a sketch whose loops cross one another more than 1,000 times. Before, such an object could freeze the app for minutes as it was opened.

### 2026-12-17: A length such as 1,500 is no longer read as 1.5

- A length typed with a comma before exactly three digits, such as 1,500, 1,000 or 1,500 mm, is not read, because it could mean 1500 or 1.5: the app says so and asks you to type the one you mean without the comma. Before, it was read as a decimal comma, so 1,500 became 1.5 mm in a project in millimetres. A decimal comma before any other number of digits is still read: 1,5 is 1.5, 0,25 is 0.25 and 2,5 m is 2.5 m.

### 2026-12-17: Models placed in map coordinates stay where they are

- A project opens with every element where it was saved, however far from the origin: a model imported from IFC with its site at a northing of 5,000 km, or a survey imported without moving it, keeps its coordinates when it is saved and opened again, or opened from its autosave. Before, coordinates further than 1,000 km out were brought to 1,000 km as the project opened, which moved such elements and could turn a grid into a line of no length.

### 2026-12-16: Notes that say what this app does

- The notes in New 2D View, New Legend, Opening View, Colour Fills, a schedule's Table Style and Settings > Selection say what the app does with a view: it shows, prints and exports it. Before, some spoke of placing views on drawings the app does not make. Export PDF with no view open asks you to open a view.
- The Object Class and Properties of a custom column, beam or footing no longer lists a property that nothing in the app used.

### 2026-12-16: More of the app works from the keyboard and with a screen reader

- The lists of Materials, Filters, Dash Patterns, Colour Fills, View Standards and Profiles now work from the keyboard: Tab reaches the row picked, the arrow keys, Home and End move between the rows, and Enter or Space picks one. A screen reader reads each as a list.
- A screen reader now reads the Project Explorer as a tree: each item by its name, with its place in the tree and whether it is open. Before, the items reached it as unnamed text.
- The small buttons of the ribbon, its more-choices arrows and the undo history arrows are now at least 24 pixels across, easier to hit; the ribbon is 8 pixels taller for it. Buttons such as Edit... in Properties now say what they edit to a screen reader, and the avatar colours and some muted text are darker, easier to read.
- A length can be typed with a decimal comma: 2,5 m is 2.5 m. A comma beside a point (1,250.5) is not read.
- The panel shown when no view is open no longer keeps the recent projects themselves in memory, only their names: it reads the one you click from the browser's storage.

### 2026-12-16: A damaged or crafted project no longer freezes the app

- A project or an object file with an outline, a hole or a sketched loop of more than 10,000 points, or with more than 1,000 of them in one, is refused as it opens, with a message that says so. An outline that goes round the same points again and again, holes repeated, or points that double back on themselves are worked out once. Before, such a file could keep the page from answering for minutes.
- A slab, ceiling or roof whose outline crosses itself more than 1,000 times is not drawn, and Model Checks says why. Before, working it out could take minutes.
- A project whose section has a name that is not text (a number, say) opens, with that name as text. Coordinates and lengths further than 1,000 km from the origin are brought to 1,000 km as a project opens. Before, the first stopped the project from opening.

### 2026-12-09: A damaged element no longer stops the rest

- A wall, a beam or a grid that has lost an end in its project file, or a column or a room that has lost its point, is now left out of what needs it, and moving, mirroring, selecting, trimming and drawing the rest go on. Before, such an element could stop the command that reached it.

### 2026-12-09: IFC exports the right way out

- Every solid in an IFC export now has all its faces looking outward. Before, one end of most of them (a wall's, a column's, an object's) looked inward, and some, drawn the other way round or mirrored, were inside out altogether, so a program that hides faces seen from behind showed holes in them, or one that measures a solid from its faces got its volume wrong. The 3D view here showed them whole all along.
- An elbow onto a run too short for its bend (a short drop to a diffuser) no longer folds through itself on the inside of the bend: it keeps a radius of at least half the duct or pipe across, and reaches past the short run. The branch of a tee is no longer inside out in an IFC export where its run was drawn towards the tee.

### 2026-12-09: More of the app for the keyboard and screen readers

- The tabs along the top of a frame (its views and panels) are reached with Tab: the arrows move along them and Enter or Space opens one.
- A screen reader names every field and check box of Graphic Settings, the Object Editor and Properties, every menu, and every frame's tabs; icons that only decorate are no longer read out.
- Text that says a warning or that all is well (unsaved changes, "No errors", the Object Editor's state) is darker in the light theme, so it can be read as well as the rest.

### 2026-12-09: The project's keys beside the Object Editor

- With the Object Editor minimised to its bar, or floating while you work in the project, the project's keys work: Escape ends Place Object, and Ctrl+Z, Delete and the other shortcuts act on the model. Before, they did nothing until the editor was closed.

### 2026-12-09: Files that stopped the app open

- Another web page can no longer show the app inside itself (in a frame), and the rules for what the page may load now cover the parts that read IFC and PDF files in the background too.
- An IFC file whose arc is trimmed at an angle far beyond a turn only once the file's angle unit is applied (a unit of 1e300 radians, say), or that writes a point inside an arc's trims, no longer stops the import: the arc is read within one turn, and a point written there is left out.
- A mass has at most 1,000 floors in all, however many groups its floor stack lists: a project file that lists tens of thousands of them no longer runs the browser tab out of memory.

### 2026-12-09: IFC files with many types import faster

- Importing an IFC file with many types (a type for each wall, as some programs write them) is about three times faster: a 47 MB file with 2,200 wall types in about 10 seconds instead of 32. Each type it makes no longer sorts all the project's types again. Lists of types, such as the Project Explorer's, are sorted once until a type changes, not each time they are drawn.

### 2026-12-09: Smoother 3D views on large projects

- A 3D view of a large project, and a section or elevation, gets each frame ready in far less time as you turn the model round, pan or zoom: it no longer works out again, before every frame, where each element is, as they stay where they are. On a model of 15,000 elements that took about 9 milliseconds of every frame; it now takes about 1.

### 2026-12-09: Edits in a large model are faster

- Moving or changing a wall in a building of many storeys works out again only the walls that can join it, those whose heights overlap its own, instead of the walls in the same place on every storey. A wall that stands through two storeys still joins the walls of both.
- Moving a wall, or dragging one of its ends, takes with it the walls joined to it on its own storey only: the walls of the storeys over and under it that end at the same points stay where they are (before, they moved with it). A wall standing through two storeys still takes the walls of both with it.
- After an edit, the 3D view builds and colours again only the elements the edit changed, and picking with the pointer keeps what it knew of the others: before, every element of the model was looked at again and coloured again.
- A floor plan, section or drafting view in a tab behind another is drawn again when its tab is shown, not after every edit while it is hidden.

### 2026-12-09: A project closed no longer stays in memory

- Opening another project lets go of the one before: what its 3D view, sections and plans kept of it is given back, on the graphics card too. Before, a large project kept most of its memory after another was opened, and each project opened added more, until the page slowed down or the browser stopped it.
- After an IFC file is imported, the memory reading it took (as much as the file's size, or more) is given back. Before, it was kept until the page was reloaded.

### 2026-12-04: What could be drawn only in part is said

- An element drawn only in part is said when it happens and listed in Model Checks (File > Checks) with the reason, as one that could not be drawn at all already was: an outline that could not be worked out (one with a point far beyond the model, say), or 3D parts that could not be made. Before, it was drawn without that part, and only the browser's console said so.
- A view printed or written to PDF that could not be drawn, or only as an image where its lines could not be worked out, says so when it is made.
- A slab whose recess could not be cut is listed in Model Checks with the reason. It is drawn without the recess, as before.
- A glazed facade whose grid could not be laid out is listed in Model Checks with the reason. It is drawn as a plain curtain wall, as before.
- A terrain whose grading could not be worked out is listed in Model Checks with the reason (it is drawn ungraded, as before), and so is one whose surface could not be made from its points, which is not drawn.

### 2026-12-04: Fixes to exported files

- An exported IFC file names the layers of a wall, floor, roof or ceiling type that has no family by the type's name. Before, they were named "undefined:" and the type's name.
- A view printed to PDF names the project's author (Project Details) as the PDF's Author, and no one when that is empty. Before, it named whoever had started the app.

### 2026-12-02: Fixes from a review of the plugins

- Escape in a dialog's find box (Find a type in Type Settings, Find a property) empties the box, instead of closing the whole dialog and losing what was changed in it. Escape in an empty find box closes the dialog as before.
- Escape while you sketch an outline in the Profile Editor stops the sketch, as the prompt says, instead of closing the editor and losing the profile.
- In a section, a dimension to a wall's face or top, or to a slab's top or underside, follows that edge when the wall or slab is made thicker, higher or lower, not only when it moves. Both faces of one wall can be dimensioned there (its thickness), and so can the cut edges of slabs and roofs.
- A section with Clip View on draws the cut of walls, slabs and roofs inside its crop only, as it draws the model beyond, on screen, printed, in a PDF and in a DXF. Before, the cut of what ran on past the crop was drawn whole, far outside it.
- Mirror turns an aligned dimension over with the points it measures, in place and as a copy. Before, one at an angle kept its direction and read another length: a dimension of 1000 at 30 degrees read 500.
- Mirror turns a placed object over as a mirror would, in place and as a copy: a chair, bed, sofa or water closet keeps its back where the mirror puts it (before, it came out facing the other way), and an object whose definition is not the same both sides comes out as its mirror image.
- After you open another copy of the same project, a section or elevation printed, exported as a PDF or a DXF, or placed elsewhere as lines shows the model beyond the cut of the project that is open. Before, it could show the lines of the copy opened first.
- A DXF drawn upside down (as some programs save a mirrored drawing) links where it was drawn: its blocks at their points and turned as drawn, and its ellipses, splines and multiline texts where the file puts them. Before, its blocks were drawn turned the other way at the wrong side, and those others mirrored.
- A spot height, a Slope Indicator or a Coordinate Label's elevation on a slab with a shape of its own (a corner lowered with Edit Shape, a fall to a drain) reads the slab's top where it is. Before, it read the slab as flat at its highest: the same height everywhere, and no fall.
- Import Survey Points, moving the survey near the project's zero, makes where it moved it from the project's survey point if it has none, so a Coordinate Label on the terrain reads the survey's own northings and eastings. Before, it read them from zero.
- Materials: a Transparency typed and then Enter is kept, as a Name or a Layer is. Before, Enter pressed OK before the value was taken, and it was lost.
- A ZIP the app makes of several files (an export with its materials, say) says its names are UTF-8 and dates each file today, so a name with letters such as ß or é opens as it was written. Before, other programs could show such names garbled, and every file dated 1980.
- Floors in a mass's Properties gives as many floors as you ask on a mass of more than one group of floors (a podium and a tower): fewer than the podium has takes the tower off and the podium down. Before, the tower kept a floor, and 2 floors asked gave 4.
- A sketched mass with a courtyard, turned by a massing suggestion (Apply a Massing Suggestion, rotate), turns with its courtyard. Before, the courtyard stayed where it was, off the turned block.
- Mirror turns a column over as a mirror would, in place and as a copy: a steel angle comes out as its mirror image, in plans, in 3D and in IFC. Before, it came out turned, its legs the wrong way round.
- Mirror turns MEP fixtures and equipment over as a mirror would, in place and as a copy: a water closet or a basin keeps its back where the mirror puts it, against its wall, with its pipe connections there too (before, it came out facing the other way), and a fixture from a library comes out as its mirror image.
- Mirror turns a custom object over as a mirror would, in place and as a copy: one that is not the same both sides comes out as its mirror image, and is edited in place as it shows. Before, it came out turned.
- Mirror puts 3D Text where its mirror image would be, still reading forwards: on the same side of its line, facing the way its image faces, aligned the other way. Before, it came out on the other side of its line, and an upright text faced away.
- Import Survey Points, with a survey already imported, moves the next by the same amount (the project's survey point), so a survey of the land next door lands beside the first, and a Coordinate Label on it reads its own northings and eastings; the import's Move choice says so. Before, each survey was moved near the project's zero on its own, and they landed on top of each other.
- After you open another copy of the same project, a 3D view drawn as lines (in Hidden Line or Wireframe, printed, exported as a PDF, and in a DXF) shows the model of the project that is open. Before, it could show the lines of the copy opened first.
- A text or a block's attribute in a DXF drawn upside down (mirror writing, seen from above) is drawn in its place and reading forwards: running back along its line from where it ends. Before, it was drawn on the other side of its point, and one at an angle was turned the other way.
- A massing suggestion that changes a mass's floors gives what Floors in Properties gives: fewer floors than the groups below the top have takes the groups off from the top, so a ground floor of its own is kept. Before, the mass was given its first group's floors alone (three floors of shops, say, where the shops were the ground floor only).

### 2026-12-02: Fixes to IFC round trips and to opening projects

- A stair with a run of one riser (the last run, when one riser is left for it) comes back as a stair when its IFC file is imported, instead of as imported geometry: the walking line of that flight goes over its one step.
- A wall, slab or roof type exported to IFC comes back with the core it had when the file is imported. A core that is not the type's first structure layer, or that is several layers, was taken to be its first structure layer, and a wall drawn on its core's centre or face could come back drawn on another line.
- Import IFC reads where the file says the project is: its site's latitude, longitude and elevation, and its true north, go to Massing Settings (Location & Climate) of a project that has none of its own. A project exported to IFC and imported again keeps its place and its north.
- When a project fails to show as it is opened, the project that was open comes back as it was, not as a project just opened where the other failed before anything was told of it (its list of who changed what is kept, for one), and each change to it is handled once, not twice.
- Export IFC writes the true north set in Massing Settings (Location & Climate) where the site's latitude and longitude are not set too: it was left out until they were.
- Import IFC takes a wall, slab or roof type the project has only where its layers have the same core as well: one of the same name and layers but another core is no longer taken for the file's, which comes in beside it with its own core.
- Import IFC makes each flight of a stair as long as its risers make it, from the start of its walking line: a file whose walking lines run on to the landing, as some programs write them, no longer gives a flight one riser too many and a later one too few.
- A latitude entered without a longitude is no longer exported to IFC as a site at longitude 0: as Massing Settings has it, the site is set once both are.

### 2026-12-01: Fixes to saving, groups and copies

- A project opened or started while another was still being saved no longer takes over that project's file: Save asks where to save it, and never writes it over the other project.
- A pinned group stays whole: moving, nudging or deleting it no longer moves or deletes what it holds while the group stays, which shifted its other copies at the next Edit Group. In Edit Group its members are edited as before.
- A dimension copied, pasted, arrayed, mirrored or copied to storeys with the walls it measures measures the copies, not the originals, whichever was selected first.
- When this browser's storage is full and an autosave cannot be kept, you are told once, with what to do (save to a file, or free room in File > Browser Storage), and the next autosave keeps the whole project: a project brought back from it is one you had, never one missing the changes made in between.
- After a long session (a full undo history), Edit Group > Cancel again takes back what was done in the group, and Finish makes it one undo step.
- Deleting a storey deletes what was drawn in its views (text, lines, dimensions) with them, and whatever showed those views, instead of leaving it behind pointing at views that are gone.
- Duplicate with Annotations: a dimension of the view's own lines measures their copies in the new view, and a keynote on one of them is on its copy, instead of both pointing back into the view they came from.
- Walls copied in a 3D view or a section and pasted on their own storey keep their top storey, instead of being cut down to the storey above.
- Recent projects keeps two projects of the same name (two left as Project Name, say) as two entries: the second no longer takes the place of the first.
- A project saved in its compact form (one with a lot of imported geometry) opens whole when its file is named .zip, as a copy sent with a report is. Where only its project data was read, every imported mesh came back empty and saving it again lost them; that data on its own is now refused, with a note to open the whole file.
- An element of a layer a plugin adds without a name for one element is called by the layer's name in the hover card, the prompt and Properties, not "undefined".
- Copy to Storeys and Paste to Storeys put the dimensions, keynotes and other notes copied with the walls into the same kind of plan of the storey they land on (its floor plan, its ceiling plan), instead of leaving them in the plan they came from; one in a view of no storey is left out.
- With Pinned elements switched off for selection (status bar), a click or a window on a wall of a pinned group no longer selects the group: what a pinned group holds is pinned with it. In Edit Group its members can be selected as before.
- An arc with a very large angle (one a custom object's formula gives, say) no longer stops the page as it is drawn in a plan, a print, a tool's preview or the object editor: it is drawn as at most one turn, and one whose angles are not numbers is not drawn.
- A schedule's Function column shows what Properties shows for a type that has no function of its own (Exterior for a wall type, Interior for a ramp type), instead of nothing.
- Mirror with Copy turns an imported PDF's copy over, as mirroring the PDF itself does, instead of only moving it.
- Texts of a linked DXF that the drawing centres or right-aligns on their point are drawn so, instead of all starting at it.
- Importing a project file of this app as plain IFC (Import IFC, not Open) no longer gives the objects it makes the app's own record of each element as properties.
- Mirror with Copy turns the copies over as mirroring the elements themselves does: a keynote's leaders now point at the copy of its wall, not away from it.

### 2026-12-01: Fixes from a review of the code

- A schedule exported as CSV opens in a spreadsheet with m² and other letters as they are, and a mark or comment that starts with =, +, - or @ shows as text there instead of running as a formula.
- Rotate and Mirror turn a linked DXF with what is around it: before, they only moved it. Mirrored, its texts still read forwards.
- Import Survey Points reads files whose points are named (TP1, CP-04) in the columns you choose. Before, a name moved the other values a column along, and the terrain came out empty without a word.
- Print and Export PDF show the views of the project that is open after you open another copy of the same project. Before, they could show the views of the copy open before it.
- The local server (serve.py) serves the app only when it is opened as 127.0.0.1 or localhost, so a web page you visit cannot read its files by pointing a name of its own at your computer. On Windows, it no longer serves Python source or hidden folders asked for by another form of their names.
- Closing Import PDF with Escape or its × gives back the memory the PDF took, as Cancel does. Before, it stayed taken until the page was reloaded.

### 2026-12-01: IFC: types and stairs come back as they were, large and damaged files import safely

- A roof exported to IFC carries its type's layers, so other programs see its build-up, and Import IFC brings each layer back as it was (its function, material and thickness, and which is the core) instead of one layer of the core's material.
- Import IFC tells roof types apart as it does slab types, by their names and layers: two roof types as thick but named or made otherwise come back as two, not as the first of them.
- A wall type's Function goes with its walls to IFC, where other programs can show it, and Import IFC brings it back: a Retaining, Foundation, Soffit or Core-shaft wall type is no longer read back as Interior.
- Import IFC gives a material it adds the colour, transparency and class the file gives it, instead of guessing them from words in its name: a material whose name says nothing of what it is no longer comes in grey.
- Import IFC converts a large file to native elements without running the browser tab out of memory: the file is read as it is, not first copied as text twice over, which stopped the tab at about 100 MB.
- An IFC file with an arc trimmed at an angle far beyond a turn no longer stops the import: the arc is read within one turn, and one whose angles are too large to work with is left out.
- An arc in an object's plan symbol whose angles come out far beyond a turn no longer stops the page: it is drawn within one turn.
- An exported IFC file has the project's true north, as set with its location, instead of north always straight up. The site's latitude and longitude are always written in range: one a millionth of a second short of a whole second came out as a million millionths, which IFC does not allow.
- Saving as an IFC project file no longer fails for a project with a furniture object where placed objects are not loaded: the object is kept with the project's data, and opens again with it.
- Import IFC takes a wall, slab or roof type the project has only where both its name and its layers are the same: types made the same but named otherwise come back as themselves, not as the first of them.
- Import IFC reads the property sets an IFC type carries, where other programs often put them: a wall whose type says it is external or load-bearing (Pset_WallCommon) comes in so, and an imported object keeps its type's properties.
- A wall type with no Function set goes to IFC as Exterior, as Properties shows it, and so do the doors and windows in its walls, where they went as interior.
- Import IFC reads a stair the app exported back as a stair of its type: its runs, storeys, width and landings, and its type's risers, treads, waist, landing, nosing and materials. Each flight is written with its walking line, and the stair with an IFC stair type, so other programs see them too.

### 2026-11-29: Plain names, a neutral sample, and an unset site

- Materials and types have plain names that mean the same everywhere: Concrete Slab 150mm, Concrete Wall - 200mm, Metal - Steel, Porcelain Tile, Wood - Hardwood. A new project also starts with steel sections in plain sizes: I 300 x 150, H 300 x 300, C 200 x 75, L 75 x 75 x 8.
- The sample project is a plain Sample Office, and a new project's site is Not set until you enter its latitude and longitude.
- About says who makes the app and what files it saves projects as.

### 2026-11-28: The openCUBE mark

- openCUBE has its own mark: a slab with a square pit stepping into it, built on the CUBE mark. It is in the top bar and on the browser tab.

### 2026-11-28: Sharper text and icons

- Text in the ribbon, the panels and the dialogs is darker and fuller on a Mac: it is drawn with the system's own smoothing, not in thin grey strokes. Icons are a shade darker with slightly firmer lines, and the boxes around the ribbon's panels have a clearer edge.

### 2026-11-21: Large projects open with a progress panel, and the tab no longer stops

- Opening a project (File > Open, Recent projects, or the one brought back when the page starts) now shows each step in a progress panel with Cancel, and the page keeps responding. The open project stays as it is until the new one is ready, so Cancel loses nothing.
- Large projects open about three times faster: a 125,000-element project in about 7 seconds instead of 19, most of which the page spent frozen.
- Before opening, openCUBE BIM checks how much memory the project needs against what the browser tab has free. If it may not fit, it says so with both figures, and you can open it anyway, open it with no views open (which needs the least), or leave it. While it opens, it stops safely before the tab runs out of memory.
- If the tab stops while a project is opening, the next start does not open that project again by itself, so the tab cannot get stuck stopping at every start. It offers to open it with no views open instead.
- The first 3D view of a large project is made a part at a time with a note saying how far it has got, instead of freezing the page, and it uses about a quarter less memory.

### 2026-11-20: Changes in this update

- Import IFC shows each step in a progress panel with a busy cursor and Cancel. An import as a reference (and Link Model of an IFC file) reads the file in the background, so the page keeps responding.
- Choose several IFC files at once (one per discipline): they import one after another into the same project, each one undoable, with a summary per file and the reason if one fails. .ifczip files open too.
- Saving large projects is much faster and the files much smaller. Save asks where to save before it writes, and changes you make while it saves stay marked unsaved. If something goes wrong, openCUBE BIM says what and offers Save As or Download instead of losing your work.
- The autosave of a large project writes only what changed since the last one. File > Browser Storage shows what this browser keeps (autosaves, recent projects, copies of linked models) and frees what you no longer need.
- Large models stay responsive when you zoom, pan and orbit: elements that share a material are drawn together.
- While you move a very large model, the view draws a lighter picture (no edges, the smallest items left out, slightly softer) and the full picture returns the moment you stop.
- Quick properties under the pointer appear at once in large models, and large projects use about half the memory they did.

### 2026-11-20: Changes in this update

- Measure (MS) in 3D views snaps to corners, edge midpoints, and points on the edges and faces you can see, with a marker and the snap's name at the cursor.
- Edge Profile picks slab edges in 3D views: point at a slab's edge and it lights up, even under a wall or beam, then click to add it. Edge Profiles and recesses can be selected and edited in 3D too.
- Beam layouts: a Clear Spacing rule (the gap between beam faces) and a Direction Edge justification, and a layout's rules can be changed from any of its beams' Properties.
- Line Styles and Dash Patterns are large buttons on Settings > Lines (and on Drafting > Lines & Hatch), and search finds them as line patterns or line types.
- The Object Editor and Custom Objects pick materials from the searchable material list.

### 2026-11-18: Faster edits on large projects

- On a large project an edit works out again only what it reaches: changing a wall's height takes a few milliseconds instead of a fifth of a second, and renaming a room one.
- Renaming or changing a view or a schedule, no longer makes every plan draw itself again.

### 2026-11-17: Changes in this update

- Opening a file that cannot be made a project now says why, and the project you had open stays open.
- Starting or opening another project while this one has unsaved changes keeps this one, as it is, at the top of Recent projects on the start page.
- If this browser's autosave cannot be restored when openCUBE BIM starts, it now says so and keeps the autosave aside instead of writing over it.
- Undo now takes away a wall you drew even after you changed its shape, such as straightening an arc. Before, it could stay, reported as changed by others.
- A command that fails after it has started now says why, instead of failing without a word.
- The keyboard works the control it is on: Tab moves between controls, Enter and Space press the one in focus, Delete no longer deletes the selection from there, and the arrows stay in an open menu instead of moving what is selected.
- Dialogs are announced as dialogs, keep the focus inside them and give it back when they close. Escape closes only the dialog on top, even from a field in it, and a question closed that way counts as Cancel.
- A command clicked twice before its dialog appears opens it once.
- A project file of the wrong shape is refused, with the reason, before it replaces the project you have open. If a project fails as it opens, the one you had stays.
- Saving over a file that can no longer be written now says so, and downloads a copy instead.
- Plans no longer freeze on coordinates that are not numbers, and very large ones no longer bring up error boxes. One element whose 3D shape cannot be made no longer empties the rest of the 3D view.
- A slanted or tapered wall thinner than 10 mm now stands upright, instead of freezing the plan.
- A ceiling grid spacing of 0 or less means no grid, and a grid too dense to see is not drawn. Grid Spacing no longer takes a value below 0.
- Balusters stand at least 10 mm apart, and Baluster Spacing refuses less, instead of filling the memory.
- Maximum Riser Height and Minimum Tread Depth refuse values below 50 mm, such as a height typed in metres, which made a stair of thousands of risers.
- A roof slope of 90 degrees or more is refused, and one in a file is drawn at 89 degrees.
- Facade grid lines closer than 50 mm are not drawn, instead of taking minutes, and the 3D view redraws a facade when its type changes.
- Doors and windows redraw in 3D when their type changes, such as the frame or the leaf.
- A file that is not an IFC file, or one cut short, is refused at once instead of freezing the app. An element another program copied, its property sets and all, is read as something added.
- OBJ files are written whole whatever form a material's colour is in.
- Importing a PDF with no pages says so.
- Walls that end at one point in a T or a cross, such as a wall split where another meets it, now close the point: the walls running straight through go on as one, and rooms there are found.
- Editing walls and beams in a large model is many times faster: an edit works out again what it touches, found near it, instead of looking through the whole model.
- Menus, the Project Explorer and the ribbon's tabs work from the keyboard: the arrows move through them, Enter runs a command, opens a view or opens a tab, Right and Left open and fold the Project Explorer, and Escape gives the focus back.
- Each project you work on, in each browser tab, now keeps an autosave of its own, so two tabs no longer write over each other. When the app starts, the newest is restored and the others with unsaved work are offered. File > Recover Autosaved lists them all, to open or delete.
- Closing or reloading a tab that has unsaved work now asks first.
- A sloped roof is now as thick as its type measured square to the slope, as it is built, instead of measured straight up. On a steep slope its top is a little higher than before.
- If an IFC file did not finish opening last time (the page may have stopped responding), opening it again offers to read it in the background first. This takes longer, but the page keeps responding, and a file that cannot be read is refused with the reason instead of stopping the page.
- Model Checks is many times faster on a large model: at 8,000 walls it takes a fraction of a second instead of several.
- A 3D view no longer builds what it hides: anything you hide in the view takes no memory until it is shown.
- Undoing a delete puts the elements back where they were in the order of the project (which draws first in a plan, and the order in the file), not after everything else.
- The app's typefaces now come with it instead of from a font service on the internet, so it looks the same without a connection and asks nothing of other sites as it starts.
- Undo takes far less memory: it keeps what each edit changed rather than two copies of the element, so editing a very large element, such as a detailed terrain, many times no longer runs out of memory.
- On windows 900 px wide or less, such as phones and tablets, the panels fold away so the view has the whole window, and a new Panels button in the project header shows and hides them. Save stays in view, and the Selected tab no longer hides under the Minimal UI switch.
- Slabs and ceilings (and rafts, and roofs drawn by outline) whose outline crosses itself, or whose holes cross the outline, lie outside it or overlap, are now made of the area they actually enclose, and Model Checks points them out.
- A model placed at survey coordinates, far from the project's zero, now looks steady and whole in 3D views, plans and sections, and picks and measures to the millimetre.
- Three or more walls that meet at one point at any angles, as in a Y, now join there without a gap, so the rooms between them are found.
- The ribbon no longer shows empty panels for tools this edition does not have.
- A raft keeps the holes drawn in it with the Raft sketch: they are cut from it in plans, 3D, sections and IFC, and its area and volume leave them out.
- After an edit, a plan draws again only what the edit changed, so the plans of large projects keep up while you work.
- A wall that ends against the side of another at an angle, or in a building turned off the plan axes, now always splits the rooms on its two sides; before, the two rooms were often found as one.
- Undo in a project shared live puts what it brings back in its place for everyone, and every copy of the project keeps the same order of elements.
- Rooms are found many times faster on a large storey: 1,200 walls take a tenth of a second instead of four.
- Leaning walls that meet at a point with others close it in 3D, with no thin gaps between them.
- The walk view's map, Tag All and the annotations in a plan draw again only what an edit changes, several times faster on a large project.
- A slab, ceiling or roof whose holes share an edge, such as a plaza round buildings side by side, is a closed solid: the holes are cut as one.

### 2026-11-16: Changes in this update

- A keynote placed on an element now moves, rotates and mirrors with that element in a plan, its arrow staying on it, and copying both keeps them together.
- A project that uses tools this build does not have now opens with everything in it. Those elements are drawn as they were saved and can be selected, hidden, moved, rotated, mirrored, copied and deleted, and Properties shows their values, read-only, with the tools they need. Opened again where those tools are, everything done to them is applied, and nothing is lost.
- When the app cannot start, the page now says why.

### 2026-11-15: Changes in this update

- The commands of a plugin are listed after the built-in ones in command search.

### 2026-11-14: Changes in this update

- Glazed facades have a real grid now. In Type Settings each direction has its own layout (Every Spacing, Number of Lines, Equal Up to Spacing or None) and where it is measured from. Profile bars can take any profile from Profiles or stay a rectangle, with bars round the border, and panels can be glass, solid or empty. Select a facade and use Edit Facade Grid (FG) to add, drag or delete grid lines, give a line its own profile bar or none, and set each panel.
- Segments On/Off (AS) on the Selected: Glazed Facades tab: click a piece of a grid line between two crossings to take it out with its profile bar, and the panels either side become one. Click the dashed piece to put it back.
- Edit Wall Outline now works on glazed facades. Draw a gable, a slope or an opening and the grid, panels and profile bars are clipped to it, with a profile bar along the new outline. A facade set into a wall cuts the same shape out of the wall.
- Two more ways to make a roof, under the Roof button on Architecture > Elements. Roof by Profile (RX) draws the roof line in a section or elevation and runs it to a depth you can change later. Roof on Face (RU) lays a roof type on faces you click in 3D, such as the top of a mass, and follows them when the mass changes. Both work with roof types, schedules and Connect Top/Bottom.
- Edge Profile (EP) on Architecture > Elements: click edges of slabs in a plan or 3D, top or bottom, and a profile runs along them with mitred corners. It comes with an upstand, a downstand, a fascia, a drip edge and a recess that cuts into the slab, and follows the slab when it changes.
- Set Working Plane (WP) on Architecture > Working Plane: each view keeps its own working plane, a storey and an offset, a reference line, or a face you pick. 3D Lines, 3D Text and objects go on it, and the view shows it as a grid in 3D or a line in plans and sections.
- Beam Layout (BY) on Structure > Elements: sketch a boundary or pick walls or a slab, choose the edge the beams run along, then the spacing (a spacing, a number of beams or a spacing at most), the beam type and the height. The beams are real beams that follow every change to the layout.
- Edit Object on a built-in door, window or piece of furniture now opens an editable copy in the Object Editor, the same shape driven by its sizes. Change its forms and properties, then Add to Project, and the elements you had selected switch to it.
- Measure in a 3D view now also shows the X, Y and Z parts of a finished measurement, beside its length.

### 2026-11-14: Changes in this update

- View Standards (VS) keep a view's settings under a name: Graphic Settings, filters, scale, Level of Detail, visual style, Plan Cut Range, Colour Fill and more. Make one from any plan, section or 3D view, apply it once, or let views follow it so later changes reach them all. Views > Standards, or right-click a view in the Project Explorer.
- Temporary Settings (TV) let you try changes on a view, alone or starting from a View Standard, then put it back exactly as it was. A violet frame shows while they are on.
- Clip Zones (CZ) are named boxes you draw in a plan. Tie plans and 3D views to one and they are clipped to it; move or resize the zone and they all follow. Views > Clipping, or Clip Zone in a view's Properties.
- Duplicate as Part (DP) makes a part of a plan with its own View Clipping, sharing the plan's settings and annotations. Parts show under their plan in the Project Explorer, and Detach Part makes one an ordinary plan.
- Schedules get a Table Style: the title, the size, bold and italic of headings and rows, each column's heading, width and alignment, cell lines, banded rows and a heading fill. Right-click a cell to format it alone. The table looks the same on screen, printed and in PDF and DXF.
- Keynotes on Drafting > Keynotes: keep a Keynote List (type it in, or import a tab-separated or CSV file), give elements, types and materials a keynote, then place a Keynote Tag (KN) or a Free Keynote (KU). A Keynotes Legend lists the keys used in the project.
- Leaders: drag a tag's arrow end, elbow and the tag separately. An arrow you drag off stays put until Arrow Follows Element brings it back. Text and keynotes can have several leaders, and Text with Leader (LT) places one as you write. Leader points step by 15 degrees (Shift places them freely), and you choose the arrowhead.
- Undo History: the small arrows beside Undo and Redo list the last ten steps. Click one to undo or redo every step down to it at once.
- Riser Numbers (RN) on Drafting > Tags number a stair's risers in a plan or section. They follow every change to the stair, and you set the first number, counting from the top, the size and where they sit on the tread.

### 2026-11-13: Changes in this update

- Four switches at the bottom right of the status bar say what you can select: pinned elements, linked models, the background storey and imported PDFs. One that is off is crossed through, and a click or a window then passes over those elements. The same switches are in Settings > Selection.
- Filter Selection (SF): with more than one layer selected, it lists each layer and how many of it, so you can untick the ones you do not want. It is on the Selected tab, the right-click menu and in Properties.
- Connect Top/Bottom now works with slabs and ceilings as well as roofs, and for a wall's bottom as well as its top: pick the walls, then the element. Where the wall is not under (or over) it, the wall keeps its own height, and it follows when that element moves or is shaped. Disconnect lets go of both.
- Pick Room for slabs and ceilings: click inside a room enclosed by walls and its outline, with any holes, becomes the boundary. A new ceiling starts in Pick Room.
- Edit Shape (ES) for slabs: give a slab's corners heights, add drains or peaks inside it, and the top falls straight between them. Tick Variable for a layer in the slab type's build-up and that layer thickens or thins while the underside stays flat; Properties then shows the thinnest and thickest. IFC export still writes the slab flat.
- 2D Symbol (DS) and Break Line (BL) on Document > Drafting: break lines that hide what is behind them, insulation, centre lines, arrows and a north arrow, in plans, sections, 2D views and legends, and wherever those are placed.

### 2026-11-08: A new Properties and Type Settings, and hide and isolate while you walk

- Properties has a new look. An identity card names the layer and type over a blue icon (click it to change the type; each type shows how many elements use it). A single element's key sizes show as figures: a wall's length, thickness and openings, a room's area and volume, a stair's risers. Each group of properties is a card that folds, a find box filters the properties by name or value as you type, and chips jump to a group. Yes/no values are switches, read-only values carry a lock, and the element's ID at the bottom copies with a click.
- Type Settings is now a two-pane editor: the layer's types down the left, grouped by object, each with how many elements use it, with a box to find one and Duplicate and Rename. On the right: the chosen type, its build-up drawn to scale with the core hatched (click it to edit the build-up), and its properties in the same cards. A dot marks a type changed but not yet applied, and the footer says how many are waiting.
- Walk: right-click now opens the menu for the selection, at the cross: Hide or Isolate Temporarily (elements or their layer), Hide in This View, Show All Again, Graphic Override, Delete, Type Settings, and Third Person and Exit Walk. The shortcuts HH, HI, HC, IC, EH, VH and HR work while you walk. You can walk through what is hidden, but hidden slabs, stairs and ground still hold you up, so isolating a few elements never drops you through the building.
- A frame with more tabs than fit now shows as many as fit, the active one always among them, and folds only the rest into +N (it showed just the active tab and +N whenever any tab did not fit).
- Fixed: an empty blue box beside the history button of the command line. It was the badge that names the running tool, left showing with no tool running; it now shows only while a tool runs.
- The minimap follows the theme: in Light it is a light plan with dark walls and a white storey chip; in Dark it stays the dark radar. It changes as soon as the theme does.
- The minimap's N rides on the rim again, half over its edge, and is never cut; at the bottom it steps in just enough to clear the storey chip. The storey chip is as wide as the storey's name, up to a fixed width, and a long name ends in an ellipsis. In a narrow view the minimap moves below the Walk bar instead of under it.

### 2026-11-08: Select while you walk, and F8 for a clear 3D view

- Walk: elements can now be selected as you walk. Once the mouse looks round, a click selects what the cross in the middle of the view is on, and whatever the cross passes over is outlined and named on the status line first. Ctrl+click adds to the selection, Shift+click takes away, and a click on the sky clears it. Properties shows what you picked. In third person the cross shows while the mouse looks round. Where the browser does not let the view capture the pointer, you drag to look and a click selects what is under the pointer.
- F8 hides the overlays in the 3D views for a clear look at the model, and F8 again brings them back: the navigation cube and Home, the Walk bar, minimap, keys and cross, grips, temporary dimensions and the clipping box outline. It works while you walk too. It is also 3D View Overlays on the Views tab, in Workspace.

### 2026-11-08: Clearer docking, and two views beside one

- While you drag a panel or a view, a light scrim now covers the area under the pointer (the views area, or the panel or view you are over), under the docking targets, so they stand out clearly from the model or drawing behind them.
- Two views can now stack beside one that stays full height. With two views side by side, drop a third below or above one of them: that side splits and the other view keeps its full height. Or, with two views stacked, drag a third to the new targets on the edges of the views area (Right of all views, Left of all views, and full width Above or Below) to run it down or across the whole side.

### 2026-11-08: Walk: a steady bar, and storeys from the minimap

- The Walk bar no longer shakes as you walk on level ground. Its height took turns reading -0.0 m and 0.0 m, which nudged the whole bar from side to side; it now reads 0.0 m and keeps its width as the height changes.
- N on the round minimap always shows in full: it rides just inside the rim, and comes in a little further at the bottom so the storey chip never covers it.
- The storey chip under the minimap is now a list: pick a storey to go there. You go straight up or down where you stand when that storey's floor is there, or else to a clear spot on it. Only storeys with a slab, the ground or a stair top to stand on are listed, and when there is nowhere else to go the chip just names the storey.

### 2026-11-08: A command line

- A command line now sits under the views. Type a command by its name (wall, move, save as), its shortcut (WA, MV) or a name common in CAD programs (L, M, CO, E, Z) and press Enter or Space. Suggestions show as you type, with where each command is in the ribbon; the arrow keys or Tab pick one. Enter or Space on an empty line runs the last command again. Typing anywhere goes to the line, so shortcuts now need Enter or Space too: Settings > Command line > Shortcuts without Enter runs them as soon as they are typed, as before.
- While a tool runs, the line shows its prompt and its options as choices, such as [Draw/Height/Wall Axis/Chain/Offset]. Type a choice's name or its marked first letters, or click it, then its value: Height <3000>: 2700. Points can be typed as x,y, as @dx,dy from the last point, or as @length<angle (degrees, counterclockwise from east), and a length alone goes that far the way the pointer points. Enter or Space on an empty line ends the tool.
- Above the line, what you did and any messages show for a moment; F2 or the button at its left opens the whole history. The × at its right, CI, Views > Workspace > Command Line or Settings > Command line turns it off, and on again. Your choice is kept in this browser.

### 2026-11-08: Minimal UI, and a radar for Walk

- Minimal UI (MU, Views > Workspace, Settings > Display, or the button at the right end of the tab row) puts the ribbon on one slim row: a button naming the mode and tab, which lists every mode and tab, then the tools as small icons (their names in the tips), a thin line between panels. Selecting something or running a tool brings its tools up the same way, with a chip to go back, and the tool's options sit in a thin strip under the row while it runs. The views get about 95 px more height. The button at the right end, or Full ribbon in the list, brings the ribbon back; your choice is kept in this browser.
- The Walk minimap is now a round radar, as in a game: the storey you are on in dark blue, its walls light, glazing blue and stairs yellow, over the site and its trees (green dots). It turns with you so that ahead is always up, N rides round its rim, and you are the glowing arrow in the middle. The wheel zooms it and a click takes you there.

### 2026-11-08: Changes in this update

- A minimap in the corner while you walk shows the plan of the storey you are on, north up, with where you stand and look. The wheel zooms it, a click takes you there, and M (Map on the walk bar, or Settings > Walk) turns it off and on.
- Teleport: T takes you to the spot in the middle of the view. In a plan view, Walk (WK) or Walk from Here on the right-click menu starts you at the spot you click, facing the way you drag, or takes you there if you are already walking.
- Working in another view now pauses the walk instead of ending it; click the 3D view to carry on.

### 2026-11-07: Changes in this update

- Two-point perspective (P, or Two-point on the walk bar) keeps the camera level, so walls, columns and fins stay vertical. Looking up or down shifts the picture instead, as an architectural shift lens does, up to 52 degrees. Your choice is kept in this browser.
- Walking pace is now 1.4 m/s, a natural stroll; running is still 4.2 m/s.

### 2026-11-07: Changes in this update

- Walk (WK, Views > Navigate, or the walking figure on a 3D view's bar) lets you walk through the model as in a game, in first person or third person. W A S D walk, the arrows turn, the mouse looks round once you click the view, Shift runs, Space jumps, V switches between first and third person (the wheel brings the camera closer), and Esc or Exit Walk stops and puts the camera back. You start on the floor in the middle of the view, or on the ground in front of the building. You walk up and down stairs and ramps, walls, glazing, railings and furniture stop you (you slide along them), and doors let you through.
- Setting Out is now called Grids: storeys, grids, reference lines, 3D lines and 3D text.
- The mode button at the start of the tab row shows just the mode, such as Build or Analyze, without the word Mode.
- Place Object and Custom Object are two buttons side by side in the Objects panel (Architecture and Structure), instead of one button with a drop-down.
- Decorative Column is now called Pillar (the Pillars layer, Pillar - Rectangular and Pillar - Round). Projects saved before open with the new names.

### 2026-11-07: Changes in this update

- Walls that lean in steeply (a tapering tower, a battered wall) now stay mitred at their corners all the way up, instead of running past the corner near the top.

### 2026-11-07: Changes in this update

- A project can now open on a view you choose, its Opening View: a 3D view, a plan or any other view. It is saved in the file, so everyone you send the file to sees that view first.
- Tick Opening View in a view's Properties, right-click it in the Project Explorer and choose Set as Opening View, or pick one in File & Settings > Settings > Opening View (also in the File menu). The Project Explorer marks it Opens first.
- Without one, a project opens on its first floor plan, as before. When this browser brings back the project you were working on, your own open views come back instead.

### 2026-11-07: Changes in this update

- Views and Edit are there in every mode, and so is the Selected tab when something is selected. Site Plan is now on Views; drafting, schedules and printing are under Documentation.
- Each mode opens on the tab you last used in it, and the app remembers your mode. Search also finds tools by mode: type "analyze" to list the analysis tools, or "Build Mode" to switch.

### 2026-11-07: Import PDF drawings

- Import PDF (Link & Import > PDF, File > Import PDF, or IP) brings a page of a PDF drawing into the project: pick the page from its thumbnails and the scale it was drawn at. In a plan or 3D view it lies flat on the storey, under the model; in a section or elevation it stands upright in the plane of the view.
- PDFs show in 3D views too, where they were placed: flat on their storey (raise one with Height Above Storey) or standing upright. Show in 3D turns that off.
- Line it up with Align PDF (AP): two points on the PDF to two points in the model, turned and, if you like, scaled to fit. Scale PDF (PS) sets its scale from a length you know. Move, Rotate, Mirror, Align (AL) and dragging work on it in plans, sections and 3D, and its lines snap and can be picked by Align and Pick Lines.
- Graphics: Transparency, White Is See-Through and Greyscale in Properties; per view, the Imported PDFs layer in Graphic Settings (visibility, halftone, transparency) and Graphic Override for one PDF. It stays sharp as you zoom in, and is drawn light on dark on the dark canvas.
- The PDF is kept in the project file, once however many of its pages you import, and goes when its last page is deleted. Issued and exported PDFs show it; DXF leaves it out.

### 2026-11-07: Changes in this update

- The Services tab is now called MEP. It has the same tools as before: ducts, pipes, cable trays, conduits, fixtures, equipment and the Systems Explorer.

### 2026-11-06: Changes in this update

- Slope Indicator (SP) and Coordinate Label (CD) in Document > Dimensions: the fall of a roof, ramp, slab or the ground as 1 : x, a percentage or an angle, and a point's northing and easting from the survey point.

### 2026-11-06: A new Object Editor you can minimise

- Minimise the Object Editor to a bar at the bottom left and carry on with the model; Restore picks the object up where you left it, and Add to Project works from the bar too. It can also float as a window over the project: drag its header and resize it from the corner.
- More forms: Blend, Revolve and Sweep join Extrusion, Box and Cylinder, and Make voids turns any of them into a void that cuts the solids. Sketch them in the Plan, Front or the new Right view; Shift keeps lines square and Enter finishes.
- A ribbon like the project's, the forms listed under Solids, Voids and Plan Symbols with a show/hide eye, and Properties on the right for the selected form, or the type's values when nothing is selected. Click forms in the 3D view to select them, and jump to Iso, Top, Front or Right.
- Undo and Redo (Ctrl+Z, Ctrl+Y) for everything in the editor. Drag forms even when their positions are formulas (they stay formulas), make mirrored copies, and Move by a typed distance.
- Object Types shows every property against every type in columns, so types can be compared and changed side by side.

### 2026-11-06: Your name on your profile, and the File menu under the file badge

- The first time you open openCUBE BIM it asks for your name. The profile picture at the top right shows your initials, and your name goes on your changes and on the projects you start. Click the picture to change it.
- The file menu (New, Open, Save As, Import, Export and settings) has moved from the ⋮ button next to Save to the file badge at the top left of the project window.
- Build is now the Architecture tab, and Project is now the File tab, which also has New, Open, Save and Export. Classes are now layers: the Layers panel, Graphic Override: Layer, Tag by Layer, Hide in This View: Layer and so on. The layers of a wall, slab or roof type are now its build-up (Type Settings > Build-up > Edit).
- Each group on the ribbon has its name centred in a tinted band, so the groups are easy to tell apart.

### 2026-11-06: A new look, and openBIM names throughout

- New icons: every tool is drawn the way it appears on a drawing (a wall as its hatched plan, a door as its swing, a slab as its section), in one line style with a single blue accent.
- A new ribbon: tabs as pills, tool groups as cards with their names on top, and a "Selected: Walls" (or "Placing: Wall") pill for what you are working on. Properties and the Project Explorer are more compact.
- Projects saved before open as they were; built-in type names change to the new ones, and names you gave things (storeys, types) stay. Keyboard shortcuts are unchanged.

### 2026-11-06: Ramps, groups, line styles, graphic overrides, profiles and custom objects

- Ramp (Architecture > Stairs & Ramps): click the start and end of each run in a plan; the storeys set the rise and the type's maximum slope (1:12 by default) the length, with landings between runs and railings on both sides. Plans show UP and DN; Edit Sketch or a double-click changes the runs.
- Groups: select elements and Create Group (GP). A click selects the whole group; copies stay alike, so Edit Group (EG, or double-click) changes every copy at once. Ungroup (UG) takes it apart. Groups are listed in the Project Explorer, where you can place, rename and duplicate them.
- Line Styles and Dash Patterns (File > Settings): your own styles with a pen weight, colour and pattern, and patterns made of dashes, spaces and dots. 2D and 3D lines take a line style, in plans, prints and DXF.
- Graphic Override for an element, a layer or a filter: right-click a selection, or use Edit > Show & Hide. Change lines, patterns, halftone and transparency in one view. Filters (Views > Display) pick elements by layer and property rules.
- Profiles (File > Settings > Profiles): make your own sections from presets, a sketch or a DXF, and use them for railing rails and balusters.
- Custom Object (Architecture > Place Object ▼): choose the object's layer and its properties first, then model with extrusions, blends, revolves, sweeps and voids in the project. The result behaves as its layer in schedules, graphics and IFC.
- Clip to Selection (BX) works from plans, sections: it opens the 3D view clipped around the selected elements. Right-clicking no longer brings up the browser's own menu over the app's own.

### 2026-11-04: Tapered walls and 3D Text

- Tapered Wall (Structure tab, and under Glazed Facade on the Architecture tab) draws retaining walls whose faces lean in: set each face's angle and whether the type's width is at the bottom or the top. It starts from the new Concrete Retaining Wall - 450mm type.
- Any wall can be Tapered or Slanted (leaning, same thickness) from Cross-Section in Properties. Plans cut it at the cut height and show the wider foot beyond; sections cut it as a trapezoid; joins, doors and IFC follow the leaning faces.
- 3D Text (Build > Lines & Text) puts 3D letters in the model: flat on a slab or the ground, or upright on a wall face. Click a face in 3D or a section, or a spot in a plan, then type the words.
- 3D Text types set the font, capital height, bold and italic; each text has its own depth, alignment and material. Double-click it to change the words. It exports to IFC named by its words.

### 2026-11-04: Quicker to look around, check and edit

- Double-click the scroll wheel to zoom the view to fit the whole model or plan.
- Rest the pointer on an element, in a plan, section or 3D view, to see its layer, object and type, materials and main sizes, without selecting it. 3D views now outline the element under the pointer too.
- Settings has a Pointer hover section: turn the highlight or the quick properties card off there.
- Double-click an element to edit it, in 3D views too: a wall opens Edit Wall Outline, a slab, roof or ceiling opens its sketch in its plan, an object made in the Object Editor opens there, and anything else opens its Type Settings.
- Graphic Settings has a search box. It finds layers, and the objects, types and named elements in them.
- Wherever you choose a material, you can search for it; the Materials dialog has a search box too.
- A selected wall shows a small control at each end: click it to join that end or leave it unjoined, at that end only.
- Measure (MS) works in 3D views: pick two points on the model to get the distance and its X, Y and Z parts.
- Edit Object on a built-in object, such as most doors and windows, now opens its Type Settings instead of a warning.

### 2026-11-04: A lighter navigation cube, and one status line

- The navigation cube is see-through until you point at it, then turns solid.
- Click N, E, S or W on the compass under the cube to turn the view to that side. Clicking a face, edge or corner of the cube now turns the view smoothly.
- The compass is a flat band on the ground, and the home button is quieter.
- Over a selected element you can drag, the cursor shows the move symbol (plans, sections and 3D).
- A view popped out into its own window has no extra title bar; Dock back is on its header.
- The 3D view no longer draws a grid and shadow under the model.
- The view controls and the prompt share one line at the bottom of the window.
- Properties has a divider between names and values.

### 2026-11-03: Panels and views you can arrange

- Drag a panel tab or its grip onto the compass that appears to dock it on any side, split it, tab it with another panel or float it. Views do the same within the views area, so a plan, a 3D view and a schedule can sit side by side.
- Each frame has Position (dock, float, pop out into its own window), Maximise and Close. Narrow frames fold their tabs into "+N".
- Views > Panels opens Properties, Project Explorer, Model Tree, Layers, Types, Settings and the panels its plugins add. The Layout button picks Default Layout, Plan and 3D or Coordination.
- Your arrangement is kept in this browser and comes back next time.
- A running tool's options are on the right of the ribbon, so there is no separate options row.
- 3D views have a new look: a blue sky, softer light and edges, and a new navigation cube with clickable faces, edges and corners. Sketch lines are amber.
