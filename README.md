# LED Board Live-Sync App

A full-stack LED board app with:
- `editor.html` at `/` for editing text, colors, pitch, board size, and animation
- Permanent display URL at `/display` (paste this once into LEDArt)
- Live sync via polling every 2 seconds from `GET /api/board`
- JSON-file storage in `board.json` (no database)

## Local Run

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start server:
   ```bash
   npm start
   ```
3. Open:
   - Editor: `http://localhost:3000/`
   - Permanent display URL: `http://localhost:3000/display`

## API

- `GET /api/board` -> returns current board JSON
- `POST /api/board` -> saves board JSON body:
  ```json
  {
    "lines": [{ "text": "", "color": "#ffffff" }],
    "pitch": 10,
    "ledOn": "#ff3b3b",
    "ledOff": "#0f0f0f",
    "anim": "static",
    "animSpeed": 4,
    "boardW": 8,
    "boardH": 4
  }
  ```

## Railway Deploy (3 steps)

1. Connect your GitHub repo to Railway and select this project.
2. Set Start Command to: `node server.js`
3. Deploy and copy the generated Railway URL. Use `<your-url>/display` as the permanent LEDArt URL.
