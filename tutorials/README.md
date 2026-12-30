# Writing a tutorial

Everything for tutorials lives in this folder:

| File | What it is |
| --- | --- |
| `template-workbench.html` | Template: instructions on the left, one calculator on the right. Best for "follow along and build it". |
| `template-tutorial.html` | Template: one column of text with small calculators embedded in it. Best for "read, then try". |
| `starter_work.html` | The finished introductory tutorial, and a good example to copy from. |
| `resources/` | Screenshots. |

A tutorial is one HTML file. There's nothing to build, and publishing is
a push to `master`.

## Make one

These steps are for PowerShell on Windows. On a Mac, use `cp` for `copy`
and `npm` for `npm.cmd`.

1. **Get the latest version and copy a template.** Name the copy with
   lowercase letters and hyphens, since the name becomes the web address.
   Keep it in this folder, or its links to the calculator will break.

   ```
   cd $HOME\Projects\unitor-web
   git switch master
   git pull
   copy tutorials\template-workbench.html tutorials\density.html
   ```

2. **Start the preview,** and leave it running:

   ```
   npm.cmd run dev
   ```

   Open <http://127.0.0.1:5173/tutorials/density.html>. Reload the page
   to see each change you save.

3. **Edit the copy.** Every spot to change is marked `EDIT` in a comment.
   Delete each comment as you finish with it. When a search for `EDIT`
   finds nothing, you're done.

4. **Set what each calculator starts with.** Build the starting cards in
   [Unitor](https://itmeson.github.io/unitor-web/) and click **Copy share
   link**. Take the part of the link from `?d=` onward and put it after
   `../index.html`:

   ```html
   <iframe src="../index.html?d=abc123..." title="..."></iframe>
   ```

   For an empty calculator, use `src="../index.html"`. The link also
   carries your library and sig figs setting. That's a handy way to give
   students a set of factors, but check that the library holds only what
   you want them to see.

5. **Add screenshots,** if you want them. On Windows, press
   Win+Shift+S, select the cards, and save the image in `resources/` with
   a name that says which tutorial it's from, like
   `density-step-2.png`. Then:

   ```html
   <img src="resources/density-step-2.png" width="420" alt="What it shows" />
   ```

   `width` is the size on the page. Write `alt` text that a student who
   can't see the image could work from.

## Check it

- Do every step yourself in the preview, typing exactly what the page
  says to type.
- Search the file for `EDIT`.
- Make the browser window narrow. On a phone, the side-by-side layout
  puts the calculator below all of the instructions, so that layout works
  best on a laptop or tablet.

## Publish it

```
git add tutorials
git status
git commit -m "Add density tutorial"
git push origin master
```

`git status` lists what you're about to publish. Check that it's only
your tutorial and its images.

Within a few minutes the tutorial is live at the address of the site plus
its file name:

    https://itmeson.github.io/unitor-web/tutorials/density.html

If it isn't, look for a red X on the
[Actions page](https://github.com/itmeson/unitor-web/actions).

Nothing on the site links to a new tutorial, so give students the
address. Everything in this folder on `master` is public, including
drafts. To keep a draft private, don't commit it yet.

**To change it later,** edit the file and publish it the same way. The
address stays the same. **To take it down,** run
`git rm tutorials\density.html`, then commit and push.

## Put it in Canvas

A plain link is simplest, and gives students the whole window. To embed
the page instead, use the full address:

```html
<iframe src="https://itmeson.github.io/unitor-web/tutorials/density.html"
        width="100%" height="800" title="Density tutorial"></iframe>
```

## Writing instructions for students

Students build calculations on the cards, so say what to click:

- **+ Add a card** (empty calculator), **+** (next card in the row),
  **+ New row** (separate calculation), and **+ Row here** (a new row
  between two others).
- Click the top or bottom of a card to change it. Enter saves.
- **+ label** above a card or result, and **+ row label** above a row,
  add labels. They appear when the mouse is over the row, and always on a
  touch screen. Click a label to change it.
- **✕** deletes a card, **⇅** flips it, and **⧉** copies it: click
  **Place here** or **Place in new row** to put the copy somewhere.
- **Edit as text** shows the cards as lines of text. It's the quickest
  way to paste in a whole calculation or clear the calculator.
- The other buttons (Syntax, Tidy, Recent, Show library, Copy share link, Copy for Docs,
  Print)
  are behind a **⋮** menu when the calculator is narrow, as it is beside
  instructions on most laptops.

Two things that catch students out:

- Units cancel only when they're spelled the same: `foot` and `feet` are
  different units.
- Reloading the tutorial puts the calculator back to its starting cards.
  Work can usually be reopened from **Recent**, but **Copy share link** is
  the reliable way to save it.

## Changing how the templates look

Colors, fonts and sizes are set at the top of each file's `<style>`
block. Dark mode follows the student's device.
