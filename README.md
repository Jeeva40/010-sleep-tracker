 Sleep Tracker

A simple, responsive web app to log and track your sleep habits — built with vanilla HTML, CSS, and JavaScript. No backend or account required; all data is stored locally in your browser.

Features


Log sleep entries — date, bedtime, wake time, sleep quality rating, and optional notes
Automatic duration calculation — correctly handles overnight sleep (e.g. bedtime 11 PM → wake 7 AM)
Summary stats — average sleep duration (last 7 entries), current logging streak, and last night's duration
History list — view and delete past entries, newest first
Weekly trend chart — bar chart of sleep duration over the last 7 logged nights (built with the Canvas API, no external libraries)
Persistent storage — entries are saved in your browser's localStorage, so your data stays between sessions
Responsive design — works on mobile, tablet, and desktop


Getting Started


Clone or download this repository.
Open index.html in any modern web browser (Chrome, Firefox, Safari, Edge).


That's it — no build tools, servers, or installation needed.

sleep-tracker/
├── index.html   # App structure and layout
├── style.css    # Styling and theme
├── script.js    # App logic, storage, and chart rendering
└── README.md

How It Works


Fill out the Log Sleep form with your bedtime, wake time, and quality rating, then click Save Entry.
Your entry is saved to localStorage and immediately appears in the History list.
Summary stats and the Trends chart update automatically based on your logged entries.
Click the delete button on any history entry to remove it.


Data Storage

All sleep entries are stored locally in your browser under the sleepEntries key in localStorage. This means:


✅ No sign-up, login, or internet connection required
✅ Your data stays private on your device
⚠️ Data is tied to a single browser — it won't sync across devices
⚠️ Clearing your browser's site data will erase your entries


If you'd like cross-device sync or multi-user support in the future, the data model is simple enough to migrate to a backend like Supabase without major rework.

Tech Stack


HTML5 (semantic markup)
CSS3 (custom properties, Flexbox/Grid, responsive design)
Vanilla JavaScript (no frameworks or dependencies)


Browser Support

Works in all modern browsers that support localStorage and the Canvas API (Chrome, Firefox, Safari, Edge — recent versions).

License

Free to use and modify for personal or educational purposes.