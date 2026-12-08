# Sheet Music: an iPad app for reading and playing your scores

A web app that you install on the iPad from Safari. It doesn't need a Mac or the App Store.

- **Library** of your scores, with search, rename and delete. Your scores are stored on the iPad and work offline.
- **Score view** redraws the music to fit your screen in either orientation, with zoom and light, sepia and dark themes.
- **Playback** uses a real piano sound. A cursor follows the notes and the page scrolls with the music. Tap any bar to play from there. Tempo goes from 25% to 200%, and there's a volume control.
- **Original view** shows your PDF exactly as it is. In landscape it shows two pages at a time. Swipe or tap the edges to turn pages. Arrow keys and Bluetooth page-turner pedals also work.
- The screen stays on while a score is open.

## 1. Turn your PDFs into playable MusicXML (on the PC)

A PDF is only a picture of the notes. **Audiveris** reads the picture and writes MusicXML, which the app can play.

1. Install Audiveris. Get the **`windowsConsole` .msi** from <https://github.com/Audiveris/audiveris/releases>.
2. In this folder, run:

   ```
   npm install            (first time only)
   npm run convert        (converts every PDF in Downloads\MuseScore)
   npm run convert -- "C:\path\to\folder or file.pdf"
   ```

   Results go to `converted\`: `Song.mxl` next to a copy of `Song.pdf`. Songs that are already converted are skipped. Add `--force` to convert them again.

**About accuracy.** Audiveris reads clean, computer-made PDFs like MuseScore's well, but not perfectly. Expect the occasional wrong rhythm, missed tie or missing chord symbol. To fix a song, open its `.mxl` in **MuseScore 4** (free), correct it, then use *File → Export → MusicXML* and import the file again. The new file replaces the old one in the app.

## 2. Put the app online (GitHub Pages, free)

1. Create an empty repository on github.com, for example `sheet-music`.
2. Push this folder to it. The workflow in `.github/workflows/deploy.yml` builds and publishes the site.
3. On GitHub, go to *Settings → Pages* and set **Source** to **GitHub Actions**.
4. The app is then at `https://<your-user>.github.io/sheet-music/`.

Your scores are **never** uploaded. `.gitignore` keeps PDFs, MXL files and `converted/` out of the repository, and the files you import stay on the iPad.

## 3. Install on the iPad

1. Open the site in **Safari**. Tap **Share → Add to Home Screen**.
2. Copy the `converted\` files to the iPad, for example through iCloud Drive, Google Drive, OneDrive or email.
3. In the app, tap **Import** and select the files. You can select several at once. A PDF and an `.mxl` with the same name become one score.

After the first visit the app works with no internet connection.

## Development

```
npm run dev       # http://localhost:5173 (also on your network, so you can test on the iPad)
npm test          # unit tests
npm run build     # production build in dist/
```

The code is in `src/`:

| File | What it does |
| --- | --- |
| `views/` | the library and score screens |
| `score/render.ts` | draws the score with OpenSheetMusicDisplay and moves the cursor |
| `score/timeline.ts` | turns the score into timed notes |
| `audio/` | piano playback with Tone.js |
| `pdf/` | the original PDF view, using pdf.js |
| `library/` | storage on the iPad (IndexedDB) and import |

## Credits

The piano samples are the **Salamander Grand Piano** by Alexander Holm, licensed CC-BY 3.0, taken from the Tone.js audio repository.
