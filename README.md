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
2. Open the app and type the **library password** once. Your songs then download by themselves.

After the first visit the app works with no internet connection.

## 4. Adding songs: everything happens on the PC

Download sheet music into `Downloads\MuseScore` as usual. Then either wait (a Windows task named
"Update iPad music" runs every hour and at sign-in) or double-click **Update iPad music** on the desktop.
It runs `npm run sync`, which:

1. converts new PDFs with Audiveris (`npm run convert`)
2. encrypts every song in `converted\` with the library password into `public\library\`
3. commits and pushes, so GitHub Pages republishes the site

The next time the iPad app opens, it downloads the new songs. Because the website is public, the
songs are only uploaded encrypted. The password is in `library.key`, which is never uploaded. Delete
`library.key` and run the sync again to change the password; the iPad then asks for the new one. A song
deleted on the iPad stays deleted. The hourly task writes its output to `sync.log`.

You can still use **Import** in the app to add `.mxl` or PDF files directly on the iPad.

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
