<img src="build/icon.png" width="72" alt="">

# Perch

A small button that floats on top of every window on your Windows PC. It helps you give AI chats the right picture or text without switching apps, and saves you typing.

Free, and it works without an account or a key.

## What it does

| Tool | How to use it |
|---|---|
| **Copy images** | Open the Clipboard panel, then hold **Alt** and click pictures in any window. Drag them into a folder, Drive or an AI chat, or copy them all. |
| **Screenshot** | Drag over an area, then add boxes, circles, arrows or text. It can also copy the text inside the picture. |
| **Whiteboard** | A plain white drawing board, made with [Excalidraw](https://github.com/excalidraw/excalidraw). |
| **Voice typing** | Click where the text should go, hold **Caps Lock** and speak. **Tidy speech** can clean up the wording afterwards. |
| **Key points** | Turns the page in front of you, or a link you copied, into short points. |
| **Daily report** | Reads the `.md` notes in your project folders and shows your time, Claude Code tokens, empty files and next steps. |

### Shortcuts

| Keys | Action |
|---|---|
| Ctrl + Alt + C | Open or close the Clipboard panel |
| Alt + click | Copy a picture, while the panel is open |
| Ctrl + Alt + S | Screenshot |
| Ctrl + Alt + W | Whiteboard |
| Hold Caps Lock | Speak to type (tap once for long talks) |
| Shift + Caps Lock | Normal Caps Lock |
| Esc | Cancel |

## Install

There is no ready-made installer yet, so you start Perch from its code.

You need:
- Windows 10 or 11, 64-bit
- [Node.js](https://nodejs.org) 22.12 or newer
- About 4 GB of free space

Open a terminal and run these one at a time:

```
git clone https://github.com/rohitmehtajuly31/perch.git
cd perch
npm install
npm run setup
npm start
```

`npm run setup` downloads Electron, plus about 2 GB of free voice and AI files from Hugging Face and GitHub, and checks each one. If it stops halfway, run it again and it carries on.

A white **π** appears at the edge of your screen. Hover over it to see the buttons.

## Your privacy

- Pictures, drawings, notes and settings stay on your PC. Perch has no server and collects nothing.
- Voice typing, key points and tidy speech use free AI that runs on your PC.
- You can add your own Claude, GPT or Gemini key in Settings. Only then is your content sent to that company, for the features you set to use it. For written reports, that includes text from your project notes, after Perch hides anything that looks like a password or key.
- Keys are saved with Windows encryption.
- For the daily report, Perch notes which window is in front and reads Claude Code's logs on your PC. Window titles are kept for 60 days. You can turn window tracking off in Settings.
- Key points of a copied link opens that page, so the website sees a normal visit.

## Good to know

- The free AI is small. Key points take about 30 seconds to a minute on an older laptop, and it can make mistakes.
- Voice typing works best in English. For Hindi and other languages, choose Whisper in Settings.
- Some sites, such as Reddit, may block link reading. Open the page in your browser and use Key points there.

## For developers

```
npm test           # quick checks
npm run board      # rebuild the whiteboard after changing board/
npm run helper     # rebuild the Windows helper after changing helper/ (close Perch first)
npm run dist       # build an installer into dist/
```

- `src/`: the Electron app
- `helper/`: a small C# program for finding pictures, clicks, typing and reading text. It is built with the compiler included in Windows.
- `board/`: the whiteboard and page reader
- `tools/setup.mjs`: downloads the voice and AI files

## Licence

[MIT](LICENSE). The tools and AI models it downloads have their own licences, listed in [engine/NOTICE.txt](engine/NOTICE.txt).
