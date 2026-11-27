# TalkPal – random audio chat for English practice

## Run locally
    npm install
    npm start          # open http://localhost:3000 in two browser tabs

(Microphone access works on localhost and on HTTPS sites only.)

## Deploy free
1. Push this folder to GitHub.
2. On render.com: New > Web Service > connect the repo. Build: `npm install`, Start: `npm start`, plan: Free.
3. Render gives you an HTTPS URL. Done. (Free tier sleeps when idle; first visit may take ~30s.)

## TURN server (needed for ~10-20% of users)
Create a free account at metered.ca (or similar), then add these environment variables on Render:
    TURN_URL=turn:YOUR_HOST:80,turn:YOUR_HOST:443
    TURN_USER=...
    TURN_PASS=...

## Notes
- Reports are written to reports.log; 3 reports ban a user ID for 1 hour (in memory, resets on restart).
- Blocks are stored in each user's browser. For stronger moderation add login (e.g. Google sign-in) and a database.
