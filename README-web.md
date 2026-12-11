# Vesper — Moonlit Atelier

A personal character chat site with a dark, moonlit avatar stage and a bratty-but-kind philosophical companion. The site and its 3D model run from this PC; the chat uses the OpenAI API to generate replies.

## Find the folder

The app folder is `Downloads\Vesper Chatbot`. The avatar file belongs at:

```text
Downloads\Vesper Chatbot\models\character.vrm
```

The **Open Model Folder** button in the site opens the `models` folder directly.

## Edit your avatar and update the site

1. Keep your editable character project (`.vroid`) in VRoid Studio.
2. Make your changes in VRoid Studio and export the character as a `.vrm` file.
3. Put the exported file in the site's `models` folder and name it `character.vrm` (replace the previous export when asked).
4. Refresh the Vesper page. The new model will load in the stage.

The website is a viewer for the exported model. Make design edits in VRoid Studio, then export again.

## Watch a movie together

Press **Watch With Me** in the stage, then choose a video from this computer. You can also drop a video file onto the stage. The stage becomes a small cinema: the film fills the stage and Vesper's view moves to the corner, facing the screen.

Use the normal video controls to play, pause, and seek. **New Movie** loads another file and **Leave** returns to the normal stage. The chat stays open, so you can talk during the film.

Vesper's eyes and head follow your mouse pointer anywhere on the page. When the pointer rests for a few seconds, she looks back at you. In movie mode she watches the screen instead. Her words do not include the picture itself; she reacts to the moment and to what you tell her, not to the film's image.

The movie plays only in this browser. It is not uploaded, and the file stays on this computer. Vesper needs `models/character.vrm` to appear.

## Change the site's look

Use the **Theme** menu in the top bar to switch between Velvet, Petal, Moonstone, and Jade palettes. The choice is remembered in this browser. Press `T` to cycle palettes; when the chat box is focused, `T` types normally.

## First-time setup

1. Install Node.js if it is not already installed.
2. Copy `.env.example` to a new file named `.env` in this folder.
3. Open `.env` in a text editor. Replace the example value with your API key. Keep the key in this file and do not share it.
4. Double-click `Start Vesper.bat`.

The launcher starts a local server and opens `http://127.0.0.1:3174` in LibreWolf when it finds LibreWolf in a standard Windows install folder. Otherwise, it opens the site in your default browser. Leave the minimized server window running while you chat.

## What stays local

The website is not publicly hosted. The server listens only on this PC, and the VRM model and chat history stay in your local folder and browser. To generate replies, your recent messages are sent to OpenAI using your API key. Three.js libraries and fonts load from the internet, so first launch and chat need an internet connection.

The chat history is stored in this browser's local storage. Use the trash button to clear it. API use may incur charges under your provider account.

## If something does not work

- **“Add your API key”**: make sure `.env` is in this same folder and restart the launcher.
- **Model name error**: change `OPENAI_MODEL` in `.env` to a model available to your API account, then restart.
- **No character appears**: check the exact filename and folder: `models\character.vrm`. Then refresh the site.
- **LibreWolf does not open**: the launcher falls back to your default browser if it cannot find LibreWolf. You can also open `http://127.0.0.1:3174` manually after starting the server.
